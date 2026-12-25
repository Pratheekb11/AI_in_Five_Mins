# The context window: count it, budget it, test it. From AI in Five, chapter 19 of the AI engineer track.
# Counts the tokens of your own files, says whether they fit with room left for an answer,
# works out what a chat sends, and tests whether your model finds a fact wherever it sits.
#
#   Python 3.9 or newer, and: pip install tokenizers
#   python context-window.py                                  # this chapter's sums, in seconds, after a 7 MB download
#   python context-window.py notes.txt data.json              # tokens in your files, and what is left of the window
#   python context-window.py notes.txt --window 32768 --instructions 400 --history 3000 --question 60 --room 1500
#   python context-window.py --turns 30 --asked 40 --wrote 300 --price-in 1.00 --price-out 5.00    # a chat; prices a million tokens, from your provider's page
#   python context-window.py --places --url http://localhost:11434/v1/chat/completions --model NAME   # any server that speaks this common format
#   python context-window.py --places                         # no server: Qwen2.5-0.5B on your own CPU, about five minutes (pip install torch transformers)
#   python context-window.py --mine questions.jsonl --url ... --model NAME    # the same test on your own questions and passages, with or without --url
#
# questions.jsonl holds one question a line; its first passage is the one with the answer, the others are what your search returns with it:
#   {"question": "When may I send it back?", "answers": ["30 days", "thirty days"], "passages": ["You have 30 days ...", "Shipping takes ...", "Gift cards ..."]}
#
# Token counts are for one tokenizer, Qwen2.5's unless you give another (--tokenizer mistral-community/pixtral-12b, or
# a tokenizer.json on disk). Another model counts differently: for a hosted one, use its provider's own counter.
# Text files of up to 20 MB. A PDF or a Word file must be turned into text first.

import argparse, json, math, os, random, re, sys, urllib.error, urllib.request

LIMIT = 20_000_000
ap = argparse.ArgumentParser(description="Count tokens, budget a context window, test a model for lost facts.")
ap.add_argument("files", nargs="*")
ap.add_argument("--tokenizer", default="Qwen/Qwen2.5-0.5B-Instruct", help="a model on huggingface.co with a tokenizer.json, or such a file on disk")
ap.add_argument("--window", type=int, default=32768, help="the window of your model, in tokens")
ap.add_argument("--instructions", type=int, default=300)
ap.add_argument("--history", type=int, default=0)
ap.add_argument("--question", type=int, default=50)
ap.add_argument("--room", type=int, default=1000, help="tokens kept free for the answer")
ap.add_argument("--turns", type=int, help="work out a chat of so many turns")
ap.add_argument("--asked", type=int, default=40, help="tokens in a user's message, on average")
ap.add_argument("--wrote", type=int, default=300, help="tokens in an answer, on average")
ap.add_argument("--price-in", type=float, help="what a million tokens sent cost")
ap.add_argument("--price-out", type=float, help="what a million tokens written cost")
ap.add_argument("--places", action="store_true", help="the position test, on lists of random keys")
ap.add_argument("--mine", metavar="FILE", help="the position test on your own questions: a .jsonl file, see the top of this script")
ap.add_argument("--few", type=int, default=5, help="with --mine: how many passages the short prompt has")
ap.add_argument("--pairs", type=int, default=60, help="lines in the test's list")
ap.add_argument("--tries", type=int, default=20, help="lists to try, the same at every place")
ap.add_argument("--url", help="an address that takes chat completions; a key, if it needs one, in the variable LLM_API_KEY")
ap.add_argument("--model", default="", help="the model's name at that address")
args = ap.parse_args()
if min(args.instructions, args.history, args.question, args.asked, args.wrote) < 0:
    ap.error("token counts cannot be below zero")
if args.window < 1 or args.room < 1:
    ap.error("--window and --room: at least 1")
if args.turns is not None and not 1 <= args.turns <= 100_000:
    ap.error("--turns: 1 to 100000")
if (args.price_in or 0) < 0 or (args.price_out or 0) < 0:
    ap.error("a price cannot be below zero")
