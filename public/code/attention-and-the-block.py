# Attention and the transformer block: the model from AI in Five, chapter 11
# of the AI engineer track, in NumPy, forward and backward written out.
# A small GPT reads Alice in Wonderland a letter at a time: every letter
# looks back at the ones before it (attention), thinks about itself alone
# (a small net), and each result is added back onto its running numbers.
#
#   pip install numpy
#   python attention-and-the-block.py                 # window 32, whole block
#   python attention-and-the-block.py 8               # window 8
#   python attention-and-the-block.py 32 attn         # take attention out
#   (parts: pos, attn, mlp, residual, norm)
#
# The page trains each setting from three seeds in JavaScript, with its own
# random numbers, and scores 2,000 sampled letters of the last tenth; this
# trains one seed and scores 20,000. Your numbers will differ a little. The
# shape will not.

import math, os, re, sys, time, urllib.request
import numpy as np

T = int(sys.argv[1]) if len(sys.argv) > 1 else 32       # letters it can see
OFF = set(sys.argv[2:])                                  # parts taken out
D, HEADS, LAYERS = 32, 4, 2
STEPS, TOKENS, RATE, WARMUP = 6000, 512, 0.01, 100
HD = D // HEADS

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
split = int(len(data) * 0.9)                             # the last tenth is never trained on

# 2. The knobs, initialised as in nanoGPT.
rng = np.random.default_rng(1)
def w(*shape, std=0.02): return rng.normal(0, std, shape)
P = {"tok": w(V, D), "pos": w(T, D), "lnfg": np.ones(D), "lnfb": np.zeros(D),
     "Wout": w(D, V), "bout": np.zeros(V)}
for l in range(LAYERS):
    P.update({f"ln1g{l}": np.ones(D), f"ln1b{l}": np.zeros(D), f"ln2g{l}": np.ones(D), f"ln2b{l}": np.zeros(D),
              f"Wq{l}": w(D, D), f"Wk{l}": w(D, D), f"Wv{l}": w(D, D), f"Wo{l}": w(D, D, std=0.02 / math.sqrt(2 * LAYERS)),
              f"W1{l}": w(D, 4 * D), f"b1{l}": np.zeros(4 * D), f"W2{l}": w(4 * D, D, std=0.02 / math.sqrt(2 * LAYERS)),
              f"b2{l}": np.zeros(D)})
on = lambda part: part not in OFF
mask = np.triu(np.full((T, T), -np.inf), 1)              # a letter cannot look ahead

def ln(x, g, b):
    if not on("norm"): return x, None
    mu = x.mean(-1, keepdims=True)
    rs = 1 / np.sqrt(x.var(-1, keepdims=True) + 1e-5)
    xh = (x - mu) * rs
    return xh * g + b, (xh, rs, g)

def ln_back(dout, cache, name, G):
    if cache is None: return dout
    xh, rs, g = cache
    G[name % "g"] += (dout * xh).sum((0, 1)); G[name % "b"] += dout.sum((0, 1))
    dxh = dout * g
    return rs * (dxh - dxh.mean(-1, keepdims=True) - xh * (dxh * xh).mean(-1, keepdims=True))

C = math.sqrt(2 / math.pi)
def gelu(u): return 0.5 * u * (1 + np.tanh(C * (u + 0.044715 * u ** 3)))
def gelu_back(u):
    th = np.tanh(C * (u + 0.044715 * u ** 3))
    return 0.5 * (1 + th) + 0.5 * u * (1 - th ** 2) * C * (1 + 3 * 0.044715 * u ** 2)

# 3. The forward pass: B windows of L letters in, a bet on every next letter out.
def forward(ids):
    B, L = ids.shape
    x = P["tok"][ids] + (P["pos"][:L] if on("pos") else 0)
    caches = []
    for l in range(LAYERS):
        c = {"x": x}
        if on("attn"):
            h, c["ln1"] = ln(x, P[f"ln1g{l}"], P[f"ln1b{l}"]); c["h1"] = h
            split_heads = lambda m: m.reshape(B, L, HEADS, HD).transpose(0, 2, 1, 3)
            q, k, v = (split_heads(h @ P[f"W{n}{l}"]) for n in "qkv")
            s = q @ k.transpose(0, 1, 3, 2) / math.sqrt(HD) + mask[:L, :L]
            a = np.exp(s - s.max(-1, keepdims=True)); a /= a.sum(-1, keepdims=True)
            y = (a @ v).transpose(0, 2, 1, 3).reshape(B, L, D)
            c.update(q=q, k=k, v=v, a=a, y=y)
            x = (x if on("residual") else 0) + y @ P[f"Wo{l}"]
        c["x1"] = x
        if on("mlp"):
            h, c["ln2"] = ln(x, P[f"ln2g{l}"], P[f"ln2b{l}"]); c["h2"] = h
            u = h @ P[f"W1{l}"] + P[f"b1{l}"]; c["u"] = u; c["g"] = gelu(u)
            x = (x if on("residual") else 0) + c["g"] @ P[f"W2{l}"] + P[f"b2{l}"]
        caches.append(c)
    hf, cf = ln(x, P["lnfg"], P["lnfb"])
    logits = hf @ P["Wout"] + P["bout"]
    p = np.exp(logits - logits.max(-1, keepdims=True)); p /= p.sum(-1, keepdims=True)
    return p, (ids, caches, hf, cf)

