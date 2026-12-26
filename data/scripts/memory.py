r"""
Memory: what an assistant should carry from one conversation to the next, and how. The whole
history, notes the model wrote after each conversation, or a search over what was said, against
no memory at all, on the same questions about earlier chats.

AI engineer, chapter 25. Writes small files to data/raw/cache/memory/;
data/scripts/build-memory.mjs gathers them into public/data/memory.json.

THE PLAN, written on 26 December 2026 before any run that counts. Before it: no run.

  Data      LongMemEval (Wu and others, 2024; MIT), the cleaned "oracle" file as published on Hugging
            Face: for each question, only the earlier chat sessions that hold its answer, each with
            its date. We take every question of two types whose accepted answer is three words or
            fewer (so that a string rule can mark it): "single-session-user" (something the user said
            in one earlier chat) and "knowledge-update" (something the user said, then changed in a
            later chat: the newer one is right*). 111 questions: 52 and 59. No sample; all of them.
            Real histories hold many more chats than these; ours hold only the ones that matter, so
            this is the easy case for every arm.
  Model     Qwen2.5-1.5B-Instruct, as published, bfloat16, likeliest token, one prompt at a time.
  Arms      none    the question alone, with today's date
            full    every earlier session in order, each headed by its date, then the question
            notes   after each session, the model writes notes on it ("Write short notes of the facts
                    about the user in this conversation that would be worth remembering later, one a
                    line", at most 160 new tokens); the answer sees only the notes, each set headed by
                    its date
            search  the user's own messages from all sessions, searched by keywords (BM25, as in
                    chapter 21) with the question; the best 4, each with its date
            Every answer prompt ends: "Today is <date>. Answer with a few words only." At most 32
            new tokens.
  Right     The answer contains the accepted one as whole words after lower case, no punctuation,
            no articles, and number words up to twenty written as digits ("four" = "4").
  Pairs that count (paired by question, exact McNemar, Newcombe's interval, as before):
            full - none, notes - full, search - full; and full - none on each type alone.
  Also kept: prompt tokens, seconds, and for notes the notes themselves.
  If time runs out: search goes first, then notes.

  * Corrected after the runs, 16:40: a few knowledge-update questions ask for the earlier value
    ("Where do I initially keep my old sneakers?"), so "the newer one is right" holds for most, not all.
  Committed at 14:53, after the none and search arms had run (14:37 and 14:40) and before the full and
  notes arms; none and search were run again from the committed file afterwards (see PROVENANCE).

Run (HF_HOME set, model and data downloaded):
  python3 data/scripts/memory.py none full search notes
"""

import json
import math
import os
import re
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "raw" / "cache" / "memory"
OUT.mkdir(parents=True, exist_ok=True)
MODEL = "Qwen/Qwen2.5-1.5B-Instruct"
TYPES = ("single-session-user", "knowledge-update")
ANSWER = "Answer with a few words only."
NOTES = "Write short notes of the facts about the user in this conversation that would be worth remembering later, one a line."


def save(name, obj):
    (OUT / name).write_text(json.dumps(obj, separators=(",", ":")))


def rows_for(name):
    p = OUT / name
    return json.loads(p.read_text()) if p.exists() else []


def data():
    from huggingface_hub import hf_hub_download

    d = json.loads(Path(hf_hub_download("xiaowu0162/longmemeval-cleaned", "longmemeval_oracle.json", repo_type="dataset")).read_text())
    qs = [x for x in d if x["question_type"] in TYPES and len(str(x["answer"]).split()) <= 3]
    assert len(qs) == 111, len(qs)
    for x in qs:  # sessions in date order
        order = sorted(range(len(x["haystack_dates"])), key=lambda i: x["haystack_dates"][i])
        x["sessions"] = [(x["haystack_dates"][i], x["haystack_sessions"][i]) for i in order]
    return qs


NUM = {w: str(i) for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split())}


def norm(s):
    s = str(s).lower()
    s = "".join(ch if ch.isalnum() or ch.isspace() else " " for ch in s)
    s = re.sub(r"\b(a|an|the)\b", " ", s)
    return " ".join(NUM.get(w, w) for w in s.split())


def right(a, gold):
    g = norm(gold)
    return bool(g) and f" {g} " in f" {norm(a)} "


class BM25:
    def __init__(self, texts, k1=1.2, b=0.75):
        self.k1, self.b = k1, b
        docs = [Counter(re.findall(r"[a-z0-9]+", t.lower())) for t in texts]
        self.docs, self.len = docs, [sum(c.values()) for c in docs]
        self.avg = sum(self.len) / max(1, len(self.len))
        df = Counter(w for c in docs for w in c)
        n = len(docs)
        self.idf = {w: math.log(1 + (n - f + 0.5) / (f + 0.5)) for w, f in df.items()}

    def top(self, query, k):
        q = set(re.findall(r"[a-z0-9]+", str(query).lower()))
        def score(i):
            c = self.docs[i]
            return sum(self.idf[w] * c[w] * (self.k1 + 1) / (c[w] + self.k1 * (1 - self.b + self.b * self.len[i] / self.avg)) for w in q if w in c)
        return sorted(range(len(self.docs)), key=lambda i: -score(i))[:k]


