import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type BendsData,
  current,
  fitOf,
  MODEL_ORDER,
  next,
  pick,
  fmtMiss,
  note,
  pickLine,
  ROUND_SIZE,
  start,
} from "./enoughBends";

const data: BendsData = JSON.parse(readFileSync("public/data/bends.json", "utf8"));

const rollsFor = (seed: number) => {
  let a = seed + 1;
  return Array.from({ length: 24 }, () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
};

describe("enough bends: the deal", () => {
  it("deals four different datasets", () => {
    for (let seed = 0; seed < 60; seed++) {
      const ids = start(data, rollsFor(seed)).rounds.map((d) => d.id);
      expect(ids).toHaveLength(ROUND_SIZE);
      expect(new Set(ids).size).toBe(ROUND_SIZE);
    }
  });

  it("varies which datasets and in what order", () => {
    const deals = new Set(
      Array.from({ length: 60 }, (_, s) => start(data, rollsFor(s)).rounds.map((d) => d.id).join()),
    );
    expect(deals.size).toBeGreaterThan(20);
  });
});

describe("enough bends: the rules", () => {
  const scene = start(data, rollsFor(4));
  const ds = current(scene)!;
  const wrong = MODEL_ORDER.find((m) => m !== ds.answer)!;

  it("pays for the smallest model that fits, nothing otherwise", () => {
    expect(pick(scene, ds.answer).score).toBe(100);
    expect(pick(scene, wrong).score).toBe(0);
  });

  it("takes one pick per round and ends after the last", () => {
    const once = pick(scene, wrong);
    expect(pick(once, ds.answer)).toBe(once);
    expect(next(scene)).toBe(scene);
    let s = scene;
    for (let i = 0; i < ROUND_SIZE; i++) s = next(pick(s, current(s)!.answer));
    expect(s.done).toBe(true);
    expect(s.score).toBe(400);
  });
});

/* The page's claims, held to the shipped measurements. */
describe("bends.json is honest", () => {
  it("never makes three stacked straight lines better than one", () => {
    for (const ds of data.datasets) {
      const line = fitOf(ds, "line");
      const stacked = fitOf(ds, "stacked");
      expect(stacked.trainError, ds.id).toBeGreaterThan(line.trainError * 0.99);
      expect(Math.abs(stacked.heldOutError - line.heldOutError) / line.heldOutError, ds.id).toBeLessThan(0.02);
    }
  });

  it("draws a stacked fit that is a straight line", () => {
    for (const ds of data.datasets) {
      const c = fitOf(ds, "stacked").curve;
      const slope = (c[1][1] - c[0][1]) / (c[1][0] - c[0][0]);
      for (let i = 2; i < c.length; i++) {
        const expected = c[0][1] + slope * (c[i][0] - c[0][0]);
        const scale = Math.max(1, Math.abs(expected));
        expect(Math.abs(c[i][1] - expected) / scale, ds.id).toBeLessThan(0.01);
      }
    }
  });

  it("gives each ReLU neuron at most one bend", () => {
    for (const ds of data.datasets) {
      for (const f of ds.fits) {
        const width = data.models[f.id].sizes[1];
        if (data.models[f.id].bend) expect(f.kinks.length, `${ds.id} ${f.id}`).toBeLessThanOrEqual(width);
        else expect(f.kinks).toHaveLength(0);
      }
    }
  });

  it("answers with the smallest model within tolerance of the best", () => {
    for (const ds of data.datasets) {
      expect(ds.answer).not.toBe("stacked");
      const best = Math.min(...MODEL_ORDER.map((m) => fitOf(ds, m).heldOutError));
      const smaller = MODEL_ORDER.slice(0, MODEL_ORDER.indexOf(ds.answer)).filter((m) => m !== "stacked");
      expect(fitOf(ds, ds.answer).heldOutError).toBeLessThanOrEqual(best * (1 + data.tolerance));
      for (const m of smaller) expect(fitOf(ds, m).heldOutError).toBeGreaterThan(best * (1 + data.tolerance));
    }
  });

  it("has every answer at least once, so no option is always right", () => {
    const answers = new Set(data.datasets.map((d) => d.answer));
    for (const m of ["line", "bends4", "bends32"]) expect(answers, m).toContain(m);
  });
});

describe("the words after a pick", () => {
  it("has a note for every dataset, quoting the answer's measured miss", () => {
    for (const ds of data.datasets) {
      const n = note(ds);
      expect(n.length, ds.id).toBeGreaterThan(40);
      expect(n, ds.id).toContain(fmtMiss(ds, fitOf(ds, ds.answer).heldOutError));
      expect(n).not.toMatch(/\u2014/);
    }
  });

  it("says nothing extra for a right pick, and something true for each wrong one", () => {
    for (const ds of data.datasets) {
      expect(pickLine(ds, ds.answer)).toBe("");
      for (const m of MODEL_ORDER) {
        if (m === ds.answer) continue;
        const line = pickLine(ds, m);
        expect(line, `${ds.id} ${m}`).toContain(fmtMiss(ds, fitOf(ds, m).heldOutError));
        if (m === "stacked") expect(line).toMatch(/straight line/);
      }
    }
  });

  it("prints money as money and the rest with their unit", () => {
    const tax = data.datasets.find((d) => d.id === "tax")!;
    expect(fmtMiss(tax, 18.906)).toBe("£19");
    expect(fmtMiss(tax, 3267.87)).toBe("£3,268");
    const seasons = data.datasets.find((d) => d.id === "seasons")!;
    expect(fmtMiss(seasons, 1.651)).toBe("1.65°C");
  });
});
