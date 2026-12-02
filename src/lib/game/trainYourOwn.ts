/**
 * The rules of Train Your Own, as pure functions.
 *
 * Each mission hands over one knob (the last hands over both): how big a step
 * the model takes each time it adjusts itself, and how many pages of the book
 * it learns from. Every setting is a real run, trained in the build
 * (data/scripts/build-write-grid.mjs), so turning a knob answers at once: the
 * run at the new setting replays. A mission is judged on what the run
 * measurably did, never on where the knob sits.
 */

import type { Words } from "./fixTheRun";

/* ------------------------------------------------------------------ types -- */

/** What a run measurably did; decided in the build, not here. */
export type GridKind = "stuck" | "slow" | "learned" | "memorising" | "recited" | "broke";

/** [step, loss on its own pages, loss on new pages,
 *   share of next letters guessed right on its own pages, the same on new pages]. */
export type GridPoint = [number, number, number, number, number];

export type GridFrame = {
  step: number;
  /** What it wrote from a blank line at this step. */
  text: string;
  words: Words;
  /** Spans of `text` found word for word (15+ characters) in its own pages. */
  copied: { spans: [number, number][]; chars: number };
};

export type GridRun = {
  id: string;
  /** Index on the step-size knob. */
  rate: number;
  /** Index on the pages knob. */
  size: number;
  learningRate: number;
  trainChars: number;
  kind: GridKind;
  curve: GridPoint[];
  /** Its writing at a few steps along the way; the last is the end of the run. */
  frames: GridFrame[];
};

export type GridData = {
  corpus: { title: string; url: string; licence: string; trainChars: number; heldOutChars: number };
  model: { steps: number; every: number; seed: number; evalPositions: number };
  blind: number;
  /** Characters to a printed page, for the pages knob. */
  page: number;
  rates: number[];
  sizes: number[];
  runs: GridRun[];
};

/* --------------------------------------------------------------- lookups -- */

export function runAt(data: GridData, rate: number, size: number): GridRun {
  const run = data.runs.find((r) => r.rate === rate && r.size === size);
  if (!run) throw new Error(`no run at rate ${rate}, size ${size}`);
  return run;
}

export const endOf = (run: GridRun): GridPoint => run.curve[run.curve.length - 1];
export const lastFrame = (run: GridRun): GridFrame => run.frames[run.frames.length - 1];

const learned = (data: GridData) => data.runs.filter((r) => r.kind === "learned");

/** The most next letters any run on the grid guesses right on new pages. */
export function bestNewPages(data: GridData): number {
  return Math.max(...learned(data).map((r) => endOf(r)[4]));
}

/** How close to the best a run must end to count as the best setting. */
export const WRITE_SLACK = 0.005;

/** "1 page", "8 pages", "the whole book". */
export function sizeLabel(data: GridData, size: number): string {
  if (size === data.sizes.length - 1) return "the whole book";
  const pages = Math.round(data.sizes[size] / data.page);
  return pages === 1 ? "1 page" : `${pages} pages`;
}

/** The step-size knob's stops, in words. Relative, so they hold for any grid. */
export function rateLabel(data: GridData, rate: number): string {
  const words = ["tiny", "very small", "small", "medium", "medium+", "big", "huge", "giant"];
  return words[Math.round((rate / Math.max(1, data.rates.length - 1)) * (words.length - 1))];
}

/* -------------------------------------------------------------- missions -- */

export type MissionId = "learn" | "break" | "recite" | "write";
export type Knob = "rate" | "size";

export type Mission = {
  id: MissionId;
  /** What to make it do, in one line. */
  goal: string;
  /** The rule a pass proves, shown once it is passed. */
  rule: string;
  knobs: Knob[];
};

export const MISSIONS: Mission[] = [
  {
    id: "learn",
    goal: "Get it to learn.",
    rule: "Steps too small get nowhere. Bigger steps learn faster.",
    knobs: ["rate"],
  },
  {
    id: "break",
    goal: "Now break it.",
    rule: "Steps too big overshoot. It never settles, ends up worse than tiny steps, and writes garbage.",
    knobs: ["rate"],
  },
  {
    id: "recite",
    goal: "Make it copy Alice word for word.",
    rule: "Too few pages and it learns them by heart: brilliant on its own pages, lost on new ones.",
    knobs: ["size"],
  },
  {
    id: "write",
    goal: "Get the most letters right on pages it never saw.",
    rule: "Lots of pages and a medium step. Always judge a model on pages it never saw.",
    knobs: ["rate", "size"],
  },
];

export function passes(data: GridData, mission: MissionId, run: GridRun): boolean {
  switch (mission) {
    case "learn":
      return run.kind === "learned" || run.kind === "memorising" || run.kind === "recited";
    case "break":
      return run.kind === "broke";
    case "recite":
      return run.kind === "recited";
    case "write":
      return run.kind === "learned" && endOf(run)[4] >= bestNewPages(data) - WRITE_SLACK;
  }
}

