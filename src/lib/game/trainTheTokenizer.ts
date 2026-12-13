/**
 * The rules of Train the Tokenizer, as pure functions.
 *
 * Every number is a real measurement from data/scripts/build-tokenizer.mjs:
 * a byte-level BPE tokenizer trained on the first nine tenths of Alice, then
 * run on the last tenth and on chapter XII in English, French and German, and
 * the same chapters counted with o200k_base (GPT-4o).
 */

type Chapter = { per100: number; tokens: number };
export type Lang = "en" | "fr" | "de";

export type Stop = {
  merges: number;
  vocab: number;
  /** Tokens per 100 characters on the pages it trained on. */
  trained: number;
  /** Tokens per 100 characters on new pages. */
  fresh: number;
  /** Learned tokens seen fewer than `rareBelow` times in the training text. */
  rare: number;
  /** Of those, the ones that were common when merged: later merges swallowed them. */
  swallowed: number;
  /** Learned tokens never used at all once every merge is applied. */
  unused: number;
  /** How often the pair glued by this stop's last merge occurred; null at 0. */
  lastPair: number | null;
  swallowedBy: { token: string; whenMerged: number; now: number; inside: string | null }[];
  chapter: Record<Lang, Chapter>;
  charsPerToken: number;
};

export type TokenizerData = {
  corpus: { title: string; characters: number; train: number; fresh: number; chapter: Record<Lang, number> };
  preTokens: number;
  rareBelow: number;
  stops: Stop[];
  maxMerges: number;
  firstMerges: { a: string; b: string; n: number }[];
  longest: { id: number; token: string }[];
  reel: { sentence: string; frames: { merges: number; tokens: string[] }[] };
  o200k: {
    vocab: number;
    chapter: Record<Lang, { chars: number; words: number; tokens: number; per100: number }>;
    numbers: { n: string; pieces: string[] }[];
    formats: { n: string; pieces: string[] }[];
    inSentence: { n: string; pieces: string[] }[];
    words: { word: string; pieces: string[]; o200k: string[] }[];
  };
};

export type MissionId = "merges" | "language" | "format";

export type Mission = { id: MissionId; goal: string; rule: string };

export const MISSIONS: Mission[] = [
  {
    id: "merges",
    goal: "Each merge glues the commonest pair left, so later merges glue rarer ones. Find the most merges before half the learned tokens are rare: seen under 10 times.",
    rule: "A model learns each token's numbers from where it appears, so a rare token is barely trained. Some were common once, until a later merge swallowed them: \"lice\" hides inside \"Alice\".",
  },
  {
    id: "language",
    goal: "The tokenizer from mission 1 learned English. Chapter 12 in French tells the same story. How many tokens does it cost, next to English?",
    rule: "A tokenizer is cheapest on the language it was trained on. Count your own languages before you budget.",
  },
  {
    id: "format",
    goal: "GPT-4o's tokenizer reads numbers in chunks of up to three digits. Which way of writing 1234567 gives it chunks that line up with place value?",
    rule: "Commas cut the number into thousands before the tokenizer chunks it. On GPT-3.5 and GPT-4 that made sums much more accurate, and the gap shrank on the bigger model (Singh and Strouse, 2024). For sums that matter, still use a tool.",
  },
];

/** Mission 2 measures the tokenizer that mission 1 settles on. */
export const ROUND_MERGES = 1000;

export const CHOICES = {
  language: [
    { id: "same", label: "About the same as English" },
    { id: "half", label: "About one and a half times as many" },
    { id: "twice", label: "About twice as many" },
  ],
  format: [
    { id: "1234567", label: "Digits only: 1234567" },
    { id: "1234567.0", label: "With a decimal point: 1234567.0" },
    { id: "1,234,567", label: "With commas: 1,234,567" },
  ],
} as const;

export const rareShare = (s: Stop) => (s.merges === 0 ? 0 : s.rare / s.merges);

/** Mission 1: the most merges with under half the learned tokens rare. */
export function passes(d: TokenizerData, stop: number): boolean {
  const ok = d.stops.flatMap((s, i) => (rareShare(s) < 0.5 ? [i] : []));
  return stop === ok.at(-1);
}

