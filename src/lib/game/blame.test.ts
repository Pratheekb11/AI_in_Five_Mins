import { describe, expect, it } from "vitest";
import {
  backward,
  forward,
  type Graph,
  numericBlame,
  TEMPLATES,
  blameFormula,
  dealRound,
  fmtBlame,
  guiltiest,
  margin,
  MICROGRAD,
  nudged,
  REEL_STAGES,
  stepped,
} from "./blame";

/* Karpathy's micrograd neuron: o = tanh(x1*w1 + x2*w2 + b). */
const NEURON: Graph = {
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
};

describe("the reel's neuron", () => {
  it("is the same neuron the gradients above were checked on", () => {
    expect(MICROGRAD.graph).toEqual(NEURON);
  });
});

describe("forward", () => {
  it("computes every node from its inputs", () => {
    const v = forward(NEURON);
    expect(v.x1w1).toBe(-6);
    expect(v.n).toBeCloseTo(0.8814, 4);
    expect(v.o).toBeCloseTo(0.7071, 4);
  });
});

describe("backward", () => {
  const g = backward(NEURON);

  it("gives the output a blame of 1", () => {
    expect(g.o).toBe(1);
  });

  it("matches micrograd's published gradients", () => {
    expect(g.n).toBeCloseTo(0.5, 4);
    expect(g.x1).toBeCloseTo(-1.5, 4);
    expect(g.w1).toBeCloseTo(1, 4);
    expect(g.x2).toBeCloseTo(0.5, 4);
    expect(g.w2).toBeCloseTo(0, 6);
    expect(g.b).toBeCloseTo(0.5, 4);
  });

  it("adds up blame for a value used twice", () => {
    const twice: Graph = {
      nodes: [
        { id: "a", op: "leaf", value: 3 },
        { id: "y", op: "add", inputs: ["a", "a"] },
      ],
      output: "y",
    };
    expect(backward(twice).a).toBe(2);
  });

  it("agrees with nudging each knob and measuring", () => {
    const g2 = backward(NEURON);
    const n = numericBlame(NEURON);
    for (const id of ["x1", "w1", "x2", "w2", "b"]) {
      expect(n[id]).toBeCloseTo(g2[id], 5);
    }
  });
});

