/**
 * Tune the Loop: chapter 24's game and its numbers. Qwen2.5-3B as an agent on
 * the first 100 questions of chapter 23, changing one part of the loop at a time
 * (data/scripts/agents.py parts, gathered by data/scripts/build-agent-parts.mjs),
 * and four real recorded runs of the chapter's script.
 *
 * The page reads every mark (public/data/agent-parts.json) on the server and
 * hands the game a small view (tuneView). Every number shown is worked out here.
 */

import { type Arm, against, type Versus } from "./keepOrClear";

export { against, type Versus };

export type PartName = "limit2" | "limit12" | "noerrors" | "nonames" | "three";
export type PartMarks = { ok: string; both: string; searches: Record<string, number>; stops: Record<string, number>; unreadable: number; calls: number; tokens: number };
export type Message = { role: "user" | "assistant" | "tool"; content: string; call?: string };
export type PartsData = { n: number; model: string; base: PartMarks; parts: Record<PartName, PartMarks>; oneSearch: { ok: string; both: string }; runs: Message[][]; notes: string[] };

export const count = (s: string) => [...s].filter((c) => c === "1").length;
const arm = (s: string): Arm => ({ marks: s, tokens: 0 });
export const gap = (a: string, b: string): Versus => against(arm(a), arm(b));
export const PART_NAMES: Record<PartName | "base", string> = {
  base: "As in chapter 23: 6 searches, 2 paragraphs, titles, error messages",
  limit2: "At most 2 searches",
  limit12: "At most 12 searches",
  noerrors: "No error message for a broken call",
  nonames: "Paragraphs without their titles",
  three: "3 paragraphs a search",
};
/** Runs that searched more than once. */
export const again = (m: PartMarks) => Object.entries(m.searches).reduce((a, [k, n]) => a + (Number(k) > 1 ? n : 0), 0);

/* ------------------------------------------------------------- the game -- */

export type TuneView = {
  n: number;
  base: { right: number; again: number; calls: number; tokens: number; both: number };
  parts: Record<PartName, { right: number; again: number; limit: number; calls: number; tokens: number; both: number; gap: Versus }>;
  /** 3 paragraphs against 2: both needed paragraphs seen. */
  seen: Versus;
  /** Not planned: the 3-paragraph agent against chapter 23's one-search workflow, right answers. */
  workflow: { right: number; both: number; gap: Versus };
};

export function tuneView(d: PartsData): TuneView {
  const one = (m: PartMarks) => ({ right: count(m.ok), again: again(m), calls: m.calls, tokens: m.tokens, both: count(m.both) });
  const parts = {} as TuneView["parts"];
  for (const p of Object.keys(d.parts) as PartName[]) parts[p] = { ...one(d.parts[p]), limit: d.parts[p].stops.limit ?? 0, gap: gap(d.parts[p].ok, d.base.ok) };
  return { n: d.n, base: one(d.base), parts, seen: gap(d.parts.three.both, d.base.both), workflow: { right: count(d.oneSearch.ok), both: count(d.oneSearch.both), gap: gap(d.parts.three.ok, d.oneSearch.ok) } };
}

export type Mission = { id: "limit" | "more" | "seen" | "workflow"; goal: (v: TuneView) => string; options: string[]; rule: string };
export const MISSIONS: Mission[] = [
  {
    id: "limit",
    goal: (v) => `Qwen2.5-3B as an agent, ${v.n} questions that need two facts each, at most 6 searches a run. You lower the limit to 2. How many runs hit the new limit?`,
    options: ["Most of them", "About a quarter", "Very few"],
    rule: "A limit you never reach changes nothing. Look at how many searches your runs actually make before you tune it.",
  },
  {
    id: "more",
    goal: () => "Now the other way: up to 12 searches a run. Right answers, against 6?",
    options: ["About as many", "Clearly more", "Clearly fewer"],
    rule: "A higher limit only helps an agent that wants to keep going.",
  },
  {
    id: "seen",
    goal: () => "Back to 6. Each search returned 2 paragraphs; you make it 3. How often do both paragraphs a question needs reach the model?",
    options: ["About as often", "Clearly less often", "Clearly more often"],
    rule: "Count what the tool found separately from what the model answered.",
  },
  {
    id: "workflow",
    goal: (v) => `That agent, with 3 paragraphs a search, against chapter 23’s fixed workflow on the same model: one search with the question, 3 paragraphs, answer. The workflow saw both paragraphs in ${v.workflow.both} runs. Right answers of the agent?`,
    options: ["Clearly more", "Clearly fewer", "About as many"],
    rule: "Finding is not answering. Race any change to your agent against the plain workflow too.",
  },
];
export const optionsOf = (i: number) => MISSIONS[i].options;

/** Which option the measurements make right. */
export function correctChoice(v: TuneView, i: number): number {
  const opts = optionsOf(i);
  const side = (g: Versus) => opts.indexOf(!g.real ? "About as many" : g.mean > 0 ? "Clearly more" : "Clearly fewer");
  switch (MISSIONS[i].id) {
    case "limit": {
      const share = v.parts.limit2.limit / v.n;
      return share >= 0.5 ? 0 : share >= 0.15 ? 1 : 2;
    }
    case "more":
      return side(v.parts.limit12.gap);
    case "seen":
      return opts.indexOf(!v.seen.real ? "About as often" : v.seen.mean > 0 ? "Clearly more often" : "Clearly less often");
    case "workflow":
      return side(v.workflow.gap);
  }
}

export type TuneScene = { mission: number; picked: number | null; right: number; done: boolean };
export const newScene = (): TuneScene => ({ mission: 0, picked: null, right: 0, done: false });
export function pick(v: TuneView, s: TuneScene, i: number): TuneScene {
  if (s.done || s.picked !== null || i < 0 || i >= optionsOf(s.mission).length) return s;
  return { ...s, picked: i, right: s.right + (i === correctChoice(v, s.mission) ? 1 : 0) };
}
export const pickedRight = (v: TuneView, s: TuneScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: TuneScene): TuneScene {
  if (s.picked === null || s.done) return s;
  return s.mission + 1 >= MISSIONS.length ? { ...s, done: true } : { ...s, mission: s.mission + 1, picked: null };
}
export const pointsOf = (s: TuneScene) => 100 * s.right;
