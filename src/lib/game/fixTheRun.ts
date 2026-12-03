/**
 * The rules of Fix the Run, as pure functions.
 *
 * Every round is one real training run of a small character model on Alice in
 * Wonderland. The player says what they would change, and is shown the real
 * run with exactly that change: same seed, same starting knobs, one setting
 * different. Right or wrong, they see what their choice actually does.
 */

/* ------------------------------------------------------------------ types -- */

export type RunKind = "small" | "healthy" | "big" | "memorise";

/** [step, practice loss, new-text loss]. */
export type CurvePoint = [number, number, number];

export type Words = {
  /** [start, end) of each word of 3+ letters that occurs in the book. */
  spans: [number, number][];
  real: number;
  total: number;
};

export type Run = {
  id: string;
  /** Dealt kind; null for runs only ever shown as a consequence. */
  kind: RunKind | null;
  seed: number;
  /** Position on this seed's learning-rate ladder, 0 (tiny) to 4 (huge). */
  rung: number;
  data: "full" | "slice";
  learningRate: number;
  trainChars: number;
  curve: CurvePoint[];
  /** What the model wrote at the end of the run, from a blank line. */
  text: string;
  words: Words;
  /** Spans of `text` found word for word (15+ characters) in its practice text. */
  copied: { spans: [number, number][]; chars: number };
};

/** Its bets on one next character: the five biggest, and the real one's. */
export type Bet = { top: [string, number][]; truth: number };

export type Checkpoint = {
  step: number;
  train: number;
  heldOut: number;
  text: string;
  words: Words;
  probes?: Bet[];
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
  reel: {
    seed: number;
    learningRate: number;
    steps: number;
    decayAt: number;
    curve: CurvePoint[];
    checkpoints: Checkpoint[];
    /** The position the reel shows its bets at: what it reads, and the real next character. */
    probe?: { seen: string; next: string };
  };
  runs: Run[];
};

/** What the player can change. */
export type Fix = "smaller" | "bigger" | "more" | "nothing";

export const FIXES: Record<Fix, { label: string; term: string }> = {
  smaller: { label: "Make each nudge smaller", term: "lower the learning rate" },
  bigger: { label: "Make each nudge bigger", term: "raise the learning rate" },
  more: { label: "Give it more text", term: "more training data" },
  nothing: { label: "Keep it as it is", term: "it is learning well" },
};

export const FIX_ORDER: Fix[] = ["smaller", "bigger", "more", "nothing"];

export const RIGHT_FIX: Record<RunKind, Fix> = {
  big: "smaller",
  small: "bigger",
  memorise: "more",
  healthy: "nothing",
};

/* --------------------------------------------------------------- reading -- */

export function finalOf(run: Run): CurvePoint {
  return run.curve[run.curve.length - 1];
}

/** The highest loss the run ever reached, after step 0. */
export function peakOf(run: Run): number {
  return Math.max(...run.curve.slice(1).map(([, t, h]) => Math.max(t, h)));
}

/** The step where new-text loss was lowest: where to have stopped. */
export function stopStep(run: Run): number {
  return run.curve.reduce((best, p) => (p[2] < best[2] ? p : best))[0];
}

/**
 * The cheat sheet, as rules a test can hold it to: every dealt run has to land
 * in its own kind.
 */
export function signature(run: Run, blind: number): RunKind {
  const [, train, heldOut] = finalOf(run);
  if (run.curve.slice(1, 4).some(([, t, h]) => t > blind && h > blind)) return "big";
  const lowest = Math.min(...run.curve.map(([, , h]) => h));
  if (train < heldOut - 1 && heldOut > lowest + 0.3) return "memorise";
  if (heldOut > blind - 1.1) return "small";
  return "healthy";
}

/** What was going on, in one line, for the reveal. */
export function diagnosis(run: Run): string {
  switch (run.kind) {
    case "big":
      return "Nudges far too big. The first few overshot so far that it ended worse than guessing blind, stuck repeating itself.";
    case "small":
      return "Nudges far too small. Thousands of steps, and it has barely started.";
    case "memorise":
      return `Memorising. It learned its short practice text by heart, and on new text it got worse after step ${stopStep(run).toLocaleString("en-GB")}.`;
    case "healthy":
      return "Healthy: a sharp drop early, then a gentle slope, both lines together. Keep it. Training longer would help a little.";
    default:
      return "";
  }
}

