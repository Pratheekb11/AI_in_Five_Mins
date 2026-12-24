/**
 * Train a Sliver: chapter 16's game and its numbers. Chapter 15's fine-tune
 * done again with the weights frozen and a low-rank change beside them
 * (data/scripts/build-lora.mjs), DistilGPT-2 put through the same comparison
 * (data/scripts/finetune-lora.py), and the arithmetic for a 7B model.
 *
 * The page reads every curve (public/data/lora.json) on the server and hands
 * the game and the reel a small view (sliverView). Every number shown is
 * worked out here.
 */

import { crossing, type Curve, diff, type Diff, fmt, heightAt, mean, stopAt, TEST, two } from "./startWarm";

/** "all": every weight moves. "tables": the two big tables move whole. A number: LoRA at that rank. */
export type Arm = "all" | "tables" | number;
/** One row per point in `points`: [practice, watch, test, old, oldA, oldB]. */
export type Cell = { arm: Arm; pages: number | null; rate: number; curves: Curve[] };
export type Pick = { arm: Arm; pages: number | null; rate: number };
/** One DistilGPT-2 run; a row is [step, watch, test, alice]. */
export type GptRun = { arm: "full" | number; rate: number; seed: number; trained: number; curve: number[][] };
export type Shape = { name: string; in: number; out: number };

export type LoraData = {
  texts: {
    recipes: { all: number; train: number; watch: number; test: number };
    alice: { train: number; heldOut: number };
    story: { train: number; test: number };
  };
  model: { params: number; batch: number; tables: (Shape & { max: number })[] };
  page: number;
  steps: number;
  points: number[];
  cols: string[];
  seeds: number;
  ranks: number[];
  sizes: { rank: number; trained: number }[];
  grid: Cell[];
  picks: Pick[];
  adam: { cells: Cell[]; picks: Pick[] };
  /** Rank 8 with the change multiplied by `by`: is the scale to blame for what LoRA misses? */
  scale: { arm: number; by: number; rate: number; curves: Curve[] }[];
  /** Rank 8 given three times the steps. */
  long: { arm: number; steps: number; points: number[]; cells: Cell[] };
  patterns: { at: number[]; seeds: { share: Record<string, number[]>; loss: number[] }[]; chance: Record<string, number[]> };
  off: { weights: number; same: number; mergedWrong: number; mergedOf: number };
  /** Loss on [recipes, Alice, the third book], for the base and for each adapter on it, seed by seed. */
  swap: Record<"base" | "recipes" | "story", number[]>[];
  reel: { letters: string; neurons: number[]; frozen: number[][]; cols: number[][]; rows: number[][] };
  writing: Record<"base" | "recipes" | "story", string>;
  gpt2: {
    params: number;
    tokens: Record<"train" | "watch" | "test" | "alice", number>;
    stepsAPass: number;
    picks: Record<string, number>;
    runs: GptRun[];
    checks: {
      adapterBytes: number;
      fullBytes: number;
      baseSame: boolean;
      offSame: boolean;
      unmergedWrong: number;
      merged: { maxGap: number; meanAbsLogit: number; sameTop: number; loss: [number, number] };
      svd: { seed: number; ranks: number[]; share: number[]; need90: number[]; loss: number[]; whole: number }[];
    };
    time: { threads: number; seconds: Record<string, number> };
  };
  qwen: { layers: number; tables: Shape[]; params: number; bytes: number };
};

export const OLD = 3;
const OLD_A = 4;
const OLD_B = 5;

/* ------------------------------------------------------- arithmetic -- */

