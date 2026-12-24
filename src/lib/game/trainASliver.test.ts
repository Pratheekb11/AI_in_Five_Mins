import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import {
  type Arm,
  atStop,
  bandOf,
  breakEven,
  chosen,
  EARLY,
  gapAt,
  gapChosen,
  gapGentlest,
  GPT_LEVELS,
  gptGapAt,
  LATE,
  LEVELS,
  correctChoice,
  diff,
  gptRows,
  longRow,
  type LoraData,
  mean,
  MISSIONS,
  newScene,
  nextMission,
  OLD,
  optionsOf,
  patternRows,
  pick,
  pickedRight,
  pointsOf,
  qwenAdapter,
  RANK,
  rankRows,
  scaleRows,
  SHARE_BANDS,
  sliver,
  sliverView,
  swapRows,
  trainedBy,
  trainingBytes,
} from "./trainASliver";

/* Only the shipped data is read here. What needs the books or the raw runs is checked in the build script. */
const d: LoraData = JSON.parse(readFileSync("public/data/lora.json", "utf8"));
const v = sliverView(d);
const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
const all = rankRows(d, null);
const row = (arm: Arm) => all.find((r) => r.arm === arm)!;

describe("train a sliver: rules", () => {
  it("has four missions, each with different options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["count", "small", "real", "forget"]);
    MISSIONS.forEach((_, i) => {
      const o = optionsOf(v, i);
      expect(new Set(o).size).toBe(o.length);
      expect(correctChoice(v, i)).toBeGreaterThanOrEqual(0);
      expect(correctChoice(v, i)).toBeLessThan(o.length);
    });
  });

  it("scores a pick once, ignores a second, and lets a wrong pick go on", () => {
    const right = correctChoice(v, 0);
    const s = pick(v, newScene(), right);
    expect(pointsOf(s)).toBe(100);
    expect(pickedRight(v, s)).toBe(true);
    expect(pick(v, s, (right + 1) % 4)).toBe(s);
    const wrong = pick(v, newScene(), (right + 1) % 4);
    expect(pointsOf(wrong)).toBe(0);
    expect(nextMission(wrong).mission).toBe(1);
  });

  it("refuses out-of-range picks and moving on before a pick", () => {
    for (const bad of [-1, 4, 1.5]) expect(pick(v, newScene(), bad)).toEqual(newScene());
    expect(nextMission(newScene())).toEqual(newScene());
  });

  it("finishes after the fourth mission with up to 400 points", () => {
    let s = newScene();
    for (let i = 0; i < MISSIONS.length; i++) s = nextMission(pick(v, s, correctChoice(v, s.mission)));
    expect(s.done).toBe(true);
    expect(pointsOf(s)).toBe(400);
    expect(nextMission(s)).toBe(s);
  });

  it("the share bands touch, do not overlap, and cover every share", () => {
    for (let i = 1; i < SHARE_BANDS.length; i++) expect(SHARE_BANDS[i][0]).toBe(SHARE_BANDS[i - 1][1]);
    for (let x = -0.5; x <= 1.5; x += 0.01) expect(bandOf(x)).toBeGreaterThanOrEqual(0);
  });

  it("the right option of missions 2 and 3 follows the data, not a fixed answer", () => {
    const p = structuredClone(v);
    p.rank.share.mean = 0.3;
    p.gpt.share.mean = 0.6;
    expect(correctChoice(p, missionOf("small"))).toBe(0);
    expect(correctChoice(p, missionOf("real"))).toBe(1);
  });

  it("the right option moves about: never twice running in one place, and every place of three is right once", () => {
    const at = MISSIONS.map((_, i) => correctChoice(v, i));
    for (let i = 1; i < at.length; i++) expect(at[i], `mission ${i + 1}`).not.toBe(at[i - 1]);
    expect(new Set(at).size).toBeGreaterThanOrEqual(3);
  });

  it("numbers offered as options are in order", () => {
    const n = optionsOf(v, 0).map((s) => Number(s.replaceAll(",", "")));
    expect([...n].sort((a, b) => a - b)).toEqual(n);
  });

  it("questions state the settings their answers depend on", () => {
    expect(MISSIONS[missionOf("small")].goal(v)).toMatch(/20,000 steps at most.*Rank 8/);
    expect(MISSIONS[missionOf("real")].goal(v)).toMatch(/up to 5 times.*Rank 8/);
    expect(MISSIONS[missionOf("forget")].goal(v)).toMatch(/both ways at learning rate 0\.1, each stopped at its best step for recipes.*2\.13, against 2\.39.*1\.84, against 1\.63/);
  });

  it("no answer turns up before its question, in the text the game and the reel show", () => {
    const reel = readFileSync("src/components/machines/SliverReel.tsx", "utf8");
    expect(reel).not.toMatch(/v\.(rank|gpt|trade|count)\b/);
    const before = (i: number) => MISSIONS.slice(0, i + 1).map((m, k) => m.goal(v) + (k < i ? m.rule(v) : "")).join(" ");
    expect(before(0)).not.toContain("57,344");
    expect(before(2)).not.toMatch(/bigger model|real models?|small model/i);
    /* mission 4: nothing before it speaks of Alice's loss, of forgetting, or of comparing at equal scores */
    expect(before(2)).not.toMatch(/forg[eo]t|old skill|equal|protect/i);
    expect(reel).not.toMatch(/(needs|kept|lost|protect)[^*]*Alice/);
  });
});

