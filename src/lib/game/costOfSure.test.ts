import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  COMPOSITIONS,
  current,
  cutRounds,
  JOBS,
  type LossData,
  next,
  pick,
  ROUND_SIZE,
  type Round,
  start,
  truthP,
  verdict,
} from "./costOfSure";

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
const deal = (seed: number) => start(data, rollsFor(seed)).rounds;
const lossOf = (p: number, spam: boolean) => -Math.log(spam ? p : 1 - p);

describe("cost of sure: the measurements", () => {
  it("loss in the data is minus the log of the probability on the truth", () => {
    for (const xs of Object.values(data.texts))
      for (const x of xs) expect(x.loss).toBeCloseTo(lossOf(x.p, x.spam), 2);
  });

  it("five texts of 1,115 carry over a third of the word filter's loss", () => {
    expect(data.costliest).toHaveLength(5);
    expect(data.costliestShare).toBeGreaterThan(0.33);
    const l = data.costliest.map((x) => x.loss);
    expect([...l].sort((a, b) => b - a)).toEqual(l);
  });

  it("the more accurate filter can have the higher loss, carried by its mistakes", () => {
    const by = Object.fromEntries(data.models.map((m) => [m.id, m]));
    expect(by.bayes.accuracy).toBeGreaterThan(by.words.accuracy);
    expect(by.bayes.loss).toBeGreaterThan(by.words.loss);
    expect(by.bayes.lossFromWrong).toBeGreaterThan(0.9);
  });

  it("a stricter cut-off never catches more spam or flags more real texts", () => {
    for (const m of data.models)
      for (let i = 1; i < m.cuts.length; i++) {
        expect(m.cuts[i].caught).toBeLessThanOrEqual(m.cuts[i - 1].caught);
        expect(m.cuts[i].falseAlarms).toBeLessThanOrEqual(m.cuts[i - 1].falseAlarms);
      }
  });
});

describe("cost of sure: which text costs most", () => {
  it("every composition has one clear costliest text: at least 1.3 times the next", () => {
    for (const comp of COMPOSITIONS) {
      const worst = (k: keyof LossData["texts"]) => Math.max(...data.texts[k].map((x) => x.loss));
      const best = (k: keyof LossData["texts"]) => Math.min(...data.texts[k].map((x) => x.loss));
      const ranked = [...comp].sort((a, b) => best(b) - best(a));
      expect(best(ranked[0])).toBeGreaterThan(1.3 * worst(ranked[1]));
    }
  });

  it("every dealt answer is the text with the highest loss", () => {
    for (let seed = 0; seed < 60; seed++)
      for (const r of deal(seed))
        if (r.kind === "texts") {
          const l = r.texts.map((x) => x.loss);
          expect(l[r.answer]).toBe(Math.max(...l));
        }
  });
});

describe("cost of sure: cut-off for the job", () => {
  it("the answer keeps the job's rule, every looser offer breaks it, every stricter offer catches less", () => {
    const rounds = cutRounds(data);
    expect(rounds.length).toBeGreaterThan(5);
    for (const r of rounds) {
      const a = r.options[r.answer];
      const limit = JOBS[r.job].limit;
      expect(a.falseAlarms).toBeLessThanOrEqual(limit);
      r.options.forEach((o, i) => {
        if (o.cut < a.cut) expect(o.falseAlarms, `${r.model} ${r.job}`).toBeGreaterThan(limit);
        if (o.cut > a.cut) expect(o.caught).toBeLessThan(a.caught);
        if (i > 0) expect(o.cut).toBeGreaterThan(r.options[i - 1].cut);
      });
      expect(r.options).toHaveLength(4);
    }
  });

  it("the right cut-off is never first, and not always in the same place", () => {
    expect(new Set(cutRounds(data).map((r) => r.answer)).size).toBeGreaterThan(1);
    for (const r of cutRounds(data)) expect(r.answer).toBeGreaterThan(0);
  });

  it("highest accuracy is the wrong cut-off in some rounds", () => {
    const traps = cutRounds(data).filter((r) => {
      const best = r.options.reduce((a, o, i) => (o.accuracy > r.options[a].accuracy ? i : a), 0);
      return best !== r.answer;
    });
    expect(traps.length).toBeGreaterThan(1);
  });
});

