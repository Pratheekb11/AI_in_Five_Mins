import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  answerOf,
  type Approach,
  clusterAnswer,
  current,
  type LabelsData,
  next,
  pick,
  ROUND_SIZE,
  start,
  verdict,
} from "./labelBudget";

const data: LabelsData = JSON.parse(readFileSync("public/data/labels.json", "utf8"));

const rollsFor = (seed: number) => {
  let a = seed + 1;
  return Array.from({ length: 16 }, () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
};

describe("label budget: the deal", () => {
  it("deals three budgets and one no-label round, all different", () => {
    for (let seed = 0; seed < 80; seed++) {
      const rounds = start(data, rollsFor(seed)).rounds;
      expect(rounds).toHaveLength(ROUND_SIZE);
      expect(rounds.filter((r) => r.kind === "cluster")).toHaveLength(1);
      const ns = rounds.flatMap((r) => (r.kind === "budget" ? [r.row.labelled] : []));
      expect(new Set(ns).size).toBe(3);
    }
  });

  it("always deals a budget each side of the crossover, so one answer never wins every round", () => {
    for (let seed = 0; seed < 80; seed++) {
      const answers = start(data, rollsFor(seed)).rounds.flatMap((r) => (r.kind === "budget" ? [r.answer] : []));
      expect(answers).toContain("pretrained");
      expect(answers).toContain("scratch");
    }
  });

  it("varies the budgets and the order", () => {
    const deals = new Set(
      Array.from({ length: 80 }, (_, s) =>
        start(data, rollsFor(s)).rounds.map((r) => (r.kind === "budget" ? r.row.labelled : "k")).join(),
      ),
    );
    expect(deals.size).toBeGreaterThan(25);
  });

  it("caps button-mashing: always the same budget answer averages under 3 of 4", () => {
    for (const always of ["pretrained", "scratch"] as Approach[]) {
      let total = 0;
      for (let seed = 0; seed < 200; seed++) {
        let s = start(data, rollsFor(seed));
        while (!s.done) {
          const r = current(s)!;
          s = next(pick(s, r.kind === "budget" ? always : "yes"));
        }
        total += s.right;
      }
      expect(total / 200, always).toBeLessThan(3);
    }
  });
});

describe("label budget: answers come from the measurements", () => {
  it("the answer is whichever made fewer mistakes", () => {
    for (const row of data.curve) {
      const a = answerOf(row);
      if (a === "pretrained") expect(row.meaningsMistakes).toBeLessThan(row.wordsMistakes);
      else expect(row.wordsMistakes).toBeLessThan(row.meaningsMistakes);
    }
  });

  it("the crossover is real: pretrained wins at the fewest labels, scratch at the most", () => {
    expect(answerOf(data.curve[0])).toBe("pretrained");
    expect(answerOf(data.curve[data.curve.length - 1])).toBe("scratch");
  });

  it("two groups with no labels do not find the spam", () => {
    expect(clusterAnswer(data)).toBe("no");
    expect(Math.max(...data.groups["2"].spamShare)).toBeLessThan(50);
  });

  it("mistakes add up: missed spam plus false alarms, within rounding of the means", () => {
    for (const r of data.curve) {
      expect(Math.abs(data.testSpam - r.wordsCaught + r.wordsFalseAlarms - r.wordsMistakes)).toBeLessThanOrEqual(1);
      expect(Math.abs(data.testSpam - r.meaningsCaught + r.meaningsFalseAlarms - r.meaningsMistakes)).toBeLessThanOrEqual(1);
    }
  });
});

describe("label budget: the rules", () => {
  const scene = start(data, rollsFor(3));

  it("pays 100 for the measured answer and nothing otherwise, one pick per round", () => {
    const r = current(scene)!;
    const right = r.answer;
    const wrong = r.kind === "budget" ? (right === "pretrained" ? "scratch" : "pretrained") : right === "no" ? "yes" : "no";
    expect(pick(scene, right).score).toBe(100);
    const once = pick(scene, wrong);
    expect(once.score).toBe(0);
    expect(pick(once, right)).toBe(once);
    expect(next(scene)).toBe(scene);
  });

  it("ends after the last round", () => {
    let s = scene;
    for (let i = 0; i < ROUND_SIZE; i++) s = next(pick(s, current(s)!.answer));
    expect(s.done).toBe(true);
    expect(s.right).toBe(ROUND_SIZE);
  });
});

describe("label budget: the words", () => {
  it("quotes both measured mistake counts on every budget verdict", () => {
    for (const row of data.curve) {
      const r = { kind: "budget" as const, row, answer: answerOf(row) };
      for (const choice of ["pretrained", "scratch"] as Approach[]) {
        const v = verdict(data, r, choice);
        expect(v).toContain(String(row.wordsMistakes));
        expect(v).toContain(String(row.meaningsMistakes));
        expect(v).not.toMatch(/\u2014/);
      }
    }
  });

  it("names the spam share of the two groups on the no-label verdict", () => {
    const r = { kind: "cluster" as const, answer: clusterAnswer(data) };
    const v = verdict(data, r, "yes");
    for (const share of data.groups["2"].spamShare) expect(v).toContain(`${Math.round(share)}%`);
  });
});
