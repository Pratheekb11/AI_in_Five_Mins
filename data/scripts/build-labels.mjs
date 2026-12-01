/**
 * Generates public/data/labels.json
 *
 * AI engineer, chapter 4: where the labels come from. One task, spam or not,
 * on the SMS Spam Collection, the same 80/20 split as every other SMS number
 * on the site (seed 20260802).
 *
 * Supervised: a person labelled each message. Logistic regression is trained
 * on n labelled messages, n from 10 to all 4,459, two ways:
 *   words     which words appear, learned from those n messages alone
 *   meanings  the average GloVe vector of the message's words. GloVe was
 *             learned from 6 billion words of Wikipedia and news with no
 *             human labels at all: each word's neighbours were its label.
 *             That is self-supervised learning, done once, reused here.
 * Each n is drawn ten times (each draw redrawn until it holds at least one
 * spam and one ham, or nothing can be learned), and the accuracy on the
 * 1,115 held-out messages is averaged.
 *
 * Unsupervised: no labels at all. k-means on the meaning vectors of every
 * training message, k = 2 and k = 8, ten seeded starts each, lowest inertia
 * kept. Reported: what share of each group is spam, and how well "call the
 * spammier group spam" does on the held-out messages.
 *
 * Seeded, byte-identical on rerun.
 * Inputs: data/raw/SMSSpamCollection, data/raw/glove.6B.50d.txt (PDDL).
 * Run: node data/scripts/build-labels.mjs   (about a minute)
 */

import { createReadStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = resolve(ROOT, "public/data/labels.json");
const SEED = 20260802;

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------- corpus and split (as spam-bench) */

const text = await readFile(resolve(ROOT, "data/raw/SMSSpamCollection"), "utf8");
const messages = text
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean)
  .map((line) => {
    const tab = line.indexOf("\t");
    return { label: line.slice(0, tab), body: line.slice(tab + 1) };
  })
  .filter((m) => m.label === "ham" || m.label === "spam");
