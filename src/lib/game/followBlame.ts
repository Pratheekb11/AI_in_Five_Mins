/**
 * The rules of Follow the Blame, as pure functions.
 *
 * Missions 1 to 3 run on the smallest network that shows backpropagation:
 * out = w2 × tanh(w1 × x), with x fixed and a target to hit. Every number is
 * computed exactly, live, by the engine in ./blame (the same one the reel and
 * the old game use), and the test checks it against the slow way.
 *
 * Mission 4 is a real 9-layer network measured in the build
 * (data/scripts/build-gradnorms.mjs): the size of each layer's blame at three
 * starting sizes of its knobs.
 */

import { backward, forward, type Graph } from "./blame";
import type { GradData, NormRun } from "./whoToBlame";

/* ----------------------------------------------------------- tiny network -- */

/** The fixed input and the output it should produce. */
export const X = 1.5;
export const TARGET = 0.8;
/** Both knobs slide over this range. */
export const KNOB_RANGE: [number, number] = [-3, 3];

export type Knobs = { w1: number; w2: number };

/** miss² = (w2 × tanh(w1 × x) − target)², as a graph the engine can run. */
export function graphOf({ w1, w2 }: Knobs): Graph {
  return {
    output: "miss2",
    nodes: [
      { id: "x", op: "leaf", value: X },
      { id: "w1", op: "leaf", value: w1 },
      { id: "a", op: "mul", inputs: ["w1", "x"] },
      { id: "h", op: "tanh", inputs: ["a"] },
      { id: "w2", op: "leaf", value: w2 },
      { id: "out", op: "mul", inputs: ["w2", "h"] },
      { id: "negT", op: "leaf", value: -TARGET },
      { id: "miss", op: "add", inputs: ["out", "negT"] },
      { id: "miss2", op: "mul", inputs: ["miss", "miss"] },
    ],
  };
}

export function outputOf(k: Knobs): { out: number; h: number; miss: number } {
  const v = forward(graphOf(k));
  return { out: v.out, h: v.h, miss: v.miss };
}

/** Each knob's blame: how fast the squared miss grows as that knob goes up. */
export function blameOf(k: Knobs): Knobs {
  const g = backward(graphOf(k));
  return { w1: g.w1, w2: g.w2 };
}

/** The output counts as on target within this much. */
export const HIT = 0.03;
/** Blame this small is drawn as no arrow at all. */
export const BLAME_GONE = 0.02;
/** A miss at least this big, so a vanished blame is not just a hit. */
const STILL_MISSING = 0.1;

/* ---------------------------------------------------------- deep network -- */

export const GAINS = [0.5, 1, 2];

export function deepRun(grads: GradData, gain: number): NormRun {
  const run = grads.runs.find((r) => r.gain === GAINS[gain]);
  if (!run) throw new Error(`no measured run at gain ${GAINS[gain]}`);
  return run;
}

/* -------------------------------------------------------------- missions -- */

export type KnobId = "w1" | "w2" | "gain";

export type Mission = {
  id: "hit" | "cut" | "flatten" | "deep";
  goal: string;
  rule: string;
  knobs: KnobId[];
  start: { w1: number; w2: number; gain: number };
};

export const MISSIONS: Mission[] = [
  {
    id: "hit",
    goal: "Put the output on the target.",
    rule: "Each knob's arrow is its blame: which way to turn it, and how much it matters right now. Training just follows the arrows.",
    knobs: ["w1", "w2"],
    start: { w1: 0.2, w2: -1, gain: 0 },
  },
  {
    id: "cut",
    goal: "Make knob 1's arrow vanish, without touching knob 1.",
    rule: "Blame flows backward, multiplied at every step. A zero anywhere after a knob cuts it off.",
    knobs: ["w2"],
    start: { w1: 1, w2: 2, gain: 0 },
  },
  {
    id: "flatten",
    goal: "Make knob 1's arrow vanish again. This time, only knob 1 moves.",
    rule: "Push the squash until it goes flat and it passes almost no blame back. That is a vanishing gradient.",
    knobs: ["w1"],
    start: { w1: 0.3, w2: 1.5, gain: 0 },
  },
  {
    id: "deep",
    goal: "A real 9-layer network. Get blame to every layer.",
    rule: "Start the knobs too small and blame fades to nothing; too big and it explodes. Check each layer's blame before you blame the model.",
    knobs: ["gain"],
    start: { w1: 1, w2: 1.5, gain: 0 },
  },
];

export type BlameScene = {
  mission: number;
  w1: number;
  w2: number;
  /** Index into GAINS. */
  gain: number;
  passed: boolean;
  tries: number;
  done: boolean;
};

export function passes(grads: GradData, mission: number, s: Knobs & { gain: number }): boolean {
  switch (MISSIONS[mission].id) {
    case "hit":
      return Math.abs(outputOf(s).miss) < HIT;
    case "cut":
    case "flatten":
      return Math.abs(blameOf(s).w1) < BLAME_GONE && Math.abs(outputOf(s).miss) >= STILL_MISSING;
    case "deep":
      return deepRun(grads, s.gain).kind === "healthy";
  }
}

function enter(s: BlameScene, mission: number): BlameScene {
  return { ...s, ...MISSIONS[mission].start, mission, passed: false, tries: 0 };
}

export function newScene(): BlameScene {
  return enter({ mission: 0, w1: 0, w2: 0, gain: 0, passed: false, tries: 0, done: false }, 0);
}

export const missionOf = (s: BlameScene): Mission => MISSIONS[Math.min(s.mission, MISSIONS.length - 1)];

const round2 = (v: number) => Math.round(v * 100) / 100;

export function turn(grads: GradData, s: BlameScene, knob: KnobId, value: number): BlameScene {
  if (s.done || s.passed || !missionOf(s).knobs.includes(knob)) return s;
  const v =
    knob === "gain"
      ? Math.max(0, Math.min(GAINS.length - 1, Math.round(value)))
      : round2(Math.max(KNOB_RANGE[0], Math.min(KNOB_RANGE[1], value)));
  if (v === s[knob]) return s;
  const next = { ...s, [knob]: v, tries: s.tries + 1 };
  return { ...next, passed: passes(grads, s.mission, next) };
}

export function nextMission(s: BlameScene): BlameScene {
  if (!s.passed || s.done) return s;
  if (s.mission + 1 >= MISSIONS.length) return { ...s, done: true };
  return enter(s, s.mission + 1);
}

/** What the current setting shows, for a miss, in one plain line. */
export function hint(grads: GradData, s: BlameScene): string {
  const m = missionOf(s);
  const b = blameOf(s);
  const { miss } = outputOf(s);
  switch (m.id) {
    case "hit":
      return "Turn each knob the way its arrow points. The longer arrow moves the output more.";
    case "cut":
      return Math.abs(miss) < STILL_MISSING
        ? "That is close to the target, so there is little left to blame. Keep it missing: find the other way."
        : `Knob 1's blame is ${b.w1.toFixed(2)}. What does it get multiplied by on its way back?`;
    case "flatten":
      return Math.abs(miss) < STILL_MISSING
        ? "That is close to the target. Keep it missing, and look at the squash."
        : "Watch the squash curve: where is it flat?";
    case "deep": {
      const kind = deepRun(grads, s.gain).kind;
      return kind === "vanishing"
        ? "Blame is tiny at every layer, so training barely moves anything. Bigger start."
        : "Blame explodes, and training falls apart within a few steps. Smaller start.";
    }
  }
}
