/**
 * Loss, accuracy, and the gap between them (AI engineer, chapter 5).
 *
 * Every model is trained on the SMS Spam Collection with the site's one split
 * (seed 20260802, 80/20, as build-spam-bench.mjs) and scored on the same 1,115
 * held-back messages. For each model it records accuracy, mean cross-entropy
 * (the loss training minimises, in nats), how much of that loss comes from the
 * texts it gets wrong, and what each cut-off (flag when over 50%, 90%, 99%,
 * 99.9% sure it is spam) catches and wrongly flags.
 *
 *   words     logistic regression on which words appear, full batch, rate 2,
 *             no L2, 1,000 passes; also with class-balanced weights
 *   encoder   logistic regression on the frozen all-MiniLM-L6-v2 encoding
 *             (data/raw/sms-minilm.json, built by build-labels.mjs), balanced
 *   bayes     multinomial naive Bayes with add-one smoothing
 *
 * Also: pools of clean held-out texts from the word filter and from naive
 * Bayes, sorted into four kinds by the probability put on the truth, and the
 * five held-out texts that cost the word filter the most loss.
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

/* ------------------------------------------------------------- word filters */

const PASSES = 1000;
const CUTS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.98, 0.99, 0.995, 0.999];
const F = trainIdx.map(sparse);
const T = testIdx.map(sparse);

function words(balanced) {
  const w = new Float64Array(vocab.length);
  let b = 0;
  const pos = ytr.filter((v) => v === 1).length;
  const cw = balanced ? [ytr.length / (2 * (ytr.length - pos)), ytr.length / (2 * pos)] : [1, 1];
  const prob = (x) => 1 / (1 + Math.exp(-x.reduce((z, k) => z + w[k], b)));
  for (let e = 1; e <= PASSES; e++) {
    const gw = new Float64Array(vocab.length);
    let gb = 0;
    for (let i = 0; i < F.length; i++) {
      const err = (prob(F[i]) - ytr[i]) * cw[ytr[i]];
      for (const k of F[i]) gw[k] += err;
      gb += err;
    }
    for (let k = 0; k < w.length; k++) w[k] -= (2 * gw[k]) / F.length;
    b -= (2 * gb) / F.length;
  }
  return T.map(prob);
}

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
  return testIdx.map((i) => prob(enc[i]));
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
  return testIdx.map(prob);
}

/** Loss charged to one text: minus the log of the probability on the truth. */
const charge = (p, k) => -Math.log(clip(yte[k] ? p[k] : 1 - p[k]));

function summary(id, label, p) {
  const n = yte.length;
  const wrong = yte.reduce((a, v, k) => a + (((p[k] > 0.5 ? 1 : 0) !== v) ? charge(p, k) : 0), 0);
  const total = yte.reduce((a, _, k) => a + charge(p, k), 0);
  return {
    id,
    label,
    ...score(p),
    /* Share of the loss that comes from the texts on the wrong side of 50%. */
    lossFromWrong: Number((wrong / total).toFixed(3)),
    cuts: CUTS.map((c) => {
      const flagged = (k) => p[k] > c;
      const caught = yte.filter((v, k) => v === 1 && flagged(k)).length;
      const falseAlarms = yte.filter((v, k) => v === 0 && flagged(k)).length;
      return {
        cut: c,
        caught,
        falseAlarms,
        accuracy: Number(((100 * (n - (yte.filter((v) => v).length - caught) - falseAlarms)) / n).toFixed(2)),
      };
    }),
    _p: p,
  };
}

const all = [
  summary("words", "Word filter", words(false)),
  summary("balanced", "Balanced word filter", words(true)),
  summary("encoder", "Pretrained encoder filter", dense(true)),
  summary("bayes", "Naive Bayes filter", naiveBayes()),
];
for (const m of all) console.log(m.id.padEnd(9), m.accuracy, m.loss, m.caught, m.falseAlarms, m.lossFromWrong, JSON.stringify(m.cuts.map((c) => [c.cut, c.caught, c.falseAlarms])));

/*
 * Held-out texts by the probability a filter put on the truth:
 *   sureRight  over 0.99      unsureRight  0.55 to 0.85
 *   unsureWrong 0.05 to 0.45  sureWrong    under 0.03
 * Two filters: the word filter, which only ever errs one way (it flags no
 * real text at 50%), and naive Bayes, which errs both ways and is far surer
 * when it is wrong. Only texts that read cleanly on a phone: at most 140
 * characters, no run of eight or more digits (no phone numbers), no HTML
 * entities, nothing sexual. Up to ten of each, taken evenly across the kind's
 * range of probability; sureRight takes five spam and five real so a sure bar
 * can point either way. The word filter's five costliest texts are shown,
 * with their loss, in the reel, so neither pool takes them.
 */
