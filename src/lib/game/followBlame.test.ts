import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { numericBlame } from "./blame";
import {
  BLAME_GONE,
  blameOf,
  deepRun,
  graphOf,
  HIT,
  KNOB_RANGE,
  MISSIONS,
  newScene,
  nextMission,
  passes,
  turn,
  type BlameScene,
  TARGET,
  X,
} from "./followBlame";
import type { GradData } from "./whoToBlame";

const grads: GradData = JSON.parse(readFileSync("public/data/gradnorms.json", "utf8"));

/** Scan a knob across its range for a value that passes the mission. */
function solve(s: BlameScene, knob: "w1" | "w2" | "gain"): number | undefined {
  if (knob === "gain") return [0, 1, 2].find((g) => passes(grads, s.mission, { ...s, gain: g }));
  const [lo, hi] = KNOB_RANGE;
  for (let i = 0; i <= 600; i++) {
    const v = Math.round((lo + ((hi - lo) * i) / 600) * 100) / 100;
    if (passes(grads, s.mission, { ...s, [knob]: v })) return v;
  }
}

describe("follow the blame: the tiny network", () => {
  it("computes each knob's blame by backpropagation, and the slow way agrees", () => {
    for (const [w1, w2] of [[0.3, 1.2], [-1, 0.5], [2.5, 1.5], [0.1, -2]]) {
      const fast = blameOf({ w1, w2 });
      const slow = numericBlame(graphOf({ w1, w2 }));
      expect(fast.w1).toBeCloseTo(slow.w1, 5);
      expect(fast.w2).toBeCloseTo(slow.w2, 5);
    }
  });

  it("gives no blame anywhere once the output sits on the target", () => {
    const w1 = newScene().w1;
    const exact = TARGET / Math.tanh(w1 * X);
    const b = blameOf({ w1, w2: exact });
    expect(Math.abs(b.w1)).toBeLessThan(1e-12);
    expect(Math.abs(b.w2)).toBeLessThan(1e-12);
  });
});

describe("follow the blame: missions", () => {
  it("hands each mission only its own knobs", () => {
    expect(MISSIONS.map((m) => m.knobs)).toEqual([["w1", "w2"], ["w2"], ["w1"], ["gain"]]);
  });

  it("never starts a mission already passed, and each can be passed with its own knob", () => {
    let s = newScene();
    for (const m of MISSIONS) {
      expect(passes(grads, s.mission, s), m.id).toBe(false);
      const knob = m.knobs[m.knobs.length - 1];
      const v = solve(s, knob);
      expect(v, m.id).toBeDefined();
      s = turn(grads, s, knob, v!);
      expect(s.passed, m.id).toBe(true);
      s = nextMission(s);
    }
    expect(s.done).toBe(true);
  });

  it("only kills knob 1's blame in mission 2 by zeroing what multiplies it, not by hitting the target", () => {
    let s = newScene();
    s = { ...s, mission: 1, passed: false };
    const v = solve(s, "w2")!;
    expect(Math.abs(v)).toBeLessThan(0.05);
    expect(Math.abs(blameOf({ w1: s.w1, w2: v }).w1)).toBeLessThan(BLAME_GONE);
  });

  it("only kills knob 1's blame in mission 3 by flattening the squash: a big knob 1", () => {
    let s = newScene();
    s = { ...s, mission: 2, passed: false };
    const v = solve(s, "w1")!;
    expect(Math.abs(v)).toBeGreaterThan(1.5);
  });

  it("asks for a hit within HIT", () => {
    const s = newScene();
    const v = solve(s, "w2")!;
    expect(passes(grads, 0, { ...s, w2: v })).toBe(true);
    expect(HIT).toBeLessThan(0.1);
  });

  it("ignores a knob the mission has not handed over", () => {
    const s = { ...newScene(), mission: 1 };
    expect(turn(grads, s, "w1", 2)).toBe(s);
  });
});

describe("follow the blame: the real deep network", () => {
  it("has one measured run at each starting size, small to large", () => {
    expect([0, 1, 2].map((g) => deepRun(grads, g).kind)).toEqual(["vanishing", "healthy", "exploding"]);
  });

  it("shows blame fading, healthy, and exploding in the measured sizes", () => {
    const max = (g: number) => Math.max(...deepRun(grads, g).norms);
    expect(max(0)).toBeLessThan(0.05);
    expect(max(1)).toBeGreaterThan(0.5);
    expect(max(1)).toBeLessThan(20);
    expect(max(2)).toBeGreaterThan(100);
  });
});
