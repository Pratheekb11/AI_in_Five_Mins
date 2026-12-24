# Fine-tuning data: check a set before you train on it. From AI in Five, chapter 18 of the AI engineer track.
# Counts rows that repeat, lists rows that look alike for you to judge, splits off a
# held-out set that keeps look-alikes together, and compares the text you train on with
# the text your program sends. Only Python's own library is used.
#
#   python fine-tuning-data.py                       # Dolly, 15,011 rows: under a minute, after a 13 MB download
#   python fine-tuning-data.py mine.jsonl            # your own file, one JSON object a line, or one JSON list
#   python fine-tuning-data.py mine.jsonl --q prompt --a completion --same source --like 0.7
#   python fine-tuning-data.py mine.jsonl --q instruction,input --a output --ignore id,date
#   python fine-tuning-data.py train.jsonl --test test.jsonl     # a split you already have
#   python fine-tuning-data.py --trained example.txt --served prompt.txt
#
# A row may hold a question and an answer under the names given, or a list of chat "messages".
# It leaves out rows that repeat an earlier one in every field, and rows with an empty
# question or answer. It never removes a row for looking like another: it cannot tell a repeat from a new question.
# Made for files of up to about 20,000 rows. Every pair that might be alike is compared, so time grows faster than the file.

import argparse, collections, json, math, os, random, re, sys, unicodedata, urllib.request

SLOW = 20000
ap = argparse.ArgumentParser()
ap.add_argument("file", nargs="?")
ap.add_argument("--q", default="instruction", help="the field with the question, or several with commas between")
ap.add_argument("--a", default="response", help="the field with the answer")
ap.add_argument("--same", default="context", help="a field whose equal values must stay together: a passage, a customer, a document")
ap.add_argument("--ignore", default="", help="fields that do not count when looking for exact repeats, such as id,date")
ap.add_argument("--like", type=float, default=0.6, help="how alike two questions must be to stay together, 0 to 1")
ap.add_argument("--held", type=float, default=0.1, help="the share to hold out")
ap.add_argument("--test", help="a held-out file you already have, checked against the first")
ap.add_argument("--trained", help="a text file: one whole training example, as the model saw it")
ap.add_argument("--served", help="a text file: the prompt your program sends, up to where the answer starts")
args = ap.parse_args()
if not 0.3 <= args.like <= 1:
    ap.error("--like: 0.3 to 1")
if not 0 < args.held < 1:
    ap.error("--held: a share, such as 0.1")
if bool(args.trained) != bool(args.served):
    ap.error("--trained and --served go together")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(errors="replace")

def text_of(path, **how):
    """A whole file as text. A byte-order mark at its start is dropped."""
    try:
        with open(path, encoding="utf-8-sig", **how) as f:
            return f.read()
    except FileNotFoundError:
        raise SystemExit(f"There is no file {path} here.")
    except (OSError, UnicodeDecodeError) as e:
        raise SystemExit(f"Could not read {path} as UTF-8 text: {e}")

