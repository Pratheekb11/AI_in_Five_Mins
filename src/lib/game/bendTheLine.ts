/**
 * The rules of Bend the Line, as pure functions.
 *
 * Every stop on every slider is a network really trained in the build
 * (data/scripts/build-bends.mjs) on real data; turning the slider swaps the
 * drawn curve for that network's fit. A mission is judged on the measured miss
 * on points each network never trained on, averaged over five folds.
 */

import type { BendsData, Dataset, Fit, ReelModelId } from "./enoughBends";

export type MissionId = "seasons" | "switch" | "tax" | "fewest";

export type Mission = {
  id: MissionId;
  dataset: string;
  goal: string;
  rule: string;
  /** What the slider is called, and its stops, in order. */
  knob: string;
  stops: ReelModelId[];
  start: number;
};

export const MISSIONS: Mission[] = [
  {
    id: "seasons",
    dataset: "seasons",
    goal: "Make the line follow the seasons.",
    rule: "Each bending neuron adds one kink. A year goes up then down, so it needs two.",
    knob: "Neurons with a bend",
    stops: ["line", "bends1", "bends2", "bends4", "bends32"],
    start: 0,
  },
  {
    id: "switch",
    dataset: "seasons",
    goal: "Same 97 knobs either way. Find what makes it curve.",
    rule: "Stacked layers with no bend between them are still one straight line, however many knobs. The bend does the curving.",
    knob: "Bend between layers",
    stops: ["stacked", "bends32"],
    start: 0,
  },
  {
    id: "tax",
    dataset: "tax",
    goal: "Fit England's income tax.",
    rule: "Every sharp corner needs a neuron to make it. More corners, more neurons.",
    knob: "Neurons with a bend",
    stops: ["line", "bends4", "bends32"],
    start: 0,
  },
  {
    id: "fewest",
    dataset: "alice",
    goal: "Fit it with as few knobs as you can.",
    rule: "No shape in the data? Use a line. Extra bends chase noise and do worse on points they never saw.",
    knob: "Neurons with a bend",
    stops: ["line", "bends4", "bends32"],
    start: 2,
  },
];

export function datasetOf(data: BendsData, mission: number): Dataset {
  const ds = data.datasets.find((d) => d.id === MISSIONS[mission].dataset);
  if (!ds) throw new Error(`no dataset ${MISSIONS[mission].dataset}`);
  return ds;
}

export function fitOf(data: BendsData, mission: number, stop: number): Fit {
  const id = MISSIONS[mission].stops[stop];
  const fit = datasetOf(data, mission).fits.find((f) => f.id === id);
  if (!fit) throw new Error(`no fit ${id} on ${MISSIONS[mission].dataset}`);
  return fit;
}

const bestOf = (ds: Dataset) => Math.min(...ds.fits.map((f) => f.heldOutError));

export function passes(data: BendsData, mission: number, stop: number): boolean {
  const ds = datasetOf(data, mission);
  const fit = fitOf(data, mission, stop);
  switch (MISSIONS[mission].id) {
    case "seasons":
    case "switch":
    case "tax":
      return fit.heldOutError <= bestOf(ds) * (1 + data.tolerance);
    case "fewest":
      return fit.id === ds.answer;
  }
}

/** How a stop is named on the slider. */
export function stopLabel(data: BendsData, mission: number, stop: number): string {
  const id = MISSIONS[mission].stops[stop];
  if (MISSIONS[mission].id === "switch") return id === "stacked" ? "off" : "on";
  if (id === "line") return "none: a straight line";
  const n = data.models[id].sizes[1];
  return `${n}`;
}

/** For a miss, in one plain line. */
export function hint(data: BendsData, mission: number, stop: number): string {
  const ds = datasetOf(data, mission);
  const fit = fitOf(data, mission, stop);
  const best = bestOf(ds);
  switch (MISSIONS[mission].id) {
    case "seasons":
      return fit.id === "line"
        ? "A straight line cannot go up and come back down. Add a bend."
        : "One kink. The year goes up, then down: how many kinks is that?";
    case "switch":
      return "Still a straight line, with 97 knobs. Size is not the problem.";
    case "tax":
      return fit.id === "line"
        ? "Tax has bands: it changes slope at each one. A line cannot."
        : `Closer, but tax has more corners than ${data.models[fit.id].sizes[1]} bends can make.`;
    case "fewest":
      return fit.heldOutError > best * (1 + data.tolerance)
        ? "It wiggles through the noise and misses more on points it never saw. Fewer."
        : `It misses about as much as the simplest choice, with ${data.models[fit.id].params} knobs instead of ${data.models.line.params}. Fewer.`;
  }
}

/* ----------------------------------------------------------------- scene -- */

export type BendScene = { mission: number; choice: number; passed: boolean; tries: number; done: boolean };

export function newScene(): BendScene {
  return { mission: 0, choice: MISSIONS[0].start, passed: false, tries: 0, done: false };
}

export function pick(data: BendsData, s: BendScene, stop: number): BendScene {
  if (s.done || s.passed) return s;
  const i = Math.max(0, Math.min(MISSIONS[s.mission].stops.length - 1, Math.round(stop)));
  if (i === s.choice) return s;
  return { ...s, choice: i, tries: s.tries + 1, passed: passes(data, s.mission, i) };
}

export function nextMission(s: BendScene): BendScene {
  if (!s.passed || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { mission, choice: MISSIONS[mission].start, passed: false, tries: 0, done: false };
}
