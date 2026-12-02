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
 *   meanings  a pretrained sentence encoder, all-MiniLM-L6-v2, frozen: 384
 *             numbers per message. Trained on about a billion sentence
 *             pairs, mostly naturally occurring, plus some human-labelled
 *             sets (its model card). Nothing labelled spam. Cached in
 *             data/raw/sms-minilm.json.
 * Both are trained with class-balanced weights (each class counts equally in
 * the loss), the standard first fix when one class is rare: spam is 13%,
 * and both are trained to convergence (see train()).
 * Each n is drawn ten times (each draw redrawn until it holds at least one
 * spam and one ham, or nothing can be learned); mistakes on the 1,115
 * held-out messages are averaged, and each draw's winner is counted.
 *
 * Also measured, for the game's "where is the label" rounds: k-means with no
 * labels on thirty years of Oxford months (average high and sunshine), and
 * GloVe's nearest neighbours of one word (kept in the data, not on the page).
 *
 * Unsupervised: no labels at all. k-means on the same frozen encoder's 384
 * numbers for each training message, k = 2 and k = 8, ten seeded starts each, lowest inertia
 * kept. Reported: what share of each group is spam, and how well "call the
 * spammier group spam" does on the held-out messages.
 *
 * Seeded, byte-identical on rerun.
 * Inputs: data/raw/SMSSpamCollection, data/raw/glove.6B.50d.txt (PDDL).
 * Run: node data/scripts/build-labels.mjs   (about 4 min to cache the encoder, then long: both models train to convergence)
 */

import { createReadStream, existsSync, readFileSync } from "node:fs";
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
/* The pretrained encoder, run once and cached (data/raw is not committed). */
const CACHE = resolve(ROOT, "data/raw/sms-minilm.json");
let encoded;
if (existsSync(CACHE)) encoded = JSON.parse(await readFile(CACHE, "utf8"));
else {
  const { pipeline } = await import("@huggingface/transformers");
  const fe = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { dtype: "fp32" });
  encoded = [];
  for (let i = 0; i < messages.length; i += 64) {
    const out = await fe(messages.slice(i, i + 64).map((m) => m.body), { pooling: "mean", normalize: true });
    const [n, dim] = out.dims;
    for (let k = 0; k < n; k++) encoded.push(Array.from(out.data.slice(k * dim, (k + 1) * dim), (v) => Number(v.toFixed(6))));
  }
  await writeFile(CACHE, JSON.stringify(encoded));
}
const encoder = encoded.map((v) => Float64Array.from(v));

const covered = tokens.flat().filter((w) => glove.has(w)).length / tokens.flat().length;
console.log(`${messages.length} messages, GloVe covers ${(covered * 100).toFixed(1)}% of word uses`);

/* ------------------------------------------------- logistic regression, plain */

/*
 * Logistic regression by full-batch gradient descent, run to convergence: it
 * stops when the regularised, class-balanced training loss improves by less
 * than one part in a million over 25 passes (at most 20,000). A fixed number
 * of passes would stop the slower learner early and decide the comparison.
 * Rows are dense Float64Arrays, or arrays of the indices that are 1.
 */
let longest = 0;
function train(X, y, { rate = 0.5, l2 = 1e-3, d = X[0].length } = {}) {
  const dense = X[0] instanceof Float64Array;
  const w = new Float64Array(d);
  let b = 0;
  const pos = y.filter((v) => v === 1).length;
  const cw = [X.length / (2 * (X.length - pos)), X.length / (2 * pos)];
  const z = (x) => {
    let s = b;
    if (dense) for (let k = 0; k < d; k++) s += w[k] * x[k];
    else for (const k of x) s += w[k];
    return s;
  };
  let last = Infinity;
  let e = 0;
  for (; e < 20000; e++) {
    const gw = new Float64Array(d);
    let gb = 0;
    let loss = 0;
    for (let i = 0; i < X.length; i++) {
      const p = 1 / (1 + Math.exp(-z(X[i])));
      const err = (p - y[i]) * cw[y[i]];
      loss -= cw[y[i]] * Math.log(Math.min(1 - 1e-12, Math.max(1e-12, y[i] ? p : 1 - p)));
      if (dense) for (let k = 0; k < d; k++) gw[k] += err * X[i][k];
      else for (const k of X[i]) gw[k] += err;
      gb += err;
    }
    let reg = 0;
    for (let k = 0; k < d; k++) {
      reg += w[k] * w[k];
      w[k] -= rate * (gw[k] / X.length + l2 * w[k]);
    }
    b -= (rate * gb) / X.length;
    const total = loss / X.length + (l2 / 2) * reg;
    if (e % 25 === 0) {
      if (Math.abs(last - total) / total < 1e-6) break;
      last = total;
    }
  }
  longest = Math.max(longest, e);
  return (x) => (z(x) > 0 ? 1 : 0);
}

