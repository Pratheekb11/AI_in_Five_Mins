"""
Rounding a real model's weights to fewer bits, and tuning an adapter on top.

AI engineer, chapter 17. Writes one small file per measurement to
data/raw/cache/quant/; data/scripts/build-quantise.mjs gathers them into
public/data/quant.json.

THE PLAN, written before any run that counts. Before it, only timings: one
unrounded scoring of 24 chunks of Alice per model, 32-bit and 16-bit sums, to
size the plan. Budget: about two hours of wall time on 4 CPU cores, in two
lanes of two threads (the scoring in one, the training in the other).

  ROUNDING IS SIMULATED. Every weight is moved to its nearest allowed value,
  then the model runs in 32-bit (Qwen's blocks: see "changed"). That measures what rounding does to quality.
  It says nothing about speed. `--bnb` runs the real library (bitsandbytes, on
  the CPU) and compares.

  Models    DistilGPT-2 (81.9 million weights, published in 32-bit) and
            Qwen2.5-0.5B, the base model (494 million, published in bfloat16).
  Tables    every table inside the blocks: 24 in DistilGPT-2, 168 in Qwen. The
            word table, which both models also use as their output layer, is
            left alone except where a run says so. So are position tables,
            norms and biases, always.
  Marks     "even": b bits give 2^b evenly spaced marks, from -2^(b-1) to
            2^(b-1)-1 steps, zero among them, the step set so that the weight
            furthest from zero lands exactly on the end mark. One stored number
            a ruler. (llama.cpp's Q4_0 is this at 4 bits.)
            "nf4": the 16 values in appendix E of the QLoRA paper, times the
            largest size in the group. Also one stored number.
  Rulers    one for the whole table; one a row (all the weights feeding one
            output); one for each run of G weights along the rows, G = 64
            unless stated, cut as bitsandbytes cuts them.
  Text      96 chunks of 256 scored tokens: 24 spread evenly over each of
            Alice, the 1852 recipes, Burgess's Coyote, and the first 1,000
            questions and answers of Dolly (2023). Nothing is trained or
            chosen on them in this part. The models' makers may well have
            trained on all four.
  Reported  loss a token, against the same model unrounded, chunk by chunk:
            mean and 95% t interval over the 96 chunks. Rounding has no dice,
            so there is no seed. And the rounding error: the root mean square of
            (rounded - original) over that of the originals, all tables pooled.

  1, 2  WIDTH AND RULER. float16 and bfloat16; even marks at 8, 6, 4, 3 and 2
        bits x {table, row, 64}. Both models.
        Outliers: for each table its furthest weight in standard deviations,
        its excess kurtosis, how many of the 16 marks hold 99% of the weights,
        and what share of weights land on zero. DistilGPT-2 only: loss with
        that one table rounded, 4 bits, one ruler.
        A fairer whole-table ruler: the step that makes the squared error
        smallest, with the weights beyond the end clipped. 4 and 8 bits.
  3     EVEN AGAINST NF4. {table, row, 32, 64, 128 and, on DistilGPT-2, 256}.
        The answer may hang on what "even" means, so at 64 also: 15 marks
        symmetric about zero (the QLoRA paper's equation 1), and 16 marks from
        the group's lowest to its highest weight (two stored numbers); and FP4,
        the 4-bit float the paper itself compares NF4 with. Read text by text
        too.
        Before any claim that one beats the other, the sign must hold across
        groupings, both models, both measures and the variants.
        Double quantisation (the rulers themselves in 8-bit), as bitsandbytes
        does it: one run a model.
  4     WHICH TABLES. The word table as well, at 8 and 4 bits, groups of 64,
        even and NF4; it alone at 4 bits; and at 4 bits only where it reads
        words, or only where it scores the next one (simulated by untying it).
  5     QLORA. Chapter 16's fine-tune, through that chapter's own code: rank 8
        beside the 24 tables, the same recipes, batches, optimiser, 5 passes,
        scoring every half pass. Three bases: unrounded; NF4 in groups of 64;
        and even 3-bit in groups of 64, a worse base, to see whether the answer
        depends on the damage. Every arm is run here, the unrounded one too:
        chapter 16's cached runs used another number of threads, so they are
        not bit-identical. Each arm: rates {1e-3, 3e-3, 1e-2} with seed 1, and
        one further while the best is at an end; rate and stopping step chosen
        on the "watch" recipes; seeds 2 and 3 at that rate; reported on the
        "test" recipes, and on Alice. Compared seed by seed, and at every rate
        with seed 1.
  6     MERGING. Adapters trained on the NF4 base, at their stop: beside that
        base as trained; added to the unrounded base; added to the rounded
        base and kept unrounded; and each of those two sums rounded to NF4
        again. Also the unrounded base's adapters on the NF4 base.
  7     PACKING. One DistilGPT-2 table packed two weights a byte with its
        rulers, written to disk, against the arithmetic; and the bytes
        bitsandbytes holds for whole models.
  Changed after the start, for speed only and before any rounded Qwen score was
  seen: beside the training lane Qwen took three minutes a scoring in 32-bit, so
  its blocks compute in bfloat16 (the format it was published in, and how such
  models are usually run) and its output layer in 32-bit, rounded or not.
  `round qwen32` scores two of its runs all in 32-bit, to see that the change in
  loss is the same.
  A claim needs its 95% interval to leave out zero; for the tuning, all three
        seeds must agree as well.
  Added after a review, and fixed before it ran: seeds 4 and 5 were made
        because three had not settled the 4-bit gap, so an interval over all
        five is too narrow. Five fresh seeds, 6 to 10, for the unrounded and NF4
        bases at the rates already picked; no more after them, whatever they
        show; read on their own. And part 6 for every seed there is, at 3 bits
        too: does an adapter trained on the rounded base do better there than
        one trained on the unrounded model? At the other two rates as well,
        with seed 1.

Changes made after results are listed in data/PROVENANCE.md.

Run (HF_HOME set, models downloaded):
  python data/scripts/quantise.py round distil   ... round qwen     (then each with a last word, more)
  python data/scripts/quantise.py qlora          ... merge   ... more_seeds   ... fresh_seeds none|nf4   ... merge (again)   ... still
  python data/scripts/quantise.py bnb distil     ... bnb qwen     ... pack     ... look
"""