/** What LoRA trains beside one table: a column as long as its output side and a row as long as its input side, `rank` times. */
export const sliver = (t: { in: number; out: number }, rank: number) => rank * (t.in + t.out);
/** Above this rank the adapter holds more numbers than the table it changes. */
export const breakEven = (t: { in: number; out: number }) => (t.in * t.out) / (t.in + t.out);
/** Numbers a rank trains beside every table of the 7B model's 28 layers. */
export const qwenAdapter = (d: LoraData, rank: number) => d.qwen.layers * d.qwen.tables.reduce((s, t) => s + sliver(t, rank), 0);
/**
 * Bytes held while training with Adam, before any text goes through: 16 for
 * each trained weight (itself 4, its gradient 4, Adam's two running averages
 * 8) and 2 for each frozen one. Biderman et al. (2024), appendix H, count the
 * same way.
 */
export const trainingBytes = (params: number, adapter: number | null) => (adapter === null ? 16 * params : 2 * params + 16 * adapter);

/* ---------------------------------------------------------- lookups -- */

export function cellOf(cells: Cell[], arm: Arm, pages: number | null, rate: number): Cell {
  const c = cells.find((x) => x.arm === arm && x.pages === pages && x.rate === rate);
  if (!c) throw new Error(`no run for ${arm}, ${pages} pages, rate ${rate}`);
  return c;
}
/** The arm at the rate its watch recipes chose. */
export function chosen(d: LoraData, arm: Arm, pages: number | null): Cell {
  return cellOf(d.grid, arm, pages, d.picks.find((p) => p.arm === arm && p.pages === pages)!.rate);
}
/** A column at each run's own best step, chosen on the watch recipes. */
export const atStop = (c: Cell, col: number) => c.curves.map((r) => r[stopAt(r)][col]);

export type RankRow = {
  arm: Arm;
  trained: number;
  rate: number;
  test: number[];
  old: number[];
  /** Worse than full tuning by. */
  behind: Diff;
  /** The share of full tuning's improvement on the recipes this arm got, seed by seed. */
  share: number[];
  /** How many runs were still at their best on the last step. */
  capped: number;
};
/** Every arm at one size, at its chosen rate and step. */
export function rankRows(d: LoraData, pages: number | null, cells = d.grid, picks = d.picks): RankRow[] {
  const get = (arm: Arm) => cellOf(cells, arm, pages, picks.find((p) => p.arm === arm && p.pages === pages)!.rate);
  const full = atStop(get("all"), TEST);
  return picks
    .filter((p) => p.pages === pages)
    .map(({ arm, rate }) => {
      const c = get(arm);
      const test = atStop(c, TEST);
      return {
        arm,
        rate,
        trained: trainedBy(d, arm),
        test,
        old: atStop(c, OLD),
        behind: diff(test, full),
        share: test.map((x, s) => (c.curves[s][0][TEST] - x) / (c.curves[s][0][TEST] - full[s])),
        capped: c.curves.filter((r) => stopAt(r) === d.points.length - 1).length,
      };
    });
}
export function trainedBy(d: LoraData, arm: Arm): number {
  if (arm === "all") return d.model.params;
  if (arm === "tables") return d.model.tables.reduce((s, t) => s + t.in * t.out, 0);
  return d.sizes.find((s) => s.rank === arm)!.trained;
}

/* ------------------------------------------- forgetting, at equal learning -- */

/**
 * Recipe losses at which the two ways of tuning are compared: every 0.05 from
 * just under the untouched model, then the lowest hundredth rank 8 reaches on
 * every seed at rate 0.1. Who has lost more Alice changes along this list, and
 * with the rates and the rank, so nothing may quote one level alone.
 */
export const LEVELS = [2.1, 2.05, 2, 1.95, 1.9, 1.87];
/** The two the game marks. */
export const EARLY = 2.05;
export const LATE = 1.87;

/** The old text's loss where a curve's recipe loss first reaches `level`, on straight lines between scored steps; null if it never gets there. */
function oldAt(xs: number[], curve: number[][], level: number, col: number): number | null {
  const step = crossing(xs, curve.map((x) => x[TEST]), level);
  return step === null ? null : heightAt(xs, curve.map((x) => x[col]), step);
}
const everySeed = (xs: (number | null)[]) => (xs.some((x) => x === null) ? null : (xs as number[]));

