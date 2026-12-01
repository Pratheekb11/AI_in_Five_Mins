import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  current,
  JOBS,
  type LossData,
  next,
  pick,
  ROUND_SIZE,
  runPairs,
  shipPairs,
  start,
  verdict,
} from "./shipWhich";

const data: LossData = JSON.parse(readFileSync("public/data/loss.json", "utf8"));

const rollsFor = (seed: number) => {
  let a = seed + 1;
  return Array.from({ length: 16 }, () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
};

describe("ship which: the measurements say what the page says", () => {
  it("accuracy can rise while held-out loss gets worse", () => {
    const p = data.runs.plain;
    const at = (n: number) => p.find((x) => x.passes === n)!.test;
    expect(at(3000).accuracy).toBeGreaterThan(at(1000).accuracy);
    expect(at(3000).loss).toBeGreaterThan(at(1000).loss);
  });

  it("training loss keeps falling to the end, whatever held-out loss does", () => {
    for (const run of Object.values(data.runs)) {
      const late = run.filter((x) => x.passes >= 100);
      for (let i = 1; i < late.length; i++) expect(late[i].train.loss).toBeLessThan(late[i - 1].train.loss);
    }
  });

  it("flagging nothing scores 86% and catches no spam", () => {
    expect(data.flagNothing.accuracy).toBeCloseTo(86.01, 1);
    expect(data.flagNothing.caught).toBe(0);
  });

  it("confusion counts add up for every model", () => {
    for (const m of data.models) expect(m.caught + m.missed).toBe(data.split.testSpam);
  });
});

describe("ship which: pairs are chosen by rule, and accuracy never decides them", () => {
  it("every read-the-run pair has a measured answer, and both answers exist", () => {
    const pairs = runPairs(data);
    for (const r of pairs) {
      const dl = r.to.test.loss - r.from.test.loss;
      if (r.answer === "learning") {
        expect(dl).toBeLessThan(0);
        expect(Math.abs(r.to.test.accuracy - r.from.test.accuracy)).toBeLessThanOrEqual(0.1);
      } else {
        expect(dl).toBeGreaterThan(0);
        expect(r.to.test.accuracy).toBeGreaterThanOrEqual(r.from.test.accuracy - 0.1);
        expect(r.to.test.sureWrong).toBeGreaterThan(r.from.test.sureWrong);
      }
    }
    expect(pairs.some((r) => r.answer === "learning")).toBe(true);
    expect(pairs.some((r) => r.answer === "overconfident")).toBe(true);
  });

  it("a run pair never spans a turn: loss moves one way at every checkpoint in between", () => {
    for (const r of runPairs(data)) {
      const pts = data.runs[r.run].filter((p) => p.passes >= r.from.passes && p.passes <= r.to.passes);
      for (let i = 1; i < pts.length; i++) {
        const d = pts[i].test.loss - pts[i - 1].test.loss;
        if (r.answer === "learning") expect(d).toBeLessThan(0);
        else expect(d).toBeGreaterThan(0);
      }
    }
  });

  it("every job has pairs where accuracy agrees with the job and pairs where it misleads", () => {
    for (const job of Object.keys(JOBS) as (keyof typeof JOBS)[]) {
      const pairs = shipPairs(data, job);
      expect(pairs.some((p) => p.right.accuracy > p.other.accuracy), job).toBe(true);
      expect(pairs.some((p) => p.right.accuracy <= p.other.accuracy), job).toBe(true);
      for (const { right, other } of pairs) expect(Math.abs(right.accuracy - other.accuracy)).toBeLessThanOrEqual(2);
    }
  });

  it("the delete job's answer deletes fewer real texts; review catches more; scores has the lower loss", () => {
    for (const { right, other } of shipPairs(data, "delete")) expect(right.falseAlarms).toBeLessThan(other.falseAlarms);
    for (const { right, other } of shipPairs(data, "review")) expect(right.caught).toBeGreaterThan(other.caught);
    for (const { right, other } of shipPairs(data, "scores")) expect(right.loss).toBeLessThan(other.loss);
  });
});

describe("ship which: the deal", () => {
  it("deals one ship call where accuracy points the right way and one where it does not", () => {
    for (let seed = 0; seed < 80; seed++) {
      const ships = start(data, rollsFor(seed)).rounds.flatMap((r) => (r.kind === "ship" ? [r] : []));
      const agrees = ships.map((r) => {
        const right = r[r.answer];
        const other = r[r.answer === "a" ? "b" : "a"];
        return right.accuracy > other.accuracy;
      });
      expect(agrees.sort()).toEqual([false, true]);
    }
  });

  it("deals two run readings (one of each answer) and two ship calls for different jobs", () => {
    for (let seed = 0; seed < 80; seed++) {
      const rounds = start(data, rollsFor(seed)).rounds;
      expect(rounds).toHaveLength(ROUND_SIZE);
      const runs = rounds.filter((r) => r.kind === "run");
      expect(runs.map((r) => r.answer).sort()).toEqual(["learning", "overconfident"]);
      const ships = rounds.flatMap((r) => (r.kind === "ship" ? [r.job] : []));
      expect(new Set(ships).size).toBe(2);
    }
  });

  it("puts the right filter on either side", () => {
    const sides = new Set<string>();
    for (let seed = 0; seed < 80; seed++)
      for (const r of start(data, rollsFor(seed)).rounds) if (r.kind === "ship") sides.add(r.answer);
    expect([...sides].sort()).toEqual(["a", "b"]);
  });

  it("caps button-mashing below three of four, including always trusting or always distrusting accuracy", () => {
    for (const trust of [true, false]) {
      let total = 0;
      for (let seed = 0; seed < 200; seed++) {
        let s = start(data, rollsFor(seed));
        while (!s.done) {
          const r = current(s)!;
          const c = r.kind === "run" ? "learning" : (r.a.accuracy > r.b.accuracy) === trust ? "a" : "b";
          s = next(pick(s, c));
        }
        total += s.right;
      }
      expect(total / 200).toBeLessThan(3);
    }

    for (const run of ["learning", "overconfident", "stuck"] as const)
      for (const side of ["a", "b"] as const) {
        let total = 0;
        for (let seed = 0; seed < 200; seed++) {
          let s = start(data, rollsFor(seed));
          while (!s.done) s = next(pick(s, current(s)!.kind === "run" ? run : side));
          total += s.right;
        }
        expect(total / 200).toBeLessThan(3);
      }
  });

  it("varies what is dealt", () => {
    const deals = new Set(
      Array.from({ length: 80 }, (_, s) => JSON.stringify(start(data, rollsFor(s)).rounds.map((r) => (r.kind === "run" ? [r.from.passes, r.to.passes] : [r.job, r.a.id, r.b.id])))),
    );
    expect(deals.size).toBeGreaterThan(30);
  });
});

describe("ship which: the rules and the words", () => {
  it("pays 100 once per round", () => {
    const s = start(data, rollsFor(4));
    const r = current(s)!;
    expect(pick(s, r.answer).score).toBe(100);
    expect(pick(pick(s, r.answer), r.answer).score).toBe(100);
    let t = s;
    for (let i = 0; i < ROUND_SIZE; i++) t = next(pick(t, current(t)!.answer));
    expect(t.done).toBe(true);
  });

  it("every verdict quotes the numbers it rests on, differs by pick, and has no em dash", () => {
    for (let seed = 0; seed < 40; seed++)
      for (const r of start(data, rollsFor(seed)).rounds) {
        const choices = r.kind === "run" ? (["learning", "overconfident", "stuck"] as const) : (["a", "b"] as const);
        const said = choices.map((c) => verdict(data, r, c));
        expect(new Set(said).size).toBe(choices.length);
        for (const v of said) {
          expect(v).not.toMatch(/\u2014/);
          if (r.kind === "run") expect(v).toContain(r.to.test.loss.toFixed(4));
          else expect(v).toContain(String(r.a.accuracy));
        }
      }
  });
});
