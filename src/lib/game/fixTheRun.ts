/**
 * The rules of Fix the Run, as pure functions.
 *
 * Every round is one real training run of a small character model on Alice in
 * Wonderland. The player says what they would change, and the answer is shown
 * by a second real run that changed exactly that: same seed, same starting
 * knobs, one setting different.
 */

/* ------------------------------------------------------------------ types -- */

export type RunKind = "small" | "healthy" | "big" | "memorise";

/** [step, practice loss, unseen loss]. */
export type CurvePoint = [number, number, number];

export type Run = {
  id: string;
  kind: RunKind;
  learningRate: number;
  seed: number;
  trainChars: number;
  curve: CurvePoint[];
  /** What the model wrote at the end of the run, from a blank line. */
  text: string;
};

export type Checkpoint = {
  step: number;
  train: number;
  heldOut: number;
  text: string;
};

export type WriteData = {
  corpus: {
    title: string;
    author: string;
    url: string;
    licence: string;
    chars: number;
    trainChars: number;
    heldOutChars: number;
    alphabet: string;
  };
  model: {
    context: number;
    embed: number;
    hidden: number;
    params: number;
    batch: number;
    steps: number;
    every: number;
    evalPositions: number;
    optimiser: string;
    reference: string;
  };
  blind: number;
  reel: { run: string; checkpoints: Checkpoint[] };
  runs: Run[];
};

/** What the player can change. */
export type Fix = "smaller" | "bigger" | "more" | "nothing";

export const FIXES: Record<Fix, { label: string; term: string }> = {
  smaller: { label: "Take smaller steps", term: "lower the learning rate" },
  bigger: { label: "Take bigger steps", term: "raise the learning rate" },
  more: { label: "Give it more text", term: "more training data" },
  nothing: { label: "Leave it alone", term: "it is learning well" },
};

export const FIX_ORDER: Fix[] = ["smaller", "bigger", "more", "nothing"];

export const RIGHT_FIX: Record<RunKind, Fix> = {
  big: "smaller",
  small: "bigger",
  memorise: "more",
  healthy: "nothing",
};

/** What went wrong, in one line, for the reveal. */
export const DIAGNOSIS: Record<RunKind, string> = {
  big: "Steps too big. Every nudge overshot, and it ended up worse than guessing blind.",
  small: "Steps too small. Four thousand nudges, and it is still crawling downhill.",
  memorise:
    "Memorising. It learned its short practice text by heart, so new text got harder, not easier.",
  healthy:
    "Nothing wrong. Both lines fell fast and together, so it is learning, not memorising.",
};

/* ------------------------------------------------------------------ rules -- */

export const ROUND_SIZE = 4;
const POINTS = 100;

/** The healthy run that started from the same knobs: the run with the fix. */
export function fixedRunFor(data: WriteData, run: Run): Run | undefined {
  if (run.kind === "healthy") return run;
  return data.runs.find((r) => r.kind === "healthy" && r.seed === run.seed);
}

export function finalOf(run: Run): CurvePoint {
  return run.curve[run.curve.length - 1];
}

/** The highest loss the run ever reached, after step 0. */
export function peakOf(run: Run): number {
  return Math.max(...run.curve.slice(1).map(([, t, h]) => Math.max(t, h)));
}

export function shuffledBy<T>(items: readonly T[], rolls: number[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor((rolls[i] ?? 0) * (i + 1)));
    const swap = out[i];
    out[i] = out[j];
    out[j] = swap;
  }
  return out;
}

/* ----------------------------------------------------------------- scene -- */

export type FixScene = {
  rounds: Run[];
  at: number;
  picked: Fix | null;
  score: number;
  right: number;
  streak: number;
  bestStreak: number;
  done: boolean;
};

export function newScene(): FixScene {
  return {
    rounds: [],
    at: 0,
    picked: null,
    score: 0,
    right: 0,
    streak: 0,
    bestStreak: 0,
    done: false,
  };
}

/**
 * One run of each kind, in a shuffled order, so every game covers all four
 * answers and no answer is free by elimination until the last round. Only
 * runs whose fixed twin exists are dealt.
 */
export function start(data: WriteData, rolls: number[]): FixScene {
  const kinds = shuffledBy<RunKind>(
    ["big", "small", "memorise", "healthy"],
    rolls.slice(0, 4),
  );
  const rounds: Run[] = [];
  kinds.forEach((kind, i) => {
    const pool = data.runs.filter(
      (r) => r.kind === kind && fixedRunFor(data, r) !== undefined,
    );
    if (pool.length === 0) return;
    const roll = rolls[4 + i] ?? 0;
    rounds.push(pool[Math.min(pool.length - 1, Math.floor(roll * pool.length))]);
  });
  return { ...newScene(), rounds: rounds.slice(0, ROUND_SIZE) };
}

export function current(scene: FixScene): Run | undefined {
  return scene.rounds[scene.at];
}

export function pick(scene: FixScene, fix: Fix): FixScene {
  const run = current(scene);
  if (!run || scene.done || scene.picked !== null) return scene;
  const ok = fix === RIGHT_FIX[run.kind];
  const streak = ok ? scene.streak + 1 : 0;
  return {
    ...scene,
    picked: fix,
    score: scene.score + (ok ? POINTS : 0),
    right: scene.right + (ok ? 1 : 0),
    streak,
    bestStreak: Math.max(scene.bestStreak, streak),
  };
}

export function next(scene: FixScene): FixScene {
  if (scene.picked === null) return scene;
  const at = scene.at + 1;
  if (at >= scene.rounds.length) return { ...scene, done: true };
  return { ...scene, at, picked: null };
}

/** "as unsure as choosing between N characters": e to the loss. */
export function choosingAmong(loss: number): number {
  return Math.exp(loss);
}
