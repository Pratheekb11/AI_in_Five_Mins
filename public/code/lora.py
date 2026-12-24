# LoRA: train a sliver. From AI in Five, chapter 16 of the AI engineer track.
# Chapter 15's fine-tune (chapter 1's Alice model, trained on into a cookery
# book), done two ways: every weight moving, and every weight frozen with a
# small low-rank change learned beside the two big tables.
#
#   pip install numpy
#   python lora.py                       # under a minute on one CPU core
#   python lora.py --rank 1              # the thinnest change there is
#   python lora.py --rank 50 --rate 0.1  # no limit left: more numbers than the tables it changes
#
# Your numbers will differ a little from the page's (different random dice, one
# seed instead of five); the shape will not.

import argparse, os, re, urllib.request
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("--rank", type=int, default=8)
ap.add_argument("--rate", type=float, default=0.1, help="learning rate of the adapter")
ap.add_argument("--full-rate", type=float, default=0.1, help="learning rate of the full fine-tune")
ap.add_argument("--steps", type=int, default=20000)
ap.add_argument("--seed", type=int, default=0)
args = ap.parse_args()

# 1. Two books, cleaned the same way: 36 characters, no capitals or digits.
def fetch(name, url):
    if not os.path.exists(name):
        try:
            urllib.request.urlretrieve(url, name)
        except OSError:
            raise SystemExit(f"Could not download it. Save {url} as {name} next to this script.")
    return open(name, encoding="utf-8").read().replace("\r", "")

def tidy(raw):
    raw = re.sub(r"[‘’]", "'", re.sub(r"[“”]", '"', raw.lower()))
    return re.sub(r" +", " ", re.sub(r"[^a-z .,'!?;:\-\"]", "", re.sub(r"\s+", " ", raw))).strip()

raw = fetch("alice.txt", "https://www.gutenberg.org/files/11/11-0.txt")
alice = tidy(raw[raw.index("*** START"):raw.index("*** END")].split("\n", 1)[1])
raw = fetch("cookery.txt", "https://www.gutenberg.org/cache/epub/22114/pg22114.txt")
start = raw.index("No. 1. BOILED BEEF.")
recipes = [tidy(r) for r in re.split(r"(?m)^No\. \d+\. ", raw[start:raw.index("\nINDEX.\n", start)])[1:]]

chars = sorted(set(alice))
V = len(chars)
ids = lambda text: np.array([chars.index(c) for c in text])
data = ids(alice)
split = int(len(data) * 0.9)
old_train, old_test = data[:split], data[split:]                        # Alice's last tenth is held back
part = lambda keep: ids(" ".join(r for i, r in enumerate(recipes) if keep(i % 10)))
new_train, new_test = part(lambda k: k < 8), part(lambda k: k == 9)      # so is one recipe in ten

# 2. Chapter 1's model: see 5 characters, guess the 6th. 11,532 weights.
C, E, H, B = 5, 10, 128, 32

def fresh(rng):
    return [rng.standard_normal((V, E)), rng.standard_normal((C * E, H)) * (5 / 3) / np.sqrt(C * E),
            np.zeros(H), rng.standard_normal((H, V)) * 0.01, np.zeros(V)]

def forward(w, ctx):
    Emb, W1, b1, W2, b2 = w
    x = Emb[ctx].reshape(len(ctx), C * E)
    h = np.tanh(x @ W1 + b1)
    logits = h @ W2 + b2
    p = np.exp(logits - logits.max(1, keepdims=True))
    return x, h, p / p.sum(1, keepdims=True)

def loss(w, text):
    pos = np.arange(C, len(text))
    p = forward(w, text[pos[:, None] - C + np.arange(C)])[2]
    return -np.log(p[np.arange(len(pos)), text[pos]]).mean()