/** Alice's loss at one recipe loss, seed by seed; null unless every seed gets there. */
export function aliceAt(d: LoraData, arm: Arm, rate: number, level: number, col = OLD): number[] | null {
  return everySeed(cellOf(d.grid, arm, null, rate).curves.map((r) => oldAt(d.points.slice(0, r.length), r, level, col)));
}
/** LoRA's Alice loss minus full tuning's at one recipe loss, all pages. Below zero, LoRA had lost less. */
export function gapAt(d: LoraData, arm: Arm, rate: number, fullRate: number, level: number): Diff | null {
  const l = aliceAt(d, arm, rate, level);
  const f = aliceAt(d, "all", fullRate, level);
  return l && f ? diff(l, f) : null;
}
/** An arm at the rate its recipes chose, against full tuning at its own. */
export const gapChosen = (d: LoraData, arm: Arm, level: number) => gapAt(d, arm, chosen(d, arm, null).rate, chosen(d, "all", null).rate, level);
/**
 * The same, with each side at whichever rate kept most Alice at that level:
 * chosen on the first half of Alice's held-back pages, reported on the second.
 * Null unless both sides had at least two rates that get there on every seed;
 * with one, there is no choice to make.
 */
export function gapGentlest(d: LoraData, arm: Arm, level: number): { rates: [number, number]; of: [number, number]; gap: Diff } | null {
  const side = (who: Arm) =>
    d.grid
      .filter((c) => c.arm === who && c.pages === null)
      .flatMap((c) => {
        const choose = aliceAt(d, who, c.rate, level, OLD_A);
        return choose ? [{ rate: c.rate, choose: mean(choose), report: aliceAt(d, who, c.rate, level, OLD_B)! }] : [];
      });
  const [l, f] = [side(arm), side("all")];
  if (l.length < 2 || f.length < 2) return null;
  const least = (xs: typeof l) => xs.reduce((a, b) => (b.choose < a.choose ? b : a));
  return { rates: [least(l).rate, least(f).rate], of: [l.length, f.length], gap: diff(least(l).report, least(f).report) };
}

/* ------------------------------------------------------- DistilGPT-2 -- */

export const gptArms = (d: LoraData) => ["full" as const, ...[...new Set(d.gpt2.runs.map((r) => r.arm))].filter((a): a is number => a !== "full").sort((a, b) => a - b)];
/** The three runs of an arm at the rate it chose. */
export function gptRuns(d: LoraData, arm: "full" | number): GptRun[] {
  const rate = d.gpt2.picks[String(arm)];
  return d.gpt2.runs.filter((r) => r.arm === arm && r.rate === rate).sort((a, b) => a.seed - b.seed);
}
/** A run's row with the lowest watch loss. */
export const gptStop = (r: GptRun) => r.curve.reduce((a, b) => (b[1] < a[1] ? b : a));

export type GptRow = {
  arm: "full" | number;
  trained: number;
  rate: number;
  start: number;
  test: number[];
  alice: number[];
  aliceStart: number;
  passes: number[];
  behind: Diff;
  share: number[];
};
export function gptRows(d: LoraData): GptRow[] {
  const full = gptRuns(d, "full");
  const best = (rs: GptRun[]) => rs.map((r) => gptStop(r)[2]);
  return gptArms(d).map((arm) => {
    const rs = gptRuns(d, arm);
    const test = best(rs);
    return {
      arm,
      trained: rs[0].trained,
      rate: rs[0].rate,
      start: rs[0].curve[0][2],
      test,
      alice: rs.map((r) => gptStop(r)[3]),
      aliceStart: rs[0].curve[0][3],
      passes: rs.map((r) => gptStop(r)[0] / d.gpt2.stepsAPass),
      behind: diff(test, best(full)),
      share: test.map((x, i) => (rs[0].curve[0][2] - x) / (rs[0].curve[0][2] - best(full)[i])),
    };
  });
}

