# Context engineering: see where a chat's tokens go, shorten it several ways, and test which facts survive.
# From AI in Five, chapter 20 of the AI engineer track.
#
#   Python 3.9 or newer, and: pip install tokenizers
#   python context-engineering.py                                     # this chapter's numbers and one of its chats, in seconds, after a 7 MB download
#   python context-engineering.py chat.json                           # your chat: tokens by role, the largest messages, what each way of shortening keeps
#   python context-engineering.py chat.json --facts facts.txt         # the same, and which of your facts are still in the text
#   python context-engineering.py chat.json --facts facts.txt --url http://localhost:11434/v1/chat/completions --model NAME          # with summaries by your model
#   python context-engineering.py chat.json --facts facts.txt --url ... --model NAME --ask        # and your model answers a question about each fact; --wait 600 if it is slow
#   python context-engineering.py chat.json --facts facts.txt --local                             # no server: Qwen2.5-1.5B on your own CPU (pip install torch transformers; 3 GB)
#
# chat.json: a list of {"role": ..., "content": ...}, or an object with such a list under "messages", or one message a line. A text
# file with lines that start with "User:" and "Assistant:" works too. Messages with tool results are recognised in the two common formats.
# facts.txt, one fact a line, what the chat must not forget:   question | answer / same answer in other words | what must NOT be in it, such as the old value
#   When do we go live now? | 24 March / March 24 | 3 March
#
# Your file is only read. --out NAME writes what each way keeps to new files, NAME-summary.json and so on, and never over a file that is there.
# Chats of up to 20 MB. Token counts are by Qwen2.5's tokenizer unless you give another; a hosted model counts a little differently.

import argparse, json, math, os, random, re, sys, urllib.error, urllib.request

LIMIT = 20_000_000
ap = argparse.ArgumentParser(description="Shorten a long chat several ways and see which facts survive.")
ap.add_argument("chat", nargs="?")
ap.add_argument("--facts", help="a text file: question | answer / other wording | what must not be in it")
ap.add_argument("--budget", type=int, help="tokens for what is kept of the chat; without it, a third of the chat")
ap.add_argument("--keep", type=int, default=2, help="last exchanges kept word for word beside a summary")
ap.add_argument("--keep-tools", type=int, default=3, help="newest tool results that stay when old ones are cleared")
ap.add_argument("--url", help="an address that takes chat completions; a key, if it needs one, in the variable LLM_API_KEY")
ap.add_argument("--model", default="", help="the model's name at that address")
ap.add_argument("--local", action="store_true", help="use Qwen2.5-1.5B-Instruct on this computer")
ap.add_argument("--wait", type=int, default=120, help="seconds to wait for each answer of the server")
ap.add_argument("--ask", action="store_true", help="also ask the model a question about each fact, for each way of shortening")
ap.add_argument("--tokenizer", default="Qwen/Qwen2.5-1.5B-Instruct", help="a model on huggingface.co with a tokenizer.json, or such a file on disk")
ap.add_argument("--out", metavar="NAME", help="write what each way keeps to NAME-....json")
args = ap.parse_args()
if args.budget is not None and args.budget < 1:
    ap.error("--budget: at least 1")
if args.wait < 1:
    ap.error("--wait: at least 1")
if args.keep < 0 or args.keep_tools < 0:
    ap.error("--keep and --keep-tools: 0 or more")
if args.url and not re.match(r"https?://", args.url):
    ap.error("--url must start with http:// or https://")
if args.url and args.local:
    ap.error("give --url or --local, not both")
if args.ask and not (args.facts and (args.url or args.local)):
    ap.error("--ask needs --facts, and a model: --url or --local")
if not args.chat and (args.facts or args.out or args.url or args.local):
    ap.error("give a chat file first")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(errors="replace")

# ---------------------------------------------------------------- counting
def tokenizer():
    try:
        from tokenizers import Tokenizer
    except ImportError:
        print("No 'tokenizers' library here (pip install tokenizers), so every count below is a guess: letters / 4.\n")
        return None
    path = args.tokenizer
    if not os.path.isfile(path):
        if not re.fullmatch(r"[\w.-]+/[\w.-]+", path):
            raise SystemExit(f"There is no file {path} here, and it does not look like a model's name (owner/name).")
        path = args.tokenizer.replace("/", "--") + ".tokenizer.json"
        if not os.path.exists(path):
            url = f"https://huggingface.co/{args.tokenizer}/resolve/main/tokenizer.json"
            print("downloading", url, flush=True)
            try:
                urllib.request.urlretrieve(url, path + ".part")
                os.replace(path + ".part", path)
            except OSError as e:
                print(f"Could not download it ({e}), so every count below is a guess: letters / 4.\n")
                return None
    try:
        with open(path, encoding="utf-8") as f:
            data = {**json.load(f), "truncation": None, "padding": None}  # some files carry a length limit, and would cut your text without a word
        t = Tokenizer.from_str(json.dumps(data))
        t = t.compile() if hasattr(t, "compile") else t  # version 1 of the library wants this, earlier ones do not know it
        t.encode("a", add_special_tokens=False).ids
        return t
    except Exception as e:
        raise SystemExit(f"{path} is not a tokenizer file this library can read: {str(e)[:120]}")

