/**
 * Spot the Shift: chapter 12's game. A pretrained model and the same model
 * after chat training, compared three ways, all measured in this site's
 * build (data/scripts/build-chat.mjs):
 *
 *   weights   how far chat training moved the weights
 *   shift     how often the chat model's words were the base model's own
 *             first choice (after Lin et al. 2023)
 *   stop      the chance each model gives "end of turn" once an answer is done
 */

export type Condition = "base-raw" | "base-template" | "chat-template";

export type ChatData = {
  recipe: {
    source: string;
    pretrainTokens: number;
    sftExamples: number;
    sftEpochs: number;
    dpoPairs: number;
    dpoEpochs: number;
    online: string;
  };
  models: { base: string; chat: string; onnx: string[]; dtype: string };
  config: { layers: number; width: number; heads: number; kvHeads: number; vocab: number; context: number };
  requests: { source: string; categories: string[]; per: number; maxLong: number };
  weights: {
    numbers: number;
    unchanged: number;
    relative: number;
    byKind: { kind: string; numbers: number; relative: number }[];
    byLayer: { layer: number; relative: number }[];
  };
  shift: {
    answers: number;
    finished: number;
    tokens: number;
    meanTokens: number;
    unshifted: number;
    marginal: number;
    shifted: number;
    byPos: { from: number; to: number | null; tokens: number; unshifted: number; shifted: number }[];
    /** The same measure with the Instruct model's default repetition penalty switched on. */
    withPenalty: { penalty: number; tokens: number; unshifted: number; marginal: number; shifted: number };
    openers: { shifted: number; asAn: number };
    topShifted: [string, number][];
  };
  ends: {
    answers: number;
    chat: { median: number; min: number };
    base: { median: number; max: number };
    baseAny: { median: number; max: number };
    baseNext: [string, number][];
  };
  template: { condition: Condition; runs: number; stopped: number; meanTokens: number }[];
  echoes: { runs: number; echoed: number; line: string };
  example: {
    index: number;
    instruction: string;
    templateText: string;
    category: string;
    pieces: string[];
    baseRank: number[];
    baseTop: string[];
    endBase: number;
    endBaseAny: number;
    baseNext: string;
    endChat: number;
    baseTemplate: string;
    baseTemplateStopped: boolean;
    baseTemplateTokens: number;
    baseRaw: string;
    baseRawStopped: boolean;
  };
  /** Every request's three runs, kept in the file for checking; the page does not ship them. */
  samples: unknown[];
};

/** Lin et al.'s three kinds of token, by the base model's rank of the chat model's pick. */
export type Kind = "unshifted" | "marginal" | "shifted";
export const kindOf = (rank: number): Kind => (rank === 0 ? "unshifted" : rank < 3 ? "marginal" : "shifted");

export const KIND_WORDS: Record<Kind, string> = {
  unshifted: "the base model's first choice too",
  marginal: "its second or third choice",
  shifted: "further down its list",
};

const fmtN = (n: number) => n.toLocaleString("en-GB");

/** Each mission's question and its lesson. Numbers in the questions come from the data. */
export const MISSIONS = [
  {
    id: "weights",
    goal: (d: ChatData) =>
      `Chat training: over ${fmtN(d.recipe.sftExamples / 1e6)} million example answers, then a lean toward the answers judged better. Add up every change to its weights: how big is that, next to the weights themselves?`,
    rule: "Almost every number moved, each by a little: together, a nudge on top of pretraining.",
  },
  {
    id: "shift",
    goal: (d: ChatData) =>
      `The chat model answered ${d.shift.answers} real requests. At each token, was its pick the base model's first choice too? How often?`,
    rule: "Most of what the chat model wrote, the base model would have written too. The changes bunch at the start of an answer, where its tone is set.",
  },
  {
    id: "stop",
    goal: () =>
      "The chat model has just finished an answer and ends its turn with a marker. Shown the same words, what chance does the base model give that marker?",
    rule: "Ending a turn with the marker is learned in chat training. The base model has the marker in its vocabulary but almost never picks it.",
  },
] as const;

export type MissionId = (typeof MISSIONS)[number]["id"];

export const WEIGHT_OPTIONS = [
  { id: "tiny", label: "About 0.04%: hardly at all", share: 0.0004 },
  { id: "few", label: "About 4%: a nudge", share: 0.04 },
  { id: "lots", label: "About 40%: a rebuild", share: 0.4 },
] as const;

export const SHIFT_OPTIONS = [
  { id: "half", label: "About half of its tokens", share: 0.5 },
  { id: "threeQuarters", label: "About 3 in 4 tokens", share: 0.75 },
  { id: "nine", label: "About 9 in 10 tokens", share: 0.9 },
] as const;

export const STOP_OPTIONS = [
  { id: "most", label: "Most of the chance, as the chat model does" },
  { id: "some", label: "Some: around 1 in 10" },
  { id: "none", label: "Almost none: under 1 in 100" },
] as const;

/** The option closest on a log scale. */
const nearestLog = (v: number, xs: readonly { share: number }[]) => {
  const d = xs.map((o) => Math.abs(Math.log(v / o.share)));
  return d.indexOf(Math.min(...d));
};

