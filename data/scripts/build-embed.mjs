/**
 * Generates public/data/embed.json
 *
 * AI engineer, chapter 9: embeddings and context.
 *
 * Chapter 1's model (lib/charModel.mjs) trained with chapter 7's best setting
 * (Adam, rate 0.01 falling to a tenth, 6,000 nudges of 32 letters), on the
 * same nine tenths of Alice, and scored on the same 2,000 held-back letters
 * as chapter 8, so every number here sits on one scale with its count tables.
 *
 *   sizes    how many numbers each character gets (its embedding), 5 back
 *   backs    how many letters back the net reads, 10 numbers each, against
 *            the count table reading the same number of letters
 *   map      a net with 2 numbers per character, so its embedding is a map
 *            with no projection: where every character sits as it trains
 *   near     in the 10-number nets, each character's nearest neighbours
 *   words    the same "alike" measured on GloVe's word vectors, for the
 *            closer: opposites that are used alike sit close
 *
 * Every setting is trained from three seeds. Seeded throughout, so a rerun
 * writes this file byte for byte.
 *
 * Input: data/raw/alice.txt (see build-write.mjs) and
 *        data/raw/glove.6B.50d.txt (see build-embeddings.mjs).
 * Run: node data/scripts/build-embed.mjs   (about ten minutes on 8 cores)
 */

import { fork } from "node:child_process";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CONTEXT, EMBED, EVAL_POSITIONS, loadBook, makeTrainer, rng, round4, SEED } from "./lib/charModel.mjs";

const HERE = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(HERE), "../..");
const IN = resolve(ROOT, "data/raw/alice.txt");
const GLOVE = resolve(ROOT, "data/raw/glove.6B.50d.txt");
/** Word pairs for the closer: opposites against near-synonyms. */
const WORD_PAIRS = [
  ["hot", "cold"],
  ["hot", "warm"],
  ["good", "bad"],
  ["good", "fine"],
];
const OUT = resolve(ROOT, "public/data/embed.json");

const SEEDS = [1, 2, 3];
const STEPS = 6000;
const RATE = 0.01;
const SIZES = [1, 2, 3, 5, 10, 20];
const BACKS = [1, 2, 3, 5, 8, 12, 16];
const MAP_AT = [0, 100, 300, 1000, 2000, 6000];
/** The pinch of fake counts every count table gets, as in chapter 8. */
const PINCH = 0.1;
const LONGEST = Math.max(...BACKS);
/** Pairs the game asks about: two that do the same job, two that sit side by
 *  side in text, two that sit side by side in the alphabet, two vowels. */
const PAIRS = ["?!", "th", "ab", "ae", " -", " e", " ."];
/** Groups the map colours: characters that do the same job in a sentence. */
const GROUPS = [
  { id: "vowels", chars: "aeiou" },
  { id: "enders", chars: ".!?" },
  { id: "punctuation", chars: ".,;:!?" },
];
/** Characters whose followers the page quotes. */
const FOLLOWED = ["?", "!", ".", ",", " ", "-", "t", "h"];

const cosine = (lr, steps, floor) => (t) =>
  lr * (floor + ((1 - floor) * (1 + Math.cos((Math.PI * t) / steps))) / 2);

/** The positions chapter 1's loss() scores: same generator, same order. */
function positions(seedE, lo, hi) {
  const re = rng(seedE);
  return Array.from({ length: EVAL_POSITIONS }, () => lo + CONTEXT + Math.floor(re() * (hi - lo - CONTEXT)));
}

/* ------------------------------------------------------------ one child -- */

if (process.argv[2] === "--one") {
  const job = JSON.parse(process.argv[3]);
  const book = await loadBook(IN);
  const held = positions(SEED + 2, book.SPLIT, book.DATA.length);
  /* Pages it trained on: chapter 1's practice positions, less any too close to
     the start of the book for the longest lead-in, so every net is scored on
     the same letters. */
  const practice = positions(SEED + 1, 0, book.SPLIT).filter((p) => p >= LONGEST);
  const run = makeTrainer(book)({
    seed: job.seed,
    learningRate: RATE,
    steps: STEPS,
    every: STEPS,
    optimizer: "adam",
    rateAt: cosine(RATE, STEPS, 0.1),
    context: job.back,
    embed: job.size,
    scoreAt: [...held, ...practice],
    embedAt: job.map ? MAP_AT : [STEPS],
  });
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  process.send({
    heldOut: round4(mean(run.scored.slice(0, held.length))),
    practice: round4(mean(run.scored.slice(held.length))),
    embeddings: run.embeddings,
  });
  process.exit(0);
}

