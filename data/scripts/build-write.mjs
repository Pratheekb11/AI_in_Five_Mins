/**
 * Generates public/data/write.json
 *
 * AI Engineer, chapter 1: watch a model learn to write.
 *
 * A small character-level language model (the multi-layer perceptron of
 * Bengio et al. 2003, in the shape Karpathy builds in "makemore Part 2") is
 * trained from scratch on Alice's Adventures in Wonderland, in plain
 * JavaScript, with plain stochastic gradient descent. Every number on the
 * chapter's page is one of these runs: the loss curves, the learning rates,
 * the text each model wrote.
 *
 * Twenty-four runs: for each of three seeds, a ladder of five learning rates
 * on the whole book, plus three of them on a small slice. Four kinds are
 * dealt in the game, each checked before it is:
 *   small     learning rate far too low: still crawling when the budget ends
 *   healthy   a sensible learning rate: falls fast, practice and unseen agree
 *   big       learning rate far too high: overshoots past guessing blind
 *   memorise  sensible rate, tiny slice of the book: practice falls, unseen rises
 * The rest are shown only as the real consequence of a player's choice.
 * Plus one long run for the reel: the healthy model, five times longer.
 *
 * Seeded throughout, so a rerun writes this file byte for byte.
 *
 * Input: data/raw/alice.txt (Project Gutenberg ebook 11, public domain).
 *   curl -Lo data/raw/alice.txt https://www.gutenberg.org/files/11/11-0.txt
 *
 * Run: node data/scripts/build-write.mjs   (about fifteen minutes)
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const IN = resolve(ROOT, "data/raw/alice.txt");
const OUT = resolve(ROOT, "public/data/write.json");

/* ------------------------------------------------------------- the text -- */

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
/* The last tenth of the book is never trained on. */
const SPLIT = Math.floor(DATA.length * 0.9);

/* ------------------------------------------------------------ the model -- */

const CONTEXT = 5; // characters it can see
const EMBED = 10; // numbers per character
const HIDDEN = 128; // neurons in the one hidden layer
const BATCH = 32;
const STEPS = 4000;
const EVERY = 100; // record the loss every this many steps
const EVAL_POSITIONS = 2000;
const SEED = 20260802;

const PARAMS =
  V * EMBED + CONTEXT * EMBED * HIDDEN + HIDDEN + HIDDEN * V + V;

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

const round4 = (x) => Math.round(x * 10000) / 10000;

