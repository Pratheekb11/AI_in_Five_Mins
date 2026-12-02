import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { LossData } from "./costOfSure";
import { MISSIONS, newScene, nextMission, passes, readingOf, set, type CutScene } from "./slideCutoff";

const data: LossData = JSON.parse(readFileSync("public/data/loss.json", "utf8"));
const idOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
const passing = (m: number) => MISSIONS[m].stops(data).map((_, i) => i).filter((i) => passes(data, m, i));

describe("slide the cut-off", () => {
  it("never starts a mission already passed, and each can be passed", () => {
    let s: CutScene = newScene();
    for (let m = 0; m < MISSIONS.length; m++) {
      expect(passes(data, m, s.value), MISSIONS[m].id).toBe(false);
      const i = passing(m)[0];
      expect(i, MISSIONS[m].id).toBeGreaterThanOrEqual(0);
      s = nextMission(set(data, s, i));
    }
    expect(s.done).toBe(true);
  });

  it("mission 1: the cut-off that bins no real text and catches most spam is 50%", () => {
    const m = idOf("safe");
    expect(passing(m).map((i) => readingOf(data, m, i).cut)).toEqual([0.5]);
    expect(readingOf(data, m, passing(m)[0]).caught).toBe(137);
  });

  it("mission 2: the most accurate cut-off bins real texts", () => {
    const m = idOf("score");
    const best = passing(m).map((i) => readingOf(data, m, i));
    expect(best.length).toBeGreaterThan(0);
    for (const r of best) expect(r.falseAlarms).toBeGreaterThan(0);
  });

  it("missions 3 and 4: the most accurate filter is not the lowest-loss one, and it is surer when wrong", () => {
    const [acc] = passing(idOf("accurate")).map((i) => readingOf(data, idOf("accurate"), i));
    const [low] = passing(idOf("loss")).map((i) => readingOf(data, idOf("loss"), i));
    expect(acc.id).not.toBe(low.id);
    expect(acc.accuracy).toBeGreaterThan(low.accuracy);
    expect(acc.loss!).toBeGreaterThan(low.loss!);
    expect(acc.sureWrong!).toBeGreaterThan(low.sureWrong!);
  });

  it("ignores a move once a mission is passed", () => {
    const s = set(data, newScene(), passing(0)[0]);
    expect(s.passed).toBe(true);
    expect(set(data, s, 0)).toBe(s);
  });
});
