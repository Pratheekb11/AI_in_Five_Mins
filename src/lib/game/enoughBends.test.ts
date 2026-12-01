import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ANSWER_ORDER,
  type BendsData,
  foldsWorse,
  missPair,
  current,
  fitOf,
  MODEL_ORDER,
  next,
  pick,
  fmtMiss,
  note,
  PARAMS,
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

const game = data.datasets.filter((d) => d.inGame);

describe("enough bends: the deal", () => {
  it("deals only datasets whose answer every fold agrees on", () => {
    for (let seed = 0; seed < 60; seed++) {
      for (const d of start(data, rollsFor(seed)).rounds) {
        expect(d.inGame, d.id).toBe(true);
        expect(new Set(d.foldAnswers), d.id).toEqual(new Set([d.answer]));
      }
    }
  });

  it("never deals the reel's own dataset or the tax story", () => {
    expect(game.map((d) => d.id)).not.toContain("seasons");
    expect(game.map((d) => d.id)).not.toContain("tax");
  });

  it("offers the three sizes plus the depth trap, which is never the answer", () => {
    expect(MODEL_ORDER).toEqual(["line", "bends4", "bends32", "stacked"]);
    for (const d of data.datasets) expect(d.answer, d.id).not.toBe("stacked");
    expect(data.models.stacked.params).toBe(data.models.bends32.params);
  });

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
      /* End to end: the curve is stored to 3 decimals, and a slope taken
         across one step of 120 magnifies that rounding past the bar. */
      const n = c.length - 1;
      const slope = (c[n][1] - c[0][1]) / (c[n][0] - c[0][0]);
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

  it("reports the mean miss over every fold", () => {
    for (const ds of data.datasets)
      for (const f of ds.fits) {
        expect(f.foldErrors, `${ds.id} ${f.id}`).toHaveLength(data.training.folds);
        const mean = f.foldErrors.reduce((a, b) => a + b, 0) / f.foldErrors.length;
        expect(Math.abs(mean - f.heldOutError), `${ds.id} ${f.id}`).toBeLessThan(1e-4);
      }
  });

  it("prints the parameter counts the networks really have", () => {
    for (const m of MODEL_ORDER) expect(PARAMS[m], m).toBe(data.models[m].params);
  });

  it("answers with the smallest model within tolerance of the best", () => {
    for (const ds of data.datasets) {
      const best = Math.min(...ANSWER_ORDER.map((m) => fitOf(ds, m).heldOutError));
      const smaller = ANSWER_ORDER.slice(0, ANSWER_ORDER.indexOf(ds.answer));
      expect(fitOf(ds, ds.answer).heldOutError).toBeLessThanOrEqual(best * (1 + data.tolerance));
      for (const m of smaller) expect(fitOf(ds, m).heldOutError).toBeGreaterThan(best * (1 + data.tolerance));
    }
  });

  it("has every answer in the game at least once, so no option is always right", () => {
    const answers = new Set(game.map((d) => d.answer));
    for (const m of ["line", "bends4", "bends32"]) expect(answers, m).toContain(m);
  });
});

describe("the words after a pick", () => {
  it("has a note for every dealt dataset, quoting the answer's measured miss", () => {
    for (const ds of game) {
      const n = note(ds);
      expect(n.length, ds.id).toBeGreaterThan(40);
      expect(n, ds.id).toContain(fmtMiss(ds, fitOf(ds, ds.answer).heldOutError));
      expect(n).not.toMatch(/\u2014/);
    }
  });

  it("says nothing extra for a right pick, and something true for each wrong one", () => {
    for (const ds of game) {
      expect(pickLine(ds, ds.answer)).toBe("");
      const best = fitOf(ds, ds.answer).heldOutError;
      for (const m of MODEL_ORDER) {
        if (m === ds.answer) continue;
        const line = pickLine(ds, m);
        const err = fitOf(ds, m).heldOutError;
        const [yours, right] = missPair(ds, m, ds.answer);
        expect(line, `${ds.id} ${m}`).toContain(yours);
        if (m === "stacked") {
          expect(line).toMatch(/straight line/);
          continue;
        }
        expect(yours, `${ds.id} ${m} prints as a tie`).not.toBe(right);
        const bigger = ANSWER_ORDER.indexOf(m) > ANSWER_ORDER.indexOf(ds.answer);
        if (!bigger) expect(line, `${ds.id} ${m}`).toMatch(/more neurons/);
        else if (err <= best * (1 + data.tolerance)) expect(line, `${ds.id} ${m}`).toContain(`${PARAMS[m]} numbers`);
        else expect(line, `${ds.id} ${m}`).toMatch(/scatter/);
      }
    }
  });

  it("gives every dataset a unit", () => {
    for (const ds of data.datasets) expect(fmtMiss(ds, 3), ds.id).toMatch(/^\D|\D$/);
  });

  it("prints money as money and the rest with their unit", () => {
    const tax = data.datasets.find((d) => d.id === "tax")!;
    expect(fmtMiss(tax, 18.906)).toBe("£19");
    expect(fmtMiss(tax, 3267.87)).toBe("£3,268");
    const seasons = data.datasets.find((d) => d.id === "seasons")!;
    expect(fmtMiss(seasons, 1.5594)).toBe("1.56°C");
    const sun = data.datasets.find((d) => d.id === "sun")!;
    expect(fmtMiss(sun, 29.7816)).toBe("29.8 hours");
    expect(fmtMiss(sun, 130.4)).toBe("130 hours");
    expect(fmtMiss(seasons, 1.651)).toBe("1.65°C");
  });
});

/* Claims the page makes in words, held to the data. */
describe("the page's claims", () => {
  const alice = data.datasets.find((d) => d.id === "alice")!;
  const tax = data.datasets.find((d) => d.id === "tax")!;

  it("32 bends really do worse than a line on hidden Alice sentences, by more than the 5% bar", () => {
    expect(fitOf(alice, "bends32").heldOutError).toBeGreaterThan(fitOf(alice, "line").heldOutError * (1 + data.tolerance));
    expect(foldsWorse(alice, "bends32", "line")).toBeGreaterThanOrEqual(3);
  });

  it("four tax neurons trained to a fit with a dead one, and 32 did far better", () => {
    expect(fitOf(tax, "bends4").dead).toBeGreaterThanOrEqual(1);
    expect(fitOf(tax, "bends32").heldOutError).toBeLessThan(fitOf(tax, "bends4").heldOutError / 3);
  });
});
