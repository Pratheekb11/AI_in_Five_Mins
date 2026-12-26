r"""
Multi-agent: one model splits the question and hands each part to a helper with its own search
and its own short context; does that beat one model doing it all, and what does it cost?

AI engineer, chapter 27. Writes small files to data/raw/cache/multi/; data/scripts/build-multi.mjs
gathers them into public/data/multi.json. Reuses chapter 23's data, search, marking and model code
(data/scripts/agents.py) and compares with its runs.

THE PLAN, written on 26 December 2026 before any run that counts. Before it: no run.

  Data      Chapter 23's first 100 HotpotQA bridge questions and its library of 1,986 paragraphs.
  Model     Qwen2.5-1.5B-Instruct in every role, bfloat16, likeliest token, one prompt at a time.
  Arms      split     the lead model writes the first thing to find out ("To answer the question,
                      what must be found out first? Reply with one short question.", 32 new tokens);
                      a helper answers it: one search with that question, the 3 best paragraphs, "Answer
                      with a few words only."; the lead then writes the second question, given the
                      first question and the helper's answer ("Now, using that, what single question
                      would give the final answer? Reply with one short question."); a second helper
                      answers it the same way; the lead answers the original question from the two
                      questions and answers only (it never sees a paragraph).
            split+    as split, but the lead also sees the 6 paragraphs the helpers saw before it answers.
            Compared with chapter 23's arms on the same 100 questions, run with the same model and
            settings: one search, two searches, agent.
  Right     Chapter 23's rule. Also kept: model calls, tokens read and written in all, seconds, and
            the two questions and answers.
  Pairs that count (paired by question, exact McNemar, Newcombe's interval, as before):
            split - two searches, split+ - two searches, split+ - split.
  If time runs out: split+ goes first.

Run (HF_HOME set, model and data downloaded):
  python3 data/scripts/multi-agent.py split splitplus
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

OUT = ROOT / "data" / "raw" / "cache" / "multi"
OUT.mkdir(parents=True, exist_ok=True)
N = 100
FIRST = "To answer the question, what must be found out first? Reply with one short question."
SECOND = "Now, using that, what single question would give the final answer? Reply with one short question."


def save(name, obj):
    (OUT / name).write_text(json.dumps(obj, separators=(",", ":")))


def rows_for(name):
    p = OUT / name
    return json.loads(p.read_text()) if p.exists() else []


def line(text):
    return text.strip().strip('"').split("\n")[0].strip()


def helper(m, lib, bm, question):
    top = bm.top(question, 3)
    a, i, o = m.ask([{"role": "user", "content": f"Paragraphs:\n{ag.show(lib, top)}\n\nQuestion: {question}\n\n{ag.ANSWER}"}], max_new=32)
    return line(a), top, i, o


def split(m, q, lib, bm, plus):
    t0 = time.time()
    tin = tout = calls = 0
    q1, i, o = m.ask([{"role": "user", "content": f"Question: {q['q']}\n\n{FIRST}"}], max_new=32)
    q1 = line(q1); tin += i; tout += o; calls += 1
    a1, top1, i, o = helper(m, lib, bm, q1); tin += i; tout += o; calls += 1
    q2, i, o = m.ask([{"role": "user", "content": f"Question: {q['q']}\n\nFirst: {q1}\nFound: {a1}\n\n{SECOND}"}], max_new=32)
    q2 = line(q2); tin += i; tout += o; calls += 1
    a2, top2, i, o = helper(m, lib, bm, q2); tin += i; tout += o; calls += 1
    seen = top1 + [x for x in top2 if x not in top1]
    notes = f"{q1} {a1}\n{q2} {a2}"
    body = (f"Paragraphs:\n{ag.show(lib, seen)}\n\n" if plus else "") + f"What your helpers found:\n{notes}\n\nQuestion: {q['q']}\n\n{ag.ANSWER}"
    a, i, o = m.ask([{"role": "user", "content": body}], max_new=32); tin += i; tout += o; calls += 1
    r = ag.record(q, a, calls, tin, tout, time.time() - t0, set(seen), "answered", trace=[q1, a1, q2, a2])
    return r


def main(arms):
    qs, lib = ag.data()
    bm = ag.BM25([f"{p['title']} {p['text']}" for p in lib])
    m = ag.Model("1.5b")
    for arm in arms:
        name = f"arm-{arm}.json"
        rows = rows_for(name)
        for q in qs[len(rows):N]:
            rows.append(split(m, q, lib, bm, arm == "splitplus"))
            if len(rows) % 20 == 0:
                save(name, rows)
                print(arm, len(rows), sum(r["ok"] for r in rows), flush=True)
        save(name, rows)
        print(arm, "done", sum(r["ok"] for r in rows), flush=True)


def seen_check():
    """No model, after the runs: from each run's two smaller questions, the paragraphs each helper read (the search is
    deterministic), how many distinct paragraphs that makes, whether one helper alone saw both needed paragraphs, and how much
    of the original question each smaller question repeats."""
    qs, lib = ag.data()
    bm = ag.BM25([f"{p['title']} {p['text']}" for p in lib])
    words = lambda t: set(re.findall(r"[a-z0-9]+", t.lower()))
    out = []
    for q, r in zip(qs[:N], rows_for("arm-split.json")):
        q1, _, q2, _ = r["trace"]
        t1, t2 = bm.top(q1, 3), bm.top(q2, 3)
        need = set(q["need"])
        qw = words(q["q"])
        out.append({"id": q["id"], "distinct": len(set(t1) | set(t2)), "oneHelperBoth": need <= set(t1) or need <= set(t2), "both": need <= set(t1) | set(t2),
                    "q1Repeats": round(len(words(q1) & qw) / max(1, len(qw)), 2), "q2Repeats": round(len(words(q2) & qw) / max(1, len(qw)), 2), "q2Same": q2.strip().rstrip("?").lower() == q["q"].strip().rstrip("?").lower()})
    save("seen.json", out)
    print("seen done", flush=True)


if __name__ == "__main__":
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    if sys.argv[1:] == ["seen"]:
        seen_check()
    else:
        main(sys.argv[1:])
