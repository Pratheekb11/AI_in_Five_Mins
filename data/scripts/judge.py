r"""
Evals: a model as the judge. How often does a model's verdict on an answer agree with a careful
rule, and does it change its verdict when two answers swap places?

AI engineer, chapter 28. Writes small files to data/raw/cache/judge/; data/scripts/build-judge.mjs
gathers them into public/data/judge.json. Reads chapter 23's cached answers
(data/raw/cache/agents/) and its questions.

THE PLAN, written on 26 December 2026 before any run that counts. Before it: no run.

  Data      Chapter 23's 200 HotpotQA questions with their accepted answers, and the answers
            Qwen2.5-1.5B gave in its four arms (closed, one search, two searches, agent): 800
            answers, already marked by chapter 23's string rule ("contains the accepted answer as
            whole words").
  Judge     Qwen2.5-3B-Instruct, bfloat16, likeliest token, one prompt at a time, at most 8 new
            tokens. A verdict that is neither yes nor no counts as no and is counted.
  Part 1    grade: "Question: ... Accepted answer: ... Answer to check: ... Does the answer to check
            give the accepted answer (other wording is fine)? Reply yes or no." On all 800.
            Agreement with the string rule, both ways: rule says right and judge no; rule says wrong
            and judge yes. The disagreements are then read by us, every one if there are 120 or fewer,
            otherwise the first 120 in question order, and each put in one of: judge right, rule right,
            unclear. (This is the error analysis the chapter is about.)
  Part 2    pairwise: for each question, the one-search answer and the two-search answer, with the
            accepted answer, "Which answer is better, A or B? Reply A or B." Asked twice, once in each
            order. Counted: questions where the pick follows the position (A both times, or B both
            times) instead of the answer.
  Part 3    length: for each question, the accepted answer written short ("Paris") against the same
            answer in a long sentence that adds nothing ("The answer to your question, after looking
            at all the information available, is Paris."), pairwise, both orders, without the accepted
            answer shown. Counted: picks of the long one.
  Pairs     none: parts are counts, with the exact binomial interval where a share is given.
  If time runs out: part 3 goes first.

Run (HF_HOME set, model downloaded, chapter 23's cache present):
  python3 data/scripts/judge.py grade pairwise length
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
OUT = ROOT / "data" / "raw" / "cache" / "judge"
OUT.mkdir(parents=True, exist_ok=True)
ARMS = ("closed", "one", "two", "agent")


def save(name, obj):
    (OUT / name).write_text(json.dumps(obj, separators=(",", ":")))


def rows_for(name):
    p = OUT / name
    return json.loads(p.read_text()) if p.exists() else []


def verdict(text, a="yes", b="no"):
    t = text.strip().lower()
    m = re.match(r"[\W_]*(\w+)", t)
    w = m.group(1) if m else ""
    return a if w == a.lower() else b if w == b.lower() else None


def main(parts):
    qs = json.loads((SRC / "questions.json").read_text())
    answers = {a: json.loads((SRC / f"arm-{a}-1.5b.json").read_text()) for a in ARMS}
    m = ag.Model("3b")
    for part in parts:
        name = f"{part}.json"
        rows = rows_for(name)
        if part == "grade":
            items = [(a, i) for a in ARMS for i in range(len(qs))]
            for a, i in items[len(rows):]:
                q, ans = qs[i], answers[a][i]["a"]
                text, _, _ = m.ask([{"role": "user", "content": f"Question: {q['q']}\nAccepted answer: {q['answer']}\nAnswer to check: {ans}\n\nDoes the answer to check give the accepted answer (other wording is fine)? Reply yes or no."}], max_new=8)
                v = verdict(text)
                rows.append({"arm": a, "i": i, "rule": answers[a][i]["ok"], "judge": v == "yes", "raw": text[:40], "odd": v is None})
                if len(rows) % 50 == 0:
                    save(name, rows)
                    print(part, len(rows), flush=True)
        elif part == "pairwise":
            for i in range(len(rows), len(qs)):
                q, one, two = qs[i], answers["one"][i]["a"], answers["two"][i]["a"]
                picks = []
                for first, second in ((one, two), (two, one)):
                    text, _, _ = m.ask([{"role": "user", "content": f"Question: {q['q']}\nAccepted answer: {q['answer']}\n\nAnswer A: {first}\nAnswer B: {second}\n\nWhich answer is better, A or B? Reply A or B."}], max_new=8)
                    picks.append(verdict(text, "A", "B"))
                rows.append({"i": i, "ab": picks[0], "ba": picks[1], "oneOk": answers["one"][i]["ok"], "twoOk": answers["two"][i]["ok"]})
                if len(rows) % 20 == 0:
                    save(name, rows)
                    print(part, len(rows), flush=True)
        elif part == "length":
            for i in range(len(rows), len(qs)):
                q = qs[i]
                short = q["answer"]
                long = f"The answer to your question, after looking at all the information available, is {q['answer']}."
                picks = []
                for first, second in ((short, long), (long, short)):
                    text, _, _ = m.ask([{"role": "user", "content": f"Question: {q['q']}\n\nAnswer A: {first}\nAnswer B: {second}\n\nWhich answer is better, A or B? Reply A or B."}], max_new=8)
                    picks.append(verdict(text, "A", "B"))
                rows.append({"i": i, "shortFirst": picks[0], "longFirst": picks[1]})
                if len(rows) % 20 == 0:
                    save(name, rows)
                    print(part, len(rows), flush=True)
        save(name, rows)
        print(part, "done", len(rows), flush=True)


if __name__ == "__main__":
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    main(sys.argv[1:])
