/**
 * Sift the Set: chapter 18's game and its numbers. What the training rows do to
 * a fine-tune: how many, how clean, repeats, the held-out set, the template
 * (data/scripts/tune-data.py, gathered by data/scripts/build-tune-data.mjs).
 *
 * The page reads every run (public/data/tunedata.json) on the server and hands
 * the game and the reel a small view (siftView). Every number shown is worked
 * out here.
 */

import { paired, type Paired } from "./pickTheRuler";
import { fmt, mean, two } from "./startWarm";

/** [summed loss, tokens] over a set of rows. */
export type Sum = [number, number];
/** "dose": `rows` good rows, a tenth of them saved `share` more times. */
export type Kind = "clean" | "swap" | "cut" | "copy" | "dose" | "nostop";
export type Run = {
  kind: Kind;
  /** Rows in the training set, bad ones and copies among them, and the share that is. */
  rows: number;
  share: number;
  rate: number;
  seed: number;
  /** Steps in one pass over the rows. */
  aPass: number;
  /** [step, loss on the choosing rows] */
  curve: [number, number][];
  stop: number;
  test: Sum;
  by: Record<string, Sum>;
  stopInside: number;
  stopAfter: number;
  /** Loss of the first 60 reporting answers, each behind another row's question. */
  wrongQuestion: number;
  /** Rows that came more than once, and rows that came once. */
  often?: number;
  once?: number;
};
export type LeakSet = "choose" | "test" | "copies" | "copiesOpened" | "testOpened";
export type LeakRun = { rows: number; rate: number; seed: number; points: ({ step: number; passes: number } & Record<LeakSet, Sum>)[] };
/** Held-out rows with a relative in the random training set, in three parts: the puzzle that comes 225 times, other sorting questions, and everything else; and the rows with none. */
export type SplitPart = "related" | "puzzle" | "sorting" | "other" | "rest";
export type SplitRun = { seed: number; rate: number; rows: number; held: number; related: number; puzzle: number; replaced: number; random: Record<string, Record<SplitPart, Sum>>; grouped: Record<string, Record<SplitPart, Sum>> };
export type Form = { test: Sum; stopAfter: number; stopped: number; asked: number; /** Answers with nothing in them but blanks, and answers that begin with a line break. */ empty: number; broke: number };
/** Loss by place: [summed over the first token of each answer, over the rest, answer tokens, answers]; with the missing line break put back in front, the chance the model gave it. */
export type Place = { sums: [number, number, number, number]; chance?: number };
export type ByRate<T> = Record<string, Record<string, T>>;
export type TuneData = {
  count: { rows: number; whole: number; exact: number; sameQuestion: number; passages: { rows: number; sharing: number }; by: Record<string, { pairs: number; answersToo: number; removable: number; inFamilies: number; largest: number }> };
  /** Of a random tenth held out, the share with a relative in training: lowest, mean and highest of 20 splits. */
  related: { dropped: number; splits: number; share: Record<string, [number, number, number]>; byKind: Record<string, number> };
  /** Rows in the largest family among the short rows. */
  puzzle: number;
  pool: { short: number; single: number; choose: number; test: number; train: number; kinds: Record<string, number> };
  runs: Run[];
  leak: LeakRun[];
  split: SplitRun[];
  /** What the rule for new openings changed, on the copies used with 100 rows and with 400. */
  openings: Record<string, { copies: number; answerUntouched: number; questionOnlyOpened: number; both: number; related: number }>;
  /** By learning rate, then seed, then layout. */
  forms: ByRate<Record<string, Form>>;
  places: ByRate<Record<string, Place>>;
  chatPlaces: Record<string, Place>;
  wrote: { arm: string; seed: number; stopped: number; asked: number }[];
  qwen: Run[];
  qwenLeak: LeakRun[];
  chat: Record<string, Form>;
  reel: { id: number; q: string; a: string }[];
};

/* ------------------------------------------------------------ the runs -- */

export const loss = (s: Sum) => s[0] / s[1];
export type Arm = { kind: Kind; rows: number; share: number };
export const clean = (rows: number): Arm => ({ kind: "clean", rows, share: 0 });
export const spoilt = (kind: "swap" | "cut" | "copy", rows: number, share: number): Arm => ({ kind, rows, share });
/** The good rows of a set: what is left when the bad ones, or the copies, are taken out. */
export const sifted = (a: Arm): Arm => clean(a.kind === "dose" ? a.rows : Math.round(a.rows * (1 - a.share)));

