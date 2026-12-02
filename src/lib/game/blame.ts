/**
 * A tiny automatic-differentiation engine, in the shape of Karpathy's
 * micrograd, plus the four small graphs the "Who's to blame?" game deals.
 *
 * Everything here is exact arithmetic on the numbers dealt: the blame on each
 * knob is computed by backpropagation, and `numericBlame` checks it the slow
 * way, by nudging each knob and measuring.
 */

/* ------------------------------------------------------------------ types -- */

export type Op = "leaf" | "add" | "mul" | "tanh";

export type GraphNode =
  | { id: string; op: "leaf"; value: number }
  | { id: string; op: "add" | "mul"; inputs: [string, string] }
  | { id: string; op: "tanh"; inputs: [string] };

/** Nodes in an order where every input comes before what uses it. */
export type Graph = { nodes: GraphNode[]; output: string };

export type Values = Record<string, number>;

/* ---------------------------------------------------------------- engine -- */

export function forward(graph: Graph): Values {
  const v: Values = {};
  for (const n of graph.nodes) {
    if (n.op === "leaf") v[n.id] = n.value;
    else if (n.op === "add") v[n.id] = v[n.inputs[0]] + v[n.inputs[1]];
    else if (n.op === "mul") v[n.id] = v[n.inputs[0]] * v[n.inputs[1]];
    else v[n.id] = Math.tanh(v[n.inputs[0]]);
  }
  return v;
}

/**
 * Blame flows backward from the output, which starts with 1. Each node hands
 * its blame to its inputs multiplied by its local slope, and an input used
 * more than once collects the sum.
 */
export function backward(graph: Graph): Values {
  const v = forward(graph);
  const g: Values = Object.fromEntries(graph.nodes.map((n) => [n.id, 0]));
  g[graph.output] = 1;
  for (const n of [...graph.nodes].reverse()) {
    if (n.op === "add") {
      g[n.inputs[0]] += g[n.id];
      g[n.inputs[1]] += g[n.id];
    } else if (n.op === "mul") {
      g[n.inputs[0]] += v[n.inputs[1]] * g[n.id];
      g[n.inputs[1]] += v[n.inputs[0]] * g[n.id];
    } else if (n.op === "tanh") {
      g[n.inputs[0]] += (1 - v[n.id] * v[n.id]) * g[n.id];
    }
  }
  return g;
}

/** The slow way: nudge each leaf up and down a hair and measure the output. */
export function numericBlame(graph: Graph, h = 1e-6): Values {
  const out: Values = {};
  for (const n of graph.nodes) {
    if (n.op !== "leaf") continue;
    const at = (delta: number) =>
      forward({
        ...graph,
        nodes: graph.nodes.map((m) =>
          m.id === n.id && m.op === "leaf" ? { ...m, value: m.value + delta } : m,
        ),
      })[graph.output];
    out[n.id] = (at(h) - at(-h)) / (2 * h);
  }
  return out;
}

/* ------------------------------------------------------------- templates -- */

export type Rule = "add" | "mul" | "reuse" | "tanh";

/** One factor of a blame formula: a leaf's value, a constant, or a tanh's slope. */
export type Factor = string | number | { slope: string };

export type Template = {
  rule: Rule;
  /** The leaves a player chooses between. */
  knobs: string[];
  /** Leaves that are fixed inputs, not knobs. */
  inputs: string[];
  /** Candidate values per leaf; the deal picks one of each. */
  choices: Record<string, number[]>;
  /** The graph with every leaf at 0; the deal fills the leaves in. */
  shape: GraphNode[];
  output: string;
  /** Where each node sits in the drawing, on a 0..1 grid. */
  layout: Record<string, [number, number]>;
  /** How each operation node is labelled in the drawing. */
  labels: Record<string, string>;
  /** Each knob's blame as a sum of products, for the reveal to spell out. */
  formula: Record<string, Factor[][]>;
  /** Shuffle the knobs' letters each deal, so a letter or a position is no tell. */
  shuffleNames: boolean;
};

const PAIR = [-3, -2, -0.5, -0.3, 0.3, 0.5, 2, 3];
const ANY = [-4, -3, -2, -1, 1, 2, 3, 4];
const MUL = [-3, -2, -1, -0.5, 0.5, 1, 2, 3];

