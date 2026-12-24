/**
 * Pick the Ruler: chapter 17's game and its numbers. Two real language models
 * with their weights rounded to fewer bits, a fine-tune on a rounded base
 * (data/scripts/quantise.py), and the memory two published models need at each
 * width (data/scripts/build-quantise.mjs).
 *
 * The page reads every run (public/data/quant.json) on the server and hands
 * the game and the reel a small view (rulerView). Every number shown is worked
 * out here.
 */

import { fmt, mean, two } from "./startWarm";

/** One scoring: the rounding error (as a share of the weights' own size) and the loss of each of the 96 chunks. */
export type Run = { err: number; loss: number[]; /** Weights left exact, where a run leaves any. */ kept?: number };
export type TableStat = {
  name: string;
  out: number;
  in: number;
  /** Standard deviation of its weights; the furthest and second furthest weight in those units; and the size only one weight in a thousand passes. */
  sd: number;
  far: number;
  second: number;
  thousandth: number;
  kurtosis: number;
  /** Rounded with one 4-bit ruler: the share of weights on zero, and how many of the 16 marks hold 99% of them. */
  zero4: number;
  marks99: number;
  beyond5: number;
  groupFar: number;
  err: Record<"table" | "row" | "64" | "nf4", number>;
};
type Library = { layers: Record<string, number>; head: string; headBits: string; weights: number; bytes: number; loss: number[] };
export type ModelRuns = {
  params: number;
  inBlocks: number;
  words: number;
  bf16Same: boolean;
  /** The tables inside the blocks, then the word table. */
  tables: TableStat[];
  runs: Record<string, Run>;
  bnb: { version: string; codesDiffer: number; codes: number; err: { plain: number; double: number }; plain: Library; double: Library };
};
export type Base = "none" | "nf4" | "even3";
export type Rounded = "nf4" | "even3";
/** A row of a curve is [step, watch, test, alice]. */
export type TuneRun = { base: Base; rate: number; seed: number; curve: number[][] };
export type Big = { name: string; layers: number; tables: { name: string; in: number; out: number }[]; inBlocks: number; words: number; small: number; params: number; bytes: number; kv: number };
export type QuantData = {
  text: { names: string[]; each: number; tokens: number };
  distil: ModelRuns;
  qwen: ModelRuns;
  /** The check in 32-bit sums. */
  qwen32: { base: number[]; group4: number[] };
  look: { name: string; out: number; in: number; first: number[]; sd: number; end: number; endAt: [number, number]; table: number[]; own: number[]; rowFar: number[]; rowBeyond20: number };
  pack: { name: string; out: number; in: number; weights: number; bytes: number; codes: number; rulers: number; float16Bytes: number };
  tune: {
    picks: Record<Base, number>;
    stepsAPass: number;
    runs: TuneRun[];
    /** Every way of using a finished adapter, at its stop, for every seed that has one. */
    merge: { way: string; seed: number; watch: number; test: number; alice: number }[];
    /** Seed 1 at the two rates not picked: an adapter beside a rounded base, trained there or on the unrounded one. */
    mergeRates: { runs: Rounded; trained: Base; rate: number; test: number }[];
    /** Merged into the 4-bit weights and rounded again: weights on their old mark, and the error of that rounding as a share of the change. */
    still: { seed: number; sameMark: number; lost: number }[];
  };
  big: Big[];
};
export type Which = "distil" | "qwen";

/* ---------------------------------------------------------- rounding -- */

/** Two-sided 95% points of Student's t for n differences: 96 chunks, one text's 24, and pairs of training runs. */
const T95: Record<number, number> = { 96: 1.98525, 24: 2.06866, 10: 2.26216, 5: 2.77645, 3: 4.30265 };

export type Gap = { mean: number; lo: number; hi: number; /** The interval leaves out zero. */ real: boolean };
/** Differences a - b taken chunk by chunk, with a 95% t interval. */
export function gap(a: number[], b: number[]): Gap {
  const d = a.map((x, i) => x - b[i]);
  const t = T95[d.length];
  if (!t) throw new Error(`no t value for ${d.length} differences`);
  const m = mean(d);
  const half = (t * Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / (d.length - 1))) / Math.sqrt(d.length);
  return { mean: m, lo: m - half, hi: m + half, real: m - half > 0 || m + half < 0 };
}

