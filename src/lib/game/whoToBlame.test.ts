import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { backward, fmtExact, forward } from "./blame";
import {
  answerOf,
  type BlameRound,
  MISREAD,
  current,
  type GradData,
  next,
  normsReading,
  nudgeEffects,
  pick,
  ROUND_SIZE,
  start,
  turnLine,
  verdictLine,
} from "./whoToBlame";

const grads: GradData = JSON.parse(readFileSync("public/data/gradnorms.json", "utf8"));

/* mulberry32, so the rolls spread the way Math.random's do. */
const rollsFor = (seed: number) => {
  let x = seed + 1;
  return Array.from({ length: 100 }, () => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
};

const graphRound = (r: BlameRound) => (r.kind === "graph" ? r : null);

describe("who's to blame: the deal", () => {
  it("deals the four graph rules in a shuffled order, then a real network", () => {
    const orders = new Set<string>();
    for (let seed = 0; seed < 40; seed++) {
      const rounds = start(rollsFor(seed), grads).rounds;
      expect(rounds).toHaveLength(ROUND_SIZE);
      const rules = rounds.slice(0, 4).map((r) => graphRound(r)!.template.rule);
      expect([...rules].sort()).toEqual(["add", "mul", "reuse", "tanh"]);
      expect(rounds[4].kind).toBe("norms");
      orders.add(rules.join());
    }
    expect(orders.size).toBeGreaterThan(5);
  });

  it("deals every kind of real network over enough plays", () => {
    const kinds = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const r = start(rollsFor(seed), grads).rounds[4];
      if (r.kind === "norms") kinds.add(r.run.kind);
    }
    expect([...kinds].sort()).toEqual(["exploding", "healthy", "vanishing"]);
  });

  it("is not beaten by pressing the same button every round", () => {
    for (const press of [0, 1, 2]) {
      let best = 0;
      for (let seed = 0; seed < 300; seed++) {
        let s = start(rollsFor(seed), grads);
        while (!s.done) {
          const r = current(s)!;
          const choices = r.kind === "graph" ? r.options.map((_, i) => String(i)) : (["vanishing", "healthy", "exploding"] as string[]);
          s = next(pick(s, choices[press]));
        }
        best += s.right;
      }
      expect(best / 300, `button ${press + 1}`).toBeLessThan(2.2);
    }
  });
});

describe("who's to blame: the rules", () => {
  const scene = start(rollsFor(7), grads);
  const round = current(scene)!;
  const right = answerOf(round);
  const wrong = right === "0" ? "1" : "0";

  it("pays only for the right answer", () => {
    expect(pick(scene, right).score).toBe(100);
    expect(pick(scene, wrong).score).toBe(0);
  });

  it("takes one pick per round and ends after the last", () => {
    expect(pick(pick(scene, wrong), right)).toEqual(pick(scene, wrong));
    expect(next(scene)).toBe(scene);
    let s = scene;
    while (!s.done) s = next(pick(s, answerOf(current(s)!)));
    expect(s.right).toBe(ROUND_SIZE);
  });

  it("remembers which rounds were missed, for the recap", () => {
    let s = scene;
    s = next(pick(s, wrong));
    while (!s.done) s = next(pick(s, answerOf(current(s)!)));
    expect(s.missed).toEqual([0]);
  });
});

const graphRounds = (n: number) =>
  Array.from({ length: n }, (_, seed) => start(rollsFor(seed), grads).rounds.filter((r) => r.kind === "graph")).flat() as Extract<BlameRound, { kind: "graph" }>[];

describe("the question: what is the blame on this knob?", () => {
  const rounds = graphRounds(400);

  it("offers three different answers, exactly one of them the real blame", () => {
    for (const r of rounds) {
      expect(r.options).toHaveLength(3);
      const g = backward(r.dealt.graph)[r.target];
      expect(r.options.filter((o) => o.kind === "right")).toHaveLength(1);
      expect(r.options.find((o) => o.kind === "right")!.value).toBeCloseTo(g, 9);
      const shown = r.options.map((o) => fmtExact(o.value));
      expect(new Set(shown).size).toBe(3);
    }
  });

  it("builds every wrong answer from a named mistake", () => {
    for (const r of rounds) for (const o of r.options) if (o.kind !== "right") expect(MISREAD[o.kind]).toBeTruthy();
  });

  it("cannot be beaten by a rule of thumb about the numbers", () => {
    const rules: Record<string, (r: (typeof rounds)[number]) => number> = {
      smallest: (r) => r.options.reduce((b, o, i) => (Math.abs(o.value) < Math.abs(r.options[b].value) ? i : b), 0),
      largest: (r) => r.options.reduce((b, o, i) => (Math.abs(o.value) > Math.abs(r.options[b].value) ? i : b), 0),
      positive: (r) => Math.max(0, r.options.findIndex((o) => o.value > 0)),
      "not its own value": (r) => r.options.findIndex((o) => o.kind !== "own"),
    };
    for (const [name, rule] of Object.entries(rules)) {
      const wins = rounds.filter((r) => r.options[rule(r)].kind === "right").length;
      expect(wins / rounds.length, name).toBeLessThan(0.55);
    }
  });

  it("asks about every knob of every template over enough plays", () => {
    const asked = new Set(rounds.map((r) => `${r.template.rule}:${r.target}`));
    for (const t of new Set(rounds.map((r) => r.template))) for (const k of t.knobs) expect(asked, `${t.rule}:${k}`).toContain(`${t.rule}:${k}`);
  });
});

