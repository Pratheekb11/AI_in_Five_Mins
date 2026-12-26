/**
 * Ask and Act: chapter 22's game and its numbers. How to ask a model for a call
 * your code can run, how many tools it can choose from, whether it calls when
 * nothing fits, and what one more try with the error buys
 * (data/scripts/tool-calling.py, gathered by data/scripts/build-tool-calling.mjs).
 *
 * The page reads every mark (public/data/tool-calling.json) on the server and
 * hands the game a small view (actView). Every number shown is worked out here.
 */

import { type Arm, against, hits, type Versus } from "./keepOrClear";
import { fmt } from "./packTheWindow";

export { against, type Arm, fmt, hits, type Versus };

export type Form = "prose" | "native" | "constrained";
/** Marks a question: right (r), called (c), parsed as JSON (j), fits the schema (f): each a string of 1 and 0, one character a question. */
export type Marks = { right: string; called: string; json: string; fits: string; tokens: number; seconds: number };
export type ToolData = {
  n: Record<"simple" | "multiple" | "irrelevance", number>;
  models: Record<"main" | "second", string>;
  /** cut: held calls that did not parse because the token limit cut them off. */
  form: Record<"main" | "second", Record<Form, Marks> & { cut: number }>;
  /** Own tools (2 to 4), 8 and 32; picked = right function named. */
  tools: Record<"own" | "8" | "32", Marks & { picked: string; mean: number }>;
  /** Called when none fits (irrelevance) and on the simple requests, as asked and with the line added after the default system sentence; swap: the first run, where the line replaced that sentence. */
  call: Record<"main" | "second", { bare: Marks; line: Marks; simpleBare: Marks; simpleLine: Marks; swap: { line: Marks; simpleLine: Marks } }>;
  retry: { n: number; fixed: number; right: number; words: number; kinds: Record<string, number>; parts: Record<string, number>; show: { first: string; error: string; again: string }[]; second: { n: number; fixed: number; right: number; words: number } };
  errors: { main: Record<Form, Record<string, number>> };
  show: { q: string; call: string; result: string };
  line: string;
};

export const count = (s: string) => [...s].filter((c) => c === "1").length;
export const arm = (s: string): Arm => ({ marks: s, tokens: 0 });
export const gap = (a: string, b: string): Versus => against(arm(a), arm(b));
/** No call where one was needed: the complement of `called`. */
export const missed = (m: Marks) => m.called.length - count(m.called);

/* ------------------------------------------------------------- the game -- */

export type ActView = {
  n: number;
  forms: { form: Form; right: number; json: number; fits: number }[];
  /** the same, on the smaller model */
  forms2: { form: Form; right: number }[];
  /** held minus the model's own format, right calls (the plan's pair): main and second model. */
  formGaps: [Versus, Versus];
  nTools: number;
  tools: { size: "own" | "8" | "32"; right: number; picked: number; mean: number; tokens: number }[];
  /** own minus 32, right calls. */
  toolGap: Versus;
  nIrr: number;
  calls: { bare: number; line: number; swap: number; missedBare: number; missedLine: number; second: { bare: number; line: number; swap: number; missedBare: number; missedLine: number } };
  /** line minus bare on calls when none fits (negative is good), and on missed calls; main and second model. swap: the line in place of the default system sentence. */
  lineGaps: { wrongCalls: [Versus, Versus]; missed: [Versus, Versus] };
  retry: { n: number; fixed: number; right: number; words: number };
};
export const FORM_NAMES: Record<Form, string> = { prose: "Asked in plain words", native: "The model’s own tool format", constrained: "Decoding held to the schema (it must call)" };
export function actView(d: ToolData): ActView {
  const forms = (["prose", "native", "constrained"] as Form[]).map((form) => ({ form, right: count(d.form.main[form].right), json: count(d.form.main[form].json), fits: count(d.form.main[form].fits) }));
  const c = d.call.main;
  const c2 = d.call.second;
  return {
    n: d.n.simple,
    forms,
    forms2: (["prose", "native", "constrained"] as Form[]).map((form) => ({ form, right: count(d.form.second[form].right) })),
    formGaps: [gap(d.form.main.constrained.right, d.form.main.native.right), gap(d.form.second.constrained.right, d.form.second.native.right)],
    nTools: d.n.multiple,
    tools: (["own", "8", "32"] as const).map((size) => ({ size, right: count(d.tools[size].right), picked: count(d.tools[size].picked), mean: d.tools[size].mean, tokens: d.tools[size].tokens })),
    toolGap: gap(d.tools.own.right, d.tools["32"].right),
    nIrr: d.n.irrelevance,
    calls: {
      bare: count(c.bare.called),
      line: count(c.line.called),
      swap: count(c.swap.line.called),
      missedBare: missed(c.simpleBare),
      missedLine: missed(c.simpleLine),
      second: { bare: count(c2.bare.called), line: count(c2.line.called), swap: count(c2.swap.line.called), missedBare: missed(c2.simpleBare), missedLine: missed(c2.simpleLine) },
    },
    lineGaps: {
      wrongCalls: [gap(c.line.called, c.bare.called), gap(c2.line.called, c2.bare.called)],
      missed: [gap(invert(c.simpleLine.called), invert(c.simpleBare.called)), gap(invert(c2.simpleLine.called), invert(c2.simpleBare.called))],
    },
    retry: { n: d.retry.n, fixed: d.retry.fixed, right: d.retry.right, words: d.retry.words },
  };
}
export const invert = (s: string) => [...s].map((c) => (c === "1" ? "0" : "1")).join("");

