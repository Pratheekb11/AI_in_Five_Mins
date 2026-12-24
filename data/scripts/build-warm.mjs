/**
 * Generates public/data/warm.json
 *
 * AI engineer, chapter 15: fine-tuning, the same loop, starting warm.
 *
 * Chapter 1's character model, trained on Alice exactly as chapter 1's reel
 * was, then trained further on a cookery book: Francatelli's "A Plain Cookery
 * Book for the Working Classes" (reprinted from the 1852 edition). Scored all
 * the way on held-back pages of both books.
 *
 * THE PLAN, written before any fine-tuning run (only the model's speed, and
 * that it reproduces chapter 1's published losses, had been looked at). What
 * was changed or added afterwards is listed under CHANGES below.
 *
 *   Texts      Alice: chapter 1's split, first nine tenths to train on, last
 *              tenth held back. Nothing is ever chosen by the Alice held-back
 *              tenth, so it is a plain test. Cookery: the 241 recipes, dealt
 *              out whole: 8 in 10 train, 1 in 10 "watch" (choices are made on
 *              it), 1 in 10 "test" (only reported).
 *   Seeds      five. A seed fixes the starting knobs, the order of the text
 *              seen, and which pages a small slice of cookery is cut from.
 *   Runs       fine-tune for 20,000 steps of 32 characters at one constant
 *              rate, no schedule: {1, 4, 16, all} pages of cookery (2,000
 *              characters a page) x rates {0.003, 0.01, 0.03, 0.1, 0.3, 1} x
 *              {warm: the Alice model; cold: the same model before it saw
 *              Alice}. Warm and cold get the same batches.
 *   Questions  1 warm against cold: at each size, each start at its own best
 *                rate and stopping step, both picked on the watch recipes,
 *                compared on the test recipes; and at the same rate and step.
 *              2 forgetting: Alice held-back loss against steps, and as a
 *                share of what Alice training had bought (0% = the Alice
 *                model, 100% = a model that never saw Alice, only recipes).
 *              3 the rate: recipes and Alice at the end for each rate; and,
 *                since a small rate may forget less only because it learns
 *                less, Alice's loss when each rate first reaches the recipe
 *                loss that the smallest rate ends on.
 *              4 rehearsal: at the rate the watch recipes pick for warm on
 *                all pages, a share {5, 10, 25, 50%} of each batch drawn from
 *                Alice's training text instead of recipes, on 4 pages and on
 *                all; and 25% drawn from only 4 pages of Alice.
 *              5 stopping early: the step with the lowest watch loss against
 *                running to the end, on both books' test pages.
 *   Checks     the two books swapped (recipes first, then Alice), and chapter
 *              11's transformer in place of this net (three seeds, Adam).
 *   A claim    needs the 95% t interval of the per-seed differences to leave
 *              out zero, and every seed to point the same way.
 *
 * CHANGES. While the grid was running, a NumPy copy of the main settings
 * (three other seeds) and the first runs of seed 1 here were looked at. They
 * changed no run planned above. After them:
 *   - one setting was added: the main rate divided by ten together with 25%
 *     rehearsal;
 *   - the game's four missions were written.
 * After an outside review of the finished chapter, the controls were added: a
 * cold start given 40,000 steps, the warm one's total, on 16 and on all pages;
 * and chapter 1's drop in the rate, for warm, cold and the long cold run.
 * Anything later is listed in data/PROVENANCE.md.
 *
 * Every run is seeded and cached under data/raw/cache/warm/, so an interrupted
 * build picks up where it stopped and a rerun writes this file byte for byte.
 *
 * Input: data/raw/alice.txt (see build-write.mjs) and data/raw/cookery.txt:
 *   curl -Lo data/raw/cookery.txt https://www.gutenberg.org/cache/epub/22114/pg22114.txt
 * Run: node data/scripts/build-warm.mjs   (about two and a half hours, three
 * processes at a time)
 */

