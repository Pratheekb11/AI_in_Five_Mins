/**
 * Generates public/data/transformer.json
 *
 * AI engineer, chapter 11: attention and the transformer block.
 *
 * A small GPT (lib/transformer.mjs: 2 blocks, 4 heads, 32 numbers per
 * position) trained on the same nine tenths of Alice as chapters 8 and 9, and
 * scored on the same 2,000 held-back letters, so every number sits on one
 * scale with chapter 9's net.
 *
 *   windows    how many letters it can see, 1 to 128, against chapter 9's net
 *              reading the same number of letters back (from embed.json)
 *   parts      the block with one part taken out at a window of 32: the
 *              position rows, attention, the MLP, the skips, the layernorms
 *   heads      what each attention head of the window-32 model looks at, on
 *              a passage from the held-back pages
 *   kv         the memory a model keeps per token while it writes, for this
 *              model, GPT-2 and Llama 3.1 70B, from their published configs
 *
 * Every setting is trained from three seeds. Each run is cached under
 * data/raw/cache/transformer/, so an interrupted build picks up where it
 * stopped; delete that folder to train everything again. Seeded throughout,
 * so a rerun writes this file byte for byte.
 *
 * Before training anything it checks its own backward pass against finite
 * differences, for every part switched on and off, and stops if they disagree.
 *
 * Input: data/raw/alice.txt (see build-write.mjs), public/data/embed.json.
 * Run: node data/scripts/build-transformer.mjs   (about two hours on 4 cores)
 */

import { fork } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CONTEXT, EVAL_POSITIONS, loadBook, rng, round4, SEED } from "./lib/charModel.mjs";
import { gradCheck, lookAt, makeModel, paramCount, score, train } from "./lib/transformer.mjs";

const HERE = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(HERE), "../..");
const IN = resolve(ROOT, "data/raw/alice.txt");
const CACHE = resolve(ROOT, "data/raw/cache/transformer");
const OUT = resolve(ROOT, "public/data/transformer.json");

const SEEDS = [1, 2, 3];
const STEPS = 6000;
const RATE = 0.01;
const WARMUP = 100;
/** Predictions per nudge, whatever the window: ⌈TOKENS / window⌉ windows. */
const TOKENS = 512;
const D = 32;
const HEADS = 4;
const LAYERS = 2;
const WINDOWS = [1, 2, 4, 8, 16, 32, 64, 128];
/** The window the parts are taken out at, and the heads are read at. */
const MAIN = 32;
const PARTS = ["pos", "attn", "mlp", "residual", "norm"];
const LONGEST = Math.max(...WINDOWS);

const rateAt = (t) =>
  RATE * Math.min(1, (t + 1) / WARMUP) * (0.1 + (0.9 * (1 + Math.cos((Math.PI * t) / STEPS))) / 2);

/** The positions chapter 1's loss() scores: same generator, same order. */
function positions(seedE, lo, hi) {
  const re = rng(seedE);
  return Array.from({ length: EVAL_POSITIONS }, () => lo + CONTEXT + Math.floor(re() * (hi - lo - CONTEXT)));
}

const key = (j) => `w${j.window}${j.off ? `-no-${j.off}` : ""}-s${j.seed}`;
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/* ------------------------------------------------------------ one child -- */

if (process.argv[2] === "--one") {
  const job = JSON.parse(process.argv[3]);
  const book = await loadBook(IN);
  const held = positions(SEED + 2, book.SPLIT, book.DATA.length);
  const practice = positions(SEED + 1, 0, book.SPLIT).filter((p) => p >= LONGEST);
  const cfg = { V: book.V, T: job.window, d: D, layers: LAYERS, heads: HEADS, parts: job.off ? { [job.off]: false } : {} };
  const model = makeModel(cfg, SEED + 100 * job.seed);
  const curve = [];
  const every = 500;
  /* Held-out loss along the way, on the first 500 held-out letters, for the main run only. */
  const probe = held.slice(0, 500);
  train(model, {
    DATA: book.DATA,
    split: book.SPLIT,
    steps: STEPS,
    tokens: TOKENS,
    rateAt,
    seed: SEED + 100 * job.seed + 7,
    onStep: job.curve
      ? (st) => {
          if ((st + 1) % every === 0) curve.push([st + 1, round4(mean(score(model, book.DATA, probe)))]);
        }
      : undefined,
  });
  const result = {
    heldOut: round4(mean(score(model, book.DATA, held))),
    practice: round4(mean(score(model, book.DATA, practice))),
    curve,
    weights: job.keep ? Object.fromEntries(Object.entries(model.P).map(([k, v]) => [k, Array.from(v)])) : null,
  };
  await writeFile(resolve(CACHE, `${key(job)}.json`), JSON.stringify(result));
  process.exit(0);
}

