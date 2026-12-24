import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  atCap,
  bandOf,
  cellOf,
  checkRow,
  colAt,
  correctChoice,
  crossing,
  diff,
  endOf,
  equalSteps,
  heightAt,
  LOST_BANDS,
  lostByRate,
  lostShare,
  mean,
  MISSIONS,
  mixRows,
  newScene,
  nextMission,
  OLD,
  optionsOf,
  pick,
  pickedRight,
  pointsOf,
  races,
  rateRows,
  SMALL,
  stopAt,
  styleShare,
  TEST,
  type WarmData,
  warmView,
  WATCH,
} from "./startWarm";

/* Only the shipped data is read here. What needs the books themselves is checked in the build script. */
const d: WarmData = JSON.parse(readFileSync("public/data/warm.json", "utf8"));
const v = warmView(d);
const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
const range = (xs: number[]) => [Math.min(...xs), Math.max(...xs)];

describe("start warm: rules", () => {
  it("has four missions, each with different options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["pages", "long", "forget", "fix"]);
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
    expect(pickedRight(v, wrong)).toBe(false);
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

  it("the interval, the crossing and the height between points", () => {
    const x = diff([2, 3, 4], [1, 1, 1]);
    expect(x.mean).toBeCloseTo(2);
    expect(x.lo).toBeCloseTo(2 - 4.303 / Math.sqrt(3), 3);
    expect(x.real).toBe(false);
    expect(diff([2, 2.1, 2.2], [1, 1, 1]).real).toBe(true);
    expect(diff([1.1, 0.9, 1], [1, 1, 1]).real).toBe(false);
    expect(crossing([0, 10, 20], [3, 2, 1], 1.5)).toBeCloseTo(15);
    expect(crossing([0, 10], [3, 2], 1)).toBeNull();
    expect(heightAt([0, 10, 20], [3, 2, 1], 15)).toBeCloseTo(1.5);
    expect(heightAt([0, 10, 20], [3, 2, 1], 0)).toBe(3);
  });

  it("mission 3's bands touch, do not overlap, and cover every share", () => {
    for (let i = 1; i < LOST_BANDS.length; i++) expect(LOST_BANDS[i][0]).toBe(LOST_BANDS[i - 1][1]);
    for (let x = 0; x <= 1.5; x += 0.01) expect(bandOf(x)).toBeGreaterThanOrEqual(0);
  });

  it("each mission's right option follows the data, not a fixed answer", () => {
    const p = structuredClone(v);
    p.race[0].beats = { ...p.race[0].beats, min: 0.1 };
    expect(correctChoice(p, missionOf("pages"))).toBe(0);
    const l = structuredClone(v);
    l.small.endVsStart = { ...l.small.endVsStart, mean: -0.3, real: true };
    expect(correctChoice(l, missionOf("long"))).toBe(2);
    l.small.endVsStart = { ...l.small.endVsStart, mean: 0.01 };
    expect(correctChoice(l, missionOf("long"))).toBe(1);
    const f = structuredClone(v);
    f.lost.mean = 0.1;
    expect(correctChoice(f, missionOf("forget"))).toBe(0);
    const x = structuredClone(v);
    x.reach.best = "slow";
    expect(optionsOf(x, missionOf("fix"))[correctChoice(x, missionOf("fix"))]).toMatch(/ten times smaller/);
  });

  it("the right option moves about: never twice running in one place, and every place is right once", () => {
    const at = MISSIONS.map((_, i) => correctChoice(v, i));
    for (let i = 1; i < at.length; i++) expect(at[i], `mission ${i + 1}`).not.toBe(at[i - 1]);
    expect(new Set(at).size).toBeGreaterThanOrEqual(3);
  });

  it("options with an order keep it", () => {
    const chars = v.race.map((r) => r.chars);
    expect([...chars].sort((a, b) => a - b)).toEqual(chars);
    expect(optionsOf(v, missionOf("forget"))).toEqual(["Under 20%", "20% to 45%", "More than 45%"]);
  });

  it("questions state the settings their answers depend on", () => {
    for (const id of ["long", "forget"]) {
      const g = MISSIONS[missionOf(id)].goal(v);
      expect(g).toContain(`ate ${v.rate}`);
      expect(g).toContain("20,000 steps");
    }
    expect(MISSIONS[missionOf("forget")].goal(v)).toMatch(/0% gone.*trained only on these recipes 100%/);
  });

  it("no answer turns up before its question, in the text the game and the reel show", () => {
    const reel = readFileSync("src/components/machines/WarmReel.tsx", "utf8");
    expect(reel).not.toMatch(/lines\.cold|L\.cold|warm\.old|aliceStart/);
    const before = (i: number) => MISSIONS.slice(0, i + 1).map((m, k) => m.goal(v) + (k < i ? m.rule(v) : "")).join(" ");
    /* mission 3: how far Alice fell */
    expect(before(2)).not.toContain(v.lines.warm.old.at(-1)![1].toFixed(2));
    /* mission 4: that keeping Alice in the training keeps the skill */
    expect(MISSIONS.slice(0, 3).map((m) => m.goal(v) + m.rule(v)).join(" ")).not.toMatch(/mix|rehears|told it to keep/i);
    expect(Object.keys(v.lines.small)).not.toContain("old");
  });
});

describe("start warm: the data", () => {
  it("has every run the page speaks of, scored at every point", () => {
    expect(d.grid).toHaveLength(2 * d.pages.length * d.rates.length);
    for (const c of [...d.grid, ...d.mixes, ...d.swap]) {
      expect(c.curves).toHaveLength(d.seeds);
      for (const r of c.curves) {
        expect(r).toHaveLength(d.points.length);
        for (const row of r) expect(row.every(Number.isFinite)).toBe(true);
      }
    }
    for (const c of d.gpt.cells) expect(c.curves).toHaveLength(d.gpt.seeds);
  });

  it("starts from chapter 1's model: same book, same split, same size", () => {
    const one = JSON.parse(readFileSync("public/data/write.json", "utf8"));
    expect(d.texts.alice.chars).toBe(one.corpus.chars);
    expect(d.texts.alice.train).toBe(one.corpus.trainChars);
    expect(d.model.params).toBe(one.model.params);
    expect(d.model.pre).toEqual({ rate: one.reel.learningRate, steps: one.reel.steps, decayAt: one.reel.decayAt });
    /* the first sample is the reel's last one, letter for letter */
    expect(d.writing.warm.samples[0].text).toBe(one.reel.checkpoints.at(-1).text);
  });

  it("a cold run starts at guessing blind, a warm one does not; every warm run starts from the same place", () => {
    for (const c of d.grid) {
      const start = mean(colAt(c, 0, TEST));
      if (c.start === "cold") expect(Math.abs(start - d.blind)).toBeLessThan(0.02);
      else expect(colAt(c, 0, TEST)).toEqual(colAt(d.grid.find((x) => x.start === "warm")!, 0, TEST));
    }
  });

  it("the main rate is the one the watch recipes pick for warm on all pages", () => {
    const at = d.rates.map((rate) => mean(endOf(cellOf(d.grid, { pages: null, rate }), WATCH)));
    expect(d.rates[at.indexOf(Math.min(...at))]).toBe(d.main);
  });

  it("the marks in a sample sit on whole words", () => {
    for (const w of [d.writing.warm, d.writing.cold, d.writing.mix])
      for (const s of w.samples as unknown as { text: string; marks: number[][] }[])
        for (const [a, b] of s.marks) expect(s.text.slice(a, b)).toMatch(/^[a-z]{3,}$/);
  });
});

describe("start warm: the data says what the copy says", () => {
  it("fine-tuning works: recipes fall a lot, the writing moves from one book's words to the other's", () => {
    const w = cellOf(d.grid, { pages: null, rate: d.main });
    const gain = diff(colAt(w, 0, TEST), endOf(w, TEST));
    expect(gain.real).toBe(true);
    expect(gain.mean).toBeGreaterThan(0.4);
    const share = styleShare(d.writing.warm);
    expect(share[0]).toBeLessThan(0.2);
    expect(share.at(-1)!).toBeGreaterThan(0.8);
  });

  it("warm leads cold at every size, by less and less as the text grows", () => {
    const r = races(d);
    for (const x of r) expect(x.lead.real, String(x.pages)).toBe(true);
    for (const x of r) expect(x.lead.mean, String(x.pages)).toBeGreaterThan(0);
    for (let i = 1; i < r.length; i++) expect(r[i].lead.mean).toBeLessThan(r[i - 1].lead.mean);
  });

  it("mission 1: a fresh model on 4 pages only draws level with the untouched Alice model; on 16 it clearly beats it", () => {
    expect(optionsOf(v, 0)[correctChoice(v, 0)]).toBe("16 pages");
    expect(v.race[1].beats.real).toBe(false);
    expect(v.race[1].beats.min).toBeLessThan(0);
    expect(v.race[0].beats.mean).toBeLessThan(-0.2);
    expect(v.race[2].beats.min).toBeGreaterThan(0.2);
  });

  it("mission 2: 20,000 steps on 4 pages ends worse than no tuning on both books, while practice loss falls; the best stop comes early", () => {
    expect(correctChoice(v, missionOf("long"))).toBe(0);
    /* the rate decides it: at a tenth, the same passes leave every run better than it started */
    expect(v.small.gentleVsStart.max).toBeLessThan(-0.05);
    expect(v.race[1].warmRate).toBe(v.slowRate);
    /* the chart's label and the text round to the same figure */
    expect(v.lines.small.gentle.at(-1)![1].toFixed(2)).toBe(v.small.gentleEnd.toFixed(2));
    const c = cellOf(d.grid, { pages: SMALL, rate: d.main });
    expect(diff(endOf(c, TEST), colAt(c, 0, TEST)).min).toBeGreaterThan(0.5);
    for (const r of c.curves) {
      expect(stopAt(r)).toBeGreaterThan(0);
      expect(d.points[stopAt(r)]).toBeLessThanOrEqual(2000);
      expect(r.at(-1)![0]).toBeLessThan(1);
    }
    expect(v.small.stopNew).toBeLessThan(v.untouched - 0.05);
  });

  it("mission 3: every seed loses a share in the same band", () => {
    const lost = lostShare(d, cellOf(d.grid, { pages: null, rate: d.main }));
    expect(new Set(lost.map(bandOf)).size).toBe(1);
    expect(correctChoice(v, missionOf("forget"))).toBe(2);
    expect(range(lost)[0]).toBeGreaterThan(0.6);
  });

  it("mission 4: at the same recipe loss, mixing keeps most Alice, then the smaller rate, then no change, and each step is beyond luck", () => {
    expect(v.reach.best).toBe("mix");
    expect(correctChoice(v, missionOf("fix"))).toBe(1);
    for (const b of v.reach.by) {
      expect(b.d.real, b.id).toBe(true);
      expect(b.d.mean, b.id).toBeGreaterThan(0);
    }
    const old = Object.fromEntries(v.reach.ways.map((w) => [w.id, w.old]));
    expect(old.slow).toBeLessThan(old.same);
    const steps = Object.fromEntries(v.reach.ways.map((w) => [w.id, w.steps]));
    expect(steps.mix).toBeGreaterThan(steps.same);
    expect(steps.slow).toBeGreaterThan(steps.mix);
  });

  it("the rate: the next one down ties on recipes and keeps more Alice; the largest wrecks both", () => {
    const at = (rate: number) => cellOf(d.grid, { pages: null, rate });
    const down = d.rates[d.rates.indexOf(d.main) - 1];
    expect(diff(endOf(at(d.main), TEST), endOf(at(down), TEST)).real).toBe(false);
    const kept = diff(endOf(at(d.main), OLD), endOf(at(down), OLD));
    expect(kept.real).toBe(true);
    expect(kept.mean).toBeGreaterThan(0.15);
    const top = at(d.rates.at(-1)!);
    expect(range(endOf(top, TEST))[0]).toBeGreaterThan(v.untouched);
    expect(range(endOf(top, OLD))[0]).toBeGreaterThan(v.aliceStart);
    const rows = rateRows(d);
    const old = rows.map((r) => r.end.old);
    expect([...old].sort((a, b) => a - b)).toEqual(old);
    expect(rows[0].matched!.steps).toBeCloseTo(d.steps, 5);
  });

  it("forgetting: Alice gets worse at every check, and the share gone grows with the rate", () => {
    const c = cellOf(d.grid, { pages: null, rate: d.main });
    const old = d.points.map((_, i) => mean(colAt(c, i, OLD)));
    for (let i = 1; i < old.length; i++) expect(old[i], `step ${d.points[i]}`).toBeGreaterThan(old[i - 1]);
    const by = lostByRate(d).map((x) => x.lost);
    expect([...by].sort((a, b) => a - b)).toEqual(by);
  });

  it("the head start: a lead for the same recipe steps, none we can tell for the same total, and still one on 16 pages", () => {
    const e = equalSteps(d);
    for (const row of [e.constant, e.drop]) {
      expect(row.lead.real).toBe(true);
      expect(row.lead.mean).toBeGreaterThan(0);
      expect(row.leadLong.real).toBe(false);
      expect(Math.abs(row.leadLong.mean)).toBeLessThan(0.02);
    }
    expect(e.sixteen.leadLong.real).toBe(true);
    expect(e.sixteen.leadLong.mean).toBeGreaterThan(0);
    /* the cut in the rate helps every run */
    expect(e.drop.warm).toBeLessThan(e.constant.warm);
    expect(e.drop.long).toBeLessThan(e.constant.long);
    /* the long runs' first 20,000 steps are the grid's */
    const long = d.controls.cells.find((c) => c.start === "cold" && c.pages === null && c.steps && !c.decayAt)!;
    expect(long.curves.map((r) => r.slice(0, d.points.length))).toEqual(cellOf(d.grid, { start: "cold", pages: null, rate: d.main }).curves);
    const cap = [atCap(d, 16), atCap(d, null)];
    expect(cap.reduce((s, x) => s + x.warm + x.cold, 0)).toBeGreaterThan(2 * d.seeds);
  });

  it("the reel: 100 steps already help, and the last 5,000 at the main rate do nothing the seeds can tell", () => {
    const c = cellOf(d.grid, { pages: null, rate: d.main });
    expect(diff(colAt(c, 0, TEST), colAt(c, d.points.indexOf(100), TEST)).real).toBe(true);
    expect(diff(endOf(c, TEST), colAt(c, d.points.indexOf(15000), TEST)).real).toBe(false);
  });

  it("rehearsal: more old text keeps more Alice; a quarter costs little on all pages, and on 4 pages it helps recipes", () => {
    const rows = mixRows(d, null).filter((r) => !r.oldPages);
    const old = rows.map((r) => r.old);
    expect([...old].sort((a, b) => b - a)).toEqual(old);
    for (const r of rows.slice(1)) expect(r.dOld.real, String(r.share)).toBe(true);
    const q = rows.find((r) => r.share === 0.25)!;
    expect(q.dNew.mean).toBeLessThan(0.06);
    expect(-q.dOld.mean).toBeGreaterThan(5 * q.dNew.mean);
    const few = mixRows(d, null).find((r) => r.oldPages)!;
    expect(few.dOld.real).toBe(true);
    expect(few.dNew.real).toBe(true);
    expect(few.dNew.mean).toBeGreaterThan(0);
    expect(q.dNew.real).toBe(false);
    for (const r of mixRows(d, SMALL).slice(1)) {
      expect(r.dNew.real, String(r.share)).toBe(true);
      expect(r.dNew.mean, String(r.share)).toBeLessThan(0);
    }
  });

  it("the checks: both the swapped books and the transformer lead warm on 4 pages, forget, and keep more with rehearsal", () => {
    for (const row of [checkRow(d.swap, SMALL, d.main), checkRow(d.gpt.cells, SMALL, d.gpt.tune.mixRate)]) {
      expect(row.lead.real).toBe(true);
      expect(row.lead.mean).toBeGreaterThan(0);
    }
    for (const row of [checkRow(d.swap, null, d.main), checkRow(d.gpt.cells, null, d.gpt.tune.mixRate)]) {
      expect(row.rise.real).toBe(true);
      expect(row.rise.mean).toBeGreaterThan(0.1);
    }
    const plain = cellOf(d.gpt.cells, { pages: null, rate: d.gpt.tune.mixRate });
    const mixed = cellOf(d.gpt.cells, { pages: null, rate: d.gpt.tune.mixRate, share: d.gpt.tune.mixShare });
    const kept = diff(endOf(plain, OLD), endOf(mixed, OLD));
    expect(kept.real).toBe(true);
    expect(kept.mean).toBeGreaterThan(0);
  });

  it("the view the client gets is small", () => {
    expect(JSON.stringify(v).length).toBeLessThan(16_000);
  });
});