import { fork } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BATCH, CONTEXT, EVAL_POSITIONS, loadBook, rng, round4, SAMPLE_CHARS, SEED } from "./lib/charModel.mjs";
import { makeModel, score, train as trainGpt } from "./lib/transformer.mjs";
import { copyWeights, fresh, loadRecipes, machine } from "./lib/warmStart.mjs";

const HERE = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(HERE), "../..");
const RAW = resolve(ROOT, "data/raw");
const CACHE = resolve(RAW, "cache/warm");
const OUT = resolve(ROOT, "public/data/warm.json");
const LANES = 3;

const PAGE = 2000;
const SEEDS = [1, 2, 3, 4, 5];
const STEPS = 20000;
const POINTS = [0, 25, 50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000, 7500, 10000, 15000, 20000];
const LONG = 2 * STEPS; // the cold controls: as many steps as Alice training and fine-tuning together
const pointsFor = (j) => ((j.steps ?? STEPS) > STEPS ? [...POINTS, 30000, LONG] : POINTS);
const WRITE_AT = [0, 25, 100, 500, 2000, 20000];
const WRITE_CHARS = 10000; // for the count of whose words it uses
const PAGES = [1, 4, 16, null];
const RATES = [0.003, 0.01, 0.03, 0.1, 0.3, 1];
const SHARES = [0.05, 0.1, 0.25, 0.5];
const PRE = { rate: 0.1, steps: 20000, decayAt: 15000 }; // chapter 1's reel

/* The transformer check: chapter 11's main model, trained as chapter 11 did. */
const GPT = { T: 32, d: 32, layers: 2, heads: 4, steps: 6000, rate: 0.01, warmup: 100, tokens: 512, seeds: [1, 2, 3] };
const GPT_TUNE = { steps: 2000, rates: [0.0003, 0.001, 0.003], points: [0, 50, 100, 200, 500, 1000, 2000], mixRate: 0.001, mixShare: 0.25 };

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/* -------------------------------------------------------------- texts -- */

const alice = await loadBook(resolve(RAW, "alice.txt"));
const { ALPHABET, V, INDEX } = alice;
const encode = (t) => Uint8Array.from(t, (c) => INDEX[c]);
const cook = await loadRecipes(resolve(RAW, "cookery.txt"));
const aliceTrainText = alice.book.slice(0, alice.SPLIT);
const HELD = alice.DATA.subarray(alice.SPLIT);
const half = Math.floor(HELD.length / 2);
const BOOKS = {
  alice: { train: alice.DATA.subarray(0, alice.SPLIT), test: HELD, watch: HELD.subarray(0, half), testHalf: HELD.subarray(half) },
  cook: { train: encode(cook.train), watch: encode(cook.watch), test: encode(cook.test) },
};

/* Words of three letters or more that only one of the two training texts uses. */
const words = (t) => t.match(/[a-z]+/g).filter((w) => w.length > 2);
const aliceWords = new Set(words(aliceTrainText));
const cookWords = new Set(words(cook.train));
const styleOf = (text) => {
  let a = 0;
  let c = 0;
  for (const w of words(text)) {
    if (aliceWords.has(w) && !cookWords.has(w)) a++;
    if (cookWords.has(w) && !aliceWords.has(w)) c++;
  }
  return [a, c];
};

/** A slice of a training text, starting where the seed says. */
function slice(D, pages, seed) {
  if (pages === null) return D;
  const n = pages * PAGE;
  const from = Math.floor(rng(SEED + 9000 + seed)() * (D.length - n));
  return D.subarray(from, from + n);
}

/* --------------------------------------------------------------- jobs -- */

const key = (j) =>
  j.kind === "pre" || j.kind === "gpt-pre"
    ? `${j.kind}-${j.first}-s${j.seed}`
    : `${j.kind}-${j.first}-${j.start}-p${j.pages ?? "all"}-r${j.rate}-m${j.share}${j.oldPages ? `of${j.oldPages}` : ""}${j.steps ? `-n${j.steps}` : ""}${j.decayAt ? `-d${j.decayAt}` : ""}-s${j.seed}`;
