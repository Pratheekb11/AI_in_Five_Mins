r"""
What the training data does to a fine-tune: how many rows, how clean, repeats,
the held-out set, and the template.

AI engineer, chapter 18. Writes one small file per run to
data/raw/cache/tunedata/; data/scripts/build-tune-data.mjs gathers them into
public/data/tunedata.json.

THE PLAN, written before any run that counts. Before it, on draws that are not
used below (seed 0): timings, and clean runs of 100, 200 and 800 rows to see
which learning rates are worth offering (0.001 and 0.003 ended within 0.01 of
each other; 0.01 was far worse at once). Budget: about two hours of wall time on 4 CPU
cores, in two lanes of two threads, then Qwen alone on four.

  Rows      Dolly 15k (Databricks, 2023; written by its staff). Rows with no
            passage, a question of up to 48 DistilGPT-2 tokens and an answer of
            3 to 48: 4,801. For parts 1 to 3 only one row of each family of
            similar questions is kept (4,089), so that nothing repeats unless we
            put it there: 100 for choosing, 300 for reporting, the rest to
            train from. The same 100 and 300 throughout; both are clean.
  Models    DistilGPT-2, and Qwen2.5-0.5B (base) for a check on fewer settings.
            A rank 8 adapter beside every table in the blocks (chapter 16),
            alpha 8, everything else frozen. 8 rows a step, AdamW, one constant
            rate, no weight decay, no dropout. Blocks compute in bfloat16; every reported
            loss has its output layer in 32-bit.
  Template  "### Question:\n{q}\n\n### Answer:\n{a}" and the end-of-text token.
            Only the answer and the stop token are trained on and scored.
  Score     loss a token over all answer tokens (stop token included) of the
            300, so long answers weigh more. By kind of question as well.
  Search    every arm alike: rates 0.001 and 0.003 with seed 1, the lower
            choosing loss wins; scored on the choosing rows after 0.5, 1, 1.5,
            2, 3, 4 and 6 passes, up to 300 steps, ending after two scorings in
            a row that are no better; the best of them is the stop. So arms differ in steps
            and passes. Held equal instead: the loss after exactly 1 and 2
            passes, on the 100 choosing rows, which choose nothing when the
            number of passes is fixed (N rows twice is as many steps as 2N once).
  Seeds     1 to 5, each its own draw of rows, start and order. No more will be
            added. A claim needs its paired 95% t interval over the five to leave
            out zero and all five to agree. Those intervals are over draws of
            training rows, not over other test rows or other data sets.

  1  SIZE   clean sets of 50, 100, 200, 300, 400, 800 and 1,600 rows, each
            containing the smaller ones.
  2  CLEAN  a raw set of R rows with a share spoilt. The good rows are exactly
            the clean set of that size; the bad ones are the next rows, spoilt:
              swap  each gets the answer of another bad row;
              cut   the answer stops after a third of its tokens, then the stop
                    token.
            Half of 100, 400 and 1,600; a quarter of 400. The choices compared:
            keep every row or remove the bad ones (R dirty against its own good
            rows); and, off the clean curve, how many clean rows do as well as R
            dirty ones. No general claim unless both kinds, both shares and all
            sizes agree.
  3  COPIES the same with ten extra copies each of a tenth as many rows (half of
            100 and of 400 are copies): keep them or remove them.
            First, what is really in Dolly (`count`): exact repeats after tidying
            case and punctuation, and pairs by the share of 4-letter pieces they
            have in common (Jaccard), with samples read by eye.
  4  LYING HELD-OUT SET
            a. clean runs of 100 and 400 rows scored on past their best step, on
               unseen rows, on 100 copies of their own training rows, and on both
               reworded by rule. How much better do copies look? And with a tenth,
               a quarter or half of the choosing set copies, which step would it pick, and what is the
               loss of that step on unseen rows?
            b. all 4,801 rows, relatives and all: 300 held out at random, 800 to
               train on; against the same training set with every relative of a
               held-out row replaced. A family: questions linked by a likeness of
               0.6 or more. One pass (fixed here), 0.5 and 1.5 shown as well.
  5  TEMPLATE
            a. the 400-row clean models, met with their own template, without its
               last newline, with one newline fewer, with other markers, with none.
               Loss, chance of the stop token at the end of the answer, and whether
               the model stops within 100 tokens on 50 questions (always its
               first choice).
            b. the same rows trained without the stop token (rate from the clean arm).
            c. Qwen2.5-0.5B-Instruct, untrained by us, with its own template and
               with five wrong ones.
  6  QWEN   3 seeds, one rate (0.001) for every arm, no search: clean 100 against 200 of
            which half are swapped or cut, and part 4a at 100 rows.
  Left out for want of time: training on the prompt as well as the answer; rows
            with a passage; other models; any judging of the answers' quality.

Trimmed 12 minutes in, when runs proved slower than timed and only clean runs of
50 to 400 rows (seed 1) had been seen: the fixed-pass scores moved from the reporting
rows to the choosing rows, a clean arm of 200 rows dropped from Qwen, and templates
scored on 100 rows, not 200.

SECOND ROUND, 24 December 2026. A review of the first found that picking the
rate on seed 1 alone moved some results (800 clean rows had 0.003, their
neighbours 0.001), and that two others leant on one setting. This plan was
written before any run of the second round, but after every result of the first.
Budget: 90 minutes on the same four cores, two lanes of two threads.

  Search    REPLACES the rule above. Every clean, spoilt and copied set gets both
            rates on all five seeds; the rate with the lower choosing loss, the
            mean over the five, wins; the reporting rows play no part. Every
            claim is also shown with the other rate on both sides, and called
            "depends on the rate" on the page if its verdict changes. Cached runs
            are kept. The cap stays at 300 steps (600 would cost another 80
            minutes); the page names the sets that reach it.
  3b DOSES  200 good rows, a tenth of them saved one, three and ten more times.
  4b LEAK   the 100-row runs again at 0.003.
     SPLIT  the five splits again at 0.001.
     Copies "reworded by rule" were mostly not: they are now called copies with a
            new opening, and `openings` counts what changed. A pilot (60 rows in
            no draw, Qwen2.5-0.5B-Instruct, three tries each) gave 18 rewordings
            of question and answer that passed a test on letters, names and sense;
            read by eye, about 7 of the 18 said something else. Not good enough, and too dear.
  5b PLACES the loss of each answer cut in two: its first token, and the rest. With
            the last line break missing, also with the break put back as the first
            thing the model writes: its chance, and the loss of the answer after it.
     WROTE  the 400-row models at both rates, with one more layout, "Assistant:"
            without the space after it (a space on its own is a known trap).
            Game: "most answers have no words in them" may be a mission's answer
            only if it holds on every seed, at both rates, with and without that
            space. If not, the mission is about the chat model that writes the
            missing break itself, if at least 40 of its 50 answers begin with one.

Changes made after results are listed in data/PROVENANCE.md.

Run (HF_HOME set, models downloaded); W is a lane, 0/2 or 1/2:
  python data/scripts/tune-data.py count   ... related   ... puzzle
  python data/scripts/tune-data.py search W 2   ... seeds W 2   ... more W 2   ... after W 2
  python data/scripts/tune-data.py chat 0/1 4   ... qwen 0/1 4   ... qwencopy 0/1 4
  second round: ... rates W 2   ... again W 2   ... openings   ... chatplaces 0/1 4
"""