/** Recipe losses at which DistilGPT-2's runs are compared (loss per token, so not the letter model's scale). */
export const GPT_LEVELS = [3.7, 3.6, 3.5, 3.4, 3.3];
/** LoRA's loss on Alice minus full tuning's at one recipe loss, each at its chosen rate; null unless every seed gets there. */
export function gptGapAt(d: LoraData, arm: number, level: number): Diff | null {
  /* A row is [step, watch, test, alice], so the test loss and Alice's sit where the letter model's do. */
  const side = (who: "full" | number) => everySeed(gptRuns(d, who).map((r) => oldAt(r.curve.map((x) => x[0]), r.curve, level, OLD)));
  const [l, f] = [side(arm), side("full")];
  return l && f ? diff(l, f) : null;
}

/* --------------------------------------------------------- patterns -- */

/** What the strongest r patterns of the full change hold and win, averaged over seeds. */
export function patternRows(d: LoraData) {
  const p = d.patterns;
  const upTo = (xs: number[], r: number) => (r === 0 ? 0 : xs[Math.min(r, xs.length) - 1]);
  return p.at.map((rank, i) => ({
    rank,
    share: d.model.tables.map((t) => mean(p.seeds.map((s) => upTo(s.share[t.name], rank)))),
    chance: d.model.tables.map((t) => upTo(p.chance[t.name], rank)),
    loss: mean(p.seeds.map((s) => s.loss[i])),
    gain: diff(p.seeds.map((s) => s.loss[0]), p.seeds.map((s) => s.loss[i])),
  }));
}

/* --------------------------------------------------------- controls -- */

const best = (cells: { rate: number; curves: Curve[] }[]) => {
  const watch = (c: { curves: Curve[] }) => mean(c.curves.map((r) => r[stopAt(r)][1]));
  return cells.reduce((a, b) => (watch(b) < watch(a) ? b : a));
};
const testAt = (c: { curves: Curve[] }) => c.curves.map((r) => r[stopAt(r)][TEST]);

/** Rank 8 with the change multiplied by 4 and by 16, each at its better rate. */
export const scaleRows = (d: LoraData) =>
  [...new Set(d.scale.map((c) => c.by))].map((by) => {
    const c = best(d.scale.filter((x) => x.by === by));
    return { by, rate: c.rate, test: testAt(c) };
  });
/** Rank 8 with three times the steps, against full tuning at the usual number. */
export function longRow(d: LoraData) {
  const c = best(d.long.cells);
  const test = testAt(c);
  return { rate: c.rate, test, behind: diff(test, atStop(chosen(d, "all", null), TEST)) };
}
/** The base alone and with each adapter: loss on recipes, Alice and the third book, averaged over seeds. */
export const swapRows = (d: LoraData) => (["base", "recipes", "story"] as const).map((id) => ({ id, loss: [0, 1, 2].map((k) => mean(d.swap.map((s) => s[id][k]))) }));

/* ------------------------------------------------------------- view -- */

/** The rank the game asks about throughout, and PEFT's own default. */
export const RANK = 8;

const r5 = (x: number) => Math.round(x * 1e5) / 1e5;

/** Mission 4: Alice's loss against recipe loss, for rank 8 and full tuning, each at the rate its recipes chose. */
function tradeView(d: LoraData) {
  const side = (arm: Arm) => {
    const c = chosen(d, arm, null);
    const start = [mean(c.curves.map((r) => r[0][TEST])), mean(c.curves.map((r) => r[0][OLD]))];
    /* The mean Alice loss at each recipe loss every seed reaches, then where the runs stop: their own best step. */
    const line = [start];
    for (const level of [...Array.from({ length: 12 }, (_, k) => (42 - k) / 20), LATE].sort((a, b) => b - a)) {
      const at = aliceAt(d, arm, c.rate, level);
      if (!at) break;
      line.push([level, mean(at)]);
    }
    const end = [mean(atStop(c, TEST)), mean(atStop(c, OLD))];
    return { rate: c.rate, line: [...line, end].map((p) => p.map(r5)), recipes: r5(end[0]), alice: r5(end[1]) };
  };
  const [lora, full] = [side(RANK), side("all")];
  const other = 0.03;
  return {
    start: r5(full.line[0][1]),
    lora,
    full,
    marks: [EARLY, LATE].map((level) => ({ level, gap: r5(gapAt(d, RANK, lora.rate, full.rate, level)!.mean), other: r5(gapAt(d, RANK, other, other, level)!.mean) })),
    otherRate: other,
  };
}