const fileOf = (j) => resolve(CACHE, `${key(j)}.json`);
const save = async (j, out) => {
  await writeFile(`${fileOf(j)}.tmp`, JSON.stringify(out));
  await rename(`${fileOf(j)}.tmp`, fileOf(j));
};
const read = (j) => JSON.parse(readFileSync(fileOf(j), "utf8"));
const other = (b) => (b === "alice" ? "cook" : "alice");

function pretrain(j) {
  const { w, r } = fresh(V, j.seed);
  const m = machine(w, V);
  const D = BOOKS[j.first].train;
  for (let s = 1; s <= PRE.steps; s++) {
    const batch = [];
    for (let b = 0; b < BATCH; b++) batch.push([D, CONTEXT + Math.floor(r() * (D.length - CONTEXT))]);
    m.step(batch, s > PRE.decayAt ? PRE.rate / 10 : PRE.rate);
  }
  return { w: Object.fromEntries(Object.entries(w).map(([k, a]) => [k, Array.from(a)])) };
}

/** Which texts a run is tuned on and scored on. Swapped, Alice's held-back tenth is halved into watch and test. */
function scene(j) {
  const old = BOOKS[j.first];
  const neu = BOOKS[other(j.first)];
  return {
    text: slice(neu.train, j.pages, j.seed),
    keep: slice(old.train, j.oldPages ?? null, j.seed),
    watch: neu.watch,
    test: neu.testHalf ?? neu.test,
    old: old.test,
  };
}

function tune(j) {
  const s = scene(j);
  const w = j.start === "warm" ? copyWeights(read({ kind: "pre", first: j.first, seed: j.seed }).w) : fresh(V, j.seed).w;
  const m = machine(w, V);
  const rNew = rng(SEED + 5000 + j.seed);
  const rMix = rng(SEED + 6000 + j.seed);
  const rOld = rng(SEED + 7000 + j.seed);
  const from = (D, r) => [D, CONTEXT + Math.floor(r() * (D.length - CONTEXT))];
  const curve = [];
  const wrote = [];
  const record = (step) => {
    const row = [m.lossOver(s.text, 0, Math.min(s.text.length, 16000)), m.lossOver(s.watch), m.lossOver(s.test), m.lossOver(s.old)];
    if (!row.every(Number.isFinite)) return false;
    curve.push([step, ...row.map(round4)]);
    if (WRITE_AT.includes(step)) {
      const long = m.write(WRITE_CHARS, ALPHABET);
      wrote.push({ step, text: long.slice(0, SAMPLE_CHARS), style: styleOf(long) });
    }
    return true;
  };
  record(0);
  const steps = j.steps ?? STEPS;
  const points = pointsFor(j);
  for (let step = 1; step <= steps; step++) {
    const batch = [];
    for (let b = 0; b < BATCH; b++) batch.push(j.share && rMix() < j.share ? from(s.keep, rOld) : from(s.text, rNew));
    m.step(batch, j.decayAt && step > j.decayAt ? j.rate / 10 : j.rate);
    if (points.includes(step) && !record(step)) break;
  }
  return { curve, wrote };
}

/* ------------------------------------------------- the transformer check -- */

const gptCfg = { V, T: GPT.T, d: GPT.d, layers: GPT.layers, heads: GPT.heads, parts: {} };
const gptRate = (t) => GPT.rate * Math.min(1, (t + 1) / GPT.warmup) * (0.1 + (0.9 * (1 + Math.cos((Math.PI * t) / GPT.steps))) / 2);
/** Chapter 1's scoring positions, on any block. */
const spots = (seedE, lo, hi) => {
  const re = rng(seedE);
  return Array.from({ length: EVAL_POSITIONS }, () => lo + CONTEXT + Math.floor(re() * (hi - lo - CONTEXT)));
};

function gptPretrain(j) {
  const model = makeModel(gptCfg, SEED + 100 * j.seed);
  trainGpt(model, { DATA: alice.DATA, split: alice.SPLIT, steps: GPT.steps, tokens: GPT.tokens, rateAt: gptRate, seed: SEED + 100 * j.seed + 7 });
  return {
    heldOut: round4(mean(score(model, alice.DATA, spots(SEED + 2, alice.SPLIT, alice.DATA.length)))),
    P: Object.fromEntries(Object.entries(model.P).map(([k, a]) => [k, Array.from(a)])),
  };
}