describe("cost of sure: the deal", () => {
  it("deals two text rounds and two cut-off rounds, one per job, on different filters", () => {
    const orders = new Set<string>();
    for (let seed = 0; seed < 80; seed++) {
      const rounds = deal(seed);
      expect(rounds).toHaveLength(ROUND_SIZE);
      const texts = rounds.flatMap((r) => (r.kind === "texts" ? [r] : []));
      const cuts = rounds.flatMap((r) => (r.kind === "cut" ? [r] : []));
      expect(texts).toHaveLength(2);
      expect(new Set(texts.map((r) => r.comp)).size).toBe(2);
      expect(cuts.map((r) => r.job).sort()).toEqual(["delete", "folder"]);
      expect(cuts[0].model).not.toBe(cuts[1].model);
      orders.add(rounds.map((r) => r.kind).join());
    }
    expect(orders.size).toBeGreaterThan(3);
  });

  it("puts the costliest text in every position", () => {
    const at = new Set<number>();
    for (let seed = 0; seed < 60; seed++) for (const r of deal(seed)) if (r.kind === "texts") at.add(r.answer);
    expect(at.size).toBe(3);
  });

  it("caps button-mashing below 2.5 of 4", () => {
    const extreme = (r: Round) =>
      r.kind === "texts" ? r.texts.reduce((a, x, i) => (Math.abs(x.p - 0.5) > Math.abs(r.texts[a].p - 0.5) ? i : a), 0) : 0;
    const wrongSide = (r: Round) => (r.kind === "texts" ? Math.max(0, r.texts.findIndex((x) => truthP(x) < 0.5)) : 0);
    const topAcc = (r: Round) =>
      r.kind === "cut" ? r.options.reduce((a, o, i) => (o.accuracy > r.options[a].accuracy ? i : a), 0) : 0;
    const strategies: [string, (r: Round) => number][] = [
      ...[0, 1, 2, 3].map((n): [string, (r: Round) => number] => [`always ${n}`, (r) => (r.kind === "texts" ? Math.min(n, 2) : n)]),
      ["most extreme bar + top accuracy", (r) => (r.kind === "texts" ? extreme(r) : topAcc(r))],
      ["first wrong side + loosest", (r) => (r.kind === "texts" ? wrongSide(r) : 0)],
      ["first wrong side + strictest", (r) => (r.kind === "texts" ? wrongSide(r) : 3)],
    ];
    for (const [name, choose] of strategies) {
      let total = 0;
      for (let seed = 0; seed < 300; seed++) {
        let s = start(data, rollsFor(seed));
        while (!s.done) s = next(pick(s, choose(current(s)!)));
        total += s.right;
      }
      expect(total / 300, name).toBeLessThan(2.5);
    }
  });
});

describe("cost of sure: the rules and the words", () => {
  it("pays 100 once per round and ends after the last", () => {
    let s = start(data, rollsFor(4));
    const r = current(s)!;
    const once = pick(s, r.answer);
    expect(once.score).toBe(100);
    expect(pick(once, (r.answer + 1) % 3)).toBe(once);
    for (let i = 0; i < ROUND_SIZE; i++) s = next(pick(s, current(s)!.answer));
    expect(s.done).toBe(true);
    expect(s.right).toBe(ROUND_SIZE);
  });

  it("every pick gets its own explanation with the numbers it rests on, never an em dash", () => {
    for (let seed = 0; seed < 40; seed++)
      for (const r of deal(seed)) {
        const n = r.kind === "texts" ? 3 : 4;
        const said = Array.from({ length: n }, (_, i) => verdict(data, r, i));
        expect(new Set(said).size).toBe(n);
        said.forEach((v, i) => {
          expect(v).not.toMatch(/\u2014/);
          if (r.kind === "texts") expect(v).toContain(r.texts[i].loss.toFixed(2));
          else expect(v).toContain(`${r.options[i].caught} of`);
        });
      }
  });
});