export const TEMPLATES: Template[] = [
  {
    rule: "add",
    knobs: ["a", "b", "c"],
    inputs: [],
    choices: { a: PAIR, b: PAIR, c: ANY },
    shape: [
      { id: "a", op: "leaf", value: 0 },
      { id: "b", op: "leaf", value: 0 },
      { id: "c", op: "leaf", value: 0 },
      { id: "ab", op: "mul", inputs: ["a", "b"] },
      { id: "y", op: "add", inputs: ["ab", "c"] },
    ],
    output: "y",
    layout: { a: [0, 0], b: [0, 0.5], c: [0, 1], ab: [0.5, 0.25], y: [1, 0.6] },
    labels: { ab: "×", y: "+" },
    formula: { a: [["b"]], b: [["a"]], c: [[1]] },
    shuffleNames: true,
  },
  {
    rule: "mul",
    knobs: ["a", "b", "c"],
    inputs: [],
    choices: { a: MUL, b: MUL, c: MUL },
    shape: [
      { id: "a", op: "leaf", value: 0 },
      { id: "b", op: "leaf", value: 0 },
      { id: "c", op: "leaf", value: 0 },
      { id: "ab", op: "mul", inputs: ["a", "b"] },
      { id: "y", op: "mul", inputs: ["ab", "c"] },
    ],
    output: "y",
    layout: { a: [0, 0], b: [0, 0.5], c: [0, 1], ab: [0.5, 0.25], y: [1, 0.6] },
    labels: { ab: "×", y: "×" },
    formula: { a: [["b", "c"]], b: [["a", "c"]], c: [["a", "b"]] },
    shuffleNames: true,
  },
  {
    rule: "reuse",
    knobs: ["a", "b", "c"],
    inputs: [],
    choices: { a: [-3, -2, -0.5, 0.5, 2, 3], b: [-3, -2, -1.5, -0.5, 0.5, 1, 2], c: ANY },
    shape: [
      { id: "a", op: "leaf", value: 0 },
      { id: "b", op: "leaf", value: 0 },
      { id: "c", op: "leaf", value: 0 },
      { id: "ab", op: "mul", inputs: ["a", "b"] },
      { id: "s", op: "add", inputs: ["ab", "a"] },
      { id: "y", op: "add", inputs: ["s", "c"] },
    ],
    output: "y",
    layout: { b: [0, 0], a: [0, 0.5], c: [0, 1], ab: [0.35, 0.2], s: [0.65, 0.4], y: [1, 0.65] },
    labels: { ab: "×", s: "+", y: "+" },
    formula: { a: [["b"], [1]], b: [["a"]], c: [[1]] },
    shuffleNames: true,
  },
  {
    rule: "tanh",
    knobs: ["w", "b", "v"],
    inputs: ["x", "u"],
    choices: {
      x: [1, 2],
      w: [-1.5, -1, 1, 1.5],
      b: [-3, -2, 0, 2, 3],
      u: [0.3, 0.5, 1, 1.5],
      v: [-1, 1, 2],
    },
    shape: [
      { id: "x", op: "leaf", value: 0 },
      { id: "w", op: "leaf", value: 0 },
      { id: "b", op: "leaf", value: 0 },
      { id: "u", op: "leaf", value: 0 },
      { id: "v", op: "leaf", value: 0 },
      { id: "xw", op: "mul", inputs: ["x", "w"] },
      { id: "n", op: "add", inputs: ["xw", "b"] },
      { id: "t", op: "tanh", inputs: ["n"] },
      { id: "uv", op: "mul", inputs: ["u", "v"] },
      { id: "y", op: "add", inputs: ["t", "uv"] },
    ],
    output: "y",
    layout: {
      x: [0, 0], w: [0, 0.25], b: [0, 0.5], u: [0, 0.75], v: [0, 1],
      xw: [0.25, 0.12], n: [0.5, 0.3], t: [0.75, 0.3], uv: [0.5, 0.87], y: [1, 0.6],
    },
    labels: { xw: "×", n: "+", t: "tanh", uv: "×", y: "+" },
    formula: { w: [["x", { slope: "t" }]], b: [[{ slope: "t" }]], v: [["u"]] },
    shuffleNames: false,
  },
];

