r"""
Observability: read the records of chapter 23's agent runs, sort the failures by where they went
wrong, fix the biggest kind, and measure the fix on the same questions.

AI engineer, chapter 31. Writes small files to data/raw/cache/traces/;
data/scripts/build-traces.mjs gathers them into public/data/traces.json. Reuses chapter 23's data,
search, marking, model code and cached runs (data/scripts/agents.py, data/raw/cache/agents/).

THE PLAN, written on 26 December 2026 before any run that counts, after chapter 23's runs (which
it reads) and before any run of the fix. Chapter 23 already reported 138 of 200 runs without a
search, so which fix part 2 would pick was all but known when this was written.

  Part 1    sort: every run of chapter 23's agent arm (Qwen2.5-1.5B, 200 questions; Qwen2.5-3B, 100),
            from its stored record, into the first of these that applies:
              right            the answer contains the accepted one (chapter 23's rule)
              no search        it answered without searching
              not found        it searched, but the two needed paragraphs were never both shown
              found, missed    both needed paragraphs were shown, and the answer is still wrong
            A count, no model run.
  Part 2    the fix, decided by part 1's biggest kind of failure on the 1.5B, written here before
            part 1 is counted for both possible outcomes:
              if "no search" is the biggest: the first search is made by our code, with the question,
              before the model's first turn (it then sees the result and may search again or answer);
              if "not found" is the biggest: each search returns 4 paragraphs instead of 2;
              if "found, missed" is the biggest: the answer request becomes "Answer with the name,
              date or number only, a few words at most."
            Run on the same 200 questions with the 1.5B, one at a time, as chapter 23's agent arm
            otherwise. Then sorted again as in part 1.
  Pairs that count (paired by question, exact McNemar, Newcombe's interval): fixed - agent (right),
            and fixed - chapter 23's one search (right).

Run (HF_HOME set, model downloaded, chapter 23's cache present):
  python3 data/scripts/traces.py sort fix
"""

import importlib.util
import json
import os
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("ag", ROOT / "data" / "scripts" / "agents.py")
ag = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ag)

SRC = ROOT / "data" / "raw" / "cache" / "agents"
OUT = ROOT / "data" / "raw" / "cache" / "traces"
OUT.mkdir(parents=True, exist_ok=True)


def save(name, obj):
    (OUT / name).write_text(json.dumps(obj, separators=(",", ":")))


def rows_for(name):
    p = OUT / name
    return json.loads(p.read_text()) if p.exists() else []


def kind(r):
    if r["ok"]:
        return "right"
    if not [t for t in (r.get("trace") or []) if t is not None]:
        return "no search"
    if not r["both"]:
        return "not found"
    return "found, missed"


def sort_runs():
    out = {}
    for key, n in (("1.5b", 200), ("3b", 100)):
        rows = json.loads((SRC / f"arm-agent-{key}.json").read_text())[:n]
        out[key] = [kind(r) for r in rows]
    save("sort.json", out)
    return out


def agent_fixed(m, q, lib, bm, fix, limit=6):
    """Chapter 23's agent loop with one change."""
    t0 = time.time()
    answer_req = "Answer with the name, date or number only, a few words at most." if fix == "found, missed" else ag.ANSWER
    k = 4 if fix == "not found" else 2
    msgs = [{"role": "user", "content": f"{q['q']}\n\nUse the search tool as often as you need. When you know, {answer_req[0].lower() + answer_req[1:]}"}]
    seen, trace = set(), []
    tin = tout = n = searches = 0
    if fix == "no search":
        top = bm.top(q["q"], k)
        seen |= set(top)
        trace.append(q["q"])
        searches = 1
        msgs.append({"role": "assistant", "content": "<tool_call>\n" + json.dumps({"name": "search", "arguments": {"query": q["q"]}}) + "\n</tool_call>"})
        msgs.append({"role": "tool", "content": ag.show(lib, top) or "No paragraphs found."})
    while True:
        tools = [ag.SEARCH_TOOL] if searches < limit else None
        if tools is None:
            msgs.append({"role": "user", "content": f"No more searches. {answer_req}"})
        text, i, o = m.ask(msgs, tools=tools)
        tin, tout, n = tin + i, tout + o, n + 1
        found = ag.calls_in(text) if tools else []
        if not found:
            answer = re.sub(r"<tool_call>.*", "", text, flags=re.S).strip()
            return ag.record(q, answer, n, tin, tout, time.time() - t0, seen, "answered" if tools else "limit", trace, msgs + [{"role": "assistant", "content": text}])
        msgs.append({"role": "assistant", "content": text})
        for query in found:
            if query is None:
                msgs.append({"role": "tool", "content": 'Error: that call could not be read. Call search with {"query": "..."}, or answer.'})
                continue
            searches += 1
            trace.append(query)
            top = bm.top(query, k)
            seen |= set(top)
            msgs.append({"role": "tool", "content": ag.show(lib, top) or "No paragraphs found."})
        if all(x is None for x in found):
            msgs.append({"role": "user", "content": answer_req})
            text, i, o = m.ask(msgs)
            answer = re.sub(r"<tool_call>.*", "", text, flags=re.S).strip()
            return ag.record(q, answer, n + 1, tin + i, tout + o, time.time() - t0, seen, "unreadable", trace)


def fix_runs():
    kinds = json.loads((OUT / "sort.json").read_text())["1.5b"]
    counts = {k: kinds.count(k) for k in ("no search", "not found", "found, missed")}
    fix = max(counts, key=counts.get)
    print("biggest failure:", fix, counts, flush=True)
    qs, lib = ag.data()
    bm = ag.BM25([f"{p['title']} {p['text']}" for p in lib])
    m = ag.Model("1.5b")
    rows = rows_for("fix.json")
    for q in qs[len(rows):]:
        r = agent_fixed(m, q, lib, bm, fix)
        r["fix"] = fix
        rows.append(r)
        if len(rows) % 20 == 0:
            save("fix.json", rows)
            print("fix", len(rows), sum(x["ok"] for x in rows), flush=True)
    save("fix.json", rows)
    print("fix done", sum(x["ok"] for x in rows), flush=True)


if __name__ == "__main__":
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    for part in sys.argv[1:]:
        {"sort": sort_runs, "fix": fix_runs}[part]()