/* Words: presence of each word seen in the n training messages, nothing else. */
function wordsModel(idx) {
  const vocab = [...new Set(idx.flatMap((i) => tokens[i]))].sort();
  const at = new Map(vocab.map((w, k) => [w, k]));
  const feat = (i) => [...new Set(tokens[i].filter((w) => at.has(w)).map((w) => at.get(w)))];
  const predict = train(idx.map(feat), idx.map((i) => labels[i]), { d: vocab.length });
  return (i) => predict(feat(i));
}

function meaningsModel(idx) {
  const predict = train(idx.map((i) => encoder[i]), idx.map((i) => labels[i]), { rate: 2 });
  return (i) => predict(encoder[i]);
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
    /* Draws where each approach made strictly fewer mistakes. */
    wordsWins: errW.filter((e, i) => e < errM[i]).length,
    meaningsWins: errM.filter((e, i) => e < errW[i]).length,
    draws: accW.length,
  };
  console.log(row, "longest run so far:", longest, "passes");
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
          for (let t = 0; t < p.length; t++) d += (p[t] - c[t]) ** 2;
          if (d < bd) [bd, bi] = [d, j];
        });
        if (assign[i] !== bi) moved = true;
        assign[i] = bi;
      });
      cent = cent.map((c, j) => {
        const m = new Float64Array(c.length);
        let n = 0;
        points.forEach((p, i) => {
          if (assign[i] !== j) return;
          for (let t = 0; t < p.length; t++) m[t] += p[t];
          n++;
        });
        return n ? m.map((v) => v / n) : c;
      });
      if (!moved) break;
    }
    let inertia = 0;
    points.forEach((p, i) => {
      for (let t = 0; t < p.length; t++) inertia += (p[t] - cent[assign[i]][t]) ** 2;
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
    for (let t = 0; t < p.length; t++) d += (p[t] - c[t]) ** 2;
    if (d < bd) [bd, bi] = [d, j];
  });
  return bi;
};

