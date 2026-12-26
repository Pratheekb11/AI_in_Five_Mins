r"""
Retrieval: how a program finds the few passages that answer a question, and what each step
(cutting, searching by words or by meaning, both, reordering) buys.

AI engineer, chapter 21. Writes small files to data/raw/cache/retrieval/;
data/scripts/build-retrieval.mjs gathers them into public/data/retrieval.json.

THE PLAN, written on 26 December 2026 before any run that counts. Before it: none; the models had
not yet been downloaded.

  Corpora   A. The 48 Wikipedia articles of SQuAD 1.1's validation set (Rajpurkar and others, 2016,
               CC BY-SA 4.0), each article its paragraphs joined, in order. 1,000 of its 10,570
               questions, drawn with seed 21, one question an id. The evidence is the first given
               answer, at the place in its paragraph where the crowd worker marked it.
            B. Chapter 14's book (Burgess, The Adventures of Old Man Coyote, Gutenberg 46952, cleaned as
               chapter 14 cleaned it) and its 43 questions, which we wrote. The evidence is each
               question's quote. No model can have seen these questions. SQuAD's can have been: the
               model card of all-MiniLM-L6-v2 lists SQuAD among its training pairs.
            Words are what whitespace separates. The evidence is a range of words: from its first
            word to its last, as they stand in the document.

  Found     A passage holds the evidence when the whole range lies inside it. A range cut by a
            border between two passages is in neither (overlap is there for that).
            Rank: the place of the first passage, in a search's order, that holds the evidence;
            none if it is not in the first 100. Recall at k: the share of questions with a rank of
            k or better.
            At a budget: the prompt gets as many whole passages as fit in 512 words (512 / size),
            so every way of cutting pays the same. This is the main measure; plain recall at k is
            also kept, and favours long passages, which cost more.

  Cutting   Windows of 32, 64, 128, 256 and 512 words, cut from each document separately, no overlap,
            the last one shorter. At 128 also: windows with half overlap (a new one every 64
            words); and sentences packed in order up to 128 words (chapter 14's way).

  Search    keywords  BM25 (k1 1.2, b 0.75), lower case, words of letters and digits, no stop list,
                      no stemming. Written here, about 30 lines.
            meaning   all-MiniLM-L6-v2 (sentence-transformers, as published): cosine of normalized
                      vectors. It reads at most 256 word pieces of a passage; how many passages are
                      longer is counted.
            both      reciprocal rank fusion of the first 100 of each, k = 60.
            reorder   cross-encoder/ms-marco-MiniLM-L6-v2 scores question and passage together, for
                      the first 30 of "both"; its order replaces theirs, the rest follow as they were.
                      Run at 128 words for all questions of A and B; at 64 and 256 for the first 300
                      questions of A and all of B.
            Time: seconds to build each index, milliseconds for each question, on this computer
            (4 CPU cores).

  Answers   Qwen2.5-0.5B-Instruct (as published, bfloat16, always the likeliest token, at most 24
            new tokens, its own chat template) answers the first 300 questions of A:
              none     the question alone
              gold     with the paragraph in which the answer was marked (a perfect search)
              and with what fills 512 words, from: keywords, meaning, both, reorder at 128 words;
              both at 32 and at 512 words.
            Right: after SQuAD's own normalisation (lower case, no punctuation, no a/an/the), the
            answer contains one of the accepted answers as whole words. Read afterwards; a wider count
            is given if the rule misjudges some.
            For every question and setting it is kept whether the evidence was in the prompt, so
            that "found and answered", "found and missed", "not found and answered" can be counted.

  Pairs that count, on the 1,000 questions of A, each at a budget of 512 words, paired by question:
            1. best size against 32 and against 512 (one size chosen as the best: the highest
               recall at the budget for "both"; then both pairs are tested).
            2. both - keywords, both - meaning, keywords - meaning, at 128 words.
            3. reorder - both, at 128 words.
            4. half overlap - none, sentences - windows, at 128 words.
            And for the answers (300 questions): reorder - none, gold - reorder, both at the best size
            - both at 512.
            Test: exact McNemar, with Newcombe's interval (method 10), as in chapters 19 and 20. Clear:
            the interval leaves out zero and p is below 0.05. Each claim is then looked at on B; with
            43 questions, B can show the same direction but seldom prove it.

  Checks    a. A second meaning model, BAAI/bge-small-en-v1.5 (with its query instruction), at 128.
            b. Recall at k = 1, 3, 5, 10 and 20, not only at the budget.
            If time runs out: check a goes first, then reorder at 64 and 256.

  ADDED on 26 December 2026 at 05:40 UTC, after the searches of A and B had been run and their counts
  seen (keywords ahead of meaning on both), and before any answer had been looked at:
            c. SQuAD's crowd workers wrote each question looking at its paragraph, and borrowed its
               words; so did we for B. Users do not have the passage in front of them. So the first
               300 questions of A are written again by Qwen2.5-1.5B-Instruct (likeliest token), told to
               keep the meaning and use other words, without the passage. A rewrite that names the
               answer is not used (the original stays in, marked). Every search at 128 words, and
               the overlap of question words with the evidence paragraph, before and after.
               This check was not planned; whatever it shows is a lean, not a finding.

  ADDED on 26 December 2026 at 07:00 UTC, after an independent review of the first draft, which asked
  whether the other pieces in the prompt, rather than the length of the prompt, cost the answers:
            d. The same 300 questions, the right paragraph handed over together with the first three pieces
               of the reordered search at 128 words that do not hold the answer, the paragraph at a place
               drawn with seed 21. About as many words as the searched prompts.

Run (HF_HOME set, models and data downloaded):
  python3 data/scripts/retrieval.py reword       # check c
  python3 data/scripts/retrieval.py crowd        # check d

Run (HF_HOME set, models and data downloaded):
  python3 data/scripts/retrieval.py index        # cutting, both corpora, every search
  python3 data/scripts/retrieval.py answer       # the 300 questions, every setting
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
OUT = ROOT / "data" / "raw" / "cache" / "retrieval"
OUT.mkdir(parents=True, exist_ok=True)
SEED = 21
N_A = 1000
N_ANSWER = 300
BUDGET = 512
SIZES = [32, 64, 128, 256, 512]
DEPTH = 100
RERANK_DEPTH = 30
EMBED = "sentence-transformers/all-MiniLM-L6-v2"
EMBED2 = "BAAI/bge-small-en-v1.5"
RERANK = "cross-encoder/ms-marco-MiniLM-L6-v2"
CHAT = "Qwen/Qwen2.5-0.5B-Instruct"
SQUAD = ("rajpurkar/squad", "plain_text/validation-00000-of-00001.parquet")
BOOK = ROOT / "data" / "raw" / "pg46952.txt"


def save(name, obj):
    (OUT / name).write_text(json.dumps(obj, separators=(",", ":")))


def load(name):
    return json.loads((OUT / name).read_text())


# ------------------------------------------------------------------ corpora --


def squad():
    """48 articles as word lists, and 1,000 questions with the word range of their evidence."""
    import pyarrow.parquet as pq
    from huggingface_hub import hf_hub_download

    t = pq.read_table(hf_hub_download(SQUAD[0], SQUAD[1], repo_type="dataset")).to_pylist()
    titles, paras = [], {}
    for r in t:
        if r["title"] not in paras:
            titles.append(r["title"])
            paras[r["title"]] = []
        if r["context"] not in paras[r["title"]]:
            paras[r["title"]].append(r["context"])
    docs, where = [], {}
    for ti, title in enumerate(titles):
        words = []
        for pi, p in enumerate(paras[title]):
            where[(title, p)] = (ti, len(words), pi)
            words += p.split()
        docs.append({"title": title, "words": words, "paras": [p.split() for p in paras[title]]})
    seen, rows = set(), []
    for r in t:
        if r["id"] in seen:
            continue
        seen.add(r["id"])
        rows.append(r)
    random.Random(SEED).shuffle(rows)
    qs = []
    for r in rows[:N_A]:
        ti, start, pi = where[(r["title"], r["context"])]
        a, s = r["answers"]["text"][0], r["answers"]["answer_start"][0]
        # words of the paragraph before the answer, and words of the answer, by the same split
        before = len(r["context"][:s].split()) if r["context"][:s].endswith((" ", "\n")) or s == 0 else len(r["context"][:s].split()) - 1
        span = len(r["context"][: s + len(a)].split()) - 1
        qs.append({"id": r["id"], "q": r["question"], "answers": list(dict.fromkeys(r["answers"]["text"])), "doc": ti, "para": pi, "ev": [start + before, start + span]})
    return docs, qs


def book():
    """Chapter 14's book, cleaned the same way, and its 43 questions with the word range of their quote."""
    raw = BOOK.read_text(encoding="utf-8")
    s = raw.index("\n", raw.index("*** START OF")) + 1
    body = raw[s : raw.index("*** END OF")].replace("\r", "")
    body = re.sub(r"\[Illustration[^\]]*\]", "", body)
    body = re.sub(r"^\|", "", body, flags=re.M)
    paras = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", body)]
    paras = [p for p in paras if p]
    words = " ".join(paras).split()
    key = json.loads((ROOT / "public" / "data" / "adapt.json").read_text())
    qs = []
    for q in key["questions"]:
        # as chapter 14 found it: the quote with its whitespace made single, anywhere in the text
        flat, quote = " ".join(words), " ".join(q["quote"].split())
        c = flat.find(quote)
        if c < 0:
            raise SystemExit(f"quote not found: {q['id']}")
        first = len(flat[:c].split()) - (0 if c == 0 or flat[c - 1] == " " else 1)
        last = len(flat[: c + len(quote)].split()) - 1
        qs.append({"id": q["id"], "q": q["q"], "answers": q["keys"], "doc": 0, "ev": [first, last]})
    return [{"title": key["book"]["title"], "words": words, "paras": [p.split() for p in paras]}], qs


