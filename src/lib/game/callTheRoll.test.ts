import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  allSame,
  atLeast,
  brokeScript,
  withheld,
  CAPITAL_OPTIONS,
  canberraStart,
  canberraTokens,
  clip,
  correctChoice,
  MISSIONS,
  newScene,
  nextMission,
  NUMBER_OPTIONS,
  nucleusOf,
  numbersSeen,
  optionsOf,
  percent,
  pick,
  pickedRight,
  pointsOf,
  resultOf,
  type SamplingData,
  settingOf,
  settingShort,
  settingWords,
  shareOf,
  shortOf,
  showToken,
  STORY_OPTIONS,
  storyOf,
  tempOf,
} from "./callTheRoll";

const data: SamplingData = JSON.parse(readFileSync("public/data/sampling.json", "utf8"));
const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);

describe("call the roll: rules", () => {
  it("has three pick missions, each with three options and a right one", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["capital", "number", "story"]);
    MISSIONS.forEach((_, i) => {
      expect(optionsOf(i)).toHaveLength(3);
      const c = correctChoice(data, i);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThan(3);
    });
  });

  it("scores a pick once and ignores a second", () => {
    const s = pick(data, newScene(), correctChoice(data, 0));
    expect(pointsOf(s)).toBe(100);
    expect(pickedRight(data, s)).toBe(true);
    expect(pick(data, s, (correctChoice(data, 0) + 1) % 3)).toBe(s);
  });

  it("gives nothing for a wrong pick and still lets the player go on", () => {
    const s = pick(data, newScene(), (correctChoice(data, 0) + 1) % 3);
    expect(pointsOf(s)).toBe(0);
    expect(pickedRight(data, s)).toBe(false);
    expect(nextMission(s).mission).toBe(1);
  });

  it("refuses out-of-range picks and moving on before a pick", () => {
    expect(pick(data, newScene(), 3)).toEqual(newScene());
    expect(pick(data, newScene(), -1)).toEqual(newScene());
    expect(pick(data, newScene(), 0.5)).toEqual(newScene());
    expect(nextMission(newScene())).toEqual(newScene());
  });

  it("finishes after the third mission with up to 300 points", () => {
    let s = newScene();
    for (let i = 0; i < 3; i++) s = nextMission(pick(data, s, correctChoice(data, s.mission)));
    expect(s.done).toBe(true);
    expect(pointsOf(s)).toBe(300);
    expect(nextMission(s)).toBe(s);
  });

  it("wording helpers", () => {
    expect(percent(0.365)).toBe("37%");
    expect(percent(0.0712)).toBe("7.1%");
    expect(percent(0.0004)).toBe("under 0.1%");
    expect(percent(0)).toBe("0%");
    expect(percent(Number.NaN)).toBe("–");
    expect(showToken(" Canberra")).toBe("␣Canberra");
    expect(clip("one two three four five six", 12)).toBe("one two …");
    expect(settingWords(settingOf(data, "defaults"))).toBe("temperature 0.7, top-k 20, top-p 0.8");
    expect(settingWords(settingOf(data, "t15p9"))).toBe("temperature 1.5, top-p 0.9");
    expect(settingShort(settingOf(data, "t0"))).toBe("T 0");
    expect(nucleusOf([0.5, 0.3, 0.15, 0.05], 0.9)).toBe(3);
    expect(nucleusOf([0.5, 0.4, 0.1], 0.9)).toBe(2);
    expect(atLeast(5, 3, 0.5)).toBeCloseTo(0.5, 10);
    expect(atLeast(5, 0, 0.3)).toBeCloseTo(1, 10);
  });
});

