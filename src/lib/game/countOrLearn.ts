/**
 * The rules of Count or Learn, as pure functions.
 *
 * Every stop on every slider is a real measurement from
 * data/scripts/build-bigram.mjs: count tables built from the first nine
 * tenths of Alice, and chapter 7's best net, all scored on the same 2,000
 * letters of the last tenth that chapters 1, 6 and 7 are scored on.
 */

export type Measured = { practice: number | null; heldOut: number | null };

export type BigramData = {
  corpus: { title: string; chars: number; train: number; heldOut: number; alphabet: string };
  evalPositions: number;
  /** The loss of an even bet on every character, in nats. */
  blind: number;
  /** The fake counts every table in `lengths` and `seen` gets. */
  pinch: number;
  pairs: {
    cells: number;
    zeroCells: number;
    rows: { after: string; total: number; top: [string, number][] }[];
    unseen: { pair: string; word: string }[];
  };
  smoothing: ({ k: number } & Measured)[];
  lengths: ({ back: number; leadIns: number; unseenLeadIns: number } & Measured)[];
  samples: { prompt: string; pairs: string; three: string; snippet: string };
  net: BigramNet;
  nets: { id: string; steps: number; heldOut: number; perSeed: number[] }[];
  seen: { id: string; label: string; letters: number; table: number; net: number; three: number }[];
  /** Letters whose 5-letter lead-in was never counted, with each model's bet. */
  neverExamples: { leadIn: string; truth: string; five: number; three: number; net: number }[];
  /** The "h" of "childhood", followed through missions 1 and 2. */
  example: {
    word: string;
    truth: string;
    /** Its bet on the pair table, at each stop of mission 1. */
    byK: number[];
    leadIns: { back: number; text: string; counted: number; followed: number; bet: number }[];
  };
};

type BigramNet = {
  knobs: number;
  learningRate: number;
  curve: { step: number; practice: number; heldOut: number; afterT: number[] }[];
  maxGap: number;
  /** Its bet on "h" after "d" once trained. */
  dh: number;
};

/** Within this share of the best chance on the slider counts as the best. */
export const SLACK = 0.03;

export type MissionId = "zero" | "back" | "predict";

export type Mission = {
  id: MissionId;
  goal: string;
  rule: string;
  /** The slider's label. None on the prediction. */
  knob: string;
  start: number;
};

export const MISSIONS: Mission[] = [
  {
    id: "zero",
    goal: "The pair table bets 0% on every pair it never counted. Fix it.",
    rule: "Never bet exactly 0%. One pair it had never counted made its surprise infinite. A pinch of fake counts in every cell fixes it; a thousand drown the real counts.",
    knob: "Fake counts added to every pair",
    start: 0,
  },
  {
    id: "back",
    goal: "Let the table read more letters back. How many is best on new pages?",
    rule: "More letters back always looks better on pages it counted. On new pages it peaked at 3, ahead of the neural net from chapter 7; past that, lead-ins were counted never, or barely.",
    knob: "Letters back it reads",
    start: 1,
  },
  {
    id: "predict",
    goal: "Some new letters come after 5 letters the table never once counted together. Which bets best on them?",
    rule: "With no counts for a lead-in, a table can only guess evenly. The net copes by itself, but the 3-letter table edged it: on one small book, a short count is hard to beat.",
    knob: "",
    start: 0,
  },
];

/** The three contenders of the prediction, in the order they are offered. */
export const CONTENDERS = [
  { id: "five", label: "The 5-letter table", note: "counts, reading 5 letters back" },
  { id: "net", label: "A neural net", note: "reads the same 5 letters; chapter 7's, learned by nudging" },
  { id: "three", label: "The 3-letter table", note: "counts, reading only 3 letters back" },
] as const;

export type ContenderId = (typeof CONTENDERS)[number]["id"];

/** Each contender's loss on the never-counted letters. */
export function contenderLoss(d: BigramData, id: ContenderId): number {
  const never = d.seen.find((s) => s.id === "never")!;
  return id === "five" ? never.table : id === "net" ? never.net : never.three;
}

/** The contender with the lowest loss on the never-counted letters. */
/** A pick within a point of the winner's typical bet is a near tie, and counts. */
export function copes(d: BigramData, id: ContenderId): boolean {
  return chanceOf(contenderLoss(d, winner(d))) - chanceOf(contenderLoss(d, id)) < 1;
}

export function winner(d: BigramData): ContenderId {
  return CONTENDERS.map((c) => c.id).reduce((a, b) => (contenderLoss(d, b) < contenderLoss(d, a) ? b : a));
}

/**
 * The typical chance it gives the real next letter: e to the minus the mean
 * loss, the geometric mean of the probability it put on the truth. In percent.
 */
export const chanceOf = (loss: number) => Math.round(Math.exp(-loss) * 10000) / 100;

/** A bet of 0% on something that happened: no chance at all. */
export const chanceOfLoss = (loss: number | null) => (loss === null ? 0 : chanceOf(loss));

export type Stop = {
  id: string;
  label: string;
  /** The loss the mission is judged on (lower is better). Null: infinite. */
  judged: number | null;
  /** On pages it counted, where the mission shows it. */
  practice?: number | null;
  k?: number;
  heldOut?: number | null;
};

