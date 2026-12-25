/**
 * Pack the Window: chapter 19's game and its numbers. What text costs in
 * tokens, where a fact is found, what a chat sends
 * (data/scripts/context-window.py, gathered by data/scripts/build-window.mjs).
 *
 * The page reads every mark (public/data/window.json) on the server and hands
 * the game and the reel a small view (windowView). Every number shown is
 * worked out here.
 */

export const TOKENIZERS = { qwen: "Qwen2.5", mistral: "Mistral 7B", o200k: "GPT-4o" } as const;
export type Tokenizer = keyof typeof TOKENIZERS;
export type TextCount = { chars: number } & Record<Tokenizer, number>;
/** One arm of a test: a mark for each question, in the same order in every arm, and the mean length of the prompt. */
export type Arm = { marks: string; tokens: number };
export type Arms = Record<string, Arm>;
export type Shape = { layers: number; kvHeads: number; headDim: number; window: number };
export type TimeRow = { tokens: number; /** Seconds to read them, and seconds a new token after them: every round, smallest first. */ read: number[]; step: number[] };
export type WindowData = {
  tokens: { rows: number; segments: number; python: string; texts: Record<string, TextCount> };
  screen: { seen: number; alone: number; none: number; chosen: number };
  docs: { arms: Arms; /** How often places as uneven as these come up when each question's marks are dealt to the places at random, by their score and the wider count. */ placeTest: { seed: number; deals: number; p: Record<"5" | "15", { score: number; wide: number }> }; /** Where the embedding model put the right passage, 1 first. */ ranks: number[] };
  /** The two arms planned after the documents had been read. */
  follow: { arms: Arms };
  pairs: { arms: Arms };
  bigDocs: { arms: Arms };
  bigPairs: { arms: Arms };
  /** Later checks: the list laid out line by line; the model's own repetition penalty, with either layout, and on the passages; asking first on the larger model; one prompt at a time, where the others were answered in batches; and that in float32. */
  checks: { layout: Arms; penalty: Arms; layoutPenalty: Arms; layoutFirst: Arms; layoutFirstPenalty: Arms; docsPenalty: Arms; bigFirst: Arms; alone: Arms; docsAlone: Arms; float: Arms };
  time: { cpu: string; threads: number; models: Record<string, { layers: number; kvHeads: number; headDim: number; cacheBytes: Record<string, number>; rows: TimeRow[] }> };
  /** Tokens the two models take, by their published settings. */
  modelWindow: number;
  memory: Record<string, Shape>;
  chat: {
    window: number;
    system: string;
    /** The first two turns: each question, and the first sentence of its answer. */
    first: { q: string; a: string }[];
    /** The most tokens an answer could have. */
    cap: number;
    third: string;
    turns: { sent: number; asked: number; wrote: number; /** By itself; if not, it was cut at the cap. */ ended: boolean }[];
    recall: { q: string; full: string; cut: string; fullRight: boolean; cutRight: boolean; /** Cut, with the facts in the instructions. */ pinned: string; pinnedRight: boolean; sentFull: number; sentCut: number; dropped: number }[];
    /** Two turns again, with the model's own repetition penalty. */
    penalty: { turn: number; wrote: number; ended: boolean }[];
    blunt: { side: string; kept: number; of: number; holdsQuestion: boolean };
    room: { turn: number; tokens: number; asked: string; text: string; full: { tokens: number } };
  };
};

export const fmt = (n: number) => n.toLocaleString("en-GB");
export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/* ------------------------------------------------------------ tokens -- */

/** "Four characters a token": how far the guess is from the truth, as a share of the truth. Below zero, it guesses too few. */
export const RULE = 4;
export const ruleError = (t: TextCount, k: Tokenizer) => t.chars / RULE / t[k] - 1;
export const times = (a: TextCount, b: TextCount, k: Tokenizer) => a[k] / b[k];

/* -------------------------------------------------- right or wrong -- */

/** Liu and others' score, and for the lookup the exact value: 1 and w are hits. */
export const isHit = (m: string) => m === "1" || m === "w";
export const hitsOf = (a: Arm) => [...a.marks].filter(isHit).length;
export const share = (a: Arm) => hitsOf(a) / a.marks.length;

/** The wider count: also an answer that has every word and figure of an accepted one, small words left out. */
export const wide = (a: Arm): Arm => ({ ...a, marks: a.marks.replaceAll("m", "1") });

