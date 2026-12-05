/**
 * The rules of Size the Lookup, as pure functions.
 *
 * Every stop on every slider is a real measurement from
 * data/scripts/build-embed.mjs: chapter 1's net, trained with chapter 7's
 * best setting from three seeds, and chapter 8's count tables, all scored on
 * the same 2,000 letters of the last tenth of Alice.
 */

export type Run = { heldOut: number; practice: number; perSeed: number[] };

export type EmbedData = {
  corpus: { title: string; train: number; alphabet: string };
  evalPositions: number;
  /** The loss of an even bet on every character, in nats. */
  blind: number;
  steps: number;
  seeds: number;
  sizes: ({ size: number } & Run)[];
  backs: ({ back: number; table: number; tablePractice: number } & Run)[];
  near: { ch: string; bySeed: [string, number][][] }[];
  pairs: { pair: string; bySeed: { rank: number; cos: number }[] }[];
  groups: { id: string; chars: string; bySeed: { within: number; outside: number }[] }[];
  map: Run & { frames: { step: number; points: [string, number, number][] }[] };
  words: { a: string; b: string; cos: number }[];
  /** What follows a few characters in the training text. */
  follows: { ch: string; total: number; quote: number; letter: number; top: [string, number][] }[];
};

/** Within this share of the best chance on the slider counts as the best. */
export const SLACK = 0.03;

export type MissionId = "size" | "back" | "predict";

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
    id: "size",
    goal: "Give each character more numbers. Which is the fewest within 1 percentage point of the best on new pages?",
    rule: "Each doubling bought less, and bigger costs memory and time wherever the numbers are used.",
    knob: "Numbers per character",
    start: 0,
  },
  {
    id: "back",
    goal: "Let the net read further back. Where does it score best on new pages?",
    rule: "Further back, the net slips while the count table falls off a cliff. Yet counting 3 back beat every net here: the net's edge is failing gently.",
    knob: "Letters back it reads",
    start: 0,
  },
  {
    id: "predict",
    goal: "Which character did the net give numbers most alike to the space's?",
    rule: "Alike means used alike. A space and a hyphen are both followed by the start of a word, so they predict the same letters.",
    knob: "",
    start: 0,
  },
];

/** The three characters of the prediction, each paired with the space. */
export const CONTENDERS = [
  { id: "e", pair: " e", label: "\"e\"", note: "the commonest letter in the book" },
  { id: "stop", pair: " .", label: "\".\"", note: "sits right before a space, over and over" },
  { id: "hyphen", pair: " -", label: "\"-\"", note: "a hyphen, far rarer than either" },
] as const;

export type ContenderId = (typeof CONTENDERS)[number]["id"];

/** How alike a pair's numbers are, as the cosine, averaged over the runs. */
export function alike(d: EmbedData, id: ContenderId): number {
  const pair = CONTENDERS.find((c) => c.id === id)!.pair;
  const p = d.pairs.find((x) => x.pair === pair)!;
  return p.bySeed.reduce((a, s) => a + s.cos, 0) / p.bySeed.length;
}

export function winner(d: EmbedData): ContenderId {
  return CONTENDERS.map((c) => c.id).reduce((a, b) => (alike(d, b) > alike(d, a) ? b : a));
}

/** The typical chance it gives the real next letter, in percent. */
export const chanceOf = (loss: number) => Math.round(Math.exp(-loss) * 10000) / 100;

export type Stop = {
  id: string;
  label: string;
  /** The loss the mission is judged on (lower is better). */
  judged: number;
  /** On pages it trained on. */
  practice: number;
  /** The count table reading the same letters back (mission 2 only). */
  table?: number;
  /** Numbers in the lookup (mission 1) or numbers going in (mission 2). */
  numbers: number;
};

export function stopsOf(d: EmbedData, mission: number): Stop[] {
  const V = d.corpus.alphabet.length;
  const ten = d.sizes.find((s) => s.size === 10)?.size ?? 10;
  switch (MISSIONS[mission].id) {
    case "size":
      return d.sizes.map((s) => ({
        id: `size${s.size}`,
        label: String(s.size),
        judged: s.heldOut,
        practice: s.practice,
        numbers: V * s.size,
      }));
    case "back":
      return d.backs.map((b) => ({
        id: `back${b.back}`,
        label: String(b.back),
        judged: b.heldOut,
        practice: b.practice,
        table: b.table,
        numbers: b.back * ten,
      }));
    case "predict":
      return [];
  }
}

