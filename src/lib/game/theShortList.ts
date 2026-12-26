/**
 * The Short List: chapter 26's game and its numbers. 200 requests of the
 * Berkeley Function Calling Leaderboard, each with 32 functions to choose from,
 * answered three ways by Qwen2.5-1.5B: every function in full up front; a menu
 * of names and one-line descriptions first, then the chosen one in full; a menu,
 * then up to three in full (data/scripts/disclosure.py, gathered by
 * data/scripts/build-disclosure.mjs).
 *
 * The page reads every mark (public/data/disclosure.json) on the server and
 * hands the game a small view (shortListView). Every number shown is worked out here.
 */

import { type Arm, against, type Versus } from "./keepOrClear";
import { fmt } from "./packTheWindow";

export { against, fmt, type Versus };

export type ListArm = "all" | "names" | "names3";
type ArmData = { right: string; hit: string; called: string; tokens: number; seconds: number; median: number; picked: number | null; none: number | null };
export type DisclosureData = {
  n: number;
  model: string;
  tools: number;
  arms: Record<ListArm, ArmData>;
  /** not planned: requests where both ways chose the right function, and right calls each way on them */
  bothHit: { n: number; all: number; names: number };
  reel: { q: string; menu: string[]; more: number; want: string; step1: string; call: string; tokensNames: number; tokensAll: number; at: number };
};

export const count = (s: string) => [...s].filter((c) => c === "1").length;
const arm = (s: string): Arm => ({ marks: s, tokens: 0 });
export const gap = (a: string, b: string): Versus => against(arm(a), arm(b));
export const LIST_NAMES: Record<ListArm, string> = { all: "Every tool in full, up front", names: "A menu first, then one tool in full", names3: "A menu first, then up to three in full" };

/* ------------------------------------------------------------- the game -- */

export type ShortListView = {
  n: number;
  tools: number;
  arms: { arm: ListArm; right: number; hit: number; tokens: number; seconds: number }[];
  gaps: { names: Versus; names3: Versus; three: Versus };
};

export function shortListView(d: DisclosureData): ShortListView {
  return {
    n: d.n,
    tools: d.tools,
    arms: (["all", "names", "names3"] as ListArm[]).map((a) => ({ arm: a, right: count(d.arms[a].right), hit: count(d.arms[a].hit), tokens: d.arms[a].tokens, seconds: d.arms[a].median })),
    gaps: { names: gap(d.arms.names.right, d.arms.all.right), names3: gap(d.arms.names3.right, d.arms.all.right), three: gap(d.arms.names3.right, d.arms.names.right) },
  };
}

export const armOf = (v: ShortListView, a: ListArm) => v.arms.find((x) => x.arm === a)!;

export type Mission = { id: "tokens" | "names" | "hit" | "three"; goal: (v: ShortListView) => string; options: string[]; rule: string };
export const MISSIONS: Mission[] = [
  {
    id: "tokens",
    goal: (v) =>
      `The model has ${v.tools} functions it could call. One way, every function goes in the prompt in full: its description and every parameter, each described. The other, it first sees a menu (each name and its one-line description, no parameters), names one, and only then gets that one in full. Tokens read for each request, the menu way, both steps together?`,
    options: ["About the same", "About half", "About a fifth"],
    rule: "Parameters and their descriptions are most of a tool's definition, and a prompt pays for every one on every request, used or not.",
  },
  {
    id: "names",
    goal: (v) => `On ${v.n} requests, each with one right function among the ${v.tools}: right calls the menu way, against every tool in full up front?`,
    options: ["Clearly more", "Clearly fewer", "About as many"],
    rule: "Showing less saves tokens only if the model still picks the right tool. Measure both.",
  },
  {
    id: "hit",
    goal: (v) => `In the menu step, how often did the model name the right function, of ${v.n}?`,
    options: ["Fewer than half", "Nine times in ten or more", "Between half and nine in ten"],
    rule: "A one-line menu is all it has to choose from, so each line has to say what the tool is for.",
  },
  {
    id: "three",
    goal: () => "Last: let it name up to three from the menu, and give it all three in full. Right calls, against naming just one?",
    options: ["About as many", "Clearly more", "Clearly fewer"],
    rule: "A wider short list is a hedge against a wrong pick. Whether it pays is a question for your own requests.",
  },
];
export const optionsOf = (i: number) => MISSIONS[i].options;

/** Which option the measurements make right. */
export function correctChoice(v: ShortListView, i: number): number {
  const opts = optionsOf(i);
  const side = (g: Versus) => opts.indexOf(!g.real ? "About as many" : g.mean > 0 ? "Clearly more" : "Clearly fewer");
  switch (MISSIONS[i].id) {
    case "tokens": {
      const r = armOf(v, "names").tokens / armOf(v, "all").tokens;
      return opts.indexOf(r < 0.35 ? "About a fifth" : r < 0.75 ? "About half" : "About the same");
    }
    case "names":
      return side(v.gaps.names);
    case "hit": {
      const h = armOf(v, "names").hit / v.n;
      return opts.indexOf(h >= 0.9 ? "Nine times in ten or more" : h >= 0.5 ? "Between half and nine in ten" : "Fewer than half");
    }
    case "three":
      return side(v.gaps.three);
  }
}

export type ListScene = { mission: number; picked: number | null; right: number; done: boolean };
export const newScene = (): ListScene => ({ mission: 0, picked: null, right: 0, done: false });
export function pick(v: ShortListView, s: ListScene, i: number): ListScene {
  if (s.done || s.picked !== null || i < 0 || i >= optionsOf(s.mission).length) return s;
  return { ...s, picked: i, right: s.right + (i === correctChoice(v, s.mission) ? 1 : 0) };
}
export const pickedRight = (v: ShortListView, s: ListScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: ListScene): ListScene {
  if (s.picked === null || s.done) return s;
  return s.mission + 1 >= MISSIONS.length ? { ...s, done: true } : { ...s, mission: s.mission + 1, picked: null };
}
export const pointsOf = (s: ListScene) => 100 * s.right;
