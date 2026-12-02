import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  advance,
  bestNewText,
  endOf,
  frameAt,
  type GridData,
  lastFrame,
  MISSIONS,
  newScene,
  nextMission,
  passes,
  points,
  runAt,
  setRate,
  setSize,
  settle,
  sizeLabel,
  train,
  type TrainScene,
  WRITE_SLACK,
} from "./trainYourOwn";

const data: GridData = JSON.parse(readFileSync("public/data/write-grid.json", "utf8"));

/** Slide to a setting, train, and let the playback finish. */
const trainAt = (s: TrainScene, rate: number, size: number) =>
  settle(train(data, setSize(data, setRate(data, s, rate), size)));

/** The first setting that passes a mission, scanning the grid. */
const solve = (mission: (typeof MISSIONS)[number]["id"]) =>
  data.runs.find((r) => passes(data, mission, r))!;

describe("train your own: the grid", () => {
  it("has one real run at every slider position", () => {
    expect(data.runs).toHaveLength(data.rates.length * data.sizes.length);
    for (let r = 0; r < data.rates.length; r++)
      for (let s = 0; s < data.sizes.length; s++) expect(runAt(data, r, s).learningRate).toBe(data.rates[r]);
  });

  it("can reach every mission", () => {
    for (const m of MISSIONS) expect(solve(m.id), m.id).toBeDefined();
  });

  it("does not hand over the first mission at the starting setting", () => {
    const s = newScene(data);
    expect(passes(data, "learn", runAt(data, s.rate, s.size))).toBe(false);
  });

  it("makes the last mission a search: some learned runs fall short of the best", () => {
    const learned = data.runs.filter((r) => r.kind === "learned");
    const best = learned.filter((r) => passes(data, "write", r));
    expect(best.length).toBeGreaterThan(0);
    expect(best.length).toBeLessThan(learned.length);
  });

  it("labels each run by what its own numbers show", () => {
    for (const run of data.runs) {
      const [step, train, heldOut] = endOf(run);
      const peak = Math.max(...run.curve.slice(1).flatMap(([, t, h]) => [t, h]));
      if (run.kind === "broke") expect(step < data.model.steps || peak > data.blind, run.id).toBe(true);
      if (run.kind === "stuck") expect(heldOut, run.id).toBeGreaterThan(data.blind - 0.4);
      if (run.kind === "memorising") expect(train, run.id).toBeLessThan(heldOut - 1.2);
      if (run.kind === "recited") {
        expect(train, run.id).toBeLessThan(heldOut - 1.2);
        expect(lastFrame(run).copied.chars, `${run.id} copies nothing it can show`).toBeGreaterThan(0);
      }
      if (run.kind === "learned" || run.kind === "slow") expect(heldOut, run.id).toBeLessThan(data.blind - 0.4);
      if (run.kind === "learned") expect(heldOut, run.id).toBeLessThan(bestNewText(data) + 0.8);
    }
  });

  it("quotes the real number of letters each loss point averages", () => {
    const write = MISSIONS.find((m) => m.id === "write")!;
    expect(write.rule).toContain(data.model.evalPositions.toLocaleString("en-GB"));
  });

  it("names the slider positions in pages", () => {
    expect(sizeLabel(data, 0)).toBe("1 page");
    expect(sizeLabel(data, data.sizes.length - 1)).toBe("the whole book");
  });
});

describe("train your own: the scene", () => {
  it("scores a mission passed first time at full points", () => {
    const run = solve("learn");
    const s = trainAt(newScene(data), run.rate, run.size);
    expect(s.passed).toBe(true);
    expect(s.score).toBe(points(1));
    expect(s.made.learn).toBe(run.id);
  });

  it("charges a retry, down to a floor", () => {
    expect(points(1)).toBe(100);
    expect(points(2)).toBe(75);
    expect(points(9)).toBe(25);
    let s = newScene(data);
    s = trainAt(s, s.rate, s.size); // the starting setting: stuck
    expect(s.passed).toBe(false);
    const run = solve("learn");
    s = trainAt(s, run.rate, run.size);
    expect(s.score).toBe(75);
  });

  it("locks the sliders and Train while a run plays, and after a pass", () => {
    let s = train(data, newScene(data));
    expect(setRate(data, s, 3)).toBe(s);
    expect(train(data, s)).toBe(s);
    s = advance(s, 1);
    expect(s.t).toBeGreaterThan(0);
    expect(s.t).toBeLessThan(1);
    const run = solve("learn");
    const passed = trainAt(settle(s), run.rate, run.size);
    expect(setSize(data, passed, 0)).toBe(passed);
    expect(train(data, passed)).toBe(passed);
  });

  it("walks all four missions to the end", () => {
    let s = newScene(data);
    for (const m of MISSIONS) {
      const run = solve(m.id);
      s = trainAt(s, run.rate, run.size);
      expect(s.passed, m.id).toBe(true);
      s = nextMission(s);
    }
    expect(s.done).toBe(true);
    expect(s.score).toBe(MISSIONS.length * 100);
    expect(Object.keys(s.made)).toHaveLength(MISSIONS.length);
  });

  it("will not move on from a mission that is not passed", () => {
    const s = trainAt(newScene(data), 0, data.sizes.length - 1);
    expect(nextMission(s)).toBe(s);
  });

  it("plays the writing forward and ends on the run's last words", () => {
    const run = solve("write");
    expect(frameAt(run, 0)).toBeNull();
    const steps = [0.3, 0.6, 0.9].map((t) => frameAt(run, t)?.step ?? 0);
    expect([...steps].sort((a, b) => a - b)).toEqual(steps);
    expect(frameAt(run, 1)).toBe(lastFrame(run));
  });

  it("asks the write mission for the best new-text line, give or take", () => {
    const best = bestNewText(data);
    for (const r of data.runs.filter((r) => passes(data, "write", r)))
      expect(endOf(r)[2]).toBeLessThanOrEqual(best + WRITE_SLACK);
  });
});