# 1. The template check: the prompt you send must be what you trained on, up to where the answer starts, to the last character.
MARK = r"<\|[^|>\n]{1,40}\|>|<(?:start|end)_of_turn>|</?s>|\[/?INST\]|<</?SYS>>|#{2,4} ?[A-Z][\w ]{1,30}:?|\b(?:User|Human|Assistant|Question|Answer|Response|Instruction|Output)[ \t]*:"
if args.trained:
    a, b = text_of(args.trained, newline=""), text_of(args.served, newline="")
    at = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
    rest = a[at:]
    cut = next((m.group() for m in re.finditer(MARK, a) if m.start() < at < m.end()), None)
    if at < len(b):
        print(f"DIFFERENT. They part at character {at}, after {a[max(0, at - 30):at]!r}\n  trained on  {rest[:30]!r}\n  sent        {b[at:at + 30]!r}")
        if not b[at:].strip("\r\n"):
            print("The prompt only has a line break too many at its end. Did your editor add it to the file?")
        print("(If only the question differs, put the same question in both files.)")
    elif not rest:
        print("SAME TEXT. The prompt is the whole training example, answer and all. Cut it where the answer starts.")
    elif cut:
        print(f"STOPS TOO EARLY. The prompt ends inside the marker {cut!r}. Send the whole of it.")
    elif re.search(r"<\|im_start\|>$|<\|start_header_id\|>$|<start_of_turn>$", b):
        print(f"STOPS TOO EARLY. The marker {b[b.rindex('<'):]!r} is followed by a name such as 'assistant', and that belongs to the prompt. In training: {rest[:40]!r}")
    elif re.match(rf"\s*({MARK})", rest):
        print(f"STOPS TOO EARLY. In training a marker came next, before the answer: {rest[:40]!r}\nSend everything up to the answer's first word.")
    elif rest[0].isspace():
        gap = rest[:len(rest) - len(rest.lstrip())]
        print(f"STOPS TOO EARLY, unless {gap!r} belongs to your answers. In training it came next, before the answer: {rest[:40]!r}\nIf your template adds it, your prompt must end with it.")
    elif at and a[at - 1].isalnum() and rest[0].isalnum():
        print(f"STOPS INSIDE A WORD: {a[max(0, at - 20):at]!r} | {rest[:20]!r}")
    else:
        print(f"MATCHES. The model must now write {rest[:40]!r}\nThat should be the first word of the answer. If it is not, the prompt stops too early.")
        raise SystemExit
    raise SystemExit(1)

# 2. The rows.
def words(x):
    """The text of a value: null is nothing, and a chat message's list of parts gives its text parts."""
    if x is None:
        return ""
    if isinstance(x, list) and all(isinstance(p, dict) for p in x):
        return "\n".join(p["text"] if isinstance(p.get("text"), str) else json.dumps(p, ensure_ascii=False, sort_keys=True) for p in x)
    return x if isinstance(x, str) else json.dumps(x, ensure_ascii=False, sort_keys=True)

ask, skip = args.q.split(","), set(args.ignore.split(","))
flat = lambda s: " ".join(s.split())
def whole(r):
    """Every field that counts, as one text, with any run of spaces and line breaks as one space."""
    return flat(re.sub(r"(\\[nrt])+", " ", json.dumps({k: v for k, v in r.items() if k not in skip}, ensure_ascii=False, sort_keys=True)))

def read(path):
    text, rows = text_of(path), []
    if text.lstrip()[:1] == "[":
        try:
            found = [(f"row {n}", r) for n, r in enumerate(json.loads(text), 1)]
        except json.JSONDecodeError as e:
            raise SystemExit(f"{path} starts like a JSON list, but breaks at line {e.lineno}: {e.msg}")
    else:
        found = []
        for n, line in enumerate(text.split("\n"), 1):
            if line.strip():
                try:
                    found.append((f"line {n}", json.loads(line)))
                except json.JSONDecodeError as e:
                    raise SystemExit(f"{path}, line {n} is not JSON ({e.msg}): {line.strip()[:60]!r}\nEach line must be one whole object, such as {{\"{args.q}\": \"...\", \"{args.a}\": \"...\"}}")
    for where, r in found:
        if not isinstance(r, dict):
            raise SystemExit(f"{path}, {where}: a row must be an object with named fields, not {str(r)[:40]!r}")
        if isinstance(r.get("messages"), list) and all(isinstance(m, dict) for m in r["messages"]):
            # a tool call counts as part of what the assistant said
            said = lambda who: "\n".join(t for m in r["messages"] if m.get("role") == who for t in (words(m.get("content")), words(m.get("tool_calls") or None)) if t)
            q, a = said("user"), said("assistant")
        elif args.a in r and all(f in r for f in ask):
            q, a = "\n".join(filter(None, (words(r[f]) for f in ask))), words(r[args.a])
        else:
            raise SystemExit(f"{path}, {where}: no '{args.q}' and '{args.a}' here, only {', '.join(map(str, r)) or 'nothing'}. Name yours with --q and --a.")
        rows.append({"q": q, "a": a, "same": words(r.get(args.same)), "raw": r, "where": where})
    if len(rows) < 2:
        raise SystemExit(f"{path}: {len(rows)} rows. There is nothing to compare.")
    return rows

