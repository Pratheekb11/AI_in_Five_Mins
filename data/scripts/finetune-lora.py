"""
LoRA against full fine-tuning on a real pretrained language model, DistilGPT-2
(81,912,576 weights), taught the same 241 recipes as the letter model.

AI engineer, chapter 16. Called for the "real language model" part of
public/data/lora.json: this script writes one small file per run to
data/raw/cache/lora/gpt2/, and data/scripts/build-lora.mjs gathers them.

THE PLAN, written before any run except a timing of a few steps:

  Text      Francatelli's recipes as printed (capitals, digits and all; only
            the line breaks are closed up), dealt out whole exactly as in
            build-lora.mjs: 8 in 10 train, 1 in 10 "watch" (choices), 1 in 10
            "test" (reported). The last tenth of Alice, never trained on by
            us, is scored as a sample of other writing.
  Arms      every weight ("full"); LoRA beside every table inside the six
            blocks (attention c_attn and c_proj, MLP c_fc and c_proj) at ranks
            1, 8 and 64. alpha = rank, A as PEFT starts it, B zero.
  Training  blocks of 128 tokens, 8 a step, AdamW (weight decay 0.01, not on
            LoRA), one constant rate, the model's own dropout 0.1, sums in
            16-bit (bfloat16 autocast) over 32-bit weights. 5 passes over the
            recipes, scored in 32-bit every half pass.
  Rates     full {3e-5, 1e-4, 3e-4}; LoRA {1e-3, 3e-3, 1e-2}, searched with
            seed 1, each arm's rate and its stopping step picked on the watch
            recipes; while the pick is at the edge of its list, one more rate
            is tried beyond it. Then seeds 2 and 3 at that rate.
  Reported  test loss and Alice loss at the stop; Alice loss where each arm
            first reaches one common test loss; trained weights; the
            optimiser's memory by arithmetic; adapter bytes on disk; time per
            step (measured alone on the machine, `--time`); whether base plus
            adapter, merged, and adapter taken off give what they should
            (`--checks`); the singular values of the full tune's change, and
            test loss with only its top r patterns kept (`--checks`).

Run:  HF_HOME=... python data/scripts/finetune-lora.py          (all runs)
      ... finetune-lora.py --checks     ... finetune-lora.py --time
"""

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
from safetensors.torch import save_file
from transformers import AutoModelForCausalLM, AutoTokenizer
from transformers.pytorch_utils import Conv1D

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"
OUT = RAW / "cache" / "lora" / "gpt2"
NAME = "distilbert/distilgpt2"
BLOCK, BATCH, PASSES = 128, 8, 5
RATES = {"full": [3e-5, 1e-4, 3e-4], "lora": [1e-3, 3e-3, 1e-2]}
LADDER = [3e-6, 1e-5, 3e-5, 1e-4, 3e-4, 1e-3, 3e-3, 1e-2, 3e-2, 1e-1]
ARMS = ["full", 1, 8, 64]
SEEDS = [1, 2, 3]
torch.set_num_threads(int(os.environ.get("THREADS", "4")))


def texts(tok):
    raw = (RAW / "cookery.txt").read_text(encoding="utf-8").replace("\r", "")
    lo = raw.index("No. 1. BOILED BEEF.")
    recipes = re.split(r"(?m)^No\. \d+\. ", raw[lo : raw.index("\nINDEX.\n", lo)])[1:]
    recipes = [re.sub(r"\s+", " ", r).strip() for r in recipes]
    assert len(recipes) == 241
    deal = lambda keep: "\n\n".join(r for i, r in enumerate(recipes) if keep(i % 10))
    alice = (RAW / "alice.txt").read_text(encoding="utf-8").replace("\r", "")
    if "*** START" in alice:
        alice = alice[alice.index("\n", alice.index("*** START")) : alice.index("*** END")]
    alice = re.sub(r"\s+", " ", alice).strip()
    ids = lambda t: torch.tensor(tok(t)["input_ids"], dtype=torch.long)
    return {
        "train": ids(deal(lambda k: k < 8)),
        "watch": ids(deal(lambda k: k == 8)),
        "test": ids(deal(lambda k: k == 9)),
        "alice": ids(alice[int(0.9 * len(alice)) :]),
    }


class LoRA(nn.Module):
    """A frozen GPT-2 table with a small change beside it: y = x·W + b + (alpha/r)·(x·Aᵀ)·Bᵀ."""

    def __init__(self, base, r):
        super().__init__()
        self.base = base
        a, b = base.weight.shape  # Conv1D stores input by output
        self.A = nn.Parameter(torch.empty(r, a))
        self.B = nn.Parameter(torch.zeros(b, r))
        nn.init.kaiming_uniform_(self.A, a=math.sqrt(5))
        self.scale = 1.0  # alpha = r

    def forward(self, x):
        return self.base(x) + self.scale * (x @ self.A.T @ self.B.T)

    def change(self):
        return self.scale * (self.B @ self.A).T


