/**
 * Generates public/data/tunedata.json
 *
 * AI engineer, chapter 18: the data for a fine-tune.
 *
 * The measuring is data/scripts/tune-data.py; the plan, written before any run
 * that counts, is at its top. This gathers its files from
 * data/raw/cache/tunedata/, adds up the per-row losses, picks out the few rows
 * of Dolly the reel shows, and checks that everything hangs together. It
 * chooses nothing.
 *
 * Input: the cache, and data/raw/dolly/dolly.jsonl
 *   (https://huggingface.co/datasets/databricks/databricks-dolly-15k)
 * Run: node data/scripts/build-tune-data.mjs
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CACHE = resolve(ROOT, "data/raw/cache/tunedata");
const OUT = resolve(ROOT, "public/data/tunedata.json");

const json = (...p) => JSON.parse(readFileSync(resolve(CACHE, ...p), "utf8"));
const files = (dir) => readdirSync(resolve(CACHE, dir)).filter((f) => f.endsWith(".json")).sort();
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const sig = (x, n = 4) => Number(x.toPrecision(n));
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** Summed loss and tokens of a set of rows. */
const add = (rows) => [r4(rows.reduce((s, x) => s + x[0], 0)), rows.reduce((s, x) => s + x[1], 0)];

const pool = json("pool.json");
const KINDS = ["open_qa", "classification", "brainstorming", "general_qa", "creative_writing"];
const kinds = pool.test.map((r) => r.kind);
must(kinds.every((k) => KINDS.includes(k)), "a kind of question we do not know");

const run = (dir) => (f) => {
  const r = json(dir, f);
  const mine = kinds.slice(0, r.test.length);
  must(r.test.every((x) => x.length === 4 && x.every(Number.isFinite)), `${f}: finite scores`);
  must(r.stop === r.curve.reduce((a, b) => (b[1] < a[1] ? b : a))[0], `${f}: the stop is the lowest choosing loss`);
  return {
    kind: r.arm[0],
    rows: r.arm[1],
    share: r.arm[2] ?? 0,
    rate: r.rate,
    seed: r.seed,
    aPass: r.aPass,
    curve: r.curve,
    stop: r.stop,
    test: add(r.test),
    by: Object.fromEntries(KINDS.map((k) => [k, add(r.test.filter((_, i) => mine[i] === k))])),
    /* The mean chance of the stop token inside an answer, and right after it. */
    stopInside: sig(mean(r.test.map((x) => x[2]))),
    stopAfter: sig(mean(r.test.map((x) => x[3]))),
    wrongQuestion: r.wrongQuestion,
    ...(r.often ? { often: r.often, once: r.once } : {}),
  };
};

/* What the first round called reworded are copies with a new opening. */
const SAID = { copiesReworded: "copiesOpened", testReworded: "testOpened" };
const leak = (dir) => files(dir).map((f) => {
  const r = json(dir, f);
  return { rows: r.n, rate: r.rate, seed: r.seed, points: r.points.map(({ step, passes, ...sets }) => ({ step, passes, ...Object.fromEntries(Object.entries(sets).map(([k, v]) => [SAID[k] ?? k, add(v)])) })) };
});

const puzzle = json("puzzle.json");
/* 0.003 is the first round's rate for 800 rows, 0.001 the second's; the first files did not store theirs, so it is read off the name. */
const split = files("split").map((f) => {
  const rate = Number(f.match(/^r([\d.]+)-s/)[1]);
  const r = json("split", f);
  const big = puzzle.held[r.seed];
  const part = (i) => (!r.related[i] ? "rest" : big[i] ? "puzzle" : r.kind[i] === "classification" ? "sorting" : "other");
  const pieces = ["rest", "puzzle", "sorting", "other"];
  const cut = (scores) => ({ related: add(scores.filter((_, i) => r.related[i])), ...Object.fromEntries(pieces.map((p) => [p, add(scores.filter((_, i) => part(i) === p))])) });
  must(r.rate === undefined || r.rate === rate, `${f}: its rate`);
  return { seed: r.seed, rate, rows: r.n, held: r.related.length, related: r.related.filter(Boolean).length, puzzle: r.related.filter((x, i) => x && big[i]).length, replaced: r.replaced, random: Object.fromEntries(Object.entries(r.random).map(([k, v]) => [k, cut(v)])), grouped: Object.fromEntries(Object.entries(r.grouped).map(([k, v]) => [k, cut(v)])) };
});