/* ---------------------------------------------------------- the plan -- */

const BOOK = await loadBook(IN);
const { ALPHABET, V, DATA, SPLIT } = BOOK;
const HELD = positions(SEED + 2, SPLIT, DATA.length);
const PRACTICE = positions(SEED + 1, 0, SPLIT).filter((p) => p >= LONGEST);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

const key = (j) => `${j.size}x${j.back}${j.map ? "map" : ""}`;
const CONFIGS = new Map();
for (const size of SIZES) CONFIGS.set(key({ size, back: CONTEXT }), { size, back: CONTEXT });
for (const back of BACKS) CONFIGS.set(key({ size: EMBED, back }), { size: EMBED, back });
CONFIGS.set(key({ size: 2, back: CONTEXT, map: true }), { size: 2, back: CONTEXT, map: true });
const PLAN = [...CONFIGS.values()].flatMap((c) => SEEDS.map((seed) => ({ ...c, seed })));

/** Runs the plan, a core at a time, in children. */
async function runAll(plan) {
  const out = new Array(plan.length);
  let next = 0;
  const lanes = Array.from({ length: Math.min(availableParallelism(), plan.length) }, async () => {
    while (next < plan.length) {
      const i = next++;
      out[i] = await new Promise((ok, fail) => {
        const child = fork(HERE, ["--one", JSON.stringify(plan[i])]);
        child.on("message", ok);
        child.on("exit", (code) => code && fail(new Error(`${key(plan[i])} seed ${plan[i].seed} exited ${code}`)));
      });
      process.stderr.write(`${key(plan[i])} seed ${plan[i].seed}: ${out[i].heldOut}\n`);
    }
  });
  await Promise.all(lanes);
  return out;
}

const results = await runAll(PLAN);
const runsOf = (c) => results.filter((_, i) => key(PLAN[i]) === key(c));
const summary = (c) => {
  const mine = runsOf(c);
  return {
    heldOut: round4(mean(mine.map((r) => r.heldOut))),
    practice: round4(mean(mine.map((r) => r.practice))),
    perSeed: mine.map((r) => r.heldOut),
  };
};

/* ------------------------------------------------------ count tables -- */

const leadIn = (n, p) => DATA.subarray(p - n, p).join(",");
function countTable(n) {
  const rows = new Map();
  for (let p = n; p < SPLIT; p++) {
    const k = leadIn(n, p);
    let row = rows.get(k);
    if (!row) rows.set(k, (row = { counts: new Float64Array(V), total: 0 }));
    row.counts[DATA[p]] += 1;
    row.total += 1;
  }
  return rows;
}
function tableScore(n, ps) {
  const t = countTable(n);
  return round4(
    mean(
      ps.map((p) => {
        const row = t.get(leadIn(n, p));
        return -Math.log(((row ? row.counts[DATA[p]] : 0) + PINCH) / ((row ? row.total : 0) + PINCH * V));
      }),
    ),
  );
}

/* ------------------------------------------------------- neighbours -- */

const vec = (numbers, size, c) => numbers.slice(c * size, (c + 1) * size);
const cos = (a, b) => {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return ab / Math.sqrt(aa * bb);
};
function nearest(numbers, size, c, n = 3) {
  return ALPHABET.map((_, j) => j)
    .filter((j) => j !== c)
    .sort((x, y) => cos(vec(numbers, size, c), vec(numbers, size, y)) - cos(vec(numbers, size, c), vec(numbers, size, x)))
    .slice(0, n)
    .map((j) => [ALPHABET[j], round4(cos(vec(numbers, size, c), vec(numbers, size, j)))]);
}

const sizes = SIZES.map((size) => ({ size, ...summary({ size, back: CONTEXT }) }));
const backs = BACKS.map((back) => ({
  back,
  ...summary({ size: EMBED, back }),
  table: tableScore(back, HELD),
  tablePractice: tableScore(back, PRACTICE),
}));

const tenRuns = runsOf({ size: EMBED, back: CONTEXT });
const near = ALPHABET.map((ch, c) => ({
  ch,
  bySeed: tenRuns.map((r) => nearest(r.embeddings.at(-1).numbers, EMBED, c)),
}));

