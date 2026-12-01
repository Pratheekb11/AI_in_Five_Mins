/**
 * Generates public/data/gradnorms.json
 *
 * AI engineer, chapter 2: what vanishing and exploding gradients look like
 * on a dashboard. A real deep network, one real batch, gradients measured.
 *
 * The network reads 5 characters of Alice in Wonderland (embedding 10 each,
 * so 50 numbers), passes them through 8 hidden layers of 64 ReLU neurons, and
 * scores the 36 possible next characters. Its weights start at Kaiming scale
 * (He et al. 2015: standard deviation sqrt(2 / fan-in)) times a gain:
 *   0.5  vanishing: every layer shrinks the signal, so blame fades going back
 *   1    healthy:   the scale He et al. derived to keep it steady
 *   2    exploding: every layer doubles it, so blame grows going back
 * Three seeds per gain. For each run: the size (Frobenius norm) of the
 * gradient on each layer's weights, first layer to last, after one backward
 * pass on one batch of 32, and the size of the weights themselves, because
 * a blame means little until it is compared with what it would move. A run is kept only if its numbers show its kind:
 * vanishing every layer under 0.05, exploding every layer over 100, healthy
 * every layer between 0.5 and 20.
 *
 * Seeded, byte-identical on rerun.
 * Run: node data/scripts/build-gradnorms.mjs   (seconds)
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = resolve(ROOT, "public/data/gradnorms.json");
const SEED = 20260802;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const raw = await readFile(resolve(ROOT, "data/raw/alice.txt"), "utf8");
const start = raw.indexOf("*** START OF THE PROJECT GUTENBERG EBOOK");
const end = raw.indexOf("*** END OF THE PROJECT GUTENBERG EBOOK");
/* The same cleaning as chapter 1, so the alphabet is the same 36 characters. */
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

const C = 5;
const E = 10;
const WIDTH = 64;
const HIDDEN_LAYERS = 8;
const B = 32;
const sizes = [C * E, ...Array(HIDDEN_LAYERS).fill(WIDTH), V];

function runOnce(gain, seed) {
  const r = rng(SEED + seed);
  const gauss = () => {
    let u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  };
  const emb = Float64Array.from({ length: V * E }, gauss);
  const W = [];
  for (let l = 0; l + 1 < sizes.length; l++) {
    const [n, m] = [sizes[l], sizes[l + 1]];
    const sd = gain * Math.sqrt(2 / n);
    W.push(Float64Array.from({ length: n * m }, () => gauss() * sd));
  }
  const grads = W.map((w) => new Float64Array(w.length));
  const batch = Array.from({ length: B }, () => C + Math.floor(r() * (DATA.length - C)));
  let loss = 0;
  for (const pos of batch) {
    const x = new Float64Array(C * E);
    for (let c = 0; c < C; c++) for (let e = 0; e < E; e++) x[c * E + e] = emb[DATA[pos - C + c] * E + e];
    const acts = [x];
    for (let l = 0; l < W.length; l++) {
      const [n, m] = [sizes[l], sizes[l + 1]];
      const a = acts[l];
      const z = new Float64Array(m);
      for (let j = 0; j < m; j++) {
        let s = 0;
        for (let i = 0; i < n; i++) s += a[i] * W[l][i * m + j];
        z[j] = l === W.length - 1 ? s : Math.max(0, s);
      }
      acts.push(z);
    }
    const logits = acts[acts.length - 1];
    const top = Math.max(...logits);
    const ex = logits.map((v) => Math.exp(v - top));
    const sum = ex.reduce((a, b) => a + b, 0);
    const p = ex.map((v) => v / sum);
    loss += -Math.log(Math.max(p[DATA[pos]], 1e-300)) / B;
    let delta = p.map((v, k) => (v - (k === DATA[pos] ? 1 : 0)) / B);
    for (let l = W.length - 1; l >= 0; l--) {
      const [n, m] = [sizes[l], sizes[l + 1]];
      const a = acts[l];
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) grads[l][i * m + j] += a[i] * delta[j];
      if (l === 0) break;
      const back = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let j = 0; j < m; j++) s += W[l][i * m + j] * delta[j];
        back[i] = a[i] > 0 ? s : 0;
      }
      delta = back;
    }
  }
  const size = (xs) => Math.sqrt(xs.reduce((s, v) => s + v * v, 0));
  return { loss, norms: grads.map(size), weights: W.map(size) };
}

const KINDS = [
  { kind: "vanishing", gain: 0.5 },
  { kind: "healthy", gain: 1 },
  { kind: "exploding", gain: 2 },
];

const sig = (x) => Number(x.toPrecision(3));
const runs = [];
for (const { kind, gain } of KINDS) {
  for (let seed = 1; seed <= 3; seed++) {
    const { loss, norms, weights } = runOnce(gain, seed * 7 + Math.round(gain * 10));
    /* At the start, a wrong weight scale shows in EVERY layer at once: the
       signal shrinks (or grows) going forward and the blame shrinks (or
       grows) coming back, so each layer's weight gradient, which is the two
       multiplied, is off by the same factor everywhere. */
    const shows =
      kind === "vanishing"
        ? Math.max(...norms) < 0.05
        : kind === "exploding"
          ? Math.min(...norms) > 100
          : norms.every((n) => n > 0.5 && n < 20);
    console.log(kind.padEnd(9), `seed ${seed}`, `loss ${sig(loss)}`, norms.map((n) => sig(n)).join(" "), shows ? "" : "DROPPED");
    if (shows) runs.push({ id: `${kind}-${seed}`, kind, gain, seed, loss: sig(loss), norms: norms.map(sig), weights: weights.map(sig) });
  }
}
for (const { kind } of KINDS) if (!runs.some((r) => r.kind === kind)) throw new Error(`no honest ${kind} run`);

const out = {
  blind: Number(Math.log(V).toFixed(4)),
  network: { context: C, embed: E, width: WIDTH, hiddenLayers: HIDDEN_LAYERS, alphabet: V, batch: B, activation: "ReLU" },
  init: "Kaiming normal (He et al. 2015) times a gain",
  runs,
};
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out) + "\n");
console.log(`wrote ${OUT}: ${runs.length} runs`);