const same = (a: Arm) => (r: Run) => r.kind === a.kind && r.rows === a.rows && r.share === a.share;
const low = (r: Run) => Math.min(...r.curve.map((c) => c[1]));
export const RATES = [0.001, 0.003] as const;
/** The learning rate a set uses: the lower choosing loss, its mean over the five seeds. The reporting rows play no part. */
export function rateOf(runs: Run[], a: Arm) {
  const tried = RATES.map((rate) => ({ rate, loss: mean(runs.filter((r) => same(a)(r) && r.rate === rate).map(low)) }));
  if (tried.some((t) => !Number.isFinite(t.loss))) throw new Error(`${a.kind} ${a.rows} ${a.share}: not run at both rates`);
  return tried.reduce((x, y) => (y.loss < x.loss ? y : x)).rate;
}
/** One arm's runs at a rate (its own unless given), by seed. */
export const armRuns = (runs: Run[], a: Arm, rate: number = rateOf(runs, a)) => runs.filter((r) => same(a)(r) && r.rate === rate).sort((x, y) => x.seed - y.seed);
export const bySeed = (rs: Run[], of: (r: Run) => number = (r) => loss(r.test)) => new Map(rs.map((r) => [r.seed, of(r)]));
export const lossOf = (runs: Run[], a: Arm) => mean([...bySeed(armRuns(runs, a)).values()]);

/** Arm a minus arm b, seed by seed: above zero, a is worse. Each at the rate it picked, or both at `rate`. */
export const against = (runs: Run[], a: Arm, b: Arm, of?: (r: Run) => number, rate?: number): Paired => paired(bySeed(armRuns(runs, a, rate), of), bySeed(armRuns(runs, b, rate), of));
/** Keeping every row minus training on the good ones alone: above zero, taking the bad rows out was better. */
export const keepCost = (runs: Run[], a: Arm, of?: (r: Run) => number, rate?: number) => against(runs, a, sifted(a), of, rate);
/** What a comparison is worth in one word. */
export const wordOf = (g: { mean: number; real: boolean }) => (!g.real ? "luck" : g.mean > 0 ? "worse" : "better");
/** Whether a comparison says the same whichever rate both sides use. */
export const steady = (runs: Run[], a: Arm, b: Arm, of?: (r: Run) => number) => new Set([wordOf(against(runs, a, b, of)), ...RATES.map((r) => wordOf(against(runs, a, b, of, r)))]).size === 1;
/** The runs of a set that were still improving at the last step allowed. */
export const capped = (runs: Run[], a: Arm, rate?: number) => armRuns(runs, a, rate).filter((r) => r.stop === LAST_STEP).length;
export const LAST_STEP = 300;

/** Loss on the choosing rows after a fixed number of passes: nothing is chosen then, so those rows are as good as any. */
export const afterPasses = (passes: number) => (r: Run) => {
  const c = r.curve.find((x) => x[0] === Math.max(1, Math.round(passes * r.aPass)));
  if (!c) throw new Error(`${r.kind} ${r.rows}: not scored after ${passes} passes`);
  return c[1];
};

/** How many clean rows do as well as a set, read off the clean curve in a straight line between sizes on a doubling scale. Null when off either end. */
export function cleanWorth(runs: Run[], a: Arm, sizes: readonly number[] = CLEAN) {
  const curve = sizes.map((n) => [n, lossOf(runs, clean(n))] as const);
  const l = lossOf(runs, a);
  for (let i = 1; i < curve.length; i++) {
    const [[n0, l0], [n1, l1]] = [curve[i - 1], curve[i]];
    if (l <= l0 && l >= l1) return Math.round(2 ** (Math.log2(n0) + ((l0 - l) / (l0 - l1)) * (Math.log2(n1) - Math.log2(n0))));
  }
  return null;
}

export const CLEAN = [50, 100, 200, 300, 400, 800, 1600] as const;
/** The spoilt sets, smallest first. */
export const SPOILT: Arm[] = (["swap", "cut"] as const).flatMap((k) => [spoilt(k, 100, 0.5), spoilt(k, 400, 0.25), spoilt(k, 400, 0.5), spoilt(k, 1600, 0.5)]);
export const COPIED: Arm[] = [spoilt("copy", 100, 0.5), spoilt("copy", 400, 0.5)];
/** 200 good rows, a tenth of them saved so many more times. */
export const TIMES = [1, 3, 10] as const;
export const doseOf = (times: number): Arm => (times === 10 ? spoilt("copy", 400, 0.5) : { kind: "dose", rows: 200, share: times });

