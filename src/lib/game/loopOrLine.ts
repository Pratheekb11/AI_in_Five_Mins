/**
 * Loop or Line: chapter 23's game and its numbers. The same 200 questions that
 * need two facts, answered four ways: from memory, after one search our code
 * runs, after two searches our code runs (the model writes the second query),
 * and by an agent that decides for itself when to search and when to answer
 * (data/scripts/agents.py, gathered by data/scripts/build-agents.mjs).
 *
 * The page reads every mark (public/data/agents.json) on the server and hands
 * the game a small view (loopView). Every number shown is worked out here.
 */

import { type Arm, against, type Versus } from "./keepOrClear";
import { fmt } from "./packTheWindow";

export { against, fmt, type Versus };

export type ArmName = "closed" | "one" | "two" | "agent";
export type ArmMarks = { ok: string; f1: string; both: string; tokensIn: number; tokensOut: number; seconds: number; calls: number };
export type AgentData = {
  n: number;
  nCheck: number;
  library: number;
  models: { main: string; check: string };
  arms: Record<ArmName, ArmMarks>;
  /** searched: one character a question, did the agent search at all. */
  agent: { searched: string; searches: Record<string, number>; stops: Record<string, number>; unreadable: number; okSearched: number; okNot: number };
  /** The larger model on the first nCheck questions. */
  check: { one: ArmMarks; agent: ArmMarks; searched: string; searches: Record<string, number> };
  show: { q: string; gold: string; call: string; query: string; found: string; answer: string };
  examples: { q: string; gold: string; closed: string; one: string; two: string; agent: string; searched: boolean; ok: Record<ArmName, boolean> }[];
};

export const count = (s: string) => [...s].filter((c) => c === "1").length;
const arm = (s: string): Arm => ({ marks: s, tokens: 0 });
export const gap = (a: string, b: string): Versus => against(arm(a), arm(b));
export const ARM_NAMES: Record<ArmName, string> = { closed: "From memory, no search", one: "One search, then answer", two: "Two searches, then answer", agent: "Agent: it decides" };

/* ------------------------------------------------------------- the game -- */

export type LoopView = {
  n: number;
  arms: { arm: ArmName; right: number; tokens: number; seconds: number; calls: number; both: number }[];
  /** one − closed, two − one, agent − two (right answers). */
  gaps: { search: Versus; second: Versus; agent: Versus };
  searched: number;
  searches: Record<string, number>;
  okSearched: number;
  okNot: number;
  check: { n: number; one: number; agent: number; searched: number; main: { one: number; agent: number; searched: number } };
};

export function loopView(d: AgentData): LoopView {
  const first = (s: string) => s.slice(0, d.nCheck);
  return {
    n: d.n,
    arms: (["closed", "one", "two", "agent"] as ArmName[]).map((a) => ({ arm: a, right: count(d.arms[a].ok), tokens: Math.round(d.arms[a].tokensIn + d.arms[a].tokensOut), seconds: d.arms[a].seconds, calls: d.arms[a].calls, both: count(d.arms[a].both) })),
    gaps: { search: gap(d.arms.one.ok, d.arms.closed.ok), second: gap(d.arms.two.ok, d.arms.one.ok), agent: gap(d.arms.agent.ok, d.arms.two.ok) },
    searched: count(d.agent.searched),
    searches: d.agent.searches,
    okSearched: d.agent.okSearched,
    okNot: d.agent.okNot,
    check: {
      n: d.nCheck,
      one: count(d.check.one.ok),
      agent: count(d.check.agent.ok),
      searched: count(d.check.searched),
      main: { one: count(first(d.arms.one.ok)), agent: count(first(d.arms.agent.ok)), searched: count(first(d.agent.searched)) },
    },
  };
}

export type Mission = { id: "search" | "second" | "agent" | "used"; goal: (v: LoopView) => string; options: string[]; rule: string };
export const MISSIONS: Mission[] = [
  {
    id: "search",
    goal: (v) => `${v.n} questions that need two facts, like “What year did the director of this film die?”. First the model answers from memory. Then your code searches a library first and puts the 3 best paragraphs in front of it. Right answers?`,
    options: ["Clearly more", "About as many", "Clearly fewer"],
    rule: "A model cannot know what is only in your documents. Put the passage in front of it.",
  },
  {
    id: "second",
    goal: () => "Your code searches with the question, shows the model 2 paragraphs and asks what to look up next. It searches again with that, and the model answers from all 4. Against one search of 3 paragraphs?",
    options: ["About as many", "Clearly fewer", "Clearly more"],
    rule: "When a question needs one fact to find the next, a fixed second step is easy to add and easy to test, though it doubles the calls.",
  },
  {
    id: "agent",
    goal: () => "Now no fixed steps. The model gets a search tool and the question, and decides: search, as often as it likes up to 6 times, or answer. Against the two-search workflow?",
    options: ["Clearly more", "Clearly fewer", "About as many"],
    rule: "Freedom is not skill. Compare an agent with the plain workflow on the same questions before you ship it.",
  },
  {
    id: "used",
    goal: (v) => `From memory the model got ${v.arms[0].right} of ${v.n}. As an agent, free to search as often as it liked, how often did it search?`,
    options: ["Almost every time", "Most of the time", "Under half the time"],
    rule: "Log what your agent does, not only what it answers: how often it calls each tool, and when it stops.",
  },
];
export const optionsOf = (i: number) => MISSIONS[i].options;

/** Which option the measurements make right. */
export function correctChoice(v: LoopView, i: number): number {
  const opts = optionsOf(i);
  const side = (g: Versus) => opts.indexOf(!g.real ? "About as many" : g.mean > 0 ? "Clearly more" : "Clearly fewer");
  switch (MISSIONS[i].id) {
    case "search":
      return side(v.gaps.search);
    case "second":
      return side(v.gaps.second);
    case "agent":
      return side(v.gaps.agent);
    case "used": {
      const share = v.searched / v.n;
      return share >= 0.8 ? 0 : share >= 0.5 ? 1 : 2;
    }
  }
}

export type LoopScene = { mission: number; picked: number | null; right: number; done: boolean };
export const newScene = (): LoopScene => ({ mission: 0, picked: null, right: 0, done: false });
export function pick(v: LoopView, s: LoopScene, i: number): LoopScene {
  if (s.done || s.picked !== null || i < 0 || i >= optionsOf(s.mission).length) return s;
  return { ...s, picked: i, right: s.right + (i === correctChoice(v, s.mission) ? 1 : 0) };
}
export const pickedRight = (v: LoopView, s: LoopScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: LoopScene): LoopScene {
  if (s.picked === null || s.done) return s;
  return s.mission + 1 >= MISSIONS.length ? { ...s, done: true } : { ...s, mission: s.mission + 1, picked: null };
}
export const pointsOf = (s: LoopScene) => 100 * s.right;
