/**
 * Generates public/data/lora.json
 *
 * AI engineer, chapter 16: LoRA, train a sliver.
 *
 * Chapter 15's fine-tune again (chapter 1's Alice model, trained on into the
 * 241 recipes; same splits, same batches, same plain gradient descent), but
 * with the weights frozen and a small low-rank change learned beside the two
 * big tables (lib/lora.mjs). Set against full fine-tuning.
 *
 * THE PLAN, written before any run that counts. Before it, one extra seed (11,
 * used nowhere below) was run at a few settings to learn how long a run takes
 * and which learning rates are worth searching; it showed low ranks well
 * behind full tuning, with gradient descent and with Adam.
 *
 *   Seeds      five: chapter 15's. A seed fixes the starting weights of the
 *              Alice model, the batches, the slice of recipes, and A's start.
 *   Arms       all      every weight moves (chapter 15's fine-tune)
 *              tables   only the two big tables move, whole: what LoRA leaves
 *                       frozen is frozen here too, and no limit on rank
 *              1, 2, 4, 8, 16, 50     LoRA at that rank on both tables; 50 is
 *                       full rank (the second table can hold only 36)
 *   Runs       20,000 steps of 32 letters at one constant rate, on 4 pages and
 *              on all 55 pages, at rates {0.01, 0.03, 0.1, 0.3}, five seeds.
 *              A rate that turns out best at the edge of the list gets one more
 *              rate beyond it, and again if need be.
 *   Choosing   each arm's rate, at each size, is the one with the lowest mean
 *              loss on the "watch" recipes, each run stopped at its own best
 *              watch step. Reported on the "test" recipes.
 *   Questions  1 what does rank buy: test loss of each arm, against "all" and
 *                against "tables", seed by seed.
 *              2 does it forget less: Alice's loss where an arm and full tuning
 *                ("all") have the SAME test recipe loss: the worse of the two
 *                bests, seed by seed. First at each arm's chosen rate. Then with
 *                each side given the rate that keeps most Alice at that score,
 *                chosen on the first half of Alice's held-back pages and
 *                reported on the second half, since a rate alone can change
 *                forgetting (chapter 15).
 *                (Changed after review: one level, LoRA's own finishing score,
 *                gave an answer that turns over at others. The chapter compares
 *                at several levels, rates and ranks, in
 *                src/lib/game/trainASliver.ts, from the curves shipped here.)
 *              3 the whole change: singular values of (tuned - original) for
 *                the two tables of "tables", all pages, chosen rate, end of the
 *                run; the share of the squared change, and the share of the loss
 *                it won on the test recipes, kept by its top r patterns.
 *              4 adapter off: is the Alice model back, bit for bit? And merged,
 *                then subtracted again?
 *              5 a second adapter, for a third book (Burgess, chapter 14's), on
 *                the same base, at rank 8 and the rate rank 8 chose for recipes.
 *   Control    Adam in place of gradient descent for "all", rank 4 and rank 16
 *              on all pages, rates {0.0003, 0.001, 0.003}: is the picture only
 *              the optimiser's?
 *   Control    added when rank 50 came out behind "tables", which it can copy
 *              exactly: is the change's scale (alpha / r) to blame? Rank 8, all
 *              pages, the change multiplied by 4 and by 16, rates {0.03, 0.1}.
 *   Control    added when nearly every run did best at its last step: rank 8
 *              given 60,000 steps, three times full tuning's, on all pages,
 *              rates {0.03, 0.1}. Does it only need longer?
 *   A claim    needs the 95% t interval of the per-seed differences to leave
 *              out zero, and every seed to point the same way.
 *   Real model data/scripts/finetune-lora.py does DistilGPT-2; its plan is at
 *              its top. Its results are gathered here.
 *   Shapes     parameter and memory arithmetic for Qwen2.5-7B from its
 *              published config.json, checked against the size its published
 *              weight index gives.
 *
 * Changes made after results are listed in data/PROVENANCE.md.
 *
 * Every run is seeded and cached under data/raw/cache/lora/, so an interrupted
 * build picks up where it stopped and a rerun writes this file byte for byte.
 *
 * Input: data/raw/alice.txt, data/raw/cookery.txt, data/raw/coyote.txt (see
 *   build-write.mjs, build-warm.mjs, build-adapt.mjs), the runs of
 *   finetune-lora.py, and
 *   mkdir -p data/raw/qwen7b && cd data/raw/qwen7b
 *   curl -LO https://huggingface.co/Qwen/Qwen2.5-7B/resolve/main/config.json
 *   curl -LO https://huggingface.co/Qwen/Qwen2.5-7B/resolve/main/model.safetensors.index.json
 * Run: LANES=4 node data/scripts/build-lora.mjs     (`--runs` stops after the
 *   letter model's runs)
 */