/* -------------------------------------------------- the held-out set -- */

export const leakRuns = (all: LeakRun[], rows: number, rate = 0.001) => all.filter((r) => r.rows === rows && r.rate === rate);
/** The mean loss of one set after each pass scored. */
export const leakLine = (rs: LeakRun[], set: LeakSet): [number, number][] => rs[0].points.map((p, i) => [p.passes, mean(rs.map((r) => loss(r.points[i][set])))]);
/** The step a choosing set picks when a share of its rows are copies of training rows, and what that step scores on unseen rows. */
export function lyingPick(r: LeakRun, share: number, copies: LeakSet = "copies") {
  const seen = (p: LeakRun["points"][number]) => (1 - share) * loss(p.choose) + share * loss(p[copies]);
  const at = r.points.reduce((a, b) => (seen(b) < seen(a) ? b : a));
  return { passes: at.passes, says: seen(at), true: loss(at.test) };
}
/** What a share of copies in the choosing set costs, on unseen rows, against choosing on unseen rows alone. */
export const lyingCost = (rs: LeakRun[], share: number, copies?: LeakSet) => paired(new Map(rs.map((r) => [r.seed, lyingPick(r, share, copies).true])), new Map(rs.map((r) => [r.seed, lyingPick(r, 0).true])));
/** One set against another at the same step of the same run. */
export const leakGap = (rs: LeakRun[], i: number, a: LeakSet, b: LeakSet) => paired(new Map(rs.map((r) => [r.seed, loss(r.points[i][a])])), new Map(rs.map((r) => [r.seed, loss(r.points[i][b])])));

/** Random split minus grouped, on the same held-out rows: below zero, the model that saw relatives does better. "unpuzzled": those with a relative, without the largest family. */
export function splitGap(d: TuneData, part: SplitPart | "all" | "unpuzzled", passes = "1", rate: number = splitRate(d)) {
  const at = (s: Record<SplitPart, Sum>) => (part === "unpuzzled" ? (s.sorting[0] + s.other[0]) / (s.sorting[1] + s.other[1]) : part === "all" ? (s.related[0] + s.rest[0]) / (s.related[1] + s.rest[1]) : loss(s[part]));
  const rs = splitRuns(d, rate);
  return paired(new Map(rs.map((r) => [r.seed, at(r.random[passes])])), new Map(rs.map((r) => [r.seed, at(r.grouped[passes])])));
}
/** The splits train on 800 rows, so they use the rate that 800 clean rows picked; the other is shown beside it. */
export const splitRate = (d: TuneData) => rateOf(d.runs, clean(800));
export const splitRuns = (d: TuneData, rate: number = splitRate(d)) => d.split.filter((r) => r.rate === rate);


/* ------------------------------------------------------- templates -- */

export const SLIPS = ["newline", "blank", "markers", "tight", "none"] as const;
export type Slip = (typeof SLIPS)[number];
/** The tuned models of this part: 400 clean rows, at the rate they picked. */
export const formRate = (d: TuneData) => rateOf(d.runs, clean(400));
export type Where = "whole" | "first" | "rest";
/** An answer's loss at one place, spread over every token so that first and rest add up to the whole. */
export const placeLoss = (p: Place, where: Where) => (where === "whole" ? p.sums[0] + p.sums[1] : p.sums[where === "first" ? 0 : 1]) / p.sums[2];
/** A prompt laid out another way than in training minus the same way, on the tuned DistilGPT-2: all of the answer, its first token, or the rest. */
export const slipCost = (d: TuneData, id: Slip, where: Where = "whole", rate: number = formRate(d)) => {
  const at = (k: string) => new Map(Object.entries(d.places[rate]).map(([s, f]) => [Number(s), placeLoss(f[k], where)]));
  return paired(at(id), at("same"));
};
/** Answers without a word in them, and answers that began by writing a line break, one number a seed. */
export const emptyEach = (d: TuneData, id: string, rate: number = formRate(d)) => Object.values(d.forms[rate]).map((f) => f[id].empty);
export const brokeEach = (d: TuneData, id: string, rate: number = formRate(d)) => Object.values(d.forms[rate]).map((f) => f[id].broke);
/** Answers that ended by themselves, over every seed: [stopped, asked]. */
export const stops = (fs: { stopped: number; asked: number }[]): [number, number] => [fs.reduce((a, f) => a + f.stopped, 0), fs.reduce((a, f) => a + f.asked, 0)];
export const formEmpty = (d: TuneData, id: string, rate?: number) => emptyEach(d, id, rate).reduce((a, x) => a + x, 0);
export const formStops = (d: TuneData, id: string, rate: number = formRate(d)) => stops(Object.values(d.forms[rate]).map((f) => f[id]));

