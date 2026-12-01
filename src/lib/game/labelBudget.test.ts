import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  answerOf,
  current,
  type LabelsData,
  MARGIN,
  next,
  pick,
  planRounds,
  type PlanRound,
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
  it("deals two where-is-the-label tasks and two spending rounds, all shuffled together", () => {
    const firsts = new Set<string>();
    for (let seed = 0; seed < 80; seed++) {
      const rounds = ANSWERS(seed);
      expect(rounds).toHaveLength(ROUND_SIZE);
      expect(rounds.filter((r) => r.kind === "source")).toHaveLength(2);
      expect(rounds.filter((r) => r.kind === "plan")).toHaveLength(2);
      firsts.add(rounds.map((r) => r.kind).join());
    }
    expect(firsts.size).toBeGreaterThan(3);
  });

  it("one spending round is won by pretrained, the other by your own labels", () => {
    for (let seed = 0; seed < 80; seed++) {
      const plans = ANSWERS(seed).flatMap((r) => (r.kind === "plan" ? [r] : []));
      expect(plans.map((r) => r.answer.approach).sort()).toEqual(["pretrained", "scratch"]);
    }
  });

  it("varies the tasks, the targets and the order", () => {
    const deals = new Set(
      Array.from({ length: 80 }, (_, s) =>
        ANSWERS(s)
          .map((r) => (r.kind === "source" ? r.task : r.target))
          .join(),
      ),
    );
    expect(deals.size).toBeGreaterThan(20);
  });

  it("caps button-mashing: one source, or always the cheapest or dearest plan, stays under 3 of 4", () => {
    const byLabels = (r: PlanRound, dir: 1 | -1) => [...r.plans].sort((a, b) => dir * (a.labelled - b.labelled))[0].id;
    const strategies: [string, (r: Round) => string][] = [
      ...SOURCE_ORDER.map((src): [string, (r: Round) => string] => [src, (r) => (r.kind === "source" ? src : r.plans[0].id)]),
      ["cheapest", (r) => (r.kind === "source" ? "people" : byLabels(r, 1))],
      ["dearest", (r) => (r.kind === "source" ? "itself" : byLabels(r, -1))],
      ["pretrained", (r) => (r.kind === "source" ? "none" : r.plans.find((p) => p.approach === "pretrained")!.id)],
    ];
    for (const [name, choose] of strategies) {
      let total = 0;
      for (let seed = 0; seed < 200; seed++) {
        let s = start(data, rollsFor(seed));
        while (!s.done) s = next(pick(s, choose(current(s)!)));
        total += s.right;
      }
      expect(total / 200, name).toBeLessThan(3);
    }
  });
});

describe("label budget: spending rounds are clear on the measurements", () => {
  it("the answer meets the target with room, and every cheaper offer misses it with room", () => {
    const rounds = planRounds(data);
    expect(rounds.length).toBeGreaterThan(2);
    for (const r of rounds) {
      expect(r.plans).toHaveLength(4);
      expect(new Set(r.plans.map((p) => p.id)).size).toBe(4);
      expect(r.answer.mistakes).toBeLessThanOrEqual(r.target * (1 - MARGIN));
      for (const p of r.plans) {
        if (p.id === r.answer.id) continue;
        if (p.labelled <= r.answer.labelled) expect(p.mistakes).toBeGreaterThan(r.target * (1 + MARGIN));
      }
    }
  });

  it("only rows with ten random tries or the full set are used", () => {
    for (const r of planRounds(data)) for (const p of r.plans) expect([10, 1]).toContain(p.draws);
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
    const right = r.kind === "source" ? r.answer : r.answer.id;
    const wrong = r.kind === "source" ? SOURCE_ORDER.find((s) => s !== r.answer)! : r.plans.find((p) => p.id !== right)!.id;
    expect(pick(scene, right).score).toBe(100);
    const once = pick(scene, wrong);
    expect(once.score).toBe(0);
    expect(pick(once, right)).toBe(once);
    expect(next(scene)).toBe(scene);
  });

  it("ends after the last round", () => {
    let s = scene;
    for (let i = 0; i < ROUND_SIZE; i++) {
      const r = current(s)!;
      s = next(pick(s, r.kind === "source" ? r.answer : r.answer.id));
    }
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

  it("every plan pick says what that plan measured, and differs by pick", () => {
    for (const r of planRounds(data)) {
      const said = r.plans.map((p) => verdict(data, r, p.id));
      expect(new Set(said).size).toBe(4);
      r.plans.forEach((p, i) => expect(said[i]).toContain(String(p.mistakes)));
    }
  });
});