export const runOf = (d: QuantData, which: Which, id: string): Run => {
  const r = d[which].runs[id];
  if (!r) throw new Error(`no run ${which}/${id}`);
  return r;
};
export const lossOf = (d: QuantData, which: Which, id: string) => mean(runOf(d, which, id).loss);
/** How much worse than the unrounded model. */
export const costOf = (d: QuantData, which: Which, id: string) => gap(runOf(d, which, id).loss, runOf(d, which, "base").loss);
/** One way of rounding against another, over all the text and text by text. */
export function versus(d: QuantData, which: Which, a: string, b: string) {
  const [x, y] = [runOf(d, which, a), runOf(d, which, b)];
  const n = d.text.each;
  return { all: gap(x.loss, y.loss), texts: d.text.names.map((name, i) => ({ name, ...gap(x.loss.slice(i * n, (i + 1) * n), y.loss.slice(i * n, (i + 1) * n)) })), err: [x.err, y.err] as const };
}

export const WIDTHS = [8, 6, 4, 3, 2] as const;
export type Ruler = "table" | "row" | 64;
export const RULERS: Ruler[] = ["table", "row", 64];
export const evenId = (bits: number, ruler: Ruler | number) => `even${bits}-${ruler}`;

/** Evenly spaced marks as the runs use them: 2^bits of them, zero among them, the last one on `end`. */
export const evenMarks = (bits: number, end: number) => Array.from({ length: 2 ** bits }, (_, i) => ((i - 2 ** (bits - 1)) * end) / -(2 ** (bits - 1)) + 0).sort((a, b) => a - b);
/** The 16 values of appendix E of the QLoRA paper. */
export const NF4 = [
  -1, -0.6961928009986877, -0.5250730514526367, -0.39491748809814453, -0.28444138169288635, -0.18477343022823334, -0.09105003625154495, 0, 0.07958029955625534, 0.16093020141124725, 0.24611230194568634,
  0.33791524171829224, 0.44070982933044434, 0.5626170039176941, 0.7229568362236023, 1,
];
export const nearestMark = (x: number, marks: number[]) => marks.reduce((b, m, i) => (Math.abs(x - m) < Math.abs(x - marks[b]) ? i : b), 0);
export const furthest = (xs: number[]) => xs.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));

/* ------------------------------------------------------------ memory -- */

/** Weights that share a ruler, as bitsandbytes cuts them, and the bytes each ruler takes: one 32-bit number. */
export const GROUP = 64;
export type Width = 16 | 8 | 4 | "4dq";
/**
 * Bytes to hold a model's weights as bitsandbytes stores them. Only the tables
 * inside the blocks are rounded; the word table, the output table, norms and
 * biases stay at 16 bits. 8 bits: one 32-bit ruler for each row. 4 bits: one
 * for each 64 weights. "4dq": those rulers in 8 bits, with one 32-bit number
 * for each 256 of them (the paper's double quantisation).
 */
export function holdBytes(m: Big, width: Width) {
  const rest = 2 * (m.params - m.inBlocks);
  if (width === 16) return { tables: 2 * m.inBlocks, rulers: 0, rest };
  if (width === 8) return { tables: m.inBlocks, rulers: 4 * m.layers * m.tables.reduce((s, t) => s + t.out, 0), rest };
  const groups = m.inBlocks / GROUP;
  return { tables: m.inBlocks / 2, rulers: width === 4 ? 4 * groups : groups + (4 * groups) / 256, rest };
}
export const total = (b: { tables: number; rulers: number; rest: number }) => b.tables + b.rulers + b.rest;
/** Numbers a rank r adapter trains beside all seven tables of every layer. */
export const adapterSize = (m: Big, rank: number) => m.layers * m.tables.reduce((s, t) => s + rank * (t.in + t.out), 0);
/** Bytes held while tuning, before any text goes through: the frozen base, and 16 for each adapter number (itself, its gradient, Adam's two averages, 4 each), as in chapter 16. `lifted`: PEFT's usual preparation, which turns what was left at 16 bits into 32. */
export const tuneBytes = (m: Big, width: Width, rank: number, lifted = false) => {
  const b = holdBytes(m, width);
  return total(b) + (lifted ? b.rest : 0) + 16 * adapterSize(m, rank);
};
/** The running notes a model keeps while it reads and writes (its KV cache), 16-bit, for one token of one text. */
export const cacheBytes = (m: Big) => 2 * m.layers * m.kv * 2;

