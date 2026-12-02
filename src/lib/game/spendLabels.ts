/**
 * The rules of Spend the Labels, as pure functions.
 *
 * Every reading comes from labels.json (data/scripts/build-labels.mjs): two
 * spam filters trained on a budget of labelled texts, from 10 to all 4,459,
 * each scored on the same 1,115 texts it never saw (an average over ten random
 * draws of which texts get labelled, below the full set); and the same texts
 * sorted into 2 or 8 groups with no labels at all.
 */

import type { Groups, LabelsData } from "./labelBudget";

export const TARGET_MISTAKES = 60;

export type MissionId = "scratch" | "pretrained" | "plenty" | "groups";

/** What one slider position shows. Filter readings carry the first five. */
export type Reading = {
  labelled?: number;
  mistakes?: number;
  caught?: number;
  falseAlarms?: number;
  approach?: "scratch" | "pretrained";
  groups?: Groups;
  k?: number;
};

export type Mission = {
  id: MissionId;
  goal: string;
  rule: string;
  knob: string;
  /** One reading per slider stop. */
  stops: (d: LabelsData) => Reading[];
  start: number;
};

const filterAt = (d: LabelsData, i: number, approach: "scratch" | "pretrained"): Reading => {
  const row = d.curve[i];
  const w = approach === "scratch";
  return {
    labelled: row.labelled,
    mistakes: w ? row.wordsMistakes : row.meaningsMistakes,
    caught: w ? row.wordsCaught : row.meaningsCaught,
    falseAlarms: w ? row.wordsFalseAlarms : row.meaningsFalseAlarms,
    approach,
  };
};

export const MISSIONS: Mission[] = [
  {
    id: "scratch",
    goal: `Get the filter under ${TARGET_MISTAKES} mistakes. Pay for as few labels as you can.`,
    rule: "Labels are the cost. Learning from scratch, it took 200 hand-labelled texts.",
    knob: "Texts you pay to have labelled",
    stops: (d) => d.curve.map((_, i) => filterAt(d, i, "scratch")),
    start: 0,
  },
  {
    id: "pretrained",
    goal: `Same target. This filter starts from a model that already knows what sentences mean.`,
    rule: "Starting from a pretrained model needed a quarter of the labels: 50 instead of 200.",
    knob: "Texts you pay to have labelled",
    stops: (d) => d.curve.map((_, i) => filterAt(d, i, "pretrained")),
    start: 0,
  },
  {
    id: "plenty",
    goal: "You have all 4,459 labels. Which filter makes fewer mistakes?",
    rule: "With plenty of labels, learning your own task from scratch won here. A shortcut is not always better: measure both.",
    knob: "Filter",
    stops: (d) => [filterAt(d, d.curve.length - 1, "scratch"), filterAt(d, d.curve.length - 1, "pretrained")],
    start: 1,
  },
  {
    id: "groups",
    goal: "No labels at all. Sort the texts into groups until one is mostly spam.",
    rule: "With no labels it can still find groups. Deciding what a group means is still your job.",
    knob: "Groups",
    stops: (d) => [
      { groups: d.groups["2"], k: 2 },
      { groups: d.groups["8"], k: 8 },
    ],
    start: 0,
  },
];

/** A group counts as mostly spam at this share, in percent. */
export const MOSTLY = 80;

export function readingOf(d: LabelsData, mission: number, stop: number): Reading {
  return MISSIONS[mission].stops(d)[stop];
}

export function passes(d: LabelsData, mission: number, stop: number): boolean {
  const r = readingOf(d, mission, stop);
  switch (MISSIONS[mission].id) {
    case "scratch":
    case "pretrained":
      return r.mistakes! < TARGET_MISTAKES;
    case "plenty": {
      const [a, b] = MISSIONS[mission].stops(d);
      return r.mistakes! === Math.min(a.mistakes!, b.mistakes!);
    }
    case "groups":
      return Math.max(...r.groups!.spamShare) >= MOSTLY;
  }
}

export function hint(d: LabelsData, mission: number, stop: number): string {
  const r = readingOf(d, mission, stop);
  switch (MISSIONS[mission].id) {
    case "scratch":
    case "pretrained":
      return `${r.mistakes} mistakes. More labels.`;
    case "plenty":
      return "That one makes more mistakes. Try the other.";
    case "groups":
      return `Its spammiest group is only ${Math.max(...r.groups!.spamShare)}% spam. More groups.`;
  }
}

/* ----------------------------------------------------------------- scene -- */

export type LabelScene = { mission: number; value: number; passed: boolean; tries: number; done: boolean };

export function newScene(): LabelScene {
  return { mission: 0, value: MISSIONS[0].start, passed: false, tries: 0, done: false };
}

export function set(d: LabelsData, s: LabelScene, stop: number): LabelScene {
  if (s.done || s.passed) return s;
  const n = MISSIONS[s.mission].stops(d).length;
  const v = Math.max(0, Math.min(n - 1, Math.round(stop)));
  if (v === s.value) return s;
  return { ...s, value: v, tries: s.tries + 1, passed: passes(d, s.mission, v) };
}

export function nextMission(s: LabelScene): LabelScene {
  if (!s.passed || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { mission, value: MISSIONS[mission].start, passed: false, tries: 0, done: false };
}
