# Quantisation: fewer bits. From AI in Five, chapter 17 of the AI engineer track.
# Takes a real language model (DistilGPT-2, 82 million weights), rounds the
# tables in its blocks to fewer bits, and measures what each way of rounding
# does to the weights, to the memory and to the loss.
#
#   pip install numpy tokenizers
#   python quantise.py              # about a minute on one CPU core, after a 353 MB download
#   python quantise.py --bits 3     # one bit fewer
#   python quantise.py --group 256  # fewer rulers
#
# The rounding is simulated: each weight moves to its nearest allowed value and
# the sums are then done in 32 bits. That shows what is lost, not how fast it runs.

import argparse, json, os, re, urllib.request
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("--bits", type=int, default=4)
ap.add_argument("--group", type=int, default=64, help="weights that share one ruler")
ap.add_argument("--chunks", type=int, default=8, help="chunks of 256 tokens of Alice to score")
args = ap.parse_args()
if args.group < 1 or 768 % args.group:
    ap.error("--group must divide 768, the shortest row of weights in the model: 16, 32, 64, 128 or 256, say")
if not 2 <= args.bits <= 8:
    ap.error("--bits: 2 to 8")
if not 1 <= args.chunks <= 24:
    ap.error("--chunks: 1 to 24")

def fetch(name, url):
    if not os.path.exists(name):
        print("downloading", name, flush=True)
        try:
            urllib.request.urlretrieve(url, name + ".part")
        except OSError:
            raise SystemExit(f"Could not download it. Save {url} as {name} next to this script.")
        os.replace(name + ".part", name)
    return name

HUB = "https://huggingface.co/distilbert/distilgpt2/resolve/main/"
model = fetch("distilgpt2.safetensors", HUB + "model.safetensors")
vocab = fetch("tokenizer.json", HUB + "tokenizer.json")
book = fetch("alice.txt", "https://www.gutenberg.org/files/11/11-0.txt")

# 1. The weights. A .safetensors file is a list of names and places, then the numbers.
with open(model, "rb") as f:
    size = int.from_bytes(f.read(8), "little")
    index = json.loads(f.read(size))
raw = np.memmap(model, dtype=np.uint8, mode="r", offset=8 + size)
W = {}
for name, t in index.items():
    if name != "__metadata__" and t["dtype"] == "F32":
        a, b = t["data_offsets"]
        W[name.removeprefix("transformer.")] = np.frombuffer(raw[a:b], dtype=np.float32).reshape(t["shape"])
BLOCKS, HEADS = 6, 12
TABLES = [f"h.{i}.{t}.weight" for i in range(BLOCKS) for t in ("attn.c_attn", "attn.c_proj", "mlp.c_fc", "mlp.c_proj")]

# 2. Rounding. A group of weights shares one ruler: 2^bits marks, one of them on
#    zero and the last on the group's furthest weight.
def even(g, bits):
    half = 2 ** (bits - 1)
    far = np.take_along_axis(g, np.abs(g).argmax(1)[:, None], 1)
    step = np.where(far == 0, 1, far) / -half
    return np.clip(np.round(g / step), -half, half - 1) * step

# The QLoRA paper's 16 marks (its appendix E): closer together near zero, where most weights are.
NF4 = np.array([-1.0, -0.6961928009986877, -0.5250730514526367, -0.39491748809814453, -0.28444138169288635, -0.18477343022823334, -0.09105003625154495, 0.0,
                0.07958029955625534, 0.16093020141124725, 0.24611230194568634, 0.33791524171829224, 0.44070982933044434, 0.5626170039176941, 0.7229568362236023, 1.0], np.float32)
def nf4(g, _):
    far = np.abs(g).max(1, keepdims=True)
    return NF4[np.searchsorted((NF4[1:] + NF4[:-1]) / 2, g / np.where(far == 0, 1, far))] * far

def rounded(table, how, bits, group):
    """`group`: how many weights share a ruler; None for the whole table. The file holds inputs by outputs; groups run along the inputs."""
    w = table.T
    return how(w.reshape(1 if group is None else -1, group or w.size), bits).reshape(w.shape).T.astype(np.float32)

# 3. The model: GPT-2's six blocks, written out.
def norm(x, name):
    x = x - x.mean(-1, keepdims=True)
    return x / np.sqrt((x ** 2).mean(-1, keepdims=True) + 1e-5) * W[name + ".weight"] + W[name + ".bias"]

def layer(x, w, name):
    return x @ w.get(name + ".weight", W[name + ".weight"]) + W[name + ".bias"]

