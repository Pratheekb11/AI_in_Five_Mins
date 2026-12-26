/**
 * Split the Work: chapter 27's game and its numbers. 100 HotpotQA questions that need two facts,
 * answered by Qwen2.5-1.5B with a lead that splits each question into two smaller ones for helpers,
 * each helper with its own search and its own short prompt (data/scripts/multi-agent.py), against
 * chapter 23's runs of the same model on the same questions: one search, two fixed searches, and an
 * agent loop (gathered by data/scripts/build-multi.mjs).
 *
 * The page reads every mark (public/data/multi.json) on the server and hands the game a small view
 * (splitView). Every number shown is worked out here.
 */

import { type Arm, against, type Versus } from "./keepOrClear";
import { fmt } from "./packTheWindow";

export { against, fmt, type Versus };

export type SplitArm = "one" | "two" | "agent" | "split" | "splitplus";
type ArmData = { ok: string; both: string; calls: number; tokensIn: number; tokensOut: number; seconds: number };
export type MultiData = {
  n: number;
  model: string;
  arms: Record<SplitArm, ArmData>;
  /** not planned: questions chapter 23's agent searched for at all */
  agentSearched: number;
  /** not planned, after the runs: distinct paragraphs the two helpers read on average, questions where one helper alone saw both
   * needed paragraphs, second smaller questions that are the question itself, and smaller questions repeating 80% or more of its words */
  seen: { distinct: number; oneHelperBoth: number; q2Same: number; q1Most: number; q2Most: number };
  reel: { q: string; gold: string; q1: string; a1: string; q2: string; a2: string; answer: string; at: number };
};

export const count = (s: string) => [...s].filter((c) => c === "1").length;
const arm = (s: string): Arm => ({ marks: s, tokens: 0 });
export const gap = (a: string, b: string): Versus => against(arm(a), arm(b));
export const SPLIT_NAMES: Record<SplitArm, string> = {
  one: "One search, then answer",
  two: "Two searches in a fixed order",
  agent: "One agent in a loop",
  split: "A lead and two helpers, in fixed steps",
  splitplus: "The same, the lead reading the paragraphs too",
};

/* ------------------------------------------------------------- the game -- */

export type SplitView = {
  n: number;
  arms: { arm: SplitArm; right: number; both: number; calls: number; tokens: number; seconds: number }[];
  gaps: { agent: Versus; two: Versus; plus: Versus; plusTwo: Versus };
};

export function splitView(d: MultiData): SplitView {
  return {
    n: d.n,
    arms: (["one", "two", "agent", "split", "splitplus"] as SplitArm[]).map((a) => ({ arm: a, right: count(d.arms[a].ok), both: count(d.arms[a].both), calls: d.arms[a].calls, tokens: d.arms[a].tokensIn + d.arms[a].tokensOut, seconds: d.arms[a].seconds })),
    gaps: { agent: gap(d.arms.split.ok, d.arms.agent.ok), two: gap(d.arms.split.ok, d.arms.two.ok), plus: gap(d.arms.splitplus.ok, d.arms.split.ok), plusTwo: gap(d.arms.splitplus.ok, d.arms.two.ok) },
  };
}

export const armOf = (v: SplitView, a: SplitArm) => v.arms.find((x) => x.arm === a)!;

export type Mission = { id: "agent" | "two" | "cost" | "plus"; goal: (v: SplitView) => string; options: string[]; rule: string };
export const MISSIONS: Mission[] = [
  {
    id: "agent",
    goal: (v) =>
      `${v.n} questions that need two facts from a library of paragraphs (“Who was this error named after, and what company did that person co-own?”). In chapter 23, one small model in a loop, searching as it chose, got some right. Now the same model plays three roles in steps our code fixes: a lead splits the question in two, our code searches with each half, and a helper answers it from what came back. Right answers, against the one agent?`,
    options: ["About as many", "Clearly more", "Clearly fewer"],
    rule: "The fixed steps searched for every question; the agent, left to choose, often answered without looking. That is one likely reason, among others: they also read different numbers of paragraphs.",
  },
  {
    id: "two",
    goal: () => "And against chapter 23’s plain workflow: search with the question, have the model write one follow-up search from what came back, search again, and answer from all four paragraphs. No lead, no helpers. Right answers?",
    options: ["About as many", "Clearly fewer", "Clearly more"],
    rule: "Before you build a team of agents, measure it against the simplest fixed steps that could do the job.",
  },
  {
    id: "cost",
    goal: () => "Tokens read and written for each question, the team against that workflow?",
    options: ["About twice or more", "About the same or less", "About a third more"],
    rule: "Every hand-off is another call, with its own prompt to read. A team pays for its talking.",
  },
  {
    id: "plus",
    goal: () => "Last: the lead only ever saw the helpers’ short answers. Let it also read the paragraphs they found before it answers. Right answers, against the lead that only reads their answers?",
    options: ["Clearly more", "About as many", "Clearly fewer"],
    rule: "What a hand-off drops can be what the answer needed. Decide what each agent passes on, and test it.",
  },
];
export const optionsOf = (i: number) => MISSIONS[i].options;

/** Which option the measurements make right. */
export function correctChoice(v: SplitView, i: number): number {
  const opts = optionsOf(i);
  /* "About as many" means no clear gap either way on these questions, not proof that the two are equal; the reveal shows the counts. */
  const side = (g: Versus) => opts.indexOf(!g.real ? "About as many" : g.mean > 0 ? "Clearly more" : "Clearly fewer");
  switch (MISSIONS[i].id) {
    case "agent":
      return side(v.gaps.agent);
    case "two":
      return side(v.gaps.two);
    case "cost": {
      const r = armOf(v, "split").tokens / armOf(v, "two").tokens;
      return opts.indexOf(r >= 1.6 ? "About twice or more" : r >= 1.15 ? "About a third more" : "About the same or less");
    }
    case "plus":
      return side(v.gaps.plus);
  }
}

export type SplitScene = { mission: number; picked: number | null; right: number; done: boolean };
export const newScene = (): SplitScene => ({ mission: 0, picked: null, right: 0, done: false });
export function pick(v: SplitView, s: SplitScene, i: number): SplitScene {
  if (s.done || s.picked !== null || i < 0 || i >= optionsOf(s.mission).length) return s;
  return { ...s, picked: i, right: s.right + (i === correctChoice(v, s.mission) ? 1 : 0) };
}
export const pickedRight = (v: SplitView, s: SplitScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: SplitScene): SplitScene {
  if (s.picked === null || s.done) return s;
  return s.mission + 1 >= MISSIONS.length ? { ...s, done: true } : { ...s, mission: s.mission + 1, picked: null };
}
export const pointsOf = (s: SplitScene) => 100 * s.right;