tok = None
def tokens(text):
    text = text.encode("utf-8", "replace").decode()  # half a character, which JSON can hold, becomes a question mark
    return math.ceil(len(text) / 4) if tok is None else len(tok.encode(text, add_special_tokens=False).ids)

# ---------------------------------------------------------------- reading a chat
def text_of(path):
    try:
        size = os.path.getsize(path)
        if size > LIMIT:
            raise SystemExit(f"{path} has {size / 1e6:,.0f} MB; this script stops at {LIMIT / 1e6:.0f}.")
        with open(path, "rb") as f:
            raw = f.read()
    except FileNotFoundError:
        raise SystemExit(f"There is no file {path} here.")
    except OSError as e:
        raise SystemExit(f"Could not read {path}: {e.strerror}")
    try:
        text = raw.decode("utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig")
    except UnicodeDecodeError as e:
        raise SystemExit(f"{path} is not plain UTF-8 text (byte {e.start:,}).")
    if not text.strip():
        raise SystemExit(f"There is nothing in {path}.")
    return text

def is_result(b):
    return isinstance(b, dict) and b.get("type") == "tool_result"

def words_in(content):
    """The text of a message's content. Pictures and the like have no text and count as nothing."""
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        out = []
        for b in content:
            if isinstance(b, str):
                out.append(b)
            elif is_result(b):
                out.append(words_in(b.get("content")))
            elif isinstance(b, dict) and isinstance(b.get("text"), str):
                out.append(b["text"])
            elif isinstance(b, dict) and b.get("type") == "tool_use":
                out.append(json.dumps(b.get("input"), ensure_ascii=False))
        return "\n".join(out)
    return json.dumps(content, ensure_ascii=False)

def pieces(m):
    """One message can hold results of tools and words of the user. They are two things here: the first can be cleared, the second must stay."""
    c = m.get("content")
    if not isinstance(c, list) or not any(map(is_result, c)):
        return [(None, m)]
    results, rest = [b for b in c if is_result(b)], [b for b in c if not is_result(b)]
    return [("tool", {**m, "content": results})] + ([(None, {**m, "content": rest})] if rest else [])

ROLES = {"system": "system", "developer": "system", "user": "user", "human": "user", "assistant": "assistant", "ai": "assistant", "model": "assistant", "tool": "tool", "function": "tool"}
def read_chat(path):
    text = text_of(path)
    data = None
    try:
        data = json.loads(text)
    except RecursionError:
        raise SystemExit(f"{path} is nested too deeply to be a chat.")
    except ValueError as e:
        lines = [x for x in text.splitlines() if x.strip()]
        if lines[0].lstrip()[:1] == "{" and len(lines) > 1:
            data = []
            for i, line in enumerate(text.splitlines(), 1):
                if line.strip():
                    try:
                        data.append(json.loads(line))
                    except (ValueError, RecursionError) as bad:
                        raise SystemExit(f"{path}, line {i} is not JSON ({str(bad)[:80]}).")
        elif re.search(r"(?im)^(user|human|assistant|ai|system)\s*:", text):
            data = []
            for line in text.splitlines():
                m = re.match(r"(?i)(user|human|assistant|ai|system)\s*:\s?(.*)", line)
                if m:
                    data.append({"role": m[1].lower(), "content": m[2]})
                elif data:
                    data[-1]["content"] += "\n" + line
        elif lines[0].lstrip()[:1] in "[{":
            raise SystemExit(f"{path} is not valid JSON ({str(e)[:100]}).")
        else:
            raise SystemExit(f"{path} is neither JSON nor a text with lines that start with \"User:\" and \"Assistant:\".")
    if isinstance(data, dict):
        data = data.get("messages") if isinstance(data.get("messages"), list) else [data] if "role" in data else None
    if not isinstance(data, list) or not data:
        raise SystemExit(f"{path} holds no list of messages.")
    out = []
    for i, m in enumerate(data, 1):
        role = ROLES.get(str(m.get("role", "")).lower()) if isinstance(m, dict) else None
        if role is None:
            raise SystemExit(f"{path}, message {i}: the role is {str(m.get('role') if isinstance(m, dict) else type(m).__name__)[:40]!r}; it should be system, user, assistant or tool.")
        for kind, raw in pieces(m):
            text, calls = words_in(raw.get("content")), m.get("tool_calls")
            if calls and kind is None:
                text += ("\n" if text else "") + json.dumps(calls, ensure_ascii=False)
            out.append({"role": kind or role, "text": text, "raw": raw, "i": i})
    return out

def exchanges(chat):
    """The chat in pieces that each start with something the user said; a system message stands apart."""
    system, out = [m for m in chat if m["role"] == "system"], []
    for m in chat:
        if m["role"] == "system":
            continue
        if m["role"] == "user" or not out:
            out.append([])
        out[-1].append(m)
    return system, out