def tables(model):
    return [(n, m) for n, m in model.named_modules() if isinstance(m, Conv1D) and n.startswith("transformer.h.")]


def build(arm, seed):
    model = AutoModelForCausalLM.from_pretrained(NAME, dtype=torch.float32)
    torch.manual_seed(1000 + seed)
    if arm != "full":
        for p in model.parameters():
            p.requires_grad_(False)
        for name, m in tables(model):
            parent = model.get_submodule(name.rsplit(".", 1)[0])
            setattr(parent, name.rsplit(".", 1)[1], LoRA(m, arm))
    return model


@torch.no_grad()
def loss_on(model, ids, width=256):
    """Mean loss a token, windows of 256 side by side, every token but the first of each scored."""
    model.eval()
    total = n = 0
    for i in range(0, len(ids) - 1, width):
        w = ids[i : i + width + 1][None]
        if w.shape[1] < 2:
            break
        logp = torch.log_softmax(model(w[:, :-1]).logits, -1)
        total -= logp.gather(-1, w[:, 1:, None]).sum().item()
        n += w.shape[1] - 1
    model.train()
    return total / n


def opt_for(arm, model, rate):
    ps = [p for p in model.parameters() if p.requires_grad]
    return torch.optim.AdamW(ps, lr=rate, weight_decay=0.01 if arm == "full" else 0.0)


def nudge(model, opt, x):
    with torch.autocast("cpu", dtype=torch.bfloat16):
        loss = model(input_ids=x, labels=x).loss
    loss.backward()
    opt.step()
    opt.zero_grad(set_to_none=True)


def path(arm, rate, seed):
    return OUT / f"{arm}-r{rate:g}-s{seed}.json"


def run(T, arm, rate, seed, keep=None):
    """One training run, scored every half pass. `keep`: also return the model at that step."""
    f = path(arm, rate, seed)
    if f.exists() and keep is None:
        return json.loads(f.read_text())
    model = build(arm, seed)
    opt = opt_for(arm, model, rate)
    rng = np.random.default_rng(seed)
    n = (len(T["train"]) - 1) // BLOCK
    a_pass = n // BATCH
    every = a_pass // 2
    score = lambda: [round(loss_on(model, T[k]), 4) for k in ("watch", "test", "alice")]
    curve = [[0, *score()]] if keep is None else []
    model.train()
    step, t0 = 0, time.time()
    for _ in range(PASSES):
        shift = int(rng.integers(0, BLOCK))
        order = rng.permutation(n - 1)
        for i in range(a_pass):
            rows = [T["train"][shift + b * BLOCK : shift + b * BLOCK + BLOCK] for b in order[i * BATCH : (i + 1) * BATCH]]
            x = torch.stack(rows)
            nudge(model, opt, x)
            step += 1
            if keep is not None and step == keep:
                return model
            if keep is None and step % every == 0:
                curve.append([step, *score()])
                print(arm, rate, seed, curve[-1], f"{time.time() - t0:.0f}s", flush=True)
                if not all(map(math.isfinite, curve[-1])):
                    curve.pop()
                    break
    out = {"arm": arm, "rate": rate, "seed": seed, "trained": sum(p.numel() for p in model.parameters() if p.requires_grad), "a_pass": a_pass, "curve": curve}
    f.write_text(json.dumps(out))
    return out


best = lambda r: min(c[1] for c in r["curve"])


def pick(T, arm):
    """The arm's rate, by its lowest watch loss with seed 1; one step further if it is at the edge of the list."""
    rates = list(RATES["full" if arm == "full" else "lora"])
    for _ in range(4):
        got = {q: best(run(T, arm, q, 1)) for q in rates}
        q = min(got, key=got.get)
        if q == max(rates):
            rates.append(LADDER[LADDER.index(q) + 1])
        elif q == min(rates):
            rates.insert(0, LADDER[LADDER.index(q) - 1])
        else:
            break
    return q


def stop_step(r):
    return min(r["curve"], key=lambda c: c[1])[0]


