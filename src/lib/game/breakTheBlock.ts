/**
 * The rules of Break the Block, as pure functions.
 *
 * Every number is a real measurement from data/scripts/build-transformer.mjs:
 * a small GPT trained on nine tenths of Alice at eight window lengths and
 * with each part of its block taken out, three seeds each, scored on the
 * same 2,000 held-back letters as chapter 9's net; and the memory a model
 * keeps per token, from published configs.
 */

export type Part = "pos" | "attn" | "mlp" | "residual" | "norm";

type Scored = { heldOut: number; practice: number; perSeed: number[] };

export type BlockData = {
  corpus: { title: string; characters: number; train: number; alphabet: number };
  evalPositions: number;
  model: { d: number; heads: number; layers: number; mlp: number; steps: number; tokensPerStep: number; rate: number; seeds: number };
  blind: number;
  windows: (Scored & { window: number; params: number; scores: number })[];
  net: { back: number; heldOut: number; practice: number; params: number }[];
  main: number;
  parts: (Scored & { off: Part | null; params: number })[];
  curve: [number, number][];
  habits: { self: number; previous: number; wordStart: number; sameChar: number; afterSame: number }[][];
  passage: { text: string; next: string; bets: [string, number][]; att: number[][][][] };
  kv: {
    model: string;
    layers: number;
    kvHeads: number;
    queryHeads?: number;
    headDim: number;
    context: number;
    weights: number;
    source: string;
    bytesPerToken: number;
    bytesFull: number;
  }[];
};

export type MissionId = "window" | "parts" | "memory";

export type Mission = { id: MissionId; goal: string; rule: string };

/**
 * Within this many nats of the best window counts as "as good": about the
 * spread between three seeds of the same window, so a smaller gap is noise.
 */
export const CLOSE = 0.05;

/** How many windows the player may measure before keeping one. */
export const MAX_TESTS = 3;

/** Surprise in nats as the typical chance given to the real next letter. */
export const chance = (nats: number) => Math.exp(-nats);

export const MISSIONS: Mission[] = [
  {
    id: "window",
    goal: "Every extra letter it can see is more work for attention, on every letter it writes. Measure up to three windows on new pages, then keep the shortest that does as well as the best.",
    rule: "A longer window pays only if what helps is far away. Measure two or three lengths on your own task and keep the shortest that scores as well.",
  },
  {
    id: "parts",
    goal: "A block is attention, then a small net, each added back onto the running numbers. Take one part out and retrain. Which costs the most on new pages?",
    rule: "Skips let each part add a small change to the running numbers, and let the error signal reach the first block on the way back (chapter 2). Without them even two blocks train badly.",
  },
  {
    id: "memory",
    goal: "While it writes, a model keeps every earlier token's keys and values so it need not recompute them. Llama 3.1 70B, one conversation filling its 128k-token window: how much memory is that?",
    rule: "Memory per conversation grows with every token of context, on top of the weights. Long contexts cost GPU memory, not only money.",
  },
];

/** The ablation options the player picks between: attention is shown, never offered. */
export const PART_OPTIONS: { id: Part; label: string }[] = [
  { id: "pos", label: "The position numbers: it no longer knows the order" },
  { id: "mlp", label: "The small net that thinks about each position alone" },
  { id: "residual", label: "The skips: each part replaces the numbers instead of adding to them" },
];

export const MEMORY_OPTIONS = [
  { id: "4", label: "About 4 GB", gb: 4 },
  { id: "40", label: "About 40 GB", gb: 40 },
  { id: "400", label: "About 400 GB", gb: 400 },
] as const;

export const PART_NAMES: Record<Part, string> = {
  pos: "position numbers",
  attn: "attention",
  mlp: "small net (MLP)",
  residual: "skips",
  norm: "layernorms",
};

const best = (d: BlockData) => Math.min(...d.windows.map((w) => w.heldOut));

/** Whether a window scores as well as the best one, within the seeds' noise. */
export const asGood = (d: BlockData, i: number) => d.windows[i].heldOut <= best(d) + CLOSE;

/** The smallest window that scores as well as the best. */
export function targetWindow(d: BlockData): number {
  return d.windows.findIndex((_, i) => asGood(d, i));
}

/**
 * Mission 1: the kept window must score as well as the best, and no shorter
 * window the player measured may have done so too.
 */
