# Embeddings and context: the net from AI in Five, chapter 9 of the AI
# engineer track, in NumPy. Each character gets a row of numbers in a lookup
# table, the net reads the last few characters' rows, and training nudges the
# rows like every other knob. Then: which characters ended up alike?
#
#   pip install numpy
#   python embeddings-and-context.py
#
# The page trains each setting from three seeds in JavaScript and scores 2,000
# sampled letters of the last tenth; this trains one seed and scores all of it,
# so your numbers will differ a little. The shape will not.

import math, os, re, urllib.request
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
ix = {c: i for i, c in enumerate(chars)}
data = np.array([ix[c] for c in text])
split = int(len(data) * 0.9)              # the last tenth is never trained on
print(f"{V} characters; blind guessing scores {math.log(V):.3f}")

HIDDEN, BATCH, STEPS, RATE = 128, 32, 6000, 0.01


def windows(lo, hi, back):
    """Every position in [lo, hi) with its `back` letters in front."""
    pos = np.arange(max(lo, back), hi)
    return np.stack([data[pos - back + j] for j in range(back)], 1), data[pos]


def train(size, back, seed=1):
    """The net: lookup table C, one hidden layer of tanh neurons, softmax out."""
    rng = np.random.default_rng(seed)
    C = rng.standard_normal((V, size))                          # the lookup table
    W1 = rng.standard_normal((back * size, HIDDEN)) * (5 / 3) / math.sqrt(back * size)
    b1 = rng.standard_normal(HIDDEN) * 0.01
    W2 = rng.standard_normal((HIDDEN, V)) * 0.01
    b2 = np.zeros(V)
    knobs = [C, W1, b1, W2, b2]
    m = [np.zeros_like(k) for k in knobs]                       # Adam's averages
    v = [np.zeros_like(k) for k in knobs]
    X, Y = windows(0, split, back)
    for t in range(1, STEPS + 1):
        lr = RATE * (0.1 + 0.9 * (1 + math.cos(math.pi * t / STEPS)) / 2)
        b = rng.integers(0, len(X), BATCH)
        x, y = X[b], Y[b]
        e = C[x].reshape(BATCH, -1)                             # look up, side by side
        h = np.tanh(e @ W1 + b1)
        logits = h @ W2 + b2
        p = np.exp(logits - logits.max(1, keepdims=True))
        p /= p.sum(1, keepdims=True)
        d = p.copy()
        d[np.arange(BATCH), y] -= 1                             # blame on each score
        d /= BATCH
        dW2, db2 = h.T @ d, d.sum(0)
        dh = (d @ W2.T) * (1 - h * h)
        dW1, db1 = e.T @ dh, dh.sum(0)
        de = (dh @ W1.T).reshape(BATCH, back, size)
        dC = np.zeros_like(C)
        np.add.at(dC, x, de)                                    # blame flows into the rows
        for i, (k, g) in enumerate(zip(knobs, [dC, dW1, db1, dW2, db2])):
            m[i] = 0.9 * m[i] + 0.1 * g
            v[i] = 0.999 * v[i] + 0.001 * g * g
            k -= lr * (m[i] / (1 - 0.9 ** t)) / (np.sqrt(v[i] / (1 - 0.999 ** t)) + 1e-8)

    def score(lo, hi):
        Xs, Ys = windows(lo, hi, back)
        h = np.tanh(C[Xs].reshape(len(Xs), -1) @ W1 + b1)
        logits = h @ W2 + b2
        logits -= logits.max(1, keepdims=True)
        logp = logits - np.log(np.exp(logits).sum(1, keepdims=True))
        return -logp[np.arange(len(Ys)), Ys].mean()

    return C, score(split - 20000, split), score(split, len(data))


def chance(loss):
    return f"{100 * math.exp(-loss):.1f}%"


# 2. Mission 1: numbers per character, reading 5 back.
for size in [1, 2, 5, 10, 20]:
    _, practice, new = train(size, 5)
    print(f"{size:>2} numbers each: {chance(practice)} on pages it trained on, {chance(new)} on new pages")

# 3. Mission 2: letters back, 10 numbers each.
for back in [1, 3, 5, 8, 16]:
    _, practice, new = train(10, back)
    print(f"{back:>2} back: {chance(practice)} trained on, {chance(new)} new")

# 4. Mission 3: which characters got alike numbers? Cosine: 1 same way, 0 unrelated.
C, _, _ = train(10, 5)
unit = C / np.linalg.norm(C, axis=1, keepdims=True)
cos = unit @ unit.T
for a, b in [" -", " e", " .", "?!", "th"]:
    print(f"{a!r} and {b!r}: {cos[ix[a], ix[b]]:+.2f}")
for c in " ?":
    near = [chars[j] for j in np.argsort(-cos[ix[c]]) if j != ix[c]][:3]
    print(f'nearest to "{c}":', " ".join(repr(n) for n in near))
