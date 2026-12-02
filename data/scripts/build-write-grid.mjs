/**
 * Generates public/data/write-grid.json
 *
 * AI Engineer, chapter 1, the knob game. The same model as build-write.mjs,
 * trained once for every setting the game's two sliders can reach:
 *   nudge size   the learning rate, one fixed value per run
 *   text         how much of the book it may practise on
 * Whatever a player sets, the run they see is the real run at that setting.
 *
 * Each run is labelled by what it measurably did (see `kindOf`), and the game
 * judges missions on those labels, never on the slider positions.
 *
 * Runs in parallel, one child process per run. Each run is seeded, so a rerun
 * writes this file byte for byte whatever order the children finish in.
 *
 * Input: data/raw/alice.txt (see build-write.mjs).
 * Run: node data/scripts/build-write-grid.mjs   (about twenty minutes on 8 cores)
 */

import { fork } from "node:child_process";
import { availableParallelism } from "node:os";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CONTEXT, copied, EVAL_POSITIONS, loadBook, makeTrainer, realWordsIn, round4 } from "./lib/charModel.mjs";

const HERE = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(HERE), "../..");
const IN = resolve(ROOT, "data/raw/alice.txt");
const OUT = resolve(ROOT, "public/data/write-grid.json");
/* Every run is seeded, so a finished run can be kept and reused: changing the
   slider stops then costs only the runs that are new. Gitignored with data/raw. */
const CACHE = resolve(ROOT, "data/raw/write-grid-cache");

const BOOK = await loadBook(IN);
const { book, ALPHABET, DATA, SPLIT } = BOOK;

const STEPS = 20000;
const EVERY = 250;
/* The text it writes at these steps plays while the curve draws. */
const FRAMES = [500, 2000, 8000, STEPS];
const SEED_OF_GRID = 1;

/** The nudge-size slider, smallest to largest. */
/* 1 was trained and dropped: its runs sat a hundredth away from a label's
   line, so which side they fell on said nothing. */
const RATES = [0.00003, 0.0003, 0.003, 0.03, 0.1, 0.3, 3, 10];
/** The text slider, in characters. A printed page of Alice is about 2,000. */
const PAGE = 2000;
const SIZES = [1, 8, 32, null].map((pages) => (pages ? pages * PAGE : SPLIT - CONTEXT));

const PLAN = RATES.flatMap((learningRate, r) =>
  SIZES.map((trainChars, s) => ({ id: `r${r}-s${s}`, r, s, learningRate, trainChars })),
);

/* ------------------------------------------------------------ one child -- */

if (process.argv[2] === "--one") {
  const plan = PLAN[Number(process.argv[3])];
  const train = makeTrainer(BOOK);
  const t0 = Date.now();
  const run = train({
    seed: SEED_OF_GRID,
    learningRate: plan.learningRate,
    trainChars: plan.trainChars,
    steps: STEPS,
    every: EVERY,
    checkpoints: FRAMES,
    accuracy: true,
  });
  process.send({ ...run, seconds: Math.round((Date.now() - t0) / 1000) });
  process.exit(0);
}

/* ------------------------------------------------------------- the pool -- */

const cacheFile = (p) => resolve(CACHE, `${p.learningRate}-${p.trainChars}-${STEPS}-${EVERY}-${SEED_OF_GRID}-${FRAMES.join("_")}-acc.json`);

async function runChild(i) {
  const file = cacheFile(PLAN[i]);
  const kept = await readFile(file, "utf8").then(JSON.parse, () => null);
  if (kept) return kept;
  const run = await spawnRun(i);
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, JSON.stringify(run));
  return run;
}

function spawnRun(i) {
  return new Promise((ok, fail) => {
    const child = fork(HERE, ["--one", String(i)]);
    let got = null;
    child.on("message", (m) => (got = m));
    child.on("exit", (code) => (code === 0 && got ? ok(got) : fail(new Error(`run ${i} exited ${code}`))));
  });
}

const results = new Array(PLAN.length);
let next = 0;
const workers = Math.max(1, availableParallelism() - 1);
await Promise.all(
  Array.from({ length: workers }, async () => {
    while (next < PLAN.length) {
      const i = next++;
      results[i] = await runChild(i);
      const p = PLAN[i];
      const end = results[i].curve.at(-1);
      console.log(`${p.id.padEnd(6)} lr ${String(p.learningRate).padEnd(5)} chars ${String(p.trainChars).padEnd(6)} end ${end.slice(1).join(" / ")} at ${end[0]}  ${results[i].seconds}s`);
    }
  }),
);

