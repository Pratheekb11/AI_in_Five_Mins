import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  advance,
  bestNewPages,
  endOf,
  frameAt,
  type GridData,
  guessesAt,
  hint,
  lastFrame,
  type MissionId,
  MISSIONS,
  newScene,
  nextMission,
  passes,
  runAt,
  settle,
  sizeLabel,
  turn,
  type TrainScene,
  WRITE_SLACK,
} from "./trainYourOwn";

const data: GridData = JSON.parse(readFileSync("public/data/write-grid.json", "utf8"));

/** The first setting, among those a mission's knobs can reach, that passes it. */
function solve(s: TrainScene, mission: MissionId) {
  const m = MISSIONS.find((x) => x.id === mission)!;
  return data.runs.find(
    (r) =>
      (m.knobs.includes("rate") || r.rate === s.rate) &&
      (m.knobs.includes("size") || r.size === s.size) &&
      passes(data, mission, r),
  );
}

/** Turn the mission's knobs to a run's setting, and let the replay finish. */
function playTo(s: TrainScene, rate: number, size: number) {
  let out = turn(data, s, "rate", rate);
  out = turn(data, out, "size", size);
  return settle(out);
}

describe("train your own: the grid", () => {
  it("has one real run at every setting", () => {
    expect(data.runs).toHaveLength(data.rates.length * data.sizes.length);
    for (let r = 0; r < data.rates.length; r++)
      for (let s = 0; s < data.sizes.length; s++) expect(runAt(data, r, s).learningRate).toBe(data.rates[r]);
  });

  it("measured next-letter guesses at every point of every run", () => {
    for (const run of data.runs)
      for (const p of run.curve) {
        expect(p, run.id).toHaveLength(5);
        expect(p[3]).toBeGreaterThanOrEqual(0);
        expect(p[4]).toBeLessThanOrEqual(1);
      }
  });

  it("labels each run by what its own numbers show", () => {
    for (const run of data.runs) {
      const [step, train, heldOut] = endOf(run);
      const peak = Math.max(...run.curve.slice(1).map(([, t]) => t));
      if (run.kind === "broke") expect(step < data.model.steps || peak > data.blind, run.id).toBe(true);
      if (run.kind === "stuck") expect(heldOut, run.id).toBeGreaterThan(data.blind - 0.4);
      if (run.kind === "memorising" || run.kind === "recited")
        expect(train, run.id).toBeLessThan(heldOut - 1.2);
      if (run.kind === "recited")
        expect(lastFrame(run).copied.chars, `${run.id} copies nothing it can show`).toBeGreaterThan(0);
    }
  });

  it("shows the same story in the guesses as in the labels", () => {
    const stuckBest = Math.max(...data.runs.filter((r) => r.kind === "stuck").map((r) => guessesAt(r, 1)[1]));
    for (const run of data.runs) {
      const [own, unseen] = guessesAt(run, 1);
      if (run.kind === "recited" || run.kind === "memorising")
        expect(own - unseen, `${run.id}: far better on its own pages`).toBeGreaterThan(0.2);
      if (run.kind === "learned")
        expect(unseen, `${run.id}: far better than a stuck run, on new pages too`).toBeGreaterThan(stuckBest + 0.08);
      if (run.kind === "broke")
        expect(unseen, `${run.id}: worse than not training at all`).toBeLessThan(stuckBest);
    }
  });

  it("names the pages", () => {
    expect(sizeLabel(data, 0)).toBe("1 page");
    expect(sizeLabel(data, data.sizes.length - 1)).toBe("the whole book");
  });
});

describe("train your own: one knob at a time", () => {
  it("hands each mission only the knobs it needs", () => {
    expect(MISSIONS.map((m) => m.knobs)).toEqual([["rate"], ["rate"], ["size"], ["rate", "size"]]);
  });

  it("can reach every mission from where it starts, with only its own knobs", () => {
    let s = newScene(data);
    for (const m of MISSIONS) {
      const run = solve(s, m.id);
      expect(run, m.id).toBeDefined();
      s = playTo(s, run!.rate, run!.size);
      expect(s.passed, m.id).toBe(true);
      s = nextMission(data, s);
    }
    expect(s.done).toBe(true);
  });

  it("never starts a mission already passed", () => {
    let s = newScene(data);
    for (const m of MISSIONS) {
      expect(passes(data, m.id, runAt(data, s.rate, s.size)), m.id).toBe(false);
      const run = solve(s, m.id)!;
      s = nextMission(data, playTo(s, run.rate, run.size));
    }
  });

  it("ignores a knob the mission has not handed over", () => {
    const s = newScene(data);
    expect(turn(data, s, "size", 0)).toBe(s);
  });

  it("answers a turn at once: replays from the start, judged on the new setting", () => {
    const s = turn(data, newScene(data), "rate", 4);
    expect(s.rate).toBe(4);
    expect(s.t).toBe(0);
    expect(s.passed).toBe(passes(data, "learn", runAt(data, 4, s.size)));
    expect(advance(s, 0.3).t).toBeGreaterThan(0);
  });

  it("holds the knobs once a mission is passed, until Next", () => {
    const run = solve(newScene(data), "learn")!;
    const s = playTo(newScene(data), run.rate, run.size);
    expect(turn(data, s, "rate", 0)).toBe(s);
    expect(nextMission(data, newScene(data)).mission).toBe(0);
  });

  it("makes the last mission a search: some learned runs fall short of the best", () => {
    const learned = data.runs.filter((r) => r.kind === "learned");
    const best = learned.filter((r) => passes(data, "write", r));
    expect(best.length).toBeGreaterThan(0);
    expect(best.length).toBeLessThan(learned.length);
    for (const r of best) expect(guessesAt(r, 1)[1]).toBeGreaterThanOrEqual(bestNewPages(data) - WRITE_SLACK);
  });

  it("gives a hint for every miss", () => {
    for (const m of MISSIONS)
      for (const r of data.runs.filter((r) => !passes(data, m.id, r)))
        expect(hint(m.id, r), `${m.id} ${r.id}`).not.toBe("");
  });
});

describe("train your own: the replay", () => {
  it("plays the writing forward and ends on the run's last words", () => {
    const run = data.runs.find((r) => r.kind === "learned")!;
    expect(frameAt(run, 0)).toBeNull();
    const steps = [0.3, 0.6, 0.9].map((t) => frameAt(run, t)?.step ?? 0);
    expect([...steps].sort((a, b) => a - b)).toEqual(steps);
    expect(frameAt(run, 1)).toBe(lastFrame(run));
  });

  it("grows the guess bars from the untrained model to the end of the run", () => {
    const run = data.runs.find((r) => r.kind === "learned")!;
    expect(guessesAt(run, 0)).toEqual([run.curve[0][3], run.curve[0][4]]);
    expect(guessesAt(run, 1)).toEqual([endOf(run)[3], endOf(run)[4]]);
  });
});
