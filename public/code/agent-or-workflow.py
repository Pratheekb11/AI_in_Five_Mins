# Agent or workflow? Run the same questions four ways against your own notes and count which does best, and at what cost.
# From AI in Five, chapter 23 of the AI engineer track.
#
#   Python 3.9 or newer, nothing else to install.
#   python agent-or-workflow.py                       # a built-in example: why a question that needs two facts needs two searches
#   python agent-or-workflow.py notes/ questions.jsonl --url http://localhost:11434/v1/chat/completions --model NAME
#   python agent-or-workflow.py notes/ questions.jsonl --url ... --model NAME --limit 6 --arms one,agent
#
# notes/: a folder of .txt or .md files, cut into paragraphs (blank lines) and searched by keywords (chapter 21's BM25).
# questions.jsonl, one a line: {"question": "...", "answer": "..."}  (right = the reply contains the answer, compared in
# lower case without punctuation; read some replies yourself too, since this rule takes some wrong ones and misses some right).
# The four ways ("arms"):
#   closed  the question alone, no notes
#   one     your code searches with the question, puts the 3 best paragraphs in the prompt, the model answers
#   two     as one with 2 paragraphs; the model writes one follow-up query; your code searches again; the model answers from 4
#   agent   the model gets a search tool and decides: search (up to --limit turns) or answer
# A key for the server, if it needs one, goes in LLM_API_KEY; it is sent only over https or to this computer.
# Your questions and the paragraphs found are sent to that address, so mind what is in them.

import argparse, json, math, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from collections import Counter

ap = argparse.ArgumentParser(description="Compare fixed workflows with an agent on your own questions.")
ap.add_argument("folder", nargs="?"); ap.add_argument("questions", nargs="?")
ap.add_argument("--url"); ap.add_argument("--model", default="")
ap.add_argument("--limit", type=int, default=6, help="the most turns the agent may take with the tool (a search or a broken call) before it must answer")
ap.add_argument("--arms", default="closed,one,two,agent", help="which ways to run, comma separated")
ap.add_argument("--wait", type=int, default=300, help="seconds to wait for each answer")
args = ap.parse_args()
if args.folder and not (args.questions and args.url):
    ap.error("give a folder, a questions file and --url (and --model)")
KEY = os.environ.get("LLM_API_KEY")
if KEY and args.url and not args.url.startswith("https://") and (urllib.parse.urlparse(args.url).hostname or "") not in ("localhost", "127.0.0.1", "::1"):
    ap.error("LLM_API_KEY is set, and --url is plain http to another computer: use https, or unset the key")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(errors="replace")
ANSWER = "Answer with a few words only."


class Library:
    """Paragraphs, searched by BM25 (k1 1.2, b 0.75), as in chapter 21."""
    def __init__(self, paras):
        self.paras = paras
        self.docs = [Counter(re.findall(r"[a-z0-9]+", p.lower())) for p in paras]
        self.avg = sum(sum(d.values()) for d in self.docs) / max(1, len(self.docs))
        self.df = Counter(w for d in self.docs for w in d)

    def top(self, query, k):
        n = len(self.docs)
        def score(d):
            size = sum(d.values())
            return sum(math.log(1 + (n - self.df[w] + 0.5) / (self.df[w] + 0.5)) * d[w] * 2.2 / (d[w] + 1.2 * (0.25 + 0.75 * size / self.avg))
                       for w in set(re.findall(r"[a-z0-9]+", str(query).lower())) if w in d)
        ranked = sorted(range(n), key=lambda i: -score(self.docs[i]))
        return [i for i in ranked[:k] if score(self.docs[i]) > 0]

    def show(self, idx):
        return "\n\n".join(self.paras[i][:800] for i in idx) or "Nothing found."


EXAMPLE = [
    "Lantern Bridge: The Lantern Bridge crosses the river at Orvel. It was designed by the engineer Mira Talsen and opened in 1911.",
    "Orvel: Orvel is a market town on the river Dane, known for its bridges and its spring fair.",
    "Mira Talsen: Mira Talsen was an engineer born in 1874 in the port of Kessa. She trained in Lyon and built bridges and harbours.",
    "Kessa: Kessa is a port at the mouth of the Dane. Its harbour wall was rebuilt after the storm of 1903.",
    "Iron bridges: Most iron bridges of the period were riveted. Welding came into use for bridges in the 1930s.",
    "Spring fair: The spring fair at Orvel began in 1820 and is held on the first Saturday of May.",
]


def demo():
    lib = Library(EXAMPLE)
    q = "How old was the designer of the Lantern Bridge when it opened?"
    print("No files given, so here is a made-up library of six paragraphs and one question that needs two facts:")
    print(f"  {q}\n")
    first = lib.top(q, 2)
    print("One search, with the question as it is, finds:")
    for i in first:
        print(f"  - {EXAMPLE[i][:130]}")
    print("\nThe designer's name and the opening year are there, but not when she was born. Someone has to search again, for the name:")
    second = [i for i in lib.top("Mira Talsen", 2) if i not in first]
    for i in second:
        print(f"  - {EXAMPLE[i][:130]}")
    print("\nNow both facts are in hand: born 1874, opened 1911, so 37.")
    print("A workflow does that second search because your code says so; an agent does it only if the model decides to.")
    print("Chapter 23 measured both on 200 such questions. Try yours: give a folder of notes, a questions file and --url.")