import importlib.util
import json
import math
import os
import re
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from transformers import AutoModelForCausalLM, AutoTokenizer
from transformers.pytorch_utils import Conv1D

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"
OUT = RAW / "cache" / "quant"
torch.set_num_threads(int(os.environ.get("THREADS", "2")))

spec = importlib.util.spec_from_file_location("ft", Path(__file__).with_name("finetune-lora.py"))
ft = importlib.util.module_from_spec(spec)
_t = torch.get_num_threads()
spec.loader.exec_module(ft)
torch.set_num_threads(_t)

# The base model's own tokenizer file is byte for byte the instruct model's (same hash on the hub).
MODELS = {"distil": ("distilbert/distilgpt2", "distilbert/distilgpt2"), "qwen": ("Qwen/Qwen2.5-0.5B", os.environ.get("QWEN_TOKENIZER", "Qwen/Qwen2.5-0.5B"))}
MODELS["qwen32"] = MODELS["qwen"]
WIDTH, CHUNKS, BATCH = 256, 24, 12
BITS = [8, 6, 4, 3, 2]

NF4 = torch.tensor([-1.0, -0.6961928009986877, -0.5250730514526367, -0.39491748809814453, -0.28444138169288635, -0.18477343022823334, -0.09105003625154495, 0.0,
                    0.07958029955625534, 0.16093020141124725, 0.24611230194568634, 0.33791524171829224, 0.44070982933044434, 0.5626170039176941, 0.7229568362236023, 1.0])  # fmt: skip
_h = [1 / 192, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 1.0]
FP4 = torch.tensor([-x for x in _h[::-1]] + [0.0] + _h)  # the values bitsandbytes gives back for its 4-bit float; checked in `bnb`


# ------------------------------------------------------------- rounding --


def cut(w, ruler):
    """The table (outputs by inputs) as rows that share one ruler, and how to put it back."""
    if ruler == "table":
        return w.reshape(1, -1), lambda q: q.reshape(w.shape)
    if ruler == "row":
        return w, lambda q: q
    n = w.numel()
    pad = (-n) % ruler
    flat = torch.cat([w.reshape(-1), w.new_zeros(pad)]) if pad else w.reshape(-1)
    return flat.reshape(-1, ruler), lambda q: q.reshape(-1)[:n].reshape(w.shape)


def nearest(x, marks):
    """Index of the nearest mark; `marks` ascending."""
    return torch.bucketize(x, (marks[1:] + marks[:-1]) / 2)


KEPT = []