if not 3 <= args.pairs <= 5000 or not 5 <= args.tries <= 1000:
    ap.error("--pairs: 3 to 5000, --tries: 5 to 1000")
if args.few < 1:
    ap.error("--few: at least 1")
if args.url and not re.match(r"https?://", args.url):
    ap.error("--url must start with http:// or https://")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(errors="replace")

# 1. Counting. A tokenizer is a file; the library reads it.
def tokenizer():
    try:
        from tokenizers import Tokenizer
    except ImportError:
        print("No 'tokenizers' library here (pip install tokenizers), so every count below is a guess: letters / 4.\nThat can be far off: for tables of figures and for Hindi it is less than half the truth.\n")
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
            except OSError as e:
                raise SystemExit(f"Could not download it ({e}). Is the name right, and may anybody read it? You can also save the file yourself and pass it with --tokenizer.")
            os.replace(path + ".part", path)
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f) | {"truncation": None, "padding": None}  # some files carry a length limit, and would cut your text without a word
        tok = Tokenizer.from_str(json.dumps(data))
        tok = tok.compile() if hasattr(tok, "compile") else tok  # version 1 of the library wants this, earlier ones do not know it
        tok.encode("a", add_special_tokens=False).ids
    except Exception as e:
        raise SystemExit(f"{path} is not a tokenizer file this library can read: {str(e)[:120]}")
    return tok

tok = None
def tokens(text):
    text = text.encode("utf-8", "replace").decode()  # half a character, which JSON can hold, becomes a question mark
    if tok is None:
        return math.ceil(len(text) / 4)
    return len(tok.encode(text, add_special_tokens=False).ids)

def text_of(path):
    """A file as text. A byte-order mark at its start is dropped."""
    try:
        size = os.path.getsize(path)
        if size > LIMIT:
            raise SystemExit(f"{path} has {size / 1e6:,.0f} MB; this script stops at {LIMIT / 1e6:.0f}. Cut a part out and count that: the rest will be much alike.")
        with open(path, "rb") as f:
            raw = f.read()
    except FileNotFoundError:
        raise SystemExit(f"There is no file {path} here.")
    except OSError as e:
        raise SystemExit(f"Could not read {path}: {e.strerror}")
    code = "utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig"
    try:
        text = raw.decode(code)
    except UnicodeDecodeError as e:
        raise SystemExit(f"{path} is not plain UTF-8 text (byte {e.start:,}). A PDF, a Word file or a picture must be turned into text first.")
    if "\0" in text:
        raise SystemExit(f"{path} holds zero bytes, so it is not plain text.")
    return text

def shorter(text):
    """The same data written with fewer tokens, if the file is JSON: on one line, and with each name written once when it is a list of flat rows."""
    try:
        data = json.loads(text)
    except (ValueError, RecursionError):
        return []
    out = [("the same JSON on one line, no spaces", json.dumps(data, ensure_ascii=False, separators=(",", ":")))]
    if isinstance(data, list) and data and all(isinstance(r, dict) and not any(isinstance(v, (dict, list)) for v in r.values()) for r in data):
        names = list(dict.fromkeys(k for r in data for k in r))
        out.append(("JSON with each name written once", once(names, [[r.get(n) for n in names] for r in data])))
        out.append(("the same rows as CSV", csv_of(names, [["null" if n in r and r[n] is None else r.get(n) for n in names] for r in data])))
    return out

def once(names, rows):
    return json.dumps({"names": names, "rows": rows}, ensure_ascii=False, separators=(",", ":"))

def csv_of(names, rows):
    import csv, io
    s = io.StringIO()
    w = csv.writer(s, lineterminator="\n")
    w.writerow(names)
    w.writerows(rows)
    return s.getvalue()