import { fork } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BATCH, CONTEXT, loadBook, rng, round4, SEED } from "./lib/charModel.mjs";
import { adapterSize, changeOf, gradCheck, makeAdapter, svd, tablesOf, tablesOnly, withAdapter } from "./lib/lora.mjs";
import { copyWeights, fresh, loadRecipes, machine, tidy } from "./lib/warmStart.mjs";

const HERE = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(HERE), "../..");
const RAW = resolve(ROOT, "data/raw");
const CACHE = resolve(RAW, "cache/lora");
const OUT = resolve(ROOT, "public/data/lora.json");
const LANES = Number(process.env.LANES ?? 3);

const PAGE = 2000;
const SEEDS = [1, 2, 3, 4, 5];
const STEPS = 20000;
const POINTS = [0, 50, 100, 200, 500, 1000, 2000, 3000, 5000, 7500, 10000, 15000, 20000];
const PRE = { rate: 0.1, steps: 20000, decayAt: 15000 };
const FULL = 50;
const RANKS = [1, 2, 4, 8, 16, FULL];
const ARMS = ["all", "tables", ...RANKS];
const RATES = [0.01, 0.03, 0.1, 0.3];
const LADDER = [0.0001, 0.0003, 0.001, 0.003, 0.01, 0.03, 0.1, 0.3, 1, 3];
const SIZES = [4, null];
const ADAM = { arms: ["all", 4, 16], rates: [0.0003, 0.001, 0.003] };
const SCALE = { arm: 8, by: [4, 16], rates: [0.03, 0.1] };
const LONG = { arm: 8, steps: 60000, rates: [0.03, 0.1], points: [...POINTS, 30000, 40000, 50000, 60000] };
const COLS = { practice: 1, watch: 2, test: 3, old: 4, oldA: 5, oldB: 6 };

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/* -------------------------------------------------------------- texts -- */

const alice = await loadBook(resolve(RAW, "alice.txt"));
const { ALPHABET, V, INDEX } = alice;
const encode = (t) => Uint8Array.from(t, (c) => INDEX[c]);
const cook = await loadRecipes(resolve(RAW, "cookery.txt"));
const HELD = alice.DATA.subarray(alice.SPLIT);
const HALF = Math.floor(HELD.length / 2);

/** Burgess's animal story, chapter 14's book: nine tenths to train on, the last tenth held back. */
function loadCoyote() {
  const raw = readFileSync(resolve(RAW, "coyote.txt"), "utf8").replace(/\r/g, "");
  const from = raw.indexOf("\n", raw.indexOf("*** START"));
  const text = tidy(raw.slice(from, raw.indexOf("*** END")));
  const cut = Math.floor(text.length * 0.9);
  return { train: encode(text.slice(0, cut)), test: encode(text.slice(cut)) };
}
const coyote = loadCoyote();
const COOK = { train: encode(cook.train), watch: encode(cook.watch), test: encode(cook.test) };

/** Chapter 15's slice of a training text, starting where the seed says. */
function slice(D, pages, seed) {
  if (pages === null) return D;
  const n = pages * PAGE;
  const from = Math.floor(rng(SEED + 9000 + seed)() * (D.length - n));
  return D.subarray(from, from + n);
}

/* --------------------------------------------------------------- jobs -- */

