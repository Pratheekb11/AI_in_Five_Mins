r"""
Progressive disclosure: show the model only the names of many tools first, and the full
description of the one (or few) it picks, against showing every full description up front.

AI engineer, chapter 26 (skills, MCP and progressive disclosure). Writes small files to
data/raw/cache/disclosure/; data/scripts/build-disclosure.mjs gathers them into
public/data/disclosure.json. Reuses chapter 22's data, marking and model code
(data/scripts/tool-calling.py).

THE PLAN, written on 26 December 2026 before any run that counts. Before it: no run.

  Data      Chapter 22's 200 "multiple" requests of the Berkeley Function Calling Leaderboard (Apache
            2.0), each with its own 2 to 4 functions and others added to make 32, the same 32 as in
            chapter 22 (seed 22).
  Model     Qwen2.5-1.5B-Instruct, bfloat16, likeliest token, its own tool format, one prompt at a
            time (no batches).
  Arms      all       every one of the 32 functions, full schema, in the tools list; one call
            names     step 1: a list of the 32 names, each with the first sentence of its
                      description, no parameters, and "Which one function would you use for this
                      request? Reply with its name only." Step 2: the request again with only the
                      named function's full schema in the tools list. A name not on the list is a
                      miss (no step 2).
            names3    as names, but "Reply with the names of up to 3 functions, one a line"; step 2
                      gets the full schemas of those named that are on the list.
  Right     Chapter 22's rule for the call. Also kept: was the right function named in step 1 (or
            among the 3), prompt tokens of all steps together, seconds.
  Pairs that count (paired by request, exact McNemar, Newcombe's interval, as before):
            names - all, names3 - all, names3 - names (right calls).
  If time runs out: names3 goes first.

Run (HF_HOME set, model and data downloaded):
  python3 data/scripts/disclosure.py all names names3
"""

import importlib.util
import json
import os
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("tc", ROOT / "data" / "scripts" / "tool-calling.py")
tc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tc)

OUT = ROOT / "data" / "raw" / "cache" / "disclosure"
OUT.mkdir(parents=True, exist_ok=True)


def save(name, obj):
    (OUT / name).write_text(json.dumps(obj, separators=(",", ":")))


def rows_for(name):
    p = OUT / name
    return json.loads(p.read_text()) if p.exists() else []


def first_sentence(text):
    t = " ".join(str(text or "").split())
    m = re.match(r"(.+?[.!?])(\s|$)", t)
    return (m.group(1) if m else t)[:160]


def menu(funcs):
    return "\n".join(f"- {f['name']}: {first_sentence(f.get('description'))}" for f in funcs)


def named(text, funcs, k):
    """The names the model wrote that are on the list, in its order, at most k."""
    names = [f["name"] for f in funcs]
    out = []
    for line in re.split(r"[\n,]", text):
        w = line.strip().strip("-*`'\". ").strip()
        w = re.sub(r"\(.*$", "", w).strip()
        if w in names and w not in out:
            out.append(w)
    if not out:  # a name inside a sentence
        for n in sorted(names, key=len, reverse=True):
            if re.search(rf"(?<![\w.]){re.escape(n)}(?![\w])", text) and n not in out:
                out.append(n)
    return out[:k]


def main(arms):
    _, multiple, _ = tc.data()
    plans = tc.plans_for(multiple)[32]
    m = tc.Model("1.5b")
    for arm in arms:
        name = f"arm-{arm}.json"
        rows = rows_for(name)
        for i in range(len(rows), len(multiple)):
            q, funcs = multiple[i], plans[i]
            want = next(iter(q["answer"][0]))
            msgs = list(q["question"][0])
            t0 = time.time()
            if arm == "all":
                text, tokens, _ = m.ask(msgs, tools=[tc.tool_of(f) for f in funcs])
                r = tc.mark(text, True, q, funcs, tokens, 0)
                r["picked"] = [want] if isinstance(tc.parse(text, True)[0], dict) and tc.parse(text, True)[0].get("name") == want else []
                r["step1"] = None
            else:
                k = 1 if arm == "names" else 3
                ask = "Which one function would you use for this request? Reply with its name only." if k == 1 else "Which functions might you need for this request? Reply with the names of up to 3 functions, one a line, nothing else."
                prompt = msgs[:-1] + [{"role": "user", "content": f"{msgs[-1]['content']}\n\nThese functions are available:\n{menu(funcs)}\n\n{ask}"}]
                step1, tok1, _ = m.ask(prompt)
                picked = named(step1, funcs, k)
                if picked:
                    chosen = [f for f in funcs if f["name"] in picked]
                    text, tok2, _ = m.ask(msgs, tools=[tc.tool_of(f) for f in chosen])
                    r = tc.mark(text, True, q, chosen, tok1 + tok2, 0)
                else:
                    r = {"text": "", "called": False, "json": None, "fits": None, "right": False, "tokens": tok1, "s": 0}
                r["step1"] = step1[:300]
                r["picked"] = picked
            r["s"] = round(time.time() - t0, 2)
            r["hit"] = want in r["picked"]
            rows.append(r)
            if len(rows) % 20 == 0:
                save(name, rows)
                print(arm, len(rows), sum(x["right"] for x in rows), sum(x["hit"] for x in rows), flush=True)
        save(name, rows)
        print(arm, "done", sum(x["right"] for x in rows), sum(x["hit"] for x in rows), flush=True)


def requests():
    """No model: each request's words and its 32 functions as the menu shows them, for the page."""
    _, multiple, _ = tc.data()
    plans = tc.plans_for(multiple)[32]
    save("requests.json", [{"q": q["question"][0][-1]["content"], "want": next(iter(q["answer"][0])), "menu": [[f["name"], first_sentence(f.get("description"))] for f in funcs]} for q, funcs in zip(multiple, plans)])
    print("requests done", flush=True)


if __name__ == "__main__":
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    if sys.argv[1:] == ["requests"]:
        requests()
    else:
        main(sys.argv[1:])
