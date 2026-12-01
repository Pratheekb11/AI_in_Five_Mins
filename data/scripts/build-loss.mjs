/**
 * Loss, accuracy, and the gap between them (AI engineer, chapter 5).
 *
 * Every model is trained on the SMS Spam Collection with the site's one split
 * (seed 20260802, 80/20, as build-spam-bench.mjs) and scored on the same 1,115
 * held-back messages. For each model and checkpoint it records accuracy, mean
 * cross-entropy (the loss training minimises, in nats), the confusion counts,
 * what an "auto-delete when 99% sure" rule would do, and how many of its
 * mistakes it was over 99% sure of.
 *
 *   runs      logistic regression on which words appear, full batch, rate 2,
 *             no L2, checkpoints from 1 to 3,000 passes; once plain and once
 *             with class-balanced weights
 *   models    those runs at fixed checkpoints, plus logistic regression on the
 *             frozen all-MiniLM-L6-v2 encoding (data/raw/sms-minilm.json, built
 *             by build-labels.mjs), plain and balanced, and multinomial naive
 *             Bayes with add-one smoothing
 *
 * Deterministic: no randomness after the split. Run: node data/scripts/build-loss.mjs
 */

import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = resolve(ROOT, "public/data/loss.json");
const SEED = 20260802;

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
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

/* ----------------------------------------------------------------- features */

const vocab = [...new Set(trainIdx.flatMap((i) => tokens[i]))].sort();
const at = new Map(vocab.map((w, k) => [w, k]));
const sparse = (i) => [...new Set(tokens[i].filter((w) => at.has(w)).map((w) => at.get(w)))];
const ytr = trainIdx.map((i) => labels[i]);
const yte = testIdx.map((i) => labels[i]);

const EPS = 1e-12;
const clip = (p) => Math.min(1 - EPS, Math.max(EPS, p));

/** Everything this chapter reads off one set of held-out probabilities. */
function score(p, y = yte) {
  const pred = p.map((q) => (q > 0.5 ? 1 : 0));
  const n = y.length;
  let loss = 0;
  for (let k = 0; k < n; k++) loss -= y[k] ? Math.log(clip(p[k])) : Math.log(1 - clip(p[k]));
  const count = (f) => y.filter(f).length;
  const sure = (k) => Math.max(p[k], 1 - p[k]) > 0.99;
  return {
    accuracy: Number(((100 * count((v, k) => pred[k] === v)) / n).toFixed(2)),
    loss: Number((loss / n).toFixed(4)),
    caught: count((v, k) => v === 1 && pred[k] === 1),
    falseAlarms: count((v, k) => v === 0 && pred[k] === 1),
    missed: count((v, k) => v === 1 && pred[k] === 0),
    /* The rule "delete it if the filter is over 99% sure it is spam". */
    deleted: count((v, k) => p[k] > 0.99),
    deletedReal: count((v, k) => v === 0 && p[k] > 0.99),
    /* Mistakes it was over 99% sure of: the ones loss punishes hardest. */
    sureWrong: count((v, k) => pred[k] !== v && sure(k)),
  };
}

/* ------------------------------------------------------------ the two runs */

const CHECKPOINTS = [1, 5, 10, 20, 50, 100, 200, 300, 500, 1000, 1500, 2000, 3000];
const F = trainIdx.map(sparse);
const T = testIdx.map(sparse);

function run(balanced) {
  const w = new Float64Array(vocab.length);
  let b = 0;
  const pos = ytr.filter((v) => v === 1).length;
  const cw = balanced ? [ytr.length / (2 * (ytr.length - pos)), ytr.length / (2 * pos)] : [1, 1];
  const prob = (x) => 1 / (1 + Math.exp(-x.reduce((z, k) => z + w[k], b)));
  const points = [];
  const seen = [];
  for (let e = 1; e <= CHECKPOINTS.at(-1); e++) {
    const gw = new Float64Array(vocab.length);
    let gb = 0;
    for (let i = 0; i < F.length; i++) {
      const err = (prob(F[i]) - ytr[i]) * cw[ytr[i]];
      for (const k of F[i]) gw[k] += err;
      gb += err;
    }
    for (let k = 0; k < w.length; k++) w[k] -= (2 * gw[k]) / F.length;
    b -= (2 * gb) / F.length;
    if (CHECKPOINTS.includes(e)) {
      const train = score(F.map(prob), ytr);
      const p = T.map(prob);
      seen.push(p);
      points.push({ passes: e, train: { accuracy: train.accuracy, loss: train.loss }, test: score(p) });
    }
  }
  return { points, seen };
}

const plainRun = run(false);
const runs = { plain: plainRun.points, balanced: run(true).points };

/*
 * Three held-out texts for the reel, picked by rule from the plain run:
 *   sure   the spam, right at every checkpoint from 100 passes on, whose
 *          spam probability grows most between 100 and 3,000 passes
 *   ham    the real text, right at every checkpoint from 100 on, whose spam
 *          probability falls most over the same passes
 *   missed the spam it is surest is not spam at 3,000 passes
 * Only texts that read cleanly on a phone: at most 140 characters, no run of
 * eight or more digits, dashes or spaces allowed between (no phone numbers), no HTML entities.
 * Each with its spam probability at every checkpoint.
 */