export function stopsOf(d: BigramData, mission: number): Stop[] {
  switch (MISSIONS[mission].id) {
    case "zero":
      return d.smoothing.map((s) => ({
        id: `k${s.k}`,
        label: s.k === 0 ? "none" : String(s.k),
        judged: s.heldOut,
        heldOut: s.heldOut,
        practice: s.practice,
        k: s.k,
      }));
    case "back":
      return d.lengths.map((l) => ({
        id: `back${l.back}`,
        label: String(l.back),
        judged: l.heldOut,
        heldOut: l.heldOut,
        practice: l.practice,
      }));
    case "predict":
      return [];
  }
}

export function passes(d: BigramData, mission: number, stop: number): boolean {
  const stops = stopsOf(d, mission);
  const s = stops[stop];
  if (!s || s.judged === null) return false;
  const best = Math.min(...stops.map((x) => x.judged ?? Infinity));
  return Math.exp(best - s.judged) >= 1 - SLACK;
}

/** For a miss, in one plain line. */
export function hint(d: BigramData, mission: number, stop: number): string {
  const stops = stopsOf(d, mission);
  const s = stops[stop];
  const best = stops.findIndex((_, i) => passes(d, mission, i));
  switch (MISSIONS[mission].id) {
    case "zero": {
      if (s.judged === null) {
        const words = d.pairs.unseen.map((u) => `"${u.pair}" in "${u.word}"`).join(" and ");
        return `0%. The new pages hold ${words}, pairs it never counted, so it bet nothing on them and was infinitely surprised. Add a few fake counts.`;
      }
      if (stop < best) return "Close. Try a few more.";
      return s.judged! - Math.min(...stops.map((x) => x.judged ?? Infinity)) < 0.1
        ? "A little worse: rare rows start to be swamped by fake counts. Fewer."
        : "Too many: the fake counts drown the real ones, and every bet drifts towards an even guess. Fewer.";
    }
    case "back":
      return stop < best
        ? "It can use more than that. More letters back."
        : "Too many: on new pages, too many of these lead-ins were counted never, or barely. Fewer.";
    case "predict":
      return "";
  }
}

/** The bet on the commonest pair, "h" after "t", with k fake counts in every cell: it pays for them. */
export function commonBet(d: BigramData, k: number): number {
  const row = d.pairs.rows.find((r) => r.after === "t")!;
  return (row.top[0][1] + k) / (row.total + k * d.corpus.alphabet.length);
}

/* ------------------------------------------------------------------ reel -- */

export type ReelBet = { letter: string; p: number };

/**
 * The bets after "t" the reel draws: the table's shares, or the one-layer
 * net's bets on the same letters at a recorded step of its training.
 */
export function reelBets(d: BigramData, from: "count" | "net", step = d.net.curve.length - 1): ReelBet[] {
  const row = d.pairs.rows.find((r) => r.after === "t")!;
  if (from === "count") return row.top.map(([letter, n]) => ({ letter, p: n / row.total }));
  const at = d.net.curve[Math.max(0, Math.min(d.net.curve.length - 1, step))];
  return row.top.map(([letter], i) => ({ letter, p: at.afterT[i] }));
}

/* ----------------------------------------------------------------- scene -- */

export type CountScene = {
  mission: number;
  value: number;
  passed: boolean;
  tries: number;
  done: boolean;
  /** The contender picked in the prediction, by index. */
  picked: number | null;
};

export function newScene(): CountScene {
  return { mission: 0, value: MISSIONS[0].start, passed: false, tries: 0, done: false, picked: null };
}

const isPredict = (s: CountScene) => MISSIONS[s.mission]?.id === "predict";

/** The slider stays free after a pass: the far side of the best is part of the lesson. */
export function set(d: BigramData, s: CountScene, stop: number): CountScene {
  if (s.done || isPredict(s)) return s;
  const n = stopsOf(d, s.mission).length;
  const v = Math.max(0, Math.min(n - 1, Math.round(stop)));
  if (v === s.value) return s;
  return { ...s, value: v, tries: s.tries + 1, passed: passes(d, s.mission, v) };
}

/** One tap commits the prediction; it cannot be changed once made. */
export function pick(d: BigramData, s: CountScene, contender: number): CountScene {
  if (s.done || !isPredict(s) || s.picked !== null) return s;
  if (contender < 0 || contender >= CONTENDERS.length) return s;
  return { ...s, picked: contender, tries: 1, passed: true };
}

export function nextMission(s: CountScene): CountScene {
  if (!s.passed || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { mission, value: MISSIONS[mission].start, passed: false, tries: 0, done: false, picked: s.picked };
}

/** 100 for each slider mission passed, 100 more for a prediction that copes. */
export function pointsOf(d: BigramData, s: CountScene): number {
  const sliders = MISSIONS.filter((m) => m.id !== "predict").length;
  const passedSliders = s.done ? sliders : Math.min(s.mission, sliders);
  const right = s.picked !== null && copes(d, CONTENDERS[s.picked].id) ? 100 : 0;
  return 100 * passedSliders + right;
}