const labels = messages.map((m) => (m.label === "spam" ? 1 : 0));
const tokenize = (body) => body.toLowerCase().match(/[a-z£$']+|\d+/g) ?? [];
const tokens = messages.map((m) => tokenize(m.body));

const order = messages.map((_, i) => i);
const rand = lcg(SEED);
for (let i = order.length - 1; i > 0; i--) {
  const j = Math.floor(rand() * (i + 1));
  [order[i], order[j]] = [order[j], order[i]];
}
const cut = Math.floor(order.length * 0.8);
const trainIdx = order.slice(0, cut);
const testIdx = order.slice(cut);

/* ----------------------------------------------------- GloVe, words we need */

const needed = new Set(tokens.flat());
const glove = new Map();
const rl = createInterface({ input: createReadStream(resolve(ROOT, "data/raw/glove.6B.50d.txt")) });
for await (const line of rl) {
  const sp = line.indexOf(" ");
  const w = line.slice(0, sp);
  if (needed.has(w)) glove.set(w, Float64Array.from(line.slice(sp + 1).split(" "), Number));
}
const D = 50;
const meaning = tokens.map((ws) => {
  const v = new Float64Array(D);
  let n = 0;
  for (const w of ws) {
    const g = glove.get(w);
    if (!g) continue;
    for (let d = 0; d < D; d++) v[d] += g[d];
    n++;
  }
  if (n) for (let d = 0; d < D; d++) v[d] /= n;
  return v;
});
const covered = tokens.flat().filter((w) => glove.has(w)).length / tokens.flat().length;
console.log(`${messages.length} messages, GloVe covers ${(covered * 100).toFixed(1)}% of word uses`);

/* ------------------------------------------------- logistic regression, plain */

function train(X, y, { epochs = 300, rate = 0.5, l2 = 1e-3 } = {}) {
  const d = X[0].length;
  const w = new Float64Array(d);
  let b = 0;
  for (let e = 0; e < epochs; e++) {
    const gw = new Float64Array(d);
    let gb = 0;
    for (let i = 0; i < X.length; i++) {
      let z = b;
      const x = X[i];
      for (let k = 0; k < d; k++) z += w[k] * x[k];
      const err = 1 / (1 + Math.exp(-z)) - y[i];
      for (let k = 0; k < d; k++) gw[k] += err * x[k];
      gb += err;
    }
    for (let k = 0; k < d; k++) w[k] -= rate * (gw[k] / X.length + l2 * w[k]);
    b -= (rate * gb) / X.length;
  }
  return (x) => {
    let z = b;
    for (let k = 0; k < d; k++) z += w[k] * x[k];
    return z > 0 ? 1 : 0;
  };
}

/* Words: presence of each word seen in the n training messages, nothing else. */
function wordsModel(idx) {
  const vocab = [...new Set(idx.flatMap((i) => tokens[i]))].sort();
  const at = new Map(vocab.map((w, k) => [w, k]));
  const feat = (i) => {
    const x = new Float64Array(vocab.length);
    for (const w of tokens[i]) if (at.has(w)) x[at.get(w)] = 1;
    return x;
  };
  const predict = train(idx.map(feat), idx.map((i) => labels[i]));
  return (i) => predict(feat(i));
}

function meaningsModel(idx) {
  const predict = train(idx.map((i) => meaning[i]), idx.map((i) => labels[i]), { rate: 2 });
  return (i) => predict(meaning[i]);
}

const accuracy = (model) => testIdx.filter((i) => model(i) === labels[i]).length / testIdx.length;
const caught = (model) => testIdx.filter((i) => labels[i] === 1 && model(i) === 1).length;
const falseAlarms = (model) => testIdx.filter((i) => labels[i] === 0 && model(i) === 1).length;
const mistakes = (model) => testIdx.filter((i) => model(i) !== labels[i]).length;

const SIZES = [10, 20, 50, 100, 200, 500, 1000, trainIdx.length];
const DRAWS = 10;
const curve = [];
for (const n of SIZES) {
  const r = mulberry(SEED + n);
  const accW = [];
  const accM = [];
  const gotW = [];
  const gotM = [];
  const fpW = [];
  const fpM = [];
  const errW = [];
  const errM = [];
  for (let k = 0; k < (n === trainIdx.length ? 1 : DRAWS); k++) {
    let idx;
    do {
      const pool = trainIdx.slice();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      idx = pool.slice(0, n);
    } while (!idx.some((i) => labels[i] === 1) || !idx.some((i) => labels[i] === 0));
    const mw = wordsModel(idx);
    const mm = meaningsModel(idx);
    accW.push(accuracy(mw));
    accM.push(accuracy(mm));
    gotW.push(caught(mw));
    gotM.push(caught(mm));
    fpW.push(falseAlarms(mw));
    fpM.push(falseAlarms(mm));
    errW.push(mistakes(mw));
    errM.push(mistakes(mm));
  }
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const row = {
    labelled: n,
    words: Number((mean(accW) * 100).toFixed(1)),
    meanings: Number((mean(accM) * 100).toFixed(1)),
    wordsCaught: Math.round(mean(gotW)),
    meaningsCaught: Math.round(mean(gotM)),
    wordsFalseAlarms: Math.round(mean(fpW)),
    meaningsFalseAlarms: Math.round(mean(fpM)),
    wordsMistakes: Math.round(mean(errW)),
    meaningsMistakes: Math.round(mean(errM)),
    draws: accW.length,
  };
  console.log(row);
  curve.push(row);
}

/* ------------------------------------------------------ unsupervised: k-means */

function kmeans(points, k, seed) {
  let best = null;
  for (let start = 0; start < 10; start++) {
    const r = mulberry(seed + start * 101);
    let cent = Array.from({ length: k }, () => Float64Array.from(points[Math.floor(r() * points.length)]));
    let assign = new Int32Array(points.length);
    for (let it = 0; it < 100; it++) {
      let moved = false;
      points.forEach((p, i) => {
        let bi = 0;
        let bd = Infinity;
        cent.forEach((c, j) => {
          let d = 0;
          for (let t = 0; t < D; t++) d += (p[t] - c[t]) ** 2;
          if (d < bd) [bd, bi] = [d, j];
        });
        if (assign[i] !== bi) moved = true;
        assign[i] = bi;
      });
      cent = cent.map((c, j) => {
        const m = new Float64Array(D);
        let n = 0;
        points.forEach((p, i) => {
          if (assign[i] !== j) return;
          for (let t = 0; t < D; t++) m[t] += p[t];
          n++;
        });
        return n ? m.map((v) => v / n) : c;
      });
      if (!moved) break;
    }
    let inertia = 0;
    points.forEach((p, i) => {
      for (let t = 0; t < D; t++) inertia += (p[t] - cent[assign[i]][t]) ** 2;
    });
    if (!best || inertia < best.inertia) best = { inertia, cent, assign };
  }
  return best;
}

const nearest = (cent, p) => {
  let bi = 0;
  let bd = Infinity;
  cent.forEach((c, j) => {
    let d = 0;
    for (let t = 0; t < D; t++) d += (p[t] - c[t]) ** 2;
    if (d < bd) [bd, bi] = [d, j];
  });
  return bi;
};

const groups = {};
for (const k of [2, 8]) {
  const { cent, assign } = kmeans(trainIdx.map((i) => meaning[i]), k, SEED + k);
  const sizes = Array(k).fill(0);
  const spam = Array(k).fill(0);
  trainIdx.forEach((i, a) => {
    sizes[assign[a]]++;
    spam[assign[a]] += labels[i];
  });
  const share = sizes.map((s, j) => (s ? spam[j] / s : 0));
  /* Only now are labels looked at: call a group spam if most of it is spam. */
  const spammy = share.map((s) => s > 0.5);
  const mistakesK = testIdx.filter((i) => (spammy[nearest(cent, meaning[i])] ? 1 : 0) !== labels[i]).length;
  const acc = testIdx.filter((i) => (spammy[nearest(cent, meaning[i])] ? 1 : 0) === labels[i]).length / testIdx.length;
  const caught = testIdx.filter((i) => labels[i] === 1 && spammy[nearest(cent, meaning[i])]).length;
  const spamTotal = testIdx.filter((i) => labels[i] === 1).length;
  groups[k] = {
    sizes,
    spamShare: share.map((s) => Number((s * 100).toFixed(1))),
    heldOutAccuracy: Number((acc * 100).toFixed(1)),
    mistakes: mistakesK,
    spamCaught: caught,
    spamTotal,
  };
  console.log(`k=${k}`, groups[k]);
}

const flagNothing = testIdx.filter((i) => labels[i] === 0).length / testIdx.length;

/* Two real messages for the reel, picked by rule, not by hand: the first
   training spam and the first training ham with at least eight words and no
   run of seven or more digits (no phone numbers on the page, as in
   build-spam-bench.mjs). */
const sample = (label) => {
  const i = trainIdx.find(
    (k) => labels[k] === label && messages[k].body.split(" ").length >= 8 && !/\d{7,}/.test(messages[k].body),
  );
  return { body: messages[i].body, label: messages[i].label };
};

const out = {
  examples: { spam: sample(1), ham: sample(0) },
  split: { train: trainIdx.length, test: testIdx.length, seed: SEED },
  gloveCoverage: Number((covered * 100).toFixed(1)),
  flagNothing: Number((flagNothing * 100).toFixed(1)),
  testSpam: testIdx.filter((i) => labels[i] === 1).length,
  curve,
  groups,
};
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out, null, 2) + "\n");
console.log(`wrote ${OUT}`);
