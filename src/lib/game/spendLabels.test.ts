import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { LabelsData } from "./labelBudget";
import {
  MISSIONS,
  newScene,
  nextMission,
  passes,
  readingOf,
  set,
  TARGET_MISTAKES,
  type LabelScene,
} from "./spendLabels";

const data: LabelsData = JSON.parse(readFileSync("public/data/labels.json", "utf8"));

const firstPass = (s: LabelScene) =>
  MISSIONS[s.mission].stops(data).findIndex((_, i) => passes(data, s.mission, i));

describe("spend the labels", () => {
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

  it("from scratch, the target takes four times the labels it takes pretrained", () => {
    const fewest = (m: number) => readingOf(data, m, firstPass({ ...newScene(), mission: m })).labelled!;
    const scratch = fewest(MISSIONS.findIndex((x) => x.id === "scratch"));
    const pretrained = fewest(MISSIONS.findIndex((x) => x.id === "pretrained"));
    expect(scratch).toBe(200);
    expect(pretrained).toBe(50);
    expect(scratch / pretrained).toBe(4);
  });

  it("with every label, training from scratch makes fewer mistakes than the pretrained shortcut", () => {
    const m = MISSIONS.findIndex((x) => x.id === "plenty");
    const [scratch, pretrained] = [0, 1].map((i) => readingOf(data, m, i).mistakes!);
    expect(scratch).toBeLessThan(pretrained);
    expect(passes(data, m, 0)).toBe(true);
  });

  it("with no labels, eight groups find one that is mostly spam and two do not", () => {
    const m = MISSIONS.findIndex((x) => x.id === "groups");
    expect(passes(data, m, 0)).toBe(false);
    expect(passes(data, m, 1)).toBe(true);
    expect(Math.max(...data.groups["8"].spamShare)).toBeGreaterThan(80);
  });

  it("asks for fewer than the target number of mistakes", () => {
    expect(TARGET_MISTAKES).toBe(60);
  });

  it("ignores a move once a mission is passed", () => {
    const s = set(data, newScene(), firstPass(newScene()));
    expect(s.passed).toBe(true);
    expect(set(data, s, 0)).toBe(s);
  });
});