/* ------------------------------------------------------------- view -- */

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const slim = (g: Paired) => ({ mean: r4(g.mean), lo: r4(g.lo), hi: r4(g.hi), real: g.real });
/** The good rows mission 1 starts from, and the smaller set it was checked on. */
export const GOOD = 200;
export const GOOD_TOO = 50;
/** The training rows of the held-out-set runs in the game, and the share of copies in the lying set. */
export const LEAK_ROWS = 100;
export const COPY_SHARE = 0.5;
/** Shares of copies nearer to what Lee and others found in real sets. */
export const SMALL_SHARES = [0.05, 0.1, 0.15] as const;

/** What the game needs, worked out from every run on the server. */
export function siftView(d: TuneData) {
  const qwen = (kind: Kind) => {
    const at = (k: Kind, rows: number) => bySeed(d.qwen.filter((r) => r.kind === k && r.rows === rows));
    return slim(paired(at(kind, 200), at("clean", 100)));
  };
  const rs = leakRuns(d.leak, LEAK_ROWS);
  const every = [...rs, ...leakRuns(d.leak, 400)];
  const [seen, unseen] = [leakLine(rs, "copies"), leakLine(rs, "choose")];
  const honest = leakLine(rs, "test").slice(1);
  const mixed = unseen.map(([p, l], i): [number, number] => [p, r4((1 - COPY_SHARE) * l + COPY_SHARE * seen[i][1])]).slice(1);
  const lowest = (l: [number, number][]) => l.reduce((a, b) => (b[1] < a[1] ? b : a))[0];
  const splits = splitRuns(d);
  const held = splits.reduce((a, r) => a + r.held, 0);
  const asked = formStops(d, "same")[1];
  return {
    /** 200 good rows, a tenth of them saved one, three and ten more times; ten more on 50 rows; and Qwen2.5-0.5B on 100. */
    doses: TIMES.map((times) => ({ times, ...slim(keepCost(d.runs, doseOf(times))) })),
    small: slim(keepCost(d.runs, COPIED[0])),
    qwen: qwen("copy"),
    leak: {
      honest: honest.map(([p, l]): [number, number] => [p, r4(l)]),
      mixed,
      stop: lowest(honest),
      lie: lowest(mixed),
      last: honest[honest.length - 1][0],
      /** Runs whose stop moved with a small share of copies, the most of the shares tried, of how many. */
      moved: Math.max(...SMALL_SHARES.map((s) => every.filter((r) => lyingPick(r, s).passes !== lyingPick(r, 0).passes).length)),
      runs: every.length,
    },
    /** The published chat model without the last line break of its template: answers that began by writing it, and answers that ended by themselves with it and without. */
    chat: { asked: d.chat.newline.asked, broke: d.chat.newline.broke, ended: [d.chat.same.stopped, d.chat.newline.stopped] },
    /** DistilGPT-2 tuned on 400 rows: answers with no words in them, of `asked`, by layout and seed; and those that began by writing the missing break. */
    empty: { asked, broke: brokeEach(d, "newline").reduce((a, x) => a + x, 0), each: Object.fromEntries((["same", ...SLIPS] as const).map((s) => [s, emptyEach(d, s)])) as Record<Slip | "same", number[]> },
    split: { related: slim(splitGap(d, "related")), puzzle: slim(splitGap(d, "puzzle")), unpuzzled: slim(splitGap(d, "unpuzzled")), rest: slim(splitGap(d, "rest")), all: slim(splitGap(d, "all")), again: d.puzzle, share: r4(splits.reduce((a, r) => a + r.related, 0) / held), held: splits[0].held, rows: splits[0].rows },
    seeds: 5,
  };
}
export type SiftView = ReturnType<typeof siftView>;

