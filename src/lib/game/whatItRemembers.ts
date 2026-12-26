/**
 * What It Remembers: chapter 25's game and its numbers. 111 questions about
 * earlier chats (LongMemEval), answered with no memory, with the whole history in
 * the prompt, with notes the model wrote after each chat, and with a search over
 * what the user said (data/scripts/memory.py, gathered by data/scripts/build-memory.mjs).
 *
 * The page reads every mark (public/data/memory.json) on the server and hands
 * the game a small view (memoryView). Every number shown is worked out here.
 */

import { type Arm, against, type Versus } from "./keepOrClear";
import { fmt } from "./packTheWindow";

export { against, fmt, type Versus };

export type MemArm = "none" | "full" | "notes" | "search";
export type MemoryData = {
  n: number;
  /** one character a question: s = said once, u = said, then changed later */
  types: string;
  words: number;
  /** the user's own messages a question, on average */
  said: number;
  dropped: number;
  rerun: string;
  saidS: number;
  foundLast: { s: number; u: number };
  model: string;
  arms: Record<MemArm, { ok: string; tokens: number; seconds: number; noteTokens?: number; found?: string }>;
  examples: { q: string; gold: string; type: string; none: string; full: string; notes: string; search: string; ok: Record<MemArm, boolean> }[];
  notesShow: { q: string; gold: string; notes: string[]; answer: string; full: string };
  /** questions the whole history got right and the notes wrong, and how many of those had the answer nowhere in the notes */
  notesLost: { n: number; missing: number };
  reel: { q: string; answer: string; date: string; said: { date: string; text: string }[]; answers: Record<MemArm, string> };
};

export const count = (s: string) => [...s].filter((c) => c === "1").length;
const arm = (s: string): Arm => ({ marks: s, tokens: 0 });
export const gap = (a: string, b: string): Versus => against(arm(a), arm(b));
/** Only the questions of one type. */
export const only = (marks: string, types: string, t: "s" | "u") => [...marks].filter((_, i) => types[i] === t).join("");
export const MEM_NAMES: Record<MemArm, string> = { none: "No memory", full: "The whole history in the prompt", notes: "Notes written after each chat", search: "A search over what the user said" };

/* ------------------------------------------------------------- the game -- */

export type MemoryView = {
  n: number;
  nS: number;
  nU: number;
  arms: { arm: MemArm; right: number; s: number; u: number; tokens: number }[];
  gaps: { full: Versus; search: Versus; notes: Versus };
};

export function memoryView(d: MemoryData): MemoryView {
  const nS = [...d.types].filter((t) => t === "s").length;
  return {
    n: d.n,
    nS,
    nU: d.n - nS,
    arms: (["none", "full", "notes", "search"] as MemArm[]).map((a) => ({ arm: a, right: count(d.arms[a].ok), s: count(only(d.arms[a].ok, d.types, "s")), u: count(only(d.arms[a].ok, d.types, "u")), tokens: d.arms[a].tokens + (d.arms[a].noteTokens ?? 0) })),
    gaps: { full: gap(d.arms.full.ok, d.arms.none.ok), search: gap(d.arms.search.ok, d.arms.full.ok), notes: gap(d.arms.notes.ok, d.arms.full.ok) },
  };
}

export const armOf = (v: MemoryView, a: MemArm) => v.arms.find((x) => x.arm === a)!;

export type Mission = { id: "full" | "search" | "cost" | "notes"; goal: (v: MemoryView) => string; options: string[]; rule: string };
export const MISSIONS: Mission[] = [
  {
    id: "full",
    goal: (v) => `${v.n} questions about things the user said in earlier chats (“What degree did I graduate with?”). First the model answers with no memory of them. Then the earlier chats go into the prompt, in full. Right answers?`,
    options: ["Clearly more", "About as many", "Clearly fewer"],
    rule: "A model remembers nothing between conversations. Whatever it knows of the last one, your code put in the prompt.",
  },
  {
    id: "search",
    goal: () => "Instead of the whole history, your code searches the user’s own past messages by keywords and puts the best 4 in the prompt. Right answers, against the whole history?",
    options: ["Clearly fewer", "Clearly more", "About as many"],
    rule: "Here each question came with only one or two chats, so the best 4 messages were often most of what the user said. Over months of chats, test the search before you trust it.",
  },
  {
    id: "cost",
    goal: () => "And the prompt each way of remembering sends with every question: how long is the search’s, next to the whole history’s?",
    options: ["About the same", "About a tenth", "About half"],
    rule: "Every word of memory is paid for on every turn, and long prompts are slow.",
  },
  {
    id: "notes",
    goal: () => "Last: after each chat, the model writes short notes about the user, and only the notes go into later prompts. Right answers, against the whole history?",
    options: ["About as many", "Clearly more", "Clearly fewer"],
    rule: "Notes are what the model thought was worth keeping, and it cannot know tomorrow’s question.",
  },
];
export const optionsOf = (i: number) => MISSIONS[i].options;

/** Which option the measurements make right. */
export function correctChoice(v: MemoryView, i: number): number {
  const opts = optionsOf(i);
  /* "About as many" means no clear gap either way on these questions, not proof that the two are equal; the reveal shows the counts. */
  const side = (g: Versus) => opts.indexOf(!g.real ? "About as many" : g.mean > 0 ? "Clearly more" : "Clearly fewer");
  switch (MISSIONS[i].id) {
    case "full":
      return side(v.gaps.full);
    case "search":
      return side(v.gaps.search);
    case "cost": {
      const r = armOf(v, "search").tokens / armOf(v, "full").tokens;
      return opts.indexOf(r < 0.25 ? "About a tenth" : r < 0.75 ? "About half" : "About the same");
    }
    case "notes":
      return side(v.gaps.notes);
  }
}

export type MemScene = { mission: number; picked: number | null; right: number; done: boolean };
export const newScene = (): MemScene => ({ mission: 0, picked: null, right: 0, done: false });
export function pick(v: MemoryView, s: MemScene, i: number): MemScene {
  if (s.done || s.picked !== null || i < 0 || i >= optionsOf(s.mission).length) return s;
  return { ...s, picked: i, right: s.right + (i === correctChoice(v, s.mission) ? 1 : 0) };
}
export const pickedRight = (v: MemoryView, s: MemScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: MemScene): MemScene {
  if (s.picked === null || s.done) return s;
  return s.mission + 1 >= MISSIONS.length ? { ...s, done: true } : { ...s, mission: s.mission + 1, picked: null };
}
export const pointsOf = (s: MemScene) => 100 * s.right;