# 2. The budget: window = instructions + history + documents + question + room for the answer.
def budget(docs):
    parts = [("instructions", args.instructions), ("history", args.history), ("documents", docs), ("question", args.question), ("room for the answer", args.room)]
    print(f"\nA window of {args.window:,} tokens")
    for name, n in parts:
        print(f"  {name:<20} {n:>10,}  {n / args.window:>6.1%}")
    left = args.window - sum(n for _, n in parts)
    if left >= 0:
        print(f"  {'left over':<20} {left:>10,}  {left / args.window:>6.1%}")
    else:
        print(f"IT DOES NOT FIT: {-left:,} tokens too many. Documents may have {max(0, docs + left):,}, not {docs:,}.")
    print("The layout around each message adds a few tokens more, and tools, pictures and a model's hidden reasoning count too.")
    return left >= 0

# 3. A chat. Every call sends everything said so far. sent = turns x instructions + asked x n(n+1)/2 + wrote x n(n-1)/2
def chat(turns, asked, wrote, system):
    sent = turns * system + asked * turns * (turns + 1) // 2 + wrote * turns * (turns - 1) // 2
    said = system + turns * (asked + wrote)
    print(f"\nA chat of {turns:,} turns, {asked:,} tokens asked and {wrote:,} written each time, {system:,} of instructions")
    print(f"  the whole conversation   {said:>12,} tokens")
    print(f"  sent over all the calls  {sent:>12,} tokens, {sent / said:.1f} times the conversation")
    print(f"  written                  {turns * wrote:>12,}")
    if said > args.window:
        n = next(t for t in range(1, turns + 1) if system + t * (asked + wrote) - wrote + args.room > args.window)
        print(f"  From turn {n:,} on it no longer fits a window of {args.window:,} with {args.room:,} free for the answer: something is cut or refused.")
    if args.price_in is not None or args.price_out is not None:
        cost = (sent * (args.price_in or 0) + turns * wrote * (args.price_out or 0)) / 1e6
        print(f"  At your prices {cost:,.4f}, if nothing is cached: providers sell the repeated start for less when asked to cache it.")

# 4. The position test: one line of a list is wanted, the same line, first, in the middle, and last.
_local = None
seen = {"cut": False, "read": 0}  # was the last answer cut off, and the longest prompt the server says it read
def ask(prompt):
    """FILL THIS IN to test another model: take a prompt, return the model's answer as text. Ask for the likeliest answer (temperature 0)."""
    global _local
    seen["cut"] = False
    if args.url:
        head = {"Content-Type": "application/json"} | ({"Authorization": f"Bearer {os.environ['LLM_API_KEY']}"} if os.environ.get("LLM_API_KEY") else {})
        body = {"model": args.model, "messages": [{"role": "user", "content": prompt}], "temperature": 0, "max_tokens": 200}
        try:
            with urllib.request.urlopen(urllib.request.Request(args.url, json.dumps(body).encode(), head), timeout=300) as r:
                got = json.load(r)
            seen["cut"] = got["choices"][0].get("finish_reason") == "length"
            seen["read"] = max(seen["read"], (got.get("usage") or {}).get("prompt_tokens") or 0)
            return got["choices"][0]["message"].get("content") or ""
        except urllib.error.HTTPError as e:
            raise SystemExit(f"{args.url} answered {e.code}: {e.read(300).decode('utf-8', 'replace')}\nIf it refuses temperature or max_tokens, change them in ask() in this file.")
        except (OSError, ValueError, KeyError, IndexError, TypeError, AttributeError) as e:
            raise SystemExit(f"No usable answer from {args.url}: {type(e).__name__} {e}")
    if _local is None:
        try:
            import torch
            from transformers import AutoModelForCausalLM, AutoTokenizer
        except ImportError:
            raise SystemExit("Give an address with --url and --model, fill in ask() in this file, or: pip install torch transformers")
        name = "Qwen/Qwen2.5-0.5B-Instruct"
        print("loading", name, "(about 1 GB the first time)", flush=True)
        _local = AutoTokenizer.from_pretrained(name), AutoModelForCausalLM.from_pretrained(name).eval()
    t, model = _local
    ids = t(t.apply_chat_template([{"role": "user", "content": prompt}], tokenize=False, add_generation_prompt=True), return_tensors="pt")
    out = model.generate(**ids, max_new_tokens=60, do_sample=False, temperature=None, top_p=None, top_k=None, repetition_penalty=1.0)  # 1.1, its own setting, loses fewer: try it
    new = out[0][ids["input_ids"].shape[1]:]
    seen["cut"] = len(new) == 60
    return t.decode(new, skip_special_tokens=True)

