r"""
What an agent is: a model, tools, a loop and a reason to stop, against fixed workflows on the same
questions. Also the runs behind chapter 24 (the agent's parts, one at a time).

AI engineer, chapters 23 and 24. Writes small files to data/raw/cache/agents/;
data/scripts/build-agents.mjs gathers them into public/data/agents.json, and
data/scripts/build-agent-parts.mjs into public/data/agent-parts.json.

THE PLAN, written on 26 December 2026 before any run that counts. Before it: no run; the speed of
the 1.5B on tool calls was measured for chapter 22 (about 5 seconds a call with a 260-token prompt).

  Data      HotpotQA (Yang and others, 2018; CC BY-SA 4.0), distractor validation set, "bridge"
            questions only: to answer, you find one fact, then use it to find the next ("Which year
            was the director of film X born?"). 200 drawn with seed 23. The library the tools search is
            every paragraph that comes with those 200 questions, pooled and de-duplicated (about 2,000;
            each question brings its two needed paragraphs and eight that nearly fit), so a search
            can pull another question's paragraph too.
  Tool      search(query): BM25 (chapter 21's) over the library, the 2 best paragraphs, each with its
            title, as the tool's reply. At most 120 words a paragraph.
  Model     Qwen2.5-1.5B-Instruct, as published, bfloat16, likeliest token, its own tool template.
            Check: Qwen2.5-3B-Instruct for "one search" and "agent", on the first 100 questions.
  Arms (chapter 23)
            closed      the question alone, no tools
            one search  workflow: search with the question, the 3 best paragraphs, then answer
            two searches workflow: search with the question (2 paragraphs); the model writes one
                        follow-up query (one call, the paragraphs in front of it); search again (2 more);
                        answer from all four. Our code decides the steps; the model fills them in.
            agent       the model gets the search tool and the question, and decides: call search
                        (any number of times), or answer in plain words. Its loop stops when it
                        answers, after 6 searches (then it must answer from what it has), or when it
                        writes a call our code cannot read (counted, and it is asked to answer).
            The answer request is the same in every arm: "Answer with a few words only."
  Right     SQuAD's normalisation (as chapter 21): the answer contains an accepted answer as whole
            words; the wider count, token F1 at least 0.5, beside it. Also kept: did any search in
            the question's run bring up both needed paragraphs; model calls; tokens read and written
            in all; seconds; how the run stopped.
  Pairs that count (paired by question, exact McNemar, Newcombe's interval, as before):
            agent - one search, agent - two searches, two searches - one search, one search - closed.
  Chapter 24, the agent's parts, on the first 100 questions, changing one thing at a time from the
  agent arm:
            limit 2     at most 2 searches instead of 6
            limit 12    at most 12
            no errors   a call our code cannot read gets no message back: the run just ends there
            no names    the tool's reply gives the paragraphs without their titles
            Pairs: each - the agent arm on the same 100.
  If time runs out: the 3B check goes first, then "no names".

  ADDED on 26 December 2026 at 12:01 UTC (first written as 12:03; the file's time shows 12:01), after the four arms on the 1.5B and the first 20 questions
  of the 3B check, and before any run of chapter 24's parts: the 1.5B agent searched in only 62 of
  200 runs and twice in 1, so a limit of 2 or 12, or the error message, could change almost nothing
  on it. The 3B searched in each of its first 20. Chapter 24's parts therefore run on the 3B, on the
  same first 100 questions, each against the 3B agent arm. Nothing else changes.

  ADDED on 26 December 2026 at 12:28 UTC (first written as 12:40; the file's time shows 12:28), after
  a review of chapter 23, while the first part (limit 2) was running and before it finished; its log
  prints running counts, which may have been on screen: each agent search returns 2 paragraphs where the "one search" workflow shows 3, so
  part of the gap between them may be the paragraph count. One more part for chapter 24, "three":
  the 3B agent with 3 paragraphs a search, on the same 100. Also noted: a search call written as
  bare JSON without Qwen's tags counts as an answer (once, question 12 of the 1.5B agent run);
  several calls in one turn all run, so the limit can be passed by a few; the normalisation turns
  punctuation into spaces where SQuAD's deletes it; the agent's answer request reads "When you know,
  answer with a few words only." The search tool's description still says "Returns the 2 best paragraphs,
  each with its title" in the "three" and "no names" parts.

Run (HF_HOME set, models and data downloaded):
  python3 data/scripts/agents.py arms 1.5b          # chapter 23
  python3 data/scripts/agents.py parts              # chapter 24, on the 3B (amendment above)
  python3 data/scripts/agents.py arms 3b            # the check, 100 questions
"""