# ------------------------------------------------------------------ cutting --


def windows(docs, size, step=None):
    step = step or size
    out = []
    for d, doc in enumerate(docs):
        n = len(doc["words"])
        for s in range(0, n, step):
            out.append((d, s, min(n, s + size)))
            if s + size >= n:
                break
    return out


SENT = re.compile(r"[^.!?]+[.!?]+[\"”’)]*\s*|[^.!?]+$")


def sentences(docs, size):
    """Sentences packed in order up to `size` words; a paragraph does not start a new piece."""
    out = []
    for d, doc in enumerate(docs):
        at, cur, n = 0, None, 0
        for p in doc["paras"]:
            text = re.sub(r"\b(Mr|Mrs|Dr|St)\. ", "\\1\u00a0", " ".join(p))
            for s in SENT.findall(text) or [text]:
                k = len(s.split())
                if not k:
                    continue
                if cur is not None and n + k > size:
                    out.append((d, cur, at))
                    cur, n = None, 0
                if cur is None:
                    cur = at
                at += k
                n += k
        if cur is not None:
            out.append((d, cur, at))
    return out


def cuttings():
    c = {f"w{s}": (lambda docs, s=s: windows(docs, s)) for s in SIZES}
    c["o128"] = lambda docs: windows(docs, 128, 64)
    c["s128"] = lambda docs: sentences(docs, 128)
    return c