def gradients(w, text, rng):
    pos = rng.integers(C, len(text), B)
    ctx = text[pos[:, None] - C + np.arange(C)]
    x, h, p = forward(w, ctx)
    p[np.arange(B), text[pos]] -= 1
    p /= B
    dpre = (p @ w[3].T) * (1 - h ** 2)
    dEmb = np.zeros_like(w[0])
    np.add.at(dEmb, ctx, (dpre @ w[1].T).reshape(B, C, E))
    return [dEmb, x.T @ dpre, dpre.sum(0), h.T @ p, p.sum(0)]

# 3. Full fine-tuning: every weight moves.
def full(w, text, steps, rate, rng):
    w = [a.copy() for a in w]
    for step in range(steps):
        lr = rate(step) if callable(rate) else rate
        for a, g in zip(w, gradients(w, text, rng)):
            a -= lr * g
    return w

# 4. LoRA. Tables 1 and 3 of the list are the big ones. Each stays frozen; its
#    change is A @ B, with A inputs x rank (small random numbers) and B rank x
#    outputs (zeros, so the change starts at nothing). Papers write it B·A,
#    because they put the input on the right.
def lora(w, text, steps, rate, rank, rng):
    big = (1, 3)
    A, B_ = {}, {}
    for t in big:
        a, b = w[t].shape
        r = min(rank, a, b)
        A[t], B_[t] = rng.uniform(-1, 1, (a, r)) / np.sqrt(a), np.zeros((r, b))
    for _ in range(steps):
        on = [a + A[t] @ B_[t] if t in big else a for t, a in enumerate(w)]
        g = gradients(on, text, rng)
        for t in big:                                                   # the chain rule, from the whole table's gradient
            dA, dB = g[t] @ B_[t].T, A[t].T @ g[t]
            A[t] -= rate * dA
            B_[t] -= rate * dB
    return A, B_

plug = lambda w, ad: [a + ad[0][t] @ ad[1][t] if t in ad[0] else a for t, a in enumerate(w)]
show = lambda name, w: print(f"{name:28s} recipes {loss(w, new_test):.2f}   alice {loss(w, old_test):.2f}")

# 5. Chapter 1: Alice, from random weights.
base = full(fresh(np.random.default_rng(args.seed)), old_train, 20000, lambda s: 0.1 if s < 15000 else 0.01, np.random.default_rng(args.seed + 1))
kept = [a.copy() for a in base]
n = sum(a.size for a in base)
show("the Alice model", base)

# 6. Both ways, on the recipes.
tuned = full(base, new_train, args.steps, args.full_rate, np.random.default_rng(args.seed + 2))
show(f"full, {n:,} trained", tuned)
ad = lora(base, new_train, args.steps, args.rate, args.rank, np.random.default_rng(args.seed + 2))
size = sum(x.size for d in ad for x in d.values())
show(f"rank {args.rank}, {size:,} trained", plug(base, ad))
print(f"the two tables hold {base[1].size + base[3].size:,} weights; the adapter is {100 * size / (base[1].size + base[3].size):.0f}% of that")

# 7. Adapter off: is the Alice model still there? Merged and subtracted again?
print("adapter off, Alice model back bit for bit:", all(np.array_equal(a, b) for a, b in zip(base, kept)))
change = ad[0][3] @ ad[1][3]
back = base[3] + change - change
print(f"merged into the last table, then subtracted: {(back != base[3]).mean():.0%} of its weights come back slightly off")

# 8. How low-rank was the full fine-tune's own change to the two tables?
parts = {t: np.linalg.svd(tuned[t] - base[t], full_matrices=False) for t in (1, 3)}
print("the full tune's change to the two tables, cut to its strongest patterns:")
for r in (1, 4, 16, 50):
    cut = [a + (parts[t][0][:, :r] * parts[t][1][:r]) @ parts[t][2][:r] if t in parts else a for t, a in enumerate(base)]
    held = [f"{(s[:r] ** 2).sum() / (s ** 2).sum():.0%}" for _, s, _ in parts.values()]
    print(f"  top {r:2d}: {held[0]} and {held[1]} of the squared change, recipes {loss(cut, new_test):.2f}")