import json
import math
import os
import random
import re
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "raw" / "cache" / "agents"
OUT.mkdir(parents=True, exist_ok=True)
SEED = 23
N = 200
MODELS = {"1.5b": "Qwen/Qwen2.5-1.5B-Instruct", "3b": "Qwen/Qwen2.5-3B-Instruct"}
ANSWER = "Answer with a few words only."
MAX_WORDS = 120


def save(name, obj):
    (OUT / name).write_text(json.dumps(obj, separators=(",", ":")))


def rows_for(name):
    p = OUT / name
    return json.loads(p.read_text()) if p.exists() else []


# --------------------------------------------------------------- the data --


def data():
    import pyarrow.parquet as pq
    from huggingface_hub import hf_hub_download

    t = pq.read_table(hf_hub_download("hotpotqa/hotpot_qa", "distractor/validation-00000-of-00001.parquet", repo_type="dataset")).to_pylist()
    bridge = [r for r in t if r["type"] == "bridge"]
    qs = random.Random(SEED).sample(bridge, N)
    library, seen = [], {}
    out = []
    for r in qs:
        ctx = r["context"]
        titles, sents = ctx["title"], ctx["sentences"]
        need = set(r["supporting_facts"]["title"])
        for title, ss in zip(titles, sents):
            text = " ".join(s.strip() for s in ss)
            key = (title, text)
            if key not in seen:
                seen[key] = len(library)
                words = text.split()
                library.append({"title": title, "text": " ".join(words[:MAX_WORDS])})
        out.append({"id": r["id"], "q": r["question"], "answer": r["answer"], "need": [seen[(t_, " ".join(s.strip() for s in ss))] for t_, ss in zip(titles, sents) if t_ in need]})
    return out, library


TOKEN = re.compile(r"[a-z0-9]+")


class BM25:
    def __init__(self, texts, k1=1.2, b=0.75):
        self.k1, self.b = k1, b
        docs = [Counter(TOKEN.findall(t.lower())) for t in texts]
        self.len = [sum(c.values()) for c in docs]
        self.avg = sum(self.len) / len(self.len)
        df = Counter(w for c in docs for w in c)
        n = len(docs)
        self.idf = {w: math.log(1 + (n - f + 0.5) / (f + 0.5)) for w, f in df.items()}
        self.post = {}
        for i, c in enumerate(docs):
            for w, f in c.items():
                self.post.setdefault(w, []).append((i, f))

    def top(self, query, k):
        score = Counter()
        for w in set(TOKEN.findall(str(query).lower())):
            for i, f in self.post.get(w, ()):
                score[i] += self.idf[w] * f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * self.len[i] / self.avg))
        return [i for i, _ in score.most_common(k)]


def norm(s):
    s = str(s).lower()
    s = "".join(ch if ch.isalnum() or ch.isspace() else " " for ch in s)
    s = re.sub(r"\b(a|an|the)\b", " ", s)
    return " ".join(s.split())


def right(a, gold):
    return f" {norm(gold)} " in f" {norm(a)} " if norm(gold) else False


def f1(a, gold):
    p, g = norm(a).split(), norm(gold).split()
    common = Counter(p) & Counter(g)
    same = sum(common.values())
    return 0.0 if same == 0 else 2 * same / (len(p) + len(g))


# -------------------------------------------------------------- the model --

