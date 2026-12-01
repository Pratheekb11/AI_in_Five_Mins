import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  answerOf,
  type Approach,
  current,
  decisive,
  type LabelsData,
  next,
  pick,
  ROUND_SIZE,
  type Source,
  SOURCE_ORDER,
  start,
  TASKS,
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

const ANSWERS = (seed: number) => start(data, rollsFor(seed)).rounds;

describe("label budget: the deal", () => {
  it("deals three where-is-the-label tasks, then a small budget, then a large one", () => {
    for (let seed = 0; seed < 80; seed++) {
      const rounds = ANSWERS(seed);
      expect(rounds).toHaveLength(ROUND_SIZE);
      expect(rounds.slice(0, 3).every((r) => r.kind === "source")).toBe(true);
      const ids = rounds.flatMap((r) => (r.kind === "source" ? [r.task] : []));
      expect(new Set(ids).size).toBe(3);
      const [small, large] = rounds.slice(3);
      expect(small.kind === "budget" && small.answer).toBe("pretrained");
      expect(large.kind === "budget" && large.answer).toBe("scratch");
    }
  });

  it("deals only budgets where one side won at least 9 draws in 10", () => {
    for (let seed = 0; seed < 80; seed++)
      for (const r of ANSWERS(seed)) if (r.kind === "budget") expect(decisive(r.row)).toBe(true);
    const close = data.curve.filter((r) => !decisive(r)).map((r) => r.labelled);
    expect(close.length).toBeGreaterThan(0);
  });

  it("varies the tasks, their order and the budgets", () => {
    const deals = new Set(
      Array.from({ length: 80 }, (_, s) =>
        ANSWERS(s)
          .map((r) => (r.kind === "source" ? r.task : r.row.labelled))
          .join(),
      ),
    );
    expect(deals.size).toBeGreaterThan(25);
  });

  it("caps button-mashing: one answer every time averages well under half marks", () => {
    for (const src of SOURCE_ORDER)
      for (const approach of ["pretrained", "scratch"] as Approach[]) {
        let total = 0;
        for (let seed = 0; seed < 200; seed++) {
          let s = start(data, rollsFor(seed));
          while (!s.done) s = next(pick(s, current(s)!.kind === "source" ? src : approach));
          total += s.right;
        }
        expect(total / 200, `${src}/${approach}`).toBeLessThan(3);
      }
  });
});

describe("label budget: answers come from the measurements", () => {
  it("the budget answer is whichever made fewer mistakes", () => {
    for (const row of data.curve) {
      if (answerOf(row) === "pretrained") expect(row.meaningsMistakes).toBeLessThan(row.wordsMistakes);
      else expect(row.wordsMistakes).toBeLessThan(row.meaningsMistakes);
    }
  });

  it("the crossover is real: pretrained wins with few labels, your own model with many", () => {
    expect(answerOf(data.curve[1])).toBe("pretrained");
    expect(answerOf(data.curve.at(-1)!)).toBe("scratch");
  });

  it("two groups with no labels do not find the spam, and junking the spammier one is worse than nothing", () => {
    const two = data.groups["2"];
    expect(Math.max(...two.spamShare)).toBeLessThan(50);
    expect(two.topGroupMistakes).toBeGreaterThan(data.testSpam);
  });

  it("grouping Oxford months with no labels finds summer", () => {
    const [warm, cool] = data.weather.groups;
    expect(warm.meanHigh).toBeGreaterThan(cool.meanHigh);
    expect(warm.aprToSep / warm.months).toBeGreaterThan(0.9);
    expect(warm.months + cool.months).toBe(data.weather.months);
  });

  it("chapter 1's model learned from its free labels", () => {
    expect(data.write.heldOut).toBeLessThan(data.write.blind);
  });

  it("each task has one right source, and every source is somebody's answer", () => {
    const answers = Object.values(TASKS).map((t) => t.answer);
    for (const s of SOURCE_ORDER) expect(answers).toContain(s);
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

  it("pays 100 for the right call and nothing otherwise, one pick per round", () => {
    const r = current(scene)!;
    const wrong = r.kind === "source" ? SOURCE_ORDER.find((s) => s !== r.answer)! : r.answer === "pretrained" ? "scratch" : "pretrained";
    expect(pick(scene, r.answer).score).toBe(100);
    const once = pick(scene, wrong);
    expect(once.score).toBe(0);
    expect(pick(once, r.answer)).toBe(once);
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
  it("every pick on every task gets its own explanation, never an em dash", () => {
    for (const id of Object.keys(TASKS) as (keyof typeof TASKS)[]) {
      const r = { kind: "source" as const, task: id, answer: TASKS[id].answer };
      const said = SOURCE_ORDER.map((s: Source) => verdict(data, r, s));
      expect(new Set(said).size).toBe(SOURCE_ORDER.length);
      for (const v of said) expect(v).not.toMatch(/\u2014/);
    }
  });

  it("the spam task quotes what grouping cost", () => {
    const r = { kind: "source" as const, task: "spam" as const, answer: TASKS.spam.answer };
    expect(verdict(data, r, "none")).toContain(String(data.groups["2"].topGroupMistakes));
  });

  it("budget verdicts quote both counts and the draws won, and differ by pick", () => {
    for (const row of data.curve.filter(decisive)) {
      const r = { kind: "budget" as const, row, answer: answerOf(row) };
      const both = (["pretrained", "scratch"] as Approach[]).map((c) => verdict(data, r, c));
      expect(both[0]).not.toBe(both[1]);
      for (const v of both) {
        expect(v).toContain(String(row.wordsMistakes));
        expect(v).toContain(String(row.meaningsMistakes));
        if (row.draws > 1) expect(v).toMatch(/\d+ of 10 draws/);
        expect(v).not.toMatch(/\u2014/);
      }
    }
  });
});