import json
import math
import os
import random
import re
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

os.environ.setdefault("HF_HUB_OFFLINE", "1")
import torch
import torch.nn as nn
import torch.nn.functional as F
from transformers import AutoModelForCausalLM, AutoTokenizer
from transformers.pytorch_utils import Conv1D

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"
OUT = RAW / "cache" / "tunedata"
DISTIL, QWEN = "distilbert/distilgpt2", "Qwen/Qwen2.5-0.5B"
CHAT = "Qwen/Qwen2.5-0.5B-Instruct"  # its tokenizer.json is the base model's, byte for byte (chapter 17)
RANK, BATCH = 8, 8
LONGEST_Q, SHORTEST_A, LONGEST_A = 48, 3, 48  # DistilGPT-2 tokens
RELATED = 0.6
CHOOSE, TEST = 100, 300


def tidy(s):
    return re.sub(r"[\W_]+", " ", s.lower()).strip()


def grams(s, k=4):
    s = f" {tidy(s)} "
    return {s[i : i + k] for i in range(len(s) - k + 1)}


def alike(a, b):
    """Jaccard: the share of 4-letter pieces two texts have in common, of all the pieces either has."""
    return len(a & b) / max(1, len(a | b))


def near_pairs(sets, least):
    """Every pair at least `least` alike. Rare pieces are looked up first, so most pairs are never compared; none is missed."""
    df = Counter(g for s in sets for g in s)
    seen, out = defaultdict(list), []
    for i in sorted(range(len(sets)), key=lambda i: len(sets[i])):
        s = sorted(sets[i], key=lambda g: (df[g], g))
        rare = s[: len(s) - math.ceil(least * len(s)) + 1]
        for j in {j for g in rare for j in seen[g]}:
            if len(sets[j]) >= least * len(s):
                x = alike(sets[i], sets[j])
                if x >= least:
                    out.append((x, min(i, j), max(i, j)))
        for g in rare:
            seen[g].append(i)
    return sorted(out, key=lambda p: (-p[0], p[1], p[2]))


def families(n, pairs):
    """A family: rows linked by such pairs, directly or through others."""
    up = list(range(n))

    def top(x):
        while up[x] != x:
            up[x] = up[up[x]]
            x = up[x]
        return x

    for _, a, b in pairs:
        up[top(a)] = top(b)
    return [top(i) for i in range(n)]


def dolly():
    with open(RAW / "dolly" / "dolly.jsonl", encoding="utf-8") as f:
        return [json.loads(line) for line in f]


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".part")
    tmp.write_text(json.dumps(value))
    tmp.replace(path)


# ----------------------------------------------------------------- data --


