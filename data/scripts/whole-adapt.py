"""
Asks chapter 14's questions with the whole book in the prompt, reading the
book once and reusing its key-value cache for every question.

AI engineer, chapter 14: prompt, retrieve, or fine-tune? Added after review
as the fourth option: the book is 19,728 tokens and the model reads 32,768,
so it fits. build-adapt.mjs writes the exact prompts (prompts.json, "whole");
every one starts with the same text (the instruction and the book) and ends
with its question. Tokens are taken from each full prompt, so they are the
tokens the model would see without any cache; the shared start is the
longest run of tokens all 43 prompts begin with.

transformers.js cannot hand a cache from one generate() call to the next
reliably, so this runs in PyTorch (float32, 4 threads): the shared start is
read once, in pieces of 1,024 tokens, into a DynamicCache; for each question
the rest of its prompt is fed on top, the answer is generated greedily (no
repetition penalty, the build's answer length), and the cache is cut back to
the shared start. The first question is asked again at the end and must give
the same answer, to show the cut-back cache is reused cleanly.

Results go to data/raw/cache/adapt/whole.json; build-adapt.mjs scores them
with the same rule as everything else.

Needs: torch, transformers (tested with torch 2.15, transformers 5.27).
Run (after build-adapt.mjs):
  python data/scripts/whole-adapt.py      (about 5 minutes on 4 CPU cores: here 132 s
                                           to read the book, then 149 s for all 43 questions)
"""

import json
import os
import time

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer, DynamicCache

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
CACHE = os.path.join(ROOT, "data", "raw", "cache", "adapt")
OUT = os.path.join(CACHE, "whole.json")
NAME = "Qwen/Qwen2.5-0.5B-Instruct"
PIECE = 1024

torch.set_num_threads(4)
P = json.load(open(os.path.join(CACHE, "prompts.json")))
tok = AutoTokenizer.from_pretrained(NAME)
model = AutoModelForCausalLM.from_pretrained(NAME, dtype=torch.float32).eval()
STOPS = {tok.convert_tokens_to_ids("<|im_end|>"), tok.convert_tokens_to_ids("<|endoftext|>")}

ids = {q["id"]: tok(P["prompts"]["whole"][q["id"]])["input_ids"] for q in P["questions"]}
first = list(ids.values())
shared = 0
while all(len(x) > shared and x[shared] == first[0][shared] for x in first):
    shared += 1
prefix = first[0][:shared]
print(f"shared start: {shared} tokens", flush=True)


@torch.no_grad()
def feed(cache, toks):
    return model(input_ids=torch.tensor([toks]), past_key_values=cache, use_cache=True, logits_to_keep=1).logits[0, -1]


@torch.no_grad()
def ask(cache, rest):
    t0 = time.time()
    logits = feed(cache, rest)
    out = []
    while True:
        n = int(logits.argmax())
        out.append(n)
        if n in STOPS or len(out) >= P["maxNew"]:
            break
        logits = feed(cache, [n])
    ms = round((time.time() - t0) * 1000)
    cache.crop(-(cache.get_seq_length() - shared))
    stopped = out[-1] in STOPS
    kept = out[:-1] if stopped else out
    return {"text": tok.decode(kept).strip(), "out": len(out), "stopped": stopped, "ms": ms}


cache = DynamicCache()
t0 = time.time()
logits = None
for s in range(0, shared, PIECE):
    feed(cache, prefix[s : s + PIECE])
prefill_ms = round((time.time() - t0) * 1000)
print(f"read the shared start in {prefill_ms / 1000:.1f} s", flush=True)

answers = []
for q in P["questions"]:
    a = {"id": q["id"], "in": len(ids[q["id"]]), **ask(cache, ids[q["id"]][shared:])}
    answers.append(a)
    print(q["id"], a["ms"], "ms:", a["text"], flush=True)

again = ask(cache, ids[P["questions"][0]["id"]][shared:])
recheck = {"id": P["questions"][0]["id"], "same": again["text"] == answers[0]["text"]}
print("recheck", recheck, flush=True)

json.dump(
    {
        "runtime": f"PyTorch {torch.__version__}, float32, {torch.get_num_threads()} threads, DynamicCache",
        "prefixTokens": shared,
        "prefillMs": prefill_ms,
        "recheck": recheck,
        "answers": answers,
    },
    open(OUT, "w"),
)