const key = (j) => (j.kind === "pre" ? `pre-s${j.seed}` : `${j.kind}-${j.arm}-p${j.pages ?? "all"}-r${j.rate}${j.scale ? `-x${j.scale}` : ""}${j.steps ? `-n${j.steps}` : ""}-s${j.seed}`);
const fileOf = (j) => resolve(CACHE, `${key(j)}.json`);
const save = async (j, out) => {
  await writeFile(`${fileOf(j)}.tmp`, JSON.stringify(out));
  await rename(`${fileOf(j)}.tmp`, fileOf(j));
};
const read = (j) => JSON.parse(readFileSync(fileOf(j), "utf8"));
const plain = (w) => Object.fromEntries(Object.entries(w).map(([k, a]) => [k, Array.from(a)]));
const typed = (w) => Object.fromEntries(Object.entries(w).map(([k, a]) => [k, Float64Array.from(a)]));
const baseOf = (seed) => typed(read({ kind: "pre", seed }).w);

/** Chapter 1's training on Alice, as chapter 15 did it. */
function pretrain(j) {
  const { w, r } = fresh(V, j.seed);
  const m = machine(w, V);
  const D = alice.DATA.subarray(0, alice.SPLIT);
  for (let s = 1; s <= PRE.steps; s++) {
    const batch = [];
    for (let b = 0; b < BATCH; b++) batch.push([D, CONTEXT + Math.floor(r() * (D.length - CONTEXT))]);
    m.step(batch, s > PRE.decayAt ? PRE.rate / 10 : PRE.rate);
  }
  return { w: plain(w) };
}

/** Adam, over a list of arrays; the usual constants. */
function adamOver(ps) {
  const m1 = ps.map((p) => new Float64Array(p.length));
  const m2 = ps.map((p) => new Float64Array(p.length));
  let t = 0;
  return (gs, rate) => {
    t += 1;
    const c1 = 1 - 0.9 ** t;
    const c2 = 1 - 0.999 ** t;
    ps.forEach((p, k) => {
      const [g, a, b] = [gs[k], m1[k], m2[k]];
      for (let i = 0; i < p.length; i++) {
        a[i] = 0.9 * a[i] + 0.1 * g[i];
        b[i] = 0.999 * b[i] + 0.001 * g[i] * g[i];
        p[i] -= (rate * (a[i] / c1)) / (Math.sqrt(b[i] / c2) + 1e-8);
      }
    });
  };
}

/** The model for one arm, how it takes a step, and what to keep of it at the end. */
function setUp(j) {
  const base = baseOf(j.seed);
  if (j.arm === "all" || j.arm === "tables") {
    const w = copyWeights(base);
    const m = j.arm === "all" ? machine(w, V) : tablesOnly(w, V);
    if (j.kind !== "adam") return { m, step: m.step, keep: () => ({ w: plain(w) }) };
    const names = Object.keys(w);
    const opt = adamOver(names.map((n) => w[n]));
    return { m, step: (batch, rate) => { const g = m.grad(batch); opt(names.map((n) => g[n]), rate); }, keep: () => ({}) };
  }
  const ad = makeAdapter(V, j.arm, j.seed);
  /* With gradient descent, scale x at rate q is the same run as scale 1 at rate x·q with A started √x times larger, so that is how it is done; the rate named is x·q. */
  if (j.scale) for (const t of Object.values(ad)) for (let i = 0; i < t.A.length; i++) t.A[i] *= Math.sqrt(j.scale);
  const m = withAdapter(base, V, ad);
  const keep = () => ({ ad: Object.fromEntries(Object.entries(ad).map(([n, t]) => [n, { ...t, A: Array.from(t.A), B: Array.from(t.B) }])) });
  if (j.kind !== "adam") return { m, step: m.step, keep };
  const names = Object.keys(ad);
  const opt = adamOver(names.flatMap((n) => [ad[n].A, ad[n].B]));
  return { m, step: (batch, rate) => { const g = m.gradAB(batch); opt(names.flatMap((n) => [g[n].dA, g[n].dB]), rate); m.put(); }, keep };
}