describe("train a sliver: the arithmetic", () => {
  it("counts an adapter by hand", () => {
    expect(sliver({ in: 3584, out: 3584 }, 8)).toBe(57344);
    expect(breakEven({ in: 128, out: 36 })).toBeCloseTo(28.1, 1);
    for (const s of d.sizes) expect(s.trained).toBe(d.model.tables.reduce((n, t) => n + sliver(t, Math.min(s.rank, t.max)), 0));
    /* rank 50 holds more than the two tables, and more than the whole model */
    expect(trainedBy(d, 50)).toBeGreaterThan(trainedBy(d, "tables"));
    expect(trainedBy(d, 50)).toBeGreaterThan(d.model.params);
  });

  it("the 7B model's count is what its weight index says, and memory follows from it", () => {
    expect(2 * d.qwen.params).toBe(d.qwen.bytes);
    expect(d.qwen.layers).toBe(28);
    expect(d.qwen.tables).toHaveLength(7);
    expect(qwenAdapter(d, 8)).toBe(20185088);
    expect(trainingBytes(d.qwen.params, null)).toBe(16 * d.qwen.params);
    expect(trainingBytes(d.qwen.params, qwenAdapter(d, 8)) / 1e9).toBeCloseTo(15.55, 1);
  });

  it("the page's sums about DistilGPT-2 hold", () => {
    for (const r of gptRows(d)) if (r.arm !== "full") expect(r.trained).toBe(73728 * (r.arm as number));
    expect(d.gpt2.checks.adapterBytes).toBeGreaterThan(4 * 73728 * RANK);
    expect(d.gpt2.checks.adapterBytes).toBeLessThan(4 * 73728 * RANK * 1.01);
  });
});

describe("train a sliver: the data", () => {
  it("has every run the page speaks of, scored at every point", () => {
    for (const c of [...d.grid, ...d.adam.cells, ...d.scale]) {
      expect(c.curves).toHaveLength(d.seeds);
      /* a run that blew up stops early; a chosen one never did */
      for (const r of c.curves) for (const x of r) expect(x.every(Number.isFinite)).toBe(true);
    }
    for (const p of d.picks) for (const r of chosen(d, p.arm, p.pages).curves) expect(r).toHaveLength(d.points.length);
    for (const c of d.long.cells) for (const r of c.curves) expect(r).toHaveLength(d.long.points.length);
  });

  it("full tuning is chapter 15's run, number for number", () => {
    const warm = JSON.parse(readFileSync("public/data/warm.json", "utf8"));
    const theirs = warm.grid.find((c: { start: string; pages: null; rate: number }) => c.start === "warm" && c.pages === null && c.rate === 0.1);
    const ours = d.grid.find((c) => c.arm === "all" && c.pages === null && c.rate === 0.1)!;
    warm.points.forEach((p: number, i: number) => {
      const k = d.points.indexOf(p);
      if (k < 0) return;
      ours.curves.forEach((r, s) => expect(r[k][2]).toBeCloseTo(theirs.curves[s][i][2], 4));
    });
  });

  it("no chosen rate sits on the edge of those tried", () => {
    for (const p of d.picks) {
      const rates = d.grid.filter((c) => c.arm === p.arm && c.pages === p.pages).map((c) => c.rate).sort((a, b) => a - b);
      expect(rates[0], `${p.arm}/${p.pages}`).toBeLessThan(p.rate);
      expect(rates.at(-1)!, `${p.arm}/${p.pages}`).toBeGreaterThan(p.rate);
    }
  });
});