/* ------------------------------------------------------------ the labels -- */

const BLIND = Math.log(ALPHABET.length);
const realWords = realWordsIn(book);
const trainedOn = (chars) => book.slice(0, CONTEXT + chars);

/**
 * What a run did, read off its own measurements, in this order:
 *   broke       the PRACTICE line went above guessing blind, or to infinity:
 *               the nudges overshot. (The new-text line alone rising is not
 *               this; that is memorising.)
 *   recited     practice line far below new-text line, and its writing
 *               copies its practice pages word for word
 *   memorising  the same gap, without a copied stretch to show
 *   stuck       new-text loss barely moved off guessing blind
 *   slow        learning, but still far from the best run: mostly noise
 *   learned     everything else
 * `margins` prints how far every run sits from each line it was judged on.
 */
const COPY_MIN = 15;
const GAP = 1.2;
const SLOW = 0.8;
function kindOf(curve, copiedChars, best) {
  const [, tr, ho] = curve.at(-1);
  const finished = curve.at(-1)[0] === STEPS;
  const trainPeak = Math.max(...curve.slice(1).map(([, t]) => t));
  if (!finished || trainPeak > BLIND + 0.5) return "broke";
  if (tr < ho - GAP) return copiedChars >= COPY_MIN ? "recited" : "memorising";
  if (ho > BLIND - 0.4) return "stuck";
  if (ho > best + SLOW) return "slow";
  return "learned";
}
const margins = (curve, best) => {
  const [, tr, ho] = curve.at(-1);
  return `blind ${(ho - (BLIND - 0.4)).toFixed(2)} gap ${(ho - tr - GAP).toFixed(2)} slow ${(ho - best - SLOW).toFixed(2)}`;
};

const finalCopy = (p, text) => copied(text, trainedOn(p.trainChars));
/* The best new-text loss among runs that neither broke nor memorised. */
const best = Math.min(
  ...PLAN.map((p, i) => results[i].curve).filter((c) => {
    const [, tr, ho] = c.at(-1);
    return c.at(-1)[0] === STEPS && Math.max(...c.slice(1).map(([, t]) => t)) <= BLIND + 0.5 && tr >= ho - GAP;
  }).map((c) => c.at(-1)[2]),
);

/* A character model writing from noise will now and then spell an ugly word
   by chance. The in-between frames only animate the playback, so one that
   does is dropped; a run's final writing is the evidence, so that one stops
   the build instead. Same list as src/lib/dataSafety.test.ts. */
const BLOCKED = /\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag)\w*/i;

const runs = PLAN.map((p, i) => {
  const { curve, samples, text } = results[i];
  const source = trainedOn(p.trainChars);
  const frame = (t) => ({ text: t, words: realWords(t), copied: copied(t, source) });
  return {
    id: p.id,
    rate: p.r,
    size: p.s,
    learningRate: p.learningRate,
    trainChars: p.trainChars,
    kind: kindOf(curve, finalCopy(p, text).chars, best),
    curve,
    frames: [
      ...samples
        .filter((f) => f.step !== STEPS && !BLOCKED.test(f.text))
        .map((f) => ({ step: f.step, ...frame(f.text) })),
      { step: curve.at(-1)[0], ...frame(text) },
    ],
  };
});

for (const run of runs)
  if (BLOCKED.test(run.frames.at(-1).text)) throw new Error(`${run.id}: final writing hits the blocked list`);

for (const run of runs) {
  const [, tr, ho] = run.curve.at(-1);
  const last = run.frames.at(-1);
  console.log(
    `${run.id.padEnd(6)} ${run.kind.padEnd(10)} ${margins(run.curve, best)} train ${tr} new ${ho} words ${last.words.real}/${last.words.total} copied ${last.copied.chars}  ${last.text.slice(0, 60)}`,
  );
}

const out = {
  corpus: {
    title: "Alice's Adventures in Wonderland",
    url: "https://www.gutenberg.org/ebooks/11",
    licence: "Public domain",
    trainChars: SPLIT,
    heldOutChars: DATA.length - SPLIT,
  },
  model: { steps: STEPS, every: EVERY, seed: SEED_OF_GRID, evalPositions: EVAL_POSITIONS },
  blind: round4(BLIND),
  page: PAGE,
  rates: RATES,
  sizes: SIZES,
  runs,
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out) + "\n");
console.log(`wrote ${OUT}: ${runs.length} runs`);