/** One fine-tune, on recipes (or, for "story", on Burgess's book), scored as it goes. */
function tune(j) {
  const text = j.kind === "story" ? coyote.train : slice(COOK.train, j.pages, j.seed);
  const { m, step, keep } = setUp(j);
  const dice = rng(SEED + 5000 + j.seed);
  const curve = [];
  const record = (at) => {
    let [a, b] = [0, 0];
    for (let pos = CONTEXT; pos < HALF; pos++) a += m.surprise(HELD, pos);
    for (let pos = HALF; pos < HELD.length; pos++) b += m.surprise(HELD, pos);
    const row = [
      m.lossOver(text, 0, Math.min(text.length, 16000)),
      m.lossOver(COOK.watch),
      m.lossOver(COOK.test),
      (a + b) / (HELD.length - CONTEXT),
      a / (HALF - CONTEXT),
      b / (HELD.length - HALF),
      ...(j.kind === "story" ? [m.lossOver(coyote.test)] : []),
    ];
    if (!row.every(Number.isFinite)) return false;
    curve.push([at, ...row.map(round4)]);
    return true;
  };
  record(0);
  const points = j.steps ? LONG.points : POINTS;
  for (let s = 1; s <= (j.steps ?? STEPS); s++) {
    const batch = [];
    for (let b = 0; b < BATCH; b++) batch.push([text, CONTEXT + Math.floor(dice() * (text.length - CONTEXT))]);
    step(batch, j.rate);
    if (points.includes(s) && !record(s)) break;
  }
  return { curve, ...(j.pages === null ? keep() : {}) };
}

const RUN = { pre: pretrain, tune, adam: tune, story: tune, scale: tune, long: tune };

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

/** An arm's rate: lowest mean watch loss, each run at its own best step. A run that blew up has only the points before it did. */
function bestWatch(j) {
  return mean(SEEDS.map((seed) => Math.min(...read({ ...j, seed }).curve.map((p) => p[COLS.watch]))));
}