/** The index of each mission's right option, decided by the data. */
export function correctChoice(d: ChatData, mission: number): number {
  switch (MISSIONS[mission].id) {
    case "weights":
      return nearestLog(d.weights.relative, WEIGHT_OPTIONS);
    case "shift": {
      const dist = SHIFT_OPTIONS.map((o) => Math.abs(d.shift.unshifted - o.share));
      return dist.indexOf(Math.min(...dist));
    }
    case "stop": {
      const p = d.ends.base.median;
      return p >= 0.5 ? 0 : p >= 0.01 ? 1 : 2;
    }
  }
}

export function optionsOf(mission: number): readonly { id: string; label: string }[] {
  const id = MISSIONS[mission].id;
  return id === "weights" ? WEIGHT_OPTIONS : id === "shift" ? SHIFT_OPTIONS : STOP_OPTIONS;
}

/** A share as a percentage, with as many decimals as a small one needs. */
export function percent(x: number): string {
  if (!Number.isFinite(x) || x < 0) return "–";
  const p = 100 * x;
  if (p === 0) return "0%";
  if (Number(p.toFixed(2)) < 0.01) return "under 0.01%";
  if (Number(p.toFixed(2)) < 1) return `${p.toFixed(2)}%`;
  if (Number(p.toFixed(1)) < 10) return `${p.toFixed(1)}%`;
  return `${Math.round(p)}%`;
}

/** A very small chance as "about 1 in N", for chances too small for a percentage. */
export function oneIn(x: number): string {
  if (!(x > 0)) return "none";
  const n = 1 / x;
  const mag = 10 ** Math.floor(Math.log10(n));
  const lead = Math.round(n / mag);
  const big = lead * mag;
  if (big >= 1e9) return `about 1 in ${fmtN(Math.round(big / 1e9))} billion`;
  if (big >= 1e6) return `about 1 in ${fmtN(Math.round(big / 1e6))} million`;
  return `about 1 in ${fmtN(big)}`;
}

/** The share of tokens further down the base model's list, after each answer's first few. */
export function afterStart(d: ChatData): number {
  const rest = d.shift.byPos.slice(1);
  const n = rest.reduce((a, b) => a + b.tokens, 0);
  return rest.reduce((a, b) => a + b.shifted * b.tokens, 0) / n;
}

/* ----------------------------------------------------------- wording -- */

const fmt = (n: number) => n.toLocaleString("en-GB");
/** A big count in words: 18 trillion, 1 million. */
export function words(n: number): string {
  if (n >= 1e12) return `${fmt(n / 1e12)} trillion`;
  if (n >= 1e9) return `${fmt(n / 1e9)} billion`;
  if (n >= 1e6) return `${fmt(n / 1e6)} million`;
  return fmt(n);
}

/** The first `n` characters, cut at a word, with an ellipsis if cut. */
export function clip(t: string, n: number): string {
  const s = t.trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > n / 2 ? space : n).trimEnd()} …`;
}

/** A token as a reader sees it: special tokens named, a leading space shown as ␣, a line break as ↵. */
export function showToken(t: string): string {
  if (t === "<|endoftext|>") return "(end of text)";
  if (t === "<|im_end|>") return "(end of turn)";
  return t.replace(/^ /, "␣").replace(/\n/g, "↵");
}

/** The template text split into ordinary text and the special markers. */
export function markers(t: string): { text: string; special: boolean }[] {
  return t
    .split(/(<\|[a-z_]+\|>)/)
    .filter(Boolean)
    .map((text) => ({ text, special: /^<\|[a-z_]+\|>$/.test(text) }));
}

/* ----------------------------------------------------------------- scene -- */

export type ShiftScene = {
  mission: number;
  picked: number | null;
  passed: boolean;
  done: boolean;
  score: number;
  /** Mission 2's answer: the token the player has tapped to inspect. */
  inspect: number | null;
};

export function newScene(): ShiftScene {
  return { mission: 0, picked: null, passed: false, done: false, score: 0, inspect: null };
}

export function pick(d: ChatData, s: ShiftScene, choice: number): ShiftScene {
  if (s.done || s.picked !== null) return s;
  if (!Number.isInteger(choice) || choice < 0 || choice >= optionsOf(s.mission).length) return s;
  const right = choice === correctChoice(d, s.mission);
  return { ...s, picked: choice, passed: true, score: s.score + (right ? 100 : 0) };
}

/** After the reveal of mission 2, tap a token to see what the base model would have written there. */
export function inspect(d: ChatData, s: ShiftScene, i: number | null): ShiftScene {
  if (MISSIONS[s.mission]?.id !== "shift" || s.picked === null) return s;
  if (i !== null && (i < 0 || i >= d.example.pieces.length)) return s;
  return { ...s, inspect: i === s.inspect ? null : i };
}

export const pickedRight = (d: ChatData, s: ShiftScene) => s.picked !== null && s.picked === correctChoice(d, s.mission);

export function nextMission(s: ShiftScene): ShiftScene {
  if (!s.passed || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { ...s, mission, picked: null, passed: false, inspect: null };
}

export const pointsOf = (s: ShiftScene) => s.score;
