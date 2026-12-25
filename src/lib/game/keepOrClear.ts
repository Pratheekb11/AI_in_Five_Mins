/**
 * Keep or Clear: chapter 20's game and its numbers. What survives when a long
 * chat is shrunk, rules against examples, which old text hurts, and where the
 * instructions go (data/scripts/context-engineering.py, gathered by
 * data/scripts/build-context-engineering.mjs).
 *
 * The page reads every mark (public/data/context-engineering.json) on the server
 * and hands the game a small view (keepView). Every number shown is worked out here.
 */

import { type Diff, fmt, mean, pairedShares, pctOf } from "./packTheWindow";

export { type Diff, fmt, mean, pctOf };

export const KINDS = ["number", "name", "changed", "limit", "choice", "recent"] as const;
export type Kind = (typeof KINDS)[number];
export type Method = "whole" | "last" | "words" | "plain" | "named" | "notes";
export type Written = "plain" | "named" | "notes";
/** Six marks a conversation for answers, five for texts, in the order of KINDS. Answers: 1 right, b with a wrong one beside it, o only a wrong one, n "not said", 0 other. Texts: 1 there, b beside a wrong one, o only a wrong one, - lost. `ruled` is what the rule alone said, before reading. */
export type Marks = { marks: string; ruled: string };
export type Arm = { marks: string; tokens: number };
export type Shrunk = {
  n: number;
  answers: Record<Method, Marks>;
  texts: Record<"words" | Written, Marks>;
  /** Tokens kept of a conversation, on average, and at most. */
  tokens: Record<Method, number>;
  most: Record<Method, number>;
  /** Tokens the model wrote and read to make a shortened text, on average. */
  wrote: Record<Written, number>;
  read: Record<Written, number>;
  /** Texts that ran into their limit. */
  cut: Record<Written, number>;
  p: { all: number; shrunk: number };
};
export type Check = Pick<Shrunk, "n" | "tokens" | "most" | "wrote" | "read" | "cut" | "p"> & { answers: Partial<Record<Method, Marks>>; texts: Partial<Record<"words" | Written, Marks>> };
export type Sorted = { arms: Record<string, Arm>; p: number };
export type Order = "idq" | "diq" | "iqd";
/** Marks of `form`: 1 kept, c the example of the form copied as the answer, 0 not kept. */
export type Ordered = { right: Record<Order, Arm>; form: Record<Order, Arm>; p: { right: number; form: number } };
export type Clutter = "cleared" | "else" | "near";
export type Cluttered = { arms: Record<Clutter, Arm>; p: number; leak: number };
export type ContextData = {
  kinds: string[];
  chats: { topics: string[]; exchanges: number; tail: number; budget: number; words: number; userShare: number; fit: number; byAssistant: number };
  wording: Record<Written, string>;
  choosing: Record<Written, { kept: number; of: number; wrote: number }[]>;
  main: Shrunk;
  /** The second model wrote no notes, and got no questions about the plain summary; `again` asks without "if it was not said, answer: not said". */
  penalty: Check;
  big: Check;
  again: { n: number; answers: Partial<Record<Method, Marks>> };
  inbox: { teams: string; kinds: string; main: Sorted; penalty: Sorted; big: Sorted; show: string[] };
  clutter: Cluttered;
  order: Ordered;
  /** Run after a review: clutter and order with the repetition penalty, and order without the example of the form. */
  second: { clutter: Cluttered; order: Ordered; noExample: Ordered };
  show: { topic: string; turns: [string, string][]; qs: { kind: Kind; at: number; by: "u" | "a"; q: string }[]; texts: Record<Written, string> };
  minutes: Record<string, number>;
};

/* ------------------------------------------------------ conversations -- */

export const OLD = 5;
/** How many of a conversation's first five facts carry the mark, one number a conversation. size: marks a conversation (6 answers, 5 texts). */
export const perChat = (marks: string, size: number, mark = "1") => Array.from({ length: marks.length / size }, (_, i) => [...marks.slice(i * size, i * size + OLD)].filter((m) => m === mark).length);
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const oldRight = (m: Marks) => sum(perChat(m.marks, KINDS.length));
export const oldThere = (m: Marks, mark = "1") => sum(perChat(m.marks, OLD, mark));
/** Right marks of one kind of fact over all conversations. */
export const ofKind = (m: Marks, size: number, kind: Kind) => [...m.marks].filter((x, i) => i % size === KINDS.indexOf(kind) && x === "1").length;

