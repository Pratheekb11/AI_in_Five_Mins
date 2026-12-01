/**
 * Generates public/data/blame.json
 *
 * AI engineer, chapter 2: backpropagation. One question, measured: does one
 * backward pass really give every knob the same blame as nudging each knob
 * one at a time and measuring?
 *
 * The model is chapter 1's shape (same alphabet, context 5, embedding 10,
 * hidden 128, 11,532 knobs; output layer started ten times larger), on one batch of 32 places
 * in Alice in Wonderland. Blame is computed twice: by backpropagation, and by
 * the slow way, nudging each of the 11,532 knobs up and down by a hair and
 * re-running the whole model (23,064 extra forward passes).
 *
 * Seeded, byte-identical on rerun.
 *
 * Run: node data/scripts/build-blame.mjs   (about a minute)
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const IN = resolve(ROOT, "data/raw/alice.txt");
const OUT = resolve(ROOT, "public/data/blame.json");

const raw = await readFile(IN, "utf8");
const start = raw.indexOf("*** START OF THE PROJECT GUTENBERG EBOOK");
const end = raw.indexOf("*** END OF THE PROJECT GUTENBERG EBOOK");
const book = raw
  .slice(raw.indexOf("\n", start) + 1, end)
  .toLowerCase()
  .replace(/[‘’]/g, "'")
  .replace(/[“”]/g, '"')
  .replace(/\s+/g, " ")
  .replace(/[^a-z .,'!?;:\-"]/g, "")
  .replace(/ +/g, " ")
  .trim();
const ALPHABET = [...new Set(book)].sort();
const V = ALPHABET.length;
const INDEX = Object.fromEntries(ALPHABET.map((c, i) => [c, i]));
const DATA = Uint8Array.from(book, (c) => INDEX[c]);
const SPLIT = Math.floor(DATA.length * 0.9);

const C = 5;
const E = 10;
const H = 128;
const B = 32;
const SEED = 20260802;
const IN_W = C * E;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r = rng(SEED + 1);
const gauss = () => {
  let u = 0;
  while (u === 0) u = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
};

/* All knobs in one array, so "nudge knob i" is one index. */
const sizes = { Emb: V * E, W1: IN_W * H, b1: H, W2: H * V, b2: V };
const offsets = {};
let P = 0;
for (const [k, n] of Object.entries(sizes)) {
  offsets[k] = P;
  P += n;
}
const w = new Float64Array(P);
for (let i = 0; i < sizes.Emb; i++) w[offsets.Emb + i] = gauss();
for (let i = 0; i < sizes.W1; i++) w[offsets.W1 + i] = (gauss() * (5 / 3)) / Math.sqrt(IN_W);
for (let i = 0; i < sizes.b1; i++) w[offsets.b1 + i] = gauss() * 0.01;
/* Chapter 1 starts the output layer nearly silent (x0.01). Here it starts ten
   times louder (x0.1), so blame visibly reaches every layer. Untrained either
   way: the check is of the arithmetic, not of a trained model. */
for (let i = 0; i < sizes.W2; i++) w[offsets.W2 + i] = gauss() * 0.1;

const batch = Array.from({ length: B }, () => C + Math.floor(r() * (SPLIT - C)));

const at = (k, i) => w[offsets[k] + i];

/** Mean loss over the batch. Optionally fills grad by backpropagation. */
function run(grad) {
  let total = 0;
  const x = new Float64Array(IN_W);
  const h = new Float64Array(H);
  const p = new Float64Array(V);
  for (const pos of batch) {
    const ids = DATA.subarray(pos - C, pos);
    for (let c = 0; c < C; c++)
      for (let e = 0; e < E; e++) x[c * E + e] = at("Emb", ids[c] * E + e);
    for (let j = 0; j < H; j++) {
      let s = at("b1", j);
      for (let i = 0; i < IN_W; i++) s += x[i] * at("W1", i * H + j);
      h[j] = Math.tanh(s);
    }
    let m = -Infinity;
    for (let k = 0; k < V; k++) {
      let s = at("b2", k);
      for (let j = 0; j < H; j++) s += h[j] * at("W2", j * V + k);
      p[k] = s;
      if (s > m) m = s;
    }
    let z = 0;
    for (let k = 0; k < V; k++) {
      p[k] = Math.exp(p[k] - m);
      z += p[k];
    }
    for (let k = 0; k < V; k++) p[k] /= z;
    total -= Math.log(p[DATA[pos]]);
    if (!grad) continue;

    p[DATA[pos]] -= 1;
    for (let k = 0; k < V; k++) p[k] /= B;
    const dh = new Float64Array(H);
    for (let k = 0; k < V; k++) grad[offsets.b2 + k] += p[k];
    for (let j = 0; j < H; j++) {
      let s = 0;
      for (let k = 0; k < V; k++) {
        grad[offsets.W2 + j * V + k] += h[j] * p[k];
        s += at("W2", j * V + k) * p[k];
      }
      dh[j] = s * (1 - h[j] * h[j]);
      grad[offsets.b1 + j] += dh[j];
    }
    for (let i = 0; i < IN_W; i++) {
      let s = 0;
      for (let j = 0; j < H; j++) {
        grad[offsets.W1 + i * H + j] += x[i] * dh[j];
        s += at("W1", i * H + j) * dh[j];
      }
      const c = Math.floor(i / E);
      grad[offsets.Emb + ids[c] * E + (i % E)] += s;
    }
  }
  return total / B;
}

const loss = run(null);
const backprop = new Float64Array(P);
run(backprop);

const STEP = 1e-5;
const slow = new Float64Array(P);
for (let i = 0; i < P; i++) {
  const keep = w[i];
  w[i] = keep + STEP;
  const up = run(null);
  w[i] = keep - STEP;
  const down = run(null);
  w[i] = keep;
  slow[i] = (up - down) / (2 * STEP);
}

let maxAbs = 0;
const rels = [];
let zero = 0;
let zeroEmb = 0;
for (let i = 0; i < P; i++) {
  const a = backprop[i];
  const b = slow[i];
  maxAbs = Math.max(maxAbs, Math.abs(a - b));
  if (a === 0) {
    zero += 1;
    if (i < offsets.W1) zeroEmb += 1;
  }
  const scale = Math.max(Math.abs(a), Math.abs(b));
  if (scale > 1e-6) rels.push(Math.abs(a - b) / scale);
}
rels.sort((x, y) => x - y);

/* Which characters never appeared in the batch's windows: their embedding
   rows got exactly zero blame, because they took no part in the answer. */
const seen = new Set();
for (const pos of batch) for (const id of DATA.subarray(pos - C, pos)) seen.add(id);
const absent = ALPHABET.filter((_, i) => !seen.has(i));

const sig = (x) => Number(x.toPrecision(3));
const out = {
  model: { context: C, embed: E, hidden: H, params: P, batch: B, alphabet: V },
  loss: sig(loss),
  slowForwardPasses: 2 * P,
  step: STEP,
  agreement: {
    maxAbsDifference: sig(maxAbs),
    medianRelativeError: sig(rels[Math.floor(rels.length / 2)]),
    worstRelativeError: sig(rels[rels.length - 1]),
    comparedKnobs: rels.length,
  },
  zeroBlame: {
    knobs: zero,
    embeddingKnobs: zeroEmb,
    absentCharacters: absent.join(""),
    absentCount: absent.length,
  },
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
