# Watch a model learn to write: the model from AI in Five, chapter 1 of the
# AI engineer track, in about 60 lines of NumPy. No deep learning library, so
# every step of the learning is in front of you.
#
#   pip install numpy
#   python learn-to-write.py
#
# Your numbers will differ a little from the page's (different random dice),
# the shape will not. Then change learning_rate to 0.001, or to 5, and run it
# again. Or train on text[:2000] only and watch "new text" turn back up.

import os, re, urllib.request
import numpy as np

# 1. The text: Alice in Wonderland, lower-cased, a 36-character alphabet.
if not os.path.exists("alice.txt"):
    try:
        urllib.request.urlretrieve("https://www.gutenberg.org/files/11/11-0.txt", "alice.txt")
    except OSError:
        raise SystemExit("Could not download the book. Save the Plain Text UTF-8 file from "
                         "https://www.gutenberg.org/ebooks/11 as alice.txt next to this script.")
raw = open("alice.txt", encoding="utf-8").read()
raw = raw[raw.index("*** START"):raw.index("*** END")].split("\n", 1)[1].lower()
raw = raw.replace("‘", "'").replace("’", "'").replace("“", '"').replace("”", '"')
text = re.sub(r" +", " ", re.sub(r"[^a-z .,'!?;:\-\"]", "", re.sub(r"\s+", " ", raw))).strip()
chars = sorted(set(text))
V = len(chars)
data = np.array([chars.index(c) for c in text])
split = int(len(data) * 0.9)              # the last tenth is never trained on

# 2. The model: see 5 characters, guess the 6th. 11,532 knobs.
C, E, H = 5, 10, 128                      # context, numbers per character, neurons
rng = np.random.default_rng(0)
Emb = rng.standard_normal((V, E))
W1 = rng.standard_normal((C * E, H)) * (5 / 3) / np.sqrt(C * E)
b1 = np.zeros(H)
W2 = rng.standard_normal((H, V)) * 0.01   # nearly silent: starts at guessing blind
b2 = np.zeros(V)

def forward(pos):
    ctx = data[pos[:, None] - C + np.arange(C)]            # (B, 5) character ids
    x = Emb[ctx].reshape(len(pos), C * E)                  # look up, flatten
    h = np.tanh(x @ W1 + b1)                               # hidden layer
    logits = h @ W2 + b2                                   # one score per character
    p = np.exp(logits - logits.max(1, keepdims=True))
    return ctx, x, h, p / p.sum(1, keepdims=True)          # softmax: probabilities

def loss(lo, hi, n=2000):
    pos = np.random.default_rng(1).integers(lo + C, hi, n)
    p = forward(pos)[3]
    return -np.log(p[np.arange(n), data[pos]]).mean()     # mean surprise, in nats

print(f"guessing blind: {np.log(V):.3f}")

# 3. The loop: guess, measure how wrong, nudge every knob a little downhill.
learning_rate, B = 0.1, 32
for step in range(4001):
    if step % 500 == 0:
        print(f"step {step:5d}  practice {loss(0, split):.3f}  new text {loss(split, len(data)):.3f}")
    pos = rng.integers(C, split, B)                        # 32 random places in the book
    ctx, x, h, p = forward(pos)
    dlogits = p.copy()
    dlogits[np.arange(B), data[pos]] -= 1                  # softmax + cross-entropy: p - 1
    dlogits /= B
    dW2, db2 = h.T @ dlogits, dlogits.sum(0)
    dpre = (dlogits @ W2.T) * (1 - h ** 2)                 # back through tanh
    dW1, db1 = x.T @ dpre, dpre.sum(0)
    dx = (dpre @ W1.T).reshape(B, C, E)
    dEmb = np.zeros_like(Emb)
    np.add.at(dEmb, ctx, dx)                               # back into the lookup table
    for w, g in ((Emb, dEmb), (W1, dW1), (b1, db1), (W2, dW2), (b2, db2)):
        w -= learning_rate * g                             # the nudge

# 4. Let it write.
ctx, out = [chars.index(" ")] * C, ""
for _ in range(200):
    logits = np.tanh(Emb[ctx].reshape(1, -1) @ W1 + b1) @ W2 + b2
    p = np.exp(logits - logits.max()); p /= p.sum()
    nxt = rng.choice(V, p=p[0])
    out += chars[nxt]
    ctx = ctx[1:] + [nxt]
print(out)