/** Random numbers that come out the same every time. */
export const mulberry = (seed: number) => {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
export type Gap = { mean: number; lo: number; hi: number; /** How often a gap at least this large comes up if the sign of each item's difference is tossed. */ p: number; /** Clear: the interval leaves out zero, and p is below 0.05. */ real: boolean };
/** 97.5% points of Student's t, for the numbers of chats and messages there are. */
const T: Record<number, number> = { 12: 2.201, 16: 2.131, 80: 1.99 };
/** If the two ways were alike, each item's difference could as well have the other sign. The share of all sign patterns whose sum is at least as far from zero; whole numbers, worked out exactly. */
export function signFlip(d: number[]): number {
  let sums = new Map([[0, 1]]);
  for (const x of d) {
    const next = new Map<number, number>();
    for (const [s, p] of sums) for (const y of [s + x, s - x]) next.set(y, (next.get(y) ?? 0) + p / 2);
    sums = next;
  }
  const far = Math.abs(sum(d));
  return sum([...sums].map(([s, p]) => (Math.abs(s) >= far ? p : 0)));
}
/** Mean of paired differences, one whole number an item (chat, message), as a share of `unit`: the t interval over the items, and the sign-flip test. */
export function paired(d: number[], unit: number): Gap {
  const [n, m] = [d.length, mean(d)];
  if (!T[n]) throw new Error(`no t value for ${n} items`);
  const half = T[n] * Math.sqrt(sum(d.map((x) => (x - m) ** 2)) / (n - 1) / n);
  const [lo, hi, p] = [(m - half) / unit, (m + half) / unit, signFlip(d)];
  return { mean: m / unit, lo, hi, p, real: (lo > 0 || hi < 0) && p < 0.05 };
}
/** Method a minus method b, as shares of the old facts, by conversation. */
export function chatGap(a: Marks, b: Marks, size: number): Gap {
  const [x, y] = [perChat(a.marks, size), perChat(b.marks, size)];
  return paired(
    x.map((v, i) => v - y[i]),
    OLD,
  );
}
/** For each old fact: in the shortened text or not, answered right or not. */
export function whereLost(text: Marks, answer: Marks) {
  const out = { used: 0, missed: 0, lost: 0, guessed: 0 };
  for (let c = 0; c < text.marks.length / OLD; c++)
    for (let k = 0; k < OLD; k++) {
      const [there, right] = [text.marks[c * OLD + k] === "1", answer.marks[c * KINDS.length + k] === "1"];
      out[there ? (right ? "used" : "missed") : right ? "guessed" : "lost"]++;
    }
  return out;
}

/* ------------------------------------------------- paired yes or no -- */

export const hits = (a: Arm) => [...a.marks].filter((m) => m === "1").length;
/** The wider count: also an answer that has every word and figure of an accepted one, small words left out. */
export const wide = (a: Arm): Arm => ({ ...a, marks: a.marks.replaceAll("m", "1") });
export const shareOf = (a: Arm) => hits(a) / a.marks.length;
/** The exact McNemar test: if both ways were alike, a question that only one gets could as well be the other's. */
export function mcnemar(onlyA: number, onlyB: number): number {
  const n = onlyA + onlyB;
  let [c, s] = [0.5 ** n, 0];
  for (let k = 0; k <= Math.min(onlyA, onlyB); k++) {
    s += c;
    c = (c * (n - k)) / (k + 1);
  }
  return Math.min(1, 2 * s);
}
export type Versus = Diff & { p: number };
/** Clear: Newcombe's interval (method 10, as in chapter 19) leaves out zero, and McNemar's p is below 0.05. */
const clearly = (c: number[]): Versus => {
  const [g, p] = [pairedShares(c[0], c[1], c[2], c[3]), mcnemar(c[1], c[2])];
  return { ...g, p, real: g.real && p < 0.05 };
};
/** Arm a minus arm b, question by question. */
export function against(a: Arm, b: Arm): Versus {
  const c = [0, 0, 0, 0];
  for (let i = 0; i < a.marks.length; i++) c[(a.marks[i] === "1" ? 0 : 2) + (b.marks[i] === "1" ? 0 : 1)]++;
  return clearly(c);
}

/* ------------------------------------------------- rules or examples -- */

export type Way = "bare" | "rules" | "examples" | "both";
export const WAYS: Way[] = ["bare", "rules", "examples", "both"];
export const versions = (s: Sorted, w: Way): Arm[] => (w === "bare" ? [s.arms.bare] : [1, 2, 3].map((i) => s.arms[w + i]));
/** A way's score is the mean of its versions: how many of the three sort each message right (the bare line, of which there is one, counts three times). */
export const byMessage = (s: Sorted, w: Way) => {
  const vs = versions(s, w);
  return [...vs[0].marks].map((_, i) => (3 / vs.length) * vs.filter((v) => v.marks[i] === "1").length);
};
export const wayGap = (s: Sorted, a: Way, b: Way): Gap => {
  const [x, y] = [byMessage(s, a), byMessage(s, b)];
  return paired(
    x.map((v, i) => v - y[i]),
    3,
  );
};

/** Of 1,000 tests with n questions drawn from these, how many show a clear difference, by the rule above? */
export function clearIn(a: Arm, b: Arm, n: number, seed = 20, tests = 1000): number {
  const random = mulberry(seed);
  let k = 0;
  for (let t = 0; t < tests; t++) {
    const c = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const j = Math.floor(random() * a.marks.length);
      c[(a.marks[j] === "1" ? 0 : 2) + (b.marks[j] === "1" ? 0 : 1)]++;
    }
    if (clearly(c).real) k++;
  }
  return k / tests;
}
/** The fewest questions, in steps of ten, with which four tests in five would show this difference. */
export function needed(a: Arm, b: Arm, most = 1000): number | null {
  for (let n = 10; n <= most; n += 10) if (clearIn(a, b, n) >= 0.8) return n;
  return null;
}

