import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  answerOf,
  answerId,
  budgetRounds,
  CALL_ORDER,
  callOf,
  type Choice,
  current,
  type LabelsData,
  next,
  pick,
  type Round,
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
  it("deals two where-is-the-label tasks and two budget calls, all shuffled together", () => {
    const orders = new Set<string>();
    for (let seed = 0; seed < 80; seed++) {
      const rounds = ANSWERS(seed);
      expect(rounds).toHaveLength(ROUND_SIZE);
      expect(rounds.filter((r) => r.kind === "source")).toHaveLength(2);
      expect(rounds.filter((r) => r.kind === "budget")).toHaveLength(2);
      orders.add(rounds.map((r) => r.kind).join());
    }
    expect(orders.size).toBeGreaterThan(3);
  });

  it("the two budget calls never share an answer, and every answer turns up", () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) {
      const calls = ANSWERS(seed).flatMap((r) => (r.kind === "budget" ? [r.answer] : []));
      expect(new Set(calls).size).toBe(2);
      calls.forEach((c) => seen.add(c));
    }
    expect([...seen].sort()).toEqual([...CALL_ORDER].sort());
  });

  it("varies the tasks, the budgets and the order", () => {
    const deals = new Set(
      Array.from({ length: 80 }, (_, s) =>
        ANSWERS(s)
          .map((r) => (r.kind === "source" ? r.task : r.row.labelled))
          .join(),
      ),
    );
    expect(deals.size).toBeGreaterThan(30);
  });

  it("caps button-mashing: one answer every time stays under 2 of 4 on average", () => {
    const strategies: [string, (r: Round) => Choice][] = SOURCE_ORDER.flatMap((src) =>
      CALL_ORDER.map((call): [string, (r: Round) => Choice] => [`${src}+${call}`, (r) => (r.kind === "source" ? src : call)]),
    );
    for (const [name, choose] of strategies) {
      let total = 0;
      for (let seed = 0; seed < 300; seed++) {
        let s = start(data, rollsFor(seed));
        while (!s.done) s = next(pick(s, choose(current(s)!)));
        total += s.right;
      }
      expect(total / 300, name).toBeLessThan(2);
    }
  });
});

describe("label budget: budget calls follow the random tries", () => {
  it("a clear call needs 9 of 10 tries; too close means neither side won more than 7", () => {
    for (const r of budgetRounds(data)) {
      const { meaningsWins: p, wordsWins: w, draws } = r.row;
      if (r.answer === "pretrained") expect(p).toBeGreaterThanOrEqual(draws === 1 ? 1 : 9);
      if (r.answer === "scratch") expect(w).toBeGreaterThanOrEqual(draws === 1 ? 1 : 9);
      if (r.answer === "close") expect(Math.max(p, w)).toBeLessThanOrEqual(7);
    }
  });

  it("every call has at least one budget, and in-between budgets are not dealt", () => {
    const rounds = budgetRounds(data);
    for (const c of CALL_ORDER) expect(rounds.some((r) => r.answer === c)).toBe(true);
    for (const row of data.curve) {
      const wins = Math.max(row.meaningsWins, row.wordsWins);
      if (row.draws === 10 && wins === 8) expect(callOf(row)).toBeNull();
    }
  });

  it("measured: few labels go to pretrained, the middle is a coin flip, every label goes to yours", () => {
    const by = Object.fromEntries(budgetRounds(data).map((r) => [r.row.labelled, r.answer]));
    expect(by[10]).toBe("pretrained");
    expect(by[100]).toBe("pretrained");
    expect(by[500]).toBe("close");
    expect(by[4459]).toBe("scratch");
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
    expect(answerOf(data.curve[2])).toBe("pretrained");
    expect(answerOf(data.curve.at(-1)!)).toBe("scratch");
  });

  it("two groups with no labels do not make a spam filter: junking the spammier one is far worse than labels", () => {
    const two = data.groups["2"];
    expect(Math.max(...two.spamShare)).toBeLessThan(50);
    expect(two.topGroupMistakes).toBeGreaterThan(3 * data.curve.at(-1)!.wordsMistakes);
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
    const right = answerId(r);
    const wrong = r.kind === "source" ? SOURCE_ORDER.find((s) => s !== r.answer)! : CALL_ORDER.find((c) => c !== r.answer)!;
    expect(pick(scene, right).score).toBe(100);
    const once = pick(scene, wrong);
    expect(once.score).toBe(0);
    expect(pick(once, right)).toBe(once);
    expect(next(scene)).toBe(scene);
  });

  it("ends after the last round", () => {
    let s = scene;
    for (let i = 0; i < ROUND_SIZE; i++) s = next(pick(s, answerId(current(s)!)));
    expect(s.done).toBe(true);
    expect(s.right).toBe(ROUND_SIZE);
  });
});

describe("label budget: the words", () => {
  it("every pick on every task gets its own explanation, names the kind of learning, never an em dash", () => {
    for (const id of Object.keys(TASKS) as (keyof typeof TASKS)[]) {
      const r = { kind: "source" as const, task: id, answer: TASKS[id].answer };
      const said = SOURCE_ORDER.map((s: Source) => verdict(data, r, s));
      expect(new Set(said).size).toBe(SOURCE_ORDER.length);
      for (const v of said) {
        expect(v).not.toMatch(/\u2014/);
        expect(v).toMatch(/supervised/);
      }
    }
  });

  it("every budget pick prints both measurements and what a costlier false alarm does", () => {
    for (const r of budgetRounds(data)) {
      const said = CALL_ORDER.map((c) => verdict(data, r, c));
      expect(new Set(said).size).toBe(CALL_ORDER.length);
      for (const v of said) {
        expect(v).toContain(String(r.row.meaningsMistakes));
        expect(v).toContain(String(r.row.wordsMistakes));
        expect(v).toContain(`${r.row.meaningsFalseAlarms} false alarms`);
      }
    }
  });

  it("says where weighting a false alarm as five missed spam flips the call, and only there", () => {
    const at200 = budgetRounds(data).find((r) => r.row.labelled === 200)!;
    expect(verdict(data, at200, "pretrained")).toMatch(/flips/);
    const at10 = budgetRounds(data).find((r) => r.row.labelled === 10)!;
    expect(verdict(data, at10, "pretrained")).not.toMatch(/flips/);
  });
});
