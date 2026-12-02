import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { BendsData } from "./enoughBends";
import {
  datasetOf,
  fitOf,
  MISSIONS,
  newScene,
  nextMission,
  passes,
  pick,
  type BendScene,
} from "./bendTheLine";

const data: BendsData = JSON.parse(readFileSync("public/data/bends.json", "utf8"));

const passing = (s: BendScene) =>
  MISSIONS[s.mission].stops.findIndex((_, i) => passes(data, s.mission, i));

describe("bend the line: missions", () => {
  it("uses only fits that were really trained, for every stop", () => {
    for (let m = 0; m < MISSIONS.length; m++)
      for (let i = 0; i < MISSIONS[m].stops.length; i++)
        expect(() => fitOf(data, m, i), `${MISSIONS[m].id} stop ${i}`).not.toThrow();
  });

  it("never starts on a passing stop, and each mission can be passed", () => {
    let s = newScene();
    for (let m = 0; m < MISSIONS.length; m++) {
      expect(passes(data, m, s.choice), MISSIONS[m].id).toBe(false);
      const i = passing(s);
      expect(i, MISSIONS[m].id).toBeGreaterThanOrEqual(0);
      s = nextMission(pick(data, s, i));
    }
    expect(s.done).toBe(true);
  });

  it("mission 1: one bend is not enough for a year, two is", () => {
    const m = MISSIONS.findIndex((x) => x.id === "seasons");
    const at = (id: string) => MISSIONS[m].stops.indexOf(id as never);
    expect(passes(data, m, at("bends1"))).toBe(false);
    expect(passes(data, m, at("bends2"))).toBe(true);
  });

  it("mission 2: 97 knobs and no bend fits exactly as badly as a plain line", () => {
    const ds = datasetOf(data, MISSIONS.findIndex((x) => x.id === "switch"));
    const err = (id: string) => ds.fits.find((f) => f.id === id)!.heldOutError;
    expect(err("stacked")).toBe(err("line"));
    expect(data.models.stacked.params).toBe(data.models.bends32.params);
    expect(err("bends32")).toBeLessThan(err("stacked") / 2);
  });

  it("mission 3: tax needs many bends, four is not enough", () => {
    const m = MISSIONS.findIndex((x) => x.id === "tax");
    const stops = MISSIONS[m].stops;
    expect(passes(data, m, stops.indexOf("bends4"))).toBe(false);
    expect(passes(data, m, stops.indexOf("bends32"))).toBe(true);
  });

  it("mission 4: the measured answer is the plain line, and 32 bends do worse on hidden points", () => {
    const m = MISSIONS.findIndex((x) => x.id === "fewest");
    const ds = datasetOf(data, m);
    expect(ds.answer).toBe("line");
    const err = (id: string) => ds.fits.find((f) => f.id === id)!.heldOutError;
    expect(err("bends32")).toBeGreaterThan(err("line"));
  });

  it("ignores a pick once a mission is passed", () => {
    const s = pick(data, newScene(), passing(newScene()));
    expect(s.passed).toBe(true);
    expect(pick(data, s, 0)).toBe(s);
  });
});