def pool():
    """The rows the training uses, and how they are split. Written once."""
    path = OUT / "pool.json"
    if path.exists():
        return json.loads(path.read_text())
    R = dolly()
    tok = AutoTokenizer.from_pretrained(DISTIL)
    size = lambda key: [len(x) for x in tok([r[key].strip() for r in R], verbose=False)["input_ids"]]
    q, a = size("instruction"), size("response")
    fam = families(len(R), near_pairs([grams(r["instruction"]) for r in R], RELATED))
    short = [i for i, r in enumerate(R) if not r["context"].strip() and q[i] <= LONGEST_Q and SHORTEST_A <= a[i] <= LONGEST_A]
    rng = random.Random("pool")
    order = short[:]
    rng.shuffle(order)
    seen, single = set(), []
    for i in order:
        if fam[i] not in seen:
            seen.add(fam[i])
            single.append(i)
    keep = lambda i: {"id": i, "q": R[i]["instruction"].strip(), "a": R[i]["response"].strip(), "kind": R[i]["category"], "family": fam[i]}
    out = {
        "short": len(short),
        "single": len(single),
        "choose": [keep(i) for i in single[:CHOOSE]],
        "test": [keep(i) for i in single[CHOOSE : CHOOSE + TEST]],
        "train": [keep(i) for i in single[CHOOSE + TEST :]],
        "all": [keep(i) for i in order],  # with relatives, for the splitting test
    }
    save(path, out)
    return out


# ---------------------------------------------------------------- model --

TEMPLATE = ("### Question:\n", "\n\n### Answer:\n")


class Beside(nn.Module):
    """A frozen table with a trained rank 8 adapter beside it (chapter 16)."""

    def __init__(self, table):
        super().__init__()
        self.table = table
        n_in, n_out = (table.weight.shape if isinstance(table, Conv1D) else table.weight.shape[::-1])
        self.a = nn.Parameter(torch.empty(n_in, RANK))
        self.b = nn.Parameter(torch.zeros(RANK, n_out))
        nn.init.kaiming_uniform_(self.a.T, a=math.sqrt(5))

    def forward(self, x):
        return self.table(x) + (x @ self.a.to(x.dtype)) @ self.b.to(x.dtype)


class Model:
    def __init__(self, name):
        self.name = name
        self.tok = AutoTokenizer.from_pretrained(DISTIL if name == DISTIL else CHAT)
        self.stop = self.tok.convert_tokens_to_ids("<|endoftext|>")
        self.net = AutoModelForCausalLM.from_pretrained(name, dtype=torch.float32)
        self.words = self.net.get_output_embeddings().weight.detach().clone()  # scores in 32-bit
        self.mid = self.words.mean(0)
        self.words16 = (self.words - self.mid).to(torch.bfloat16)  # for training steps only: 16-bit, centred so that its rounding is small
        self.net = self.net.to(torch.bfloat16).eval()  # the blocks compute in 16; no dropout
        self.net.requires_grad_(False)
        self.beside = []

    def adapt(self, seed):
        """Fresh adapters beside every table in the blocks."""
        torch.manual_seed(seed)
        for m in list(self.net.modules()):
            for n, t in list(m.named_children()):
                if isinstance(t, Beside):
                    setattr(m, n, Beside(t.table))
                elif isinstance(t, (Conv1D, nn.Linear)) and t is not self.net.get_output_embeddings() and not isinstance(m, Beside):
                    setattr(m, n, Beside(t))
        self.beside = [m for m in self.net.modules() if isinstance(m, Beside)]
        return [p for m in self.beside for p in (m.a, m.b)]

    def put(self, weights):
        for p, w in zip([p for b in self.beside for p in (b.a, b.b)], weights):
            p.data.copy_(w)

    def row(self, r, parts=TEMPLATE):
        """Tokens before the answer, and the answer's. Question and answer are cut into tokens apart, so the join never moves."""
        ids = lambda s: self.tok(s, add_special_tokens=False)["input_ids"]
        return ids(parts[0] + r["q"] + parts[1]), ids(r["a"]) + [self.stop]

    def losses(self, rows, fast=False):
        """Loss of every answer token, as one flat tensor, and which row each belongs to. `fast`: scores in 16-bit."""
        L = max(len(p) + len(a) for p, a in rows)
        x = torch.zeros(len(rows), L, dtype=torch.long)
        y = torch.full((len(rows), L), -100)
        for i, (p, a) in enumerate(rows):
            t = torch.tensor(p + a)
            x[i, : len(t)] = t
            y[i, len(p) : len(t)] = t[len(p) :]
        h = self.net.get_decoder()(x).last_hidden_state[:, :-1]
        on = y[:, 1:] != -100
        scores = F.linear(h[on], self.words16).float() if fast else F.linear(h[on].float(), self.words)
        return F.cross_entropy(scores, y[:, 1:][on], reduction="none"), on.nonzero()[:, 0], scores

    @torch.no_grad()
    def score(self, rows, stops=False):
        """[summed loss, scored tokens] of each row; with `stops`, also the mean chance of the stop token inside the answer and at its end."""
        out = [None] * len(rows)
        order = sorted(range(len(rows)), key=lambda i: len(rows[i][0]) + len(rows[i][1]))
        for k in range(0, len(rows), 20):
            part = order[k : k + 20]
            l, who, scores = self.losses([rows[i] for i in part])
            chance = torch.softmax(scores, -1)[:, self.stop] if stops else None
            for j, i in enumerate(part):
                mine = who == j
                out[i] = [round(float(l[mine].sum()), 4), int(mine.sum())]
                if stops:
                    c = chance[mine]
                    out[i] += [round(float(c[:-1].mean()), 5), round(float(c[-1]), 5)]
        return out


def pooled(s):
    """Loss a token over a set of rows."""
    return sum(x[0] for x in s) / sum(x[1] for x in s)