/** "as unsure as choosing between N characters": e to the loss. */
export function choosingAmong(loss: number): number {
  return Math.exp(loss);
}

/* ------------------------------------------------------------------ rules -- */

export const ROUND_SIZE = 4;
const POINTS = 100;

/** The runs the game deals: one of the four kinds, checked by the build. */
export function dealt(data: WriteData): Run[] {
  return data.runs.filter((r) => r.kind !== null);
}

/** What a choice really does: the real run with exactly that change. */
export function consequence(
  data: WriteData,
  run: Run,
  fix: Fix,
): { run: Run | null; note: string } {
  const find = (rung: number, set: Run["data"]) =>
    data.runs.find((r) => r.seed === run.seed && r.rung === rung && r.data === set) ?? null;
  switch (fix) {
    case "nothing":
      return { run, note: "" };
    case "smaller":
      return { run: find(run.rung - 1, run.data), note: "There is no smaller rung to show." };
    case "bigger":
      return { run: find(run.rung + 1, run.data), note: "There is no bigger rung to show." };
    case "more":
      return run.data === "slice"
        ? { run: find(run.rung, "full"), note: "" }
        : { run: null, note: "It already learns from the whole book. There is no more text to give it." };
  }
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
 * Four rounds. Each picks a kind at random (so kinds can repeat and the last
 * round is never free by elimination), at most twice each, then a run of
 * that kind not dealt yet.
 */
export function start(data: WriteData, rolls: number[]): FixScene {
  const pool = dealt(data);
  const kinds: RunKind[] = ["big", "small", "memorise", "healthy"];
  const rounds: Run[] = [];
  for (let i = 0; rounds.length < ROUND_SIZE && i < 40; i++) {
    const kindRoll = rolls[(2 * i) % Math.max(rolls.length, 1)] ?? 0;
    const kind = kinds[Math.floor(kindRoll * kinds.length) % kinds.length];
    const left = pool.filter((r) => r.kind === kind && !rounds.includes(r));
    if (left.length === 0 || rounds.filter((r) => r.kind === kind).length >= 2) continue;
    const runRoll = rolls[(2 * i + 1) % Math.max(rolls.length, 1)] ?? 0;
    rounds.push(left[Math.floor(runRoll * left.length) % left.length]);
  }
  return { ...newScene(), rounds };
}

export function current(scene: FixScene): Run | undefined {
  return scene.rounds[scene.at];
}

export function pick(scene: FixScene, fix: Fix): FixScene {
  const run = current(scene);
  if (!run || scene.done || scene.picked !== null) return scene;
  const ok = run.kind !== null && fix === RIGHT_FIX[run.kind];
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

/* ----------------------------------------------------------- cheat sheet -- */

/** The four shapes, worded to match `signature`, which the tests hold to the data. */
export const CHEAT_SHEET: { kind: RunKind; shape: string; fix: string }[] = [
  {
    kind: "big",
    shape: "Jumps above the dashed line within the first few hundred steps",
    fix: "Nudges too big. Lower the learning rate.",
  },
  {
    kind: "small",
    shape: "Barely bends, still high at the end",
    fix: "Nudges too small. Raise the learning rate.",
  },
  {
    kind: "memorise",
    shape: "Its own pages keep improving, pages it never saw turn back up",
    fix: "Memorising. Give it more data, or stop where the pink line was lowest.",
  },
  {
    kind: "healthy",
    shape: "Sharp drop early, then a gentle slope, both lines together",
    fix: "Healthy. Keep it.",
  },
];

/** "1 of 7": e to the loss, or the plain truth when it is past guessing blind. */
export function amongText(loss: number, blind: number): string {
  if (loss > blind + 0.05) return "worse than guessing blind";
  const n = Math.exp(loss);
  return `picking 1 of ${n < 3 ? n.toFixed(1) : Math.round(n)}`;
}
