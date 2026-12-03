/**
 * The rules of Set the Pace, as pure functions.
 *
 * Every stop on every slider is a real setting of chapter 1's character model,
 * trained from three seeds in the build (data/scripts/build-schedule.mjs) and
 * scored on the block of Alice it never trains on. A mission is judged on the
 * mean of those three runs at their last step.
 */

export type Setting = {
  id: string;
  optimizer: "sgd" | "adam";
  lr: number;
  batch: number;
  steps: number;
  /** Cosine schedule: the share of the starting rate left at the end. Null: no schedule. */
  floor: number | null;
  warm: number;
  blewUp: boolean;
  practice: number | null;
  heldOut: number | null;
  perSeed: (number | null)[];
};

export type ScheduleData = {
  corpus: { title: string; chars: number; train: number; heldOut: number };
  model: { params: number; batch: number; big: number; steps: number; letters: number; seeds: number; evalPositions: number };
  /** The loss of guessing every letter equally likely, in nats. */
  blind: number;
  settings: Setting[];
};

/** Within this share of the best chance on the slider counts as the best. */
export const SLACK = 0.03;

export type MissionId = "batch" | "adam" | "decay";

export type Mission = {
  id: MissionId;
  goal: string;
  rule: string;
  knob: string;
  /** The ids on the slider, in order. */
  stops: string[];
  start: number;
  /** The run to beat or to match, shown beside yours. */
  reference: string;
  referenceLabel: string;
};

export const MISSIONS: Mission[] = [
  {
    id: "batch",
    goal: "Four times the batch, a quarter of the steps. Find the nudge size that keeps up.",
    rule: "With plain SGD, batch and learning rate move together. A bigger batch gives a steadier nudge, so it can take a bigger one: four times the batch wanted four to eight times the rate, and sixteen times overshot.",
    knob: "Nudge size (learning rate)",
    stops: ["sgd-b128-0.1", "sgd-b128-0.2", "sgd-b128-0.4", "sgd-b128-0.8", "sgd-b128-1.6"],
    start: 0,
    reference: "sgd-b32-0.1",
    referenceLabel: "To match: batch of 32 at 0.1",
  },
  {
    id: "adam",
    goal: "Switch to Adam. Find the nudge size it likes.",
    rule: "Adam moves every knob about one learning rate per step, so 0.1 is enormous for it. Its good setting sat near 0.003. Never copy a learning rate from one optimiser to another.",
    knob: "Nudge size (learning rate)",
    stops: ["adam-0.0001", "adam-0.0003", "adam-0.001", "adam-0.003", "adam-0.01", "adam-0.03", "adam-0.1"],
    start: 6,
    reference: "sgd-b32-0.1",
    referenceLabel: "To beat: plain SGD at 0.1",
  },
  {
    id: "decay",
    goal: "Start Adam at 0.01, then let the nudges shrink. How far should they fall?",
    rule: "Start big, end small. Big nudges cover ground early; small ones settle into the low spot. Falling to a tenth or to zero beat every fixed setting Adam was given.",
    knob: "By the last step, the nudge has fallen to",
    stops: ["adam-0.01", "adam-0.01-cos0.5", "adam-0.01-cos0.1", "adam-0.01-cos0"],
    start: 0,
    reference: "adam-0.003",
    referenceLabel: "To beat: Adam fixed at 0.003",
  },
];

/**
 * The typical chance it gives the real next letter: e to the minus the mean
 * loss, the geometric mean of the probability it put on the truth. In percent.
 */
export const chanceOf = (loss: number) => Math.round(Math.exp(-loss) * 10000) / 100;

export function settingOf(d: ScheduleData, id: string): Setting {
  const s = d.settings.find((x) => x.id === id);
  if (!s) throw new Error(`no setting ${id}`);
  return s;
}

export const stopsOf = (d: ScheduleData, mission: number): Setting[] =>
  MISSIONS[mission].stops.map((id) => settingOf(d, id));

/** A blown-up run gave the truth no chance at all. */
export const chanceOfSetting = (s: Setting) => (s.heldOut === null ? 0 : chanceOf(s.heldOut));

const bestLoss = (d: ScheduleData, mission: number) =>
  Math.min(...stopsOf(d, mission).map((s) => s.heldOut ?? Infinity));

export function passes(d: ScheduleData, mission: number, stop: number): boolean {
  const s = stopsOf(d, mission)[stop];
  if (s.heldOut === null) return false;
  return Math.exp(bestLoss(d, mission) - s.heldOut) >= 1 - SLACK;
}

/** How a stop is named on the slider. */
export function stopLabel(mission: number, s: Setting): string {
  if (MISSIONS[mission].id !== "decay") return String(s.lr);
  if (s.floor === null) return "never falls";
  return s.floor === 0 ? "zero" : s.floor === 0.5 ? "half" : s.floor === 0.1 ? "a tenth" : `${s.floor * 100}%`;
}

/** For a miss, in one plain line. */
export function hint(d: ScheduleData, mission: number, stop: number): string {
  const stops = stopsOf(d, mission);
  const s = stops[stop];
  const best = stops.findIndex((_, i) => passes(d, mission, i));
  switch (MISSIONS[mission].id) {
    case "batch":
      return stop < best
        ? "Each step reads four times the letters, but it only takes a quarter of the steps. Bigger nudges."
        : "Too big: the nudges overshoot. Back off a little.";
    case "adam":
      if (stop < best) return "Too small: it is still crawling when the run ends.";
      return s.heldOut !== null && s.heldOut > d.blind
        ? "Far too big: it ends worse than guessing every letter blind. Much smaller."
        : "Too big: Adam's nudges overshoot. Smaller.";
    case "decay":
      return s.floor === null
        ? "The nudges never shrink, so it keeps bouncing around the low spot. Let them fall."
        : "Better. Let them fall further.";
  }
}

/* ----------------------------------------------------------------- scene -- */

export type PaceScene = { mission: number; value: number; passed: boolean; tries: number; done: boolean };

export function newScene(): PaceScene {
  return { mission: 0, value: MISSIONS[0].start, passed: false, tries: 0, done: false };
}

/** The slider stays free after a pass: the far side of the best is part of the lesson. */
export function set(d: ScheduleData, s: PaceScene, stop: number): PaceScene {
  if (s.done) return s;
  const n = MISSIONS[s.mission].stops.length;
  const v = Math.max(0, Math.min(n - 1, Math.round(stop)));
  if (v === s.value) return s;
  return { ...s, value: v, tries: s.tries + 1, passed: passes(d, s.mission, v) };
}

export function nextMission(s: PaceScene): PaceScene {
  if (!s.passed || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { mission, value: MISSIONS[mission].start, passed: false, tries: 0, done: false };
}