def rounded(w, kind, bits=4, ruler=64):
    """The table with every weight moved to its nearest mark."""
    if kind == "none":
        return w.clone()
    if kind in ("float16", "bfloat16"):
        return w.to(getattr(torch, kind)).float()
    g, back = cut(w.float(), ruler)
    big = g.abs().amax(1, keepdim=True)
    half = 2 ** (bits - 1)
    safe = torch.where(big > 0, big, torch.ones_like(big))
    if kind == "even":
        end = g.gather(1, g.abs().argmax(1, keepdim=True))
        step = torch.where(big > 0, end, torch.ones_like(end)) / -half
        return back((g / step).round().clamp(-half, half - 1) * step)
    if kind == "sym":  # equation 1 of the QLoRA paper: 2^b - 1 marks
        step = safe / (half - 1)
        return back((g / step).round() * step)
    if kind == "minmax":
        lo, hi = g.amin(1, keepdim=True), g.amax(1, keepdim=True)
        step = torch.where(hi > lo, (hi - lo) / (2 * half - 1), torch.ones_like(lo))
        return back(((g - lo) / step).round() * step + lo)
    if kind == "clipkeep":  # as "clip", but every weight the shortened ruler does not reach (over half a step past its end) keeps its own value
        q = cut(rounded(w, "clip", bits, ruler), ruler)[0]
        ends = torch.stack([q.amin(1, keepdim=True), q.amax(1, keepdim=True)])
        step = (ends[1] - ends[0]) / (2 * half - 1)
        lost = (g < ends[0] - step / 2) | (g > ends[1] + step / 2)
        KEPT.append(int(lost.sum()))
        return back(torch.where(lost, g, q))
    if kind == "clip":  # one step for the group, chosen to make the squared error smallest
        best = None
        for f in np.geomspace(0.02, 1, 60):
            step = safe * f / half
            q = (g / step).round().clamp(-half, half - 1) * step
            e = ((q - g) ** 2).sum(1, keepdim=True)
            best = (e, q) if best is None else (torch.minimum(e, best[0]), torch.where(e < best[0], q, best[1]))
        return back(best[1])
    marks = {"nf4": NF4, "fp4": FP4}[kind]
    return back(marks[nearest(g / safe, marks)] * big)


# --------------------------------------------------------------- models --


def block_tables(model):
    """Every table inside the blocks: name, module, and whether it is stored inputs by outputs."""
    return [(n, m, isinstance(m, Conv1D)) for n, m in model.named_modules() if isinstance(m, (Conv1D, nn.Linear)) and re.search(r"\.(h|layers)\.\d+\.", n)]


def load(which):
    return AutoModelForCausalLM.from_pretrained(MODELS[which][0], dtype=torch.float32).eval()


def get(m, flipped):
    return m.weight.data.T if flipped else m.weight.data


def put(m, flipped, w):
    m.weight.data = (w.T if flipped else w).contiguous()


def four_texts():
    alice = (RAW / "alice.txt").read_text(encoding="utf-8").replace("\r", "")
    if "*** START" in alice:
        alice = alice[alice.index("\n", alice.index("*** START")) : alice.index("*** END")]
    cook = (RAW / "cookery.txt").read_text(encoding="utf-8").replace("\r", "")
    lo = cook.index("No. 1. BOILED BEEF.")
    cook = cook[lo : cook.index("\nINDEX.\n", lo)]
    coyote = (RAW / "coyote.txt").read_text(encoding="utf-8").replace("\r", "")
    coyote = coyote[coyote.index("\n", coyote.index("*** START")) : coyote.index("*** END")]
    qa = []
    with open(RAW / "dolly" / "dolly.jsonl", encoding="utf-8") as f:
        for _, line in zip(range(1000), f):
            r = json.loads(line)
            qa.append(r["instruction"].strip() + "\n" + r["response"].strip())
    one = lambda t: re.sub(r"\s+", " ", t).strip()
    return {"alice": one(alice), "recipes": one(cook), "coyote": one(coyote), "dolly": "\n\n".join(qa)}


def chunks(which):
    tok = AutoTokenizer.from_pretrained(MODELS[which][1])
    rows = []
    for name, t in four_texts().items():
        ids = tok(t)["input_ids"]
        gap = (len(ids) - WIDTH - 1) // (CHUNKS - 1)
        assert gap > WIDTH, name
        rows += [ids[i * gap : i * gap + WIDTH + 1] for i in range(CHUNKS)]
    return torch.tensor(rows)


@torch.no_grad()
def score(model, X, half=False):
    """Mean loss of each chunk. `half`: the blocks compute in bfloat16, the output layer always in 32-bit."""
    out = []
    for i in range(0, len(X), BATCH):
        x = X[i : i + BATCH]
        with torch.autocast("cpu", dtype=torch.bfloat16, enabled=half):
            h = model.get_decoder()(x[:, :-1]).last_hidden_state
        logp = torch.log_softmax(nn.functional.linear(h.float(), model.get_output_embeddings().weight.float()), -1)
        out += (-logp.gather(-1, x[:, 1:, None])[..., 0].mean(1)).tolist()
    return [round(v, 5) for v in out]


