/**
 * The rules of "Who's to Blame?", as pure functions. Four small graphs, one
 * per rule of backpropagation, with dealt numbers and shuffled letters; then
 * one real deep network whose measured blame the player diagnoses.
 */

import {
  backward,
  blameFormula,
  type Dealt,
  dealRound,
  fmtBlame,
  fmtExact,
  forward,
  type Graph,
  type Template,
  TEMPLATES,
} from "./blame";

export type NormKind = "vanishing" | "healthy" | "exploding";

export type NormRun = {
  id: string;
  kind: NormKind;
  gain: number;
  seed: number;
  /** Loss on the batch, before any training. */
  loss: number;
  /** Size of the blame on each layer's weights, first layer to last. */
  norms: number[];
  /** Size of each layer's weights. */
  weights: number[];
  /** Loss while actually trained with SGD: [step, loss], null once it is not a number. */
  curve: [number, number | null][];
};

export type GradData = {
  blind: number;
  network: { context: number; embed: number; width: number; hiddenLayers: number; alphabet: number; batch: number };
  init: string;
  training: { optimiser: string; rate: number; steps: number };
  runs: NormRun[];
};

/** The mistake a wrong answer is built from. */
export type Misread = "own" | "flip" | "asAdd" | "branch" | "oneUse" | "noSlope" | "throughTanh";
export type BlameOption = { value: number; kind: "right" | Misread };

export type GraphRound = {
  kind: "graph";
  template: Template;
  dealt: Dealt;
  /** The knob the question asks about. */
  target: string;
  options: BlameOption[];
};
export type NormsRound = { kind: "norms"; run: NormRun; healthy: NormRun };
export type BlameRound = GraphRound | NormsRound;

export type BlameScene = {
  rounds: BlameRound[];
  at: number;
  picked: string | null;
  score: number;
  right: number;
  streak: number;
  bestStreak: number;
  /** Indexes of the rounds answered wrong, for the recap. */
  missed: number[];
  done: boolean;
};

export const ROUND_SIZE = 5;
export const NORM_KINDS: NormKind[] = ["vanishing", "healthy", "exploding"];
const POINTS = 100;

export function newScene(): BlameScene {
  return {
    rounds: [],
    at: 0,
    picked: null,
    score: 0,
    right: 0,
    streak: 0,
    bestStreak: 0,
    missed: [],
    done: false,
  };
}

/** Every wrong answer, named for the mistake it comes from. */
export const MISREAD: Record<Misread, string> = {
  own: "its own value",
  flip: "the right size with the sign flipped",
  asAdd: "what a + would pass back",
  branch: "the value of the other branch",
  oneUse: "one of its two uses only",
  noSlope: "the blame with the tanh's slope left out",
  throughTanh: "the blame as if it went through the tanh",
};

/** Candidate wrong answers for a knob, most telling first. */
function misreads(t: Template, graph: Graph, knob: string): BlameOption[] {
  const v = forward(graph);
  const g = backward(graph)[knob];
  const slope = (id: string) => 1 - v[id] * v[id];
  const own: BlameOption = { value: v[knob], kind: "own" };
  const flip: BlameOption = { value: -g, kind: "flip" };
  switch (t.rule) {
    case "add":
      return knob === "c"
        ? [{ value: v.ab, kind: "branch" }, own, flip]
        : [own, { value: 1, kind: "asAdd" }, flip];
    case "mul":
      return [own, flip, { value: 1, kind: "asAdd" }];
    case "reuse":
      return knob === "a"
        ? [{ value: v.b, kind: "oneUse" }, { value: 1, kind: "oneUse" }, own, flip]
        : knob === "b"
          ? [own, flip, { value: 1, kind: "asAdd" }]
          : [own, { value: v.ab + v.a, kind: "branch" }, flip];
    case "tanh":
      return knob === "w"
        ? [{ value: v.x, kind: "noSlope" }, own, flip]
        : knob === "b"
          ? [{ value: 1, kind: "noSlope" }, own, { value: v.t, kind: "branch" }]
          : [{ value: v.u * slope("t"), kind: "throughTanh" }, own, flip];
  }
}