/* ------------------------------------------------------------- the game -- */

/** What the browser needs: the game never sees the marks. */
export type KeepView = {
  chats: number;
  exchanges: number;
  old: number;
  /** Old facts answered right, of `old`, by the short ways. */
  kept: Record<"last" | "words" | "plain" | "named" | "notes", number>;
  /** The user's words are clearly ahead of the option's way: with the penalty off, and at 1.1. */
  ahead: Record<"plain" | "named", [boolean, boolean]>;
  /** With the penalty: the user's words, and notes, which came near there. */
  again: { words: number; notes: number; n: number };
  choice: number;
  inbox: { n: number; ways: { way: Way; mean: number; lo: number; hi: number; tokens: number }[]; /** Rules minus examples: on the 1.5B, and on the 3B (the penalty changes no answer here). */ gaps: [Gap, Gap] };
  clear: { n: number; cleared: number; other: number; near: number; again: { cleared: number; near: number }; tokens: [number, number]; /** Cleared minus kept, nearly the same: penalty off, and at 1.1. */ gaps: [Versus, Versus] };
  order: { n: number; right: Record<Order, number>; again: Record<Order, number>; copied: number; /** The question above the documents is clearly below both others: penalty off, and at 1.1. */ below: [boolean, boolean] };
};
export const KEEP_NAMES = { words: "The user’s own words", notes: "Notes, added piece by piece", named: "A summary, told what to keep", plain: "A summary, on a plain request", last: "The last exchanges" } as const;
export function keepView(d: ContextData): KeepView {
  const [a, b] = [d.main.answers, d.penalty.answers as Record<Method, Marks>];
  const o = d.order.right;
  const rights = (x: Record<Order, Arm>) => ({ idq: hits(x.idq), diq: hits(x.diq), iqd: hits(x.iqd) });
  const size = KINDS.length;
  const wins = (x: Record<Method, Marks>, m: Method) => {
    const g = chatGap(x.words, x[m], size);
    return g.real && g.mean > 0;
  };
  const below = (x: Record<Order, Arm>) => [x.idq, x.diq].every((y) => against(y, x.iqd).real && hits(y) > hits(x.iqd));
  const [c, c2] = [d.clutter.arms, d.second.clutter.arms];
  return {
    chats: d.main.n,
    exchanges: d.chats.exchanges,
    old: d.main.n * OLD,
    kept: { last: oldRight(a.last), words: oldRight(a.words), plain: oldRight(a.plain), named: oldRight(a.named), notes: oldRight(a.notes) },
    ahead: { plain: [wins(a, "plain"), wins(b, "plain")], named: [wins(a, "named"), wins(b, "named")] },
    again: { words: oldRight(b.words), notes: oldRight(b.notes), n: d.penalty.n * OLD },
    choice: ofKind(a.words, size, "choice"),
    inbox: {
      n: d.inbox.main.arms.bare.marks.length,
      ways: WAYS.map((way) => {
        const vs = versions(d.inbox.main, way).map(hits);
        return { way, mean: mean(vs), lo: Math.min(...vs), hi: Math.max(...vs), tokens: Math.round(mean(versions(d.inbox.main, way).map((v) => v.tokens))) };
      }),
      gaps: [wayGap(d.inbox.main, "rules", "examples"), wayGap(d.inbox.big, "rules", "examples")],
    },
    clear: {
      n: c.cleared.marks.length,
      cleared: hits(c.cleared),
      other: hits(c.else),
      near: hits(c.near),
      again: { cleared: hits(c2.cleared), near: hits(c2.near) },
      tokens: [c.cleared.tokens, c.near.tokens],
      gaps: [against(c.cleared, c.near), against(c2.cleared, c2.near)],
    },
    order: { n: o.idq.marks.length, right: rights(o), again: rights(d.second.order.right), copied: [...d.order.form.iqd.marks].filter((m) => m === "c").length, below: [below(o), below(d.second.order.right)] },
  };
}