function gptTune(j) {
  const s = scene(j);
  const model = makeModel(gptCfg, SEED + 100 * j.seed);
  if (j.start === "warm") {
    const { P } = read({ kind: "gpt-pre", first: j.first, seed: j.seed });
    for (const [k, a] of Object.entries(P)) model.P[k].set(a);
  }
  const T = GPT.T;
  const B = GPT.tokens / T;
  const rNew = rng(SEED + 5000 + j.seed);
  const rMix = rng(SEED + 6000 + j.seed);
  const rOld = rng(SEED + 7000 + j.seed);
  const boards = [s.text, s.watch, s.test, s.old].map((D, i) => [D, spots(SEED + 11 + i, T, D.length)]);
  const curve = [];
  const record = (step) => curve.push([step, ...boards.map(([D, ps]) => round4(mean(score(model, D, ps))))]);
  record(0);
  const ids = new Int32Array(B * T);
  const tg = new Int32Array(B * T);
  for (let step = 1; step <= GPT_TUNE.steps; step++) {
    for (let b = 0; b < B; b++) {
      const old = j.share && rMix() < j.share;
      const D = old ? s.keep : s.text;
      const from = Math.floor((old ? rOld : rNew)() * (D.length - T - 1));
      for (let t = 0; t < T; t++) {
        ids[b * T + t] = D[from + t];
        tg[b * T + t] = D[from + t + 1];
      }
    }
    model.backward(model.forward(ids, B, T), tg);
    model.adam(j.rate);
    if (GPT_TUNE.points.includes(step)) record(step);
  }
  return { curve, wrote: [] };
}

const RUN = { pre: pretrain, tune, "gpt-pre": gptPretrain, "gpt-tune": gptTune };

if (process.argv[2] === "--lane") {
  process.on("message", async (j) => {
    const t0 = Date.now();
    await save(j, RUN[j.kind](j));
    process.stderr.write(`${key(j)} ${Math.round((Date.now() - t0) / 1000)}s\n`);
    process.send("done");
  });
  process.send("ready");
} else {
  await main();
}

