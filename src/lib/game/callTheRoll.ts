/**
 * Call the Roll: chapter 13's game. One real chat model, Qwen2.5-0.5B-Instruct,
 * asked the same questions again and again at different sampling settings,
 * every draw made with a seeded generator in this site's build
 * (data/scripts/build-sampling.mjs):
 *
 *   capital   temperature 0 always takes the top token: is that the right answer?
 *   number    a "random" number at the model's own default settings
 *   story     a story at temperature 1.5, with top-p 0.9 on top
 */

export type SettingId = "t0" | "t07" | "t1" | "t15" | "t1p9" | "t15p9" | "defaults";

export type Setting = { id: SettingId; temperature: number; topP: number; topK: number };

export type FirstToken = {
  templateText: string;
  /** The top tokens at temperature 1, with their chances. */
  top: [string, number][];
  temps: { temperature: number; top: number; nucleus: number; nucleusMass: number; cover99: number; chances: number[] }[];
  /** How many tokens the model's defaults keep at this point. */
  defaultsKeep: number;
};

export type ShortResult = {
  setting: SettingId;
  runs: number;
  stopped: number;
  /** Answers grouped word for word, most common first; the page ships only the first few. */
  answers: [string, number][];
  /** How many different answers, word for word. */
  distinct: number;
  tally: Record<string, number>;
  firstFive: string[];
};

export type Short = { id: "capital" | "number" | "cat"; question: string; maxTokens: number; first: FirstToken; results: ShortResult[] };

export type StoryResult = {
  setting: SettingId;
  runs: number;
  tokens: number;
  stopped: number;
  withLongShot: number;
  longShotsPer100: number;
  otherScript: number;
  /** Runs that end in a loop: a phrase of 2 or more tokens repeated 3 or more times at the end (Holtzman et al.). */
  loops: number;
  distinct: number;
  keptMedian: number;
  keptOne: number;
  keptFirst10: number;
  keptAfter50: number;
  ownMedian: number;
  texts: { seed: number; stopped: boolean; text: string; longShots: number; firstLongShot: number }[];
};

export type SamplingData = {
  holtzman: {
    source: string;
    model: string;
    passages: number;
    maxTokens: number;
    repetition: { human: number; greedy: number; beam16: number; pure: number; nucleus95: number };
  };
  model: string;
  onnx: string;
  dtype: string;
  /** Scores per step (the size of the output layer). */
  vocab: number;
  /** Of those, real tokens; the rest are padding. */
  realTokens: number;
  defaults: { temperature: number; topK: number; topP: number; repetitionPenalty: number };
  settings: Setting[];
  order: string;
  rng: string;
  runs: number;
  storyRuns: number;
  storyMax: number;
  longShot: number;
  loop: { min: number; times: number };
  short: Short[];
  again: Record<string, { seed: number; first: string; second: string; same: boolean }>;
  story: { question: string; first: FirstToken; results: StoryResult[]; greedyTokens: number; greedyStopped: boolean };
};

/* ----------------------------------------------------------- lookups -- */

export const shortOf = (d: SamplingData, id: Short["id"]) => d.short.find((s) => s.id === id)!;
export const resultOf = (d: SamplingData, id: Short["id"], setting: SettingId) =>
  shortOf(d, id).results.find((r) => r.setting === setting)!;
export const storyOf = (d: SamplingData, setting: SettingId) => d.story.results.find((r) => r.setting === setting)!;
export const settingOf = (d: SamplingData, id: SettingId) => d.settings.find((s) => s.id === id)!;
export const tempOf = (f: FirstToken, t: number) => f.temps.find((x) => x.temperature === t)!;

/** A setting in words: "temperature 1.5, top-p 0.9"; temperature 0 is "temperature 0". */
export function settingWords(s: Setting): string {
  const parts = [`temperature ${s.temperature}`];
  if (s.topK > 0) parts.push(`top-k ${s.topK}`);
  if (s.topP < 1) parts.push(`top-p ${s.topP}`);
  return parts.join(", ");
}

/** A short label for a table row. */
export function settingShort(s: Setting): string {
  if (s.id === "defaults") return "its defaults";
  return `T ${s.temperature}${s.topP < 1 ? `, top-p ${s.topP}` : ""}`;
}

/** The share of a request's runs at a setting whose answer sorts under `key` (Canberra, Sydney, 7 ...). */
export function shareOf(d: SamplingData, id: Short["id"], setting: SettingId, key: string): number {
  const r = resultOf(d, id, setting);
  return (r.tally[key] ?? 0) / r.runs;
}

/** The numbers from 1 to 10 a setting ever gave, most often first. */
export function numbersSeen(d: SamplingData, setting: SettingId): [string, number][] {
  const t = resultOf(d, "number", setting).tally;
  return Object.entries(t)
    .filter(([k]) => k !== "other")
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]));
}

