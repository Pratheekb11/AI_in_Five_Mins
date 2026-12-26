/**
 * Read the Record: chapter 31's game and its numbers. Every stored run of chapter 23's agent, sorted
 * by where it went wrong; the biggest kind of failure fixed as the plan said; the fix run on the same
 * 200 questions (data/scripts/traces.py, gathered by data/scripts/build-traces.mjs).
 *
 * The page reads public/data/traces.json on the server and hands the game a small view.
 */

import { type Arm, against, type Versus } from "./keepOrClear";

export { against, type Versus };

export type Kind = "right" | "no search" | "not found" | "found, missed";
export const KINDS: Kind[] = ["right", "no search", "not found", "found, missed"];
export const KIND_NAMES: Record<Kind, string> = { right: "Right", "no search": "Answered without searching", "not found": "Searched, never saw both facts", "found, missed": "Saw both facts, still wrong" };
export type TracesData = {
  n: number;
  fix: Kind;
  kinds: { "1.5b": Record<Kind, number>; "3b": Record<Kind, number> };
  after: Record<Kind, number>;
  ok: { agent: string; fix: string; one: string; two: string };
  reel: { q: string; gold: string; answer: string; searches: string[]; at: number };
};

export const count = (s: string) => [...s].filter((c) => c === "1").length;
const arm = (s: string): Arm => ({ marks: s, tokens: 0 });
export const gap = (a: string, b: string): Versus => against(arm(a), arm(b));

/* ------------------------------------------------------------- the game -- */

export type RecordView = {
  n: number;
  kinds: TracesData["kinds"];
  after: Record<Kind, number>;
  right: { agent: number; fix: number; one: number; two: number };
  gaps: { fix: Versus; one: Versus; two: Versus };
};

export function recordView(d: TracesData): RecordView {
  return {
    n: d.n,
    kinds: d.kinds,
    after: d.after,
    right: { agent: count(d.ok.agent), fix: count(d.ok.fix), one: count(d.ok.one), two: count(d.ok.two) },
    gaps: { fix: gap(d.ok.fix, d.ok.agent), one: gap(d.ok.fix, d.ok.one), two: gap(d.ok.two, d.ok.fix) },
  };
}

const wrongKinds: Kind[] = ["no search", "not found", "found, missed"];
const biggest = (k: Record<Kind, number>) => wrongKinds.reduce((a, b) => (k[b] > k[a] ? b : a));

export type Mission = { id: "small" | "big" | "fix" | "one"; goal: (v: RecordView) => string; options: string[]; rule: string };
export const MISSIONS: Mission[] = [
  {
    id: "small",
    goal: (v) => `Chapter 23's agent, Qwen2.5-1.5B with a search tool, got ${v.right.agent} of ${v.n} questions right. Every run was recorded, message by message. Sorting the ${v.n - v.right.agent} wrong runs by where they went wrong, which kind is biggest?`,
    options: ["Searched, never saw both facts", "Answered without searching", "Saw both facts, still wrong"],
    rule: "Count the failures by kind before you fix anything: the biggest kind is where a fix can pay most.",
  },
  {
    id: "big",
    goal: (v) => `The same agent run by the bigger Qwen2.5-3B, on the first 100 questions (${v.kinds["3b"].right} right). Its biggest kind of failure?`,
    options: ["Searched, never saw both facts", "Answered without searching", "Saw both facts, still wrong"],
    rule: "A different model fails differently. The fix that suits one may be useless for another.",
  },
  {
    id: "fix",
    goal: () => "For the 1.5B, the fix the plan chose: our code makes the first search, with the question, before the model's first turn; then it carries on as before. Right answers, against the agent as it was?",
    options: ["About as many", "Clearly fewer", "Clearly more"],
    rule: "Aim the fix at the biggest kind of failure, and measure it on the same questions.",
  },
  {
    id: "one",
    goal: () => "Last: the fixed agent against chapter 23's plainest setup, one search with the question and an answer, no loop. Right answers?",
    options: ["Clearly more", "About as many", "Clearly fewer"],
    rule: "Measure every fix against the simple version too: the loop has to earn its place.",
  },
];
export const optionsOf = (i: number) => MISSIONS[i].options;

/** Which option the measurements make right. */
export function correctChoice(v: RecordView, i: number): number {
  const opts = optionsOf(i);
  const side = (g: Versus) => opts.indexOf(!g.real ? "About as many" : g.mean > 0 ? "Clearly more" : "Clearly fewer");
  switch (MISSIONS[i].id) {
    case "small":
      return opts.indexOf(KIND_NAMES[biggest(v.kinds["1.5b"])]);
    case "big":
      return opts.indexOf(KIND_NAMES[biggest(v.kinds["3b"])]);
    case "fix":
      return side(v.gaps.fix);
    case "one":
      return side(v.gaps.one);
  }
}

export type RecordScene = { mission: number; picked: number | null; right: number; done: boolean };
export const newScene = (): RecordScene => ({ mission: 0, picked: null, right: 0, done: false });
export function pick(v: RecordView, s: RecordScene, i: number): RecordScene {
  if (s.done || s.picked !== null || i < 0 || i >= optionsOf(s.mission).length) return s;
  return { ...s, picked: i, right: s.right + (i === correctChoice(v, s.mission) ? 1 : 0) };
}
export const pickedRight = (v: RecordView, s: RecordScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: RecordScene): RecordScene {
  if (s.picked === null || s.done) return s;
  return s.mission + 1 >= MISSIONS.length ? { ...s, done: true } : { ...s, mission: s.mission + 1, picked: null };
}
export const pointsOf = (s: RecordScene) => 100 * s.right;