async function runAll(jobs) {
  const todo = jobs.filter((j) => !existsSync(fileOf(j)));
  if (todo.length) process.stderr.write(`${todo.length} runs to do, ${jobs.length - todo.length} cached\n`);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(LANES, todo.length) }, () =>
      new Promise((ok, fail) => {
        const child = fork(HERE, ["--lane"]);
        child.on("message", () => {
          if (next < todo.length) child.send(todo[next++]);
          else {
            child.kill();
            ok();
          }
        });
        child.on("exit", (code) => (code ? fail(new Error(`a run exited ${code}`)) : ok()));
      }),
    ),
  );
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  checkTexts();

  /* 1. The Alice model, and proof that it is chapter 1's. */
  await runAll(SEEDS.flatMap((seed) => ["alice", "cook"].map((first) => ({ kind: "pre", first, seed }))));
  const published = JSON.parse(readFileSync(resolve(ROOT, "public/data/write.json"), "utf8")).reel;
  const one = machine(copyWeights(read({ kind: "pre", first: "alice", seed: 1 }).w), V);
  const got = [
    round4(one.lossAt(alice.DATA, spots(SEED + 1, 0, alice.SPLIT))),
    round4(one.lossAt(alice.DATA, spots(SEED + 2, alice.SPLIT, alice.DATA.length))),
  ];
  const want = published.curve.at(-1).slice(1);
  if (got.join() !== want.join() || one.write(SAMPLE_CHARS, ALPHABET) !== published.checkpoints.at(-1).text)
    throw new Error(`not chapter 1's model: ${got} against ${want}`);
  console.log(`the Alice model is chapter 1's: ${got.join(" / ")}`);

  /* 2. The grid. */
  const base = { kind: "tune", first: "alice", start: "warm", pages: null, share: 0 };
  const grid = SEEDS.flatMap((seed) =>
    PAGES.flatMap((pages) => RATES.flatMap((rate) => ["warm", "cold"].map((start) => ({ ...base, seed, pages, rate, start })))),
  );
  await runAll(grid);

  /* 3. The rate the watch recipes pick for warm on all pages: the lowest mean watch loss at the end. */
  const endWatch = (rate) => mean(SEEDS.map((seed) => (read({ ...base, seed, rate }).curve.find((p) => p[0] === STEPS) ?? [0, 0, Infinity])[2]));
  const rate = RATES.reduce((a, b) => (endWatch(b) < endWatch(a) ? b : a));

  /* 4. Rehearsal, and the two checks. */
  const mixes = SEEDS.flatMap((seed) => [
    ...[4, null].flatMap((pages) => SHARES.map((share) => ({ ...base, seed, pages, rate, share }))),
    { ...base, seed, rate, share: 0.25, oldPages: 4 },
    { ...base, seed, rate: RATES.find((r) => Math.abs(r * 10 - rate) < 1e-9), share: 0.25 },
  ]);
  const swap = SEEDS.flatMap((seed) => [
    ...[4, null].flatMap((pages) => ["warm", "cold"].map((start) => ({ ...base, first: "cook", seed, pages, start, rate }))),
    { ...base, first: "cook", seed, rate, share: 0.25 },
  ]);
  await runAll([...mixes, ...swap]);

  /* 4b. Controls: a cold start given the warm one's total number of steps, and chapter 1's drop in the rate for both. */
  const stopWatch = (j) => mean(SEEDS.map((seed) => Math.min(...read({ ...j, seed }).curve.map((p) => p[2]))));
  const coldRate = (pages) => RATES.reduce((a, b) => (stopWatch({ ...base, start: "cold", pages, rate: b }) < stopWatch({ ...base, start: "cold", pages, rate: a }) ? b : a));
  const drop = STEPS - PRE.decayAt; // the last 5,000 steps at a tenth of the rate, as in chapter 1
  const controls = SEEDS.flatMap((seed) => [
    { ...base, seed, start: "cold", rate: coldRate(null), steps: LONG },
    { ...base, seed, start: "cold", pages: 16, rate: coldRate(16), steps: LONG },
    { ...base, seed, rate, decayAt: STEPS - drop },
    { ...base, seed, start: "cold", rate, decayAt: STEPS - drop },
    { ...base, seed, start: "cold", rate, steps: LONG, decayAt: LONG - drop },
  ]);
  await runAll(controls);

  const g = { ...base, kind: "gpt-tune" };
  await runAll(GPT.seeds.map((seed) => ({ kind: "gpt-pre", first: "alice", seed })));
  const gpt = GPT.seeds.flatMap((seed) => [
    ...[4, null].flatMap((pages) => GPT_TUNE.rates.flatMap((r) => ["warm", "cold"].map((start) => ({ ...g, seed, pages, rate: r, start })))),
    { ...g, seed, rate: GPT_TUNE.mixRate, share: GPT_TUNE.mixShare },
  ]);
  await runAll(gpt);

  /* 5. What ships: every curve, one column per block scored. Everything the page says is worked out from these. */
  const COLS = ["step", "practice", "watch", "test", "old"];
  const cells = (jobs) => {
    const by = new Map();
    for (const j of jobs) {
      const id = key({ ...j, seed: 0 });
      if (!by.has(id)) by.set(id, { start: j.start, pages: j.pages, rate: j.rate, share: j.share, ...(j.oldPages ? { oldPages: j.oldPages } : {}), ...(j.steps ? { steps: j.steps } : {}), ...(j.decayAt ? { decayAt: j.decayAt } : {}), curves: [] });
      by.get(id).curves.push(read(j).curve.map((row) => row.slice(1)));
    }
    return [...by.values()];
  };
  /* Words only one book uses are marked in the samples: 0 Alice's, 1 the recipes'. */
  const marks = (text) =>
    [...text.matchAll(/[a-z]+/g)].flatMap((m) => {
      const w = m[0];
      const a = aliceWords.has(w);
      const c = cookWords.has(w);
      return w.length > 2 && a !== c && m.index + w.length < text.length ? [[m.index, m.index + w.length, a ? 0 : 1]] : [];
    });
  const written = (j) =>
    read(j).wrote.map((w) => {
      const text = safe(w.text);
      return { step: w.step, text, marks: text === w.text ? marks(text) : [] };
    });
  const styles = (j) => SEEDS.map((seed) => read({ ...j, seed }).wrote.map((w) => w.style));
  const out = {
    texts: {
      alice: { title: "Alice's Adventures in Wonderland", author: "Lewis Carroll", url: "https://www.gutenberg.org/ebooks/11", chars: alice.DATA.length, train: alice.SPLIT, heldOut: HELD.length },
      cook: {
        title: "A Plain Cookery Book for the Working Classes",
        author: "Charles Elmé Francatelli",
        url: "https://www.gutenberg.org/ebooks/22114",
        recipes: cook.recipes,
        train: cook.train.length,
        watch: cook.watch.length,
        test: cook.test.length,
      },
      onlyAlice: [...aliceWords].filter((w) => !cookWords.has(w)).length,
      onlyCook: [...cookWords].filter((w) => !aliceWords.has(w)).length,
    },
    model: { context: CONTEXT, params: Object.values(fresh(V, 1).w).reduce((a, x) => a + x.length, 0), alphabet: V, batch: BATCH, pre: PRE },
    page: PAGE,
    steps: STEPS,
    points: POINTS,
    cols: COLS.slice(1),
    seeds: SEEDS.length,
    pages: PAGES,
    rates: RATES,
    shares: SHARES,
    main: rate,
    blind: round4(Math.log(V)),
    grid: cells(grid),
    mixes: cells(mixes),
    swap: cells(swap),
    controls: { points: pointsFor({ steps: LONG }), cells: cells(controls) },
    writing: {
      at: WRITE_AT,
      chars: WRITE_CHARS,
      /* [words only Alice uses, words only the recipes use], per seed, per step written at */
      warm: { samples: written({ ...base, seed: 1, rate }), style: styles({ ...base, rate }) },
      mix: { samples: written({ ...base, seed: 1, rate, share: 0.25 }), style: styles({ ...base, rate, share: 0.25 }) },
      cold: { samples: written({ ...base, seed: 1, rate, start: "cold" }), style: styles({ ...base, rate, start: "cold" }) },
    },
    gpt: {
      ...GPT,
      seeds: GPT.seeds.length,
      params: Object.values(makeModel(gptCfg, 1).P).reduce((a, x) => a + x.length, 0),
      alice: GPT.seeds.map((seed) => read({ kind: "gpt-pre", first: "alice", seed }).heldOut),
      tune: GPT_TUNE,
      cells: cells(gpt),
    },
  };
  await writeFile(OUT, `${JSON.stringify(out)}\n`);
  console.log(`wrote ${OUT}`);
}

/** The words src/lib/dataSafety.test.ts blocks: a sample that hits one is withheld, and says so. */
function safe(text) {
  const bad =
    /\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy|zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
  return bad.test(text) || /(fuck|cunt|n[i1]gg|whore|retard|asshole)/i.test(text) ? "(withheld: offensive words)" : text;
}

/** The held-back recipes really are held back, and every book spells with chapter 1's alphabet. */
function checkTexts() {
  if (alice.DATA.length !== JSON.parse(readFileSync(resolve(ROOT, "public/data/write.json"), "utf8")).corpus.chars) throw new Error("Alice is not chapter 1's Alice");
  if (cook.recipes !== 241) throw new Error(`${cook.recipes} recipes, not 241`);
  for (const t of [cook.train, cook.watch, cook.test]) for (const c of t) if (!(c in INDEX)) throw new Error(`a character Alice never uses: ${c}`);
  for (const name of ["watch", "test"]) for (const r of cook.list[name]) if (cook.train.includes(r)) throw new Error("a held-back recipe is in the training text");
}