describe("the verdict teaches back the player's own pick", () => {
  it("names the mistake behind a wrong pick, and spells out the real blame", () => {
    for (const r of graphRounds(60)) {
      r.options.forEach((o, i) => {
        const line = verdictLine(r, String(i));
        expect(line).toContain(r.dealt.names[r.target]);
        expect(line).not.toMatch(/e[-+]\d/);
        expect(line).not.toMatch(/is (\S+) = \1[.,](\s|$)/);
      });
    }
  });

  it("says which way to turn the knob, matching the sign of its blame", () => {
    for (const r of graphRounds(60)) {
      const blame = backward(r.dealt.graph)[r.target];
      if (Math.abs(blame) < 1e-4) expect(turnLine(r)).toMatch(/barely/);
      else expect(turnLine(r)).toMatch(blame > 0 ? /turn it down/ : /turn it up/);
    }
  });
});

describe("the real network, trained", () => {
  it("records what training actually did to each kind", () => {
    for (const run of grads.runs) {
      const losses = run.curve.map(([, l]) => l);
      if (run.kind === "vanishing") expect(Math.abs(losses.at(-1)! - losses[0]!)).toBeLessThan(0.05);
      if (run.kind === "healthy") expect(losses.at(-1)!).toBeLessThan(losses[0]! - 1);
      if (run.kind === "exploding") expect(losses.at(-1)).toBeNull();
    }
  });
});

describe("reading a real network's blame", () => {
  it("measures each layer's blame against its weights, honestly", () => {
    for (const run of grads.runs) {
      const reading = normsReading(run);
      expect(reading.percents).toHaveLength(run.norms.length);
      reading.percents.forEach((p, i) => expect(p).toBeCloseTo((100 * run.norms[i]) / run.weights[i], 6));
    }
  });

  it("has runs whose numbers say what they are", () => {
    for (const run of grads.runs) {
      const { low, high } = normsReading(run);
      if (run.kind === "vanishing") expect(high).toBeLessThan(1);
      if (run.kind === "healthy") expect(low > 1 && high < 100).toBe(true);
      if (run.kind === "exploding") expect(low).toBeGreaterThan(1000);
    }
  });
});

describe("the proof row", () => {
  it("measures each nudge by re-running the graph, and it matches the blame", () => {
    const r = graphRound(current(start(rollsFor(3), grads))!)!;
    const g = backward(r.dealt.graph);
    const before = forward(r.dealt.graph)[r.dealt.graph.output];
    for (const e of nudgeEffects(r.template, r.dealt.graph, 0.01)) {
      expect(e.before).toBe(before);
      expect(e.change).toBeCloseTo(g[e.knob] * 0.01, 3);
    }
  });

});

describe("blame.json is honest", () => {
  const data = JSON.parse(readFileSync("public/data/blame.json", "utf8"));

  it("compares every knob of chapter 1's model, twice over", () => {
    expect(data.model.params).toBe(11532);
    expect(data.slowForwardPasses).toBe(2 * data.model.params);
  });

  it("finds backprop and the slow way in agreement", () => {
    expect(data.agreement.maxAbsDifference).toBeLessThan(1e-6);
    expect(data.agreement.medianRelativeError).toBeLessThan(1e-6);
  });

  it("puts all exact-zero blame on characters the model never reads in that batch", () => {
    expect(data.zeroBlame.knobs).toBe(data.zeroBlame.embeddingKnobs);
    expect(data.zeroBlame.knobs).toBe(data.zeroBlame.absentCount * data.model.embed);
    expect(data.zeroBlame.absentCharacters).toHaveLength(data.zeroBlame.absentCount);
  });
});
