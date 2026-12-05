/**
 * The character-level language model behind AI Engineer chapter 1, shared by
 * build-write.mjs (the reel and the run ladder) and build-write-grid.mjs (the
 * knob game). One model, so every run on the page is the same machine.
 *
 * The multi-layer perceptron of Bengio et al. 2003, in the shape Karpathy
 * builds in "makemore Part 2", trained with plain stochastic gradient descent
 * in plain JavaScript. Seeded throughout.
 */

import { readFile } from "node:fs/promises";

export const CONTEXT = 5; // characters it can see
export const EMBED = 10; // numbers per character
export const HIDDEN = 128; // neurons in the one hidden layer
export const BATCH = 32;
export const EVAL_POSITIONS = 2000;
export const SEED = 20260802;
export const SAMPLE_CHARS = 140;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const round4 = (x) => Math.round(x * 10000) / 10000;

/** Alice, lower-cased, reduced to a small alphabet, split nine tenths to one. */
export async function loadBook(path) {
  const raw = await readFile(path, "utf8");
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
  const PARAMS = V * EMBED + CONTEXT * EMBED * HIDDEN + HIDDEN + HIDDEN * V + V;
  return { book, ALPHABET, V, INDEX, DATA, SPLIT, PARAMS };
}

/** Returns train(): one seeded run of the model on this book. */
export function makeTrainer({ ALPHABET, V, INDEX, DATA, SPLIT }) {
  return function train({
    learningRate,
    seed,
    trainChars = null,
    checkpoints = [],
    steps,
    every,
    decayAt = null,
    accuracy = false,
    /* Chapter 7 only. Left at their defaults, every earlier run is unchanged
       to the byte: plain SGD, a batch of BATCH, the rate as given. */
    batch = BATCH,
    optimizer = "sgd",
    rateAt = null,
    /* Positions whose next-letter bets are recorded at each checkpoint, for
       the chapter 1 reel. Empty: samples are exactly as before. */
    probes = [],
    /* Chapter 8 only: held-out positions to score once training ends. Empty:
       the result is exactly as before. */
    scoreAt = [],
    /* Chapter 9 only: the model's size, and the steps at which to keep a copy
       of every character's numbers. At their defaults every earlier run is
       unchanged to the byte. */
    context: C = CONTEXT,
    embed: E = EMBED,
    hidden: H = HIDDEN,
    embedAt = [],
  }) {
    const r = rng(SEED + seed);
    const gauss = () => {
      let u = 0;
      while (u === 0) u = r();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
    };
    const trainEnd = trainChars ? C + trainChars : SPLIT;
    const IN_W = C * E;

    /* Initialisation as in makemore Part 2/3: unit-variance embeddings, tanh
       gain over sqrt(fan-in) on the hidden layer, a nearly silent output layer
       so the untrained model starts at exactly "guessing blind". */
    const Emb = new Float64Array(V * E).map(() => gauss());
    const W1 = new Float64Array(IN_W * H).map(
      () => (gauss() * (5 / 3)) / Math.sqrt(IN_W),
    );
    const b1 = new Float64Array(H).map(() => gauss() * 0.01);
    const W2 = new Float64Array(H * V).map(() => gauss() * 0.01);
    const b2 = new Float64Array(V);

    const x = new Float64Array(IN_W);
    const h = new Float64Array(H);
    const p = new Float64Array(V);
    const gEmb = new Float64Array(Emb.length);
    const gW1 = new Float64Array(W1.length);
    const gb1 = new Float64Array(H);
    const gW2 = new Float64Array(W2.length);
    const gb2 = new Float64Array(V);
    const dh = new Float64Array(H);
    const dx = new Float64Array(IN_W);
    /* Adam's running averages of each knob's nudge and of its square. */
    const PAIRS = [
      [Emb, gEmb],
      [W1, gW1],
      [b1, gb1],
      [W2, gW2],
      [b2, gb2],
    ];
    const adamM = optimizer === "adam" ? PAIRS.map(([w]) => new Float64Array(w.length)) : null;
    const adamV = optimizer === "adam" ? PAIRS.map(([w]) => new Float64Array(w.length)) : null;

    /** Forward pass on a window of character ids; leaves probabilities in p. */
    function forward(ids) {
      for (let c = 0; c < C; c++)
        for (let e = 0; e < E; e++) x[c * E + e] = Emb[ids[c] * E + e];
      for (let j = 0; j < H; j++) {
        let s = b1[j];
        for (let i = 0; i < IN_W; i++) s += x[i] * W1[i * H + j];
        h[j] = Math.tanh(s);
      }
      let m = -Infinity;
      for (let k = 0; k < V; k++) {
        let s = b2[k];
        for (let j = 0; j < H; j++) s += h[j] * W2[j * V + k];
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

    const windowAt = (pos) => DATA.subarray(pos - C, pos);

    /** Mean surprise, in nats, over a fixed set of positions, and the share
     *  of those positions where its likeliest next character was the real one. */
    function loss(lo, hi, seedE) {
      const re = rng(seedE);
      let s = 0;
      let right = 0;
      for (let i = 0; i < EVAL_POSITIONS; i++) {
        const pos = lo + C + Math.floor(re() * (hi - lo - C));
        forward(windowAt(pos));
        s -= Math.log(Math.max(p[DATA[pos]], 1e-300));
        let top = 0;
        for (let k = 1; k < V; k++) if (p[k] > p[top]) top = k;
        if (top === DATA[pos]) right += 1;
      }
      return [s / EVAL_POSITIONS, right / EVAL_POSITIONS];
    }

    /** What it writes, starting from a blank line. Same seed every time, so
     *  two samples differ only because the model did. */
    function write(n) {
      const rs = rng(SEED + 777);
      const buf = new Array(C).fill(INDEX[" "]);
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

    /** Its bets on the character after `pos`: the five biggest, and the real one's. */
    function probe(pos) {
      forward(windowAt(pos));
      const order = [...p.keys()].sort((a, b) => p[b] - p[a]);
      return {
        top: order.slice(0, 5).map((k) => [ALPHABET[k], round4(p[k])]),
        truth: round4(p[DATA[pos]]),
      };
    }

    const curve = [];
    const samples = [];
    const record = (step) => {
      const [tr, trAcc] = loss(0, trainEnd, SEED + 1);
      const [ho, hoAcc] = loss(SPLIT, DATA.length, SEED + 2);
      /* A run that has gone to infinity stops being recorded: JSON has no
         Infinity, and the chart already says where it left. */
      if (!Number.isFinite(tr) || !Number.isFinite(ho)) return false;
      curve.push(
        accuracy
          ? [step, round4(tr), round4(ho), round4(trAcc), round4(hoAcc)]
          : [step, round4(tr), round4(ho)],
      );
      if (checkpoints.includes(step)) {
        const sample = { step, train: round4(tr), heldOut: round4(ho), text: write(SAMPLE_CHARS) };
        if (probes.length) sample.probes = probes.map(probe);
        samples.push(sample);
      }
      return true;
    };

    const embeddings = [];
    const keep = (step) => {
      if (embedAt.includes(step)) embeddings.push({ step, numbers: Array.from(Emb, round4) });
    };
    record(0);
    keep(0);
    for (let step = 1; step <= steps; step++) {
      const rate = rateAt
        ? rateAt(step)
        : decayAt !== null && step > decayAt
          ? learningRate / 10
          : learningRate;
      gEmb.fill(0);
      gW1.fill(0);
      gb1.fill(0);
      gW2.fill(0);
      gb2.fill(0);
      for (let b = 0; b < batch; b++) {
        const pos = C + Math.floor(r() * (trainEnd - C));
        const ids = windowAt(pos);
        forward(ids);
        /* d(loss)/d(logits) for softmax + cross-entropy: p minus the one-hot. */
        p[DATA[pos]] -= 1;
        for (let k = 0; k < V; k++) p[k] /= batch;
        for (let k = 0; k < V; k++) gb2[k] += p[k];
        for (let j = 0; j < H; j++) {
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
          for (let j = 0; j < H; j++) {
            gW1[i * H + j] += x[i] * dh[j];
            s += W1[i * H + j] * dh[j];
          }
          dx[i] = s;
        }
        for (let c = 0; c < C; c++)
          for (let e = 0; e < E; e++) gEmb[ids[c] * E + e] += dx[c * E + e];
      }
      if (adamM) {
        /* Adam (Kingma & Ba 2014), with the paper's defaults and its bias
           correction. Each knob's nudge is divided by its own recent size. */
        const B1 = 0.9;
        const B2 = 0.999;
        const c1 = 1 - B1 ** step;
        const c2 = 1 - B2 ** step;
        PAIRS.forEach(([w, g], n) => {
          const m = adamM[n];
          const v = adamV[n];
          for (let i = 0; i < w.length; i++) {
            m[i] = B1 * m[i] + (1 - B1) * g[i];
            v[i] = B2 * v[i] + (1 - B2) * g[i] * g[i];
            w[i] -= (rate * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + 1e-8);
          }
        });
      } else
        for (const [w, g] of PAIRS)
          for (let i = 0; i < w.length; i++) w[i] -= rate * g[i];

      keep(step);
      if (step % every === 0 && !record(step)) break;
    }

    const result = { curve, samples, text: write(SAMPLE_CHARS) };
    if (embedAt.length) result.embeddings = embeddings;
    if (scoreAt.length)
      result.scored = scoreAt.map((pos) => {
        forward(windowAt(pos));
        return -Math.log(Math.max(p[DATA[pos]], 1e-300));
      });
    return result;
  };
}

/* Words of three letters or more that occur somewhere in the book: the
   honest, checkable sense of "it wrote a real word". */
export function realWordsIn(book) {
  const VOCAB = new Set(book.match(/[a-z]+/g));
  return function realWords(text) {
    const spans = [];
    let total = 0;
    for (const m of text.matchAll(/[a-z]+/g)) {
      if (m[0].length < 3) continue;
      total += 1;
      if (VOCAB.has(m[0])) spans.push([m.index, m.index + m[0].length]);
    }
    return { spans, real: spans.length, total };
  };
}

/* Spans of the sample that appear word for word, 15 characters or more, in
   the text the run trained on: the checkable sense of "it recited". */
export const COPY = 15;
export function copied(text, source) {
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