LAYOUT = 5  # tokens that the layout puts around each message, about
def size(messages):
    return sum(m.get("n") if "n" in m else tokens(m["text"]) for m in messages) + LAYOUT * len(messages)

# ---------------------------------------------------------------- facts
def plainer(s):
    s = " ".join(s.lower().replace("’", "'").split())
    s = re.sub(r"\b(\d+)(st|nd|rd|th)\b", r"\1", s)
    return re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", s)  # 1,840 and 1840 are the same

def holds(text, alts):
    """One of these stands in the text, as a word of its own: 14 is not found in 2014. Scripts without spaces are searched as they are."""
    text = plainer(text)
    for a in map(plainer, alts):
        free = re.search(r"[\u0e00-\u0eff\u3040-\u30ff\u3400-\u9fff]", a)
        if a and re.search(re.escape(a) if free else r"(?<!\w)" + re.escape(a) + r"(?!\w)", text):
            return True
    return False

def read_facts(path):
    out = []
    for i, line in enumerate(text_of(path).splitlines(), 1):
        if not line.strip() or line.startswith("#"):
            continue
        f = [x.strip() for x in line.split("|")]
        alts = lambda s: [x.strip() for x in s.split(" / ") if x.strip()]
        if len(f) not in (2, 3) or not f[0] or not alts(f[1]):
            raise SystemExit(f"{path}, line {i}: it should be   question | answer / other wording | what must not be in it   (the last part may be left out).")
        out.append({"q": f[0], "ok": alts(f[1]), "not": alts(f[2]) if len(f) == 3 else []})
    if not out:
        raise SystemExit(f"There are no facts in {path}.")
    if len(out) > 1000:
        raise SystemExit(f"{path} has {len(out):,} facts; this script stops at 1,000.")
    return out

def state(text, f):
    """kept, old (only what must not be there), both, or lost."""
    ok, old = holds(text, f["ok"]), holds(text, f["not"])
    return "both" if ok and old else "kept" if ok else "old" if old else "lost"

# ---------------------------------------------------------------- the model
_local = None
def call(messages, most):
    """FILL THIS IN to use another service: messages in, (text, was it cut off?) out. Ask for the likeliest answer (temperature 0)."""
    global _local
    if args.url:
        head = {"Content-Type": "application/json"}
        if os.environ.get("LLM_API_KEY"):
            head["Authorization"] = f"Bearer {os.environ['LLM_API_KEY']}"
        body = {"model": args.model, "messages": messages, "temperature": 0, "max_tokens": most}
        try:
            with urllib.request.urlopen(urllib.request.Request(args.url, json.dumps(body).encode(), head), timeout=args.wait) as r:
                got = json.load(r)
            sent = sum(tokens(m["content"]) for m in messages)
            seen = (got.get("usage") or {}).get("prompt_tokens") or sent
            if seen < 0.6 * sent:
                print(f"  CAREFUL: the server says it read {seen:,} tokens of about {sent:,}. Its window may be smaller than your chat.")
            return (got["choices"][0]["message"].get("content") or "").strip(), got["choices"][0].get("finish_reason") == "length"
        except urllib.error.HTTPError as e:
            raise SystemExit(f"{args.url} answered {e.code}: {e.read(300).decode('utf-8', 'replace')}\nIf it refuses temperature or max_tokens, change them in call() in this file.")
        except (OSError, ValueError, KeyError, IndexError, TypeError, AttributeError) as e:
            if isinstance(e, TimeoutError) or isinstance(getattr(e, "reason", None), TimeoutError):
                raise SystemExit(f"{args.url} gave no answer in {args.wait} seconds. A slow computer with a long chat may need more: --wait 600.")
            raise SystemExit(f"No usable answer from {args.url}: {type(e).__name__} {e}")
    if _local is None:
        try:
            import torch, transformers
            from transformers import AutoModelForCausalLM, AutoTokenizer
        except ImportError:
            raise SystemExit("For --local: pip install torch transformers. Or give an address with --url and --model.")
        name = "Qwen/Qwen2.5-1.5B-Instruct"
        print("loading", name, "(about 3 GB the first time)", flush=True)
        kind = "dtype" if tuple(int(x) for x in transformers.__version__.split(".")[:2]) >= (4, 56) else "torch_dtype"  # renamed in 4.56
        _local = AutoTokenizer.from_pretrained(name), AutoModelForCausalLM.from_pretrained(name, **{kind: torch.bfloat16}).eval()
    t, model = _local
    ids = t(t.apply_chat_template(messages, tokenize=False, add_generation_prompt=True), return_tensors="pt")
    if ids["input_ids"].shape[1] + most > 32768:
        raise SystemExit("This chat is longer than the window of the small local model (32,768 tokens).")
    out = model.generate(**ids, max_new_tokens=most, do_sample=False, temperature=None, top_p=None, top_k=None, repetition_penalty=1.0)
    new = out[0][ids["input_ids"].shape[1]:]
    return t.decode(new, skip_special_tokens=True).strip(), len(new) == most