/** Runs an arm's list of rates, and one more beyond the end while the best is at an end. */
async function search(jobs) {
  const lists = jobs.map((j) => ({ j, rates: [...(j.kind === "adam" ? ADAM.rates : RATES)] }));
  for (;;) {
    await runAll(lists.flatMap(({ j, rates }) => SEEDS.flatMap((seed) => rates.map((rate) => ({ ...j, seed, rate })))));
    let grew = false;
    for (const l of lists) {
      const score = l.rates.map((rate) => bestWatch({ ...l.j, rate }));
      const at = score.indexOf(Math.min(...score));
      l.pick = l.rates[at];
      if (at === 0) {
        l.rates.unshift(LADDER[LADDER.indexOf(l.pick) - 1]);
        grew = true;
      } else if (at === l.rates.length - 1) {
        l.rates.push(LADDER[LADDER.indexOf(l.pick) + 1]);
        grew = true;
      }
    }
    if (!grew) return lists;
  }
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  if (alice.DATA.length !== JSON.parse(readFileSync(resolve(ROOT, "public/data/write.json"), "utf8")).corpus.chars) throw new Error("Alice is not chapter 1's Alice");

  await runAll(SEEDS.map((seed) => ({ kind: "pre", seed })));
  const worst = gradCheck(baseOf(1), V, COOK.train);
  if (worst > 1e-4) throw new Error(`the adapter's gradient is off by ${worst}`);

  /* The grid, then chapter 15's numbers found again in it. */
  const lists = await search(SIZES.flatMap((pages) => ARMS.map((arm) => ({ kind: "tune", arm, pages }))));
  const warm = JSON.parse(readFileSync(resolve(ROOT, "public/data/warm.json"), "utf8"));
  let matched = 0;
  for (const { j, rates } of lists.filter((l) => l.j.arm === "all"))
    for (const rate of rates) {
      const cell = warm.grid.find((c) => c.start === "warm" && c.pages === j.pages && c.rate === rate);
      if (!cell) continue; /* a rate chapter 15 did not try */
      SEEDS.forEach((seed, s) => {
        for (const row of read({ ...j, rate, seed }).curve) {
          const [, watch, test, old] = cell.curves[s][warm.points.indexOf(row[0])];
          if (row[2] !== watch || row[3] !== test || row[4] !== old) throw new Error(`not chapter 15's run: ${key({ ...j, rate, seed })} at ${row[0]}`);
          matched += 1;
        }
      });
    }
  console.log(`full tuning is chapter 15's at all ${matched} points compared; adapter gradient checked (${worst.toExponential(1)})`);

  const pickOf = (arm, pages) => lists.find((l) => l.j.arm === arm && l.j.pages === pages).pick;
  await runAll(SEEDS.map((seed) => ({ kind: "story", arm: 8, pages: null, rate: pickOf(8, null), seed })));
  const adam = await search(ADAM.arms.map((arm) => ({ kind: "adam", arm, pages: null })));
  const scaled = SEEDS.flatMap((seed) => SCALE.by.flatMap((scale) => SCALE.rates.map((rate) => ({ kind: "scale", arm: SCALE.arm, pages: null, rate, scale, seed }))));
  await runAll(scaled);
  await runAll(SEEDS.flatMap((seed) => LONG.rates.map((rate) => ({ kind: "long", arm: LONG.arm, pages: null, rate, steps: LONG.steps, seed }))));

  if (process.argv.includes("--runs")) {
    for (const l of [...lists, ...adam]) console.log(key({ ...l.j, rate: l.pick, seed: 0 }), bestWatch({ ...l.j, rate: l.pick }).toFixed(3));
    return;
  }

  /* ------------------------------------------------------ what ships -- */

  const cells = (ls) =>
    ls.flatMap(({ j, rates }) =>
      rates.map((rate) => ({ arm: j.arm, pages: j.pages, rate, curves: SEEDS.map((seed) => read({ ...j, rate, seed }).curve.map((row) => row.slice(1))) })),
    );
  const picks = (ls) => ls.map(({ j, pick }) => ({ arm: j.arm, pages: j.pages, rate: pick }));

  /* Question 3: the whole change, taken apart. */
  const at = [0, 1, 2, 4, 8, 16, 32, FULL];
  const names = tablesOf(V);
  const shareOf = (s) => {
    const all = s.reduce((a, x) => a + x * x, 0);
    let run = 0;
    return s.map((x) => round4((run += x * x) / all));
  };
  const patterns = SEEDS.map((seed) => {
    const base = baseOf(seed);
    const w = typed(read({ kind: "tune", arm: "tables", pages: null, rate: pickOf("tables", null), seed }).w);
    const parts = names.map(([n, a, b]) => [n, svd(w[n].map((x, i) => x - base[n][i]), a, b)]);
    const loss = at.map((r) => {
      const cut = copyWeights(base);
      for (const [n, p] of parts) p.top(r).forEach((x, i) => (cut[n][i] += x));
      return round4(machine(cut, V).lossOver(COOK.test));
    });
    const whole = round4(machine(w, V).lossOver(COOK.test));
    if (Math.abs(whole - loss.at(-1)) > 1e-4) throw new Error(`the patterns do not add back up: ${whole} against ${loss.at(-1)}`);
    return { share: Object.fromEntries(parts.map(([n, p]) => [n, shareOf(p.s)])), loss };
  });
  /* A table of pure chance the same shape, to say what "few patterns" is few against. */
  const dice = rng(SEED + 4242);
  const chance = Object.fromEntries(
    names.map(([n, a, b]) => [n, shareOf(svd(new Float64Array(a * b).map(() => Math.sqrt(-2 * Math.log(1 - dice())) * Math.cos(2 * Math.PI * dice())), a, b).s)]),
  );

  /* Question 4: adapter off, and merged then subtracted. Question 5: a second adapter on the same base. */
  const adapterOf = (j) => Object.fromEntries(Object.entries(read(j).ad).map(([n, t]) => [n, { ...t, A: Float64Array.from(t.A), B: Float64Array.from(t.B) }]));
  let [offSame, offCount, wrong, wrongOf] = [0, 0, 0, 0];
  const swap = SEEDS.map((seed) => {
    const base = baseOf(seed);
    const before = copyWeights(base);
    const recipes = withAdapter(base, V, adapterOf({ kind: "tune", arm: 8, pages: null, rate: pickOf(8, null), seed }));
    const story = withAdapter(base, V, adapterOf({ kind: "story", arm: 8, pages: null, rate: pickOf(8, null), seed }));
    const score = (m) => [COOK.test, HELD, coyote.test].map((D) => round4(m.lossOver(D)));
    const out = { base: score(machine(before, V)), recipes: score(recipes), story: score(story) };
    /* The base, after both adapters were trained, loaded and used, against a model trained on Alice again from its seed. */
    const again = pretrain({ seed }).w;
    for (const n of Object.keys(base)) for (let i = 0; i < base[n].length; i++) { offCount += 1; if (Object.is(base[n][i], again[n][i])) offSame += 1; }
    /* Merged into the weights and then subtracted again. */
    const ad = adapterOf({ kind: "tune", arm: 8, pages: null, rate: pickOf(8, null), seed });
    for (const [n] of names) changeOf(ad[n]).forEach((d, i) => { wrongOf += 1; const back = base[n][i] + d - d; if (!Object.is(back, base[n][i])) wrong += 1; });
    return out;
  });

  /* The reel's table: the change rank 2 learned for the last table, for the dozen neurons it moved most. */
  const two = adapterOf({ kind: "tune", arm: 2, pages: null, rate: pickOf(2, null), seed: 1 }).W2;
  const change = changeOf(two);
  const force = Array.from({ length: two.a }, (_, i) => Math.hypot(...change.subarray(i * two.b, (i + 1) * two.b)));
  const rows = force.map((_, i) => i).sort((x, y) => force[y] - force[x]).slice(0, 12).sort((x, y) => x - y);
  const base1 = baseOf(1).W2;
  const three = (x) => Math.round(x * 1000) / 1000;
  const reel = {
    letters: ALPHABET,
    neurons: rows,
    frozen: rows.map((i) => Array.from(base1.subarray(i * two.b, (i + 1) * two.b), three)),
    cols: [0, 1].map((q) => rows.map((i) => three(two.A[q * two.a + i]))),
    rows: [0, 1].map((q) => Array.from(two.B.subarray(q * two.b, (q + 1) * two.b), three)),
  };

  /* What one base writes with no adapter, with one, with the other. */
  const write = (m) => safe(m.write(160, ALPHABET));
  const writing = {
    base: write(machine(baseOf(1), V)),
    recipes: write(withAdapter(baseOf(1), V, adapterOf({ kind: "tune", arm: 8, pages: null, rate: pickOf(8, null), seed: 1 }))),
    story: write(withAdapter(baseOf(1), V, adapterOf({ kind: "story", arm: 8, pages: null, rate: pickOf(8, null), seed: 1 }))),
  };

  const out = {
    texts: {
      recipes: { all: cook.recipes, train: COOK.train.length, watch: COOK.watch.length, test: COOK.test.length },
      alice: { train: alice.SPLIT, heldOut: HELD.length },
      story: { train: coyote.train.length, test: coyote.test.length },
    },
    model: {
      params: Object.values(baseOf(1)).reduce((a, x) => a + x.length, 0),
      batch: BATCH,
      tables: names.map(([name, a, b]) => ({ name, in: a, out: b, max: Math.min(a, b) })),
    },
    page: PAGE,
    steps: STEPS,
    points: POINTS,
    cols: ["practice", "watch", "test", "old", "oldA", "oldB"],
    seeds: SEEDS.length,
    ranks: RANKS,
    sizes: RANKS.map((r) => ({ rank: r, trained: adapterSize(V, r) })),
    grid: cells(lists),
    picks: picks(lists),
    adam: { cells: cells(adam), picks: picks(adam) },
    scale: SCALE.by.flatMap((by) =>
      SCALE.rates.map((rate) => ({ arm: SCALE.arm, by, rate, curves: SEEDS.map((seed) => read({ kind: "scale", arm: SCALE.arm, pages: null, rate, scale: by, seed }).curve.map((row) => row.slice(1))) })),
    ),
    long: {
      arm: LONG.arm,
      steps: LONG.steps,
      points: LONG.points,
      cells: LONG.rates.map((rate) => ({ arm: LONG.arm, pages: null, rate, curves: SEEDS.map((seed) => read({ kind: "long", arm: LONG.arm, pages: null, rate, steps: LONG.steps, seed }).curve.map((row) => row.slice(1))) })),
    },
    patterns: { at, seeds: patterns, chance },
    off: { weights: offCount, same: offSame, mergedWrong: wrong, mergedOf: wrongOf },
    swap,
    reel,
    writing,
    gpt2: gatherGpt2(),
    qwen: qwenShapes(),
  };
  await writeFile(OUT, `${JSON.stringify(out)}\n`);
  console.log(`wrote ${OUT}`);
}