const groups = {};
for (const k of [2, 8]) {
  const { cent, assign } = kmeans(trainIdx.map((i) => encoder[i]), k, SEED + k);
  const sizes = Array(k).fill(0);
  const spam = Array(k).fill(0);
  trainIdx.forEach((i, a) => {
    sizes[assign[a]]++;
    spam[assign[a]] += labels[i];
  });
  const share = sizes.map((s, j) => (s ? spam[j] / s : 0));
  /* Only now are labels looked at: call a group spam if most of it is spam. */
  const spammy = share.map((s) => s > 0.5);
  const mistakesK = testIdx.filter((i) => (spammy[nearest(cent, encoder[i])] ? 1 : 0) !== labels[i]).length;
  const acc = testIdx.filter((i) => (spammy[nearest(cent, encoder[i])] ? 1 : 0) === labels[i]).length / testIdx.length;
  const caught = testIdx.filter((i) => labels[i] === 1 && spammy[nearest(cent, encoder[i])]).length;
  const spamTotal = testIdx.filter((i) => labels[i] === 1).length;
  const trainSpam = trainIdx.filter((i) => labels[i] === 1).length;
  /* Call the spammiest group spam, with no other rule: what it costs. */
  const top = share.indexOf(Math.max(...share));
  const topMistakes = testIdx.filter((i) => (nearest(cent, encoder[i]) === top ? 1 : 0) !== labels[i]).length;
  groups[k] = {
    sizes,
    spamCounts: spam,
    trainSpam,
    topGroupMistakes: topMistakes,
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

/* ------------------------------------------- GloVe: neighbours of one word */

const PROBE = "ringtone";
const cos = (a, b) => {
  let d = 0;
  let na = 0;
  let nb = 0;
  for (let t = 0; t < D; t++) {
    d += a[t] * b[t];
    na += a[t] * a[t];
    nb += b[t] * b[t];
  }
  return d / Math.sqrt(na * nb);
};
const probe = { word: PROBE, neighbours: [] };
{
  const target = glove.get(PROBE);
  const scored = [];
  const rl2 = createInterface({ input: createReadStream(resolve(ROOT, "data/raw/glove.6B.50d.txt")) });
  let vocab = 0;
  for await (const line of rl2) {
    vocab++;
    const sp = line.indexOf(" ");
    const w = line.slice(0, sp);
    if (w === PROBE || !/^[a-z]+$/.test(w)) continue;
    scored.push([w, cos(target, Float64Array.from(line.slice(sp + 1).split(" "), Number))]);
  }
  scored.sort((a, b) => b[1] - a[1]);
  probe.vocab = vocab;
  probe.neighbours = scored.slice(0, 5).map(([w, c]) => ({ word: w, cosine: Number(c.toFixed(3)) }));
  console.log(probe);
}

/* ------------------------------- Oxford months, grouped with no labels at all */

const oxford = (await readFile(resolve(ROOT, "data/raw/oxforddata.txt"), "utf8"))
  .split("\n")
  .map((line) => line.trim().split(/\s+/))
  .filter((f) => /^\d{4}$/.test(f[0]) && +f[0] >= 1996 && +f[0] <= 2025)
  .map((f) => ({ month: +f[1], tmax: Number(f[2].replace(/[*#]/g, "")), sun: Number(f[6].replace(/[*#]/g, "")) }))
  .filter((r) => Number.isFinite(r.tmax) && Number.isFinite(r.sun));
const weather = (() => {
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const sd = (a) => Math.sqrt(mean(a.map((v) => (v - mean(a)) ** 2)));
  const [mt, st, ms, ss] = [mean(oxford.map((r) => r.tmax)), sd(oxford.map((r) => r.tmax)), mean(oxford.map((r) => r.sun)), sd(oxford.map((r) => r.sun))];
  const pts = oxford.map((r) => [(r.tmax - mt) / st, (r.sun - ms) / ss]);
  let best = null;
  for (let start = 0; start < 10; start++) {
    const r = mulberry(SEED + 7 + start * 101);
    let cent = [pts[Math.floor(r() * pts.length)], pts[Math.floor(r() * pts.length)]].map((c) => c.slice());
    let assign = pts.map(() => 0);
    for (let it = 0; it < 100; it++) {
      const next = pts.map((p) => (cent.map((c) => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2).reduce((bi, d, j, all) => (d < all[bi] ? j : bi), 0)));
      const moved = next.some((a, i) => a !== assign[i]);
      assign = next;
      cent = cent.map((c, j) => {
        const g = pts.filter((_, i) => assign[i] === j);
        return g.length ? [mean(g.map((p) => p[0])), mean(g.map((p) => p[1]))] : c;
      });
      if (!moved) break;
    }
    const inertia = pts.reduce((s2, p, i) => s2 + (p[0] - cent[assign[i]][0]) ** 2 + (p[1] - cent[assign[i]][1]) ** 2, 0);
    if (!best || inertia < best.inertia) best = { inertia, assign };
  }
  const groups2 = [0, 1].map((j) => {
    const g = oxford.filter((_, i) => best.assign[i] === j);
    return {
      months: g.length,
      meanHigh: Number(mean(g.map((r) => r.tmax)).toFixed(1)),
      meanSun: Math.round(mean(g.map((r) => r.sun))),
      aprToSep: g.filter((r) => r.month >= 4 && r.month <= 9).length,
    };
  });
  /* Warm group first. */
  groups2.sort((a, b) => b.meanHigh - a.meanHigh);
  return { months: oxford.length, groups: groups2 };
})();
console.log(weather);

/* Chapter 1's model, for the "write like Carroll" task: every next
   character of Alice was a label nobody wrote. Read from write.json. */
const write = (() => {
  const w = JSON.parse(readFileSync(resolve(ROOT, "public/data/write.json"), "utf8"));
  const last = w.reel.curve[w.reel.curve.length - 1];
  return { trainChars: w.corpus.trainChars, blind: w.blind, heldOut: last[2], steps: last[0] };
})();

const out = {
  write,
  examples: { spam: sample(1), ham: sample(0) },
  split: { train: trainIdx.length, test: testIdx.length, seed: SEED },
  gloveCoverage: Number((covered * 100).toFixed(1)),
  flagNothing: Number((flagNothing * 100).toFixed(1)),
  testSpam: testIdx.filter((i) => labels[i] === 1).length,
  curve,
  groups,
  probe,
  weather,
  longestTraining: longest,
};
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out, null, 2) + "\n");
console.log(`wrote ${OUT}`);