export function hint(d: TokenizerData, stop: number): string {
  const target = d.stops.findIndex((_, i) => passes(d, i));
  if (stop < target) return "Under half are rare there: more merges were still affordable.";
  return "Most learned tokens are rare there: the pages are too few to teach them all.";
}

/** How many times English's tokens the same chapter costs in another language. */
export function ratio(d: TokenizerData, lang: Lang, by: "ours" | "o200k"): number {
  if (by === "o200k") return d.o200k.chapter[lang].tokens / d.o200k.chapter.en.tokens;
  const s = d.stops.find((x) => x.merges === ROUND_MERGES)!;
  return s.chapter[lang].tokens / s.chapter.en.tokens;
}

/** The same, per character: the tokenizer's own penalty, with the translation's length taken out. */
export function perChar(d: TokenizerData, lang: Lang, by: "ours" | "o200k"): number {
  if (by === "o200k") return d.o200k.chapter[lang].per100 / d.o200k.chapter.en.per100;
  const s = d.stops.find((x) => x.merges === ROUND_MERGES)!;
  return s.chapter[lang].per100 / s.chapter.en.per100;
}

/** Whether a number's chunks after the first are all three digits: grouped by thousands. */
export const byThousands = (pieces: string[]) => {
  const digits = pieces.filter((p) => /^\d+$/.test(p));
  return digits.length > 1 && digits.slice(1).every((p) => p.length === 3) && pieces.every((p) => /^[\d,]+$/.test(p));
};

/** The index of the right option of a pick mission, decided by the data. */
export function correctChoice(d: TokenizerData, mission: number): number {
  switch (MISSIONS[mission].id) {
    case "language": {
      const r = ratio(d, "fr", "ours");
      const id = r < 1.25 ? "same" : r < 1.75 ? "half" : "twice";
      return CHOICES.language.findIndex((c) => c.id === id);
    }
    case "format":
      return CHOICES.format.findIndex((c) => byThousands(d.o200k.formats.find((f) => f.n === c.id)!.pieces));
    default:
      return -1;
  }
}

/* ----------------------------------------------------------------- scene -- */

export type TokenizerScene = {
  mission: number;
  value: number;
  locked: number | null;
  passed: boolean;
  tries: number;
  done: boolean;
  picked: number | null;
  score: number;
};

export function newScene(): TokenizerScene {
  return { mission: 0, value: 0, locked: null, passed: false, tries: 0, done: false, picked: null, score: 0 };
}

const isSlider = (s: TokenizerScene) => MISSIONS[s.mission]?.id === "merges";

export function set(d: TokenizerData, s: TokenizerScene, stop: number): TokenizerScene {
  if (s.done || !isSlider(s)) return s;
  const v = Math.max(0, Math.min(d.stops.length - 1, Math.round(stop)));
  if (v === s.value) return s;
  return { ...s, value: v, tries: s.tries + 1 };
}

/** Commits the slider: only now is the rare count shown. Once only. */
export function lock(d: TokenizerData, s: TokenizerScene): TokenizerScene {
  if (s.done || !isSlider(s) || s.locked !== null || s.tries === 0) return s;
  return { ...s, locked: s.value, passed: true, score: s.score + (passes(d, s.value) ? 100 : 0) };
}

export function pick(d: TokenizerData, s: TokenizerScene, choice: number): TokenizerScene {
  if (s.done || isSlider(s) || s.picked !== null) return s;
  if (choice < 0 || choice > 2) return s;
  const right = choice === correctChoice(d, s.mission);
  return { ...s, picked: choice, tries: 1, passed: true, score: s.score + (right ? 100 : 0) };
}

export function lockedRight(d: TokenizerData, s: TokenizerScene): boolean {
  if (isSlider(s)) return s.locked !== null && passes(d, s.locked);
  return s.picked !== null && s.picked === correctChoice(d, s.mission);
}

export function nextMission(s: TokenizerScene): TokenizerScene {
  if (!s.passed || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { ...s, mission, value: 0, locked: null, passed: false, tries: 0, picked: null };
}

export const pointsOf = (s: TokenizerScene) => s.score;