def gap(a, b):
    """Difference of two paired shares with a 95% interval (Newcombe's method 10), suited to right-or-wrong answers to the same questions."""
    n, z = len(a), 1.959964
    def wilson(k):
        p, c = k / n, 1 + z * z / n
        m, h = (p + z * z / (2 * n)) / c, z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / c
        return p, m - h, m + h
    (p, l1, u1), (q, l2, u2) = wilson(sum(a)), wilson(sum(b))
    both, neither = sum(x and y for x, y in zip(a, b)), sum(not x and not y for x, y in zip(a, b))
    only_a, only_b = sum(a) - both, sum(b) - both
    side = math.sqrt(sum(a) * (n - sum(a)) * sum(b) * (n - sum(b)))
    r = both * neither - only_a * only_b
    r = (max(r - n / 2, 0) if r > 0 else r) / side if side else 0
    low = math.sqrt(max(0, (p - l1) ** 2 - 2 * r * (p - l1) * (u2 - q) + (u2 - q) ** 2))
    high = math.sqrt(max(0, (u1 - p) ** 2 - 2 * r * (u1 - p) * (q - l2) + (q - l2) ** 2))
    return p - q, p - q - low, p - q + high

def size(prompts):
    """The longest prompt, against the window: a list that the server cuts looks just like lost facts."""
    n = max(tokens(p) for p in prompts)
    print(f"The longest prompt has about {n:,} tokens, by {args.tokenizer if tok else 'the guess of four letters a token'}.")
    if n + 200 > args.window:
        print(f"THAT IS TOO LONG for a window of {args.window:,} (--window), with 200 for the answer. What is cut would count as lost.")
    elif args.url:
        print("Is your server's own window larger than that? Some start small, whatever the model could take: Ollama at 4k on many machines.")
    return n

def report(settings, hits, gaps, missed, longest):
    """How often each setting was right, the gaps between them, and some misses to read. hits: for each setting, right or wrong, question by question."""
    n = len(next(iter(hits.values())))
    print()
    for s in settings:
        print(f"  {s:<44}{sum(hits[s]):>5} of {n}")
    for a, b in gaps:
        d, lo, hi = gap(hits[a], hits[b])
        points = lambda x: f"{round(100 * x):+d}"
        print(f"  {a} minus {b}: {points(d)} points (95% interval {points(lo)} to {points(hi)}){'' if lo > 0 or hi < 0 else ', could be luck'}")
    if seen["read"] and seen["read"] < 0.6 * longest:
        print(f"  CAREFUL: the server says it read {seen['read']:,} tokens at most, of about {longest:,}. It may have cut your prompt.")
    if missed:
        cut = sum(m[3] for m in missed)
        empty = sum(not m[2].strip() for m in missed)
        if cut or empty:
            print(f"  Of {len(missed)} misses, {cut} were cut off and {empty} came back empty. A model that thinks first may need more than the room in ask().")
        print("\nRead some misses. Is the answer wrong, or right in another form, or was it cut off?")
        for s, want, got, _ in random.Random(0).sample(missed, min(4, len(missed))):
            print(f"  {s}: wanted {want[:40]}, got {got.strip()[:90]!r}")

def try_all(items, build, right, settings, gaps):
    """Every setting on every item: build(item) gives a prompt for each setting, right(item, answer) marks it."""
    longest = size([p for x in items for p in build(x).values()])
    hits, missed = {s: [] for s in settings}, []
    for k, x in enumerate(items):
        for s, prompt in build(x).items():
            got = ask(prompt)
            hits[s].append(right(x, got))
            if not hits[s][-1]:
                missed.append((s, x["want"], got, seen["cut"]))
        if k == 0 or (k + 1) % 10 == 0:
            print(f"  {k + 1} of {len(items)}", flush=True)
    report(settings, hits, gaps, missed, longest)