const P = all[0]._p;
/* Real spam, but not for a learning site's screen. Kept out of every pool shown. */
const SEXUAL = /sex|horny|naked|nude|virgin|xxx|porn|dirty|hot to|babe|girls/i;
const clean = (k) => {
  const b = messages[testIdx[k]].body;
  return b.length <= 140 && !/\d[\d\- ]{6,}\d/.test(b) && !/&\w+;/.test(b) && !SEXUAL.test(b);
};
const KINDS = {
  sureRight: (q) => q > 0.99,
  unsureRight: (q) => q >= 0.55 && q <= 0.85,
  unsureWrong: (q) => q >= 0.05 && q <= 0.45,
  sureWrong: (q) => q < 0.03,
};
const even = (ks, n) => (ks.length <= n ? ks : Array.from({ length: n }, (_, i) => ks[Math.round((i * (ks.length - 1)) / (n - 1))]));
/*
 * Read by hand, not detected: held-out texts labelled spam that read as jokes
 * with nothing to sell. Whether the label is wrong or they came from a paid
 * joke service is not knowable from the text. Matched by their opening.
 */
const JOKES = ["Do you ever notice that when you're driving", "Do you realize that in about 40 years", 'Did you hear about the new "Divorce Barbie"'];
const textOf = (k, p = P) => ({
  body: messages[testIdx[k]].body,
  spam: yte[k] === 1,
  p: Number(p[k].toPrecision(4)),
  loss: Number(charge(p, k).toFixed(3)),
  ...(JOKES.some((j) => messages[testIdx[k]].body.startsWith(j)) ? { joke: true } : {}),
});
const costliestIdx = yte
  .map((_, k) => k)
  .sort((a, b) => charge(P, b) - charge(P, a))
  .slice(0, 5);
function pools(p, skip = []) {
  const tp = (k) => (yte[k] ? p[k] : 1 - p[k]);
  return Object.fromEntries(
    Object.entries(KINDS).map(([kind, f]) => {
      const ks = yte
        .map((_, k) => k)
        .filter((k) => clean(k) && f(tp(k)) && !skip.includes(k))
        .sort((a, b) => tp(a) - tp(b));
      const picked =
        kind === "sureRight" ? [...even(ks.filter((k) => yte[k]), 5), ...even(ks.filter((k) => !yte[k]), 5)] : even(ks, 10);
      return [kind, picked.map((k) => textOf(k, p))];
    }),
  );
}
const wordPools = pools(P);
const texts = { words: pools(P, costliestIdx), bayes: pools(all[3]._p, costliestIdx) };
for (const [m, kinds] of Object.entries(texts))
  for (const [kind, xs] of Object.entries(kinds)) console.log(m, kind, xs.length, xs.map((x) => (x.spam ? "S" : "R") + x.p).join(" "));

/*
 * Three texts for the reel, by rule: the surest-right spam, the unsure-right
 * text nearest 70% on the truth, and the costliest clean text.
 */
const reel = [
  wordPools.sureRight.filter((x) => x.spam).reduce((a, x) => (x.loss < a.loss ? x : a)),
  wordPools.unsureRight.reduce((a, x) => (Math.abs(Math.exp(-x.loss) - 0.7) < Math.abs(Math.exp(-a.loss) - 0.7) ? x : a)),
  wordPools.sureWrong.reduce((a, x) => (x.loss > a.loss ? x : a)),
];
for (const x of reel) console.log("REEL", x.spam, x.p, x.loss, JSON.stringify(x.body));

/* The five held-out texts that cost the word filter the most loss, any length. */
const costliest = costliestIdx.map((k) => textOf(k));
const totalLoss = yte.reduce((a, _, k) => a + charge(P, k), 0);
for (const x of costliest) console.log("COSTLY", x.spam, x.p, x.loss, JSON.stringify(x.body));
const costliestShare = Number((costliest.reduce((a, x) => a + x.loss, 0) / totalLoss).toFixed(3));
console.log("costliest share of total loss", costliestShare);

const flagNothing = score(testIdx.map(() => ytr.filter((v) => v).length / ytr.length));

const out = {
  generatedBy: "data/scripts/build-loss.mjs",
  split: { train: trainIdx.length, test: testIdx.length, testSpam: yte.filter((v) => v).length, seed: SEED },
  passes: PASSES,
  flagNothing,
  models: all.map(({ _p, ...m }) => m),
  texts,
  reel,
  costliest,
  costliestShare,
};
await writeFile(OUT, JSON.stringify(out, null, 1) + "\n");
console.log("wrote", OUT);