SEARCH_TOOL = {"type": "function", "function": {"name": "search", "description": "Search the library of encyclopedia paragraphs. Returns the 2 best paragraphs, each with its title.", "parameters": {"type": "object", "properties": {"query": {"type": "string", "description": "What to look for, in a few words."}}, "required": ["query"]}}}


class Model:
    def __init__(self, key):
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer

        torch.manual_seed(SEED)
        torch.set_num_threads(4)
        self.torch = torch
        self.tok = AutoTokenizer.from_pretrained(MODELS[key])
        self.model = AutoModelForCausalLM.from_pretrained(MODELS[key], dtype=torch.bfloat16).eval()

    def ask(self, msgs, tools=None, max_new=96):
        kw = {"tools": tools} if tools else {}
        ids = self.tok.apply_chat_template(msgs, add_generation_prompt=True, return_tensors="pt", return_dict=True, **kw)
        with self.torch.no_grad():
            out = self.model.generate(**ids, max_new_tokens=max_new, do_sample=False, repetition_penalty=1.0, pad_token_id=self.tok.eos_token_id)
        n_in, n_out = int(ids["input_ids"].shape[1]), int(out.shape[1] - ids["input_ids"].shape[1])
        text = self.tok.decode(out[0, n_in:], skip_special_tokens=False).replace("<|im_end|>", "").replace("<|endoftext|>", "").strip()
        return text, n_in, n_out


def show(library, idx, names=True):
    return "\n\n".join((f"{library[i]['title']}: " if names else "") + library[i]["text"] for i in idx)


def calls_in(text):
    """Tool calls in Qwen's format; None for each one that cannot be read."""
    out = []
    for m in re.finditer(r"<tool_call>\s*(.*?)\s*(?:</tool_call>|$)", text, re.S):
        try:
            c = json.loads(m.group(1))
            q = c.get("arguments", {}).get("query") if isinstance(c, dict) and c.get("name") == "search" else None
            out.append(q if isinstance(q, str) and q.strip() else None)
        except json.JSONDecodeError:
            out.append(None)
    return out


def record(q, answer, calls, tin, tout, sec, seen, stop, trace=None, log=None, bad=0):
    r = {"a": answer, "ok": right(answer, q["answer"]), "f1": round(f1(answer, q["answer"]), 3), "calls": calls, "bad": bad, "in": tin, "out": tout, "s": round(sec, 1), "both": all(n in seen for n in q["need"]), "stop": stop}
    if trace is not None:
        r["trace"] = trace
    if log is not None:
        r["log"] = [{"role": x["role"], "content": x["content"][:1500]} for x in log]
    return r


def arm_closed(m, q, lib, bm):
    t0 = time.time()
    a, i, o = m.ask([{"role": "user", "content": f"{q['q']}\n\n{ANSWER}"}], max_new=32)
    return record(q, a, 1, i, o, time.time() - t0, set(), "answered")


def arm_one(m, q, lib, bm):
    t0 = time.time()
    top = bm.top(q["q"], 3)
    a, i, o = m.ask([{"role": "user", "content": f"Paragraphs:\n{show(lib, top)}\n\nQuestion: {q['q']}\n\n{ANSWER}"}], max_new=32)
    return record(q, a, 1, i, o, time.time() - t0, set(top), "answered")


def arm_two(m, q, lib, bm):
    t0 = time.time()
    first = bm.top(q["q"], 2)
    follow, i1, o1 = m.ask([{"role": "user", "content": f"Paragraphs:\n{show(lib, first)}\n\nQuestion: {q['q']}\n\nTo answer it, what should be looked up next? Reply with a short search query only."}], max_new=24)
    follow = follow.strip().strip('"').split("\n")[0]
    second = [i for i in bm.top(follow, 4) if i not in first][:2]
    a, i2, o2 = m.ask([{"role": "user", "content": f"Paragraphs:\n{show(lib, first + second)}\n\nQuestion: {q['q']}\n\n{ANSWER}"}], max_new=32)
    return record(q, a, 2, i1 + i2, o1 + o2, time.time() - t0, set(first + second), "answered", trace=[follow])