export type Mission = { id: "keep" | "examples" | "clear" | "order"; goal: (v: KeepView) => string; options: string[]; rule: string };
export const ORDERS: Record<Order, string> = { idq: "Instructions, documents, question", diq: "Documents, instructions, question", iqd: "Instructions, question, documents" };

export const MISSIONS: Mission[] = [
  {
    id: "keep",
    goal: (v) => `A chat of ${v.exchanges} exchanges must shrink to a third. Then a small model is asked for early facts, such as a price or a new date. Which way lets it get the most right?`,
    options: ["A summary, on “summarize the conversation”", "What the user said, word for word", "A summary, on a request that names what to keep"],
    rule: "Keep the short words that set the facts.",
  },
  {
    id: "examples",
    goal: (v) => `The model sorts ${v.inbox.n} messages to a shop by its house rules. You add the rules in words, or five solved examples, as long as each other. Which does better?`,
    options: ["The rules, by more than luck explains", "The examples, by more than luck explains", "Neither, by more than luck explains"],
    rule: "Start with one line, see what goes wrong, add one or the other, count again.",
  },
  {
    id: "clear",
    goal: () => "An agent has searched four times. The last result holds the answer; the three old ones nearly fit the question, but do not answer it. You clear those, and a short line stands in for each. What happens to the answers?",
    options: ["More of them are right", "About as many are right", "Fewer of them are right"],
    rule: "Old results that have done their work can go, as long as they can be fetched again.",
  },
  {
    id: "order",
    goal: () => "One prompt holds instructions, eight documents and a question. The words are the same each time, only the order changes. Which order gives clearly fewer right answers than the other two?",
    options: [ORDERS.idq, ORDERS.diq, ORDERS.iqd],
    rule: "What stays the same goes first, so a cache can reuse it. The question goes last.",
  },
];

export const optionsOf = (i: number) => MISSIONS[i].options;
/** Which option the measurements make right. A mission needs the same answer at two settings: with the repetition penalty off and at 1.1, or for the messages on two models. If they part, there is none (-1), and the tests fail. */
export function correctChoice(v: KeepView, i: number): number {
  const same = (f: (k: 0 | 1) => number) => (f(0) === f(1) ? f(0) : -1);
  const by = (g: { real: boolean; mean: number }, up: number, luck: number, down: number) => (!g.real ? luck : g.mean > 0 ? up : down);
  switch (MISSIONS[i].id) {
    case "keep":
      return same((k) => (v.ahead.plain[k] && v.ahead.named[k] ? 1 : -1));
    case "examples":
      return same((k) => by(v.inbox.gaps[k], 0, 2, 1));
    case "clear":
      return same((k) => by(v.clear.gaps[k], 0, 1, 2));
    case "order":
      return same((k) => (v.order.below[k] ? 2 : -1));
  }
}

export type KeepScene = { mission: number; picked: number | null; right: number; done: boolean };
export const newScene = (): KeepScene => ({ mission: 0, picked: null, right: 0, done: false });
export function pick(v: KeepView, s: KeepScene, i: number): KeepScene {
  if (s.done || s.picked !== null || i < 0 || i >= optionsOf(s.mission).length) return s;
  return { ...s, picked: i, right: s.right + (i === correctChoice(v, s.mission) ? 1 : 0) };
}
export const pickedRight = (v: KeepView, s: KeepScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: KeepScene): KeepScene {
  if (s.picked === null || s.done) return s;
  return s.mission + 1 >= MISSIONS.length ? { ...s, done: true } : { ...s, mission: s.mission + 1, picked: null };
}
export const pointsOf = (s: KeepScene) => 100 * s.right;