const Z = 1.959964;
/** Wilson's 95% interval for a share. */
export function wilson(k: number, n: number): [number, number] {
  const p = k / n;
  const c = 1 + (Z * Z) / n;
  const m = (p + (Z * Z) / (2 * n)) / c;
  const h = (Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n))) / c;
  return [Math.max(0, m - h), Math.min(1, m + h)];
}
export type Diff = { mean: number; lo: number; hi: number; /** The interval leaves out zero. */ real: boolean; /** Questions only the first got, and only the second. */ onlyA: number; onlyB: number; n: number };
/**
 * Difference of two shares of right answers to the same questions, with a 95%
 * interval: Newcombe's method 10 (1998), made for paired yes-or-no data.
 * both, onlyA, onlyB, neither: the four kinds of question.
 */
export function pairedShares(both: number, onlyA: number, onlyB: number, neither: number): Diff {
  const n = both + onlyA + onlyB + neither;
  const [a, b] = [both + onlyA, both + onlyB];
  const [p, q] = [a / n, b / n];
  const [[l1, u1], [l2, u2]] = [wilson(a, n), wilson(b, n)];
  const side = Math.sqrt(a * (n - a) * b * (n - b));
  let r = both * neither - onlyA * onlyB;
  if (r > 0) r = Math.max(r - n / 2, 0);
  const f = side ? r / side : 0;
  const lo = p - q - Math.sqrt(Math.max(0, (p - l1) ** 2 - 2 * f * (p - l1) * (u2 - q) + (u2 - q) ** 2));
  const hi = p - q + Math.sqrt(Math.max(0, (u1 - p) ** 2 - 2 * f * (u1 - p) * (q - l2) + (q - l2) ** 2));
  return { mean: p - q, lo, hi, real: lo > 0 || hi < 0, onlyA, onlyB, n };
}
/** Arm a minus arm b, question by question, over the questions both have. */
export function against(a: Arm, b: Arm): Diff {
  const n = Math.min(a.marks.length, b.marks.length);
  const c = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) c[(isHit(a.marks[i]) ? 0 : 2) + (isHit(b.marks[i]) ? 0 : 1)]++;
  return pairedShares(c[0], c[1], c[2], c[3]);
}
/** The first n questions of an arm. */
export const upTo = (a: Arm, n: number): Arm => ({ ...a, marks: a.marks.slice(0, n) });

/* ---------------------------------------------------------- position -- */

export const DOC_PLACES = { 5: [1, 2, 3, 4, 5], 15: [1, 3, 8, 13, 15] } as const;
export const PAIR_PLACES = { 20: [1, 5, 10, 15, 20], 60: [1, 15, 30, 45, 60] } as const;
export type Ends = { first: Arm; middle: Arm; last: Arm };
export const endsOf = (arms: Arms, n: number, places: readonly number[], pre = ""): Ends => ({ first: arms[`${pre}${n}/${places[0]}`], middle: arms[`${pre}${n}/${places[places.length >> 1]}`], last: arms[`${pre}${n}/${places[places.length - 1]}`] });
export type Verdict = "U" | "start" | "end" | "flat";
/** The plan's rule for a shape in one word. */
export function shapeOf(e: Ends): Verdict {
  const [fm, lm, fl] = [against(e.first, e.middle), against(e.last, e.middle), against(e.first, e.last)];
  const up = (d: Diff) => d.real && d.mean > 0;
  const down = (d: Diff) => d.real && d.mean < 0;
  if (up(fm) && up(lm)) return "U";
  if ((up(fm) || up(fl)) && !up(lm)) return "start";
  if ((up(lm) || down(fl)) && !up(fm)) return "end";
  return "flat";
}

/* -------------------------------------------------------- time, memory -- */

/** Bytes kept for every token read: a key and a value, for each block, each key-value head, each of its numbers, two bytes a number. */
export const cacheBytes = (s: Pick<Shape, "layers" | "kvHeads" | "headDim">) => 2 * s.layers * s.kvHeads * s.headDim * 2;

/* ------------------------------------------------------------- a chat -- */