def arm_agent(m, q, lib, bm, limit=6, errors=True, names=True, k=2):
    t0 = time.time()
    msgs = [{"role": "user", "content": f"{q['q']}\n\nUse the search tool as often as you need. When you know, {ANSWER[0].lower() + ANSWER[1:]}"}]
    tin = tout = n = 0
    seen, trace = set(), []
    searches = bad = 0
    while True:
        tools = [SEARCH_TOOL] if searches < limit else None
        if tools is None:
            msgs.append({"role": "user", "content": f"No more searches. {ANSWER}"})
        text, i, o = m.ask(msgs, tools=tools)
        tin, tout, n = tin + i, tout + o, n + 1
        found = calls_in(text) if tools else []
        if not found:
            stop = "answered" if tools else "limit"
            answer = re.sub(r"<tool_call>.*", "", text, flags=re.S).strip()
            return record(q, answer, n, tin, tout, time.time() - t0, seen, stop, trace, msgs + [{"role": "assistant", "content": text}], bad)
        msgs.append({"role": "assistant", "content": text})
        replies = []
        for query in found:
            if query is None:
                trace.append(None)
                if not errors:
                    return record(q, "", n, tin, tout, time.time() - t0, seen, "unreadable", trace, None, 1)
                replies.append("Error: that call could not be read. Call search with {\"query\": \"...\"}, or answer.")
                bad += 1
                continue
            searches += 1
            trace.append(query)
            top = bm.top(query, k)
            seen |= set(top)
            replies.append(show(lib, top, names) or "No paragraphs found.")
        for r in replies:
            msgs.append({"role": "tool", "content": r})
        if all(x is None for x in found):
            # one more turn, then it has to answer
            msgs.append({"role": "user", "content": ANSWER})
            text, i, o = m.ask(msgs)
            tin, tout, n = tin + i, tout + o, n + 1
            answer = re.sub(r"<tool_call>.*", "", text, flags=re.S).strip()
            return record(q, answer, n, tin, tout, time.time() - t0, seen, "unreadable", trace, msgs + [{"role": "assistant", "content": text}], bad)


def run(name, qs, fn):
    rows = rows_for(name)
    for i in range(len(rows), len(qs)):
        rows.append(fn(qs[i]))
        if (i + 1) % 20 == 0:
            save(name, rows)
            print(name, i + 1, sum(r["ok"] for r in rows), flush=True)
    save(name, rows)
    print(name, "done", sum(r["ok"] for r in rows), flush=True)


def arms(key):
    qs, lib = data()
    bm = BM25([f"{p['title']} {p['text']}" for p in lib])
    m = Model(key)
    n = N if key == "1.5b" else 100
    for name, fn in (("agent", arm_agent), ("one", arm_one), ("two", arm_two), ("closed", arm_closed)):
        if key != "1.5b" and name not in ("agent", "one"):
            continue
        run(f"arm-{name}-{key}.json", qs[:n], lambda q, fn=fn: fn(m, q, lib, bm))
    save("questions.json", [{"id": q["id"], "q": q["q"], "answer": q["answer"], "need": q["need"]} for q in qs])
    save("library.json", lib)


def parts():
    qs, lib = data()
    bm = BM25([f"{p['title']} {p['text']}" for p in lib])
    m = Model("3b")
    which = sys.argv[2:] or ["limit2", "limit12", "noerrors", "nonames", "three"]
    for name, kw in (("limit2", {"limit": 2}), ("limit12", {"limit": 12}), ("noerrors", {"errors": False}), ("nonames", {"names": False}), ("three", {"k": 3})):
        if name not in which:
            continue
        run(f"part-{name}.json", qs[:100], lambda q, kw=kw: arm_agent(m, q, lib, bm, **kw))


if __name__ == "__main__":
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    {"arms": lambda: arms(sys.argv[2]), "parts": parts}[sys.argv[1]]()
