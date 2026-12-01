import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  COMPOSITIONS,
  costOf,
  current,
  cutRounds,
  type Slot,
  type LossData,
  next,
  pct,
  pick,
  poolOf,
  ROUND_SIZE,
  type Round,
  start,
  type TextModel,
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
/* Training clips a probability at 1e-12, so no single text can cost more than about 27.6. */
const lossOf = (p: number, spam: boolean) => -Math.log(Math.max(1e-12, spam ? p : 1 - p));

describe("cost of sure: the measurements", () => {
  it("loss in the data is minus the log of the probability on the truth", () => {
    for (const kinds of Object.values(data.texts))
      for (const xs of Object.values(kinds)) for (const x of xs) expect(x.loss).toBeCloseTo(lossOf(x.p, x.spam), 2);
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
    for (const model of Object.keys(COMPOSITIONS) as TextModel[])
      for (const comp of COMPOSITIONS[model]) {
        const worst = (k: Slot) => Math.max(...poolOf(data, model, k).map((x) => x.loss));
        const best = (k: Slot) => Math.min(...poolOf(data, model, k).map((x) => x.loss));
        const ranked = [...comp].sort((a, b) => best(b) - best(a));
        for (const k of comp) expect(poolOf(data, model, k).length, `${model} ${k}`).toBeGreaterThan(0);
        expect(best(ranked[0]), `${model} ${comp}`).toBeGreaterThan(1.3 * worst(ranked[1]));
      }
  });

  it("the word filter only errs one way, naive Bayes errs both ways, and the game deals a real text Bayes flagged", () => {
    const wrong = (m: TextModel) => [...data.texts[m].unsureWrong, ...data.texts[m].sureWrong];
    expect(wrong("words").every((x) => x.spam)).toBe(true);
    expect(wrong("bayes").some((x) => !x.spam)).toBe(true);
    expect(poolOf(data, "bayes", "unsureWrong").every((x) => !x.spam && x.p > 0.5)).toBe(true);
  });

  it("the game never deals a text the reel already priced", () => {
    const shown = new Set([...data.costliest, ...data.reel].filter((x) => truthP(x) < 0.5).map((x) => x.body));
    for (let seed = 0; seed < 80; seed++)
      for (const r of deal(seed)) if (r.kind === "texts") for (const x of r.texts) expect(shown.has(x.body)).toBe(false);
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
  const rounds = cutRounds(data);
  const spam = data.split.testSpam;

  it("the answer is the cheapest row for the job by at least 2, rows in order and all different", () => {
    expect(rounds.length).toBeGreaterThan(20);
    for (const r of rounds) {
      const cost = r.options.map((o) => costOf(o, r.job, spam));
      r.options.forEach((o, i) => {
        if (i !== r.answer) expect(cost[i]).toBeGreaterThanOrEqual(cost[r.answer] + 2);
        if (i > 0) expect(o.cut).toBeGreaterThan(r.options[i - 1].cut);
      });
      expect(new Set(r.options.map((o) => `${o.caught}/${o.falseAlarms}`)).size).toBe(4);
    }
  });

  it("neither the most accurate row nor the first row with no real text flagged is ever the answer", () => {
    for (const r of rounds) {
      const top = r.options.reduce((a, o, i) => (o.accuracy > r.options[a].accuracy ? i : a), 0);
      expect(top).not.toBe(r.answer);
      expect(Math.max(0, r.options.findIndex((o) => o.falseAlarms === 0))).not.toBe(r.answer);
    }
  });

  it("deals the answer in at least three different rows for each job", () => {
    for (const job of ["delete", "folder"]) {
      const at = new Set<number>();
      for (let seed = 0; seed < 200; seed++) for (const r of deal(seed)) if (r.kind === "cut" && r.job === job) at.add(r.answer);
      expect(at.size, job).toBeGreaterThanOrEqual(3);
    }
  });

  it("sometimes the answer flags real texts, so 'flag none' is not the rule", () => {
    expect(rounds.some((r) => r.job === "delete" && r.options[r.answer].falseAlarms > 0)).toBe(true);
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
      expect(texts.map((r) => r.model).sort()).toEqual(["bayes", "words"]);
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
    /* The habit the reviewer found: among texts labelled spam, take the lowest bar. */
    const lowSpam = (r: Round) =>
      r.kind === "texts" ? r.texts.reduce((a, x, i) => (x.spam && (!r.texts[a].spam || x.p < r.texts[a].p) ? i : a), 0) : 0;
    const topAcc = (r: Round) =>
      r.kind === "cut" ? r.options.reduce((a, o, i) => (o.accuracy > r.options[a].accuracy ? i : a), 0) : 0;
    const firstClean = (r: Round) => (r.kind === "cut" ? Math.max(0, r.options.findIndex((o) => o.falseAlarms === 0)) : 0);
    const strategies: [string, (r: Round) => number][] = [
      ...[0, 1, 2, 3].map((n): [string, (r: Round) => number] => [`always ${n}`, (r) => (r.kind === "texts" ? Math.min(n, 2) : n)]),
      ["most extreme bar + top accuracy", (r) => (r.kind === "texts" ? extreme(r) : topAcc(r))],
      ["first wrong side + loosest", (r) => (r.kind === "texts" ? wrongSide(r) : 0)],
      ["first wrong side + strictest", (r) => (r.kind === "texts" ? wrongSide(r) : 3)],
      ["lowest spam bar + first clean row", (r) => (r.kind === "texts" ? lowSpam(r) : firstClean(r))],
      ["lowest spam bar + row 2", (r) => (r.kind === "texts" ? lowSpam(r) : 1)],
      ["lowest spam bar + row 3", (r) => (r.kind === "texts" ? lowSpam(r) : 2)],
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

  it("every pick gets its own explanation: a short plain line, then the numbers it rests on, never an em dash", () => {
    for (let seed = 0; seed < 40; seed++)
      for (const r of deal(seed)) {
        const n = r.kind === "texts" ? 3 : 4;
        const said = Array.from({ length: n }, (_, i) => verdict(data, r, i));
        expect(new Set(said.map((v) => v.line + v.detail)).size).toBe(n);
        said.forEach((v, i) => {
          expect(v.line + v.detail).not.toMatch(/\u2014/);
          expect(v.line.split(/\s+/).length).toBeLessThanOrEqual(24);
          if (r.kind === "texts") expect(v.detail).toContain(r.texts[i].loss.toFixed(2));
          else expect(v.detail).toContain(`= ${costOf(r.options[i], r.job, data.split.testSpam)}`);
        });
      }
  });

  it("never prints a sure bet as certain", () => {
    expect(pct(0.99998)).toBe(">99.99%");
    expect(pct(2e-7)).toBe("<0.01%");
    expect(pct(0.5)).toBe("50.0%");
  });
});