path = args.file
if path in ("train.clean.jsonl", "test.clean.jsonl") and not args.test:
    raise SystemExit(f"This script writes {path}. Copy your file to another name first.")
if not path:
    path = "dolly.jsonl"
    if not os.path.exists(path):
        print("downloading Dolly 15k (Databricks, CC BY-SA 3.0)", flush=True)
        url = "https://huggingface.co/datasets/databricks/databricks-dolly-15k/resolve/main/databricks-dolly-15k.jsonl"
        try:
            urllib.request.urlretrieve(url, path + ".part")
        except OSError:
            raise SystemExit(f"Could not download it. Save {url} as {path} next to this script.")
        os.replace(path + ".part", path)
rows = read(path)
own = len(rows)
if args.test:
    rows += read(args.test)
print(f"\n{len(rows):,} rows" + (f", {own:,} to train on and {len(rows) - own:,} held out, counted together" if args.test else ""), flush=True)
if len(rows) > SLOW:
    print(f"  That is more than this script is made for ({SLOW:,}): it may take many minutes. Stop it with Ctrl-C and try a random part first.", flush=True)

# 3. How alike are two texts? Cut each, a space added at both ends, into every run of four characters; divide the runs they share by all the runs either has (Jaccard).
def tidy(s):
    """Lower case; letters of any script with their marks, digits and symbols such as < > = stay; punctuation becomes a space."""
    kinds = ((c, unicodedata.category(c)) for c in unicodedata.normalize("NFC", s.lower()))
    return " ".join("".join(c if k[0] in "LMNS" else "" if k == "Cf" else " " for c, k in kinds).split())
def runs(s):
    s = f" {tidy(s)} "
    return {s[i:i + 4] for i in range(max(1, len(s) - 3))}
like = lambda a, b: len(a & b) / len(a | b)

def shared(texts, least):
    """An opening that at least `least` texts share, 30 letters or more: {its first 30 letters: the whole of it}."""
    groups = collections.defaultdict(list)
    for t in texts:
        groups[t[:30]].append(t)
    out = {}
    for k, g in groups.items():
        if len(k) == 30 and len(set(g)) >= least:
            opening = os.path.commonprefix(g)
            out[k] = opening if opening[-1].isspace() else opening[:len(opening) - len(opening.split()[-1])] or opening
    return out

# The same long instruction around every message would make all rows look alike, so it is set aside before comparing.
core = [r["q"] for r in rows]
for side, turn in (("start", lambda s: s), ("end", lambda s: s[::-1])):
    core = [turn(s) for s in core]
    for opening in shared(core, max(10, len(rows) / 20)).values():
        hit = [i for i, s in enumerate(core) if s.startswith(opening)]
        for i in hit:
            core[i] = core[i][len(opening):]
        print(f"  {len(hit):,} questions {side} with the same {len(opening)} characters ({turn(opening)[:50]!r}...). They are compared without them.")
    core = [turn(s) for s in core]

def pairs(sets, least):
    """Every pair at least that alike. Look up only each row's rarest runs: a pair this alike must share one of them."""
    count = collections.Counter(g for s in sets for g in s)
    seen, out = collections.defaultdict(list), []
    for i in sorted(range(len(sets)), key=lambda i: len(sets[i])):
        s = sorted(sets[i], key=lambda g: (count[g], g))
        rare = s[:len(s) - math.ceil(least * len(s)) + 1]
        for j in {j for g in rare for j in seen[g]}:
            if len(sets[j]) >= least * len(s) and like(sets[i], sets[j]) >= least:
                out.append((min(i, j), max(i, j)))
        for g in rare:
            seen[g].append(i)
    return out