/* ------------------------------------------------------------ tuning -- */

export const BASES: Base[] = ["none", "nf4", "even3"];
export const tuneRuns = (d: QuantData, base: Base, rate = d.tune.picks[base]) => d.tune.runs.filter((r) => r.base === base && r.rate === rate).sort((a, b) => a.seed - b.seed);
/** The row with the lowest loss on the choosing recipes. */
export const stopRow = (r: TuneRun) => r.curve.reduce((a, b) => (b[1] < a[1] ? b : a));

/** Differences a - b between runs of the same seed. The plan's bar for tuning: the interval leaves out zero and every seed points the same way. */
export type Paired = Gap & { seeds: number[]; each: number[] };
type BySeed = Map<number, number>;
export function paired(a: BySeed, b: BySeed, keep: (seed: number) => boolean = () => true): Paired {
  const seeds = [...a.keys()].filter((s) => b.has(s) && keep(s)).sort((x, y) => x - y);
  const each = seeds.map((s) => a.get(s)! - b.get(s)!);
  const g = gap(each, each.map(() => 0));
  return { ...g, real: g.real && Math.min(...each) * Math.max(...each) > 0, seeds, each };
}
/** Seeds 6 to 10 were fixed as a test of the 4-bit gap after five had been seen; seeds 1 to 5 were not planned that way (PROVENANCE). */
export const fresh = (seed: number) => seed > 5;

export type TuneRow = { base: Base; rate: number; start: number; aliceStart: number; /** Every seed. */ test: number[]; alice: number[]; /** Behind the unrounded base, the seeds that count: the fresh five for NF4, the planned three for 3 bits. */ behind: Paired; /** The same over seeds 1 to 5, and over all. */ early: Paired; all: Paired };
export function tuneRows(d: QuantData): TuneRow[] {
  const at = (base: Base, col: number): BySeed => new Map(tuneRuns(d, base).map((r) => [r.seed, stopRow(r)[col]]));
  return BASES.map((base) => {
    const rs = tuneRuns(d, base);
    const [mine, plain] = [at(base, 2), at("none", 2)];
    return {
      base,
      rate: rs[0].rate,
      start: rs[0].curve[0][2],
      aliceStart: rs[0].curve[0][3],
      test: [...mine.values()],
      alice: [...at(base, 3).values()],
      behind: paired(mine, plain, base === "nf4" ? fresh : undefined),
      early: paired(mine, plain, (s) => !fresh(s)),
      all: paired(mine, plain),
    };
  });
}

/** What can be done with an adapter, for a base rounded to `b`; "plain" is one trained on the unrounded model. */
export const waysOf = (b: Rounded) => ({
  beside: `${b} adapter beside ${b} base`,
  again: `${b} adapter into ${b} base, rounded again`,
  through: `${b} adapter into unrounded base, then rounded`,
  unrounded: `${b} adapter into unrounded base`,
  plainBeside: `plain adapter beside ${b} base`,
  plainThrough: `plain adapter into unrounded base, then rounded to ${b}`,
});
export type Way = keyof ReturnType<typeof waysOf>;
/** The unrounded model with the adapter trained on it. */
export const PLAIN = "plain adapter into unrounded base";
/** One way's losses by seed. */
export function scored(d: QuantData, way: string, col: "test" | "alice" = "test"): BySeed {
  const rows = d.tune.merge.filter((m) => m.way === way);
  if (!rows.length) throw new Error(`no run ${way}`);
  return new Map(rows.map((m) => [m.seed, m[col]]));
}
/** One way of using an adapter against another on the same rounded base, same seeds. */
export const wayGap = (d: QuantData, b: Rounded, x: Way, y: Way, keep?: (seed: number) => boolean) => paired(scored(d, waysOf(b)[x]), scored(d, waysOf(b)[y]), keep);
/** The adapter trained on the unrounded model against the one trained on the rounded base, both run beside that base: what training there was worth. */
export const worthOf = (d: QuantData, b: Rounded, keep?: (seed: number) => boolean) => wayGap(d, b, "plainBeside", "beside", keep);
/** Each way for one rounded base, against the adapter beside the base it was trained on, over the seeds both have. */
export function wayRows(d: QuantData, b: Rounded) {
  const seeds = [...scored(d, waysOf(b).beside).keys()];
  return (Object.keys(waysOf(b)) as Way[]).map((id) => {
    const over = (col: "test" | "alice") => mean(seeds.map((s) => scored(d, waysOf(b)[id], col).get(s)!));
    return { id, test: over("test"), alice: over("alice"), move: id === "beside" ? null : wayGap(d, b, id, "beside") };
  });
}