def post(messages, tools=None):
    body = {"model": args.model, "messages": messages, "temperature": 0, **({"tools": tools} if tools else {})}
    headers = {"Content-Type": "application/json", **({"Authorization": f"Bearer {KEY}"} if KEY else {})}
    req = urllib.request.Request(args.url, data=json.dumps(body).encode(), headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=args.wait) as r:
            out = json.load(r)
        return out["choices"][0]["message"], out.get("usage") or {}
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"the server said {e.code}: {e.read(300).decode('utf-8', 'replace')}")
    except (urllib.error.URLError, OSError, KeyError, IndexError, TypeError, json.JSONDecodeError) as e:
        raise RuntimeError(f"the server did not answer as expected: {e!r}")


TOOLS = [{"type": "function", "function": {"name": "search", "description": "Search the notes. Returns the 2 best paragraphs.",
          "parameters": {"type": "object", "properties": {"query": {"type": "string", "description": "What to look for, in a few words."}}, "required": ["query"]}}}]


def run(arm, q, lib, cost):
    def ask(msgs, tools=None):
        msg, use = post(msgs, tools)
        cost["calls"] += 1
        cost["tokens"] += int(use.get("prompt_tokens", 0)) + int(use.get("completion_tokens", 0))
        return msg
    if arm == "closed":
        return ask([{"role": "user", "content": f"{q}\n\n{ANSWER}"}]).get("content") or ""
    if arm == "one":
        cost["searches"] += 1
        return ask([{"role": "user", "content": f"Paragraphs:\n{lib.show(lib.top(q, 3))}\n\nQuestion: {q}\n\n{ANSWER}"}]).get("content") or ""
    if arm == "two":
        first = lib.top(q, 2)
        follow = (ask([{"role": "user", "content": f"Paragraphs:\n{lib.show(first)}\n\nQuestion: {q}\n\nTo answer it, what should be looked up next? Reply with a short search query only."}]).get("content") or "").strip().split("\n")[0]
        cost["searches"] += 2
        second = [i for i in lib.top(follow, 4) if i not in first][:2]
        return ask([{"role": "user", "content": f"Paragraphs:\n{lib.show(first + second)}\n\nQuestion: {q}\n\n{ANSWER}"}]).get("content") or ""
    msgs = [{"role": "user", "content": f"{q}\n\nUse the search tool as often as you need. When you know, answer with a few words only."}]
    searches = turns = 0
    while True:
        # Every turn counts against the limit, a broken call too, so a model that keeps writing bad calls still stops.
        tools = TOOLS if turns < args.limit else None
        turns += 1
        if tools is None:
            msgs.append({"role": "user", "content": f"No more searches. {ANSWER}"})
        msg = ask(msgs, tools)
        calls = (msg.get("tool_calls") or []) if tools else []
        if not calls:
            return msg.get("content") or ""
        msgs.append({"role": "assistant", "content": msg.get("content"), "tool_calls": calls})
        for c in calls:
            try:
                query = json.loads(c["function"]["arguments"])["query"]
                if c["function"]["name"] != "search" or not isinstance(query, str):
                    raise ValueError
                result = lib.show(lib.top(query, 2))
                searches += 1
                cost["searches"] += 1
            except (KeyError, TypeError, ValueError, json.JSONDecodeError):
                result = 'Error: call search with {"query": "..."}, or answer.'
            msgs.append({"role": "tool", "tool_call_id": c.get("id", ""), "content": result})


def plain(s):
    s = "".join(ch if ch.isalnum() or ch.isspace() else " " for ch in str(s).lower())
    return " ".join(re.sub(r"\b(a|an|the)\b", " ", s).split())


def main():
    if not args.folder:
        return demo()
    paras = []
    for root, _, names in os.walk(args.folder):
        for n in sorted(names):
            if n.lower().endswith((".txt", ".md")):
                with open(os.path.join(root, n), encoding="utf-8-sig", errors="replace") as fh:
                    paras += [f"{n}: {p.strip()}" for p in re.split(r"\n\s*\n", fh.read()) if p.strip()]
    if not paras:
        sys.exit(f"No paragraphs in .txt or .md files under {args.folder}")
    lib = Library(paras)
    with open(args.questions, encoding="utf-8-sig") as fh:
        qs = [json.loads(line) for line in fh if line.strip()]
    for n, item in enumerate(qs, 1):
        if not isinstance(item, dict) or not item.get("question") or "answer" not in item:
            sys.exit(f"{args.questions}, question {n}: needs \"question\" and \"answer\"")
    arms = [a.strip() for a in args.arms.split(",") if a.strip()]
    bad = [a for a in arms if a not in ("closed", "one", "two", "agent")]
    if bad:
        ap.error(f"unknown arms: {bad}")
    print(f"{len(paras)} paragraphs, {len(qs)} questions.\n")
    for arm in arms:
        cost = {"calls": 0, "tokens": 0, "searches": 0}
        right = done = 0
        t0 = time.time()
        try:
            for item in qs:
                answer = run(arm, item["question"], lib, cost)
                ok = bool(plain(item["answer"])) and f" {plain(item['answer'])} " in f" {plain(answer)} "
                right += ok
                done += 1
        except RuntimeError as e:
            print(f"{arm}: stopped at question {done + 1}: {e}")
        if done:
            print(f"{arm:>6}: {right} of {done} right; {cost['calls'] / done:.1f} model calls and {cost['searches'] / done:.1f} searches a question; "
                  f"{cost['tokens'] / done:,.0f} tokens a question (if the server reports them); {(time.time() - t0) / done:.1f} s a question")
    if len(qs) < 100:
        print(f"\n{len(qs)} questions is few: a gap of a few between two ways can be luck (chapter 21 shows how to tell).")


if __name__ == "__main__":
    main()