empty = {i for i, r in enumerate(rows) if not r["a"].strip() or not r["q"].strip()}
Q, A = [runs(s) for s in core], [runs(r["a"]) for r in rows]
near = [(i, j) for i, j in pairs(Q, min(args.like, 0.8)) if i not in empty and j not in empty]
seen, exact, first, again = {}, {}, {}, []  # exact: every field the same, to the letter, but for spaces
for i, r in enumerate(rows):
    if i not in empty:
        if seen.setdefault(whole(r["raw"]), i) != i:
            exact[i] = seen[whole(r["raw"])]
        elif first.setdefault(tuple(flat(r[k]) for k in ("q", "a", "same")), i) != i:
            again.append(i)
alike = [(i, j) for i, j in near if like(Q[i], Q[j]) >= 0.8 and tidy(rows[i]["same"]) == tidy(rows[j]["same"]) and exact.get(j, j) != exact.get(i, i)]
both = [(i, j) for i, j in alike if like(A[i], A[j]) >= 0.8]
print(f"  {len(exact):,} repeat an earlier row in every field")
if again:
    i, j = first[tuple(flat(rows[again[0]][k]) for k in ("q", "a", "same"))], again[0]
    other = sorted(k for k in {*rows[i]["raw"], *rows[j]["raw"]} if rows[i]["raw"].get(k) != rows[j]["raw"].get(k))
    print(f"  {len(again):,} more repeat an earlier question and answer, but differ elsewhere: the first in {', '.join(other)}. They are kept.")
    if other != ["messages"]:
        print(f"    If that field is part of the question, add it: --q {args.q},{other[0]}. If it means nothing, --ignore {other[0]}")
print(f"  {len(alike):,} more pairs have questions at least 0.8 alike; in {len(both):,} of them the answers are too")

# 4. Rows to look at by eye.
short = lambda s, n=60: repr(s[:n] + ("…" if len(s) > n else ""))
marks = [i for i, r in enumerate(rows) if re.search(r"<\|[a-z_]+\|>|###\s*(Question|Answer|Instruction|Response)|\[/?INST\]", r["q"] + r["a"])]
long = collections.Counter(len(r["a"]) for r in rows if len(r["a"]) > 200).most_common(1)
print(f"  {len(empty):,} have an empty question or answer" + (f" (the first: {rows[min(empty)]['where']})" if empty else "") + f"; {len(marks):,} hold template markers such as <|im_end|> or ### Answer")
if long and long[0][1] > max(10, len(rows) / 200):
    print(f"  {long[0][1]:,} answers are exactly {long[0][0]:,} letters long: cut off by something?")
odd = [(i, j) for i, j in alike if like(A[i], A[j]) < 0.3]
if odd:
    print("\nQuestions alike, answers not. A repeat, or a new question? Only a person can tell:")
for i, j in random.Random(1).sample(odd, min(4, len(odd))):
    print(f"  {short(core[i])} -> {short(rows[i]['a'], 40)}\n  {short(core[j])} -> {short(rows[j]['a'], 40)}\n")

# 5. Families: rows linked by like questions, or by the same passage. They go to one side together.
up = list(range(len(rows)))
def top(x):
    while up[x] != x:
        up[x] = up[up[x]]
        x = up[x]
    return x
for i, j in near:
    if like(Q[i], Q[j]) >= args.like:
        up[top(i)] = top(j)
for i, j in exact.items():
    up[top(i)] = top(j)
passage = {}
for i, r in enumerate(rows):
    if r["same"].strip() and i not in empty:
        up[top(i)] = top(passage.setdefault(flat(r["same"]).lower(), i))