/* ------------------------------------------------------------- view -- */

const r5 = (x: number) => Math.round(x * 1e5) / 1e5;
const slim = (g: { mean: number; lo: number; hi: number }) => ({ mean: r5(g.mean), lo: r5(g.lo), hi: r5(g.hi) });
/** The card in mission 1, and the adapter rank tuned throughout: chapter 16's. */
export const CARD_GB = 48;
export const RANK = 8;

/** What the game and the reel need, worked out from every run on the server. */
export function rulerView(d: QuantData) {
  const big = d.big.find((b) => b.name === "Qwen2.5-72B")!;
  const gb = (b: ReturnType<typeof holdBytes>) => ({ tables: r5(b.tables / 1e9), rulers: r5(b.rulers / 1e9), rest: r5(b.rest / 1e9) });
  const loss = (w: Which, id: string) => r5(lossOf(d, w, id));
  const model = (w: Which) => ({
    base: loss(w, "base"),
    table4: loss(w, "even4-table"),
    group4: loss(w, "even4-64"),
    group3: loss(w, "even3-64"),
    widths: WIDTHS.map((b) => ({ bits: b, err: r5(runOf(d, w, evenId(b, 64)).err), cost: r5(costOf(d, w, evenId(b, 64)).mean) })),
  });
  const rows = tuneRows(d);
  const worth = worthOf(d, "even3");
  return {
    look: { first: d.look.first, in: d.look.in, out: d.look.out, end: d.look.end, sd: r5(d.look.sd), onZero: d.look.table[8] },
    big: { name: big.name, params: big.params, bars: { 16: gb(holdBytes(big, 16)), 8: gb(holdBytes(big, 8)), 4: gb(holdBytes(big, 4)) }, cache: r5((1000 * cacheBytes(big)) / 1e9) },
    distil: model("distil"),
    qwen: model("qwen"),
    tune: {
      rows: rows.map((r) => ({ base: r.base, seeds: r.behind.seeds.length, start: r5(r.start), end: r5(mean(r.test)), before: r5(r.start - rows[0].start), after: { ...slim(r.behind), real: r.behind.real } })),
      /** At 3 bits, an adapter trained on the unrounded model, run beside the same rounded base: how far behind it ends, same seeds. */
      elsewhere: r5(worth.mean + rows.find((r) => r.base === "even3")!.behind.mean),
    },
  };
}
export type RulerView = ReturnType<typeof rulerView>;

/* ---------------------------------------------------------- missions -- */

/** Mission 2's bands: the share of the whole-table ruler's rise in loss that is left with a ruler for every 64 weights. */
export const REST_BANDS = [
  [-Infinity, 0.1],
  [0.1, 0.5],
  [0.5, Infinity],
] as const;
/** Mission 3's: what 3 bits cost as a multiple of what 4 bits cost. */
export const TIMES_BANDS = [
  [-Infinity, 1.5],
  [1.5, 3],
  [3, Infinity],
] as const;
/** Mission 4's: how much of the 3-bit model's gap is left after tuning. */
export const LEFT_BANDS = [
  [-Infinity, 0.1],
  [0.1, 2 / 3],
  [2 / 3, Infinity],
] as const;
export const bandOf = (bands: readonly (readonly [number, number])[], x: number) => bands.findIndex(([lo, hi]) => x >= lo && x < hi);
/** What 3 bits cost against 4, both with a ruler for every 64 weights. */
export const timesOf = (m: RulerView["distil"]) => (m.group3 - m.base) / (m.group4 - m.base);
/** What is left of the rise once every group has its own ruler. */
export const restOf = (m: RulerView["distil"]) => (m.group4 - m.base) / (m.table4 - m.base);