export type Bill = { /** Tokens of the whole conversation, once. */ said: number; /** Tokens sent over all calls. */ sent: number; wrote: number; last: number };
export function billOf(turns: { sent: number; wrote: number }[]): Bill {
  const last = turns[turns.length - 1];
  return { said: last.sent + last.wrote, sent: turns.reduce((a, t) => a + t.sent, 0), wrote: turns.reduce((a, t) => a + t.wrote, 0), last: last.sent };
}
/** The same sum for a chat of n equal turns. */
export const sentBy = (n: number, system: number, asked: number, wrote: number) => n * system + (asked * n * (n + 1)) / 2 + (wrote * n * (n - 1)) / 2;

/* -------------------------------------------------------- the game -- */

export const LISTED = 60;
export const PASSAGES = 15;
type Line = { /** [how far along the text, share found] */ points: [number, number][] };
const lineOf = (arms: Arms, n: number, places: readonly number[], pre = ""): Line => ({ points: places.map((p) => [(p - 1) / (n - 1), share(arms[`${pre}${n}/${p}`])]) });

/** What the browser needs, and nothing more: the game and the reel never see the marks. */
export type WindowView = {
  rows: number;
  layouts: { name: string; tokens: number; guess: number }[];
  /** JSON with indents against CSV, with each tokenizer. */
  laid: Record<Tokenizer, number>;
  list: { n: number; after: Line; both: Line; ends: { first: number; middle: number; last: number; middleBoth: number }; big: [number, number, number]; bigN: number; /** The middle place at its lowest and highest over the settings tried. */ range: [number, number]; tokens: number };
  docs: { n: number; after: Line; both: Line; ends: [number, number]; short: number; /** What asking first as well changed in the middle: as measured, one prompt at a time, with the repetition penalty, on the larger model. */ tries: Diff[] };
  chat: { bars: { sent: number; asked: number }[]; bill: Bill; window: number; full: number; cut: number; asked: number };
};
const LAYOUTS = { csv: "CSV", once: "JSON, names once", json: "JSON, one line", laid: "JSON, indented" } as const;
export function windowView(d: WindowData): WindowView {
  const t = d.tokens.texts;
  const p = d.pairs.arms;
  const q = d.docs.arms;
  const [a, b, c] = [PAIR_PLACES[LISTED][0], PAIR_PLACES[LISTED][2], PAIR_PLACES[LISTED][4]];
  const list = endsOf(p, LISTED, PAIR_PLACES[LISTED]);
  const three = [DOC_PLACES[PASSAGES][0], DOC_PLACES[PASSAGES][2], DOC_PLACES[PASSAGES][4]];
  const mid = `${PASSAGES}/${three[1]}`;
  return {
    rows: d.tokens.rows,
    layouts: Object.entries(LAYOUTS).map(([k, name]) => ({ name, tokens: t[k].qwen, guess: Math.round(t[k].chars / RULE) })),
    laid: { qwen: times(t.laid, t.csv, "qwen"), mistral: times(t.laid, t.csv, "mistral"), o200k: times(t.laid, t.csv, "o200k") },
    list: {
      n: p[`${LISTED}/1`].marks.length,
      after: lineOf(p, LISTED, PAIR_PLACES[LISTED]),
      both: lineOf(p, LISTED, [a, b, c], "first "),
      ends: { first: share(list.first), middle: share(list.middle), last: share(list.last), middleBoth: share(p[`first ${LISTED}/${b}`]) },
      big: [a, b, c].map((x) => share(d.bigPairs.arms[`${LISTED}/${x}`])) as [number, number, number],
      bigN: d.bigPairs.arms[`${LISTED}/${a}`].marks.length,
      range: ((xs) => [Math.min(...xs), Math.max(...xs)] as [number, number])([p, d.checks.layout, d.checks.penalty, d.checks.layoutPenalty, d.checks.alone, d.checks.float].map((x) => share(x[`${LISTED}/${b}`]))),
      tokens: p[`${LISTED}/${b}`].tokens,
    },
    docs: {
      n: q[mid].marks.length,
      after: lineOf(q, PASSAGES, DOC_PLACES[PASSAGES]),
      both: lineOf(q, PASSAGES, three, "first "),
      ends: [share(q[mid]), share(q[`first ${mid}`])],
      short: share(q["5/3"]),
      tries: [
        [q, q],
        [d.checks.docsAlone, d.checks.docsAlone],
        [d.checks.docsPenalty, d.checks.docsPenalty],
        [d.checks.bigFirst, d.bigDocs.arms],
      ].map(([x, y]) => against(x[`first ${mid}`], y[mid])),
    },
    chat: {
      bars: d.chat.turns.map((x) => ({ sent: x.sent, asked: x.asked })),
      bill: billOf(d.chat.turns),
      window: d.chat.window,
      full: d.chat.recall.filter((r) => r.fullRight).length,
      cut: d.chat.recall.filter((r) => r.cutRight).length,
      asked: d.chat.recall.length,
    },
  };
}

