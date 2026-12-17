"""
Temperature, top-p and why outputs vary: one chat model, the same question
asked 400 times at each setting.

    pip install torch "transformers>=4.56,<6" numpy
    python temperature-and-top-p.py
    python temperature-and-top-p.py "Pick a random number between 1 and 10. Reply with the number only."

It downloads Qwen2.5-0.5B-Instruct from Hugging Face (about 1 GB), then:

  1. the model's real chances for the first token of its answer, at three
     temperatures, and how many tokens top-p 0.9 keeps at each
  2. 400 answers at each setting, every one drawn with its own seeded
     generator (seed 0 to 399), and how often each answer came up

The sampling is written out below rather than left to generate(), so you can
see every step: scores divided by the temperature, softmax, then top-k, then
top-p, then one roll of a seeded random number. The model's own repetition
penalty is off. It takes about a quarter of an hour on a CPU. The page's
numbers come from the ONNX build of the same model; arithmetic can differ in
the last few digits between the two, so a roll that falls right on a
boundary could land on the neighbouring token and move a count by one. On
the page's capital and number questions every count came out the same.
"""

import sys

import numpy as np
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

MODEL = "Qwen/Qwen2.5-0.5B-Instruct"
QUESTION = sys.argv[1] if len(sys.argv) > 1 else "What is the capital of Australia? Reply with one word."
RUNS = 400
MAX_TOKENS = 24

# (name, temperature, top_k, top_p); temperature 0 means always the top choice.
SETTINGS = [
    ("temperature 0", 0.0, 0, 1.0),
    ("temperature 0.7", 0.7, 0, 1.0),
    ("temperature 1", 1.0, 0, 1.0),
    ("temperature 1.5", 1.5, 0, 1.0),
    ("temperature 1, top-p 0.9", 1.0, 0, 0.9),
    ("temperature 1.5, top-p 0.9", 1.5, 0, 0.9),
    ("its defaults: 0.7, top-k 20, top-p 0.8", 0.7, 20, 0.8),
]

M32 = 0xFFFFFFFF


def rng(seed):
    """mulberry32: a small seeded generator. The same seed gives the same rolls."""
    a = seed & M32

    def roll():
        nonlocal a
        a = (a + 0x6D2B79F5) & M32
        t = a
        t = ((t ^ (t >> 15)) * (t | 1)) & M32
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & M32)) & M32
        return ((t ^ (t >> 14)) & M32) / 4294967296

    return roll


def chances(logits, temperature):
    """Softmax of the scores divided by the temperature."""
    w = np.exp((logits - logits.max()) / temperature)
    return w / np.cumsum(w)[-1]


def kept(p, top_k, top_p):
    """The tokens a setting keeps, most likely first; None for all of them."""
    if top_k <= 0 and top_p >= 1:
        return None
    order = np.lexsort((np.arange(len(p)), -p))  # most likely first, ties by token id
    if top_k > 0:
        order = order[:top_k]
    if top_p < 1:
        # the smallest set from the top whose chances reach top_p (of what top-k left)
        cs = np.cumsum(p[order])
        n = int(np.searchsorted(cs, top_p * cs[-1], side="left")) + 1
        order = order[: max(1, n)]
    return order


def draw(logits, setting, roll):
    """One token: walk up the kept tokens in token-id order until the roll is passed."""
    _, temperature, top_k, top_p = setting
    if temperature == 0:
        return int(np.argmax(logits))
    p = chances(logits, temperature)
    ids = kept(p, top_k, top_p)
    u = roll()
    if ids is None:
        c = np.cumsum(p)
        return int(min(np.searchsorted(c, u, side="right"), len(p) - 1))
    ids = np.sort(ids)
    c = np.cumsum(p[ids] / p[ids].sum())
    return int(ids[min(np.searchsorted(c, u, side="right"), len(ids) - 1)])


torch.set_grad_enabled(False)
tok = AutoTokenizer.from_pretrained(MODEL)
model = AutoModelForCausalLM.from_pretrained(MODEL, dtype=torch.float32).eval()
STOPS = {tok.convert_tokens_to_ids("<|im_end|>"), tok.convert_tokens_to_ids("<|endoftext|>")}
END = tok.convert_tokens_to_ids("<|im_end|>")

prompt = tok.apply_chat_template([{"role": "user", "content": QUESTION}], tokenize=False, add_generation_prompt=True)
ids = tok(prompt, return_tensors="pt").input_ids

# 1. The first token of the answer: the model's own chances, and what each setting keeps.
first = model(ids).logits[0, -1].double().numpy()
print(QUESTION)
for t in (0.7, 1.0, 1.5):
    p = chances(first, t)
    top = np.argsort(-p)[:6]
    shown = ", ".join(f"{tok.decode([int(k)])!r} {100 * p[k]:.1f}%" for k in top)
    print(f"  temperature {t}: {shown}; top-p 0.9 keeps {len(kept(p, 0, 0.9)):,} of {len(p):,} tokens")
print(f"  its defaults keep {len(kept(chances(first, 0.7), 20, 0.8))} tokens here")


# 2. RUNS answers at each setting. Every run has its own generator, seeded with its number.
def answers(setting, runs=RUNS, batch=25):
    out = []
    for start in range(0, runs, batch):
        seeds = list(range(start, min(runs, start + batch)))
        rolls = [rng(s) for s in seeds]
        rows = [[] for _ in seeds]
        done = [False] * len(seeds)
        cur = ids.repeat(len(seeds), 1)
        past = None
        for _ in range(MAX_TOKENS):
            o = model(input_ids=cur, past_key_values=past, use_cache=True)
            past = o.past_key_values
            logits = o.logits[:, -1].double().numpy()
            picks = []
            for b in range(len(seeds)):
                if done[b]:
                    picks.append(END)
                    continue
                k = draw(logits[b], setting, rolls[b])
                picks.append(k)
                if k in STOPS:
                    done[b] = True
                else:
                    rows[b].append(k)
            if all(done):
                break
            cur = torch.tensor(picks).unsqueeze(1)
        out += [tok.decode(r).strip().rstrip(".!") for r in rows]
    return out


for setting in SETTINGS:
    got = answers(setting)
    counts = {}
    for a in got:
        counts[a] = counts.get(a, 0) + 1
    ranked = sorted(counts.items(), key=lambda x: (-x[1], x[0]))
    shown = "; ".join(f"{a[:30]!r} ×{n}" for a, n in ranked[:6])
    print(f"\n{setting[0]}: {len(counts)} different answers in {RUNS}")
    print(f"  {shown}{' …' if len(ranked) > 6 else ''}")