/** What the game and the reel need, worked out from every curve on the server. */
export function sliverView(d: LoraData) {
  const [first, last] = d.model.tables;
  const big = d.qwen.tables.find((t) => t.in === t.out)!;
  const rows = rankRows(d, null);
  const row = (arm: Arm) => rows.find((r) => r.arm === arm)!;
  const gpt = gptRows(d);
  const g = (arm: "full" | number) => gpt.find((r) => r.arm === arm)!;
  const start = mean(chosen(d, "all", null).curves.map((r) => r[0][TEST]));
  return {
    seeds: d.seeds,
    steps: d.steps,
    params: d.model.params,
    table: { in: last.in, out: last.out },
    reel: d.reel,
    count: {
      big: { in: big.in, out: big.out, whole: big.in * big.out, sliver: sliver(big, RANK) },
      small: [first, last].map((t) => ({ in: t.in, out: t.out, whole: t.in * t.out, sliver: sliver(t, RANK), breakEven: r5(breakEven(t)) })),
    },
    rank: {
      start: r5(start),
      full: r5(mean(row("all").test)),
      trained: row(RANK).trained,
      share: { mean: r5(mean(row(RANK).share)), min: r5(Math.min(...row(RANK).share)), max: r5(Math.max(...row(RANK).share)) },
      rows: rows.filter((r) => typeof r.arm === "number").map((r) => ({ rank: r.arm as number, trained: r.trained, test: r5(mean(r.test)) })),
    },
    gpt: {
      params: d.gpt2.params,
      seeds: gptRuns(d, "full").length,
      start: g("full").start,
      full: r5(mean(g("full").test)),
      trained: g(RANK).trained,
      share: { mean: r5(mean(g(RANK).share)), min: r5(Math.min(...g(RANK).share)), max: r5(Math.max(...g(RANK).share)) },
      rows: gpt.filter((r) => typeof r.arm === "number").map((r) => ({ rank: r.arm as number, trained: r.trained, test: r5(mean(r.test)) })),
    },
    trade: tradeView(d),
  };
}
export type SliverView = ReturnType<typeof sliverView>;

/* ---------------------------------------------------------- missions -- */

/** Missions 2 and 3 ask the same thing of two models, on one yardstick: 0% is the untouched model, 100% is full tuning. */
export const SHARE_BANDS = [
  [-Infinity, 0.5],
  [0.5, 0.8],
  [0.8, Infinity],
] as const;
export const bandOf = (x: number) => SHARE_BANDS.findIndex(([lo, hi]) => x >= lo && x < hi);
const BAND_LABELS = ["Under half of it", "Half to 80% of it", "Over 80% of it"];
export type MissionId = "count" | "small" | "real" | "forget";
export type Mission = { id: MissionId; goal: (v: SliverView) => string; options: (v: SliverView) => string[]; rule: (v: SliverView) => string };

const million = (n: number) => `${(n / 1e6).toFixed(1)} million`;
export const tiny = (x: number) => `${(100 * x).toFixed(1)}%`;