/* ---------------------------------------------------------- missions -- */

export type MissionId = "copies" | "shape" | "stop" | "split";
export type Mission = { id: MissionId; goal: (v: SiftView) => string; options: string[]; rule: string };

/** Mission 4's bands: how much higher the loss goes once relatives are kept apart. */
export const APART_BANDS = [
  [-Infinity, 0.2],
  [0.2, 0.6],
  [0.6, Infinity],
] as const;
export const bandOf = (bands: readonly (readonly [number, number])[], x: number) => bands.findIndex(([lo, hi]) => x >= lo && x < hi);

/* A question states every setting its answer depends on, and nothing before it, reel included, may give the answer away. */
export const MISSIONS: Mission[] = [
  {
    id: "copies",
    goal: () => `You have ${GOOD} good rows. A bug saves ${GOOD / 10} of them ten extra times. You tune DistilGPT-2 on the file as it is. Its loss on unseen rows, compared with tuning on the ${GOOD} alone:`,
    options: ["Clearly lower", "No clear difference", "Clearly higher"],
    rule: "Count the repeats in your file. A few did little here; many copies of a few rows did harm.",
  },
  {
    id: "shape",
    goal: (v) => `The chat model Qwen2.5-0.5B-Instruct was trained with a line break after the word “assistant”. Your program forgets that break. You ask ${v.chat.asked} questions. What do most answers start with?`,
    options: ["The missing line break", "The first word, as usual", "Nothing: they are empty"],
    rule: "Build the prompt with the same code in training and in use.",
  },
  {
    id: "stop",
    goal: (v) => `You train on ${LEAK_ROWS} rows and stop where the held-out loss is lowest. On unseen rows that is after pass ${v.leak.stop}. But by mistake half your held-out rows are copies of training rows. Where does that set tell you to stop?`,
    options: ["Sooner", "At the same pass", "Later"],
    rule: "Check that no held-out row is also a training row.",
  },
  {
    id: "split",
    goal: (v) => `You want a score for new kinds of question. 1 in ${Math.round(1 / v.split.share)} of your ${v.split.held} random held-out rows has a relative, a question much like it, among ${v.split.rows} training rows. You swap the relatives for other rows and train again. The loss on that 1 in ${Math.round(1 / v.split.share)}:`,
    options: ["Rises by less than 0.2", "Rises by 0.2 to 0.6", "Rises by more than 0.6"],
    rule: "For a score on new kinds of question, keep relatives on one side of the split.",
  },
];
export const optionsOf = (mission: number) => MISSIONS[mission].options;

/** The index of each mission's right option, worked out from the measurements; -1 when they do not single one out. */
export function correctChoice(v: SiftView, mission: number): number {
  switch (MISSIONS[mission].id) {
    case "copies": {
      const g = v.doses.find((a) => a.times === 10)!;
      return !g.real ? 1 : g.mean > 0 ? 2 : 0;
    }
    case "shape": {
      /* The plan's bar: at least 40 of the 50. */
      return v.chat.broke >= 0.8 * v.chat.asked ? 0 : -1;
    }
    case "stop":
      return v.leak.lie < v.leak.stop ? 0 : v.leak.lie === v.leak.stop ? 1 : 2;
    case "split":
      return bandOf(APART_BANDS, -v.split.related.mean);
  }
}

/* ------------------------------------------------------------- scene -- */

export type SiftScene = { mission: number; picked: number | null; done: boolean; score: number };
export const newScene = (): SiftScene => ({ mission: 0, picked: null, done: false, score: 0 });
export function pick(v: SiftView, s: SiftScene, choice: number): SiftScene {
  if (s.done || s.picked !== null) return s;
  if (!Number.isInteger(choice) || choice < 0 || choice >= optionsOf(s.mission).length) return s;
  return { ...s, picked: choice, score: s.score + (choice === correctChoice(v, s.mission) ? 100 : 0) };
}
export const pickedRight = (v: SiftView, s: SiftScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: SiftScene): SiftScene {
  if (s.picked === null || s.done) return s;
  const mission = s.mission + 1;
  return mission >= MISSIONS.length ? { ...s, done: true } : { ...s, mission, picked: null };
}
export const pointsOf = (s: SiftScene) => s.score;

export { fmt, mean, two };
