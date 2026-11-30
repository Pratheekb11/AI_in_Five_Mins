import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  current,
  finalOf,
  FIX_ORDER,
  fixedRunFor,
  next,
  peakOf,
  pick,
  RIGHT_FIX,
  type RunKind,
  start,
  type WriteData,
} from "./fixTheRun";

const data: WriteData = JSON.parse(
  readFileSync("public/data/write.json", "utf8"),
);

const rollsFor = (seed: number) =>
  Array.from({ length: 12 }, (_, i) => ((seed * 37 + i * 19) % 100) / 100);

const KINDS: RunKind[] = ["big", "small", "memorise", "healthy"];

describe("fix the run: the deal", () => {
  it("deals four runs, one of each kind, whatever the rolls", () => {
    for (let seed = 0; seed < 60; seed++) {
      const kinds = start(data, rollsFor(seed)).rounds.map((r) => r.kind);
      expect(kinds).toHaveLength(4);
      expect([...kinds].sort()).toEqual([...KINDS].sort());
    }
  });

  it("varies the order and the runs between games", () => {
    const deals = new Set(
      Array.from({ length: 60 }, (_, seed) =>
        start(data, rollsFor(seed))
          .rounds.map((r) => r.id)
          .join(","),
      ),
    );
    expect(deals.size).toBeGreaterThan(10);
  });

  it("gives every dealt run a fixed twin that started from the same knobs", () => {
    for (let seed = 0; seed < 60; seed++) {
      for (const run of start(data, rollsFor(seed)).rounds) {
        const fixed = fixedRunFor(data, run);
        expect(fixed, run.id).toBeDefined();
        expect(fixed!.kind).toBe("healthy");
        expect(fixed!.seed).toBe(run.seed);
      }
    }
  });
});

describe("fix the run: the rules", () => {
  const scene = start(data, rollsFor(3));
  const run = current(scene)!;
  const right = RIGHT_FIX[run.kind];
  const wrong = FIX_ORDER.find((f) => f !== right)!;

  it("pays for the right fix and nothing for a wrong one", () => {
    expect(pick(scene, right).score).toBe(100);
    expect(pick(scene, right).right).toBe(1);
    expect(pick(scene, wrong).score).toBe(0);
    expect(pick(scene, wrong).streak).toBe(0);
  });

  it("takes only one pick per run", () => {
    const once = pick(scene, wrong);
    expect(pick(once, right)).toBe(once);
  });

  it("will not move on before a pick, and ends after the last run", () => {
    expect(next(scene)).toBe(scene);
    let s = scene;
    for (let i = 0; i < s.rounds.length; i++) {
      s = next(pick(s, RIGHT_FIX[current(s)!.kind]));
    }
    expect(s.done).toBe(true);
    expect(s.score).toBe(400);
    expect(s.bestStreak).toBe(4);
  });

  it("maps each kind of run to the change that fixes it", () => {
    expect(RIGHT_FIX).toEqual({
      big: "smaller",
      small: "bigger",
      memorise: "more",
      healthy: "nothing",
    });
  });
});

/* The shipped data has to show what the game says it shows. */
describe("write.json is honest", () => {
  const healthyEnd = Math.max(
    ...data.runs.filter((r) => r.kind === "healthy").map((r) => finalOf(r)[2]),
  );

  it("puts guessing blind at ln(alphabet size)", () => {
    expect(data.blind).toBeCloseTo(Math.log(data.corpus.alphabet.length), 3);
  });

  it("starts every run at guessing blind", () => {
    for (const run of data.runs) {
      const [step, train, heldOut] = run.curve[0];
      expect(step).toBe(0);
      expect(Math.abs(train - data.blind), run.id).toBeLessThan(0.05);
      expect(Math.abs(heldOut - data.blind), run.id).toBeLessThan(0.05);
    }
  });

  it("has steps-too-big runs that end worse than guessing blind", () => {
    for (const run of data.runs.filter((r) => r.kind === "big")) {
      expect(finalOf(run)[2], run.id).toBeGreaterThan(data.blind);
      expect(peakOf(run)).toBeGreaterThan(data.blind);
    }
  });

  it("has steps-too-small runs still falling, well short of healthy", () => {
    for (const run of data.runs.filter((r) => r.kind === "small")) {
      const end = finalOf(run)[2];
      const threeQuarters = run.curve[Math.floor((run.curve.length - 1) * 0.75)][2];
      expect(end, run.id).toBeGreaterThan(healthyEnd + 0.4);
      expect(end, run.id).toBeLessThan(threeQuarters);
    }
  });

  it("has memorising runs where practice falls and new text turns back up", () => {
    for (const run of data.runs.filter((r) => r.kind === "memorise")) {
      const [, train, heldOut] = finalOf(run);
      const lowest = Math.min(...run.curve.map(([, , h]) => h));
      expect(train, run.id).toBeLessThan(heldOut - 1);
      expect(heldOut, run.id).toBeGreaterThan(lowest + 0.3);
    }
  });

  it("has healthy runs where practice and new text agree", () => {
    for (const run of data.runs.filter((r) => r.kind === "healthy")) {
      const [, train, heldOut] = finalOf(run);
      expect(Math.abs(train - heldOut), run.id).toBeLessThan(0.15);
      expect(heldOut, run.id).toBeLessThan(data.blind - 1.3);
    }
  });

  it("changes exactly one setting between a broken run and its fix", () => {
    for (const run of data.runs.filter((r) => r.kind !== "healthy")) {
      const fixed = fixedRunFor(data, run)!;
      if (run.kind === "memorise") {
        expect(run.learningRate).toBe(fixed.learningRate);
        expect(run.trainChars).toBeLessThan(fixed.trainChars);
      } else {
        expect(run.trainChars).toBe(fixed.trainChars);
        expect(run.learningRate).not.toBe(fixed.learningRate);
      }
    }
  });
});