const forms = (dir, f) => {
  const r = json(dir, f);
  return Object.fromEntries(Object.entries(r.forms).map(([k, v]) => [k, { test: add(v.test), stopAfter: sig(mean(v.test.map((x) => x[3]))), stopped: v.wrote.filter((w) => w.stopped).length, asked: v.wrote.length, empty: v.wrote.filter((w) => !w.text.trim()).length, broke: v.wrote.filter((w) => w.text.startsWith("\n")).length }]));
};
/** What the 400-row models do behind each layout, by rate and seed: the first round's five layouts at 0.001, and the second round's. */
const written = (rate, s) => ({ ...(rate === 0.001 ? forms("forms", `distil-s${s}.json`) : {}), ...forms("forms2", `r${rate}-s${s}.json`) });
/** Loss by place: [summed loss of the first answer tokens, of the rest, tokens, rows]. For the answers with the line break put back in front, also the mean chance of that break. */
const placed = (f) => {
  const r = json("places", f);
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { sums: [r4(v.reduce((a, x) => a + x[0], 0)), r4(v.reduce((a, x) => a + x[1], 0)), v.reduce((a, x) => a + x[2], 0), v.length], ...(k === "breakFirst" ? { chance: sig(mean(v.map((x) => Math.exp(-x[0])))) } : {}) }]));
};
/* Once the missing break is written, the text is the one the right prompt makes, so the rest of the answer must score the same. */
for (const f of files("places")) {
  const r = json("places", f);
  must(r.same.every((x, i) => Math.abs(x[0] + x[1] - r.breakFirst[i][1]) < 0.05), `${f}: the same loss once the break is there`);
}
const SEEDS = [1, 2, 3, 4, 5];
const RATES = [0.001, 0.003];
const byRate = (of) => Object.fromEntries(RATES.map((r) => [r, Object.fromEntries(SEEDS.map((s) => [s, of(r, s)]))]));

const dolly = readFileSync(resolve(ROOT, "data/raw/dolly/dolly.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
/* The reel's eight: real rows, picked by hand to show a copy, relatives and strangers. */
const REEL = [12077, 2181, 1113, 13478, 2036, 2548, 1665, 11972];
const cutAt = (s) => (s.length <= 60 ? s : `${s.slice(0, 60).replace(/\s+\S*$/, "")}…`);
const reel = REEL.map((id) => ({ id, q: dolly[id].instruction.trim(), a: cutAt(dolly[id].response.trim().replace(/\s+/g, " ")) }));

const count = json("count.json");
const out = {
  count: { rows: count.rows, /* the same in every field, and the same question, passage and answer but for capitals and punctuation */ whole: count.rows - new Set(dolly.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => r[k].split(/\s+/).join(" ").trim())))).size, exact: count.exact, sameQuestion: count.sameQuestion, passages: count.passages, by: count.by },
  related: json("related.json"),
  puzzle: puzzle.rows,
  pool: { short: pool.short, single: pool.single, choose: pool.choose.length, test: pool.test.length, train: pool.train.length, kinds: Object.fromEntries(KINDS.map((k) => [k, kinds.filter((x) => x === k).length])) },
  runs: files("runs").map(run("runs")),
  leak: leak("leak"),
  split,
  openings: json("openings.json"),
  forms: byRate(written),
  places: byRate((r, s) => placed(`r${r}-s${s}.json`)),
  chatPlaces: placed("chat.json"),
  wrote: files("wrote").map((f) => {
    const w = json("wrote", f);
    return { arm: f.replace(/-s\d+\.json$/, ""), seed: Number(f.match(/-s(\d+)/)[1]), stopped: w.filter((x) => x.stopped).length, asked: w.length };
  }),
  qwen: files("qwen").map(run("qwen")),
  qwenLeak: leak("qwenleak"),
  chat: forms("forms", "chat.json"),
  reel,
};
writeFileSync(OUT, `${JSON.stringify(out)}\n`);
console.log(`wrote ${OUT}, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