export type MissionId = "fit" | "ruler" | "bits" | "tune";
export type Mission = { id: MissionId; goal: (v: RulerView) => string; options: string[]; rule: string };

const tuned = (v: RulerView, base: Base) => v.tune.rows.find((r) => r.base === base)!;
export const share = (x: number) => `${Math.round(100 * x)}%`;

/* A question states every setting its answer depends on, and nothing before it, reel included, may give the answer away. */
export const MISSIONS: Mission[] = [
  {
    id: "fit",
    goal: (v) => `${v.big.name} has ${(v.big.params / 1e9).toFixed(1)} billion weights. Your graphics card, the part that runs it, has ${CARD_GB} GB. How many bits a weight, at most, will fit? Only the tables in its blocks are rounded; the rest stay at 16 bits.`,
    options: ["16 bits", "8 bits", "4 bits", "None of these"],
    rule: "Do this sum first: weights × bits ÷ 8, plus the rulers, plus what you leave alone.",
  },
  {
    id: "ruler",
    goal: (v) => `Round the tables in DistilGPT-2’s blocks to 4 bits, one ruler for each whole table, reaching its furthest weight: loss ${two(v.distil.base)} becomes ${two(v.distil.table4)}. Give every ${GROUP} weights a ruler instead, still 4 bits. How much of that rise is left?`,
    options: ["Under a tenth", "A tenth to a half", "Over half"],
    rule: "One far weight stretches a shared ruler for everybody.",
  },
  {
    id: "bits",
    goal: (v) => `With a ruler for every ${GROUP} weights, 4 bits cost DistilGPT-2 ${two(v.distil.group4 - v.distil.base)} in loss. To save more memory you go down to 3 bits, 8 marks a ruler, same groups. The cost becomes:`,
    options: ["Under 1.5 times as much", "1.5 to 3 times as much", "Over 3 times as much"],
    rule: "With plain rounding, each bit you take away costs more than the last.",
  },
  {
    id: "tune",
    goal: (v) => `You take the 3-bit model, ${two(tuned(v, "even3").before)} behind on recipes. Freeze it and train a rank ${RANK} adapter beside its tables on recipes, up to 5 passes; tune the unrounded model the same way. On unseen recipes, how much of that gap is left?`,
    options: ["Under a tenth", "A tenth to two thirds", "Over two thirds"],
    rule: "This is QLoRA, usually done at 4 bits. Tune on the version you will run.",
  },
];
export const optionsOf = (mission: number) => MISSIONS[mission].options;

/** The index of each mission's right option, worked out from the arithmetic and the measurements. */
export function correctChoice(v: RulerView, mission: number): number {
  switch (MISSIONS[mission].id) {
    case "fit": {
      const i = ([16, 8, 4] as const).findIndex((w) => total(v.big.bars[w]) <= CARD_GB);
      return i < 0 ? 3 : i;
    }
    case "ruler":
      return bandOf(REST_BANDS, restOf(v.distil));
    case "bits":
      return bandOf(TIMES_BANDS, timesOf(v.distil));
    case "tune": {
      const r = tuned(v, "even3");
      return bandOf(LEFT_BANDS, r.after.mean / r.before);
    }
  }
}

/* ------------------------------------------------------------- scene -- */

export type RulerScene = { mission: number; picked: number | null; done: boolean; score: number };
export const newScene = (): RulerScene => ({ mission: 0, picked: null, done: false, score: 0 });
export function pick(v: RulerView, s: RulerScene, choice: number): RulerScene {
  if (s.done || s.picked !== null) return s;
  if (!Number.isInteger(choice) || choice < 0 || choice >= optionsOf(s.mission).length) return s;
  return { ...s, picked: choice, score: s.score + (choice === correctChoice(v, s.mission) ? 100 : 0) };
}
export const pickedRight = (v: RulerView, s: RulerScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: RulerScene): RulerScene {
  if (s.picked === null || s.done) return s;
  const mission = s.mission + 1;
  return mission >= MISSIONS.length ? { ...s, done: true } : { ...s, mission, picked: null };
}
export const pointsOf = (s: RulerScene) => s.score;

export { fmt, mean, two };