def loss(w, ids):
    """Mean surprise at each next token of one chunk. `w` holds the rounded tables."""
    n = len(ids) - 1
    x = W["wte.weight"][ids[:-1]] + W["wpe.weight"][:n]
    hide = np.triu(np.full((n, n), -1e9, np.float32), 1)
    for i in range(BLOCKS):
        q, k, v = np.split(layer(norm(x, f"h.{i}.ln_1"), w, f"h.{i}.attn.c_attn"), 3, -1)
        q, k, v = (a.reshape(n, HEADS, -1).transpose(1, 0, 2) for a in (q, k, v))
        s = q @ k.transpose(0, 2, 1) / np.sqrt(q.shape[-1], dtype=np.float32) + hide
        s = np.exp(s - s.max(-1, keepdims=True))
        x = x + layer((s / s.sum(-1, keepdims=True) @ v).transpose(1, 0, 2).reshape(n, -1), w, f"h.{i}.attn.c_proj")
        h = layer(norm(x, f"h.{i}.ln_2"), w, f"h.{i}.mlp.c_fc")
        h = 0.5 * h * (1 + np.tanh(np.sqrt(2 / np.pi, dtype=np.float32) * (h + 0.044715 * h ** 3)))
        x = x + layer(h, w, f"h.{i}.mlp.c_proj")
    logits = norm(x, "ln_f") @ W["wte.weight"].T
    logits -= logits.max(-1, keepdims=True)
    return float((np.log(np.exp(logits).sum(-1)) - logits[np.arange(n), ids[1:]]).mean())

# 4. Real text: chunks spread evenly over Alice.
from tokenizers import Tokenizer
text = open(book, encoding="utf-8").read().replace("\r", "")
text = text[text.index("\n", text.index("*** START")):text.index("*** END")]
tokenizer = Tokenizer.from_file(vocab)
if hasattr(tokenizer, "compile"):  # version 1 of the library wants this, earlier ones do not know it
    tokenizer = tokenizer.compile()
tokens = np.array(tokenizer.encode(re.sub(r"\s+", " ", text).strip()).ids)
gap = (len(tokens) - 257) // 23
chunks = [tokens[i * gap:i * gap + 257] for i in np.linspace(0, 23, args.chunks).round().astype(int)]
before = np.array([loss({}, c) for c in chunks])

# 5. One table up close: how far out is its furthest weight?
count = sum(W[t].size for t in TABLES)
far = {t: np.abs(W[t]).max() / W[t].std() for t in TABLES}
t = max(far, key=far.get)
one = rounded(W[t], even, args.bits, None)
print(f"{len(TABLES)} tables, {count:,} weights, {count * 4 / 1e6:.0f} MB in 32 bits, {count * 2 / 1e6:.0f} MB in 16")
print(f"furthest out: {t}, a weight {far[t]:.0f} times the typical size (standard deviation)")
print(f"one {args.bits}-bit ruler stretched to reach it puts {(one == 0).sum():,} of that table's {one.size:,} weights on zero")

# 6. Every way of rounding: the error, the memory, the loss.
print(f"\nloss on {args.chunks} chunks of Alice, unrounded: {before.mean():.3f}")
print(f"{'':42s}{'MB':>6s}{'error':>8s}{'loss':>8s}{'change':>8s}")
def report(name, how, bits, group):
    w = {t: rounded(W[t], how, bits, group) for t in TABLES}
    err = np.sqrt(sum(((w[t] - W[t]) ** 2).sum(dtype=np.float64) for t in TABLES) / sum((W[t] ** 2).sum(dtype=np.float64) for t in TABLES))
    after = np.array([loss(w, c) for c in chunks])
    rulers = len(TABLES) if group is None else count // group
    print(f"{name:42s}{(count * bits / 8 + 4 * rulers) / 1e6:6.1f}{err:8.1%}{after.mean():8.3f}{(after - before).mean():+8.3f}", flush=True)
report("8 bits, even, one ruler a table", even, 8, None)
report(f"8 bits, even, one every {args.group}", even, 8, args.group)
report(f"{args.bits} bits, even, one ruler a table", even, args.bits, None)
report(f"{args.bits} bits, even, one every {args.group}", even, args.bits, args.group)
report(f"4 bits, NF4, one every {args.group}", nf4, 4, args.group)

# 7. Is it really that small? Pack one table two weights a byte and look at the file.
g = W["h.0.mlp.c_fc.weight"].T.reshape(-1, 64)
top = np.abs(g).max(1, keepdims=True)
code = np.searchsorted((NF4[1:] + NF4[:-1]) / 2, g / top).astype(np.uint8).reshape(-1, 2)
with open("packed.bin", "wb") as f:
    f.write((code[:, 0] << 4 | code[:, 1]).tobytes() + top.astype("<f4").tobytes())
print(f"\none table of {g.size:,} weights packed in 4 bits: {os.path.getsize('packed.bin'):,} bytes on disk, {8 * os.path.getsize('packed.bin') / g.size:.2f} bits a weight with its rulers")