# ----------------------------------------------------------- 1 to 4: round --


def plan(which):
    """Every scoring of part 1 to 4: id, and what to do to which tables."""
    P = [("base", {}), ("float16", {"blocks": ("float16",)}), ("bfloat16", {"blocks": ("bfloat16",)})]
    if which != "distil":
        P = P[:1]  # published in bfloat16, so that is its 16-bit model (checked in tables.json)
    P += [(f"even{b}-{r}", {"blocks": ("even", b, r)}) for b in BITS for r in ("table", "row", 64)]
    P += [(f"nf4-{r}", {"blocks": ("nf4", 4, r)}) for r in ("table", "row", 64)]
    P += [(f"{k}-64", {"blocks": (k, 4, 64)}) for k in ("sym", "minmax", "fp4")]
    P += [(f"clip{b}-table", {"blocks": ("clip", b, "table")}) for b in (4, 8)]
    P += [(f"{'even4' if k == 'even' else k}-{g}", {"blocks": (k, 4, g)}) for g in ([32, 128, 256] if which == "distil" else [32, 128]) for k in ("even", "nf4")]
    P += [("even8-64+words", {"blocks": ("even", 8, 64), "read": ("even", 8, 64), "write": ("even", 8, 64)})]
    P += [("even4-64+words", {"blocks": ("even", 4, 64), "read": ("even", 4, 64), "write": ("even", 4, 64)})]
    P += [("nf4-64+words", {"blocks": ("nf4", 4, 64), "read": ("nf4", 4, 64), "write": ("nf4", 4, 64)})]
    P += [("words-nf4", {"read": ("nf4", 4, 64), "write": ("nf4", 4, 64)})]
    P += [("read-nf4", {"read": ("nf4", 4, 64)}), ("write-nf4", {"write": ("nf4", 4, 64)})]
    return P


def later(which):
    """Added after results: the word table's cost was 1.5 on DistilGPT-2 and 0.07 on Qwen. Does it hang on the ruler or the marks?"""
    W = lambda *a: {"blocks": a, "read": a, "write": a}
    P = [(f"even4-{g}+words", W("even", 4, g)) for g in ("row", 32)]
    # Cutting whole-table rulers short at 8 bits helped DistilGPT-2 and wrecked Qwen. Is it the cut weights?
    P += [("clipkeep8-table", {"blocks": ("clipkeep", 8, "table")})]
    if which == "distil":
        P += [("even4-128+words", W("even", 4, 128)), ("sym-64+words", W("sym", 4, 64)), ("minmax-64+words", W("minmax", 4, 64)), ("nf4-32+words", W("nf4", 4, 32)), ("even6-64+words", W("even", 6, 64))]
    return P


def table_stats(name, w):
    x = w.flatten().double()
    s = x.std()
    q = rounded(w, "even", 4, "table")
    big = x.abs().max()
    code = (w.flatten() / big * 8).round().abs()
    size = torch.sort(x.abs(), descending=True).values
    groups = cut(w, 64)[0]
    marks, counts = torch.unique(q, return_counts=True)
    c = torch.sort(counts, descending=True).values.cumsum(0)
    return {
        "name": name, "out": w.shape[0], "in": w.shape[1],
        "sd": float(s), "far": float(big / s), "second": float(size[1] / s), "thousandth": float(size[int(len(size) / 1000)] / s),
        "kurtosis": float(((x - x.mean()) ** 4).mean() / s**4 - 3),
        "zero4": float((q == 0).double().mean()), "marks99": int((c < 0.99 * c[-1]).sum()) + 1,
        "beyond5": int((x.abs() > 5 * s).sum()), "near1": float((code <= 1).double().mean()),
        "groupFar": float((groups.abs().amax(1).double() / s).median()),
        "err": {k: float((((rounded(w, *a) - w).double() ** 2).sum() / (x**2).sum()).sqrt()) for k, a in {"table": ("even", 4, "table"), "row": ("even", 4, "row"), "64": ("even", 4, 64), "nf4": ("nf4", 4, 64)}.items()},
    }  # fmt: skip