function fill(t: Template, pick: (leaf: string, k: number) => number): Graph {
  return {
    output: t.output,
    nodes: t.shape.map((n) =>
      n.op === "leaf"
        ? { ...n, value: t.choices[n.id][pick(n.id, t.choices[n.id].length)] }
        : n,
    ),
  };
}

/** How clearly the top knob out-blames the runner-up. */
export function margin(t: Template, graph: Graph): number {
  const g = backward(graph);
  const sizes = t.knobs.map((k) => Math.abs(g[k])).sort((a, b) => b - a);
  return sizes[0] - sizes[1];
}

/**
 * Picks a value for every leaf from the rolls, retrying with later rolls until
 * one knob clearly carries the most blame. Deterministic for given rolls.
 */
export function dealGraph(t: Template, rolls: number[]): Graph {
  const leaves = t.shape.filter((n) => n.op === "leaf").map((n) => n.id);
  for (let attempt = 0; attempt < 200; attempt++) {
    const graph = fill(t, (leaf, k) => {
      const i = leaves.indexOf(leaf);
      const r = rolls[(attempt * leaves.length + i) % Math.max(rolls.length, 1)] ?? 0;
      return Math.floor(((r + attempt * 0.618034 * (i + 1)) % 1) * k);
    });
    if (margin(t, graph) > 0.25) return graph;
  }
  /* Exhaustive fallback in a fixed order, so the deal never fails. */
  const sizes = leaves.map((l) => t.choices[l].length);
  const total = sizes.reduce((a, b) => a * b, 1);
  for (let code = 0; code < total; code++) {
    let rest = code;
    const graph = fill(t, (_leaf, k) => {
      const i = rest % k;
      rest = Math.floor(rest / k);
      return i;
    });
    if (margin(t, graph) > 0.25) return graph;
  }
  throw new Error(`no clear deal for ${t.rule}`);
}

export type Dealt = {
  graph: Graph;
  /** The letter each knob is shown under this time. */
  names: Record<string, string>;
  /** The knobs in the order their buttons appear. */
  order: string[];
};

function shuffled<T>(xs: T[], rolls: number[]): T[] {
  const out = xs.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor((rolls[i] ?? 0) * (i + 1)));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * A graph, the letters its knobs wear, and the order of the buttons. Needs
 * 16 rolls: the first 10 deal the numbers, the last 6 the letters and order.
 */
export function dealRound(t: Template, rolls: number[]): Dealt {
  const graph = dealGraph(t, rolls.slice(0, 10));
  const leaves = t.shape.filter((n) => n.op === "leaf").map((n) => n.id);
  const names: Record<string, string> = Object.fromEntries(leaves.map((l) => [l, l]));
  if (t.shuffleNames) {
    const letters = shuffled(t.knobs, rolls.slice(10, 13));
    t.knobs.forEach((k, i) => (names[k] = letters[i]));
    /* Buttons read in alphabetical order, so the letters' shuffle is the order's. */
    return { graph, names, order: t.knobs.slice().sort((a, b) => names[a].localeCompare(names[b])) };
  }
  return { graph, names, order: shuffled(t.knobs, rolls.slice(13, 16)) };
}

/** The knob with the most blame, by size. */
export function guiltiest(t: Template, graph: Graph): string {
  const g = backward(graph);
  return t.knobs.reduce((a, b) => (Math.abs(g[b]) > Math.abs(g[a]) ? b : a));
}

/** Readable at a glance: no scientific notation, and "≈ 0" for a hair. */
export function fmtBlame(x: number): string {
  if (x === 0) return "0";
  const a = Math.abs(x);
  if (a < 1e-4) return "≈ 0";
  const s = a < 0.01 ? String(Number(a.toFixed(4))) : String(Number(a.toFixed(3)));
  return (x < 0 ? "−" : "") + s;
}

/** Like fmtBlame, but a hair is written out in full: 0.000009, never "≈ 0". */
export function fmtExact(x: number): string {
  const a = Math.abs(x);
  if (a === 0 || a >= 1e-4) return fmtBlame(x);
  const digits = Math.min(12, -Math.floor(Math.log10(a)));
  return (x < 0 ? "−" : "") + Number(a.toPrecision(1)).toFixed(digits);
}