/** The real blame plus two wrong answers that print differently, shuffled. */
export function optionsFor(t: Template, graph: Graph, knob: string, rolls: number[]): BlameOption[] {
  const right: BlameOption = { value: backward(graph)[knob], kind: "right" };
  const seen = new Set([fmtExact(right.value)]);
  const wrong: BlameOption[] = [];
  for (const m of misreads(t, graph, knob)) {
    const shown = fmtExact(m.value);
    if (seen.has(shown) || wrong.length === 2) continue;
    seen.add(shown);
    wrong.push(m);
  }
  const all = [right, ...wrong];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor((rolls[i] ?? 0) * (i + 1)));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all;
}

/** A dealt graph whose chosen knob has three printable, different answers. */
function graphRound(template: Template, rolls: number[]): GraphRound {
  for (let attempt = 0; attempt < 40; attempt++) {
    const shifted = rolls.map((r) => (r + attempt * 0.381966) % 1);
    const dealt = dealRound(template, shifted.slice(0, 16));
    const target = template.knobs[Math.min(template.knobs.length - 1, Math.floor((shifted[16] ?? 0) * template.knobs.length))];
    const options = optionsFor(template, dealt.graph, target, shifted.slice(17, 20));
    if (options.length === 3) return { kind: "graph", template, dealt, target, options };
  }
  throw new Error(`no askable deal for ${template.rule}`);
}

/** Needs 100 rolls. */
export function start(rolls: number[], grads: GradData): BlameScene {
  const order = [...TEMPLATES];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor((rolls[i] ?? 0) * (i + 1)));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const graphs: BlameRound[] = order.map((template, k) => graphRound(template, rolls.slice(4 + k * 20, 24 + k * 20)));
  /* One kind at a time, evenly, then one run of it. */
  const kind = NORM_KINDS[Math.min(2, Math.floor((rolls[90] ?? 0) * 3))];
  const ofKind = grads.runs.filter((r) => r.kind === kind);
  const run = ofKind[Math.min(ofKind.length - 1, Math.floor((rolls[91] ?? 0) * ofKind.length))];
  const healthy = grads.runs.find((r) => r.kind === "healthy" && r.seed === run.seed) ?? grads.runs.find((r) => r.kind === "healthy")!;
  return { ...newScene(), rounds: [...graphs, { kind: "norms", run, healthy }] };
}

export function current(scene: BlameScene): BlameRound | undefined {
  return scene.rounds[scene.at];
}

export function answerOf(round: BlameRound): string {
  return round.kind === "graph" ? String(round.options.findIndex((o) => o.kind === "right")) : round.run.kind;
}

export function pick(scene: BlameScene, choice: string): BlameScene {
  const round = current(scene);
  if (!round || scene.done || scene.picked !== null) return scene;
  const ok = choice === answerOf(round);
  const streak = ok ? scene.streak + 1 : 0;
  return {
    ...scene,
    picked: choice,
    score: scene.score + (ok ? POINTS : 0),
    right: scene.right + (ok ? 1 : 0),
    streak,
    bestStreak: Math.max(scene.bestStreak, streak),
    missed: ok ? scene.missed : [...scene.missed, scene.at],
  };
}

export function next(scene: BlameScene): BlameScene {
  if (scene.picked === null) return scene;
  const at = scene.at + 1;
  if (at >= scene.rounds.length) return { ...scene, done: true };
  return { ...scene, at, picked: null };
}

/* ------------------------------------------------------------ the words -- */

function spelled(r: GraphRound, knob: string): string {
  const f = blameFormula(r.template, r.dealt.graph, knob, r.dealt.names);
  const name = r.dealt.names[knob];
  const value = fmtExact(f.value);
  if (f.symbols === value) return `${name}'s blame is ${value}`;
  if (f.numbers === value || f.numbers === `(${value})`) return `${name}'s blame is ${f.symbols} = ${value}`;
  return `${name}'s blame is ${f.symbols} = ${f.numbers} = ${value}`;
}

