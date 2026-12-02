import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  bestOf,
  chanceOf,
  MISSIONS,
  newScene,
  nextMission,
  passes,
  runOf,
  set,
  sizeRuns,
  STOP_RUN,
  type StopData,
  type StopScene,
  stopsOf,
} from "./callTheStop";

const data: StopData = JSON.parse(readFileSync("public/data/validation.json", "utf8"));
const idOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
const passing = (m: number) => stopsOf(data, m).map((_, i) => i).filter((i) => passes(data, m, i));

describe("call the stop", () => {
  it("never starts a mission already passed, and each can be passed", () => {
    let s: StopScene = newScene();
    for (let m = 0; m < MISSIONS.length; m++) {
      expect(passes(data, m, s.value), MISSIONS[m].id).toBe(false);
      expect(passing(m).length, MISSIONS[m].id).toBeGreaterThan(0);
      s = nextMission(set(data, s, passing(m)[0]));
    }
    expect(s.done).toBe(true);
  });

  it("mission 1: one window of stops passes, in the middle, and training to the end does not", () => {
    const m = idOf("stop");
    const ok = passing(m);
    expect(ok.at(-1)! - ok[0] + 1).toBe(ok.length);
    const steps = stopsOf(data, m);
    expect(passes(data, m, steps.length - 1)).toBe(false);
    expect(ok[0]).toBeGreaterThan(0);
  });

  it("mission 1 tells a memorising story: practice climbs to the end while held-back pages fall from the best", () => {
    const run = runOf(data, STOP_RUN);
    const end = run.curve.at(-1)!;
    expect(chanceOf(end[1])).toBeGreaterThan(chanceOf(run.curve[0][1]) * 5);
    expect(chanceOf(end[2])).toBeLessThan(bestOf(run).heldOut / 2);
  });

  it("mission 2: only the whole book is still at its best at the end", () => {
    const m = idOf("more");
    const runs = sizeRuns(data);
    expect(passing(m)).toEqual([runs.length - 1]);
    expect(runs.at(-1)!.trainChars).toBeGreaterThan(100000);
  });

  it("mission 3: the memoriser is perfect on copies and catches no fresh spam", () => {
    const { lookup, bayes } = data.leak;
    expect(lookup.copies.accuracy).toBe(100);
    expect(lookup.fresh.caught).toBe(0);
    expect(passing(idOf("leak")).map((i) => stopsOf(data, idOf("leak"))[i])).toMatchObject([{ part: "fresh" }]);
    expect(Math.abs(bayes.all.accuracy - bayes.fresh.accuracy)).toBeLessThan(0.5);
  });

  it("ignores a move once a mission is passed", () => {
    const s = set(data, newScene(), passing(0)[0]);
    expect(s.passed).toBe(true);
    expect(set(data, s, 0)).toBe(s);
  });
});
