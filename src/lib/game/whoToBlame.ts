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
  guiltiest,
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
};

export type GradData = {
  blind: number;
  network: { context: number; embed: number; width: number; hiddenLayers: number; alphabet: number; batch: number };
  init: string;
  runs: NormRun[];
};

export type GraphRound = { kind: "graph"; template: Template; dealt: Dealt };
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

/** Needs 80 rolls. */
export function start(rolls: number[], grads: GradData): BlameScene {
  const order = [...TEMPLATES];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor((rolls[i] ?? 0) * (i + 1)));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const graphs: BlameRound[] = order.map((template, k) => ({
    kind: "graph",
    template,
    dealt: dealRound(template, rolls.slice(4 + k * 16, 20 + k * 16)),
  }));
  /* One kind at a time, evenly, then one run of it. */
  const kind = NORM_KINDS[Math.min(2, Math.floor((rolls[70] ?? 0) * 3))];
  const ofKind = grads.runs.filter((r) => r.kind === kind);
  const run = ofKind[Math.min(ofKind.length - 1, Math.floor((rolls[71] ?? 0) * ofKind.length))];
  const healthy = grads.runs.find((r) => r.kind === "healthy" && r.seed === run.seed) ?? grads.runs.find((r) => r.kind === "healthy")!;
  return { ...newScene(), rounds: [...graphs, { kind: "norms", run, healthy }] };
}

export function current(scene: BlameScene): BlameRound | undefined {
  return scene.rounds[scene.at];
}

export function answerOf(round: BlameRound): string {
  return round.kind === "graph" ? guiltiest(round.template, round.dealt.graph) : round.run.kind;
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

/** Teaches back the pick: its blame, spelled out, against the answer's. */
export function verdictLine(r: GraphRound, choice: string): string {
  const answer = guiltiest(r.template, r.dealt.graph);
  if (choice === answer) return `${spelled(r, answer)}, the biggest.`;
  return `You picked ${r.dealt.names[choice]}. ${spelled(r, choice)}. ${spelled(r, answer)}.`;
}

/** Which way the guiltiest knob should turn to make the output smaller. */
export function turnLine(r: GraphRound): string {
  const answer = guiltiest(r.template, r.dealt.graph);
  const name = r.dealt.names[answer];
  const blame = backward(r.dealt.graph)[answer];
  const b = fmtBlame(blame);
  return blame > 0
    ? `Which way: blame ${b} is positive, so turning ${name} up raises the output. In training the output is the loss, so turn it down: ${name} − 0.01 × ${b}.`
    : `Which way: blame ${b} is negative, so turning ${name} up lowers the output. In training the output is the loss, so turn it up: ${name} − 0.01 × (${b}).`;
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