/** What the run did, in one plain line. */
export function verdict(run: GridRun): string {
  switch (run.kind) {
    case "stuck":
      return "Barely changed. Steps this small get nowhere.";
    case "slow":
      return "Learning, but slowly. Still mostly noise.";
    case "learned":
      return "It learned: far better than guessing, on pages it never saw too.";
    case "memorising":
      return "Far better on its own pages than on new ones: it is learning these pages, not English.";
    case "recited":
      return "It learned its pages by heart. Pink: copied word for word.";
    case "broke":
      return "Broken. Steps this big overshoot: it ends up worse than tiny steps that barely moved.";
  }
}

/** For a run that missed the mission: which way to turn a knob. */
export function hint(mission: MissionId, run: GridRun): string {
  switch (mission) {
    case "learn":
      return run.kind === "broke" ? "Smaller steps." : "Bigger steps.";
    case "break":
      return "Bigger still.";
    case "recite":
      return run.kind === "memorising" ? "Fewer pages still." : "Fewer pages.";
    case "write":
      if (run.kind === "stuck" || run.kind === "slow") return "Bigger steps.";
      if (run.kind === "broke") return "Smaller steps.";
      if (run.kind === "recited" || run.kind === "memorising") return "More pages.";
      return "Close. Try a step either side.";
  }
}

/* ----------------------------------------------------------------- scene -- */

/** Seconds a run takes to replay after a knob is turned. */
export const PLAY_SECONDS = 1.4;

export type TrainScene = {
  mission: number;
  rate: number;
  size: number;
  /** 0 when a run starts replaying, 1 once it has finished. */
  t: number;
  /** Whether the run at the current setting passes the current mission. */
  passed: boolean;
  /** Settings tried on the current mission. */
  tries: number;
  /** The run that passed each mission. */
  made: Partial<Record<MissionId, string>>;
  done: boolean;
};

/** Where each mission sets the knobs. None starts on a setting that passes. */
function startOf(data: GridData, mission: MissionId, from: { rate: number; size: number }) {
  const whole = data.sizes.length - 1;
  switch (mission) {
    case "learn":
      return { rate: 0, size: whole };
    case "break":
      return { rate: from.rate, size: whole };
    case "recite": {
      /* Steps fixed at the best size for the whole book; only pages move. */
      const best = learned(data)
        .filter((r) => r.size === whole)
        .reduce((a, b) => (endOf(b)[4] > endOf(a)[4] ? b : a));
      return { rate: best.rate, size: whole };
    }
    case "write":
      return { rate: 0, size: 0 };
  }
}

function enter(data: GridData, s: TrainScene, mission: number): TrainScene {
  const id = MISSIONS[mission].id;
  const { rate, size } = startOf(data, id, s);
  return { ...s, mission, rate, size, t: 1, tries: 0, passed: passes(data, id, runAt(data, rate, size)) };
}

export function newScene(data: GridData): TrainScene {
  const blank: TrainScene = { mission: 0, rate: 0, size: 0, t: 1, passed: false, tries: 0, made: {}, done: false };
  return enter(data, blank, 0);
}

export const playing = (s: TrainScene) => s.t < 1;
export const missionOf = (s: TrainScene): Mission => MISSIONS[Math.min(s.mission, MISSIONS.length - 1)];

/** Turn one knob. The run at the new setting replays from the start, and is
 *  judged now; the verdict shows once the replay ends. */
export function turn(data: GridData, s: TrainScene, knob: Knob, value: number): TrainScene {
  const m = missionOf(s);
  if (s.done || s.passed || !m.knobs.includes(knob)) return s;
  const n = knob === "rate" ? data.rates.length : data.sizes.length;
  const v = Math.max(0, Math.min(n - 1, Math.round(value)));
  if (v === s[knob]) return s;
  const next = { ...s, [knob]: v };
  const run = runAt(data, next.rate, next.size);
  const ok = passes(data, m.id, run);
  return {
    ...next,
    t: 0,
    tries: s.tries + 1,
    passed: ok,
    made: ok ? { ...s.made, [m.id]: run.id } : s.made,
  };
}

export function advance(s: TrainScene, dt: number): TrainScene {
  if (!playing(s)) return s;
  return { ...s, t: Math.min(1, s.t + dt / PLAY_SECONDS) };
}

/** Skip the replay: a tap shows the end at once. */
export function settle(s: TrainScene): TrainScene {
  return playing(s) ? { ...s, t: 1 } : s;
}

export function nextMission(data: GridData, s: TrainScene): TrainScene {
  if (!s.passed || playing(s) || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return enter(data, s, mission);
}

/* ---------------------------------------------------------------- replay -- */

/** Which of the run's frames is on screen at replay progress t; null before
 *  it has reached the first one. */
export function frameAt(run: GridRun, t: number): GridFrame | null {
  if (t >= 1) return lastFrame(run);
  const reached = t * endOf(run)[0];
  let f: GridFrame | null = null;
  for (const frame of run.frames) if (frame.step <= reached) f = frame;
  return f;
}

/** [own pages, new pages]: share of next letters guessed right at replay
 *  progress t, read off the last recorded point at or before it. */
export function guessesAt(run: GridRun, t: number): [number, number] {
  const reached = Math.min(1, t) * endOf(run)[0];
  let p = run.curve[0];
  for (const point of run.curve) if (point[0] <= reached) p = point;
  return [p[3], p[4]];
}