describe("call the roll: the data says what the copy says", () => {
  it("every request ran the same number of seeded runs at every setting", () => {
    for (const s of data.short) {
      expect(s.results.map((r) => r.setting)).toEqual(data.settings.map((x) => x.id));
      for (const r of s.results) {
        expect(r.runs).toBe(data.runs);
        expect(r.answers.reduce((a, [, n]) => a + n, 0)).toBe(data.runs);
        expect(r.firstFive).toHaveLength(5);
      }
    }
    for (const r of data.story.results) expect(r.runs).toBe(data.storyRuns);
    expect(data.defaults).toEqual({ temperature: 0.7, topK: 20, topP: 0.8, repetitionPenalty: 1.1 });
  });

  it("temperature 0 takes no roll: one answer, every run", () => {
    for (const s of data.short) expect(resultOf(data, s.id, "t0").answers).toHaveLength(1);
    expect(storyOf(data, "t0").distinct).toBe(1);
  });

  it("the same seed gives the same answer", () => {
    for (const a of Object.values(data.again)) {
      expect(a.same).toBe(true);
      expect(a.first).toBe(a.second);
    }
    const cat = shortOf(data, "cat");
    expect(resultOf(data, "cat", "t1").firstFive[data.again.cat.seed]).toBe(data.again.cat.first);
    /* the reel's five seeds give at least three different names */
    expect(new Set(resultOf(data, "cat", "t1").firstFive).size).toBeGreaterThanOrEqual(3);
    expect(cat.question).toMatch(/cat/);
  });

  it("mission 1: greedy says Sydney every time, though Canberra's starts add up to more than Sydney's", () => {
    expect(CAPITAL_OPTIONS[correctChoice(data, missionOf("capital"))].id).toBe("sydney");
    const cap = shortOf(data, "capital");
    const [top] = cap.first.top;
    expect(top[0]).toBe("Sy");
    expect(canberraStart(data)).toBeGreaterThan(top[1]);
    /* the page lists Canberra's starts from the data; "Can" is among them */
    expect(canberraTokens(data).map(([t]) => t.trim())).toContain("Can");
    expect(canberraTokens(data).reduce((a, [, p]) => a + p, 0)).toBeCloseTo(canberraStart(data), 10);
    /* cooling alone (temperature 0.7, nothing cut) leans it further to Sydney */
    const syd = (id: "t07" | "t1" | "defaults") => shareOf(data, "capital", id, "Sydney");
    expect(syd("t07")).toBeGreaterThan(syd("t1"));
    /* the defaults lean further still, because their cut threw away a Canberra start */
    expect(syd("defaults")).toBeGreaterThan(syd("t07"));
    const kept = cap.first.top.slice(0, cap.first.defaultsKeep).map(([t]) => t);
    expect(canberraTokens(data).some(([t]) => !kept.includes(t))).toBe(true);
    /* at temperature 1 Canberra and Sydney are within 5 points: a coin flip */
    expect(Math.abs(shareOf(data, "capital", "t1", "Canberra") - syd("t1"))).toBeLessThan(0.05);
    expect(atLeast(5, 3, shareOf(data, "capital", "t1", "Canberra"))).toBeLessThan(0.5);
    expect(allSame(resultOf(data, "capital", "t1"), 5)).toBeLessThan(0.5);
    /* Canberra does come up when it rolls */
    for (const id of ["t07", "t1", "defaults"] as const) expect(shareOf(data, "capital", id, "Canberra")).toBeGreaterThan(0.2);
  });

  it("mission 2: at its defaults a 'random' number is one of three; 7 is the favourite everywhere", () => {
    expect(NUMBER_OPTIONS[correctChoice(data, missionOf("number"))].id).toBe("few");
    const num = shortOf(data, "number");
    const seen = numbersSeen(data, "defaults").map(([k]) => k);
    expect(seen.length).toBe(num.first.defaultsKeep);
    expect(new Set(seen)).toEqual(new Set(num.first.top.slice(0, num.first.defaultsKeep).map(([t]) => t.trim())));
    expect(seen[0]).toBe("7");
    expect(numbersSeen(data, "t1")[0][0]).toBe("7");
    expect(numbersSeen(data, "t1").length).toBeGreaterThan(seen.length);
    expect(resultOf(data, "number", "defaults").tally.other ?? 0).toBe(0);
    expect(num.first.top[0][0]).toBe("7");
  });

  it("mission 3: top-p 0.9 does not rescue temperature 1.5; at 1 and below, stories hold", () => {
    expect(STORY_OPTIONS[correctChoice(data, missionOf("story"))].id).toBe("all");
    const hot = storyOf(data, "t15");
    const hotP = storyOf(data, "t15p9");
    expect(hot.otherScript / hot.runs).toBeGreaterThan(0.9);
    expect(hotP.otherScript / hotP.runs).toBeGreaterThan(0.9);
    for (const id of ["t0", "t07", "t1p9", "defaults"] as const) expect(storyOf(data, id).otherScript).toBe(0);
    /* at temperature 1 with nothing cut, a few already break */
    expect(storyOf(data, "t1").otherScript).toBeGreaterThan(0);
    expect(storyOf(data, "t1").otherScript).toBeLessThan(storyOf(data, "t1").runs / 5);
    /* the kept set grows as a hot story goes on */
    expect(hotP.keptAfter50).toBeGreaterThan(5 * hotP.keptFirst10);
    /* top-p trims long shots at temperature 1 */
    expect(storyOf(data, "t1p9").longShotsPer100).toBeLessThan(storyOf(data, "t1").longShotsPer100 / 5);
    expect(storyOf(data, "defaults").longShotsPer100).toBe(0);
    /* the example the game shows broke into another alphabet */
    expect(hotP.texts.some((t) => brokeScript(t.text) && !withheld(t.text))).toBe(true);
    /* top-p 0.9 kept about 90% of the chance at every first step */
    for (const t of data.story.first.temps) expect(t.nucleusMass).toBeGreaterThanOrEqual(0.9);
    /* the scores include padding: fewer real tokens than scores */
    expect(data.realTokens).toBeLessThan(data.vocab);
    /* the count of broken stories uses the same alphabets as the page */
    expect(hotP.texts.filter((t) => brokeScript(t.text)).length).toBeLessThanOrEqual(hotP.otherScript);
  });

  it("the reel: heat lowers the top token's chance and grows the nucleus", () => {
    const f = data.story.first;
    expect(tempOf(f, 0.7).top).toBeGreaterThan(tempOf(f, 1).top);
    expect(tempOf(f, 1).top).toBeGreaterThan(tempOf(f, 1.5).top);
    for (const s of [...data.short.map((x) => x.first), f]) {
      expect(s.temps[0].nucleus).toBeLessThanOrEqual(s.temps[1].nucleus);
      expect(s.temps[1].nucleus).toBeLessThan(s.temps[2].nucleus);
    }
    expect(tempOf(f, 1).nucleus).toBeGreaterThan(6);
    expect(f.top[0][1]).toBe(tempOf(f, 1).chances[0]);
  });

  it("the exercises: a ratio raised to 1/T, and top-p 0.9 counted by hand", () => {
    const cap = shortOf(data, "capital").first;
    const r = (cap.top[0][1] / cap.top[1][1]) ** (1 / 0.7);
    const t = tempOf(cap, 0.7);
    expect(r).toBeCloseTo(t.chances[0] / t.chances[1], 1);
    const num = shortOf(data, "number").first;
    expect(nucleusOf(num.top.map(([, p]) => p), 0.9)).toBe(tempOf(num, 1).nucleus);
  });

  it("the long run: loops counted Holtzman's way; none in any setting; their table copied as published", () => {
    expect(data.loop).toEqual({ min: 2, times: 3 });
    for (const r of data.story.results) expect(r.loops).toBe(0);
    expect(data.holtzman.repetition).toEqual({ human: 0.28, greedy: 73.66, beam16: 28.94, pure: 0.22, nucleus95: 0.36 });
  });
});
