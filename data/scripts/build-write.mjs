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
 * Twelve runs, in four kinds, each checked before it is kept:
 *   small     learning rate far too low: still crawling when the budget ends
 *   healthy   a sensible learning rate: falls fast, practice and unseen agree
 *   big       learning rate far too high: overshoots past guessing blind
 *   memorise  sensible rate, tiny slice of the book: practice falls, unseen rises
 *
 * A broken run and its fix share a seed, so they start from the same knobs,
 * and differ in exactly one setting: the learning rate, or for a memorising
 * run the amount of text. That is why each memorising run borrows the learning
 * rate of the healthy run with its seed.
 *
 * Seeded throughout, so a rerun writes this file byte for byte.
 *
 * Input: data/raw/alice.txt (Project Gutenberg ebook 11, public domain).
 *   curl -Lo data/raw/alice.txt https://www.gutenberg.org/files/11/11-0.txt
 *
 * Run: node data/scripts/build-write.mjs   (about ten minutes)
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

function train({ learningRate, seed, trainChars = null, checkpoints = [] }) {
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
    curve.push([step, round4(tr), round4(ho)]);
    if (checkpoints.includes(step))
      samples.push({ step, train: round4(tr), heldOut: round4(ho), text: write(SAMPLE_CHARS) });
    return Number.isFinite(tr) && Number.isFinite(ho);
  };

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
      for (let i = 0; i < w.length; i++) w[i] -= learningRate * g[i];

    if (step % EVERY === 0 && !record(step)) break;
  }

  return { curve, samples, text: write(SAMPLE_CHARS) };
}

const SAMPLE_CHARS = 140;

/* ------------------------------------------------------------- the runs -- */

const PLAN = [
  { id: "small-a", kind: "small", learningRate: 0.001, seed: 1 },
  { id: "small-b", kind: "small", learningRate: 0.002, seed: 2 },
  { id: "small-c", kind: "small", learningRate: 0.005, seed: 3 },
  { id: "healthy-a", kind: "healthy", learningRate: 0.1, seed: 1 },
  { id: "healthy-b", kind: "healthy", learningRate: 0.2, seed: 2 },
  { id: "healthy-c", kind: "healthy", learningRate: 0.3, seed: 3 },
  { id: "big-a", kind: "big", learningRate: 5, seed: 1 },
  { id: "big-b", kind: "big", learningRate: 10, seed: 2 },
  { id: "big-c", kind: "big", learningRate: 30, seed: 3 },
  { id: "memorise-a", kind: "memorise", learningRate: 0.1, seed: 1, trainChars: 2000 },
  { id: "memorise-b", kind: "memorise", learningRate: 0.2, seed: 2, trainChars: 3000 },
  { id: "memorise-c", kind: "memorise", learningRate: 0.3, seed: 3, trainChars: 2500 },
];

/** The healthy run the reel replays, with the model's writing along the way. */
const REEL_RUN = "healthy-a";
const REEL_STEPS = [0, 100, 500, 1500, 4000];

const BLIND = Math.log(V);

const last = (c) => c[c.length - 1];
const at = (c, frac) => c[Math.floor((c.length - 1) * frac)];

/** Each kind has to look like what it is called, or the run is dropped. */
function honest(kind, curve, healthyEnd) {
  const [, tr, ho] = last(curve);
  switch (kind) {
    case "small":
      return ho > healthyEnd + 0.4 && ho < at(curve, 0.75)[2];
    case "healthy":
      return ho < BLIND - 1.3 && Math.abs(tr - ho) < 0.15;
    case "big":
      return curve.slice(1).some(([, t, h]) => t > BLIND && h > BLIND);
    case "memorise": {
      const lowest = Math.min(...curve.map(([, , h]) => h));
      return tr < ho - 1 && ho > lowest + 0.3;
    }
  }
  return false;
}

const runs = [];
for (const plan of PLAN) {
  const t0 = Date.now();
  const { curve, samples, text } = train({
    ...plan,
    checkpoints: plan.id === REEL_RUN ? REEL_STEPS : [],
  });
  console.log(
    `${plan.id.padEnd(11)} lr ${String(plan.learningRate).padEnd(5)} end ${last(curve).slice(1).join(" / ")}  ${((Date.now() - t0) / 1000).toFixed(0)}s`,
  );
  runs.push({ ...plan, trainChars: plan.trainChars ?? SPLIT - CONTEXT, curve, text, samples });
}

const healthyEnd = Math.max(
  ...runs.filter((r) => r.kind === "healthy").map((r) => last(r.curve)[2]),
);
const kept = runs.filter((r) => {
  const ok = honest(r.kind, r.curve, healthyEnd);
  if (!ok) console.warn(`dropped ${r.id}: its curve does not show "${r.kind}"`);
  return ok;
});
for (const kind of ["small", "healthy", "big", "memorise"])
  if (!kept.some((r) => r.kind === kind)) throw new Error(`no honest ${kind} run`);

const reelRun = kept.find((r) => r.id === REEL_RUN);
if (!reelRun) throw new Error("reel run was dropped");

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
  reel: { run: REEL_RUN, checkpoints: reelRun.samples },
  runs: kept.map(({ samples: _s, ...r }) => r),
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out) + "\n");
console.log(`wrote ${OUT}: ${kept.length} runs, ${PARAMS} parameters, blind ${out.blind}`);