family = [top(i) for i in range(len(rows))]
size = collections.Counter(family[i] for i in range(len(rows)) if i not in empty)
most = max(size.values(), default=0)
print(f"{sum(n for n in size.values() if n > 1):,} rows are in a family of two or more; the largest has {most:,}")
if most > max(5, len(rows) / 10):
    print(f"  WARNING: that is {most / len(rows):.0%} of the file. Its first row: {short(rows[next(i for i in range(len(rows)) if i not in empty and size[family[i]] == most)]['q'])}\n  If they only share an instruction or a very common passage, raise --like or name another field with --same.")

def leaks(train, held):
    there = {family[j] for j in train}
    return sum(family[i] in there for i in held)

if args.test:
    held = [i for i in range(own, len(rows)) if i not in empty]
    n, train = leaks(range(own), held), range(own)
    key = lambda i: tuple(flat(rows[i][k]) for k in ("q", "a", "same"))
    trained = {key(i) for i in train}
    same = sum(key(i) in trained for i in held)
    close = len({j for i, j in both if i < own <= j})
    print(f"Of the {len(held):,} held-out rows, {same:,} are exact copies of a training row and {close:,} more nearly so; {n:,} ({n / max(1, len(held)):.0%}) have a relative there, copies included")
    if len(held) < 50:
        print(f"WARNING: a score on {len(held)} rows says little.")
    raise SystemExit

# 6. Two ways to hold rows out: at random, and family by family.
keep = [i for i in range(len(rows)) if i not in exact and i not in empty]
if not keep:
    raise SystemExit("\nNo row has both a question and an answer, so nothing was written. Name your fields with --q and --a.")
want = round(args.held * len(keep))
if want < 1:
    raise SystemExit(f"\n{len(keep)} rows are too few to hold out {args.held:.0%} of them. Nothing was written. Raise --held, or find more rows.")
random.Random(0).shuffle(keep)
print(f"\nAt random: {(n := leaks(keep[want:], keep[:want])):,} of {want:,} held-out rows ({n / want:.0%}) have a relative left in training")
held, by = [], collections.defaultdict(list)
for i in keep:
    by[family[i]].append(i)
for f in sorted(by, key=lambda f: random.Random(f).random()):
    if len(held) + len(by[f]) <= want:
        held += by[f]
big = [len(g) for g in by.values() if len(g) > want]
print(f"By family: {leaks([i for i in keep if i not in set(held)], held):,} of {len(held):,}")
if big:
    print(f"  {len(big):,} families with {sum(big):,} rows in all are larger than the held-out set, so they are all in training: the score will not cover them.")
if not held:
    raise SystemExit("NOTHING WRITTEN: every family is larger than the held-out set you asked for. Raise --held or --like, or name another field with --same.")
if len(held) < 0.8 * want:
    print(f"  WARNING: only {len(held):,} rows could be held out, not {want:,}: the families are too large to fit. Raise --held or --like.")
if len(held) < 50:
    print(f"  WARNING: a score on {len(held)} rows says little.")
out = set(held)
for name, idx in (("train.clean.jsonl", [i for i in keep if i not in out]), ("test.clean.jsonl", sorted(held))):
    with open(name, "w", encoding="utf-8") as f:
        f.writelines(json.dumps(rows[i]["raw"], ensure_ascii=False) + "\n" for i in idx)
    print(f"wrote {name}: {len(idx):,} rows")
print(f"({len(exact):,} full repeats and {len(empty):,} empty rows left out)")
if alike:
    with open("look-alikes.txt", "w", encoding="utf-8") as f:
        f.writelines("".join(f"{rows[k]['where']}: {short(core[k], 200)}\n    {short(rows[k]['a'], 200)}\n" for k in p) + "\n" for p in sorted(alike, key=lambda p: -like(A[p[0]], A[p[1]])))
    print(f"wrote look-alikes.txt: {len(alike):,} pairs for you to judge, the ones with like answers first. All are kept, each pair on one side.")