def rounding(which, more=None):
    d = OUT / which
    d.mkdir(parents=True, exist_ok=True)
    model = load(which)
    X = chunks(which)
    T = block_tables(model)
    orig = {n: get(m, f).clone() for n, m, f in T}
    words = model.get_input_embeddings()
    head = model.get_output_embeddings()
    assert words.weight is head.weight
    E = words.weight.data.clone()
    print(which, len(T), "tables,", sum(w.numel() for w in orig.values()), "weights in them;", E.numel(), "in the word table", flush=True)
    f = d / "tables.json"
    if not f.exists():
        same = all(torch.equal(rounded(w, "bfloat16"), w) for w in orig.values())
        S = [table_stats(n, w) for n, w in orig.items()]
        f.write_text(json.dumps({"params": sum(p.numel() for p in model.parameters()), "inBlocks": sum(w.numel() for w in orig.values()), "words": E.numel(), "bf16Same": same, "tables": S, "wordTable": table_stats("words", E)}))
    head.weight = nn.Parameter(E.clone(), requires_grad=False)  # untied, so its two jobs can be rounded apart
    jobs = plan(which)
    half = which == "qwen"
    if which == "qwen32":
        jobs = [j for j in jobs if j[0] in ("base", "even4-64")]
    if more:
        jobs = later(which)
    elif which == "distil":
        jobs += [(f"only-{n}", {"only": n, "blocks": ("even", 4, "table")}) for n in orig]
    for name, how in jobs:
        f = d / f"{name}.json"
        if f.exists():
            continue
        t0 = time.time()
        err = tot = 0.0
        for n, m, flip in T:
            w = orig[n]
            q = rounded(w, *how["blocks"]) if "blocks" in how and how.get("only", n) == n else w
            err += float(((q - w).double() ** 2).sum())
            tot += float((w.double() ** 2).sum())
            put(m, flip, q)
        words.weight.data = rounded(E, *how["read"]) if "read" in how else E
        head.weight.data = rounded(E, *how["write"]) if "write" in how else E
        loss = score(model, X, half)
        f.write_text(json.dumps({"id": name, "err": math.sqrt(err / tot), "loss": loss, **({"kept": sum(KEPT)} if KEPT else {})}))
        KEPT.clear()
        print(f"{name:28s} err {math.sqrt(err / tot):.4f}  loss {np.mean(loss):.4f}  {time.time() - t0:.0f}s", flush=True)


# --------------------------------------------------------------- 5: qlora --

BASES = {"none": ("none",), "nf4": ("nf4", 4, 64), "even3": ("even", 3, 64)}


def round_base(model, base):
    for n, m in ft.tables(model):
        m.weight.data = rounded(m.weight.data.T, *BASES[base]).T.contiguous()


@torch.no_grad()
def windows(model, ids, width=256):
    """Loss summed over each window, and its count: ft.loss_on's windows, kept apart."""
    model.eval()
    out = []
    for i in range(0, len(ids) - 1, width):
        w = ids[i : i + width + 1][None]
        if w.shape[1] < 2:
            break
        logp = torch.log_softmax(model(w[:, :-1]).logits, -1)
        out.append([round(-logp.gather(-1, w[:, 1:, None]).sum().item(), 3), w.shape[1] - 1])
    model.train()
    return out


mean_of = lambda ws: sum(a for a, _ in ws) / sum(n for _, n in ws)


def adapter_of(model):
    return {f"{n}.{x}": getattr(m, x).detach().clone() for n, m in model.named_modules() if isinstance(m, ft.LoRA) for x in ("A", "B")}


def run_path(base, rate, seed):
    return OUT / "qlora" / f"{base}-r{rate:g}-s{seed}.json"


