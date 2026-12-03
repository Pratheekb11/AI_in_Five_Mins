import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  chanceOf,
  MISSIONS,
  newScene,
  nextMission,
  passes,
  type ScheduleData,
  type PaceScene,
  set,
  settingOf,
  SLACK,
  stopsOf,
} from "./setThePace";

const data: ScheduleData = JSON.parse(readFileSync("public/data/schedule.json", "utf8"));

const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
const passing = (m: number) => stopsOf(data, m).flatMap((_, i) => (passes(data, m, i) ? [i] : []));
const firstPass = (s: PaceScene) => passing(s.mission)[0];

describe("set the pace", () => {
  it("never starts a mission already passed, and each can be passed", () => {
    let s = newScene();
    for (let m = 0; m < MISSIONS.length; m++) {
      expect(passes(data, m, s.value), MISSIONS[m].id).toBe(false);
      const i = firstPass(s);
      expect(i, MISSIONS[m].id).toBeGreaterThanOrEqual(0);
      s = nextMission(set(data, s, i));
    }
    expect(s.done).toBe(true);
  });

  it("uses only settings that were really trained, and none blew up", () => {
    for (let m = 0; m < MISSIONS.length; m++) {
      expect(() => settingOf(data, MISSIONS[m].reference)).not.toThrow();
      for (const s of stopsOf(data, m)) expect(s.blewUp, s.id).toBe(false);
    }
  });

  it("batch: the small batch's rate falls behind, about four times the rate keeps up", () => {
    const m = missionOf("batch");
    const stops = stopsOf(data, m);
    const small = settingOf(data, MISSIONS[m].reference);
    expect(stops[MISSIONS[m].start].lr).toBe(small.lr);
    expect(passes(data, m, MISSIONS[m].start)).toBe(false);
    for (const i of passing(m)) {
      expect(stops[i].lr).toBeGreaterThanOrEqual(4 * small.lr);
      expect(Math.exp(small.heldOut! - stops[i].heldOut!)).toBeGreaterThanOrEqual(1 - SLACK);
    }
    expect(data.model.big / data.model.batch).toBe(4);
  });

  it("adam: plain SGD's rate ends worse than blind guessing, and its best beats plain SGD's", () => {
    const m = missionOf("adam");
    const stops = stopsOf(data, m);
    const copied = stops[MISSIONS[m].start];
    expect(copied.lr).toBe(settingOf(data, MISSIONS[m].reference).lr);
    expect(copied.heldOut!).toBeGreaterThan(data.blind);
    expect(passing(m).map((i) => stops[i].lr)).toEqual([0.003]);
    expect(stops[passing(m)[0]].heldOut!).toBeLessThan(settingOf(data, MISSIONS[m].reference).heldOut!);
  });

  it("decay: a rate that never falls fails, falling to a tenth passes and beats Adam's best fixed rate", () => {
    const m = missionOf("decay");
    const stops = stopsOf(data, m);
    expect(stops[0].floor).toBeNull();
    expect(passes(data, m, 0)).toBe(false);
    const tenth = stops.findIndex((s) => s.floor === 0.1);
    expect(passes(data, m, tenth)).toBe(true);
    expect(chanceOf(stops[tenth].heldOut!)).toBeGreaterThan(chanceOf(settingOf(data, MISSIONS[m].reference).heldOut!));
  });

  it("warmup did not help this model, as the page says", () => {
    const none = settingOf(data, "adam-0.01-cos0.1");
    for (const id of ["adam-0.01-cos0.1-warm100", "adam-0.01-cos0.1-warm500"])
      expect(settingOf(data, id).heldOut!).toBeGreaterThan(none.heldOut!);
  });

  it("keeps the slider free after a pass, so the far side can be seen too", () => {
    const s = set(data, newScene(), firstPass(newScene()));
    expect(s.passed).toBe(true);
    const past = set(data, s, stopsOf(data, 0).length - 1);
    expect(past.value).toBe(stopsOf(data, 0).length - 1);
    expect(past.passed).toBe(false);
    expect(nextMission(past)).toBe(past);
  });

  it("decay: falling to zero is level with falling to a tenth, and both beat every fixed Adam rate", () => {
    const m = missionOf("decay");
    const stops = stopsOf(data, m);
    const fixed = stopsOf(data, missionOf("adam")).map((s) => s.heldOut!);
    for (const floor of [0.1, 0]) {
      const i = stops.findIndex((s) => s.floor === floor);
      expect(passes(data, m, i)).toBe(true);
      expect(stops[i].heldOut!).toBeLessThan(Math.min(...fixed));
    }
  });
});