def places():
    n = args.pairs
    where = {"first": 0, "middle": n // 2, "last": n - 1}
    print(f"\n{args.tries} lists of {n} random keys and values. One key is asked for; its line stands first, in the middle or last.", flush=True)
    items = []
    for k in range(args.tries):
        r = random.Random(k)
        found = set()
        while len(found) < 2 * n:
            found.add(f"{r.getrandbits(32):08x}")
        s = sorted(found)
        r.shuffle(s)
        lines = list(zip(s[:n], s[n:]))
        items.append({"key": lines[0][0], "want": lines[0][1], "line": lines[0], "rest": lines[1:]})
    def build(x):
        out = {}
        for twice in (False, True):
            for w, at in where.items():
                data = json.dumps(dict(x["rest"][:at] + [x["line"]] + x["rest"][at:]), indent=1)
                key = f'Key: "{x["key"]}"\n'
                before = key + "\n" if twice else ""
                out[w + (", key asked before too" if twice else "")] = f"Extract the value corresponding to the specified key in the JSON object below.\n\n{before}JSON data:\n{data}\n\n{key}Corresponding value:"
        return out
    try_all(items, build, lambda x, got: x["want"] in got, list(build(items[0])), [("first", "middle"), ("last", "middle"), ("first", "last")])
    print(f"\nWith {args.tries} lists only a large gap shows; for smaller ones take more: --tries 100.\nNow your own questions, 60 to 100 of them: --mine. A model that copies a string from a list may still miss a fact among passages.")

def questions(path):
    out = []
    for i, line in enumerate(text_of(path).splitlines(), 1):
        if not line.strip():
            continue
        try:
            x = json.loads(line)
        except (ValueError, RecursionError) as e:
            raise SystemExit(f"{path}, line {i} is not JSON ({str(e)[:80]}). One question a line, as at the top of this script.")
        texts = lambda v, least: isinstance(v, list) and len(v) >= least and all(isinstance(t, str) and t.strip() for t in v)
        if not (isinstance(x, dict) and isinstance(x.get("question"), str) and x["question"].strip() and texts(x.get("answers"), 1) and texts(x.get("passages"), 3)):
            raise SystemExit(f"{path}, line {i}: it needs a question, a list of answers, and a list of at least three passages, the first with the answer.")
        if not holds(x["answers"], x["passages"][0]):
            print(f"Line {i}: none of its answers stands in its first passage. Is the right one first?")
        out.append({"q": x["question"].strip(), "answers": x["answers"], "want": x["answers"][0], "right": x["passages"][0], "rest": x["passages"][1:]})
    if not 5 <= len(out) <= 1000:
        raise SystemExit(f"{path} has {len(out)} questions; this test takes 5 to 1000, and says little below 60.")
    return out

def holds(answers, text):
    """An accepted answer stands in the text: capitals and spaces do not count, and 14 is not found in 2014."""
    text = " ".join(text.lower().split())
    return any(re.search(r"(?<![a-z0-9])" + re.escape(" ".join(a.lower().split())) + r"(?![a-z0-9])", text) for a in answers)

def mine(path):
    items = questions(path)
    few = f"middle, only {args.few} passages"
    settings = ["first", "middle", "last", "middle, question asked before too"] + ([few] if all(len(x["rest"]) >= args.few for x in items) else [])
    def build(x):
        def prompt(rest, at, twice=False):
            shown = "\n".join(f"Document [{i}] {t}" for i, t in enumerate(rest[:at] + [x["right"]] + rest[at:], 1))
            q = f"Question: {x['q']}\n"
            before = q + "\n" if twice else ""
            return f"Answer the question in a few words, using only the documents. Some of them do not help.\n\n{before}{shown}\n\n{q}Answer:"
        n = len(x["rest"])
        made = [prompt(x["rest"], 0), prompt(x["rest"], (n + 1) // 2), prompt(x["rest"], n), prompt(x["rest"], (n + 1) // 2, True), prompt(x["rest"][: args.few - 1], args.few // 2)]
        return dict(zip(settings, made))
    print(f"\n{len(items)} questions of yours. The passage with the answer stands first, in the middle or last among the others.", flush=True)
    gaps = [("first", "middle"), ("last", "middle"), ("middle, question asked before too", "middle")]
    try_all(items, build, lambda x, got: holds(x["answers"], got), settings, gaps + ([(few, "middle")] if few in settings else []))
    print("\nKeep the setting that costs less, unless another is better by more than luck." + (f" With {len(items)} questions only a large gap shows: collect 60 to 100." if len(items) < 60 else ""))

if args.places or args.mine:
    if args.mine:
        text_of(args.mine)  # a wrong name should fail before anything is downloaded
    try:
        tok = tokenizer()
    except SystemExit as e:
        print(f"{e}\nSo the sizes below are guesses: letters / 4.")
    mine(args.mine) if args.mine else places()
    raise SystemExit
if args.turns:
    chat(args.turns, args.asked, args.wrote, args.instructions)
    if not args.files:
        raise SystemExit
tok = tokenizer()
if args.files:
    total = 0
    for path in args.files:
        text = text_of(path)
        n = tokens(text)
        total += n
        print(f"{path}: {n:,} token{'s'[n == 1:]}, {len(text):,} characters" + (f", {len(text) / n:.1f} a token (four a token would have said {math.ceil(len(text) / 4):,})" if n and tok else "") + ("" if text.strip() else "  NOTHING IN IT"))
        for name, other in shorter(text):
            m = tokens(other)
            if m < 0.95 * n:
                print(f"    {name}: {m:,} tokens, {1 - m / n:.0%} fewer")
    raise SystemExit(0 if budget(total) else 1)

# With no file: this chapter's own numbers.
data = "penguins.csv"
if not os.path.exists(data):
    try:
        urllib.request.urlretrieve("https://raw.githubusercontent.com/allisonhorst/palmerpenguins/main/inst/extdata/penguins.csv", data + ".part")
        os.replace(data + ".part", data)
    except OSError as e:
        raise SystemExit(f"Could not download the penguins ({e}). Run it on a file of your own instead.")
import csv
plain = text_of(data).replace("\r\n", "\n")
rows = list(csv.DictReader(plain.splitlines()))
value = lambda v: None if v == "NA" else int(v) if v.isdigit() else float(v) if re.fullmatch(r"\d+\.\d+", v) else v
typed = [{k: value(v) for k, v in r.items()} for r in rows]
print(f"{len(rows)} penguins, the same facts in five layouts (letters / 4 would say, for the CSV, {math.ceil(len(plain) / 4):,})")
base = tokens(plain)
for name, text in (("CSV", plain), ("Markdown table", "\n".join(["| " + " | ".join(rows[0]) + " |", "|" + "---|" * len(rows[0])] + ["| " + " | ".join(r.values()) + " |" for r in rows])), ("JSON, names once", once(list(rows[0]), [list(r.values()) for r in typed])), ("JSON on one line", json.dumps(typed, separators=(",", ":"))), ("JSON with indents", json.dumps(typed, indent=2))):
    print(f"  {name:<18} {tokens(text):>7,} tokens  {tokens(text) / base:.1f}x")
print("\nMemory for what a model has read, at 2 bytes a number: 2 x blocks x key-value heads x numbers a head x 2 bytes, for every token")
for name, blocks, heads, size in (("Qwen2.5-7B", 28, 4, 128), ("Mistral 7B v0.3", 32, 8, 128)):
    b = 2 * blocks * heads * size * 2
    print(f"  {name:<16} {b:>8,} bytes a token, {32768 * b / 1e9:.1f} GB for 32,768 tokens")
chat(20, 50, 250, 200)  # exercise 2 of the chapter
budget(base)
print("\nNow give it a file of yours, --places to test a model on lists, or --mine to test it on your own questions.")