/* A question states every setting its answer depends on, and nothing before it, reel included, may give the answer away. */
export const MISSIONS: Mission[] = [
  {
    id: "count",
    goal: (v) => {
      const b = v.count.big;
      return `Qwen2.5-7B, a language model of 7.6 billion weights, has tables of ${fmt(b.in)} by ${fmt(b.out)}: ${million(b.whole)} weights each. Freeze one and put a rank ${RANK} adapter beside it. How many numbers do you train there?`;
    },
    options: (v) => {
      const b = v.count.big;
      return [sliver(b, 1), RANK * b.in, b.sliver, b.whole / RANK].map(fmt);
    },
    rule: () => "An adapter grows with the edges of a table, not its area. The bigger the table, the thinner the sliver.",
  },
  {
    id: "small",
    goal: (v) =>
      `The Alice model again, all the recipes, ${fmt(v.steps)} steps at most. Moving all ${fmt(v.params)} weights took its loss on unseen recipes from ${two(v.rank.start)} to ${two(v.rank.full)}. Rank ${RANK} beside its two big tables trains ${fmt(v.rank.trained)} numbers. How much of that improvement does it get?`,
    options: () => BAND_LABELS,
    rule: () => "Rank is a limit on how much can change. If the loss stops falling before it is good enough, raise the rank.",
  },
  {
    id: "real",
    goal: (v) =>
      `Now a real language model, DistilGPT-2, ${million(v.gpt.params)} weights, reading the same recipes up to 5 times. Full tuning took its loss on unseen recipes from ${two(v.gpt.start)} to ${two(v.gpt.full)}. Rank ${RANK} beside its 24 big tables trains ${tiny(v.gpt.trained / v.gpt.params)} as many numbers. How much of that improvement does it get?`,
    options: () => BAND_LABELS,
    rule: () => "Start at a low rank and measure. Raise it only while the score on held-back examples still improves.",
  },
  {
    id: "forget",
    goal: (v) => {
      const { lora, full } = v.trade;
      return `The Alice model again, both ways at learning rate ${full.rate}, each stopped at its best step for recipes. Rank ${RANK} ended with the lower loss on Alice: ${two(lora.alice)}, against ${two(full.alice)}. On recipes it had ${two(lora.recipes)}, against ${two(full.recipes)}. Does this show that LoRA protects the old skill?`;
    },
    options: () => ["Not by itself: it also learned less", "Yes: its frozen weights protect Alice", "No: it shows that LoRA forgets more"],
    rule: () => "Compare at several equal scores, not at the finish. Unplug the adapter and the old model is back.",
  },
];

export const optionsOf = (v: SliverView, mission: number) => MISSIONS[mission].options(v);

/** The index of each mission's right option: from the arithmetic, from the measurements, and for the last from the reasoning. */
export function correctChoice(v: SliverView, mission: number): number {
  switch (MISSIONS[mission].id) {
    case "count":
      return optionsOf(v, mission).indexOf(fmt(v.count.big.sliver));
    case "small":
      return bandOf(v.rank.share.mean);
    case "real":
      return bandOf(v.gpt.share.mean);
    /* A question about evidence, so no measurement picks the option; the test file holds the data to what the question and the reveal say. */
    case "forget":
      return 0;
  }
}

/* ------------------------------------------------------------- scene -- */

export type SliverScene = { mission: number; picked: number | null; done: boolean; score: number };
export const newScene = (): SliverScene => ({ mission: 0, picked: null, done: false, score: 0 });

export function pick(v: SliverView, s: SliverScene, choice: number): SliverScene {
  if (s.done || s.picked !== null) return s;
  if (!Number.isInteger(choice) || choice < 0 || choice >= optionsOf(v, s.mission).length) return s;
  return { ...s, picked: choice, score: s.score + (choice === correctChoice(v, s.mission) ? 100 : 0) };
}
export const pickedRight = (v: SliverView, s: SliverScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);

export function nextMission(s: SliverScene): SliverScene {
  if (s.picked === null || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { ...s, mission, picked: null };
}
export const pointsOf = (s: SliverScene) => s.score;

export { diff, fmt, mean, two };
