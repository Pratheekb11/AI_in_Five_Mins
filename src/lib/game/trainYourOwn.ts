/**
 * The rules of Train Your Own, as pure functions.
 *
 * Two sliders (how big each nudge is, how much of the book it practises on)
 * and a Train button. Every position of the sliders is a real run, trained in
 * the build (data/scripts/build-write-grid.mjs). Four missions, each one a
 * thing to make the model do; a mission is judged on what the run measurably
 * did, never on where the sliders sit.
 */

import type { CurvePoint, Words } from "./fixTheRun";

/* ------------------------------------------------------------------ types -- */

/** What a run measurably did; decided in the build, not here. */
export type GridKind = "stuck" | "slow" | "learned" | "memorising" | "recited" | "broke";

export type GridFrame = {
  step: number;
  /** What it wrote from a blank line at this step. */
  text: string;
  words: Words;
  /** Spans of `text` found word for word (15+ characters) in its practice text. */
  copied: { spans: [number, number][]; chars: number };
};

export type GridRun = {
  id: string;
  /** Index on the nudge-size slider. */
  rate: number;
  /** Index on the text slider. */
  size: number;
  learningRate: number;
  trainChars: number;
  kind: GridKind;
  curve: CurvePoint[];
  /** Its writing at a few steps along the way; the last is the end of the run. */
  frames: GridFrame[];
};