def text_of(docs, ch):
    d, s, e = ch
    return " ".join(docs[d]["words"][s:e])


def holds(ch, q):
    d, s, e = ch
    return d == q["doc"] and s <= q["ev"][0] and q["ev"][1] < e


# ------------------------------------------------------------------- search --

TOKEN = re.compile(r"[a-z0-9]+")


class BM25:
    def __init__(self, texts, k1=1.2, b=0.75):
        self.k1, self.b = k1, b
        self.docs = [Counter(TOKEN.findall(t.lower())) for t in texts]
        self.len = [sum(c.values()) for c in self.docs]
        self.avg = sum(self.len) / len(self.len)
        df = Counter(w for c in self.docs for w in c)
        n = len(self.docs)
        self.idf = {w: math.log(1 + (n - f + 0.5) / (f + 0.5)) for w, f in df.items()}
        self.post = {}
        for i, c in enumerate(self.docs):
            for w, f in c.items():
                self.post.setdefault(w, []).append((i, f))

    def top(self, query, k=DEPTH):
        score = Counter()
        for w in set(TOKEN.findall(query.lower())):
            for i, f in self.post.get(w, ()):
                score[i] += self.idf[w] * f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * self.len[i] / self.avg))
        return [i for i, _ in score.most_common(k)]


