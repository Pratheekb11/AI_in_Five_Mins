/**
 * Generates public/data/validation.json
 *
 * AI engineer, chapter 6: validation, learning or memorising?
 *
 * Part 1, early stopping. The character model of chapter 1 (Bengio et al.
 * 2003, in Karpathy's makemore shape, plain SGD) is trained on slices of
 * Alice's Adventures in Wonderland of different sizes. The book is cut into
 * three blocks that never overlap: the first 80% to train from, the next 10%
 * to validate on (to choose when to stop), the last 10% to test on (touched
 * once, at the end). Every 100 steps the run records its loss on its own
 * training slice, on validation and on test.
 *
 * Part 2, leaks. The SMS Spam Collection with the site's one split (seed
 * 20260802, 80/20, the split every SMS number on the site uses). It holds
 * exact repeats, so some held-out texts also sit, word for word, in training.
 * Measured: how many, and what that does to a model that only memorises (a
 * lookup table) and to naive Bayes, against the same models on a split made
 * after removing the repeats.
 *
 * Seeded throughout; a rerun writes this file byte for byte.
 * Run: node data/scripts/build-validation.mjs   (about ten minutes)
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = resolve(ROOT, "public/data/validation.json");
const SEED = 20260802;
const round4 = (x) => Math.round(x * 10000) / 10000;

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

/* ======================================================= part 1: Alice == */

const raw = await readFile(resolve(ROOT, "data/raw/alice.txt"), "utf8");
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
const TRAIN_END = Math.floor(DATA.length * 0.8);
const VAL_END = Math.floor(DATA.length * 0.9);

/* The model, as chapter 1. */
const CONTEXT = 5;
const EMBED = 10;
const HIDDEN = 128;
const BATCH = 32;
const STEPS = 4000;
const EVERY = 100;
const EVAL_POSITIONS = 2000;
const RATE = 0.1;

function train({ seed, trainChars }) {
  const r = rng(SEED + seed);
  const gauss = () => {
    let u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  };
  const trainEnd = CONTEXT + trainChars;
  const IN_W = CONTEXT * EMBED;
  const Emb = new Float64Array(V * EMBED).map(() => gauss());
  const W1 = new Float64Array(IN_W * HIDDEN).map(() => (gauss() * (5 / 3)) / Math.sqrt(IN_W));
  const b1 = new Float64Array(HIDDEN).map(() => gauss() * 0.01);
  const W2 = new Float64Array(HIDDEN * V).map(() => gauss() * 0.01);
  const b2 = new Float64Array(V);
  const x = new Float64Array(IN_W);
  const h = new Float64Array(HIDDEN);
  const p = new Float64Array(V);
  const gEmb = new Float64Array(Emb.length);
  const gW1 = new Float64Array(W1.length);
  const gb1 = new Float64Array(HIDDEN);
  const gW2 = new Float64Array(W2.length);
  const gb2 = new Float64Array(V);
  const dh = new Float64Array(HIDDEN);
  const dx = new Float64Array(IN_W);

  function forward(ids) {
    for (let c = 0; c < CONTEXT; c++) for (let e = 0; e < EMBED; e++) x[c * EMBED + e] = Emb[ids[c] * EMBED + e];
    for (let j = 0; j < HIDDEN; j++) {
      let s = b1[j];
      for (let i = 0; i < IN_W; i++) s += x[i] * W1[i * HIDDEN + j];
      h[j] = Math.tanh(s);
    }
    let m = -Infinity;
    for (let k = 0; k < V; k++) {
      let s = b2[k];
      for (let j = 0; j < HIDDEN; j++) s += h[j] * W2[j * V + k];
      p[k] = s;
      if (s > m) m = s;
    }
    let z = 0;
    for (let k = 0; k < V; k++) {
      p[k] = Math.exp(p[k] - m);
      z += p[k];
    }
    for (let k = 0; k < V; k++) p[k] /= z;
  }
  const windowAt = (pos) => DATA.subarray(pos - CONTEXT, pos);
  /* Mean surprise in nats over a fixed set of positions in [lo, hi). */
  function loss(lo, hi, seedE) {
    const re = rng(seedE);
    let s = 0;
    for (let i = 0; i < EVAL_POSITIONS; i++) {
      const pos = lo + CONTEXT + Math.floor(re() * (hi - lo - CONTEXT));
      forward(windowAt(pos));
      s -= Math.log(Math.max(p[DATA[pos]], 1e-300));
    }
    return s / EVAL_POSITIONS;
  }

  const curve = [];
  const record = (step) =>
    curve.push([step, round4(loss(0, trainEnd, SEED + 1)), round4(loss(TRAIN_END, VAL_END, SEED + 2)), round4(loss(VAL_END, DATA.length, SEED + 3))]);
  record(0);
  for (let step = 1; step <= STEPS; step++) {
    gEmb.fill(0);
    gW1.fill(0);
    gb1.fill(0);
    gW2.fill(0);
    gb2.fill(0);
    for (let b = 0; b < BATCH; b++) {
      const pos = CONTEXT + Math.floor(r() * (trainEnd - CONTEXT));
      const ids = windowAt(pos);
      forward(ids);
      p[DATA[pos]] -= 1;
      for (let k = 0; k < V; k++) p[k] /= BATCH;
      for (let k = 0; k < V; k++) gb2[k] += p[k];
      for (let j = 0; j < HIDDEN; j++) {
        let s = 0;
        for (let k = 0; k < V; k++) {
          gW2[j * V + k] += h[j] * p[k];
          s += W2[j * V + k] * p[k];
        }
        dh[j] = s * (1 - h[j] * h[j]);
        gb1[j] += dh[j];
      }
      for (let i = 0; i < IN_W; i++) {
        let s = 0;
        for (let j = 0; j < HIDDEN; j++) {
          gW1[i * HIDDEN + j] += x[i] * dh[j];
          s += W1[i * HIDDEN + j] * dh[j];
        }
        dx[i] = s;
      }
      for (let c = 0; c < CONTEXT; c++) for (let e = 0; e < EMBED; e++) gEmb[ids[c] * EMBED + e] += dx[c * EMBED + e];
    }
    for (const [w, g] of [
      [Emb, gEmb],
      [W1, gW1],
      [b1, gb1],
      [W2, gW2],
      [b2, gb2],
    ])
      for (let i = 0; i < w.length; i++) w[i] -= RATE * g[i];
    if (step % EVERY === 0) record(step);
  }
  return curve;
}