export type Mission = { id: "form" | "tools" | "line" | "retry"; goal: (v: ActView) => string; options: string[]; rule: string };
export const MISSIONS: Mission[] = [
  {
    id: "form",
    goal: (v) => `${v.n} requests, each with one function to call. You ask in the model’s own tool format, then again with the decoding held to the function’s schema, so that every call is well formed. What does holding it do to the right calls?`,
    options: ["Clearly more", "About as many", "Clearly fewer"],
    rule: "Holding the decoding fixes the form, not the content. Check the values too, before you run anything.",
  },
  {
    id: "tools",
    goal: () => "Each request came with two to four functions. You add others until the model sees 32. What happens to the right calls?",
    options: ["About as many", "Clearly more", "Clearly fewer"],
    rule: "Every function you list costs tokens on every call. List the ones this request can need.",
  },
  {
    id: "line",
    goal: (v) => `${v.nIrr} requests that none of the listed functions can do. You add one line to the system message: “If none of the functions fits the request, answer in plain words and call nothing.” What happens?`,
    options: ["Fewer wrong calls, no needed call lost", "Fewer wrong calls, but it skips needed ones", "No real change"],
    rule: "A line can help, and the way you add it can undo it. Test the requests that need no tool, on the model you ship.",
  },
  {
    id: "retry",
    goal: () => "Some calls fail the check: broken JSON, a missing argument, a function that is not on the list. You send the checker’s message back once. How many are fixed?",
    options: ["Most of them", "About half", "Few of them"],
    rule: "Never run a call that fails the check, and do not count on a second try without measuring it. Fail clearly instead.",
  },
];
export const optionsOf = (i: number) => MISSIONS[i].options;
/** Which option the measurements make right; -1 when the two models part or the rule cannot tell, and the tests fail. */
export function correctChoice(v: ActView, i: number): number {
  switch (MISSIONS[i].id) {
    case "form": {
      const side = (g: Versus) => (!g.real ? 1 : g.mean > 0 ? 0 : 2);
      return side(v.formGaps[0]) === side(v.formGaps[1]) ? side(v.formGaps[0]) : -1;
    }
    case "tools": {
      const g = v.toolGap;
      return !g.real ? 0 : g.mean > 0 ? 2 : 1;
    }
    case "line": {
      const side = (k: 0 | 1) => {
        const [w, m] = [v.lineGaps.wrongCalls[k], v.lineGaps.missed[k]];
        if (!(w.real && w.mean < 0)) return 2;
        return m.real && m.mean > 0 ? 1 : 0;
      };
      return side(0) === side(1) ? side(0) : -1;
    }
    case "retry": {
      const share = v.retry.fixed / v.retry.n;
      return share >= 0.6 ? 0 : share <= 0.35 ? 2 : 1;
    }
  }
}

export type ActScene = { mission: number; picked: number | null; right: number; done: boolean };
export const newScene = (): ActScene => ({ mission: 0, picked: null, right: 0, done: false });
export function pick(v: ActView, s: ActScene, i: number): ActScene {
  if (s.done || s.picked !== null || i < 0 || i >= optionsOf(s.mission).length) return s;
  return { ...s, picked: i, right: s.right + (i === correctChoice(v, s.mission) ? 1 : 0) };
}
export const pickedRight = (v: ActView, s: ActScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: ActScene): ActScene {
  if (s.picked === null || s.done) return s;
  return s.mission + 1 >= MISSIONS.length ? { ...s, done: true } : { ...s, mission: s.mission + 1, picked: null };
}
export const pointsOf = (s: ActScene) => 100 * s.right;