/* ---------------------------------------------------------- the plan -- */

for (const parts of [{}, ...PARTS.map((p) => ({ [p]: false }))]) {
  const worst = gradCheck(parts);
  if (!(worst < 1e-3)) throw new Error(`backward pass disagrees with finite differences: ${JSON.stringify(parts)} ${worst}`);
}

await mkdir(CACHE, { recursive: true });
const BOOK = await loadBook(IN);
const { ALPHABET, V, DATA, SPLIT } = BOOK;

const PLAN = [
  ...WINDOWS.flatMap((window) =>
    SEEDS.map((seed) => ({ window, seed, keep: window === MAIN && seed === 1, curve: window === MAIN && seed === 1 })),
  ),
  ...PARTS.flatMap((off) => SEEDS.map((seed) => ({ window: MAIN, off, seed }))),
];

async function runAll(plan) {
  const todo = plan.filter((j) => !existsSync(resolve(CACHE, `${key(j)}.json`)));
  let next = 0;
  const lanes = Array.from({ length: Math.min(availableParallelism(), todo.length) }, async () => {
    while (next < todo.length) {
      const j = todo[next++];
      const t0 = Date.now();
      await new Promise((ok, fail) => {
        const child = fork(HERE, ["--one", JSON.stringify(j)]);
        child.on("exit", (code) => (code ? fail(new Error(`${key(j)} exited ${code}`)) : ok()));
      });
      process.stderr.write(`${key(j)} done in ${Math.round((Date.now() - t0) / 1000)}s\n`);
    }
  });
  await Promise.all(lanes);
  return Object.fromEntries(plan.map((j) => [key(j), JSON.parse(readFileSync(resolve(CACHE, `${key(j)}.json`), "utf8"))]));
}

const R = await runAll(PLAN);
const summary = (j) => {
  const runs = SEEDS.map((seed) => R[key({ ...j, seed })]);
  return {
    heldOut: round4(mean(runs.map((r) => r.heldOut))),
    practice: round4(mean(runs.map((r) => r.practice))),
    perSeed: runs.map((r) => r.heldOut),
  };
};

/* ------------------------------------------------- chapter 9's net -- */

const embed = JSON.parse(readFileSync(resolve(ROOT, "public/data/embed.json"), "utf8"));
const net = embed.backs.map((b) => ({ back: b.back, heldOut: b.heldOut, practice: b.practice, params: null }));
/* Chapter 9's net: 10 numbers per character, 128 hidden neurons. */
for (const n of net) n.params = V * 10 + n.back * 10 * 128 + 128 + 128 * V + V;

const cfgOf = (window, parts = {}) => ({ V, T: window, d: D, layers: LAYERS, heads: HEADS, parts });
const windows = WINDOWS.map((window) => ({
  window,
  ...summary({ window }),
  params: paramCount(cfgOf(window)),
  /* Query-key scores one letter's prediction needs, in every head of every block. */
  scores: window * HEADS * LAYERS,
}));

const full = summary({ window: MAIN });
const parts = [
  { off: null, ...full, params: paramCount(cfgOf(MAIN)) },
  ...PARTS.map((off) => ({ off, ...summary({ window: MAIN, off }), params: paramCount(cfgOf(MAIN, { [off]: false })) })),
];

/* ------------------------------------------------------------ heads -- */

/* The window-32 model from seed 1, rebuilt from its kept weights. */
const main = makeModel(cfgOf(MAIN), 0);
for (const [k, v] of Object.entries(R[key({ window: MAIN, seed: 1 })].weights)) main.P[k].set(v);

