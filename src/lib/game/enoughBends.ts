/**
 * The rules of Enough Bends?, as pure functions.
 *
 * Every round is one real dataset and three real trained networks. The player
 * says which is the smallest that fits; the mean miss on hidden points, over
 * five folds, decides.
 */

export type ModelId = "line" | "bends4" | "bends32";
export type ReelModelId = ModelId | "stacked" | "bends1" | "bends2";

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

export const MODEL_ORDER: ModelId[] = ["line", "bends4", "bends32"];

export const MODELS: Record<ModelId, { label: string; detail: string }> = {
  line: { label: "A straight line", detail: "1 neuron, no bend" },
  bends4: { label: "A few bends", detail: "4 neurons, each a bend" },
  bends32: { label: "Many bends", detail: "32 neurons, each a bend" },
};

/** Numbers each network learns (weights and biases), as in bends.json. */
export const PARAMS: Record<ModelId, number> = { line: 2, bends4: 13, bends32: 97 };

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
};

/** A miss, in the dataset's own unit. */
export function fmtMiss(ds: Dataset, n: number): string {
  const u = UNIT[ds.id] ?? {};
  /* Three figures, so two close misses do not print as a tie; money whole. */
  const num =
    n >= 100 || u.before === "£" ? Math.round(n).toLocaleString("en-GB") : n.toFixed(n >= 10 ? 1 : 2);
  return `${u.before ?? ""}${num}${u.after ?? ""}`;
}

const miss = (ds: Dataset, id: ReelModelId) => fmtMiss(ds, fitOf(ds, id).heldOutError);
const trainMiss = (ds: Dataset, id: ReelModelId) => fmtMiss(ds, fitOf(ds, id).trainError);

/** Why this dataset's answer is the answer, in its own measured numbers. */
export function note(ds: Dataset): string {
  switch (ds.id) {
    case "alice":
      return `A straight rise with scatter round it. Thirty-two bends fit the practice sentences closer (${trainMiss(ds, "bends32")} off, against ${trainMiss(ds, "line")}) and missed hidden ones by more (${miss(ds, "bends32")}, against ${miss(ds, "line")} for a line): they bent to chase the scatter.`;
    case "rain":
      return `Oxford's rain barely follows the month: the scatter is the whole story. A line misses by ${miss(ds, "line")}, and no number of bends does meaningfully better.`;
    case "sun":
      return `Sunshine climbs to a summer peak and falls: one hump, two bends. A few bends draw it (${miss(ds, "bends4")}, against ${miss(ds, "line")} for a line); thirty-two do no better (${miss(ds, "bends32")}).`;
    case "frost":
      return `Frosty nights fall to none from June to September and climb again: a floor with a kink at each end. A few bends draw it (${miss(ds, "bends4")}, against ${miss(ds, "line")} for a line); thirty-two do no better (${miss(ds, "bends32")}).`;
    case "years":
    case "sunyears":
      if (ds.answer === "bends32")
        return `Five summers, five humps, two bends each. Four bends cannot draw them (${miss(ds, "bends4")}); thirty-two can (${miss(ds, "bends32")}).`;
      break;
  }
  return `The smallest network within 5% of the best hidden miss: ${MODELS[ds.answer].label.toLowerCase()}, at ${miss(ds, ds.answer)}.`;
}

/** What the player's own wrong pick did, measured. Empty for the right pick. */
export function pickLine(ds: Dataset, picked: ModelId, tolerance = 0.05): string {
  if (picked === ds.answer) return "";
  const yours = miss(ds, picked);
  const best = miss(ds, ds.answer);
  const name = MODELS[picked].label;
  if (MODEL_ORDER.indexOf(picked) < MODEL_ORDER.indexOf(ds.answer))
    return `${name} missed by ${yours}, against ${best}: more than 5% worse. This shape needs more bends.`;
  if (fitOf(ds, picked).heldOutError <= fitOf(ds, ds.answer).heldOutError * (1 + tolerance))
    return `${name} missed by ${yours}, against ${best}: within 5%, but it learns ${PARAMS[picked]} numbers to ${PARAMS[ds.answer]}. Same fit, so the smaller network wins.`;
  return `${name} missed by ${yours}, worse than ${best}: the extra bends chased the scatter in the practice dots.`;
}