export type GridData = {
  corpus: { title: string; url: string; licence: string; trainChars: number; heldOutChars: number };
  model: { steps: number; every: number; seed: number; evalPositions: number };
  blind: number;
  /** Characters to a printed page, for the text slider's labels. */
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

export const endOf = (run: GridRun): CurvePoint => run.curve[run.curve.length - 1];
export const lastFrame = (run: GridRun): GridFrame => run.frames[run.frames.length - 1];

/** New-text loss at the end of the best run anyone can train on this grid. */
export function bestNewText(data: GridData): number {
  return Math.min(...data.runs.filter((r) => r.kind === "learned").map((r) => endOf(r)[2]));
}

/** How close to the best a run must end to count as writing as well as it can. */
export const WRITE_SLACK = 0.05;

/** "1 page", "8 pages", "the whole book". */
export function sizeLabel(data: GridData, size: number): string {
  if (size === data.sizes.length - 1) return "the whole book";
  const pages = Math.round(data.sizes[size] / data.page);
  return pages === 1 ? "1 page" : `${pages} pages`;
}

/* -------------------------------------------------------------- missions -- */

export type MissionId = "learn" | "break" | "recite" | "write";

export type Mission = {
  id: MissionId;
  /** What to make it do, in one line. */
  goal: string;
  /** The rule a pass proves, shown once it is passed. */
  rule: string;
};

export const MISSIONS: Mission[] = [
  {
    id: "learn",
    goal: "Get it to learn something.",
    rule: "Nudges too small and nothing moves. A middle size and the loss falls.",
  },
  {
    id: "break",
    goal: "Now break it.",
    rule: "Nudges too big overshoot. The loss shoots up and it writes the same few letters forever.",
  },
  {
    id: "recite",
    goal: "Make it copy Alice word for word.",
    rule: "Too little text and it learns those pages by heart. Practice line down, new-text line up.",
  },
  {
    id: "write",
    goal: "Find its best setting: lowest pink line.",
    rule: "Lots of text and a middle nudge. One sample is luck of the draw; the pink line averages 2,000 letters, so judge by that.",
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
      return run.kind === "learned" && endOf(run)[2] <= bestNewText(data) + WRITE_SLACK;
  }
}

/** What the run did, in one plain line. */
export function verdict(run: GridRun): string {
  switch (run.kind) {
    case "stuck":
      return "Barely moved. Each nudge is too small to get anywhere.";
    case "slow":
      return "Learning, but slowly. Still mostly noise.";
    case "learned":
      return "It learned. The new-text line fell and stayed down.";
    case "memorising":
      return "It is learning these pages, not English: practice line far below the new-text line.";
    case "recited":
      return "It learned its pages by heart. Pink: copied word for word.";
    case "broke":
      return "Broken. The nudges overshot and the loss shot up.";
  }
}

/** For a run that missed the mission: which way to move a slider. */
export function hint(data: GridData, mission: MissionId, run: GridRun): string {
  if (mission === "break")
    return run.kind === "broke" ? "" : "Push the nudge bigger still.";
  if (run.kind === "stuck" || run.kind === "slow") return "Try a bigger nudge.";
  if (run.kind === "broke") return "Try a smaller nudge.";
  switch (mission) {
    case "learn":
      return "";
    case "recite":
      return run.kind === "memorising" ? "Less text still." : "Give it less text to practise on.";
    case "write":
      return run.kind === "recited" || run.kind === "memorising"
        ? "Give it more text."
        : `It ended at ${endOf(run)[2].toFixed(2)} on new text. The best setting gets ${bestNewText(data).toFixed(2)}. Try a nudge either side.`;
  }
}

/* ----------------------------------------------------------------- scene -- */

/** Seconds the curve takes to draw, and the writing to play, after Train. */
export const PLAY_SECONDS = 2.4;
export const MISSION_POINTS = 100;
export const RETRY_COST = 25;
export const MIN_POINTS = 25;

export type TrainScene = {
  rate: number;
  size: number;
  mission: number;
  /** Runs trained on the current mission. */
  tries: number;
  /** The run on screen, or null before the first Train. */
  shown: string | null;
  /** 0 when a run starts playing, 1 once it has finished. */
  t: number;
  /** Whether the shown run passed the current mission. */
  passed: boolean;
  score: number;
  /** The run that passed each mission: the cheat sheet is made of these. */
  made: Partial<Record<MissionId, string>>;
  done: boolean;
};

/** Starts at the smallest nudge on the whole book: the first Train shows a
 *  run that barely moves, so the first thing anyone learns is the slider. */
export function newScene(data: GridData): TrainScene {
  return {
    rate: 0,
    size: data.sizes.length - 1,
    mission: 0,
    tries: 0,
    shown: null,
    t: 1,
    passed: false,
    score: 0,
    made: {},
    done: false,
  };
}

export const playing = (s: TrainScene) => s.t < 1;
export const missionOf = (s: TrainScene): Mission => MISSIONS[Math.min(s.mission, MISSIONS.length - 1)];

const clamp = (i: number, n: number) => Math.max(0, Math.min(n - 1, Math.round(i)));

export function setRate(data: GridData, s: TrainScene, rate: number): TrainScene {
  if (s.done || playing(s) || s.passed) return s;
  return { ...s, rate: clamp(rate, data.rates.length) };
}

export function setSize(data: GridData, s: TrainScene, size: number): TrainScene {
  if (s.done || playing(s) || s.passed) return s;
  return { ...s, size: clamp(size, data.sizes.length) };
}

export function points(tries: number): number {
  return Math.max(MIN_POINTS, MISSION_POINTS - RETRY_COST * (tries - 1));
}

/** Train at the sliders' setting. The verdict is decided now, shown at t = 1. */
export function train(data: GridData, s: TrainScene): TrainScene {
  if (s.done || playing(s) || s.passed) return s;
  const run = runAt(data, s.rate, s.size);
  const mission = missionOf(s).id;
  const tries = s.tries + 1;
  const ok = passes(data, mission, run);
  return {
    ...s,
    tries,
    shown: run.id,
    t: 0,
    passed: ok,
    score: ok ? s.score + points(tries) : s.score,
    made: ok ? { ...s.made, [mission]: run.id } : s.made,
  };
}

export function advance(s: TrainScene, dt: number): TrainScene {
  if (!playing(s)) return s;
  return { ...s, t: Math.min(1, s.t + dt / PLAY_SECONDS) };
}

/** Skip the playback: a tap during it shows the end at once. */
export function settle(s: TrainScene): TrainScene {
  return playing(s) ? { ...s, t: 1 } : s;
}

export function nextMission(s: TrainScene): TrainScene {
  if (!s.passed || playing(s)) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { ...s, mission, tries: 0, passed: false };
}

/** Which of the run's frames is on screen at playback progress t; null
 *  before it has reached the first one. */
export function frameAt(run: GridRun, t: number): GridFrame | null {
  if (t >= 1) return lastFrame(run);
  const reached = t * endOf(run)[0];
  let f: GridFrame | null = null;
  for (const frame of run.frames) if (frame.step <= reached) f = frame;
  return f;
}
