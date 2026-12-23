"""
Fine-tunes Qwen2.5-0.5B-Instruct on the text of The Adventures of Old Man
Coyote, then asks it chapter 14's questions without the book.

AI engineer, chapter 14: prompt, retrieve, or fine-tune? The other three ways
run in data/scripts/build-adapt.mjs (transformers.js cannot train), which
writes the exact prompts to data/raw/cache/adapt/prompts.json. This script
reads them, so the tuned model sees the same tokens as the untouched one.

The tuning is the plainest kind: the book's text, as it is, the same
next-token loss the model was pretrained with (no questions, no answers, no
chat template). Every weight trains. Blocks of BLOCK tokens, shuffled each
pass with a seeded generator, STEP_BLOCKS blocks a step (gradients added
over them), AdamW at a constant learning rate LR. The model is asked the
questions (greedy, no repetition penalty, the same answer length as the
build) before tuning and after the passes in EVAL_AT, with both the plain
and the worked-examples prompt, plus twenty general-knowledge questions to
see what tuning on one book costs.

Results go to data/raw/cache/adapt/finetune.json; build-adapt.mjs scores
them with the same rule as everything else. The model and optimizer are
saved after every pass to data/raw/cache/adapt/ckpt.pt, so an interrupted
run resumes from the last finished pass.

Needs: torch, transformers (tested with torch 2.15, transformers 5.27).
Run (after build-adapt.mjs):
  python data/scripts/finetune-adapt.py      (about an hour and a half on 4 CPU cores; about 11 GB of memory)
"""

import json
import os
import random
import resource
import time

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
CACHE = os.path.join(ROOT, "data", "raw", "cache", "adapt")
OUT = os.path.join(CACHE, "finetune.json")
CKPT = os.path.join(CACHE, "ckpt.pt")
NAME = "Qwen/Qwen2.5-0.5B-Instruct"

BLOCK = 512
STEP_BLOCKS = 2
LR = 2e-5
EPOCHS = 10
EVAL_AT = [0, 1, 2, 3, 5, 10]
SEED = 14

torch.manual_seed(SEED)
torch.set_num_threads(4)

P = json.load(open(os.path.join(CACHE, "prompts.json")))
tok = AutoTokenizer.from_pretrained(NAME)
model = AutoModelForCausalLM.from_pretrained(NAME, dtype=torch.float32)
STOPS = {tok.convert_tokens_to_ids("<|im_end|>"), tok.convert_tokens_to_ids("<|endoftext|>")}
opt = torch.optim.AdamW(model.parameters(), lr=LR, weight_decay=0.0)

ids = tok(P["text"])["input_ids"]
blocks = [ids[i : i + BLOCK] for i in range(0, len(ids) - BLOCK + 1, BLOCK)]
tail = len(ids) - len(blocks) * BLOCK
if tail:
    # the last part of the book, as a final full-length block ending at its last token
    blocks.append(ids[-BLOCK:])
params = sum(p.numel() for p in model.parameters())


@torch.no_grad()
def answer(prompt):
    x = torch.tensor([tok(prompt)["input_ids"]])
    out = model.generate(
        input_ids=x,
        attention_mask=torch.ones_like(x),
        max_new_tokens=P["maxNew"],
        do_sample=False,
        temperature=None,
        top_p=None,
        top_k=None,
        repetition_penalty=1.0,
    )[0, x.shape[1] :].tolist()
    stop = next((i for i, t in enumerate(out) if t in STOPS), None)
    kept = out if stop is None else out[:stop]
    return {"text": tok.decode(kept).strip(), "out": len(out), "stopped": stop is not None}


def evaluate():
    model.eval()
    res = {
        "ask": [{"id": q["id"], **answer(P["prompts"]["ask"][q["id"]])} for q in P["questions"]],
        "examples": [{"id": q["id"], **answer(P["prompts"]["examples"][q["id"]])} for q in P["questions"]],
        "general": [{"id": g["id"], **answer(P["prompts"]["general"][g["id"]])} for g in P["general"]],
    }
    model.train()
    return res


state = {"epochs": [], "done": 0}
if os.path.exists(CKPT):
    ck = torch.load(CKPT, weights_only=False)
    model.load_state_dict(ck["model"])
    opt.load_state_dict(ck["opt"])
    state = ck["state"]
    print(f"resumed after pass {state['done']}", flush=True)

if state["done"] == 0 and not state["epochs"]:
    t = time.time()
    state["epochs"].append({"epoch": 0, "trainSeconds": 0, "loss": None, **evaluate()})
    print(f"pass 0 asked in {time.time() - t:.0f}s", flush=True)

rng = random.Random(SEED)
for _ in range(state["done"]):
    rng.shuffle(list(range(len(blocks))))  # keep the shuffle sequence the same on resume

model.train()
for epoch in range(state["done"] + 1, EPOCHS + 1):
    order = list(range(len(blocks)))
    rng.shuffle(order)
    t = time.time()
    losses = []
    for s in range(0, len(order), STEP_BLOCKS):
        group = order[s : s + STEP_BLOCKS]
        for b in group:
            x = torch.tensor([blocks[b]])
            loss = model(input_ids=x, labels=x).loss
            (loss / len(group)).backward()
            losses.append(loss.item())
        opt.step()
        opt.zero_grad(set_to_none=True)
    secs = time.time() - t
    row = {"epoch": epoch, "trainSeconds": round(secs, 1), "loss": round(sum(losses) / len(losses), 4)}
    print(f"pass {epoch}: {secs:.0f}s, mean loss {row['loss']}", flush=True)
    if epoch in EVAL_AT:
        t = time.time()
        row.update(evaluate())
        print(f"pass {epoch} asked in {time.time() - t:.0f}s", flush=True)
    state["epochs"].append(row)
    state["done"] = epoch
    torch.save({"model": model.state_dict(), "opt": opt.state_dict(), "state": state}, CKPT + ".tmp")
    os.replace(CKPT + ".tmp", CKPT)

setup = {
    "name": NAME,
    "params": params,
    "bookTokens": len(ids),
    "block": BLOCK,
    "blocks": len(blocks),
    "stepBlocks": STEP_BLOCKS,
    "lr": LR,
    "optimizer": "AdamW, weight decay 0, constant learning rate",
    "seed": SEED,
    "passes": EPOCHS,
    "evalAt": EVAL_AT,
    "dtype": "float32",
    "threads": torch.get_num_threads(),
    "peakMemoryGB": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e6, 1),
    "torch": torch.__version__,
}
json.dump({"setup": setup, "epochs": state["epochs"]}, open(OUT, "w"))
print(json.dumps(setup), flush=True)
