import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  amongText,
  CHEAT_SHEET,
  consequence,
  current,
  dealt,
  finalOf,
  FIX_ORDER,
  next,
  peakOf,
  pick,
  RIGHT_FIX,
  type RunKind,
  signature,
  start,
  stopStep,
  type WriteData,
} from "./fixTheRun";

const data: WriteData = JSON.parse(
  readFileSync("public/data/write.json", "utf8"),
);

/* mulberry32: a real spread of rolls, the way Math.random would give them. */
const rollsFor = (seed: number) => {
  let a = seed + 1;
  return Array.from({ length: 24 }, () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
};

const KINDS: RunKind[] = ["big", "small", "memorise", "healthy"];

describe("fix the run: the deal", () => {
  it("deals four different runs, all of a dealt kind", () => {
    for (let seed = 0; seed < 80; seed++) {
      const rounds = start(data, rollsFor(seed)).rounds;
      expect(rounds).toHaveLength(4);
      expect(new Set(rounds.map((r) => r.id)).size).toBe(4);
      for (const r of rounds) expect(KINDS).toContain(r.kind);
    }
  });

  it("can repeat a kind, so the last round is never free by elimination", () => {
    const repeats = Array.from({ length: 80 }, (_, seed) => {
      const kinds = start(data, rollsFor(seed)).rounds.map((r) => r.kind);
      return new Set(kinds).size < 4;
    });
    expect(repeats.some(Boolean)).toBe(true);
  });

  it("never deals one kind more than twice", () => {
    for (let seed = 0; seed < 200; seed++) {
      const kinds = start(data, rollsFor(seed)).rounds.map((r) => r.kind);
      for (const k of KINDS) expect(kinds.filter((x) => x === k).length).toBeLessThanOrEqual(2);
    }
  });

  it("varies between games", () => {
    const deals = new Set(
      Array.from({ length: 80 }, (_, seed) =>
        start(data, rollsFor(seed)).rounds.map((r) => r.id).join(),
      ),
    );
    expect(deals.size).toBeGreaterThan(30);
  });
});

describe("fix the run: every choice has a real consequence", () => {
  it("lands the right fix on the healthy run with the same seed", () => {
    for (const run of dealt(data)) {
      const after = consequence(data, run, RIGHT_FIX[run.kind!]).run!;
      expect(after, run.id).toBeDefined();
      expect(after.kind).toBe("healthy");
      expect(after.seed).toBe(run.seed);
    }
  });

  it("changes exactly one setting between a run and each consequence", () => {
    for (const run of dealt(data)) {
      for (const fix of FIX_ORDER) {
        const after = consequence(data, run, fix).run;
        if (!after || after.id === run.id) continue;
        expect(after.seed).toBe(run.seed);
        if (fix === "more") {
          expect(after.learningRate).toBe(run.learningRate);
          expect(after.trainChars).toBeGreaterThan(run.trainChars);
        } else {
          expect(after.data).toBe(run.data);
          expect(after.trainChars).toBe(run.trainChars);
          if (fix === "smaller") expect(after.learningRate).toBeLessThan(run.learningRate);
          if (fix === "bigger") expect(after.learningRate).toBeGreaterThan(run.learningRate);
        }
      }
    }
  });

  it("has a run, or an honest reason, for every choice on every dealt run", () => {
    for (const run of dealt(data)) {
      for (const fix of FIX_ORDER) {
        const c = consequence(data, run, fix);
        expect(c.run !== null || c.note.length > 0, `${run.id} ${fix}`).toBe(true);
      }
    }
  });

  it("keeps the run as it is when nothing is changed", () => {
    for (const run of dealt(data)) {
      expect(consequence(data, run, "nothing").run).toBe(run);
    }
  });
});

describe("the cheat sheet, as rules", () => {
  it("sorts every dealt run into the kind it really is", () => {
    for (const run of dealt(data)) {
      expect(signature(run, data.blind), run.id).toBe(run.kind);
    }
  });
});

describe("fix the run: the rules", () => {
  const scene = start(data, rollsFor(3));
  const run = current(scene)!;
  const right = RIGHT_FIX[run.kind!];
  const wrong = FIX_ORDER.find((f) => f !== right)!;

  it("pays for the right fix and nothing for a wrong one", () => {
    expect(pick(scene, right).score).toBe(100);
    expect(pick(scene, wrong).score).toBe(0);
  });

  it("takes only one pick per run", () => {
    const once = pick(scene, wrong);
    expect(pick(once, right)).toBe(once);
  });

  it("will not move on before a pick, and ends after the last run", () => {
    expect(next(scene)).toBe(scene);
    let s = scene;
    for (let i = 0; i < s.rounds.length; i++) {
      s = next(pick(s, RIGHT_FIX[current(s)!.kind!]));
    }
    expect(s.done).toBe(true);
    expect(s.score).toBe(400);
  });
});

describe("where a memorising run should have stopped", () => {
  it("is the step where new-text loss was lowest", () => {
    for (const run of dealt(data).filter((r) => r.kind === "memorise")) {
      const step = stopStep(run);
      const lowest = Math.min(...run.curve.map(([, , h]) => h));
      expect(run.curve.find(([s]) => s === step)![2]).toBe(lowest);
      expect(step).toBeLessThan(finalOf(run)[0]);
    }
  });
});

/* The shipped data has to show what the game says it shows. */
describe("write.json is honest", () => {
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

  it("has every dealt kind, at least twice", () => {
    for (const kind of KINDS) {
      expect(dealt(data).filter((r) => r.kind === kind).length, kind).toBeGreaterThanOrEqual(2);
    }
  });

  it("has big runs that go worse than guessing blind", () => {
    for (const run of dealt(data).filter((r) => r.kind === "big")) {
      expect(peakOf(run)).toBeGreaterThan(data.blind);
    }
  });

  it("counts only words that are really in the book", () => {
    for (const c of data.reel.checkpoints) {
      for (const [a, b] of c.words.spans) {
        expect(b - a).toBeGreaterThanOrEqual(3);
        expect(c.text.slice(a, b)).toMatch(/^[a-z]+$/);
      }
      expect(c.words.real).toBe(c.words.spans.length);
    }
    const first = data.reel.checkpoints[0].words.real;
    const lastReal = data.reel.checkpoints.at(-1)!.words.real;
    expect(lastReal).toBeGreaterThan(first);
  });
});

describe("the cheat sheet, as words", () => {
  it("has one line per kind", () => {
    expect(CHEAT_SHEET.map((c) => c.kind).sort()).toEqual([...KINDS].sort());
  });
});

describe("amongText", () => {
  it("counts characters while the model beats guessing blind", () => {
    expect(amongText(data.blind, data.blind)).toBe("picking 1 of 36");
    expect(amongText(Math.log(7), data.blind)).toBe("picking 1 of 7");
  });
  it("keeps a decimal near certainty, so 1.4 never reads as 1", () => {
    expect(amongText(Math.log(1.4), data.blind)).toBe("picking 1 of 1.4");
  });
  it("says so plainly once it is worse than guessing blind", () => {
    expect(amongText(33.9, data.blind)).toBe("worse than guessing blind");
  });
});
