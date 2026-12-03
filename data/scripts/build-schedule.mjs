/**
 * Generates public/data/schedule.json
 *
 * AI engineer, chapter 7: learning rate, batch size, and the schedule.
 *
 * The character model of chapter 1 (lib/charModel.mjs, unchanged), trained on
 * the same nine tenths of Alice and scored on the same held-back tenth. Every
 * setting is trained from three seeds; the page shows the mean of the three
 * at the end of the run.
 *
 * Three questions, each one slider in the game:
 *   batch   4x the batch for 4x fewer steps (the same letters read), plain SGD:
 *           which learning rate catches up with the small batch at 0.1?
 *   adam    Adam instead of plain SGD: which learning rate does it want?
 *   decay   Adam started at 0.01, the rate falling on a cosine to a share of
 *           where it began: how far should it fall?
 * Plus warmup, measured for the page's honest note that it did not help here.
 *
 * Runs in parallel, one child process per run. Seeded, so a rerun writes this
 * file byte for byte whatever order the children finish in.
 *
 * Input: data/raw/alice.txt (see build-write.mjs).
 * Run: node data/scripts/build-schedule.mjs   (about ten minutes on 8 cores)
 */

import { fork } from "node:child_process";
import { availableParallelism } from "node:os";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BATCH, EVAL_POSITIONS, loadBook, makeTrainer, round4 } from "./lib/charModel.mjs";

const HERE = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(HERE), "../..");
const IN = resolve(ROOT, "data/raw/alice.txt");
const OUT = resolve(ROOT, "public/data/schedule.json");

const STEPS = 6000;
const EVERY = 250;
const SEEDS = [1, 2, 3];
const BIG = 4; // the big batch is this many times the small one

/** Cosine from `lr` down to `floor * lr`, after `warm` steps climbing from 0. */
const cosine = (lr, steps, floor, warm) => (t) =>
  t <= warm
    ? (lr * t) / warm
    : lr * (floor + ((1 - floor) * (1 + Math.cos((Math.PI * (t - warm)) / (steps - warm)))) / 2);

/** Every setting the page can show. `floor` set means a cosine schedule. */
const SETTINGS = [
  { id: "sgd-b32-0.1", optimizer: "sgd", lr: 0.1, batch: BATCH },
  ...[0.1, 0.2, 0.4, 0.8, 1.6].map((lr) => ({ id: `sgd-b${BATCH * BIG}-${lr}`, optimizer: "sgd", lr, batch: BATCH * BIG })),
  ...[0.0001, 0.0003, 0.001, 0.003, 0.01, 0.03, 0.1].map((lr) => ({ id: `adam-${lr}`, optimizer: "adam", lr, batch: BATCH })),
  ...[0.5, 0.1, 0].map((floor) => ({ id: `adam-0.01-cos${floor}`, optimizer: "adam", lr: 0.01, batch: BATCH, floor, warm: 0 })),
  ...[100, 500].map((warm) => ({ id: `adam-0.01-cos0.1-warm${warm}`, optimizer: "adam", lr: 0.01, batch: BATCH, floor: 0.1, warm })),
];
const PLAN = SETTINGS.flatMap((s) => SEEDS.map((seed) => ({ ...s, seed })));

/* ------------------------------------------------------------ one child -- */

if (process.argv[2] === "--one") {
  const p = PLAN[Number(process.argv[3])];
  const train = makeTrainer(await loadBook(IN));
  /* The same letters read whatever the batch: fewer, bigger steps. */
  const steps = (STEPS * BATCH) / p.batch;
  const run = train({
    seed: p.seed,
    learningRate: p.lr,
    steps,
    every: (EVERY * BATCH) / p.batch,
    optimizer: p.optimizer,
    batch: p.batch,
    rateAt: p.floor === undefined ? null : cosine(p.lr, steps, p.floor, p.warm),
  });
  const last = run.curve.at(-1);
  process.send({ end: last[0] === steps ? [last[1], last[2]] : null });
  process.exit(0);
}

/* ------------------------------------------------------------- the pool -- */

const results = new Array(PLAN.length);
let next = 0;
async function worker() {
  while (next < PLAN.length) {
    const i = next++;
    results[i] = await new Promise((ok, fail) => {
      const child = fork(HERE, ["--one", String(i)]);
      child.on("message", ok);
      child.on("exit", (code) => code && fail(new Error(`run ${i} exited ${code}`)));
    });
    const p = PLAN[i];
    const end = results[i].end;
    console.log(`${p.id.padEnd(28)} seed ${p.seed}: ${end ? `practice ${end[0]} held back ${end[1]}` : "blew up"}`);
  }
}
await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, worker));

const mean = (xs) => round4(xs.reduce((a, b) => a + b, 0) / xs.length);
const settings = SETTINGS.map((s) => {
  const mine = PLAN.map((p, i) => [p, results[i]]).filter(([p]) => p.id === s.id);
  const ends = mine.map(([, r]) => r.end);
  const blewUp = ends.some((e) => e === null);
  const { id, optimizer, lr, batch, floor = null, warm = 0 } = s;
  return {
    id,
    optimizer,
    lr,
    batch,
    steps: (STEPS * BATCH) / batch,
    floor,
    warm,
    /* Mean over the seeds at the end of the run, in nats. A run that went to
       infinity has no end value, and the setting is marked as blown up. */
    blewUp,
    practice: blewUp ? null : mean(ends.map((e) => e[0])),
    heldOut: blewUp ? null : mean(ends.map((e) => e[1])),
    perSeed: ends.map((e) => (e ? e[1] : null)),
  };
});

const BOOK = await loadBook(IN);
const out = {
  generatedBy: "data/scripts/build-schedule.mjs",
  corpus: { title: "Alice's Adventures in Wonderland", chars: BOOK.DATA.length, train: BOOK.SPLIT, heldOut: BOOK.DATA.length - BOOK.SPLIT },
  model: { params: BOOK.PARAMS, batch: BATCH, big: BATCH * BIG, steps: STEPS, letters: STEPS * BATCH, seeds: SEEDS.length, evalPositions: EVAL_POSITIONS },
  blind: round4(Math.log(BOOK.V)),
  settings,
};
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out) + "\n");
console.log("wrote", OUT);