def batches(rows, rng):
    """One pass: shuffled, then rows of like length put together so little is padding."""
    order = list(range(len(rows)))
    rng.shuffle(order)
    out = []
    for k in range(0, len(order), 64):
        part = sorted(order[k : k + 64], key=lambda i: len(rows[i][0]) + len(rows[i][1]))
        out += [part[j : j + BATCH] for j in range(0, len(part), BATCH)]
    rng.shuffle(out)
    return out


def train(m, rows, rate, seed, watch, passes, last=300, patience=2):
    """Trains fresh adapters on `rows`, 8 a step, AdamW, one rate. `watch(step, done)` is called before the first step and at each point of `passes`; it returns the choosing loss."""
    ps = m.adapt(seed)
    opt = torch.optim.AdamW(ps, lr=rate, weight_decay=0.0, fused=True)
    rng = random.Random(f"order-{seed}")
    a_pass = math.ceil(len(rows) / BATCH)
    points = sorted({min(last, max(1, round(p * a_pass))) for p in passes})
    seen, step, queue = [watch(0, 0)], 0, []
    while step < points[-1]:
        if not queue:
            queue = batches(rows, rng)
        part = queue.pop(0)
        opt.zero_grad(set_to_none=True)
        l, _ = m.losses([rows[i] for i in part], fast=True)[:2]
        l.mean().backward()
        opt.step()
        step += 1
        if step in points:
            seen.append(watch(step, step / a_pass))
            if patience and len(seen) > patience and min(seen[-patience:]) > min(seen):
                break
    return a_pass


# --------------------------------------------------- 1, 2, 3: which rows --

PASSES = (0.5, 1, 1.5, 2, 3, 4, 6)
RATES = (1e-3, 3e-3)
HALF, QUARTER = 0.5, 0.25
CLEAN = (50, 100, 200, 300, 400, 800, 1600)
DIRTY = [(k, r, p) for k, r, p in [("swap", 100, HALF), ("cut", 100, HALF), ("swap", 400, HALF), ("cut", 400, HALF), ("swap", 400, QUARTER), ("cut", 400, QUARTER), ("swap", 1600, HALF), ("cut", 1600, HALF), ("copy", 100, HALF), ("copy", 400, HALF)]]
SEEDS = (1, 2, 3, 4, 5)
COPIES = 10
DOSES = [("dose", 200, 1), ("dose", 200, 3)]  # 200 good rows and a tenth of them again, this many times; ten times is ("copy", 400, HALF)


def name_of(arm):
    if arm[0] == "dose":
        return f"dose-{arm[1]}-x{arm[2]}"
    return f"clean-{arm[1]}" if arm[0] == "clean" else f"{arm[0]}-{arm[1]}-{round(100 * arm[2])}"