const ix = (passes) => CHECKPOINTS.indexOf(passes);
const pAt = (k, passes) => plainRun.seen[ix(passes)][k];
const late = CHECKPOINTS.filter((c) => c >= 100);
const right = (k) => late.every((c) => (pAt(k, c) > 0.5 ? 1 : 0) === yte[k]);
const growth = (k) => Math.abs(pAt(k, 3000) - pAt(k, 100));
const most = (ks) => ks.reduce((a, k) => (growth(k) > growth(a) ? k : a));
const clean = (k) => {
  const b = messages[testIdx[k]].body;
  return b.length <= 140 && !/\d[\d\- ]{6,}\d/.test(b) && !/&\w+;/.test(b);
};
const spamKs = yte.flatMap((v, k) => (v === 1 && clean(k) ? [k] : []));
const hamKs = yte.flatMap((v, k) => (v === 0 && clean(k) ? [k] : []));
const pickSure = most(spamKs.filter(right));
const pickHam = most(hamKs.filter(right));
const pickMissed = spamKs.reduce((a, k) => (pAt(k, 3000) < pAt(a, 3000) ? k : a));
const example = (k, role) => ({
  role,
  body: messages[testIdx[k]].body,
  spam: yte[k] === 1,
  p: CHECKPOINTS.map((c) => Number(pAt(k, c).toPrecision(4))),
});
const examples = [example(pickSure, "sure"), example(pickHam, "ham"), example(pickMissed, "missed")];
for (const x of examples) console.log(x.role, x.spam, JSON.stringify(x.body), x.p.join(" "));
for (const [name, pts] of Object.entries(runs))
  for (const p of pts) console.log(name.padEnd(9), String(p.passes).padStart(4), p.test.accuracy, p.test.loss, p.test.falseAlarms, p.test.missed, p.test.deletedReal, p.test.sureWrong);

/* ---------------------------------------------------------- other models */

const enc = JSON.parse(await readFile(resolve(ROOT, "data/raw/sms-minilm.json"), "utf8"));
function dense(balanced) {
  const d = enc[0].length;
  const w = new Float64Array(d);
  let b = 0;
  const pos = ytr.filter((v) => v === 1).length;
  const cw = balanced ? [ytr.length / (2 * (ytr.length - pos)), ytr.length / (2 * pos)] : [1, 1];
  const prob = (x) => {
    let z = b;
    for (let k = 0; k < d; k++) z += w[k] * x[k];
    return 1 / (1 + Math.exp(-z));
  };
  for (let e = 0; e < 300; e++) {
    const gw = new Float64Array(d);
    let gb = 0;
    for (const i of trainIdx) {
      const err = (prob(enc[i]) - labels[i]) * cw[labels[i]];
      for (let k = 0; k < d; k++) gw[k] += err * enc[i][k];
      gb += err;
    }
    for (let k = 0; k < d; k++) w[k] -= 2 * (gw[k] / trainIdx.length + 1e-3 * w[k]);
    b -= (2 * gb) / trainIdx.length;
  }
  return score(testIdx.map((i) => prob(enc[i])));
}

function naiveBayes() {
  const cnt = [new Map(), new Map()];
  const tot = [0, 0];
  const docs = [0, 0];
  for (const i of trainIdx) {
    docs[labels[i]]++;
    for (const w of tokens[i]) {
      cnt[labels[i]].set(w, (cnt[labels[i]].get(w) ?? 0) + 1);
      tot[labels[i]]++;
    }
  }
  const V = vocab.length;
  const prob = (i) => {
    const s = [0, 1].map(
      (c) =>
        Math.log(docs[c] / trainIdx.length) +
        tokens[i].filter((w) => at.has(w)).reduce((a, w) => a + Math.log(((cnt[c].get(w) ?? 0) + 1) / (tot[c] + V)), 0),
    );
    return 1 / (1 + Math.exp(s[0] - s[1]));
  };
  return score(testIdx.map(prob));
}

const at_ = (r, passes) => runs[r].find((p) => p.passes === passes).test;
const models = [
  { id: "words-100", family: "words", label: "Word filter, 100 passes", ...at_("plain", 100) },
  { id: "words-1000", family: "words", label: "Word filter, 1,000 passes", ...at_("plain", 1000) },
  { id: "words-3000", family: "words", label: "Word filter, 3,000 passes", ...at_("plain", 3000) },
  { id: "balanced-100", family: "words", label: "Balanced word filter, 100 passes", ...at_("balanced", 100) },
  { id: "balanced-1000", family: "words", label: "Balanced word filter, 1,000 passes", ...at_("balanced", 1000) },
  { id: "balanced-3000", family: "words", label: "Balanced word filter, 3,000 passes", ...at_("balanced", 3000) },
  { id: "encoder", family: "encoder", label: "Pretrained encoder filter", ...dense(false) },
  { id: "encoder-balanced", family: "encoder", label: "Balanced pretrained encoder filter", ...dense(true) },
  { id: "bayes", family: "bayes", label: "Naive Bayes filter", ...naiveBayes() },
];
for (const m of models) console.log(m.id.padEnd(17), m.accuracy, m.loss, m.caught, m.falseAlarms, m.deletedReal, m.sureWrong);

const flagNothing = score(testIdx.map(() => ytr.filter((v) => v).length / ytr.length));

const out = {
  generatedBy: "data/scripts/build-loss.mjs",
  split: { train: trainIdx.length, test: testIdx.length, testSpam: yte.filter((v) => v).length, seed: SEED },
  flagNothing,
  checkpoints: CHECKPOINTS,
  examples,
  runs,
  models,
};
await writeFile(OUT, JSON.stringify(out, null, 1) + "\n");
console.log("wrote", OUT);