# 4. The backward pass: the chain rule, block by block, from the bets to the letters.
def backward(p, targets, cache):
    ids, caches, hf, cf = cache
    B, L = ids.shape
    G = {k: np.zeros_like(v) for k, v in P.items()}
    dl = p.copy(); dl[np.arange(B)[:, None], np.arange(L), targets] -= 1; dl /= B * L
    G["bout"] = dl.sum((0, 1)); G["Wout"] = np.einsum("bld,blv->dv", hf, dl)
    dx = ln_back(dl @ P["Wout"].T, cf, "lnf%s", G)
    for l in reversed(range(LAYERS)):
        c = caches[l]
        if on("mlp"):
            G[f"b2{l}"] += dx.sum((0, 1)); G[f"W2{l}"] += np.einsum("blj,bld->jd", c["g"], dx)
            du = (dx @ P[f"W2{l}"].T) * gelu_back(c["u"])
            G[f"b1{l}"] += du.sum((0, 1)); G[f"W1{l}"] += np.einsum("bld,blj->dj", c["h2"], du)
            dx = (dx if on("residual") else 0) + ln_back(du @ P[f"W1{l}"].T, c["ln2"], f"ln2%s{l}", G)
        if on("attn"):
            G[f"Wo{l}"] += np.einsum("bld,ble->de", c["y"], dx)
            dy = (dx @ P[f"Wo{l}"].T).reshape(B, L, HEADS, HD).transpose(0, 2, 1, 3)
            a, q, k, v = c["a"], c["q"], c["k"], c["v"]
            dv = a.transpose(0, 1, 3, 2) @ dy
            da = dy @ v.transpose(0, 1, 3, 2)
            ds = a * (da - (da * a).sum(-1, keepdims=True)) / math.sqrt(HD)
            dq, dk = ds @ k, ds.transpose(0, 1, 3, 2) @ q
            merge = lambda m: m.transpose(0, 2, 1, 3).reshape(B, L, D)
            dh = 0
            for n, dm in zip("qkv", (dq, dk, dv)):
                G[f"W{n}{l}"] += np.einsum("bld,ble->de", c["h1"], merge(dm))
                dh = dh + merge(dm) @ P[f"W{n}{l}"].T
            dx = (dx if on("residual") else 0) + ln_back(dh, c["ln1"], f"ln1%s{l}", G)
    np.add.at(G["tok"], ids, dx)
    if on("pos"): G["pos"][:L] += dx.sum(0)
    return G

# 5. Training: Adam, a short warm-up, then the rate eases to a tenth.
M = {k: np.zeros_like(v) for k, v in P.items()}
S = {k: np.zeros_like(v) for k, v in P.items()}
B = max(1, round(TOKENS / T))
start = time.time()
for step in range(STEPS):
    s0 = rng.integers(0, split - T - 1, B)
    ids = data[s0[:, None] + np.arange(T)]
    p, cache = forward(ids)
    G = backward(p, data[s0[:, None] + np.arange(T) + 1], cache)
    lr = RATE * min(1, (step + 1) / WARMUP) * (0.1 + 0.9 * (1 + math.cos(math.pi * step / STEPS)) / 2)
    for k in P:
        M[k] = 0.9 * M[k] + 0.1 * G[k]; S[k] = 0.99 * S[k] + 0.01 * G[k] ** 2
        P[k] -= lr * (M[k] / (1 - 0.9 ** (step + 1))) / (np.sqrt(S[k] / (1 - 0.99 ** (step + 1))) + 1e-8)
    if step % 1000 == 0: print(f"step {step:5d}  {time.time() - start:4.0f}s")

# 6. Score new pages: how surprised it is by each real next letter.
def surprise(at):
    out = []
    for i in range(0, len(at), 500):
        group = at[i:i + 500]
        p, _ = forward(data[group[:, None] - T + np.arange(T)])
        out.append(-np.log(p[np.arange(len(group)), -1, data[group]]))
    return np.concatenate(out).mean()

held = np.random.default_rng(2).integers(split, len(data), 20000)
print(f"window {T}, without {sorted(OFF) or 'nothing'}: {surprise(held):.3f} nats on new pages "
      f"(guessing blind: {math.log(V):.3f})")