def picked(m, P, arm, seed):
    """The rows of an arm as tokens. Draws are nested: the good rows of a dirty set are the clean set of that size, and the bad ones are the rows that come next, spoilt."""
    draw = P["train"][:]
    random.Random(f"draw-{seed}").shuffle(draw)
    kind, n = arm[0], arm[1]
    if kind == "clean":
        return [m.row(r) for r in draw[:n]]
    if kind == "dose":
        good = [m.row(r) for r in draw[:n]]
        return good + good[: n // 10] * arm[2]
    bad = round(n * arm[2])
    good = [m.row(r) for r in draw[: n - bad]]
    if kind == "copy":
        return good + good[: bad // COPIES] * COPIES
    rest = [m.row(r) for r in draw[n - bad : n]]
    if kind == "swap":
        return good + [(p, rest[(i + 1) % bad][1]) for i, (p, _) in enumerate(rest)]
    if kind == "cut":
        return good + [(p, a[:-1][: max(1, len(a[:-1]) // 3)] + a[-1:]) for p, a in rest]
    if kind == "nostop":
        return [(p, a[:-1]) for p, a in good]
    raise ValueError(kind)


def one(m, P, arm, rate, seed, where="runs"):
    path = OUT / where / f"{name_of(arm)}-r{rate:g}-s{seed}.json"
    if path.exists():
        return json.loads(path.read_text())
    t0 = time.time()
    n_choose, n_test = (CHOOSE, TEST) if m.name == DISTIL else (60, 150)
    keep = (lambda rows: [(p, a[:-1]) for p, a in rows]) if arm[0] == "nostop" else (lambda rows: rows)
    choose = keep([m.row(r) for r in P["choose"][:n_choose]])
    test = [m.row(r) for r in P["test"][:n_test]]
    out = {"arm": arm, "rate": rate, "seed": seed, "curve": []}
    best = {"loss": math.inf}

    def watch(step, done):
        c = pooled(m.score(choose))
        out["curve"].append([step, round(c, 5)])
        if c < best["loss"]:
            best.update(loss=c, step=step, weights=[p.detach().clone() for b in m.beside for p in (b.a, b.b)])
        return c

    rows = picked(m, P, arm, seed)
    out["aPass"] = train(m, rows, rate, seed, watch, PASSES)
    m.put(best["weights"])
    out["stop"] = best["step"]
    out["test"] = m.score(test, stops=True)
    turned = [(test[(i + 1) % len(test)][0], a) for i, (_, a) in enumerate(test)]
    out["wrongQuestion"] = round(pooled(m.score(turned[:60])), 5)
    if arm[0] in ("copy", "dose"):  # rows that came more than once against rows that came once
        some = arm[1] // 10 if arm[0] == "dose" else round(arm[1] * arm[2]) // COPIES
        n = min(some, 40)
        out["often"], out["once"] = [round(pooled(m.score(rows[a : a + n])), 5) for a in (0, some)]
    path.parent.mkdir(parents=True, exist_ok=True)
    torch.save(best["weights"], path.with_name(f"{path.stem}.pt"))
    out["seconds"] = round(time.time() - t0)
    save(path, out)
    print(path.stem, "stop", out["stop"], "of", out["curve"][-1][0], "test", round(pooled(out["test"]), 4), f"{out['seconds']}s", flush=True)
    return out


def rate_for(m, P, arm, where="runs", rates=RATES):
    """The rate with the lowest choosing loss on seed 1: the first round's rule. The second round picks over five seeds, in siftTheSet.ts (rateOf)."""
    return min(rates, key=lambda r: min(c[1] for c in one(m, P, arm, r, 1, where)["curve"]))


# ------------------------------------------------ 4: the set that lies --

OPENINGS = ("Please tell me: ", "Quick question. ", "I would like to know: ", "Can you help with this? ")
SWAPS = [("such as", "like"), ("because", "since"), ("(?<!how )(?<!How )many", "lots of"), ("large", "big"), ("usually", "normally"), ("often", "frequently"), ("also", "additionally"), ("important", "key"), ("however", "but"), ("popular", "well liked"), ("famous", "well known"), ("different", "various"), ("used", "employed"), ("began", "started"), ("called", "named"), ("while", "whereas"), ("is not", "isn't"), ("do not", "don't"), ("it is", "it's"), ("United States", "US"), ("before", "ahead of"), ("typically", "generally"), ("make", "create"), ("What is", "What's"), ("list of", "set of"), ("about", "roughly")]


def reworded(r):
    """The same question and answer in slightly other words, by rule: a new opening, the first two swaps that fit in the question and in the answer, and an answer's first two sentences the other way round if it is one paragraph. An answer that no rule fits stays as it was."""

    def swap(s):
        done = 0
        for a, b in SWAPS:
            s2 = re.sub(rf"\b{a}\b", b, s, count=1)
            if s2 != s:
                s, done = s2, done + 1
            if done == 2:
                break
        return s

    parts = [r["a"]] if "\n" in r["a"] else re.split(r"(?<=[a-z]{3}[.!?])\s+", r["a"], maxsplit=2)
    a = " ".join([parts[1], parts[0], *parts[2:]]) if len(parts) > 1 else r["a"]
    return {**r, "q": OPENINGS[r["id"] % len(OPENINGS)] + swap(r["q"]), "a": swap(a)}


def leak(m, P, n, rate, seed, passes, where="leak"):
    """One clean run scored all the way, past its best step, on unseen rows, on copies of its own training rows, and on both with a new opening (`reworded`)."""
    path = OUT / where / (f"{n}-s{seed}.json" if rate == 1e-3 else f"{n}-r{rate:g}-s{seed}.json")
    if path.exists():
        return
    t0 = time.time()
    k = 100 if m.name == DISTIL else 60
    draw = P["train"][:]
    random.Random(f"draw-{seed}").shuffle(draw)
    copies = random.Random(f"leak-{seed}").sample(draw[:n], k)
    sets = {"choose": P["choose"][:k], "test": P["test"][: 2 * k], "copies": copies, "copiesReworded": [reworded(r) for r in copies], "testReworded": [reworded(r) for r in P["test"][: 2 * k]][:k]}
    sets = {name: [m.row(r) for r in rs] for name, rs in sets.items()}
    points = []

    def watch(step, done):
        points.append({"step": step, "passes": done, **{name: m.score(rs) for name, rs in sets.items()}})
        return 0

    train(m, [m.row(r) for r in draw[:n]], rate, seed, watch, passes, last=10**9, patience=0)
    save(path, {"n": n, "rate": rate, "seed": seed, "points": points, "seconds": round(time.time() - t0)})
    print("leak", path.stem, {k: round(pooled(points[-1][k]), 3) for k in sets}, f"{time.time() - t0:.0f}s", flush=True)


def split(m, P, rate, seed, n=800, k=300):
    """A plain random split against one that keeps relatives on one side: the same held-out rows, two training sets."""
    path = OUT / "split" / f"r{rate:g}-s{seed}.json"
    if path.exists():
        return
    t0 = time.time()
    rows = P["all"][:]
    random.Random(f"split-{seed}").shuffle(rows)
    held, rest = rows[:k], rows[k:]
    fams = {r["family"] for r in held}
    plain = rest[:n]
    # the grouped training set is the random one with every relative of a held-out row replaced by the next row that is not one
    spare = iter([r for r in rest[n:] if r["family"] not in fams])
    apart = [r if r["family"] not in fams else next(spare) for r in plain]
    have = {r["family"] for r in plain}
    out = {"seed": seed, "rate": rate, "n": n, "related": [r["family"] in have for r in held], "replaced": sum(a is not b for a, b in zip(plain, apart)), "kind": [r["kind"] for r in held]}
    test = [m.row(r) for r in held]
    for name, tr in (("random", plain), ("grouped", apart)):
        out[name] = {}

        def watch(step, done):
            if done:
                out[name][f"{done:g}"] = m.score(test)
            return 0

        train(m, [m.row(r) for r in tr], rate, seed, watch, (0.5, 1, 1.5), patience=0)
    save(path, out)
    print("split", seed, sum(out["related"]), out["replaced"], round(pooled(out["random"]["1"]), 4), round(pooled(out["grouped"]["1"]), 4), f"{time.time() - t0:.0f}s", flush=True)


# --------------------------------------------------------- 5: templates --

OURS = {
    "same": TEMPLATE,
    "newline": ("### Question:\n", "\n\n### Answer:"),
    "blank": ("### Question:\n", "\n### Answer:\n"),
    "markers": ("User: ", "\nAssistant: "),
    "none": ("", "\n"),
}
SYSTEM = "<|im_start|>system\nYou are Qwen, created by Alibaba Cloud. You are a helpful assistant.<|im_end|>\n"
QWENS = {
    "same": (SYSTEM + "<|im_start|>user\n", "<|im_end|>\n<|im_start|>assistant\n"),
    "newline": (SYSTEM + "<|im_start|>user\n", "<|im_end|>\n<|im_start|>assistant"),
    "open": (SYSTEM + "<|im_start|>user\n", "<|im_end|>\n"),
    "system": ("<|im_start|>user\n", "<|im_end|>\n<|im_start|>assistant\n"),
    "markers": TEMPLATE,
    "none": ("", "\n"),
}


@torch.no_grad()
def write(m, prompts, cap, stops):
    """The model's first choice, token after token (temperature 0), until a stop token or `cap` tokens."""
    out = []
    for k in range(0, len(prompts), 10):
        part = prompts[k : k + 10]
        L = max(map(len, part))
        x = torch.tensor([[m.stop] * (L - len(p)) + p for p in part])
        mask = torch.tensor([[0] * (L - len(p)) + [1] * len(p) for p in part])
        past, made, open_ = None, [[] for _ in part], [True] * len(part)
        step = x
        for _ in range(cap):
            pos = (mask.cumsum(1) - 1).clamp(min=0)[:, -step.shape[1] :]
            r = m.net.get_decoder()(input_ids=step, attention_mask=mask, position_ids=pos, past_key_values=past, use_cache=True)
            past = r.past_key_values
            nxt = F.linear(r.last_hidden_state[:, -1].float(), m.words).argmax(-1)
            for i, t in enumerate(nxt.tolist()):
                if open_[i]:
                    made[i].append(t)
                    open_[i] = t not in stops
            if not any(open_):
                break
            step = nxt[:, None]
            mask = torch.cat([mask, torch.ones(len(part), 1, dtype=mask.dtype)], 1)
        out += [{"stopped": not o, "tokens": len(t) - (not o), "text": m.tok.decode(t if o else t[:-1])} for t, o in zip(made, open_)]
    return out


def templates(m, P, run, forms, path, stops, n_score=100, n_write=50, cap=100):
    """One trained model met with the template it learned, and with others."""
    if path.exists():
        return
    t0, out = time.time(), {}
    for name, parts in forms.items():
        out[name] = {"test": m.score([m.row(r, parts) for r in P["test"][:n_score]], stops=True), "wrote": write(m, [m.row(r, parts)[0] for r in P["test"][:n_write]], cap, stops)}
        print(path.stem, name, round(pooled(out[name]["test"]), 3), "stopped", sum(w["stopped"] for w in out[name]["wrote"]), f"{time.time() - t0:.0f}s", flush=True)
    save(path, {"run": run, "cap": cap, "forms": out})


@torch.no_grad()
def places(m, rows):
    """[loss of the answer's first token, summed loss of the rest, tokens] of each row."""
    out = []
    for k in range(0, len(rows), 20):
        l, who, _ = m.losses(rows[k : k + 20])
        for j in range(len(rows[k : k + 20])):
            mine = l[who == j]
            out.append([round(float(mine[0]), 5), round(float(mine[1:].sum()), 4), len(mine)])
    return out


def cut_in_two(m, P, forms, path, n=100):
    """Every layout's loss by place, on the rows `templates` scores; and, for the missing line break, the answer once the model has been given the break as its own first token(s)."""
    if path.exists():
        return
    out = {name: places(m, [m.row(r, parts) for r in P["test"][:n]]) for name, parts in forms.items()}
    br = m.tok("\n", add_special_tokens=False)["input_ids"]
    assert len(br) == 1
    out["breakFirst"] = places(m, [(p, br + a) for p, a in (m.row(r, forms["newline"]) for r in P["test"][:n])])
    save(path, out)
    print("places", path.stem, {k: round((sum(x[0] for x in v) + sum(x[1] for x in v)) / sum(x[2] for x in v), 3) for k, v in out.items()}, flush=True)


# -------------------------------------------------- what is in Dolly --


def stage_count():
    """Repeats in all 15,011 rows, and pairs to read by eye."""
    R = dolly()
    Q, C, A = ([tidy(r[k]) for r in R] for k in ("instruction", "context", "response"))
    q, a = [grams(r["instruction"]) for r in R], [grams(r["response"]) for r in R]
    more = lambda keys: sum(n - 1 for n in Counter(keys).values())
    pairs = near_pairs(q, 0.5)
    out = {"rows": len(R), "exact": more(zip(Q, C, A)), "sameQuestion": more(zip(Q, C))}
    has = [i for i in range(len(R)) if C[i]]
    out["passages"] = {"rows": len(has), "sharing": sum(n for n in Counter(C[i] for i in has).values() if n > 1)}
    out["by"] = {}
    for t in (0.5, 0.6, 0.7, 0.8, 0.9):
        same = [(x, i, j, alike(a[i], a[j])) for x, i, j in pairs if x >= t and C[i] == C[j]]
        fam = Counter(families(len(R), [p for p in pairs if p[0] >= t]))
        out["by"][str(t)] = {"pairs": len(same), "answersToo": sum(p[3] >= t for p in same), "removable": more(families(len(R), [p[:3] for p in same if p[3] >= t])), "inFamilies": sum(n for n in fam.values() if n > 1), "largest": max(fam.values())}
    rng = random.Random("read")
    same = [(x, i, j, alike(a[i], a[j])) for x, i, j in pairs if C[i] == C[j]]
    out["read"] = {}
    for name, keep in (("0.8 and answers too", lambda p: p[0] >= 0.8 and p[3] >= 0.8), ("0.8, answers differ", lambda p: p[0] >= 0.8 and p[3] < 0.8), ("0.6 to 0.8", lambda p: 0.6 <= p[0] < 0.8), ("0.5 to 0.6", lambda p: p[0] < 0.6)):
        some = [p for p in same if keep(p)]
        out["read"][name] = [[round(x, 2), round(y, 2), i, j] for x, i, j, y in rng.sample(some, min(20, len(some)))]
    save(OUT / "count.json", out)
    print({k: v for k, v in out.items() if k != "read"})


def stage_related():
    """Hold out a random tenth of all of Dolly, twenty times: how many held-out rows have a relative among the rows left to train on? Near copies are dropped first."""
    R = dolly()
    C = [tidy(r["context"]) for r in R]
    q, a = [grams(r["instruction"]) for r in R], [grams(r["response"]) for r in R]
    pairs = near_pairs(q, 0.5)
    drop = {j for x, i, j in pairs if x >= 0.8 and C[i] == C[j] and alike(a[i], a[j]) >= 0.8}
    first, passage = {}, []
    for i, c in enumerate(C):
        if c and first.setdefault(c, i) != i:
            passage.append((1.0, first[c], i))
    kinds = [r["category"] for r in R]
    out = {"dropped": len(drop), "splits": 20, "share": {}}
    for name, links in [(str(t), [p for p in pairs if p[0] >= t]) for t in (0.5, 0.6, 0.7, 0.8, 0.9)] + [("passage", passage), ("0.6 or passage", [p for p in pairs if p[0] >= 0.6] + passage)]:
        near = defaultdict(set)
        for _, i, j in links:  # a held-out row counts when a row it is linked to itself is in training
            if i not in drop and j not in drop:
                near[i].add(j)
                near[j].add(i)
        got, by = [], Counter()
        for s in range(20):
            rows = [i for i in range(len(R)) if i not in drop]
            random.Random(f"tenth-{s}").shuffle(rows)
            held = set(rows[: round(len(rows) / 10)])
            hit = [i for i in held if near[i] - held]
            got.append(len(hit) / len(held))
            by.update(kinds[i] for i in hit)
        out["share"][name] = [round(min(got), 4), round(sum(got) / 20, 4), round(max(got), 4)]
        if name == "0.6 or passage":
            out["byKind"] = {k: round(by[k] / 2 / sum(1 for i, x in enumerate(kinds) if x == k and i not in drop), 4) for k in sorted(set(kinds))}
    save(OUT / "related.json", out)
    print(out)


def stage_puzzle():
    """Added after the splits were read: which held-out rows of each split are in the largest family, one puzzle that comes 225 times?"""
    P = pool()
    size = Counter(r["family"] for r in P["all"])
    big = max(size, key=size.get)
    out = {"rows": size[big], "held": {}}
    for s in SEEDS:
        rows = P["all"][:]
        random.Random(f"split-{s}").shuffle(rows)
        out["held"][s] = [r["family"] == big for r in rows[:300]]
    save(OUT / "puzzle.json", out)
    print(size[big], {s: sum(h) for s, h in out["held"].items()})


# ------------------------------------------------------------- stages --


def lane(which, jobs):
    """Two lanes share the work: each takes every second job."""
    i, n = map(int, which.split("/"))
    return [j for k, j in enumerate(jobs) if k % n == i]


ARMS = [("clean", n) for n in CLEAN] + DIRTY


def stage_search(m, P, which):
    for arm, rate in lane(which, [(a, r) for a in ARMS for r in RATES]):
        one(m, P, arm, rate, 1)


def stage_seeds(m, P, which):
    for arm, seed in lane(which, [(a, s) for s in SEEDS[1:] for a in ARMS]):
        one(m, P, arm, rate_for(m, P, arm), seed)


def stage_more(m, P, which):
    at = {n: rate_for(m, P, ("clean", n)) for n in (100, 400, 800)}
    jobs = [("leak", n, s) for s in SEEDS for n in (100, 400)] + [("split", 800, s) for s in SEEDS] + [("nostop", 400, s) for s in SEEDS] + [("form", 400, s) for s in SEEDS]
    for kind, n, s in lane(which, jobs):
        if kind == "leak":
            leak(m, P, n, at[n], s, (1, 2, 4, 8) if n == 100 else (0.5, 1, 2, 4, 6))
        elif kind == "split":
            split(m, P, 3e-3, s)  # what the first round's search gave 800 clean rows
        elif kind == "nostop":
            one(m, P, ("nostop", 400, 0), at[400], s)
        else:
            m.adapt(0)
            m.put(torch.load(OUT / "runs" / f"clean-400-r{at[400]:g}-s{s}.pt"))
            templates(m, P, f"clean-400-s{s}", OURS, OUT / "forms" / f"distil-s{s}.json", {m.stop})


def stage_after(m, P, which):
    """What the trained models write: no stop token, answers cut short, and clean ones."""
    at = lambda arm: rate_for(m, P, arm)
    jobs = [(a, s) for s in SEEDS for a in (("nostop", 400, 0), ("cut", 400, HALF), ("clean", 200))]
    for arm, s in lane(which, jobs):
        path = OUT / "wrote" / f"{name_of(arm)}-s{s}.json"
        if not path.exists():
            m.adapt(0)
            m.put(torch.load(OUT / "runs" / f"{name_of(arm)}-r{at(('clean', 400) if arm[0] == 'nostop' else arm):g}-s{s}.pt"))
            w = write(m, [m.row(r)[0] for r in P["test"][:50]], 100, {m.stop})
            save(path, w)
            print("wrote", path.stem, sum(x["stopped"] for x in w), sorted(x["tokens"] for x in w)[25], flush=True)


TIGHT = {"tight": ("User: ", "\nAssistant:")}


def stage_rates(m, P, which):
    """Second round: both rates on all five seeds for every set, and the lighter doses."""
    jobs = [(a, r, s) for a in sorted(ARMS + DOSES, key=lambda a: -a[1]) for r in RATES for s in SEEDS]
    for arm, rate, seed in lane(which, jobs):
        one(m, P, arm, rate, seed)


def stage_again(m, P, which):
    """Second round: the splits and the leak at their other rate, the 400-row models' layouts by place, and what they write at both rates."""
    jobs = [(k, s) for k in ("split", "leak", "forms") for s in SEEDS]
    for kind, s in lane(which, jobs):
        if kind == "split":
            split(m, P, 1e-3, s)
        elif kind == "leak":
            leak(m, P, 100, 3e-3, s, (1, 2, 4, 8))
        else:
            for rate in RATES:
                m.adapt(0)
                m.put(torch.load(OUT / "runs" / f"clean-400-r{rate:g}-s{s}.pt"))
                cut_in_two(m, P, OURS | TIGHT, OUT / "places" / f"r{rate:g}-s{s}.json")
                new = TIGHT if rate == 1e-3 else {k: OURS[k] for k in ("same", "newline", "markers")} | TIGHT
                templates(m, P, f"clean-400-r{rate:g}-s{s}", new, OUT / "forms2" / f"r{rate:g}-s{s}.json", {m.stop})


def stage_chatplaces(m, P, which):
    m.stop = m.tok.convert_tokens_to_ids("<|im_end|>")
    cut_in_two(m, P, QWENS, OUT / "places" / "chat.json")


def stage_openings():
    """What `reworded` changed, on the copies the leak runs used."""
    P, out = pool(), {}
    like = lambda a, b: alike(grams(a), grams(b))
    for n in (100, 400):
        c = Counter()
        for s in SEEDS:
            draw = P["train"][:]
            random.Random(f"draw-{s}").shuffle(draw)
            for r in random.Random(f"leak-{s}").sample(draw[:n], 100):
                w = reworded(r)
                a, q = w["a"] == r["a"], w["q"] == OPENINGS[r["id"] % len(OPENINGS)] + r["q"]
                c.update({"copies": 1, "answerUntouched": a, "questionOnlyOpened": q, "both": a and q, "related": like(r["q"], w["q"]) >= RELATED})
        out[n] = dict(c)
    save(OUT / "openings.json", out)
    print(out)


def stage_qwen(m, P, which):
    for s in (1, 2, 3):
        for arm in (("clean", 100), ("swap", 200, HALF), ("cut", 200, HALF)):
            one(m, P, arm, 1e-3, s, "qwen")
        leak(m, P, 100, 1e-3, s, (1, 2, 4), "qwenleak")


def stage_qwencopy(m, P, which):
    """Added after the runs above were read: copies clearly hurt DistilGPT-2, so is it so here? Three seeds, whatever they show."""
    for s in (1, 2, 3):
        one(m, P, ("copy", 200, HALF), 1e-3, s, "qwen")


def stage_chat(m, P, which):
    m.stop = m.tok.convert_tokens_to_ids("<|im_end|>")
    said = m.tok.apply_chat_template([{"role": "user", "content": "Q"}], tokenize=False, add_generation_prompt=True)
    assert said == "Q".join(QWENS["same"]), said
    templates(m, P, "chat", QWENS, OUT / "forms" / "chat.json", {m.stop, m.tok.convert_tokens_to_ids("<|endoftext|>")})


if __name__ == "__main__":
    stage, which, threads = (sys.argv[1:] + ["0/1", "4"][len(sys.argv) - 2 :])[:3]
    if stage in ("count", "related", "puzzle", "openings"):
        sys.exit(globals()[f"stage_{stage}"]())
    torch.set_num_threads(int(threads))
    P = pool()
    m = Model({"qwen": QWEN, "qwencopy": QWEN, "chat": CHAT, "chatplaces": CHAT}.get(stage, DISTIL))
    globals()[f"stage_{stage}"](m, P, which)
    print("done", stage, which, flush=True)
