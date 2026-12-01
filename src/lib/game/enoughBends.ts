/**
 * The rules of Enough Bends?, as pure functions.
 *
 * Every round is one real dataset and three real trained networks. The player
 * says which is the smallest that fits; the mean miss on hidden points, over
 * five folds, decides.
 */

/** The four networks offered. `stacked` is never the answer: it is the trap. */
export type ModelId = "line" | "bends4" | "bends32" | "stacked";
export type ReelModelId = ModelId | "bends1" | "bends2";

export type Fit = {
  id: ReelModelId;
  /** Fold 1's error on the points it trained on. */
  trainError: number;
  /** Mean over the five folds of the error on the hidden points. */
  heldOutError: number;
  foldErrors: number[];
  /** [x, y] along the fitted curve, in the data's own units. */
  curve: [number, number][];
  /** x positions where a ReLU neuron switches on: one bend each. */
  kinks: number[];
  /** Hidden neurons off on every training point, in the start that was kept. */
  dead: number;
};

export type Dataset = {
  id: string;
  title: string;
  x: string;
  y: string;
  source: string;
  points: [number, number][];
  /** Fold 1's hidden points: the hollow dots. */
  heldOut: number[];
  fits: Fit[];
  answer: ModelId;
  foldAnswers: ModelId[];
  /** Dealt only if every fold, judged alone, gives the same answer. */
  inGame: boolean;
};

export type BendsData = {
  models: Record<string, { sizes: number[]; bend: boolean; params: number }>;
  training: { optimiser: string; learningRate: number; steps: number; starts: number; folds: number };
  tolerance: number;
  datasets: Dataset[];
};

export const MODEL_ORDER: ModelId[] = ["line", "bends4", "bends32", "stacked"];
/** The ones an answer can be, smallest first. */
export const ANSWER_ORDER: ModelId[] = ["line", "bends4", "bends32"];

export const MODELS: Record<ModelId, { label: string; detail: string }> = {
  line: { label: "A straight line", detail: "1 neuron, no bend" },
  bends4: { label: "4 bending neurons", detail: "up to 4 kinks" },
  bends32: { label: "32 bending neurons", detail: "up to 32 kinks" },
  stacked: { label: "3 layers, no bend", detail: "8 and 8 neurons, stacked" },
};

/** Numbers each network learns (weights and biases), as in bends.json. */
export const PARAMS: Record<ModelId, number> = { line: 2, bends4: 13, bends32: 97, stacked: 97 };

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

/** Four of the game's datasets, shuffled (Fisher-Yates on the rolls given). */
export function start(data: BendsData, rolls: number[]): BendsScene {
  const pool = data.datasets.filter((d) => d.inGame);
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
  minmax: { after: "°C" },
  years: { after: "°C" },
  warming: { after: "°C" },
  sun: { after: " hours" },
  sunyears: { after: " hours" },
  rain: { after: " mm" },
  frost: { after: " nights" },
  rainyears: { after: " mm" },
  frostyears: { after: " nights" },
};

/** A miss, in the dataset's own unit. `extra` adds decimal places. */
export function fmtMiss(ds: Dataset, n: number, extra = 0): string {
  const u = UNIT[ds.id] ?? {};
  /* Three figures; money whole. */
  const places = n >= 100 || u.before === "£" ? 0 : n >= 10 ? 1 : 2;
  const num = (places + extra === 0 ? Math.round(n) : Number(n.toFixed(places + extra))).toLocaleString("en-GB", {
    minimumFractionDigits: places + extra,
    maximumFractionDigits: places + extra,
  });
  return `${u.before ?? ""}${num}${u.after ?? ""}`;
}

/** Two misses side by side, with as many places as it takes to tell them apart. */
export function missPair(ds: Dataset, a: ReelModelId, b: ReelModelId): [string, string] {
  const [x, y] = [fitOf(ds, a).heldOutError, fitOf(ds, b).heldOutError];
  for (let extra = 0; extra < 3; extra++) {
    const pair: [string, string] = [fmtMiss(ds, x, extra), fmtMiss(ds, y, extra)];
    if (pair[0] !== pair[1]) return pair;
  }
  return [fmtMiss(ds, x, 2), fmtMiss(ds, y, 2)];
}

