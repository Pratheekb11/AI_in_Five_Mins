# Fine-tuning: the same loop, starting warm. From AI in Five, chapter 15 of the
# AI engineer track. Chapter 1's model, in NumPy: train it on Alice, then go on
# training it on a cookery book, scoring held-back pages of BOTH books.
#
#   pip install numpy
#   python fine-tuning.py              # under a minute on one CPU core
#   python fine-tuning.py --pages 4    # only 4 pages of recipes
#   python fine-tuning.py --pages 4 --rate 0.01  # smaller nudges: no harm done
#
# Your numbers will differ a little from the page's (different random dice, one
# seed instead of five); the shape will not.

import argparse, os, re, urllib.request
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("--pages", type=int, default=0, help="pages of recipes to train on, 2,000 characters each; 0 is all")
ap.add_argument("--rate", type=float, default=0.1, help="learning rate of the fine-tune")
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
if args.pages:
    at = np.random.default_rng(args.seed + 9).integers(len(new_train) - args.pages * 2000)
    new_train = new_train[at:at + args.pages * 2000]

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

# 3. One loop, used for every run. Fine-tuning is this loop started from
#    trained weights instead of random ones, on new text. One more difference
#    here: the rate stays put, where chapter 1 cut it for the last 5,000 steps.
def train(w, text, steps, rate, rng, keep=None, share=0.0, report=()):
    w = [a.copy() for a in w]
    for step in range(steps + 1):
        if step in report:
            print(f"  step {step:6d}   recipes {loss(w, new_test):.2f}   alice {loss(w, old_test):.2f}")
        if step == steps:
            return w
        pos = rng.integers(C, len(text), B)
        ctx, y = text[pos[:, None] - C + np.arange(C)], text[pos]
        if share:                                                       # rehearsal: some of the batch is old text
            old = rng.random(B) < share
            q = rng.integers(C, len(keep), B)
            ctx = np.where(old[:, None], keep[q[:, None] - C + np.arange(C)], ctx)
            y = np.where(old, keep[q], y)
        x, h, p = forward(w, ctx)
        p[np.arange(B), y] -= 1
        p /= B
        dpre = (p @ w[3].T) * (1 - h ** 2)
        dEmb = np.zeros_like(w[0])
        np.add.at(dEmb, ctx, (dpre @ w[1].T).reshape(B, C, E))
        lr = rate(step) if callable(rate) else rate
        for a, g in zip(w, (dEmb, x.T @ dpre, dpre.sum(0), h.T @ p, p.sum(0))):
            a -= lr * g

def write(w, n=140):
    rng, ctx, out = np.random.default_rng(7), [chars.index(" ")] * C, ""
    for _ in range(n):
        k = rng.choice(V, p=forward(w, np.array([ctx]))[2][0])
        out, ctx = out + chars[k], ctx[1:] + [k]
    return out

# 4. Chapter 1: Alice, from random weights.
init = fresh(np.random.default_rng(args.seed))
warm = train(init, old_train, 20000, lambda s: 0.1 if s < 15000 else 0.01, np.random.default_rng(args.seed + 1))
print(f"trained on Alice: recipes {loss(warm, new_test):.2f}, alice {loss(warm, old_test):.2f}")
print("  it writes:", write(warm))

# 5. Go on with recipes. The three runs see their recipes in the same order of dice.
report = [s for s in (0, 100, 500, 2000, args.steps) if s <= args.steps]
go = lambda w, **kw: train(w, new_train, args.steps, args.rate, np.random.default_rng(args.seed + 2), report=report, **kw)
print(f"\nfrom Alice: the trained model, on {len(new_train):,} characters of recipes, rate {args.rate}")
tuned = go(warm)
print("  it writes:", write(tuned))
print("\nfrom nothing: the same model before it ever saw Alice")
go(init)
print("\nfrom Alice, with a quarter of every batch drawn from Alice")
go(warm, keep=old_train, share=0.25)