function train({
  learningRate,
  seed,
  trainChars = null,
  checkpoints = [],
  steps = STEPS,
  decayAt = null,
}) {
  const r = rng(SEED + seed);
  const gauss = () => {
    let u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  };
  const trainEnd = trainChars ? CONTEXT + trainChars : SPLIT;
  const IN_W = CONTEXT * EMBED;

  /* Initialisation as in makemore Part 2/3: unit-variance embeddings, tanh
     gain over sqrt(fan-in) on the hidden layer, a nearly silent output layer
     so the untrained model starts at exactly "guessing blind". */
  const Emb = new Float64Array(V * EMBED).map(() => gauss());
  const W1 = new Float64Array(IN_W * HIDDEN).map(
    () => (gauss() * (5 / 3)) / Math.sqrt(IN_W),
  );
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

  /** Forward pass on a window of character ids; leaves probabilities in p. */
  function forward(ids) {
    for (let c = 0; c < CONTEXT; c++)
      for (let e = 0; e < EMBED; e++) x[c * EMBED + e] = Emb[ids[c] * EMBED + e];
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

  /** Mean surprise, in nats, over a fixed set of positions. */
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

  /** What it writes, starting from a blank line. Same seed every time, so
   *  two samples differ only because the model did. */
  function write(n) {
    const rs = rng(SEED + 777);
    const buf = new Array(CONTEXT).fill(INDEX[" "]);
    let out = "";
    for (let i = 0; i < n; i++) {
      forward(buf);
      let u = rs();
      let k = 0;
      for (; k < V - 1; k++) {
        u -= p[k];
        if (u <= 0) break;
      }
      out += ALPHABET[k];
      buf.shift();
      buf.push(k);
    }
    return out;
  }

  const curve = [];
  const samples = [];
  const record = (step) => {
    const tr = loss(0, trainEnd, SEED + 1);
    const ho = loss(SPLIT, DATA.length, SEED + 2);
    /* A run that has gone to infinity stops being recorded: JSON has no
       Infinity, and the chart already says where it left. */
    if (!Number.isFinite(tr) || !Number.isFinite(ho)) return false;
    curve.push([step, round4(tr), round4(ho)]);
    if (checkpoints.includes(step))
      samples.push({ step, train: round4(tr), heldOut: round4(ho), text: write(SAMPLE_CHARS) });
    return true;
  };

  record(0);
  for (let step = 1; step <= steps; step++) {
    const rate = decayAt !== null && step > decayAt ? learningRate / 10 : learningRate;
    gEmb.fill(0);
    gW1.fill(0);
    gb1.fill(0);
    gW2.fill(0);
    gb2.fill(0);
    for (let b = 0; b < BATCH; b++) {
      const pos = CONTEXT + Math.floor(r() * (trainEnd - CONTEXT));
      const ids = windowAt(pos);
      forward(ids);
      /* d(loss)/d(logits) for softmax + cross-entropy: p minus the one-hot. */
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
      for (let c = 0; c < CONTEXT; c++)
        for (let e = 0; e < EMBED; e++) gEmb[ids[c] * EMBED + e] += dx[c * EMBED + e];
    }
    for (const [w, g] of [
      [Emb, gEmb],
      [W1, gW1],
      [b1, gb1],
      [W2, gW2],
      [b2, gb2],
    ])
      for (let i = 0; i < w.length; i++) w[i] -= rate * g[i];

    if (step % EVERY === 0 && !record(step)) break;
  }

  return { curve, samples, text: write(SAMPLE_CHARS) };
}

const SAMPLE_CHARS = 140;

/* ------------------------------------------------------------- the runs -- */

/*
 * Every seed gets a ladder of learning rates, each rung a real run, so that
 * whatever a player chooses ("smaller nudges", "bigger nudges", "more text"),
 * the game can show what that change really did: one rung down, one rung up,
 * or the same rung on the whole book instead of a slice. Same seed means the
 * same starting knobs, so each pair of runs differs in exactly one setting.
 *
 * Rung:     0 tiny   1 small   2 healthy   3 big   4 huge
 * Dealt:              small     healthy     big           (on the whole book)
 *                               memorise                  (on a slice)
 * Rungs 0 and 4, and the slice at rungs 1 and 3, are never dealt; they are
 * only ever shown as the consequence of a choice.
 */
const LADDERS = {
  1: { rates: [0.0001, 0.001, 0.1, 5, 50], slice: 2000 },
  2: { rates: [0.0002, 0.002, 0.2, 10, 100], slice: 3000 },
  3: { rates: [0.0005, 0.005, 0.3, 30, 300], slice: 2500 },
};
const DEALT = { 1: "small", 2: "healthy", 3: "big" };

const PLAN = [];
for (const [seedText, { rates, slice }] of Object.entries(LADDERS)) {
  const seed = Number(seedText);
  rates.forEach((learningRate, rung) =>
    PLAN.push({ id: `s${seed}-r${rung}`, seed, rung, data: "full", learningRate, kind: DEALT[rung] ?? null }),
  );
  for (const rung of [1, 2, 3])
    PLAN.push({
      id: `s${seed}-r${rung}-slice`,
      seed,
      rung,
      data: "slice",
      learningRate: rates[rung],
      trainChars: slice,
      kind: rung === 2 ? "memorise" : null,
    });
}

/* The reel: the healthy seed-1 model, trained five times longer, with the
   nudge cut to a tenth for the last quarter (the usual "decay"). */
const REEL = { seed: 1, learningRate: 0.1, steps: 20000, decayAt: 15000 };
const REEL_STEPS = [0, 100, 500, 2000, 20000];

const BLIND = Math.log(V);
const last = (c) => c[c.length - 1];
const at = (c, frac) => c[Math.floor((c.length - 1) * frac)];

/** Each dealt kind has to look like what it is called, or it is not dealt. */
function honest(kind, curve, healthyEnd) {
  const [, tr, ho] = last(curve);
  switch (kind) {
    case "small":
      return ho > healthyEnd + 0.4 && ho < at(curve, 0.75)[2];
    case "healthy":
      return ho < BLIND - 1.3 && Math.abs(tr - ho) < 0.15;
    case "big":
      return curve.slice(1, 4).some(([, t, h]) => t > BLIND && h > BLIND);
    case "memorise": {
      const lowest = Math.min(...curve.map(([, , h]) => h));
      return tr < ho - 1 && ho > lowest + 0.3;
    }
  }
  return false;
}

/* Words of three letters or more that occur somewhere in the book: the
   honest, checkable sense of "it wrote a real word". */
const VOCAB = new Set(book.match(/[a-z]+/g));
function realWords(text) {
  const spans = [];
  let total = 0;
  for (const m of text.matchAll(/[a-z]+/g)) {
    if (m[0].length < 3) continue;
    total += 1;
    if (VOCAB.has(m[0])) spans.push([m.index, m.index + m[0].length]);
  }
  return { spans, real: spans.length, total };
}

/* Spans of the sample that appear word for word, 15 characters or more, in
   the text the run trained on: the checkable sense of "it recited". */
const COPY = 15;
function copied(text, source) {
  const hit = new Uint8Array(text.length);
  for (let i = 0; i + COPY <= text.length; i++)
    if (source.includes(text.slice(i, i + COPY))) hit.fill(1, i, i + COPY);
  const spans = [];
  for (let i = 0; i < text.length; i++) {
    if (!hit[i]) continue;
    let j = i;
    while (j < text.length && hit[j]) j++;
    spans.push([i, j]);
    i = j;
  }
  return { spans, chars: hit.reduce((a, b) => a + b, 0) };
}
const trainedOn = (trainChars) => book.slice(0, CONTEXT + trainChars);

const runs = [];
for (const plan of PLAN) {
  const t0 = Date.now();
  const { curve, text } = train(plan);
  console.log(
    `${plan.id.padEnd(13)} lr ${String(plan.learningRate).padEnd(6)} end ${last(curve).slice(1).join(" / ")}  ${((Date.now() - t0) / 1000).toFixed(0)}s`,
  );
  runs.push({ ...plan, trainChars: plan.trainChars ?? SPLIT - CONTEXT, curve, text });
}

const healthyEnd = Math.max(
  ...runs.filter((r) => r.kind === "healthy").map((r) => last(r.curve)[2]),
);
for (const run of runs) {
  if (run.kind && !honest(run.kind, run.curve, healthyEnd)) {
    console.warn(`not dealt: ${run.id} does not show "${run.kind}"`);
    run.kind = null;
  }
}
for (const kind of ["small", "healthy", "big", "memorise"])
  if (!runs.some((r) => r.kind === kind)) throw new Error(`no honest ${kind} run`);

const t0 = Date.now();
const reelRun = train({ ...REEL, checkpoints: REEL_STEPS });
console.log(`reel end ${last(reelRun.curve).slice(1).join(" / ")}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);

const out = {
  corpus: {
    title: "Alice's Adventures in Wonderland",
    author: "Lewis Carroll",
    url: "https://www.gutenberg.org/ebooks/11",
    licence: "Public domain",
    chars: DATA.length,
    trainChars: SPLIT,
    heldOutChars: DATA.length - SPLIT,
    alphabet: ALPHABET.join(""),
  },
  model: {
    context: CONTEXT,
    embed: EMBED,
    hidden: HIDDEN,
    params: PARAMS,
    batch: BATCH,
    steps: STEPS,
    every: EVERY,
    evalPositions: EVAL_POSITIONS,
    optimiser: "Plain stochastic gradient descent, one fixed learning rate per run",
    reference:
      "Bengio, Ducharme, Vincent & Jauvin (2003), A Neural Probabilistic Language Model",
  },
  /** ln(alphabet size): the loss of a model that spreads its bet evenly. */
  blind: round4(BLIND),
  reel: {
    ...REEL,
    curve: reelRun.curve,
    checkpoints: reelRun.samples.map((c) => ({ ...c, words: realWords(c.text) })),
  },
  runs: runs.map((r) => ({
    ...r,
    words: realWords(r.text),
    copied: copied(r.text, trainedOn(r.trainChars)),
  })),
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out) + "\n");
console.log(`wrote ${OUT}: ${runs.length} runs, ${PARAMS} parameters, blind ${out.blind}`);
