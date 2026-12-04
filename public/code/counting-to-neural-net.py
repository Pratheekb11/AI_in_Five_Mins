# From counting to a neural net: the models from AI in Five, chapter 8 of the
# AI engineer track, in NumPy. A count table, its fatal zero, tables that read
# more letters back, and a one-layer net that learns the pair table by itself.
#
#   pip install numpy
#   python counting-to-neural-net.py
#
# The page scores 2,000 sampled letters of the last tenth; this scores all of
# it, so your numbers will differ a little. The shape will not.

import math, os, re, urllib.request
from collections import Counter, defaultdict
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
split = int(len(text) * 0.9)               # the last tenth is never counted
train, held = text[:split], text[split:]
print(f"{V} characters; blind guessing scores {math.log(V):.3f}")

# 2. Count what followed every lead-in of n letters.
def count(n):
    table = defaultdict(Counter)
    for i in range(n, len(train)):
        table[train[i - n:i]][train[i]] += 1
    return table

def score(table, n, k, txt):
    """Mean surprise (loss) in nats. Infinite if it bet 0% on what came."""
    total = 0.0
    for i in range(n, len(txt)):
        row = table.get(txt[i - n:i], Counter())
        p = (row[txt[i]] + k) / (sum(row.values()) + k * V)
        if p == 0:
            return math.inf
        total -= math.log(p)
    return total / (len(txt) - n)

pairs = count(1)
print("after 't':", pairs["t"].most_common(4))

# 3. Mission 1: fake counts. Zero is infinite; a pinch is best; a lot drowns it.
for k in [0, 0.01, 0.1, 1, 10, 100, 1000]:
    print(f"fake counts {k:>6}: new pages {score(pairs, 1, k, held):.3f}")

# 4. Mission 2: more letters back. Counted pages keep improving; new pages peak.
tables = [count(n) for n in range(6)]
for n, t in enumerate(tables):
    print(f"{n} letters back: counted pages {score(t, n, 0.1, train):.3f}, "
          f"new pages {score(t, n, 0.1, held):.3f}")

# 5. Mission 3: only the letters whose 5-letter lead-in was never counted.
#    The 5-letter table can only bet evenly; the 3-letter table still knows
#    something. (The 5-letter net is chapter 7's script.)
def bet(t, n, i, k=0.1):
    row = t.get(held[i - n:i], Counter())
    return (row[held[i]] + k) / (sum(row.values()) + k * V)
never = [i for i in range(5, len(held)) if held[i - 5:i] not in tables[5]]
for n in (5, 3):
    loss = -sum(math.log(bet(tables[n], n, i)) for i in never) / len(never)
    print(f"never-counted lead-ins ({len(never)} letters), {n}-letter table: {loss:.3f}")

# 6. The same pair table, learned. One knob per pair, every knob at zero, so
#    the first bets are even. Full-batch gradient descent on the mean loss.
ix = {c: i for i, c in enumerate(chars)}
C = np.zeros((V, V))
for a, b in zip(train, train[1:]):
    C[ix[a], ix[b]] += 1
W = np.zeros((V, V))                       # the knobs
N = C.sum()
for step in range(2001):
    logits = W - W.max(axis=1, keepdims=True)
    P = np.exp(logits) / np.exp(logits).sum(axis=1, keepdims=True)   # softmax
    if step in (0, 10, 100, 2000):
        loss = -(C * np.log(P)).sum() / N
        print(f"net, {step:>4} nudges: loss on counted pairs {loss:.3f}")
    grad = (C.sum(axis=1, keepdims=True) * P - C) / N   # N_a times bet, minus count
    W -= 50 * grad

new = -np.mean([np.log(P[ix[a], ix[b]]) for a, b in zip(held, held[1:])])
print(f"net on new pages: {new:.3f} (the table with 0.1 fake counts: {score(pairs, 1, 0.1, held):.3f})")
shares = C / C.sum(axis=1, keepdims=True)
print("largest gap between the net's bets and the counts:", round(float(np.abs(P - shares).max()), 3))