def checks(T):
    out = {}
    picks = json.loads((OUT / "picks.json").read_text())
    # Rank 8, seed 1, at its stop: merged against base plus adapter, off again, and on disk.
    r = json.loads(path(8, picks["8"], 1).read_text())
    model = run(T, 8, picks["8"], 1, keep=stop_step(r))
    model.eval()
    fresh = AutoModelForCausalLM.from_pretrained(NAME, dtype=torch.float32).eval()
    size = lambda d, name: (save_file({k: v.detach().contiguous().clone() for k, v in d.items()}, OUT / name), (OUT / name).stat().st_size)[1]
    wrapped = [(n, m) for n, m in model.named_modules() if isinstance(m, LoRA)]
    out["adapterBytes"] = size({f"{n}.{x}": getattr(m, x) for n, m in wrapped for x in ("A", "B")}, "adapter.safetensors")
    out["fullBytes"] = size({n: p for n, p in fresh.named_parameters()}, "full.safetensors")
    (OUT / "full.safetensors").unlink()
    base = dict(tables(fresh))
    out["baseSame"] = all(torch.equal(m.base.weight, base[n].weight) for n, m in wrapped)
    x = torch.stack([T["test"][i * 256 : (i + 1) * 256] for i in range(8)])
    with torch.no_grad():
        on = model(x).logits
        plain = fresh(x).logits
        merged = AutoModelForCausalLM.from_pretrained(NAME, dtype=torch.float32).eval()
        back = {}
        for n, m in wrapped:
            t = merged.get_submodule(n)
            t.weight += m.change()
            back[n] = t.weight - m.change()
        mg = merged(x).logits
        for n, m in wrapped:
            m.scale = 0.0
        off = model(x).logits
        out["merged"] = {"maxGap": float((on - mg).abs().max()), "meanAbsLogit": float(on.abs().mean()), "sameTop": float((on.argmax(-1) == mg.argmax(-1)).float().mean()), "loss": [loss_on(merged, T["test"]), None]}
        out["offSame"] = bool(torch.equal(off, plain))
        out["unmergedWrong"] = float(sum((back[n] != base[n].weight).sum().item() for n in back) / sum(base[n].weight.numel() for n in back))
        for n, m in wrapped:
            m.scale = 1.0
        out["merged"]["loss"][1] = loss_on(model, T["test"])
        model.eval()
    del model, merged
    # The full tune's change, taken apart: seed by seed, at its stop.
    out["svd"] = []
    ranks = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512]
    for seed in SEEDS:
        r = json.loads(path("full", picks["full"], seed).read_text())
        tuned = run(T, "full", picks["full"], seed, keep=stop_step(r)).eval()
        tb = dict(tables(tuned))
        parts = {}
        share = np.zeros(len(ranks))
        need = []
        for n in base:
            d = (tb[n].weight - base[n].weight).detach()
            U, S, Vh = torch.linalg.svd(d, full_matrices=False)
            parts[n] = (U, S, Vh)
            e = (S**2).cumsum(0) / (S**2).sum()
            share += np.array([float(e[k - 1]) for k in ranks]) / len(base)
            need.append(int((e < 0.9).sum()) + 1)
        # Only the 24 tables' change, cut to rank r, laid on the untouched model (everything else as it was).
        probe = AutoModelForCausalLM.from_pretrained(NAME, dtype=torch.float32).eval()
        pt = dict(tables(probe))
        losses = []
        with torch.no_grad():
            for k in [0, *ranks, 768]:
                for n in base:
                    U, S, Vh = parts[n]
                    pt[n].weight.copy_(base[n].weight + (U[:, :k] * S[:k]) @ Vh[:k] if k else base[n].weight)
                losses.append(round(loss_on(probe, T["test"]), 4))
        out["svd"].append({"seed": seed, "ranks": ranks, "share": [round(float(s), 4) for s in share], "need90": need, "loss": losses, "whole": round(loss_on(tuned, T["test"]), 4)})
        print(out["svd"][-1], flush=True)
        del tuned, probe
    (OUT / "checks.json").write_text(json.dumps(out))
    print(json.dumps({k: v for k, v in out.items() if k != "svd"}, indent=1))


def timing(T):
    """Seconds a training step, alone on the machine: 12 steps an arm, the first 2 not counted, arms taken in turn twice."""
    got = {str(a): [] for a in ARMS}
    for _ in range(2):
        for arm in ARMS:
            model = build(arm, 1)
            opt = opt_for(arm, model, 1e-5)
            x = torch.stack([T["train"][i * BLOCK : (i + 1) * BLOCK] for i in range(BATCH)])
            model.train()
            for i in range(12):
                t = time.time()
                nudge(model, opt, x)
                if i >= 2:
                    got[str(arm)].append(time.time() - t)
    out = {k: round(float(np.median(v)), 3) for k, v in got.items()}
    print(out)
    (OUT / "time.json").write_text(json.dumps({"threads": torch.get_num_threads(), "seconds": out}))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    T = texts(AutoTokenizer.from_pretrained(NAME))
    print({k: len(v) for k, v in T.items()}, flush=True)
    if "--checks" in sys.argv:
        checks(T)
    elif "--time" in sys.argv:
        timing(T)
    else:
        picks = {}
        for arm in ARMS:
            picks[str(arm)] = pick(T, arm)
            print("picked", arm, picks[str(arm)], flush=True)
            (OUT / "picks.json").write_text(json.dumps(picks))
        for seed in SEEDS[1:]:
            for arm in ARMS:
                run(T, arm, picks[str(arm)], seed)
        (OUT / "tokens.json").write_text(json.dumps({k: len(v) for k, v in T.items()}))
        (OUT / "all.done").write_text("yes")