/** On how many folds network a missed the hidden points by more than b. */
export function foldsWorse(ds: Dataset, a: ReelModelId, b: ReelModelId): number {
  const fb = fitOf(ds, b).foldErrors;
  return fitOf(ds, a).foldErrors.filter((e, i) => e > fb[i]).length;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The month-of-year averages of a by-month dataset: [wettest, driest] etc. */
function monthExtremes(ds: Dataset): { hi: [string, number]; lo: [string, number] } {
  const sums = Array(12).fill(0);
  const counts = Array(12).fill(0);
  for (const [m, v] of ds.points) {
    sums[m - 1] += v;
    counts[m - 1]++;
  }
  const means = sums.map((x, i) => x / counts[i]);
  const hi = means.indexOf(Math.max(...means));
  const lo = means.indexOf(Math.min(...means));
  return { hi: [MONTHS[hi], means[hi]], lo: [MONTHS[lo], means[lo]] };
}

const miss = (ds: Dataset, id: ReelModelId) => fmtMiss(ds, fitOf(ds, id).heldOutError);

/** Why this dataset's answer is the answer, in its own measured numbers. */
export function note(ds: Dataset): string {
  const folds = fitOf(ds, "line").foldErrors.length;
  switch (ds.id) {
    case "alice": {
      const [big, line] = missPair(ds, "bends32", "line");
      return `A straight rise with scatter round it. Thirty-two bending neurons did no better on hidden sentences (${big}, against ${line} for a line, worse on ${foldsWorse(ds, "bends32", "line")} of ${folds} folds): the extra kinks chased the scatter.`;
    }
    case "rain": {
      const { hi, lo } = monthExtremes(ds);
      return `Oxford has a rainy season: on average ${hi[0]} gets ${fmtMiss(ds, hi[1])} and ${lo[0]} ${fmtMiss(ds, lo[1])}. But even the best fit still misses a typical month by ${miss(ds, "bends32")}: the season is small beside the scatter. A line misses by ${miss(ds, "line")}, so nothing bigger is worth it.`;
    }
    case "sun":
      return `Sunshine climbs to a summer peak and falls: one hump. Two neurons draw it, one to climb and one to turn down; four miss by ${miss(ds, "bends4")}, against ${miss(ds, "line")} for a line.`;
    case "frost":
      return `Frosty nights fall to none from June to September and climb again: a floor with a kink at each end. Four neurons draw it, missing by ${miss(ds, "bends4")}, against ${miss(ds, "line")} for a line.`;
  }
  if (ds.answer === "bends32")
    return `Five years, five humps, two neurons each: about ten kinks. Four cannot draw them (${miss(ds, "bends4")}); thirty-two can (${miss(ds, "bends32")}).`;
  if (ds.answer === "line")
    return `No hump stands out of the scatter. A line misses by ${miss(ds, "line")}, and nothing bigger does meaningfully better.`;
  return `The smallest network within 5% of the best hidden miss: ${MODELS[ds.answer].label.toLowerCase()}, at ${miss(ds, ds.answer)}.`;
}

const RANK: Partial<Record<ModelId, number>> = { line: 0, bends4: 1, bends32: 2 };

/** What the player's own wrong pick did, measured. Empty for the right pick. */
export function pickLine(ds: Dataset, picked: ModelId, tolerance = 0.05): string {
  if (picked === ds.answer) return "";
  const [yours, best] = missPair(ds, picked, ds.answer);
  const name = MODELS[picked].label;
  if (picked === "stacked")
    return `Three layers with no bend between them learn ${PARAMS.stacked} numbers, as many as 32 bending neurons, and still drew one straight line: ${yours}, the same as a single neuron. Depth without an activation adds nothing.`;
  if (RANK[picked]! < RANK[ds.answer]!)
    return `${name} missed by ${yours}, against ${best}: more than 5% worse. This shape needs more neurons to bend with.`;
  if (fitOf(ds, picked).heldOutError <= fitOf(ds, ds.answer).heldOutError * (1 + tolerance))
    return `${name} missed by ${yours}, against ${best}: within 5%, with ${PARAMS[picked]} numbers to ${PARAMS[ds.answer]}. Same fit, so take the smaller: cheaper to run, less room to chase noise.`;
  return `${name} missed by ${yours}, worse than ${best}: the extra neurons chased the scatter in the practice dots.`;
}