/** DistilGPT-2's runs, as finetune-lora.py left them. */
function gatherGpt2() {
  const dir = resolve(CACHE, "gpt2");
  const get = (f) => JSON.parse(readFileSync(resolve(dir, f), "utf8"));
  const runs = readdirSync(dir)
    .filter((f) => /^(full|\d+)-r.*-s\d\.json$/.test(f))
    .map(get)
    .sort((a, b) => String(a.arm).localeCompare(String(b.arm), "en", { numeric: true }) || a.rate - b.rate || a.seed - b.seed)
    .map(({ arm, rate, seed, trained, curve }) => ({ arm, rate, seed, trained, curve }));
  return { params: 81912576, tokens: get("tokens.json"), stepsAPass: get(`full-r${pyG(get("picks.json").full)}-s1.json`).a_pass, picks: get("picks.json"), runs, checks: get("checks.json"), time: get("time.json") };
}
/** A number as Python's %g prints it, which is how the files are named. */
function pyG(x) {
  return x < 1e-4 ? x.toExponential().replace(/e-(\d)$/, "e-0$1") : String(x);
}

/** Qwen2.5-7B, from its published config: every table a LoRA would sit beside, and the count checked against its weight files. */
function qwenShapes() {
  const c = JSON.parse(readFileSync(resolve(RAW, "qwen7b/config.json"), "utf8"));
  const index = JSON.parse(readFileSync(resolve(RAW, "qwen7b/model.safetensors.index.json"), "utf8"));
  const h = c.hidden_size;
  const kv = (h / c.num_attention_heads) * c.num_key_value_heads;
  const f = c.intermediate_size;
  const tables = [
    ["q_proj", h, h],
    ["k_proj", h, kv],
    ["v_proj", h, kv],
    ["o_proj", h, h],
    ["gate_proj", h, f],
    ["up_proj", h, f],
    ["down_proj", f, h],
  ].map(([name, a, b]) => ({ name, in: a, out: b }));
  const inTables = tables.reduce((s, t) => s + t.in * t.out, 0) * c.num_hidden_layers;
  /* The rest: the word table and the output table, biases on q, k and v, and two norms a layer and one at the end. */
  const rest = 2 * c.vocab_size * h + c.num_hidden_layers * (h + 2 * kv + 2 * h) + h;
  const params = inTables + rest;
  if (params * 2 !== index.metadata.total_size) throw new Error(`Qwen2.5-7B: counted ${params}, its files hold ${index.metadata.total_size / 2}`);
  return { layers: c.num_hidden_layers, tables, params, bytes: index.metadata.total_size };
}

/** The words src/lib/dataSafety.test.ts blocks: a sample that hits one is withheld, and says so. */
function safe(text) {
  const bad =
    /\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy|zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
  return bad.test(text) || /(fuck|cunt|n[i1]gg|whore|retard|asshole)/i.test(text) ? "(withheld: offensive words)" : text;
}