export function passesWindow(d: BlockData, kept: number, tested: number[] = []): boolean {
  return asGood(d, kept) && !tested.some((i) => i < kept && asGood(d, i));
}

export function windowHint(d: BlockData, kept: number, tested: number[] = []): string {
  const t = targetWindow(d);
  const shorter = tested.filter((i) => i < kept && asGood(d, i));
  if (shorter.length) return `You measured ${d.windows[shorter[0]].window} letters doing as well, for less work.`;
  if (kept < t) return "That window sees too little: a longer one did clearly better.";
  return "Reading that far made it worse. With this small, fixed training budget, the longest windows trained worse.";
}

const partOf = (d: BlockData, off: Part | null) => d.parts.find((p) => p.off === off)!;

/** How much worse, in nats on new pages, the block is with this part out. */
export const partCost = (d: BlockData, off: Part) => partOf(d, off).heldOut - partOf(d, null).heldOut;

/** The memory a model's keys and values take with its whole window full, in GB (10⁹ bytes). */
export const memoryGB = (d: BlockData, model: string) => d.kv.find((k) => k.model === model)!.bytesFull / 1e9;

export const BIG_MODEL = "Llama 3.1 70B";

/** The index of the right option of a pick mission, decided by the data. */
export function correctChoice(d: BlockData, mission: number): number {
  switch (MISSIONS[mission].id) {
    case "parts": {
      const costs = PART_OPTIONS.map((o) => partCost(d, o.id));
      return costs.indexOf(Math.max(...costs));
    }
    case "memory": {
      const gb = memoryGB(d, BIG_MODEL);
      const dist = MEMORY_OPTIONS.map((o) => Math.abs(Math.log(gb / o.gb)));
      return dist.indexOf(Math.min(...dist));
    }
    default:
      return -1;
  }
}

/* ----------------------------------------------------------------- scene -- */

export type BlockScene = {
  mission: number;
  value: number;
  /** Windows measured so far in mission 1, in the order tested. */
  tested: number[];
  locked: number | null;
  passed: boolean;
  tries: number;
  done: boolean;
  picked: number | null;
  score: number;
};

export function newScene(): BlockScene {
  return { mission: 0, value: 0, tested: [], locked: null, passed: false, tries: 0, done: false, picked: null, score: 0 };
}

const isSlider = (s: BlockScene) => MISSIONS[s.mission]?.id === "window";

export function set(d: BlockData, s: BlockScene, i: number): BlockScene {
  if (s.done || !isSlider(s)) return s;
  const v = Math.max(0, Math.min(d.windows.length - 1, Math.round(i)));
  if (v === s.value) return s;
  return { ...s, value: v, tries: s.tries + 1 };
}

/** Measures the slider's window on new pages, up to MAX_TESTS different ones. */
export function measure(s: BlockScene): BlockScene {
  if (s.done || !isSlider(s) || s.locked !== null) return s;
  if (s.tested.includes(s.value) || s.tested.length >= MAX_TESTS) return s;
  return { ...s, tested: [...s.tested, s.value] };
}

/** Keeps a measured window: the choice, final, and only now the whole sweep. */
export function lock(d: BlockData, s: BlockScene, i: number = s.value): BlockScene {
  if (s.done || !isSlider(s) || s.locked !== null || !s.tested.includes(i)) return s;
  return { ...s, locked: i, value: i, passed: true, score: s.score + (passesWindow(d, i, s.tested) ? 100 : 0) };
}

export function pick(d: BlockData, s: BlockScene, choice: number): BlockScene {
  if (s.done || isSlider(s) || s.picked !== null) return s;
  if (choice < 0 || choice > 2) return s;
  const right = choice === correctChoice(d, s.mission);
  return { ...s, picked: choice, tries: 1, passed: true, score: s.score + (right ? 100 : 0) };
}

export function lockedRight(d: BlockData, s: BlockScene): boolean {
  if (isSlider(s)) return s.locked !== null && passesWindow(d, s.locked, s.tested);
  return s.picked !== null && s.picked === correctChoice(d, s.mission);
}

export function nextMission(s: BlockScene): BlockScene {
  if (!s.passed || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { ...s, mission, value: 0, tested: [], locked: null, passed: false, tries: 0, picked: null };
}

export const pointsOf = (s: BlockScene) => s.score;