/** Where b ranks among a's neighbours (1 is nearest), and their cosine. */
const rankOf = (numbers, size, a, b) => {
  const ia = ALPHABET.indexOf(a);
  const ib = ALPHABET.indexOf(b);
  const mine = cos(vec(numbers, size, ia), vec(numbers, size, ib));
  const closer = ALPHABET.filter((_, j) => j !== ia && j !== ib && cos(vec(numbers, size, ia), vec(numbers, size, j)) > mine).length;
  return { rank: closer + 1, cos: round4(mine) };
};
const pairs = PAIRS.map((pr) => ({
  pair: pr,
  bySeed: tenRuns.map((r) => rankOf(r.embeddings.at(-1).numbers, EMBED, pr[0], pr[1])),
}));

/* Each group's mean cosine within itself, and from its members to every
   letter outside it, in the 10-number nets. */
const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const groups = GROUPS.map((g) => ({
  id: g.id,
  chars: g.chars,
  bySeed: tenRuns.map((r) => {
    const n = r.embeddings.at(-1).numbers;
    const v = (c) => vec(n, EMBED, ALPHABET.indexOf(c));
    const inside = [];
    for (const a of g.chars) for (const b of g.chars) if (a < b) inside.push(cos(v(a), v(b)));
    const outside = [];
    for (const a of g.chars) for (const b of LETTERS) if (!g.chars.includes(b)) outside.push(cos(v(a), v(b)));
    return { within: round4(mean(inside)), outside: round4(mean(outside)) };
  }),
}));

const mapRuns = runsOf({ size: 2, back: CONTEXT, map: true });
const map = {
  ...summary({ size: 2, back: CONTEXT, map: true }),
  frames: mapRuns[0].embeddings.map((e) => ({
    step: e.step,
    points: ALPHABET.map((ch, c) => [ch, e.numbers[2 * c], e.numbers[2 * c + 1]]),
  })),
};

/* What follows each of a few characters in the training text: the share
   followed by a quote mark, and the commonest followers. */
const LETTER = /[a-z]/;
const follows = FOLLOWED.map((ch) => {
  const n = new Map();
  let total = 0;
  for (let p = 0; p < SPLIT - 1; p++) {
    if (ALPHABET[DATA[p]] !== ch) continue;
    total += 1;
    const next = ALPHABET[DATA[p + 1]];
    n.set(next, (n.get(next) ?? 0) + 1);
  }
  const letters = [...n].filter(([c]) => LETTER.test(c)).reduce((a, [, k]) => a + k, 0);
  return {
    ch,
    total,
    quote: n.get('"') ?? 0,
    letter: letters,
    top: [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3),
  };
});

/* GloVe 6B, 50 numbers per word: the cosine of each pair. */
const wanted = new Set(WORD_PAIRS.flat());
const glove = new Map();
for (const line of readFileSync(GLOVE, "utf8").split("\n")) {
  const sp = line.indexOf(" ");
  const w = line.slice(0, sp);
  if (wanted.has(w) && !glove.has(w)) glove.set(w, line.slice(sp + 1).split(" ").map(Number));
  if (glove.size === wanted.size) break;
}
const words = WORD_PAIRS.map(([a, b]) => ({ a, b, cos: round4(cos(glove.get(a), glove.get(b))) }));

const out = {
  corpus: { title: "Alice's Adventures in Wonderland", train: SPLIT, alphabet: ALPHABET.join("") },
  evalPositions: EVAL_POSITIONS,
  blind: round4(Math.log(V)),
  steps: STEPS,
  seeds: SEEDS.length,
  sizes,
  backs,
  near,
  pairs,
  groups,
  map,
  words,
  follows,
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, `${JSON.stringify(out)}\n`);
const pc = (l) => (100 * Math.exp(-l)).toFixed(2);
console.log("sizes", sizes.map((s) => [s.size, pc(s.practice), pc(s.heldOut), s.perSeed.map(pc).join("/")]));
console.log("backs", backs.map((b) => [b.back, pc(b.practice), pc(b.heldOut), "table", pc(b.tablePractice), pc(b.table)]));
console.log("map", pc(map.heldOut));
console.log(JSON.stringify(pairs), JSON.stringify(groups), JSON.stringify(words));
for (const n of near) console.log(JSON.stringify(n.ch), n.bySeed.map((s) => s.map(([c]) => c).join("")).join(" | "));