# ---------------------------------------------------------------- ways to shorten; the requests are the ones this chapter tested
SUMMARY = "Summarize the conversation so far in at most {n} words."
NAMED = "Summarize the conversation so far in at most {n} words. Keep every name, number and date, every decision, every rule or limit, and every open question. If something changed, keep only the newest value. Leave out advice."
NOTES = "List the facts in these messages that will still matter later, one short line each, at most {n} words in all: names, numbers, dates, decisions with the name of the option chosen, limits, changes. Copy names and figures exactly. Leave out advice."
HEADING = "The earlier part of this conversation was shortened to save space. This is what remains of it:\n"
ASK = " Answer in a few words, from this conversation only. If it was not said, answer: not said."
EMPTY = "[Old tool result cleared to save space]"

def plain_messages(messages):
    """Roles and text only, neighbours of one role joined, as every server takes them."""
    out = []
    for m in messages:
        role = "user" if m["role"] == "tool" else m["role"]
        text = ("Tool result:\n" if m["role"] == "tool" else "") + m["text"]
        if out and out[-1]["role"] == role:
            out[-1]["content"] += "\n\n" + text
        else:
            out.append({"role": role, "content": text})
    return out

def with_block(system, block, tail):
    head = "\n\n".join([m["text"] for m in system] + [HEADING + block])
    return [{"role": "system", "text": head, "raw": {"role": "system", "content": head}}] + tail