/** What each head attends to, averaged over many windows of held-out text. */
function headHabits() {
  const re = rng(SEED + 31);
  const L = MAIN;
  const tally = Array.from({ length: LAYERS }, () =>
    Array.from({ length: HEADS }, () => ({ self: 0, previous: 0, wordStart: 0, sameChar: 0, afterSame: 0, n: 0 })),
  );
  const SPACE = ALPHABET.indexOf(" ");
  for (let w = 0; w < 300; w++) {
    const s0 = SPLIT + Math.floor(re() * (DATA.length - SPLIT - L));
    const ids = Array.from(DATA.subarray(s0, s0 + L));
    const { att } = lookAt(main, ids);
    for (let l = 0; l < LAYERS; l++)
      for (let h = 0; h < HEADS; h++)
        for (let t = 8; t < L; t++) {
          const row = att[l][h][t];
          const tl = tally[l][h];
          tl.n += 1;
          tl.self += row[t];
          tl.previous += row[t - 1];
          /* The first letter of the word position t is in (or the space before it). */
          let u = t;
          while (u > 0 && ids[u - 1] !== SPACE) u -= 1;
          tl.wordStart += u === t ? 0 : row[u];
          for (let v = 0; v < t; v++) {
            if (ids[v] === ids[t]) tl.sameChar += row[v];
            if (v > 0 && ids[v - 1] === ids[t]) tl.afterSame += row[v];
          }
        }
  }
  return tally.map((hs) =>
    hs.map((t) => ({
      self: round4(t.self / t.n),
      previous: round4(t.previous / t.n),
      wordStart: round4(t.wordStart / t.n),
      sameChar: round4(t.sameChar / t.n),
      afterSame: round4(t.afterSame / t.n),
    })),
  );
}

/** A passage from the held-back pages, and every head's weights on it. */
const PASSAGE_AT = DATA.length - Math.floor((DATA.length - SPLIT) / 2);
function passage() {
  /* Start at a word boundary so the window reads cleanly. */
  let s0 = PASSAGE_AT;
  while (ALPHABET[DATA[s0 - 1]] !== " ") s0 += 1;
  const ids = Array.from(DATA.subarray(s0, s0 + MAIN));
  const { att, p } = lookAt(main, ids);
  const order = [...p.keys()].sort((a, b) => p[b] - p[a]);
  return {
    text: ids.map((i) => ALPHABET[i]).join(""),
    next: ALPHABET[DATA[s0 + MAIN]],
    bets: order.slice(0, 5).map((k) => [ALPHABET[k], round4(p[k])]),
    att: att.map((hs) => hs.map((rows) => rows.map((r) => r.map(round4)))),
  };
}

/* --------------------------------------------------------------- kv -- */

/* Memory kept per token while a model writes: a key and a value for every
   key-value head in every block, two bytes a number at 16-bit precision. */
const kvBytes = ({ layers, kvHeads, headDim }) => 2 * layers * kvHeads * headDim * 2;
const KV = [
  { model: "This chapter's model", layers: LAYERS, kvHeads: HEADS, headDim: D / HEADS, context: MAIN, weights: paramCount(cfgOf(MAIN)), source: "this build" },
  { model: "GPT-2 small", layers: 12, kvHeads: 12, headDim: 64, context: 1024, weights: 124e6, source: "openai/gpt-2 src/model.py; 124M is the name of the released checkpoint" },
  {
    model: "Llama 3.1 70B",
    layers: 80,
    kvHeads: 8,
    queryHeads: 64,
    headDim: 8192 / 64,
    context: 131072,
    weights: 70e9,
    source: "meta-llama/llama-models models/sku_list.py and MODEL_CARD.md",
  },
].map((m) => ({ ...m, bytesPerToken: kvBytes(m), bytesFull: kvBytes(m) * m.context }));

/* ------------------------------------------------------------- write -- */

const out = {
  corpus: { title: "Alice's Adventures in Wonderland", characters: DATA.length, train: SPLIT, alphabet: V },
  evalPositions: EVAL_POSITIONS,
  model: { d: D, heads: HEADS, layers: LAYERS, mlp: 4 * D, steps: STEPS, tokensPerStep: TOKENS, rate: RATE, seeds: SEEDS.length },
  blind: round4(Math.log(V)),
  windows,
  net,
  main: MAIN,
  parts,
  curve: R[key({ window: MAIN, seed: 1 })].curve,
  habits: headHabits(),
  passage: passage(),
  kv: KV,
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out));
console.log(JSON.stringify({ windows: windows.map((w) => [w.window, w.heldOut]), parts: parts.map((p) => [p.off, p.heldOut]) }));
