"""
Sort your agent's recorded runs by where they went wrong, so you fix the biggest kind first.

From "AI in Five", chapter 31. Python 3.9 or newer, nothing to install.

It reads the records that chapter 24's script writes with --trace (one message a line, JSON), one
file per run, and a tests.json with the answer each question should get.

  python3 sort-runs.py
      No files: sorts two made-up records, to show what it prints.

  python3 sort-runs.py tests.json runs/*.jsonl
      tests.json: [{"q": "When does the lease end?", "answer": "31 March 2027", "facts": ["31 March 2027"]}, ...]
      "facts" is optional: words that must appear in what the search showed for the answer to be findable.
      Each run is put in the first kind that applies:
        unfinished     the record stops before a final answer (a failed or stopped run)
        right          the answer contains the accepted one
        no search      it answered without making a readable search call
        not found      it searched, but the facts never appeared in what came back (needs "facts")
        found, missed  the facts were shown, and the answer is still wrong (needs "facts")
        searched, wrong  it searched and is wrong, and the test gives no "facts" to tell which
      A record is matched to the test whose question is the first paragraph of the record's first message.
"""

import json
import re
import sys
from collections import Counter

DEMO_TESTS = [{"q": "When does the lease end?", "answer": "31 March 2027", "facts": ["31 March 2027"]}, {"q": "Who do I tell if I leave early?", "answer": "Ana Petrov", "facts": ["Ana Petrov"]}]
DEMO_RUNS = {
    "made-up-1": [{"role": "user", "content": "When does the lease end?"}, {"role": "assistant", "content": "It ends in June."}],
    "made-up-2": [
        {"role": "user", "content": "When does the lease end?"},
        {"role": "assistant", "content": None, "tool_calls": [{"function": {"name": "search", "arguments": "{\"query\": \"lease end\"}"}}]},
        {"role": "tool", "content": "lease.md: The lease runs to 31 March 2027."},
        {"role": "assistant", "content": "It ends on 31 March 2027."},
    ],
    "made-up-3": [
        {"role": "user", "content": "Who do I tell if I leave early?"},
        {"role": "assistant", "content": None, "tool_calls": [{"function": {"name": "search", "arguments": "{\"query\": \"leave early\"}"}}]},
        {"role": "tool", "content": "lease.md: Notice is two months."},
        {"role": "assistant", "content": "Tell the landlord."},
    ],
    "made-up-4": [
        {"role": "user", "content": "When does the lease end?"},
        {"role": "assistant", "content": None, "tool_calls": [{"function": {"name": "search", "arguments": "{\"query\": \"lease\"}"}}]},
        {"role": "tool", "content": "lease.md: The lease runs to 31 March 2027."},
        {"role": "assistant", "content": "It ends in June."},
    ],
}


def norm(s):
    s = "".join(ch if ch.isalnum() or ch.isspace() else " " for ch in str(s).lower())
    return " ".join(re.sub(r"\b(a|an|the)\b", " ", s).split())


def contains(text, words):
    w = norm(words)
    return bool(w) and f" {w} " in f" {norm(text)} "


def read_run(path):
    msgs = []
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            try:
                m = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(m, dict) and "role" in m:  # skips the settings line
                msgs.append(m)
    return msgs


def readable_call(c):
    """A search call the agent could act on: a function with arguments that parse as a JSON object."""
    try:
        return isinstance(json.loads((c.get("function") or {}).get("arguments") or ""), dict)
    except (json.JSONDecodeError, TypeError, AttributeError):
        return False


def sort_run(msgs, tests):
    first = next((m.get("content") or "" for m in msgs if m.get("role") == "user"), "")
    question = str(first).split("\n\n")[0]
    test = next((t for t in tests if norm(t["q"]) == norm(question)), None)
    if test is None:
        return None, question
    last = msgs[-1] if msgs else {}
    if last.get("role") != "assistant" or last.get("tool_calls") or not last.get("content"):
        return "unfinished", test["q"]
    searches = [c for m in msgs if m.get("role") == "assistant" for c in (m.get("tool_calls") or []) if readable_call(c)]
    shown = " ".join(str(m.get("content") or "") for m in msgs if m.get("role") == "tool")
    answer = str(last["content"])
    if contains(answer, test["answer"]):
        return "right", test["q"]
    if not searches:
        return "no search", test["q"]
    facts = test.get("facts")
    if facts and not all(contains(shown, f) for f in facts):
        return "not found", test["q"]
    return "found, missed" if facts else "searched, wrong", test["q"]


def report(results):
    kinds = Counter(k for k, _ in results if k)
    unmatched = [q for k, q in results if k is None]
    print(f"{len(results)} runs: " + "; ".join(f"{k}: {n}" for k, n in kinds.most_common()))
    wrong = {k: n for k, n in kinds.items() if k not in ("right", "unfinished")}
    if wrong:
        most = max(wrong.values())
        top = [k for k, n in wrong.items() if n == most]
        if len(top) > 1:
            print(f"Tied for the biggest kind of failure: {' | '.join(top)}. Sort more runs before you pick a fix.")
        else:
            print(f"Biggest kind of failure: {top[0]}. Read those records first, fix that, and measure the fix on the same tests.")
    if unmatched:
        print(f"{len(unmatched)} runs matched no test question, for example: {unmatched[0][:60]!r}")


def main(argv):
    if not argv:
        results = [sort_run(msgs, DEMO_TESTS) for msgs in DEMO_RUNS.values()]
        for name, (k, q) in zip(DEMO_RUNS, results):
            print(f"{name}: {k}")
        report(results)
        print("\nGive your tests.json and your run records to sort your own.")
        return
    try:
        with open(argv[0], encoding="utf-8") as fh:
            tests = json.load(fh)
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as e:
        sys.exit(f"Could not read {argv[0]}: {e}")
    ok = lambda t: isinstance(t, dict) and isinstance(t.get("q"), str) and isinstance(t.get("answer"), str) and (t.get("facts") is None or (isinstance(t["facts"], list) and all(isinstance(f, str) for f in t["facts"])))
    if not (isinstance(tests, list) and all(ok(t) for t in tests)):
        sys.exit('tests.json needs a list of items, each with "q" and "answer", and optionally "facts" (a list of strings).')
    if len(argv) < 2:
        sys.exit("Give the run records after tests.json.")
    results = []
    for p in argv[1:]:
        try:
            results.append(sort_run(read_run(p), tests))
        except (OSError, UnicodeDecodeError) as e:
            print(f"Skipped {p}: {e}")
    report(results)


if __name__ == "__main__":
    main(sys.argv[1:])