class Model:
    def __init__(self):
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer

        torch.set_num_threads(4)
        self.torch = torch
        self.tok = AutoTokenizer.from_pretrained(MODEL)
        self.model = AutoModelForCausalLM.from_pretrained(MODEL, dtype=torch.bfloat16).eval()

    def ask(self, text, max_new=32):
        ids = self.tok.apply_chat_template([{"role": "user", "content": text}], add_generation_prompt=True, return_tensors="pt", return_dict=True)
        with self.torch.no_grad():
            out = self.model.generate(**ids, max_new_tokens=max_new, do_sample=False, pad_token_id=self.tok.eos_token_id)
        n = int(ids["input_ids"].shape[1])
        return self.tok.decode(out[0, n:], skip_special_tokens=True).strip(), n


def chat(session):
    return "\n".join(f"{'User' if t['role'] == 'user' else 'Assistant'}: {t['content']}" for t in session)


def ending(x):
    return f"Today is {x['question_date']}. {x['question']}\n\n{ANSWER}"


def arm_none(m, x):
    return ending(x), {}


def arm_full(m, x):
    hist = "\n\n".join(f"Conversation on {d}:\n{chat(s)}" for d, s in x["sessions"])
    return f"Earlier conversations with the user:\n\n{hist}\n\n{ending(x)}", {}


def arm_notes(m, x):
    notes, tok = [], 0
    for d, s in x["sessions"]:
        text, n = m.ask(f"{chat(s)}\n\n{NOTES}", max_new=160)
        notes.append((d, text))
        tok += n
    body = "\n\n".join(f"Notes from {d}:\n{t}" for d, t in notes)
    return f"Your notes from earlier conversations with the user:\n\n{body}\n\n{ending(x)}", {"notes": [t for _, t in notes], "noteTokens": tok}


def arm_search(m, x):
    said = [(d, t["content"]) for d, s in x["sessions"] for t in s if t["role"] == "user"]
    bm = BM25([t for _, t in said])
    top = sorted(bm.top(x["question"], 4))
    body = "\n\n".join(f"On {said[i][0]} the user said: {said[i][1]}" for i in top)
    return f"Things the user said in earlier conversations:\n\n{body}\n\n{ending(x)}", {"found": any(t.get("has_answer") for d, s in x["sessions"] for t in s if t["role"] == "user" and t["content"] in {said[i][1] for i in top})}


ARMS = {"none": arm_none, "full": arm_full, "notes": arm_notes, "search": arm_search}


def run(name, qs, m):
    rows = rows_for(f"arm-{name}.json")
    for x in qs[len(rows):]:
        t0 = time.time()
        prompt, extra = ARMS[name](m, x)
        a, n = m.ask(prompt)
        rows.append({"id": x["question_id"], "type": x["question_type"], "a": a, "ok": right(a, x["answer"]), "in": n, "s": round(time.time() - t0, 1), **extra})
        if len(rows) % 10 == 0:
            save(f"arm-{name}.json", rows)
            print(name, len(rows), sum(r["ok"] for r in rows), flush=True)
    save(f"arm-{name}.json", rows)
    print(name, "done", sum(r["ok"] for r in rows), flush=True)


def found_last(x):
    """No model: did the search's best 4 hold a message marked as holding the answer from the last chat (the newer one, for a fact that changed)?"""
    said = [(j, t) for j, (_, s) in enumerate(x["sessions"]) for t in s if t["role"] == "user"]
    top = BM25([t["content"] for _, t in said]).top(x["question"], 4)
    last = max(j for j, _ in said)
    return any(said[i][0] == last and said[i][1].get("has_answer") for i in top)


def reel(qs):
    """For the reel only: the user's lines about Rachel's move in one question, picked after the runs as an example."""
    x = next(x for x in qs if x["question"].startswith("Where did Rachel move to"))
    lines = [(d, t["content"]) for d, s in x["sessions"] for t in s if t["role"] == "user" and t.get("has_answer")]
    save("reel.json", {"id": x["question_id"], "q": x["question"], "answer": str(x["answer"]), "date": x["question_date"], "said": [{"date": d, "text": t} for d, t in lines]})


if __name__ == "__main__":
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    qs = data()
    if sys.argv[1:] == ["reel"]:
        reel(qs)
        sys.exit()
    save("questions.json", [{"id": x["question_id"], "type": x["question_type"], "q": x["question"], "answer": str(x["answer"]), "date": x["question_date"], "sessions": len(x["sessions"]), "words": sum(len(t["content"].split()) for _, s in x["sessions"] for t in s), "said": sum(t["role"] == "user" for _, s in x["sessions"] for t in s), "foundLast": found_last(x)} for x in qs])
    if sys.argv[1:] == ["questions"]:
        from huggingface_hub import hf_hub_download

        every = json.loads(Path(hf_hub_download("xiaowu0162/longmemeval-cleaned", "longmemeval_oracle.json", repo_type="dataset")).read_text())
        save("meta.json", {"dropped": sum(x["question_type"] in TYPES for x in every) - len(qs)})
        sys.exit()
    m = Model()
    for name in sys.argv[1:]:
        run(name, qs, m)