def tune(T, base, rate, seed):
    """Chapter 16's rank 8 run on a given base, scored every half pass; the adapter with the lowest watch loss is kept."""
    f = run_path(base, rate, seed)
    if f.exists():
        return json.loads(f.read_text())
    model = AutoModelForCausalLM.from_pretrained(ft.NAME, dtype=torch.float32)
    round_base(model, base)
    torch.manual_seed(1000 + seed)
    for p in model.parameters():
        p.requires_grad_(False)
    for name, m in ft.tables(model):
        setattr(model.get_submodule(name.rsplit(".", 1)[0]), name.rsplit(".", 1)[1], ft.LoRA(m, 8))
    opt = ft.opt_for(8, model, rate)
    rng = np.random.default_rng(seed)
    n = (len(T["train"]) - 1) // ft.BLOCK
    a_pass = n // ft.BATCH
    curve, low, test = [], math.inf, None
    step, t0 = 0, time.time()

    def mark():
        nonlocal low, test
        W = {k: windows(model, T[k]) for k in ("watch", "test", "alice")}
        curve.append([step, *(round(mean_of(W[k]), 4) for k in ("watch", "test", "alice"))])
        if curve[-1][1] < low:
            low, test = curve[-1][1], {"test": W["test"], "alice": W["alice"]}
            torch.save(adapter_of(model), f.with_suffix(".pt"))
        print(base, rate, seed, curve[-1], f"{time.time() - t0:.0f}s", flush=True)

    mark()
    model.train()
    for _ in range(ft.PASSES):
        shift = int(rng.integers(0, ft.BLOCK))
        order = rng.permutation(n - 1)
        for i in range(a_pass):
            x = torch.stack([T["train"][shift + b * ft.BLOCK : shift + b * ft.BLOCK + ft.BLOCK] for b in order[i * ft.BATCH : (i + 1) * ft.BATCH]])
            ft.nudge(model, opt, x)
            step += 1
            if step % (a_pass // 2) == 0:
                mark()
    out = {"base": base, "rate": rate, "seed": seed, "a_pass": a_pass, "curve": curve, "windows": test}
    f.write_text(json.dumps(out))
    return out


def qlora():
    (OUT / "qlora").mkdir(parents=True, exist_ok=True)
    T = ft.texts(AutoTokenizer.from_pretrained(ft.NAME))
    picks = {}
    best = lambda r: min(c[1] for c in r["curve"])
    for base in BASES:
        rates = [1e-3, 3e-3, 1e-2]
        while True:
            got = {q: best(tune(T, base, q, 1)) for q in rates}
            q = min(got, key=got.get)
            i = ft.LADDER.index(q)
            if q == max(rates):
                rates.append(ft.LADDER[i + 1])
            elif q == min(rates):
                rates.insert(0, ft.LADDER[i - 1])
            else:
                break
        picks[base] = q
        print("picked", base, q, flush=True)
        (OUT / "qlora" / "picks.json").write_text(json.dumps(picks))
    for base in BASES:
        for seed in (2, 3):
            tune(T, base, picks[base], seed)
    (OUT / "qlora" / "all.done").write_text("yes")


def more_seeds():
    """Added after results: with three seeds the 4-bit base was behind on each, by 0.047, 0.014 and 0.051, but the interval took in zero. Two more seeds, that number fixed before they ran."""
    T = ft.texts(AutoTokenizer.from_pretrained(ft.NAME))
    picks = json.loads((OUT / "qlora" / "picks.json").read_text())
    for seed in (4, 5):
        for base in ("none", "nf4"):
            tune(T, base, picks[base], seed)


def fresh_seeds(base):
    """Added after a review: seeds 4 and 5 were run because three had not settled it, so an interval over the five is too narrow. Seeds 6 to 10, five, fixed before they ran and the last whatever they show; read on their own."""
    T = ft.texts(AutoTokenizer.from_pretrained(ft.NAME))
    picks = json.loads((OUT / "qlora" / "picks.json").read_text())
    for seed in range(6, 11):
        tune(T, base, picks[base], seed)


# --------------------------------------------------------------- 6: merge --


def merge():
    """Every way of using an adapter after training, for every seed that has one; what is already in merge.json is kept."""
    T = ft.texts(AutoTokenizer.from_pretrained(ft.NAME))
    picks = json.loads((OUT / "qlora" / "picks.json").read_text())
    model = AutoModelForCausalLM.from_pretrained(ft.NAME, dtype=torch.float32)
    tabs = ft.tables(model)
    orig = {n: m.weight.data.T.clone() for n, m in tabs}
    base = {b: {n: rounded(w, *how) for n, w in orig.items()} for b, how in BASES.items()}
    f = OUT / "merge.json"
    out = json.loads(f.read_text()) if f.exists() else []
    have = {(r["way"], r["seed"]) for r in out}
    for seed in range(1, 11):
        ad = {b: torch.load(p.with_suffix(".pt")) for b in BASES if (p := run_path(b, picks[b], seed)).exists()}
        change = {b: {n: ad[b][f"{n}.B"] @ ad[b][f"{n}.A"] for n in orig} for b in ad}  # outputs by inputs; alpha = r
        ways = {"plain adapter into unrounded base": lambda n: orig[n] + change["none"][n]}
        for b in ("nf4", "even3"):
            q = lambda w, b=b: rounded(w, *BASES[b])
            ways |= {
                f"plain adapter beside {b} base": lambda n, b=b: base[b][n] + change["none"][n],
                f"plain adapter into unrounded base, then rounded to {b}": lambda n, q=q: q(orig[n] + change["none"][n]),
            }
            if b in ad:
                ways |= {
                    f"{b} adapter beside {b} base": lambda n, b=b: base[b][n] + change[b][n],
                    f"{b} adapter into unrounded base": lambda n, b=b: orig[n] + change[b][n],
                    f"{b} adapter into {b} base, rounded again": lambda n, b=b, q=q: q(base[b][n] + change[b][n]),
                    f"{b} adapter into unrounded base, then rounded": lambda n, b=b, q=q: q(orig[n] + change[b][n]),
                }
        for way, w in ways.items():
            if (way, seed) in have:
                continue
            for n, m in tabs:
                m.weight.data = w(n).T.contiguous()
            W = {k: windows(model, T[k]) for k in ("watch", "test", "alice")}
            out.append({"way": way, "seed": seed, **{k: round(mean_of(v), 4) for k, v in W.items()}})
            print(out[-1], flush=True)
            f.write_text(json.dumps(out))
    # Does where it was trained matter at the other two rates as well? Seed 1, the only one they have.
    f = OUT / "merge-rates.json"
    rows = []
    for rate in (1e-3, 1e-2):
        for b in ("nf4", "even3"):
            for trained in (b, "none"):
                a = torch.load(run_path(trained, rate, 1).with_suffix(".pt"))
                for n, m in tabs:
                    m.weight.data = (base[b][n] + a[f"{n}.B"] @ a[f"{n}.A"]).T.contiguous()
                rows.append({"runs": b, "trained": trained, "rate": rate, "test": round(mean_of(windows(model, T["test"])), 4)})
                print(rows[-1], flush=True)
    f.write_text(json.dumps(rows))


def still():
    """Added after results: why rounding a merged 4-bit table again undoes tuning. The share of weights on the same mark as before the merge, and the new rounding's error as a share of the change that tuning made."""
    picks = json.loads((OUT / "qlora" / "picks.json").read_text())
    model = AutoModelForCausalLM.from_pretrained(ft.NAME, dtype=torch.float32)
    q4 = lambda w: rounded(w, *BASES["nf4"])

    def mark(x):
        g = cut(x, 64)[0]
        return nearest(g / g.abs().amax(1, keepdim=True), NF4)

    out = []
    for seed in (1, 2, 3):
        ad = torch.load(run_path("nf4", picks["nf4"], seed).with_suffix(".pt"))
        same = n = 0
        lost = change = 0.0
        for name, m in ft.tables(model):
            q = q4(m.weight.data.T)
            d = ad[f"{name}.B"] @ ad[f"{name}.A"]
            r = q4(q + d)
            same += int((mark(r) == mark(q)).sum())
            n += q.numel()
            lost += float(((r - q - d).double() ** 2).sum())
            change += float((d.double() ** 2).sum())
        out.append({"seed": seed, "sameMark": same / n, "lost": math.sqrt(lost / change)})
        print(out[-1])
    (OUT / "still.json").write_text(json.dumps(out))


# ----------------------------------------------- 7: packing, and the library --


def pack():
    """One table, two weights a byte, with one 32-bit number for each 64 weights, written to disk and read back."""
    model = load("distil")
    name, m, flip = next(t for t in block_tables(model) if t[0].endswith("h.0.mlp.c_fc"))
    w = get(m, flip)
    g, back = cut(w, 64)
    big = g.abs().amax(1, keepdim=True)
    code = nearest(g / big, NF4).to(torch.uint8).reshape(-1, 2)
    raw = (code[:, 0] << 4 | code[:, 1]).numpy().tobytes() + big.numpy().astype("<f4").tobytes()
    f = OUT / "packed.bin"
    f.write_bytes(raw)
    got = np.frombuffer(f.read_bytes(), dtype=np.uint8)
    n = w.numel() // 2
    b = torch.tensor(np.stack([got[:n] >> 4, got[:n] & 15], 1).reshape(-1, 64).astype(np.int64))
    scale = torch.tensor(np.frombuffer(got[n:].tobytes(), dtype="<f4").copy())[:, None]
    same = bool(torch.equal(back(NF4[b] * scale), rounded(w, "nf4", 4, 64)))
    f16 = OUT / "half.bin"
    f16.write_bytes(w.half().numpy().tobytes())
    out = {"name": name, "out": w.shape[0], "in": w.shape[1], "weights": w.numel(), "bytes": f.stat().st_size, "codes": n, "rulers": g.shape[0], "float16Bytes": f16.stat().st_size, "readBackSame": same}
    (OUT / "pack.json").write_text(json.dumps(out))
    print(out)


def look():
    """What the reel and the game draw: the first 64 weights of the table with the furthest weight (not picked for their looks), and where its weights land."""
    model = load("distil")
    name, w = max(((n, get(m, f)) for n, m, f in block_tables(model)), key=lambda t: float(t[1].abs().max() / t[1].std()))
    first = w.reshape(-1)[:64]
    at = int(w.abs().argmax())
    out = {"name": name, "out": w.shape[0], "in": w.shape[1], "first": [round(v, 6) for v in first.tolist()], "sd": float(w.std()), "end": float(w.reshape(-1)[at]), "endAt": [at // w.shape[1], at % w.shape[1]]}
    for k, r in (("table", "table"), ("own", 64)):
        g, _ = cut(w, r)
        end = g.gather(1, g.abs().argmax(1, keepdim=True))
        code = (g / (end / -8)).round().clamp(-8, 7).long() + 8
        out[k] = torch.bincount(code.reshape(-1), minlength=16).tolist()
    row = w[at // w.shape[1]]
    out["rowFar"] = sorted((w.abs().amax(1) / w.std()).tolist(), reverse=True)[:12]
    out["rowBeyond20"] = int((row.abs() > 20 * w.std()).sum())
    (OUT / "look.json").write_text(json.dumps(out))
    print({k: v for k, v in out.items() if k != "first"})


def bnb(which):
    """The real library on this CPU: its marks, its codes against ours, what it leaves alone, its bytes, its loss."""
    import bitsandbytes as B
    import bitsandbytes.functional as F
    from transformers import BitsAndBytesConfig

    out = {"version": B.__version__}
    ramp = torch.linspace(-1, 1, 4096).reshape(1, -1)
    for k, marks in (("nf4", NF4), ("fp4", FP4)):
        q, s = F.quantize_4bit(ramp.clone(), blocksize=ramp.numel(), compress_statistics=False, quant_type=k)
        seen = torch.unique(F.dequantize_4bit(q, s))
        out[k] = {"values": seen.tolist(), "marksSame": bool(len(seen) == len(marks) and torch.allclose(seen, marks, atol=1e-6))}
    model = load(which)
    tabs = block_tables(model)
    diff = n = 0
    err = {}
    for dq in (False, True):
        e = t = 0.0
        for _, m, flip in tabs:
            w = get(m, flip).contiguous()
            q, s = F.quantize_4bit(w.clone(), blocksize=64, compress_statistics=dq, quant_type="nf4")
            r = F.dequantize_4bit(q, s).reshape(w.shape)
            e += float(((r - w).double() ** 2).sum())
            t += float((w.double() ** 2).sum())
            if not dq:
                ours = rounded(w, "nf4", 4, 64)
                diff += int((~torch.isclose(r, ours, rtol=1e-5, atol=1e-9)).sum())
                n += w.numel()
        err["double" if dq else "plain"] = math.sqrt(e / t)
    out["codesDiffer"], out["codes"], out["err"] = diff, n, err
    del model
    X = chunks(which)
    for dq in (False, True):
        c = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=torch.bfloat16 if which == "qwen" else torch.float32, bnb_4bit_use_double_quant=dq)
        model = AutoModelForCausalLM.from_pretrained(MODELS[which][0], quantization_config=c, dtype=torch.float32, device_map="cpu").eval()
        kinds = {}
        for name, m in model.named_modules():
            if hasattr(m, "weight") and m.weight is not None:
                kinds.setdefault(type(m).__name__, []).append(name)
        small = [m for _, m in model.named_modules() if isinstance(m, B.nn.Linear4bit)]
        held = 0
        for m in small:
            s = m.weight.quant_state
            held += m.weight.numel() * m.weight.element_size() + s.absmax.numel() * s.absmax.element_size()
            if dq:
                held += s.state2.absmax.numel() * 4
        out["double" if dq else "plain"] = {
            "layers": {k: len(v) for k, v in kinds.items()}, "head": type(model.get_output_embeddings()).__name__, "headBits": str(model.get_output_embeddings().weight.dtype),
            "weights": sum(m.in_features * m.out_features for m in small), "bytes": held, "loss": score(model, X, which == "qwen"),
        }  # fmt: skip
        print(which, dq, {k: v for k, v in out["double" if dq else "plain"].items() if k != "loss"}, np.mean(out["double" if dq else "plain"]["loss"]), flush=True)
        del model, small
    (OUT / f"bnb-{which}.json").write_text(json.dumps(out))
    print({k: v for k, v in out.items() if k not in ("plain", "double")})


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    globals()[{"round": "rounding"}.get(sys.argv[1], sys.argv[1])](*sys.argv[2:])