/** A knob's blame spelled out: in letters, in numbers, and its value. */
export function blameFormula(
  t: Template,
  graph: Graph,
  knob: string,
  names: Record<string, string>,
): { symbols: string; numbers: string; value: number } {
  const v = forward(graph);
  const show = (x: number) => (x < 0 ? `(${fmtExact(x)})` : fmtExact(x));
  const terms = t.formula[knob];
  const sym = (f: Factor) =>
    typeof f === "number" ? String(f) : typeof f === "string" ? names[f] : "(1 − out²)";
  const num = (f: Factor) =>
    typeof f === "number" ? String(f) : typeof f === "string" ? show(v[f]) : fmtExact(1 - v[f.slope] * v[f.slope]);
  const val = (f: Factor): number =>
    typeof f === "number" ? f : typeof f === "string" ? v[f] : 1 - v[f.slope] * v[f.slope];
  return {
    symbols: terms.map((term) => term.map(sym).join(" × ")).join(" + "),
    numbers: terms.map((term) => term.map(num).join(" × ")).join(" + "),
    value: terms.reduce((sum: number, term) => sum + term.reduce((p: number, f) => p * val(f), 1), 0),
  };
}

/* ------------------------------------------------------------- the reel -- */

export type Drawing = {
  graph: Graph;
  knobs: string[];
  layout: Record<string, [number, number]>;
  labels: Record<string, string>;
};

/** Karpathy's micrograd neuron, the worked example in his lecture. */
export const MICROGRAD: Drawing = {
  graph: {
    nodes: [
      { id: "x1", op: "leaf", value: 2 },
      { id: "w1", op: "leaf", value: -3 },
      { id: "x2", op: "leaf", value: 0 },
      { id: "w2", op: "leaf", value: 1 },
      { id: "b", op: "leaf", value: 6.881373587019543 },
      { id: "x1w1", op: "mul", inputs: ["x1", "w1"] },
      { id: "x2w2", op: "mul", inputs: ["x2", "w2"] },
      { id: "sum", op: "add", inputs: ["x1w1", "x2w2"] },
      { id: "n", op: "add", inputs: ["sum", "b"] },
      { id: "o", op: "tanh", inputs: ["n"] },
    ],
    output: "o",
  },
  knobs: ["w1", "w2", "b"],
  layout: {
    x1: [0, 0], w1: [0, 0.25], x2: [0, 0.5], w2: [0, 0.75], b: [0, 1],
    x1w1: [0.3, 0.12], x2w2: [0.3, 0.62], sum: [0.52, 0.37], n: [0.74, 0.62], o: [1, 0.62],
  },
  labels: { x1w1: "×", x2w2: "×", sum: "+", n: "+", o: "tanh" },
};

/** The same graph with one leaf moved by `by`. The original is untouched. */
export function nudged(graph: Graph, id: string, by: number): Graph {
  return {
    ...graph,
    nodes: graph.nodes.map((n) =>
      n.id === id && n.op === "leaf" ? { ...n, value: n.value + by } : n,
    ),
  };
}

/** One step of training: every knob moved against its blame, by `rate` times it. */
export function stepped(graph: Graph, knobs: string[], rate: number): Graph {
  const g = backward(graph);
  return {
    ...graph,
    nodes: graph.nodes.map((n) =>
      n.op === "leaf" && knobs.includes(n.id) ? { ...n, value: n.value - rate * g[n.id] } : n,
    ),
  };
}

/**
 * The reel's backward pass, one rule at a time: which nodes show their blame
 * at each stage. A node is only shown once everything it feeds is shown,
 * because that is the only order in which its blame can be known.
 */
export const REEL_STAGES: { label: string; shown: string[] }[] = [
  { label: "forward", shown: [] },
  { label: "start", shown: ["o"] },
  { label: "tanh", shown: ["o", "n"] },
  { label: "add", shown: ["o", "n", "sum", "b", "x1w1", "x2w2"] },
  {
    label: "multiply",
    shown: ["o", "n", "sum", "b", "x1w1", "x2w2", "x1", "w1", "x2", "w2"],
  },
  {
    label: "check",
    shown: ["o", "n", "sum", "b", "x1w1", "x2w2", "x1", "w1", "x2", "w2"],
  },
  {
    label: "step",
    shown: ["o", "n", "sum", "b", "x1w1", "x2w2", "x1", "w1", "x2", "w2"],
  },
];
