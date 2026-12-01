/**
 * The rules of Enough Bends?, as pure functions.
 *
 * Every round is one real dataset and four real trained networks. The player
 * says which is the smallest that fits; the measured held-out errors decide.
 */

export type ModelId = "line" | "stacked" | "bends4" | "bends32";
export type ReelModelId = ModelId | "bends1" | "bends2";

export type Fit = {
  id: ReelModelId;
  trainError: number;
  heldOutError: number;
  /** [x, y] along the fitted curve, in the data's own units. */
  curve: [number, number][];
  /** x positions where a ReLU neuron switches on: one bend each. */
  kinks: number[];
};

export type Dataset = {
  id: string;
  title: string;
  x: string;
  y: string;
  source: string;
  points: [number, number][];
  heldOut: number[];
  fits: Fit[];
  answer: ModelId;
};

export type BendsData = {
  models: Record<string, { sizes: number[]; bend: boolean; params: number }>;
  training: { optimiser: string; learningRate: number; steps: number; starts: number; heldOutShare: number };
  tolerance: number;
  datasets: Dataset[];
};

export const MODEL_ORDER: ModelId[] = ["line", "stacked", "bends4", "bends32"];

export const MODELS: Record<ModelId, { label: string; detail: string }> = {
  line: { label: "A straight line", detail: "one neuron, no bend" },
  stacked: { label: "Three lines, stacked", detail: "three layers, no bend between" },
  bends4: { label: "A few bends", detail: "4 neurons with a bend" },
  bends32: { label: "Many bends", detail: "32 neurons with a bend" },
};

export function fitOf(ds: Dataset, id: ReelModelId): Fit {
  return ds.fits.find((f) => f.id === id)!;
}

/* ------------------------------------------------------------------ rules -- */

export const ROUND_SIZE = 4;
const POINTS = 100;

export type BendsScene = {
  rounds: Dataset[];
  at: number;
  picked: ModelId | null;
  score: number;
  right: number;
  streak: number;
  bestStreak: number;
  done: boolean;
};

export function newScene(): BendsScene {
  return { rounds: [], at: 0, picked: null, score: 0, right: 0, streak: 0, bestStreak: 0, done: false };
}

/** Four of the datasets, shuffled (Fisher-Yates on the rolls given). */
export function start(data: BendsData, rolls: number[]): BendsScene {
  const pool = data.datasets.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor((rolls[i % rolls.length] ?? 0) * (i + 1)) % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return { ...newScene(), rounds: pool.slice(0, ROUND_SIZE) };
}

export function current(scene: BendsScene): Dataset | undefined {
  return scene.rounds[scene.at];
}

export function pick(scene: BendsScene, model: ModelId): BendsScene {
  const ds = current(scene);
  if (!ds || scene.done || scene.picked !== null) return scene;
  const ok = model === ds.answer;
  const streak = ok ? scene.streak + 1 : 0;
  return {
    ...scene,
    picked: model,
    score: scene.score + (ok ? POINTS : 0),
    right: scene.right + (ok ? 1 : 0),
    streak,
    bestStreak: Math.max(scene.bestStreak, streak),
  };
}

export function next(scene: BendsScene): BendsScene {
  if (scene.picked === null) return scene;
  const at = scene.at + 1;
  if (at >= scene.rounds.length) return { ...scene, done: true };
  return { ...scene, at, picked: null };
}

/* ---------------------------------------------------------------- words -- */

const UNIT: Record<string, { before?: string; after?: string }> = {
  alice: { after: " tokens" },
  tax: { before: "£" },
  seasons: { after: "°C" },
  years: { after: "°C" },
  warming: { after: "°C" },
  sun: { after: " hours" },
};

/** A miss, in the dataset's own unit. */
export function fmtMiss(ds: Dataset, n: number): string {
  const u = UNIT[ds.id] ?? {};
  const num = n >= 10 ? Math.round(n).toLocaleString("en-GB") : n.toFixed(2);
  return `${u.before ?? ""}${num}${u.after ?? ""}`;
}

const miss = (ds: Dataset, id: ReelModelId) => fmtMiss(ds, fitOf(ds, id).heldOutError);
const trainMiss = (ds: Dataset, id: ReelModelId) => fmtMiss(ds, fitOf(ds, id).trainError);

/** Why this dataset's answer is the answer, in its own measured numbers. */
export function note(ds: Dataset): string {
  switch (ds.id) {
    case "alice":
      return `The dots rise in a straight line with scatter round it. Thirty-two bends fit the practice sentences better (${trainMiss(ds, "bends32")} off, against ${trainMiss(ds, "line")}) and the held-out ones worse (${miss(ds, "bends32")}, against ${miss(ds, "line")}): they bent to chase the scatter.`;
    case "tax":
      return `Tax has four kinks, at £12,570, £50,270, £100,000 and £125,140. Four neurons could draw them, but trained from a random start they placed ${fitOf(ds, "bends4").kinks.length} and missed by ${miss(ds, "bends4")}. Thirty-two found them all: ${miss(ds, "bends32")}. Spare neurons make the bends easier to find.`;
    case "seasons":
      return `Up into summer and down again: one hump, which takes two bends. A few bends draw it (${miss(ds, "bends4")}); thirty-two do no better (${miss(ds, "bends32")}).`;
    case "sun":
      return `Sunshine climbs to a summer peak and falls: one hump. A few bends draw it (${miss(ds, "bends4")}); thirty-two do no better (${miss(ds, "bends32")}).`;
    case "years":
      return `Five summers, five humps, each needing two bends. Four bends cannot draw them (${miss(ds, "bends4")}); thirty-two can (${miss(ds, "bends32")}).`;
    case "warming":
      return `Oxford has warmed, but one year differs from the next by more than the curve bends. On held-out years a straight line misses by ${miss(ds, "line")}, within 5% of the best, so the bends buy nothing.`;
    default:
      return `The smallest network within 5% of the best held-out miss: ${miss(ds, ds.answer)}.`;
  }
}

const SIZE: Record<ModelId, number> = { line: 0, stacked: 0, bends4: 1, bends32: 2 };

/** What the player's own wrong pick did, measured. Empty for the right pick. */
export function pickLine(ds: Dataset, picked: ModelId): string {
  if (picked === ds.answer) return "";
  const yours = miss(ds, picked);
  const best = miss(ds, ds.answer);
  if (picked === "stacked")
    return `Three stacked lines with no bend between them drew a straight line: ${yours}, the same as one line. A line of a line is a line.`;
  if (SIZE[picked] < SIZE[ds.answer]) return `${MODELS[picked].label} missed by ${yours}, against ${best}: not enough bends for this shape.`;
  return `${MODELS[picked].label} missed by ${yours}, against ${best} for ${MODELS[ds.answer].label.toLowerCase()}. Within 5% of each other, so the smaller network is the call.`;
}