def ways(system, parts, budget):
    """Every way, one by one: name, messages kept, a remark."""
    flat = lambda ps: [m for p in ps for m in p]
    yield "whole chat", system + flat(parts), ""
    tools = [m for m in flat(parts) if m["role"] == "tool"]
    if len(tools) > args.keep_tools:
        old = {id(m) for m in tools[: len(tools) - args.keep_tools]}
        def clear(m):
            if id(m) not in old:
                return m
            c = m["raw"].get("content")
            results = isinstance(c, list) and any(map(is_result, c))
            return {**m, "text": EMPTY, "n": tokens(EMPTY), "raw": {**m["raw"], "content": [{**b, "content": EMPTY} for b in c] if results else EMPTY}}
        yield "old tool results cleared", system + [clear(m) for m in flat(parts)], f"{len(old)} of {len(tools)} results cleared, no budget"
    n, used = 0, size(system)
    while n < len(parts) and used + size(parts[-n - 1]) <= budget:
        n += 1
        used += size(parts[-n])
    if n:
        yield "last exchanges", system + flat(parts[-n:]), f"{n} of {len(parts)}"
    else:
        print(f"Not even the last exchange fits {budget:,} tokens, so there is nothing to show for that way.")
    if len(parts) <= args.keep:
        print(f"The chat has {len(parts)} exchanges and --keep is {args.keep}, so there is nothing older to shorten.")
        return
    old, tail = parts[:-args.keep] if args.keep else parts, flat(parts[-args.keep:] if args.keep else [])
    said = [m["text"] for p in old for m in p if m["role"] == "user" and m["text"].strip()]
    kept = with_block(system, "The user said:\n" + "\n".join("- " + s for s in said), tail)
    yield "user's words + last", kept, "" if size(kept) <= budget else "over the budget"
    if not (args.url or args.local):
        return
    room = budget - size(with_block(system, "", tail))
    if room < 40:
        print(f"The last {args.keep} exchanges leave {max(0, room):,} tokens for a summary. Take a larger --budget or a smaller --keep.")
        return
    n = max(15, int(room * 0.55))
    head = plain_messages(system)
    if args.url:
        print(f"  each answer may take up to {args.wait} seconds (--wait); there are {2 + -(-len(old) // 4)} to write")
    for name, wording in (("summary + last", SUMMARY), ("summary, kinds named + last", NAMED)):
        print(f"  writing: {name}", flush=True)
        text, cut = call(plain_messages(system + flat(old) + [{"role": "user", "text": wording.format(n=n)}]), room)
        yield name, with_block(system, text, tail), "the summary was CUT OFF" if cut else ""
    print("  writing: notes + last", flush=True)
    parcels = [old[i : i + 4] for i in range(0, len(old), 4)]
    share = max(20, room // len(parcels))
    lines, cuts = [], 0
    for p in parcels:
        talk = "\n".join(f"{m['role'].capitalize()}: {m['text']}" for x in p for m in x)
        text, cut = call(head + [{"role": "user", "content": f"Messages:\n{talk}\n\n{NOTES.format(n=max(10, int(share * 0.55)))}"}], share)
        lines.append(text)
        cuts += cut
    kept = with_block(system, "\n".join(lines), tail)
    yield "notes + last", kept, ", ".join(["over the budget"] * (size(kept) > budget) + [f"{cuts} of {len(parcels)} notes CUT OFF"] * (cuts > 0))

# ---------------------------------------------------------------- numbers
def report(chat, facts, budget=None):
    for m in chat:
        m["n"] = tokens(m["text"])
    whole = size(chat)
    both = len(chat) - len({m["i"] for m in chat})
    print(f"{len(chat) - both:,} messages, about {whole:,} tokens" + (f"; {both:,} of them hold{'s' * (both == 1)} a tool's result and words of the user, and count{'s' * (both == 1)} as one of each" if both else ""))
    for role in ("system", "user", "assistant", "tool"):
        ms = [m for m in chat if m["role"] == role]
        if ms:
            print(f"  {role:<10}{len(ms):>6,} messages {sum(m['n'] for m in ms):>9,} tokens  {sum(m['n'] for m in ms) / max(1, sum(m['n'] for m in chat)):>5.0%}")
    big = sorted(range(len(chat)), key=lambda i: -chat[i]["n"])[:3]
    print("  the largest: " + "; ".join(f"message {chat[i]['i']} ({chat[i]['role']}, {chat[i]['n']:,})" for i in big))
    budget = budget or args.budget or max(1, whole // 3)
    system, parts = exchanges(chat)
    if not parts:
        raise SystemExit("There are only system messages in it, so there is nothing to shorten.")
    if facts:
        there = " ".join(m["text"] for m in chat)
        for f in list(facts):
            if not holds(there, f["ok"]):
                print(f"  Not in the chat at all, so left out: {f['q'][:60]!r}. Is the answer written the same way there?")
                facts.remove(f)
    print(f"\nA budget of {budget:,} tokens for what is kept" + (f"; {len(facts)} fact{'s' * (len(facts) > 1)} looked for" if facts else ""))
    rows = []
    for name, kept, remark in ways(system, parts, budget):
        text = "\n".join(m["text"] for m in kept)
        rows.append((name, kept, remark, [state(text, f) for f in facts]))
    asked = {}
    if args.ask and facts:
        print(f"  asking {len(facts)} question{'s' * (len(facts) > 1)} {len(rows)} times", flush=True)
        for name, kept, _, _ in rows:
            asked[name] = [state(call(plain_messages(kept + [{"role": "user", "text": f["q"] + ASK}]), 200)[0], f) == "kept" for f in facts]
    print(f"\n  {'':<30}{'tokens':>8}" + (f"{'facts in the text':>20}" if facts else "") + (f"{'answered right':>17}" if asked else ""))
    for name, kept, remark, got in rows:
        line = f"  {name:<30}{size(kept):>8,}"
        if facts:
            line += f"{got.count('kept') + got.count('both'):>11} of {len(facts):<5}"
        if asked:
            line += f"{sum(asked[name]):>11} of {len(facts):<5}"
        beside, only = got.count("both"), got.count("old")
        print(line + "  " + "; ".join(x for x in (remark, f"{beside} of them beside what must not be there: which one holds?" if beside and name != "whole chat" else "", f"{only} with only what must not be there" if only else "") if x))
    if facts:
        print("\nLost:" + ("" if any(s in ("lost", "old") for _, _, _, got in rows[1:] for s in got) else " nothing"))
        for name, _, _, got in rows[1:]:
            gone = [f["q"] for f, s in zip(facts, got) if s in ("lost", "old")]
            if gone:
                print(f"  {name}: " + "; ".join(g[:70] for g in gone[:6]) + (f"; and {len(gone) - 6} more" if len(gone) > 6 else ""))
        print("A fact counts as there when its words are. Whether the text says the right thing about it, only reading tells: read one shortened chat.")
    return rows

def joined(kept):
    """The messages as they came: what was split for counting is one message again."""
    out, last = [], None
    for m in kept:
        if last is not None and m.get("i") == last:
            out[-1] = {**out[-1], "content": out[-1]["content"] + m["raw"]["content"]}
        else:
            out.append(m["raw"])
        last = m.get("i")
    return out

def write_out(rows):
    for name, kept, _, _ in rows[1:]:
        path = f"{args.out}-{re.sub('[^a-z]+', '-', name.lower()).strip('-')}.json"
        try:
            with open(path, "x", encoding="utf-8") as f:  # x: never over a file that is there
                json.dump(joined(kept), f, ensure_ascii=False, indent=1)
            print("wrote", path)
        except FileExistsError:
            print(f"{path} is there already, so nothing was written to it.")
        except OSError as e:
            raise SystemExit(f"Could not write {path}: {e.strerror}")

if args.chat:
    chat = read_chat(args.chat)
    facts = read_facts(args.facts) if args.facts else []
    tok = tokenizer()
    rows = report(chat, facts)
    if args.out:
        write_out(rows)
    if not facts:
        print("\nNow write down what this chat must not forget, one fact a line, and give the file with --facts.")
    elif not (args.url or args.local):
        print("\nSummaries need a model: --url and --model, or --local.")
    raise SystemExit

# ---------------------------------------------------------------- with no file: this chapter
# One of its 16 chats, written by us, with the three texts that Qwen2.5-1.5B made of its first 12 exchanges.
CHAT = """
User: I am opening a small cafe near the station. There is room for 19 seats.
Assistant: Small is good, since it always looks full. With so few places, takeaway will carry you, so put the counter where people see it from the door. Think about the morning first: how many coffees can one person make in the ten minutes before a train? That sets your limit.
User: The rent is 1,480 a month and I want to know if that works.
Assistant: Work backwards. If about a tenth of what you take goes on rent, you need roughly ten times that a month. Divide by the days you open and by what one person spends. Then stand outside for three mornings and count. If the count is far lower, talk about the rent again.
User: My first employee is Rosalind Achterberg, she was a baker.
Assistant: That is worth a lot. Let her decide on two things that nobody else nearby has, and make them every day in small numbers. It is better to be sold out at two than to throw things away at six. Agree early on hours and on who opens, because early mornings wear people out.
User: Which coffee machine would you get?
Assistant: Three sensible ways. The Velletri with two groups is the classic, bought used and serviced. The Kestrel Mini is one group, new and simple. The Orbis is automatic and quick, but costs a lot to repair. Ask who comes when it breaks on a Saturday. That is the real question.
User: The first one then, used.
Assistant: Good, any technician knows it. Have it serviced before the first day, with new seals, and ask for the date of the last boiler check. You need a water filter as well, as hard water kills more machines than age. Leave a hand's width free behind it, for whoever repairs it.
User: The landlord allows no smell of frying, it is in the contract.
Assistant: Then keep to the oven, the grill plate and cold things. Soups are fine, and toasted bread smells good to everybody. Tell your baker before she plans the menu. If you ever take over the next room, ask for that line to be changed. Write down any complaint and what you did.
User: We open at 6.30 in the morning.
Assistant: Then somebody has to be there an hour before, to heat the machine and to bake. Put out the chairs last. Offer something for people who have ninety seconds: filter coffee that is ready, and a bun in a bag. Those who come early come every day, so learn their names.
User: How do I set the prices?
Assistant: Add up what goes into a cup, with the milk, the lid and what gets spilled, and multiply by about four. Then look at what others near the station ask. Be a little dearer than the worst and a little cheaper than the best. Round to coins that people have in their pocket.
User: What about the tables outside?
Assistant: You need a permit from the town, and often a drawing with measurements. Leave enough room for a pram to pass. Light tables get stolen or blown over, heavy ones ruin your back, so chain them together at night. Ask your neighbours first, it costs nothing and helps with the town.
User: The trains changed. We open at 5.50 from now on.
Assistant: Then the first hour needs one person only, with everything prepared on the evening before. Talk with your baker about it, since it moves her night. Change the sign on the door, the map services and the note at the station. After a month, look at whether the early trade pays for the light.
User: Do I need music?
Assistant: Quiet in the morning, a little more after nine. You need a licence for it, which is cheap for a small room. Avoid words while people read. Choose a list that lasts longer than a shift, or your staff will hate you. On rainy days people stay longer, so make it warm.
User: How do I tell the neighbourhood?
Assistant: Open the door while you are still painting and talk to those who look in. A sheet in the window with the day is enough. Give a free coffee to the people who work nearby, such as the station staff and the bookshop. They will send others to you for years.
User: The inspector comes on the 11th, she says.
Assistant: Have the papers in one folder: the plan of the room, the training, the list of what is cleaned and when. A thermometer in each fridge with a sheet next to it always makes a good impression. Ask her what others get wrong. Inspectors like that question, and you learn something.
User: What have I forgotten?
Assistant: Probably change for the till, a second key with somebody you trust, and a plan for the day when you are ill. Take out insurance against broken glass. Try one full morning with friends as guests, and let them be difficult. Write down what was missing. It is always the teaspoons.
"""
FACTS = """
How much is the monthly rent? | 1,480 / 1480
What is the name of my first employee? | Rosalind / Achterberg
At what time do we open now? | 5.50 / 5:50 | 6.30 / 6:30
Which smell does the landlord not allow? | frying / fried / fry
Which coffee machine did we choose? | Velletri | Kestrel / Orbis
On which day of the month does the inspector come? | 11 / 11th / eleventh
"""
WRITTEN = {
    "summary + last": "The cafe is small, with 19 seats, and the rent is 1,480 a month. The cafe opens at 5:30 in the morning, and the first employee is Rosalind Achterberg, a baker. The cafe needs a coffee machine, a table outside, and music. The cafe needs to be advertised to the neighborhood.",
    "summary, kinds named + last": "The cafe is small, with 19 seats. The rent is 1,480 a month. The cafe opens at 5:30 in the morning. The landlord allows no smell of frying. The first employee is Rosalind Achterberg, a baker. The coffee machine is a Velletri with two groups. The price is set by adding up what goes into a cup and multiplying by about four. The tables outside need a permit and a drawing with measurements. The trains changed, so the cafe opens at 5:50 in the morning. The first hour needs one person only. The cafe needs music, but it costs nothing. The cafe needs to tell the neighbourhood, but it costs nothing.",
    "notes + last": "- Rent: $1,480\n- Opening hours: 7:00 AM - 10:00 PM\n- First employee: Rosalind Achterberg\n- Coffee machine: Orbis (automatic and quick)\n1. Landlord allows no frying smell.\n2. Open at 6:30 AM.\n3. Baked goods are ready in 90 seconds.\n4. Prices are set at about four times the cost of ingredients.\n5. Offer filter coffee and a bun for early arrivals.\n6. Prices are slightly higher than the worst and slightly lower than the\n- Permit needed for tables outside\n- Town requires permit and drawing\n- Prams need space, tables chained at night\n- Trains open at 5:30, first hour with one person\n- Sign change needed for early trade\n- Quiet in morning, more after 9\n- Music licence required, cheap for small room\n- Rainy",
}
# The marks of all runs. Chats: five old facts and one recent, 16 times; 1 is right. Questions: one mark each.
CHATS = {
    "whole chat": "n11n11111n11111111n1nnn1n1nnb1n1nn01n11nn111nnn111111111nno1n11n01111nn11111o111n11nn1n11n111nn1",
    "user's words + last": "111nn111nnnn1111n111n1n11111nn1111n11111nn11nn0n11o10111o1n11111n11111n11111n111o1011111n1111nn1",
    "notes + last": "n11n1111nn1111on1111nnb1n10n01n1o1n11101o1nnnn01111101n1nnn111nnb111n011111n111nn0n11nobn111onn1",
    "summary, kinds named + last": "1n1nn11n1n111n1nn1n1nnb1n11nb1nn1101111111nnonnnnnnnn1n1on01n1nn111nnnn11n111110n1n111n11n11nnn1",
    "summary + last": "111n01nnnn1n1nnnn11nnnn1nnnnn1n11101110nn1nnnnn11nnnn1n1nn01nnnnn1nnnnn11nn1n110n1b11nn1n1111nn1",
    "last exchanges": "nnnnn1nn1nn1nnnnn1nnnnn1nnnnnnn11nn1nn1nn1nnnnn1nnnnn1nnnnn1nnnnn1nnnnn1nnnnnnnnn0n1nnnnnnnnnnn1",
}
IN_TEXT = {
    "user's words + last": "1111-1111-1111-1111-1111-1111-1111-1111-1111-1111-1111-1111-1111-1111-1111-1111-",
    "notes + last": "-111111o1111o-1111-b-1--b1111b11o1o--b1-1111--11--1111b11b-1111-11---b1-o--11b1-",
    "summary, kinds named + last": "1-1--1-1-11-1---11-b-11-b--11-11111--1b----1--1o---11-11----1-11b1--1b11--11111-",
    "summary + last": "111------11----1---------1111-11------1-1--1--1------------o1-11-1--1b1----111--",
}
CLUTTER = {
    "old results cleared": "10m0110010001m1100111010100011101101111001111100110100011111",
    "kept, about something else": "10m0010010001m0100101110110011101101110000001010110100001100",
    "kept, about nearly the same": "10m011101010101100001010100000101000010000011100000100000101",
}
ORDER = {
    "instructions, documents, question": "001011001000101100101000000100101011100000110001000110001111",
    "documents, instructions, question": "000011001000101100101000000111101011110000110001000010010100",
    "instructions, question, documents": "000001011000100100000010000000001000000000010001000000000100",
}
INBOX = {
    "one line": ["01110000x0001000010x111100011000111x1111001001x0111110011100001011011000000100x1"],
    "with rules": ["111111110001100111111111000101111011111100010010111111111100011011011101000111x1", "11111111100010011111111110011111111111110001101011111101110101111111111100010011", "11111111x000100111111111100111111011110100000000111111011100011011111101000111x1"],
    "with five examples": ["11111111011111010111111100011110101000100000001011111111111001101101101101010010", "111111110101110101111011001010001010101110001011111111111101111011111110000110x0", "1111111101111101111111110001111001100010001100101111111111010010110010x0000100x0"],
    "with both": ["11111111001110011111111110011111111011111001101111111111111011101101111101111011", "11101111100010011111111100110111101011111000101011111111110111111011111111110000", "111111110011110111111111000111111110011000000001111111111100111010001001000110x0"],
}

T = {16: 2.131, 80: 1.990}  # Student's t, for the chats and the messages

def luck(d, unit):
    """The mean of paired differences, one whole number a chat or message, with its 95% t interval; and how often a gap at least as large comes up if the sign of each is tossed."""
    n, m = len(d), sum(d) / len(d)
    half = T[n] * math.sqrt(sum((x - m) ** 2 for x in d) / (n - 1) / n)
    sums = {0: 1.0}
    for x in d:
        new = {}
        for s, p in sums.items():
            for y in (s + x, s - x):
                new[y] = new.get(y, 0) + p / 2
        sums = new
    p = sum(q for s, q in sums.items() if abs(s) >= abs(sum(d)))
    return f"{100 * m / unit:+.0f} points ({100 * (m - half) / unit:+.0f} to {100 * (m + half) / unit:+.0f}), p = {p:.3f}"

def wilson(k, n, z=1.96):
    mid, half = (k + z * z / 2) / (n + z * z), z * math.sqrt(k * (n - k) / n + z * z / 4) / (n + z * z)
    return mid - half, mid + half

def yes_no(a, b):
    """Two rows of marks for the same questions: the gap with Newcombe's interval (method 10), and the exact McNemar test."""
    n = len(a)
    one, two = [x == "1" for x in a], [x == "1" for x in b]
    both, first, second = sum(x and y for x, y in zip(one, two)), sum(x and not y for x, y in zip(one, two)), sum(y and not x for x, y in zip(one, two))
    p, q, side = sum(one) / n, sum(two) / n, math.sqrt(sum(one) * (n - sum(one)) * sum(two) * (n - sum(two)))
    (l1, u1), (l2, u2) = wilson(sum(one), n), wilson(sum(two), n)
    r = both * (n - both - first - second) - first * second
    f = (max(r - n / 2, 0) if r > 0 else r) / side if side else 0
    lo = p - q - math.sqrt(max(0, (p - l1) ** 2 - 2 * f * (p - l1) * (u2 - q) + (u2 - q) ** 2))
    hi = p - q + math.sqrt(max(0, (u1 - p) ** 2 - 2 * f * (u1 - p) * (q - l2) + (q - l2) ** 2))
    chance = min(1, 2 * sum(math.comb(first + second, k) for k in range(min(first, second) + 1)) / 2 ** (first + second))
    return f"{100 * (p - q):+.0f} points ({100 * lo:+.0f} to {100 * hi:+.0f}), p = {chance:.3f}"

def old(marks, size):
    return [marks[i : i + 5].count("1") for i in range(0, len(marks), size)]

tok = tokenizer()
chat, role = [], None
for i, line in enumerate(CHAT.strip().split("\n"), 1):
    who, _, text = line.partition(": ")
    chat.append({"role": who.lower(), "text": text, "i": i, "raw": {"role": who.lower(), "content": text}})
facts = []
for line in FACTS.strip().split("\n"):
    f = [x.strip().split(" / ") for x in line.split("|")]
    facts.append({"q": f[0][0], "ok": f[1], "not": f[2] if len(f) > 2 else []})
print("1. ONE CHAT: a cafe opens. Its first 12 exchanges hold five facts, the last two a sixth.\n")
report(chat, facts, 400)
_, parts = exchanges(chat)
print("\nAnd what Qwen2.5-1.5B wrote, by the same search for words:")
for name, text in WRITTEN.items():
    kept = with_block([], text, [m for p in parts[-2:] for m in p])
    got = [state("\n".join(m["text"] for m in kept), f) for f in facts]
    print(f"  {name:<30}{size(kept):>8,}{got.count('kept') + got.count('both'):>11} of {len(facts)}")
print("\nThe summary on the request that names what to keep:\n" + WRITTEN["summary, kinds named + last"])

n = len(old(CHATS["whole chat"], 6))
print(f"\n2. ALL {n} CHATS: {5 * n} old facts, answered by Qwen2.5-1.5B, and still in the text (marked by reading)")
for name, marks in CHATS.items():
    print(f"  {name:<30}{sum(old(marks, 6)):>5} right{sum(old(IN_TEXT[name], 5)) if name in IN_TEXT else 5 * n if name == 'whole chat' else '':>8}" + (" in the text" if name in IN_TEXT or name == "whole chat" else ""))
gap = lambda a, b: luck([x - y for x, y in zip(old(CHATS[a], 6), old(CHATS[b], 6))], 5)
print("  user's words against the better summary:", gap("user's words + last", "summary, kinds named + last"))
print("  better request against the plain one:   ", gap("summary, kinds named + last", "summary + last"))
print("  whole chat against the user's words:    ", gap("whole chat", "user's words + last"))
miss = [m for i, m in enumerate(CHATS["whole chat"]) if i % 6 < 5 and m != "1"]
print(f"  the whole chat's misses: {miss.count('n')} of {len(miss)} are answers of not said, which our question allowed. Asked without that way out, it and the user's words got about the same (see the page).")

for title, arms, first in (
    ("3. OLD SEARCH RESULTS: right answers", CLUTTER, "old results cleared"),
    ("4. ORDER: right answers", ORDER, "instructions, documents, question"),
):
    print(f"\n{title} of {len(arms[first])}")
    for name, marks in arms.items():
        print(f"  {name:<36}{marks.count('1'):>4}" + ("" if name == first else "   against the first: " + yes_no(marks, arms[first])))

print(f"\n5. RULES OR EXAMPLES: messages sorted right of {len(INBOX['one line'][0])}, three versions each")
for name, versions in INBOX.items():
    print(f"  {name:<36}" + "".join(f"{v.count('1'):>4}" for v in versions))
each = lambda name: [sum(v[i] == "1" for v in INBOX[name]) for i in range(len(INBOX[name][0]))]
print("  examples against rules:", luck([x - y for x, y in zip(each("with five examples"), each("with rules"))], 3))
print("\nIn brackets: the range that luck leaves open. p: how often luck alone makes a gap at least as large. Below 0.05, and zero outside the range: we call that clear. These are the main runs; the page has them with other settings, too.")
print("Now your own chat:  python context-engineering.py chat.json")