def fuse(*lists, k=60):
    score = Counter()
    for l in lists:
        for r, i in enumerate(l):
            score[i] += 1 / (k + r + 1)
    return [i for i, _ in score.most_common(DEPTH)]


def rank(order, chunks, q):
    for r, i in enumerate(order):
        if holds(chunks[i], q):
            return r + 1
    return 0


# ---------------------------------------------------------------- the runs --


def index():
    import numpy as np
    import torch
    from sentence_transformers import CrossEncoder, SentenceTransformer

    torch.manual_seed(SEED)
    torch.set_num_threads(4)
    embed = SentenceTransformer(EMBED, device="cpu")
    rerank = CrossEncoder(RERANK, device="cpu")
    corpora = {"A": squad()}
    if BOOK.exists():
        corpora["B"] = book()
    else:
        print("book not found: corpus B left out", flush=True)
    for name, (docs, qs) in corpora.items():
        info = {"docs": len(docs), "words": sum(len(d["words"]) for d in docs), "questions": len(qs), "titles": [d["title"] for d in docs]}
        # a border between pieces can cut the evidence: how often, by cutting
        info["cut"] = {}
        ranks = {}
        for cname, cut in cuttings().items():
            chunks = cut(docs)
            texts = [text_of(docs, c) for c in chunks]
            info["cut"][cname] = {"pieces": len(chunks), "split": sum(not any(holds(c, q) for c in chunks) for q in qs), "long": 0}
            t0 = time.time()
            bm = BM25(texts)
            t_bm = time.time() - t0
            t0 = time.time()
            vec = embed.encode(texts, batch_size=64, normalize_embeddings=True, convert_to_numpy=True)
            t_vec = time.time() - t0
            info["cut"][cname]["long"] = sum(len(embed.tokenizer(t)["input_ids"]) > embed.max_seq_length for t in texts)
            info["cut"][cname]["seconds"] = {"keywords": round(t_bm, 2), "meaning": round(t_vec, 1)}
            t0 = time.time()
            qv = embed.encode([q["q"] for q in qs], batch_size=64, normalize_embeddings=True, convert_to_numpy=True)
            t_q = (time.time() - t0) / len(qs)
            r = {"keywords": [], "meaning": [], "both": []}
            ms_bm = 0.0
            for i, q in enumerate(qs):
                t0 = time.time()
                kw = bm.top(q["q"])
                ms_bm += time.time() - t0
                me = list(np.argsort(-(vec @ qv[i]))[:DEPTH])
                me = [int(x) for x in me]
                bo = fuse(kw, me)
                r["keywords"].append(rank(kw, chunks, q))
                r["meaning"].append(rank(me, chunks, q))
                r["both"].append(rank(bo, chunks, q))
                if cname == "w128" or (cname in ("w64", "w256") and (name == "B" or i < N_ANSWER)):
                    t0 = time.time()
                    head = bo[:RERANK_DEPTH]
                    s = rerank.predict([(q["q"], texts[j]) for j in head], batch_size=32)
                    order = [head[j] for j in np.argsort(-np.asarray(s), kind="stable")] + bo[RERANK_DEPTH:]
                    r.setdefault("reorder", []).append(rank(order, chunks, q))
                    info["cut"][cname].setdefault("rerankMs", 0.0)
                    info["cut"][cname]["rerankMs"] += 1000 * (time.time() - t0)
                if name == "A" and i < N_ANSWER and cname in ("w32", "w128", "w512"):
                    tops = {"keywords": kw, "meaning": me, "both": bo}
                    if "reorder" in r and len(r["reorder"]) == i + 1:
                        tops["reorder"] = order
                    keep = BUDGET // int(cname[1:])
                    save(f"top-{name}-{cname}-{i}.json", {k: [list(chunks[j]) for j in v[:keep]] for k, v in tops.items()})
            if "rerankMs" in info["cut"][cname]:
                info["cut"][cname]["rerankMs"] = round(info["cut"][cname]["rerankMs"] / len(r["reorder"]), 1)
            info["cut"][cname]["ms"] = {"keywords": round(1000 * ms_bm / len(qs), 2), "meaning": round(1000 * t_q, 2)}
            ranks[cname] = r
            print(name, cname, len(chunks), {k: sum(0 < x <= max(1, BUDGET // (int(cname[1:]) if cname[0] == "w" else 128)) for x in v) for k, v in r.items()}, flush=True)
        # check a: a second meaning model, at 128 words
        try:
            e2 = SentenceTransformer(EMBED2, device="cpu")
            chunks = windows(docs, 128)
            texts = [text_of(docs, c) for c in chunks]
            vec = e2.encode(texts, batch_size=64, normalize_embeddings=True, convert_to_numpy=True)
            qv = e2.encode(["Represent this sentence for searching relevant passages: " + q["q"] for q in qs], batch_size=64, normalize_embeddings=True, convert_to_numpy=True)
            ranks["w128"]["meaning2"] = [rank([int(x) for x in np.argsort(-(vec @ qv[i]))[:DEPTH]], chunks, q) for i, q in enumerate(qs)]
        except Exception as err:  # noqa: BLE001
            print("check a not run:", err, flush=True)
        save(f"info-{name}.json", info)
        save(f"ranks-{name}.json", ranks)
        save(f"questions-{name}.json", [{k: q[k] for k in ("id", "q", "answers", "ev", "doc")} | ({"para": q["para"]} if "para" in q else {}) for q in qs])
        if name == "A":
            save("docs-A.json", [{"title": d["title"], "words": d["words"], "paraWords": [len(p) for p in d["paras"]]} for d in docs])


def norm(s):
    s = s.lower()
    s = "".join(ch if ch.isalnum() or ch.isspace() else " " for ch in s)
    s = re.sub(r"\b(a|an|the)\b", " ", s)
    return " ".join(s.split())


def right(answer, accepted):
    a = f" {norm(answer)} "
    return any(f" {norm(x)} " in a for x in accepted if norm(x))


def answer():
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    torch.manual_seed(SEED)
    torch.set_num_threads(4)
    tok = AutoTokenizer.from_pretrained(CHAT)
    model = AutoModelForCausalLM.from_pretrained(CHAT, dtype=torch.bfloat16).eval()
    docs = load("docs-A.json")
    qs = load("questions-A.json")[:N_ANSWER]
    settings = ["none", "gold"] + [f"{m}-w128" for m in ("keywords", "meaning", "both", "reorder")] + ["both-w32", "both-w512"]
    path = OUT / "answers-A.json"
    done = json.loads(path.read_text()) if path.exists() else {}
    SYSTEM = "Answer the question from the passages. Reply with the answer only, in a few words."
    for st in settings:
        rows = done.get(st, [])
        t0 = time.time()
        for i in range(len(rows), len(qs)):
            q = qs[i]
            if st == "none":
                msgs = [{"role": "system", "content": "Answer the question. Reply with the answer only, in a few words."}, {"role": "user", "content": q["q"]}]
                found, words = None, 0
            else:
                if st == "gold":
                    d, p = q["doc"], q["para"]
                    start = sum(docs[d]["paraWords"][:p])
                    pieces = [[d, start, start + docs[d]["paraWords"][p]]]
                else:
                    method, cut = st.split("-")
                    pieces = load(f"top-A-{cut}-{i}.json")[method]
                found = any(c[0] == q["doc"] and c[1] <= q["ev"][0] and q["ev"][1] < c[2] for c in pieces)
                words = sum(c[2] - c[1] for c in pieces)
                body = "\n\n".join(f"[{k + 1}] " + " ".join(docs[c[0]]["words"][c[1] : c[2]]) for k, c in enumerate(pieces))
                msgs = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": f"Passages:\n{body}\n\nQuestion: {q['q']}"}]
            ids = tok.apply_chat_template(msgs, add_generation_prompt=True, return_tensors="pt", return_dict=True)
            with torch.no_grad():
                out = model.generate(**ids, max_new_tokens=24, do_sample=False, repetition_penalty=1.0, pad_token_id=tok.eos_token_id)
            text = tok.decode(out[0, ids["input_ids"].shape[1] :], skip_special_tokens=True).strip()
            rows.append({"a": text, "ok": right(text, q["answers"]), "found": found, "tokens": int(ids["input_ids"].shape[1]), "words": words})
            if (i + 1) % 25 == 0:
                done[st] = rows
                path.write_text(json.dumps(done))
                print(st, i + 1, sum(r["ok"] for r in rows), f"{(time.time() - t0) / (i + 1 - len(done.get(st, [])) + 25):.2f}s", flush=True)
        done[st] = rows
        path.write_text(json.dumps(done))
        print(st, "done", sum(r["ok"] for r in rows), "of", len(rows), flush=True)


REWRITER = "Qwen/Qwen2.5-1.5B-Instruct"


def reword():
    """Check c: the first 300 questions of A in other words, and every search at 128 words."""
    import numpy as np
    import torch
    from sentence_transformers import CrossEncoder, SentenceTransformer
    from transformers import AutoModelForCausalLM, AutoTokenizer

    torch.manual_seed(SEED)
    torch.set_num_threads(4)
    qs = load("questions-A.json")[:N_ANSWER]
    path = OUT / "reworded-A.json"
    rows = json.loads(path.read_text()) if path.exists() else []
    if len(rows) < len(qs):
        tok = AutoTokenizer.from_pretrained(REWRITER)
        model = AutoModelForCausalLM.from_pretrained(REWRITER, dtype=torch.bfloat16).eval()
        ask = "Rewrite this question so that it asks for exactly the same thing in different words. Use other words than the question does wherever you can. Reply with the new question only."
        for q in qs[len(rows) :]:
            msgs = [{"role": "user", "content": f"{ask}\n\nQuestion: {q['q']}"}]
            ids = tok.apply_chat_template(msgs, add_generation_prompt=True, return_tensors="pt", return_dict=True)
            with torch.no_grad():
                out = model.generate(**ids, max_new_tokens=48, do_sample=False, repetition_penalty=1.0, pad_token_id=tok.eos_token_id)
            text = tok.decode(out[0, ids["input_ids"].shape[1] :], skip_special_tokens=True).strip().split("\n")[0].strip()
            rows.append({"q": text, "gives": right(text, q["answers"])})
            if len(rows) % 25 == 0:
                path.write_text(json.dumps(rows))
                print("reworded", len(rows), flush=True)
        path.write_text(json.dumps(rows))
    docs = load("docs-A.json")
    embed = SentenceTransformer(EMBED, device="cpu")
    rerank = CrossEncoder(RERANK, device="cpu")
    chunks = [tuple(c) for c in windows([{"words": d["words"]} for d in docs], 128)]
    texts = [" ".join(docs[d]["words"][s:e]) for d, s, e in chunks]
    bm = BM25(texts)
    vec = embed.encode(texts, batch_size=64, normalize_embeddings=True, convert_to_numpy=True)
    used = [r["q"] if not r["gives"] else q["q"] for r, q in zip(rows, qs)]
    qv = embed.encode(used, batch_size=64, normalize_embeddings=True, convert_to_numpy=True)
    ranks = {"keywords": [], "meaning": [], "both": [], "reorder": []}
    overlap = {"before": [], "after": []}
    for i, q in enumerate(qs):
        kw = bm.top(used[i])
        me = [int(x) for x in np.argsort(-(vec @ qv[i]))[:DEPTH]]
        bo = fuse(kw, me)
        head = bo[:RERANK_DEPTH]
        sc = rerank.predict([(used[i], texts[j]) for j in head], batch_size=32)
        order = [head[j] for j in np.argsort(-np.asarray(sc), kind="stable")] + bo[RERANK_DEPTH:]
        for name, o in (("keywords", kw), ("meaning", me), ("both", bo), ("reorder", order)):
            ranks[name].append(rank(o, chunks, q))
        d, p = q["doc"], q["para"]
        start = sum(docs[d]["paraWords"][:p])
        para = set(TOKEN.findall(" ".join(docs[d]["words"][start : start + docs[d]["paraWords"][p]]).lower()))
        for k, text in (("before", q["q"]), ("after", used[i])):
            w = set(TOKEN.findall(text.lower()))
            overlap[k].append(round(len(w & para) / max(1, len(w)), 3))
    save("reworded-ranks-A.json", {"ranks": ranks, "overlap": overlap, "kept": sum(r["gives"] for r in rows)})
    print({k: sum(0 < x <= 4 for x in v) for k, v in ranks.items()}, flush=True)


def crowd():
    """Check d: the right paragraph among three pieces that do not hold the answer."""
    import numpy as np
    import torch
    from sentence_transformers import CrossEncoder, SentenceTransformer
    from transformers import AutoModelForCausalLM, AutoTokenizer

    torch.manual_seed(SEED)
    torch.set_num_threads(4)
    docs = load("docs-A.json")
    qs = load("questions-A.json")[:N_ANSWER]
    # the first pieces of the reordered search at 128 words, as far down as needed to find three without the answer
    embed = SentenceTransformer(EMBED, device="cpu")
    rerank = CrossEncoder(RERANK, device="cpu")
    chunks = [tuple(c) for c in windows([{"words": d["words"]} for d in docs], 128)]
    texts = [" ".join(docs[d]["words"][s:e]) for d, s, e in chunks]
    bm = BM25(texts)
    vec = embed.encode(texts, batch_size=64, normalize_embeddings=True, convert_to_numpy=True)
    qv = embed.encode([q["q"] for q in qs], batch_size=64, normalize_embeddings=True, convert_to_numpy=True)
    rnd = random.Random(SEED)
    plans = []
    for i, q in enumerate(qs):
        bo = fuse(bm.top(q["q"]), [int(x) for x in np.argsort(-(vec @ qv[i]))[:DEPTH]])
        head = bo[:RERANK_DEPTH]
        sc = rerank.predict([(q["q"], texts[j]) for j in head], batch_size=32)
        order = [head[j] for j in np.argsort(-np.asarray(sc), kind="stable")] + bo[RERANK_DEPTH:]
        d, p = q["doc"], q["para"]
        start = sum(docs[d]["paraWords"][:p])
        gold = (d, start, start + docs[d]["paraWords"][p])
        # a piece that overlaps the paragraph at all is not a distractor
        others = [chunks[j] for j in order if not (chunks[j][0] == d and chunks[j][1] < gold[2] and gold[1] < chunks[j][2])][:3]
        at = rnd.randrange(4)
        plans.append(others[:at] + [gold] + others[at:])
    del embed, rerank
    tok = AutoTokenizer.from_pretrained(CHAT)
    model = AutoModelForCausalLM.from_pretrained(CHAT, dtype=torch.bfloat16).eval()
    SYSTEM = "Answer the question from the passages. Reply with the answer only, in a few words."
    rows = []
    for q, pieces in zip(qs, plans):
        body = "\n\n".join(f"[{k + 1}] " + " ".join(docs[c[0]]["words"][c[1] : c[2]]) for k, c in enumerate(pieces))
        msgs = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": f"Passages:\n{body}\n\nQuestion: {q['q']}"}]
        ids = tok.apply_chat_template(msgs, add_generation_prompt=True, return_tensors="pt", return_dict=True)
        with torch.no_grad():
            out = model.generate(**ids, max_new_tokens=24, do_sample=False, repetition_penalty=1.0, pad_token_id=tok.eos_token_id)
        text = tok.decode(out[0, ids["input_ids"].shape[1] :], skip_special_tokens=True).strip()
        place = [k for k, c in enumerate(pieces) if c[1] == sum(docs[q["doc"]]["paraWords"][: q["para"]]) and c[0] == q["doc"]][0]
        rows.append({"a": text, "ok": right(text, q["answers"]), "found": True, "tokens": int(ids["input_ids"].shape[1]), "words": sum(c[2] - c[1] for c in pieces), "place": place})
        if len(rows) % 50 == 0:
            print("crowd", len(rows), sum(r["ok"] for r in rows), flush=True)
    path = OUT / "answers-A.json"
    done = json.loads(path.read_text())
    done["crowd"] = rows
    path.write_text(json.dumps(done))
    print("crowd done", sum(r["ok"] for r in rows), flush=True)


if __name__ == "__main__":
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    {"index": index, "answer": answer, "reword": reword, "crowd": crowd}[sys.argv[1]]()