/** What this round's rule is, said with this round's own numbers. */
export function ruleLine(r: GraphRound): string {
  const v = forward(r.dealt.graph);
  const n = r.dealt.names;
  switch (r.template.rule) {
    case "add":
      return `+ passes blame through as it is, so ${n.c} gets 1. × hands each side the other side's value instead, and that can be more than 1 or less.`;
    case "mul":
      return "A knob's own size does not set its blame. What it is multiplied by does.";
    case "reuse":
      return `${n.a} is used twice, so its two blames add up: ${fmtBlame(v.b)} from the × (${n.b}'s value) and 1 from the +.`;
    case "tanh": {
      const out = v.t;
      const slope = 1 - out * out;
      const shown = Math.abs(out) > 0.9999 ? `${out < 0 ? "−" : ""}0.9999…` : out.toFixed(4).replace("-", "−");
      return Math.abs(out) > 0.99
        ? `The tanh is flat here (out = ${shown}), so 1 − out² is only ${fmtExact(slope)}: w and b get almost nothing through it. v's path has no tanh, so its blame is just u = ${fmtBlame(v.u)}. That is a vanishing gradient.`
        : `The tanh is not flat here (out = ${shown}), so 1 − out² = ${fmtBlame(slope)}: blame does get through to w and b.`;
    }
  }
}

/** Why a wrong answer is wrong, in this round's own numbers. */
function whyWrong(r: GraphRound, o: BlameOption): string {
  const n = r.dealt.names[r.target];
  const v = forward(r.dealt.graph);
  switch (o.kind) {
    case "own":
      return `That is ${n}'s own value. A knob's blame is not its size: it is what the rest of the graph does with it.`;
    case "flip":
      return "Right size, wrong sign: the signs multiply along the way too.";
    case "asAdd":
      return `That is what a + would pass back. ${n} goes into a ×, which passes back the other side's value.`;
    case "branch":
      return "That is the value of another box. A + passes blame straight through, unchanged.";
    case "oneUse":
      return `That counts only one of ${n}'s two uses. The blames from both add up.`;
    case "noSlope":
      return `That skips the tanh. Blame coming back through a tanh is multiplied by 1 − out², here ${fmtExact(1 - v.t * v.t)}.`;
    case "throughTanh":
      return "v's path does not go through the tanh, so nothing shrinks its blame on the way.";
    default:
      return "";
  }
}

/** Teaches back the pick: what the picked number was, then the real blame. */
export function verdictLine(r: GraphRound, choice: string): string {
  const picked = r.options[Number(choice)];
  const real = spelled(r, r.target);
  if (!picked || picked.kind === "right") return `${real}.`;
  return `You picked ${fmtExact(picked.value)}. ${whyWrong(r, picked)} ${real}.`;
}

/** Which way the asked-about knob should turn to make the output smaller. */
export function turnLine(r: GraphRound): string {
  const name = r.dealt.names[r.target];
  const blame = backward(r.dealt.graph)[r.target];
  const b = fmtExact(blame);
  if (Math.abs(blame) < 1e-4) return `Which way: its blame is ${b}, so training would barely move ${name} at all.`;
  return blame > 0
    ? `Which way: blame ${b} is positive, so turning ${name} up raises the output. In training the output is the loss, so turn it down: ${name} − rate × ${b}.`
    : `Which way: blame ${b} is negative, so turning ${name} up lowers the output. In training the output is the loss, so turn it up: ${name} − rate × (${b}).`;
}

/** Each layer's blame as a percentage of its weights' size. */
export function normsReading(run: NormRun): { percents: number[]; low: number; high: number } {
  const percents = run.norms.map((g, i) => (100 * g) / run.weights[i]);
  return { percents, low: Math.min(...percents), high: Math.max(...percents) };
}

export type NudgeEffect = { knob: string; before: number; change: number };

/** The proof: nudge each knob by `by`, re-run the graph, report the change. */
export function nudgeEffects(t: Template, graph: Graph, by: number): NudgeEffect[] {
  const before = forward(graph)[graph.output];
  return t.knobs.map((knob) => {
    const after = forward({
      ...graph,
      nodes: graph.nodes.map((n) =>
        n.id === knob && n.op === "leaf" ? { ...n, value: n.value + by } : n,
      ),
    })[graph.output];
    return { knob, before, change: after - before };
  });
}
