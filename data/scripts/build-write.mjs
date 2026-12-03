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

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BATCH,
  CONTEXT,
  copied,
  EMBED,
  EVAL_POSITIONS,
  HIDDEN,
  loadBook,
  makeTrainer,
  realWordsIn,
  round4,
} from "./lib/charModel.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const IN = resolve(ROOT, "data/raw/alice.txt");
const OUT = resolve(ROOT, "public/data/write.json");

const BOOK = await loadBook(IN);
const { book, ALPHABET, V, DATA, SPLIT, PARAMS } = BOOK;
const STEPS = 4000;
const EVERY = 100; // record the loss every this many steps
const trainOnce = makeTrainer(BOOK);
const train = (plan) => trainOnce({ steps: STEPS, every: EVERY, ...plan });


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

const realWords = realWordsIn(book);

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

/* One position the reel shows the model's bets at: the "e" of the first
   "alice" in the held-back block, read with the four letters before it. */
const PROBE = book.indexOf(" alice", SPLIT) + CONTEXT;

const t0 = Date.now();
const reelRun = train({ ...REEL, checkpoints: REEL_STEPS, probes: [PROBE] });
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
    probe: { seen: book.slice(PROBE - CONTEXT, PROBE), next: book[PROBE] },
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