describe("train a sliver: the data says what the copy says", () => {
  it("mission 2: rank 8 lands in one band on every seed, and more rank is better", () => {
    expect(new Set(row(RANK).share.map(bandOf)).size).toBe(1);
    expect(correctChoice(v, missionOf("small"))).toBe(1);
    for (let i = 1; i < d.ranks.length; i++) expect(mean(row(d.ranks[i]).test)).toBeLessThan(mean(row(d.ranks[i - 1]).test));
    for (const r of d.ranks) expect(row(r).behind.real).toBe(true);
  });

  it("the gap at rank 8 is not the scale, the steps or the optimiser", () => {
    for (const s of scaleRows(d)) expect(bandOf(mean(s.test.map((x, i) => (chosen(d, "all", null).curves[i][0][2] - x) / (chosen(d, "all", null).curves[i][0][2] - row("all").test[i]))))).toBe(1);
    expect(longRow(d).behind.real).toBe(true);
    expect(longRow(d).behind.mean).toBeGreaterThan(0.05);
    const adam = rankRows(d, null, d.adam.cells, d.adam.picks);
    expect(adam.find((r) => r.arm === 16)!.behind.real).toBe(true);
  });

  it("mission 3: rank 8 on DistilGPT-2 is over 80% on every seed", () => {
    for (const x of gptRows(d).find((r) => r.arm === RANK)!.share) expect(x).toBeGreaterThan(0.9);
    expect(correctChoice(v, missionOf("real"))).toBe(2);
    expect(mean(gptRows(d).find((r) => r.arm === 64)!.share)).toBeGreaterThan(1);
  });

  it("mission 4: what the question says is so: rank 8 ended with less Alice lost and less recipe learned, on every seed, at one rate", () => {
    const at = (arm: Arm, col: number) => atStop(chosen(d, arm, null), col);
    const alice = diff(at(RANK, OLD), at("all", OLD));
    const recipes = diff(at(RANK, 2), at("all", 2));
    expect(alice.real && alice.mean < 0).toBe(true);
    expect(recipes.real && recipes.mean > 0).toBe(true);
    expect([v.trade.lora.rate, v.trade.full.rate, v.trade.otherRate]).toEqual([0.1, 0.1, 0.03]);
    expect(optionsOf(v, missionOf("forget"))[correctChoice(v, missionOf("forget"))]).toMatch(/^Not by itself/);
    const n = optionsOf(v, missionOf("forget")).map((o) => o.length);
    expect(Math.max(...n) - Math.min(...n)).toBeLessThanOrEqual(4);
  });

  it("mission 4's reveal: who has lost less Alice at equal recipe loss changes with the score, and again with the rate", () => {
    const [early, late] = v.trade.marks;
    expect([early.level, late.level]).toEqual([EARLY, LATE]);
    /* rate 0.1: the sign turns over, beyond luck at both marks */
    const g = (rate: number, level: number) => gapAt(d, RANK, rate, rate, level)!;
    expect(g(0.1, EARLY).real && g(0.1, EARLY).mean < 0).toBe(true);
    expect(g(0.1, LATE).real && g(0.1, LATE).mean > 0).toBe(true);
    expect(early.gap).toBeCloseTo(g(0.1, EARLY).mean, 4);
    expect(late.gap).toBeCloseTo(g(0.1, LATE).mean, 4);
    /* rate 0.03: LoRA has lost more at both */
    for (const level of [EARLY, LATE]) expect(g(0.03, level).real && g(0.03, level).mean > 0).toBe(true);
    /* the lines drawn differ by what the text says at each mark */
    const y = (line: number[][], level: number) => line.find((p) => p[0] === level)![1];
    for (const m of v.trade.marks) expect(y(v.trade.lora.line, m.level) - y(v.trade.full.line, m.level)).toBeCloseTo(m.gap, 4);
    /* and run one way: more learned to the right */
    for (const l of [v.trade.lora.line, v.trade.full.line]) for (let i = 1; i < l.length; i++) expect(l[i][0]).toBeLessThan(l[i - 1][0]);
  });

  it("the crossing is not made by reading between scored steps: chapter 15 scored the same full runs at finer steps", () => {
    const warm = JSON.parse(readFileSync("public/data/warm.json", "utf8"));
    const c = warm.grid.find((x: { start: string; pages: null; rate: number }) => x.start === "warm" && x.pages === null && x.rate === 0.1);
    const read = (curve: number[][], level: number) => {
      const i = curve.findIndex((r) => r[2] <= level);
      const f = (curve[i - 1][2] - level) / (curve[i - 1][2] - curve[i][2]);
      return curve[i - 1][3] + f * (curve[i][3] - curve[i - 1][3]);
    };
    const lora = chosen(d, RANK, null).curves;
    const gap = (level: number) => diff(lora.map((r) => read(r, level)), c.curves.map((r: number[][]) => read(r, level)));
    expect(gap(EARLY).real && gap(EARLY).mean < 0).toBe(true);
    expect(gap(LATE).real && gap(LATE).mean > 0).toBe(true);
  });

  it("the fold on forgetting: levels, rates and ranks", () => {
    for (const level of LEVELS) for (const rate of [0.1, 0.03]) expect(gapAt(d, RANK, rate, rate, level)).not.toBeNull();
    /* 0.1: ahead down to 2.00, no clear difference at 1.95 and 1.90, behind at 1.87 */
    expect(LEVELS.map((l) => gapAt(d, RANK, 0.1, 0.1, l)!).map((x) => (x.real ? Math.sign(x.mean) : 0))).toEqual([-1, -1, -1, 0, 0, 1]);
    expect(LEVELS.map((l) => gapAt(d, RANK, 0.03, 0.03, l)!).map((x) => (x.real ? Math.sign(x.mean) : 0))).toEqual([0, 1, 1, 1, 1, 1]);
    /* a gentlest rate is only named where both sides had a choice */
    for (const rank of d.ranks)
      for (const level of [...LEVELS, 1.75, 1.7]) {
        const x = gapGentlest(d, rank, level);
        if (x) expect(Math.min(...x.of)).toBeGreaterThanOrEqual(2);
      }
    expect(LEVELS.map((l) => gapGentlest(d, RANK, l)!.of)).toEqual([[4, 4], [4, 4], [4, 4], [4, 4], [2, 4], [2, 4]]);
    /* one rate left near a rank's own limit, so nothing is reported there */
    expect(gapGentlest(d, 4, 1.95)).toBeNull();
    /* rank 50: less lost at every score against 0.1, more lost at 1.75 against 0.03 */
    for (const level of [2.05, 1.95, 1.87, 1.75]) expect(gapChosen(d, 50, level)!.real && gapChosen(d, 50, level)!.mean < 0).toBe(true);
    expect(gapAt(d, 50, 0.03, 0.03, 1.75)!.real && gapAt(d, 50, 0.03, 0.03, 1.75)!.mean > 0).toBe(true);
    for (const rank of d.ranks) expect(chosen(d, rank, null).rate).toBe(rank === RANK ? 0.1 : 0.03);
  });

  it("DistilGPT-2 on forgetting: ranks 8 and 64 a little ahead early, rank 8 behind near its limit", () => {
    for (const rank of [8, 64]) expect(gptGapAt(d, rank, 3.6)!.real && gptGapAt(d, rank, 3.6)!.mean < 0).toBe(true);
    expect(gptGapAt(d, 8, 3.3)!.real && gptGapAt(d, 8, 3.3)!.mean > 0).toBe(true);
    expect(gptGapAt(d, 64, 3.3)!.real).toBe(false);
    expect(GPT_LEVELS).toEqual([3.7, 3.6, 3.5, 3.4, 3.3]);
  });

  it("the advice on rates: far apart on DistilGPT-2, never higher for LoRA on the tiny model with all pages", () => {
    const g = gptRows(d);
    expect(g.find((r) => r.arm === RANK)!.rate / g.find((r) => r.arm === "full")!.rate).toBeCloseTo(30);
    expect(new Set(d.adam.picks.map((p) => p.rate))).toEqual(new Set([0.001]));
    for (const r of d.ranks) expect(chosen(d, r, null).rate).toBeLessThanOrEqual(chosen(d, "all", null).rate);
  });

  it("the quiz's right answer is not shown first", () => {
    const page = readFileSync("src/app/lessons/lora/page.tsx", "utf8");
    const prompt = page.match(/kind: "choice",\n\s+prompt: "([^"]+)"/)![1];
    const answer = Number(page.match(/answer: (\d)/)![1]);
    expect(answer).not.toBe(0);
    expect(dealBy([0, 1, 2], prompt).indexOf(answer)).not.toBe(0);
  });

  it("cutting full tuning's change to its top 8 patterns keeps little of it and less of the gain than a trained rank 8", () => {
    const p = patternRows(d).find((r) => r.rank === RANK)!;
    expect(p.loss).toBeGreaterThan(mean(row(RANK).test));
    for (const q of patternRows(d)) if (q.rank > 0 && q.rank <= 16) expect(q.gain.real && q.gain.mean < 0, String(q.rank)).toBe(true);
    const trained = gptRows(d).find((r) => r.arm === RANK)!;
    d.gpt2.checks.svd.forEach((s, i) => {
      expect(s.loss[0]).toBeCloseTo(trained.start, 3);
      expect((s.loss[0] - s.loss[s.ranks.indexOf(RANK) + 1]) / (s.loss[0] - s.whole)).toBeLessThan(trained.share[i] - 0.4);
    });
  });

  it("the way back: adapter off is the old model, and each adapter helps its own book most", () => {
    expect(d.off.same).toBe(d.off.weights);
    expect(d.gpt2.checks.offSame && d.gpt2.checks.baseSame).toBe(true);
    expect(d.gpt2.checks.merged.sameTop).toBe(1);
    const [base, recipes, story] = swapRows(d);
    expect(recipes.loss[0]).toBeLessThan(base.loss[0]);
    expect(story.loss[2]).toBeLessThan(base.loss[2]);
  });

  it("the client gets a small view", () => {
    expect(JSON.stringify(v).length).toBeLessThan(16000);
  });
});