const SLICES = [1500, 3000, 6000, 12000, TRAIN_END - CONTEXT];
const SEEDS = [1, 2, 3];
const runs = [];
for (const trainChars of SLICES)
  for (const seed of SEEDS) {
    const t0 = Date.now();
    const curve = train({ seed, trainChars });
    const best = curve.reduce((a, c) => (c[2] < a[2] ? c : a));
    const last = curve.at(-1);
    console.log(
      `slice ${String(trainChars).padStart(6)} seed ${seed}: best val ${best[2]} at ${best[0]} (test ${best[3]}), end train ${last[1]} val ${last[2]} test ${last[3]}  ${((Date.now() - t0) / 1000).toFixed(0)}s`,
    );
    runs.push({ id: `c${trainChars}-s${seed}`, seed, trainChars, curve });
  }

/* ========================================================= part 2: SMS == */

const sms = (await readFile(resolve(ROOT, "data/raw/SMSSpamCollection"), "utf8"))
  .split("\n")
  .map((l) => l.trim())
  .filter(Boolean)
  .map((l) => {
    const t = l.indexOf("\t");
    return { spam: l.slice(0, t) === "spam", body: l.slice(t + 1) };
  });
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
/** The site's split: shuffle with the seed, first 80% to train. */
function split(idx) {
  const order = [...idx];
  const rand = lcg(SEED);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const cut = Math.floor(order.length * 0.8);
  return [order.slice(0, cut), order.slice(cut)];
}
const tokenize = (b) => b.toLowerCase().match(/[a-z£$']+|\d+/g) ?? [];

/** A lookup table: the label of an exact copy seen in training, else "not spam". */
function lookup(tr) {
  const seen = new Map(tr.map((i) => [sms[i].body, sms[i].spam]));
  return (i) => seen.get(sms[i].body) ?? false;
}
/** Multinomial naive Bayes with add-one smoothing, as build-loss.mjs. */
function bayes(tr) {
  const cnt = [new Map(), new Map()];
  const tot = [0, 0];
  const docs = [0, 0];
  const vocab = new Set();
  for (const i of tr) {
    const c = +sms[i].spam;
    docs[c]++;
    for (const w of tokenize(sms[i].body)) {
      vocab.add(w);
      cnt[c].set(w, (cnt[c].get(w) ?? 0) + 1);
      tot[c]++;
    }
  }
  return (i) => {
    const s = [0, 1].map(
      (c) =>
        Math.log(docs[c] / tr.length) +
        tokenize(sms[i].body)
          .filter((w) => vocab.has(w))
          .reduce((a, w) => a + Math.log(((cnt[c].get(w) ?? 0) + 1) / (tot[c] + vocab.size)), 0),
    );
    return s[1] > s[0];
  };
}
function score(pred, te) {
  const spam = te.filter((i) => sms[i].spam);
  const right = te.filter((i) => pred(i) === sms[i].spam).length;
  return {
    texts: te.length,
    spam: spam.length,
    accuracy: Number(((100 * right) / te.length).toFixed(2)),
    caught: spam.filter((i) => pred(i)).length,
    falseAlarms: te.filter((i) => !sms[i].spam && pred(i)).length,
  };
}

const all = sms.map((_, i) => i);
const [tr, te] = split(all);
const inTrain = new Set(tr.map((i) => sms[i].body));
const copies = te.filter((i) => inTrain.has(sms[i].body));
const fresh = te.filter((i) => !inTrain.has(sms[i].body));
const firstOf = new Map();
for (const i of all) if (!firstOf.has(sms[i].body)) firstOf.set(sms[i].body, i);
const deduped = [...firstOf.values()];
const [dtr, dte] = split(deduped);

const leak = {
  texts: sms.length,
  distinct: deduped.length,
  test: te.length,
  testSpam: te.filter((i) => sms[i].spam).length,
  copies: copies.length,
  copiesSpam: copies.filter((i) => sms[i].spam).length,
  lookup: { all: score(lookup(tr), te), copies: score(lookup(tr), copies), fresh: score(lookup(tr), fresh), deduped: score(lookup(dtr), dte) },
  bayes: { all: score(bayes(tr), te), copies: score(bayes(tr), copies), fresh: score(bayes(tr), fresh), deduped: score(bayes(dtr), dte) },
};
console.log(JSON.stringify(leak, null, 1));

const out = {
  generatedBy: "data/scripts/build-validation.mjs",
  corpus: {
    title: "Alice's Adventures in Wonderland",
    chars: DATA.length,
    train: TRAIN_END,
    validation: VAL_END - TRAIN_END,
    test: DATA.length - VAL_END,
  },
  model: { context: CONTEXT, embed: EMBED, hidden: HIDDEN, batch: BATCH, steps: STEPS, every: EVERY, rate: RATE, evalPositions: EVAL_POSITIONS },
  blind: round4(Math.log(V)),
  runs,
  leak,
};
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out) + "\n");
console.log("wrote", OUT);