/** Mission 1 wants the fewest within a point; mission 2 the best, within SLACK. */
export function passes(d: EmbedData, mission: number, stop: number): boolean {
  const stops = stopsOf(d, mission);
  const s = stops[stop];
  if (!s) return false;
  if (MISSIONS[mission].id === "size") {
    const best = Math.max(...stops.map((x) => chanceOf(x.judged)));
    const first = stops.findIndex((x) => best - chanceOf(x.judged) < 1);
    return stop === first;
  }
  const best = Math.min(...stops.map((x) => x.judged));
  return Math.exp(best - s.judged) >= 1 - SLACK;
}

/** For a miss, in one plain line. */
export function hint(d: EmbedData, mission: number, stop: number): string {
  const stops = stopsOf(d, mission);
  const s = stops[stop];
  const target = stops.findIndex((_, i) => passes(d, mission, i));
  switch (MISSIONS[mission].id) {
    case "size": {
      const best = Math.max(...stops.map((x) => chanceOf(x.judged)));
      if (stop < target) return `${(best - chanceOf(s.judged)).toFixed(1)} points short of the best. More would have paid.`;
      return "A smaller size got within 1 point too. Trained-on pages kept rising; new pages did not.";
    }
    case "back":
      return stop < target
        ? "Further back paid."
        : "Worse on new pages, and even on the pages it trained on: more letters in, same nudges.";
    case "predict":
      return "";
  }
}

/* ----------------------------------------------------------------- scene -- */

export type LookupScene = {
  mission: number;
  value: number;
  /** The stop committed to on a slider mission; null until locked in. */
  locked: number | null;
  /** True once this mission's answer is in, and it may move on. */
  passed: boolean;
  tries: number;
  done: boolean;
  /** The character picked in the prediction, by index. */
  picked: number | null;
  /** 100 for each answer right first time. */
  score: number;
};

export function newScene(): LookupScene {
  return { mission: 0, value: MISSIONS[0].start, locked: null, passed: false, tries: 0, done: false, picked: null, score: 0 };
}

const isPredict = (s: LookupScene) => MISSIONS[s.mission]?.id === "predict";

/** The slider stays free after the lock-in: the far side is part of the lesson. */
export function set(d: EmbedData, s: LookupScene, stop: number): LookupScene {
  if (s.done || isPredict(s)) return s;
  const n = stopsOf(d, s.mission).length;
  const v = Math.max(0, Math.min(n - 1, Math.round(stop)));
  if (v === s.value) return s;
  return { ...s, value: v, tries: s.tries + 1 };
}

/** Commits the slider's stop: only now are the new pages shown. Once only. */
export function lock(d: EmbedData, s: LookupScene): LookupScene {
  if (s.done || isPredict(s) || s.locked !== null || s.tries === 0) return s;
  const right = passes(d, s.mission, s.value);
  return { ...s, locked: s.value, passed: true, score: s.score + (right ? 100 : 0) };
}

/** Whether the committed answer of this mission was right. */
export function lockedRight(d: EmbedData, s: LookupScene): boolean {
  if (isPredict(s)) return s.picked !== null && CONTENDERS[s.picked].id === winner(d);
  return s.locked !== null && passes(d, s.mission, s.locked);
}

/** One tap commits the prediction; it cannot be changed once made. */
export function pick(d: EmbedData, s: LookupScene, contender: number): LookupScene {
  if (s.done || !isPredict(s) || s.picked !== null) return s;
  if (contender < 0 || contender >= CONTENDERS.length) return s;
  const right = CONTENDERS[contender].id === winner(d);
  return { ...s, picked: contender, tries: 1, passed: true, score: s.score + (right ? 100 : 0) };
}

export function nextMission(s: LookupScene): LookupScene {
  if (!s.passed || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { ...s, mission, value: MISSIONS[mission].start, locked: null, passed: false, tries: 0 };
}

/** 100 for each answer right first time. */
export function pointsOf(s: LookupScene): number {
  return s.score;
}