/** The chance the model gives Canberra's first token, all ways of starting it summed, at temperature 1. */
export function canberraStart(d: SamplingData): number {
  return shortOf(d, "capital")
    .first.top.filter(([t]) => /^\s*Can/.test(t))
    .reduce((a, [, p]) => a + p, 0);
}

/** Letters outside the Latin alphabet, as the build counts them (Greek, Cyrillic, Hebrew, Arabic, Indic, Thai, Lao, Hangul, kana, Chinese). */
const OTHER_SCRIPT = /[\u0370-\u03ff\u0400-\u04ff\u0590-\u06ff\u0900-\u0dff\u0e00-\u0eff\u1100-\u11ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u;
export const brokeScript = (t: string) => OTHER_SCRIPT.test(t);
/** Where a text first breaks into another alphabet, or -1. */
export const breakAt = (t: string) => t.search(OTHER_SCRIPT);
/** Split a text into runs inside and outside the Latin alphabet, to mark the break. */
export function scriptRuns(t: string): { text: string; other: boolean }[] {
  const out: { text: string; other: boolean }[] = [];
  for (const ch of t) {
    const other = OTHER_SCRIPT.test(ch);
    const last = out.at(-1);
    if (last && last.other === other) last.text += ch;
    else out.push({ text: ch, other });
  }
  return out;
}

/** The stretch of a text around its first break, `before` characters ahead of it, cut at words. */
export function aroundBreak(t: string, before: number, total: number): string {
  const flat = t.replace(/\s+/g, " ").trim();
  const at = breakAt(flat);
  if (at < 0 || at <= before) return clip(flat, total);
  const from = flat.indexOf(" ", at - before);
  const start = from < 0 || from >= at ? at - before : from + 1;
  return `… ${clip(flat.slice(start), total)}`;
}
/** A text the build held back because it hit the blocked-words list. */
export const withheld = (t: string) => t.startsWith("(withheld");

/* ---------------------------------------------------------- missions -- */

/** The tokens among the top few that can start "Canberra", and their chances at temperature 1. */
export function canberraTokens(d: SamplingData): [string, number][] {
  return shortOf(d, "capital").first.top.filter(([t]) => /^\s*Can/.test(t));
}

export const MISSIONS = [
  {
    id: "capital",
    goal: (d: SamplingData) =>
      `Temperature 0 means: always take the top token, no roll. Asked “${shortOf(d, "capital").question}” ${d.runs} times at temperature 0, what does it say?`,
    rule: (d: SamplingData) => {
      const [top, p] = shortOf(d, "capital").first.top[0];
      const can = canberraTokens(d);
      const r = resultOf(d, "capital", "t1");
      const c = r.tally.Canberra ?? 0;
      const s = r.tally.Sydney ?? 0;
      const flip = Math.abs(c - s) / r.runs < 0.05;
      return `The top token is not always the top answer. Its first choice, “${showToken(top)}”, had ${percent(p)}; the ${can.length} tokens that can start Canberra (${can.map(([t]) => `“${showToken(t)}”`).join(", ")}) had ${percent(can.reduce((a, [, x]) => a + x, 0))} between them. Sampled at temperature 1, Canberra against Sydney was ${flip ? "a coin flip" : "close"}: ${c} to ${s}. Temperature 0 never rolls, so its ${d.runs} runs are one computation, repeated: repeatable, not right.`;
    },
  },
  {
    id: "number",
    goal: (d: SamplingData) =>
      `“${shortOf(d, "number").question}” ${d.runs} times, at the model’s own default settings (${settingWords(settingOf(d, "defaults"))}; its ${d.defaults.repetitionPenalty} repetition penalty switched off, as everywhere here). How many different numbers came up?`,
    rule: () =>
      "A model’s “random” is its favourites. Top-p and top-k do not just make rare answers rarer; they cut them off, so they can never come up.",
  },
  {
    id: "story",
    goal: (d: SamplingData) => {
      const hot = settingOf(d, "t15");
      const cut = settingOf(d, "t15p9");
      const r = storyOf(d, "t15");
      return `At temperature ${hot.temperature}, ${r.otherScript} of ${r.runs} stories broke into other alphabets. Add top-p ${cut.topP}, which drops the unlikely tail of every roll. Of ${storyOf(d, "t15p9").runs} stories, how many still broke into another alphabet?`;
    },
    rule: (d: SamplingData) => {
      const cut = settingOf(d, "t15p9");
      const first = tempOf(d.story.first, cut.temperature);
      return `Top-p is applied after temperature, and at ${cut.temperature} the chance is spread so thin that the kept set is huge: ${fmt(first.nucleus)} tokens at the story’s first step, and more as the stories went on. Top-p ${cut.topP} did not save them; lower the temperature.`;
    },
  },
] as const;

export type MissionId = (typeof MISSIONS)[number]["id"];

export const CAPITAL_OPTIONS = [
  { id: "canberra", label: "Canberra, every time" },
  { id: "sydney", label: "Sydney, every time" },
  { id: "mix", label: "Sometimes one, sometimes the other" },
] as const;

export const NUMBER_OPTIONS = [
  { id: "all", label: "All ten of them" },
  { id: "most", label: "Most of them: four to nine" },
  { id: "few", label: "Only a few: three or fewer" },
] as const;

export const STORY_OPTIONS = [
  { id: "none", label: "Almost none: top-p saves them" },
  { id: "half", label: "About half of them" },
  { id: "all", label: "Nearly all of them" },
] as const;

/** The index of each mission's right option, decided by the data. */
export function correctChoice(d: SamplingData, mission: number): number {
  switch (MISSIONS[mission].id) {
    case "capital": {
      const r = resultOf(d, "capital", "t0");
      const c = r.tally.Canberra ?? 0;
      const s = r.tally.Sydney ?? 0;
      return c === r.runs ? 0 : s === r.runs ? 1 : 2;
    }
    case "number": {
      const n = numbersSeen(d, "defaults").length;
      return n <= 3 ? 2 : n <= 9 ? 1 : 0;
    }
    case "story": {
      const r = storyOf(d, "t15p9");
      const share = r.otherScript / r.runs;
      return share < 0.1 ? 0 : share < 0.7 ? 1 : 2;
    }
  }
}

export function optionsOf(mission: number): readonly { id: string; label: string }[] {
  const id = MISSIONS[mission].id;
  return id === "capital" ? CAPITAL_OPTIONS : id === "number" ? NUMBER_OPTIONS : STORY_OPTIONS;
}

/* ----------------------------------------------------------- wording -- */

/** A share as a percentage, with a decimal only when it is small. */
export function percent(x: number): string {
  if (!Number.isFinite(x) || x < 0) return "–";
  const p = 100 * x;
  if (p === 0) return "0%";
  if (Number(p.toFixed(1)) < 0.1) return "under 0.1%";
  if (Number(p.toFixed(1)) < 10) return `${p.toFixed(1)}%`;
  return `${Math.round(p)}%`;
}

const fmt = (n: number) => n.toLocaleString("en-GB");
export { fmt };

/** A token as a reader sees it: a leading space shown as ␣, a line break as ↵. */
export function showToken(t: string): string {
  return t.replace(/^ /, "␣").replace(/\n/g, "↵");
}

/** The first `n` characters, cut at a word, with an ellipsis if cut. */
export function clip(t: string, n: number): string {
  const s = t.trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > n / 2 ? space : n).trimEnd()} …`;
}

/** The chance at least `k` of `n` independent tries land, each with chance `p`. */
export function atLeast(n: number, k: number, p: number): number {
  let s = 0;
  for (let i = k; i <= n; i++) s += choose(n, i) * p ** i * (1 - p) ** (n - i);
  return s;
}

function choose(n: number, k: number): number {
  let c = 1;
  for (let i = 1; i <= k; i++) c = (c * (n - i + 1)) / i;
  return c;
}

/** How many top tokens it takes for their chances to reach `p`, in a list sorted most likely first. */
export function nucleusOf(chances: number[], p: number): number {
  let c = 0;
  for (let i = 0; i < chances.length; i++) {
    c += chances[i];
    if (c >= p) return i + 1;
  }
  return chances.length;
}

/* ------------------------------------------------------------- scene -- */

export type RollScene = {
  mission: number;
  picked: number | null;
  passed: boolean;
  done: boolean;
  score: number;
};

export function newScene(): RollScene {
  return { mission: 0, picked: null, passed: false, done: false, score: 0 };
}

export function pick(d: SamplingData, s: RollScene, choice: number): RollScene {
  if (s.done || s.picked !== null) return s;
  if (!Number.isInteger(choice) || choice < 0 || choice >= optionsOf(s.mission).length) return s;
  const right = choice === correctChoice(d, s.mission);
  return { ...s, picked: choice, passed: true, score: s.score + (right ? 100 : 0) };
}

export const pickedRight = (d: SamplingData, s: RollScene) => s.picked !== null && s.picked === correctChoice(d, s.mission);

export function nextMission(s: RollScene): RollScene {
  if (!s.passed || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { ...s, mission, picked: null, passed: false };
}

export const pointsOf = (s: RollScene) => s.score;

/** The chance that `k` runs drawn like these all give the same answer, word for word. */
export function allSame(r: ShortResult, k: number): number {
  return r.answers.reduce((a, [, n]) => a + (n / r.runs) ** k, 0);
}