export type Mission = { id: "layout" | "place" | "first" | "bill"; goal: (v: WindowView) => string; options: string[]; rule: string };
const hundred = (x: number) => Math.round(100 * x);

/** Lines set after the layouts and the chat had been counted, before the options were written (PROVENANCE, and the page says so). */
const LAYOUT_BAND = [1.75, 2.5];
const BILL_BAND = [5, 10];

export const MISSIONS: Mission[] = [
  {
    id: "layout",
    goal: (v) => `A table of ${v.rows} penguins must go into the prompt. As CSV, a plain table with commas, it takes ${fmt(v.layouts[0].tokens)} tokens. How many does it take as JSON with indents, with the same facts?`,
    options: ["About one and a half times as many", "About twice as many", "Nearly three times as many"],
    rule: "So count your real text with your model’s own tokenizer, and try a plainer layout before you drop facts.",
  },
  {
    id: "place",
    goal: () => `A list of ${LISTED} keys, each with its value, makes up the prompt. The question comes after it: what is the value of this key? At which place does a small model find the value least often?`,
    options: ["First in the list", "In the middle", "Last, just before the question"],
    rule: "Asking before the list as well as after it cured nearly all of that, for a list.",
  },
  {
    id: "first",
    goal: () => `The same cure, the same model, but now ${PASSAGES} passages, with the one that holds the answer in the middle. Does asking before them as well as after help this time?`,
    options: ["No, it finds no more than before", "Yes, but less than with the list", "Yes, as much as with the list"],
    rule: "The cure for a list did not carry over. Test it on your own task.",
  },
  {
    id: "bill",
    goal: (v) => `A chat has ${v.chat.bars.length} turns. At the end, all of it together is ${fmt(v.chat.bill.said)} tokens long. How many tokens did the program send to the model, over the ${v.chat.bars.length} calls?`,
    options: ["About as many as the chat is long", "About seven times as many", "About fifteen times as many"],
    rule: "Twice the turns, about four times the tokens sent.",
  },
];

export const optionsOf = (i: number) => MISSIONS[i].options;
/** Asking first as well, right passage in the middle: 0 when it found no more in any of the checks, else 1 or 2 by how it compares with what it did for the list. */
function firstHelps(v: WindowView) {
  const gain = Math.max(...v.docs.tries.map((t) => t.mean));
  return gain <= 0 ? 0 : gain < 0.75 * (v.list.ends.middleBoth - v.list.ends.middle) ? 1 : 2;
}
const bandOf = (x: number, [lo, hi]: number[]) => (x < lo ? 0 : x < hi ? 1 : 2);
/** Which option the measurements make right. */
export function correctChoice(v: WindowView, i: number): number {
  switch (MISSIONS[i].id) {
    case "layout":
      return bandOf(v.laid.qwen, LAYOUT_BAND);
    case "place": {
      const { first, middle, last } = v.list.ends;
      return middle < Math.min(first, last) ? 1 : first < last ? 0 : 2;
    }
    case "first":
      return firstHelps(v);
    case "bill":
      return bandOf(v.chat.bill.sent / v.chat.bill.said, BILL_BAND);
  }
}

export type PackScene = { mission: number; picked: number | null; right: number; done: boolean };
export const newScene = (): PackScene => ({ mission: 0, picked: null, right: 0, done: false });
export function pick(v: WindowView, s: PackScene, i: number): PackScene {
  if (s.done || s.picked !== null || i < 0 || i >= optionsOf(s.mission).length) return s;
  return { ...s, picked: i, right: s.right + (i === correctChoice(v, s.mission) ? 1 : 0) };
}
export const pickedRight = (v: WindowView, s: PackScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: PackScene): PackScene {
  if (s.picked === null || s.done) return s;
  return s.mission + 1 >= MISSIONS.length ? { ...s, done: true } : { ...s, mission: s.mission + 1, picked: null };
}
export const pointsOf = (s: PackScene) => 100 * s.right;
export const pctOf = (x: number) => `${hundred(x)}%`;