/* mulberry32: a real spread of rolls, the way Math.random would give them. */
const rollsFor = (seed: number) => {
  let x = seed + 1;
  return Array.from({ length: 16 }, () => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
};

const DEALS = 400;

describe("dealt graphs", () => {
  it("has one template per rule of blame", () => {
    expect(TEMPLATES.map((t) => t.rule).sort()).toEqual(["add", "mul", "reuse", "tanh"]);
  });

  it("always has exactly one knob with clearly the most blame", () => {
    for (const t of TEMPLATES) {
      for (let seed = 0; seed < DEALS; seed++) {
        const { graph } = dealRound(t, rollsFor(seed));
        expect(margin(t, graph), `${t.rule} seed ${seed}`).toBeGreaterThan(0.25);
      }
    }
  });

  it("lets more than one knob be the answer in every template", () => {
    for (const t of TEMPLATES) {
      const answers = new Set(
        Array.from({ length: DEALS }, (_, s) => guiltiest(t, dealRound(t, rollsFor(s)).graph)),
      );
      expect(answers.size, t.rule).toBeGreaterThanOrEqual(2);
    }
  });

  it("never lets one button position win much more than its share", () => {
    const wins = [0, 0, 0];
    let total = 0;
    for (const t of TEMPLATES) {
      for (let seed = 0; seed < DEALS; seed++) {
        const round = dealRound(t, rollsFor(seed));
        wins[round.order.indexOf(guiltiest(t, round.graph))] += 1;
        total += 1;
      }
    }
    for (const w of wins) expect(w / total).toBeLessThan(0.45);
  });

  it("puts every knob on exactly one button", () => {
    for (const t of TEMPLATES) {
      for (let seed = 0; seed < 40; seed++) {
        expect([...dealRound(t, rollsFor(seed)).order].sort()).toEqual([...t.knobs].sort());
      }
    }
  });

  it("gives every knob a display name, all different", () => {
    for (const t of TEMPLATES) {
      const { names } = dealRound(t, rollsFor(3));
      const shown = t.knobs.map((k) => names[k]);
      expect(new Set(shown).size).toBe(t.knobs.length);
    }
  });

  it("sometimes saturates the tanh and sometimes not", () => {
    const t = TEMPLATES.find((x) => x.rule === "tanh")!;
    const ts = Array.from({ length: DEALS }, (_, s) => Math.abs(forward(dealRound(t, rollsFor(s)).graph).t));
    expect(ts.some((v) => v > 0.99)).toBe(true);
    expect(ts.some((v) => v < 0.8)).toBe(true);
  });
});

describe("blameFormula", () => {
  it("writes each knob's blame as a sum it can evaluate, equal to backprop", () => {
    for (const t of TEMPLATES) {
      for (let seed = 0; seed < 60; seed++) {
        const round = dealRound(t, rollsFor(seed));
        const g = backward(round.graph);
        for (const k of t.knobs) {
          const f = blameFormula(t, round.graph, k, round.names);
          expect(f.value, `${t.rule} ${k}`).toBeCloseTo(g[k], 9);
          expect(f.symbols.length).toBeGreaterThan(0);
          expect(f.numbers.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("uses the display names, never the hidden ids", () => {
    const t = TEMPLATES.find((x) => x.rule === "mul")!;
    const round = dealRound(t, rollsFor(5));
    const f = blameFormula(t, round.graph, "a", round.names);
    for (const k of ["b", "c"]) expect(f.symbols).toContain(round.names[k]);
  });
});

describe("tiny", () => {
  it("prints readable numbers, never scientific notation", () => {
    for (const x of [3e-7, -9e-8, 0.0004, 0.015, 2, -1.5, 0]) {
      expect(fmtBlame(x)).not.toMatch(/e/);
    }
    expect(fmtBlame(3e-7)).toBe("≈ 0");
    expect(fmtBlame(-0.0004)).toBe("−0.0004");
    expect(fmtBlame(1.5)).toBe("1.5");
  });
});

describe("the reel's backward pass, shown in stages", () => {
  const consumers = (id: string) =>
    MICROGRAD.graph.nodes.filter((n) => n.op !== "leaf" && n.inputs.includes(id)).map((n) => n.id);

  it("never shows a node's blame before every node that feeds it blame", () => {
    for (const stage of REEL_STAGES) {
      for (const id of stage.shown) {
        for (const c of consumers(id)) expect(stage.shown, `${stage.label}: ${id} before ${c}`).toContain(c);
      }
    }
  });

  it("only ever adds to what is shown, ending with every node", () => {
    for (let i = 1; i < REEL_STAGES.length; i++) {
      for (const id of REEL_STAGES[i - 1].shown) expect(REEL_STAGES[i].shown).toContain(id);
    }
    expect(new Set(REEL_STAGES.at(-1)!.shown)).toEqual(
      new Set(MICROGRAD.graph.nodes.map((n) => n.id)),
    );
  });
});

describe("nudged", () => {
  it("moves the output by about blame times the nudge", () => {
    const g = backward(MICROGRAD.graph);
    for (const k of MICROGRAD.knobs) {
      const by = 0.001;
      const after = forward(nudged(MICROGRAD.graph, k, by))[MICROGRAD.graph.output];
      const before = forward(MICROGRAD.graph)[MICROGRAD.graph.output];
      expect(after - before).toBeCloseTo(g[k] * by, 5);
    }
  });

  it("leaves the original graph alone", () => {
    const copy = JSON.stringify(MICROGRAD.graph);
    nudged(MICROGRAD.graph, "w1", 1);
    expect(JSON.stringify(MICROGRAD.graph)).toBe(copy);
  });
});

describe("stepped", () => {
  it("turns every knob against its blame, and the output goes down", () => {
    const g = backward(MICROGRAD.graph);
    const after = stepped(MICROGRAD.graph, MICROGRAD.knobs, 0.1);
    const before = forward(MICROGRAD.graph)[MICROGRAD.graph.output];
    expect(forward(after)[after.output]).toBeLessThan(before);
    for (const k of MICROGRAD.knobs) {
      const was = MICROGRAD.graph.nodes.find((n) => n.id === k)!;
      const now = after.nodes.find((n) => n.id === k)!;
      if (was.op === "leaf" && now.op === "leaf") expect(now.value).toBeCloseTo(was.value - 0.1 * g[k], 12);
    }
  });

  it("is the last stage of the reel, after the check", () => {
    expect(REEL_STAGES.map((s) => s.label).slice(-2)).toEqual(["check", "step"]);
  });
});
