/**
 * The rules of Slide the Cut-off, as pure functions.
 *
 * Every reading is in loss.json (data/scripts/build-loss.mjs): four real SMS
 * spam filters scored on the same 1,115 held-back texts, each at fourteen
 * cut-offs ("flag it when more than so sure it is spam"), with accuracy, loss
 * and the mistakes it was over 99% sure of.
 */

import type { LossData, Model } from "./costOfSure";

export type MissionId = "safe" | "score" | "accurate" | "loss";

export type Reading = {
  /** Which filter. */
  id: string;
  label: string;
  /** Set on cut-off missions. */
  cut?: number;
  caught: number;
  falseAlarms: number;
  accuracy: number;
  /** Set on filter missions. */
  loss?: number;
  sureWrong?: number;
};

export type Mission = {
  id: MissionId;
  goal: string;
  rule: string;
  knob: string;
  stops: (d: LossData) => Reading[];
  start: number;
};

const WORDS = "words";

const SHORT: Record<string, string> = {
  words: "Word counts",
  balanced: "Balanced word counts",
  encoder: "Pretrained",
  bayes: "Word odds (naive Bayes)",
};

const modelOf = (d: LossData, id: string): Model => {
  const m = d.models.find((x) => x.id === id);
  if (!m) throw new Error(`no model ${id}`);
  return m;
};

const cutsOf = (d: LossData): Reading[] => {
  const m = modelOf(d, WORDS);
  return m.cuts.map((c) => ({ id: m.id, label: SHORT[m.id], ...c }));
};

const filtersOf = (d: LossData): Reading[] =>
  d.models.map((m) => ({
    id: m.id,
    label: SHORT[m.id] ?? m.label,
    caught: m.caught,
    falseAlarms: m.falseAlarms,
    accuracy: m.accuracy,
    loss: m.loss,
    sureWrong: m.sureWrong,
  }));

export const MISSIONS: Mission[] = [
  {
    id: "safe",
    goal: "Bin no real texts at all, and still catch as much spam as you can.",
    rule: "The cut-off is a choice. Lower catches more spam and bins real texts; higher keeps every real text and lets spam through.",
    knob: "Bin a text when the filter is more than",
    stops: cutsOf,
    start: 0,
  },
  {
    id: "score",
    goal: "Your boss only reads the accuracy score. Get it as high as it goes.",
    rule: "The best score bins real texts. Accuracy counts a lost real message the same as a spam let through.",
    knob: "Bin a text when the filter is more than",
    stops: cutsOf,
    start: 4,
  },
  {
    id: "accurate",
    goal: "Four real filters. Find the most accurate.",
    rule: "Accuracy only asks right or wrong.",
    knob: "Filter",
    stops: filtersOf,
    start: 0,
  },
  {
    id: "loss",
    goal: "Now find the one with the lowest loss.",
    rule: "A different filter wins. Loss charges more the surer a wrong answer was, and the most accurate filter was the surest when wrong.",
    knob: "Filter",
    stops: filtersOf,
    start: 3,
  },
];

export function readingOf(d: LossData, mission: number, stop: number): Reading {
  return MISSIONS[mission].stops(d)[stop];
}

export function passes(d: LossData, mission: number, stop: number): boolean {
  const all = MISSIONS[mission].stops(d);
  const r = all[stop];
  switch (MISSIONS[mission].id) {
    case "safe": {
      const safe = all.filter((x) => x.falseAlarms === 0);
      return r.falseAlarms === 0 && r.caught === Math.max(...safe.map((x) => x.caught));
    }
    case "score":
    case "accurate":
      return r.accuracy === Math.max(...all.map((x) => x.accuracy));
    case "loss":
      return r.loss === Math.min(...all.map((x) => x.loss!));
  }
}

export function hint(d: LossData, mission: number, stop: number): string {
  const r = readingOf(d, mission, stop);
  switch (MISSIONS[mission].id) {
    case "safe":
      return r.falseAlarms > 0
        ? `${r.falseAlarms} real texts binned. Make it surer before it bins.`
        : "No real texts binned, but more spam could be caught. Come down a little.";
    case "score":
      return `${r.accuracy}%. Keep sliding: a higher score exists.`;
    case "accurate":
      return `${r.accuracy}% right. Another filter does better.`;
    case "loss":
      return `Loss ${r.loss}. Another filter is lower.`;
  }
}

/* ----------------------------------------------------------------- scene -- */

export type CutScene = { mission: number; value: number; passed: boolean; tries: number; done: boolean };

export function newScene(): CutScene {
  return { mission: 0, value: MISSIONS[0].start, passed: false, tries: 0, done: false };
}

export function set(d: LossData, s: CutScene, stop: number): CutScene {
  if (s.done || s.passed) return s;
  const n = MISSIONS[s.mission].stops(d).length;
  const v = Math.max(0, Math.min(n - 1, Math.round(stop)));
  if (v === s.value) return s;
  return { ...s, value: v, tries: s.tries + 1, passed: passes(d, s.mission, v) };
}

export function nextMission(s: CutScene): CutScene {
  if (!s.passed || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { mission, value: MISSIONS[mission].start, passed: false, tries: 0, done: false };
}
