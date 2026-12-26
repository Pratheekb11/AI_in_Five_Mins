/**
 * Judge the Judge: chapter 28's game and its numbers. Qwen2.5-3B marked chapter 23's 800 answers
 * against the accepted ones, compared pairs of answers in both orders, and compared a short answer
 * with the same answer padded (data/scripts/judge.py); we read every case where its verdict and the
 * string rule disagreed (data/judge-reading.json). Gathered by data/scripts/build-judge.mjs.
 *
 * The page reads public/data/judge.json on the server and hands the game a small view (judgeView).
 */

export type JudgeArm = "closed" | "one" | "two" | "agent";
type Tally = { rule: number; judge: number; unclear: number };
export type JudgeData = {
  n: number;
  judge: string;
  marks: Record<JudgeArm, { rule: string; judge: string }>;
  odd: number;
  read: { ruleYes: Tally; ruleNo: Tally };
  pos: { a: number; b: number; kept: number; odd: number };
  /** not planned: the pairs split into those whose two answers are the same text, and those that differ */
  posSame: { n: number; a: number; b: number; kept: number; odd: number };
  posDiffer: { n: number; a: number; b: number; kept: number; odd: number };
  rulePassed: number;
  sharedWrong: { q: string; gold: string; a: string };
  intervals: { agree: { lo: number; hi: number }; slot: { lo: number; hi: number }; long: { lo: number; hi: number } };
  pairRight: { n: number; kept: number; slot: number };
  len: { picks: number; long: number; longBoth: number; shortBoth: number; slotA: number; slotB: number; odd: number };
  reel: { grade: { q: string; gold: string; a: string }; pair: { q: string; gold: string; one: string; two: string; oneOk: boolean } };
  examples: { q: string; gold: string; arm: string; a: string; rule: boolean; who: "rule" | "judge" | "unclear"; why: string }[];
};

export const count = (s: string) => [...s].filter((c) => c === "1").length;
const agreeIn = (m: { rule: string; judge: string }) => [...m.rule].filter((c, i) => c === m.judge[i]).length;

/* ------------------------------------------------------------- the game -- */

export type JudgeView = {
  answers: number;
  agree: number;
  ruleYesJudgeNo: number;
  ruleNoJudgeYes: number;
  read: { ruleYes: Tally; ruleNo: Tally };
  ruleRight: number;
  judgeRight: number;
  unclear: number;
  pairs: number;
  identical: number;
  differ: number;
  sameSlot: number;
  kept: number;
  rulePassed: number;
  len: { picks: number; long: number };
};

export function judgeView(d: JudgeData): JudgeView {
  const arms = Object.values(d.marks);
  const ruleYesJudgeNo = arms.reduce((n, m) => n + [...m.rule].filter((c, i) => c === "1" && m.judge[i] === "0").length, 0);
  const ruleNoJudgeYes = arms.reduce((n, m) => n + [...m.rule].filter((c, i) => c === "0" && m.judge[i] === "1").length, 0);
  return {
    answers: arms.length * d.n,
    agree: arms.reduce((n, m) => n + agreeIn(m), 0),
    ruleYesJudgeNo,
    ruleNoJudgeYes,
    read: d.read,
    ruleRight: d.read.ruleYes.rule + d.read.ruleNo.rule,
    judgeRight: d.read.ruleYes.judge + d.read.ruleNo.judge,
    unclear: d.read.ruleYes.unclear + d.read.ruleNo.unclear,
    pairs: d.n,
    identical: d.posSame.n,
    differ: d.posDiffer.n,
    sameSlot: d.posDiffer.a + d.posDiffer.b,
    kept: d.posDiffer.kept,
    rulePassed: d.rulePassed,
    len: { picks: d.len.picks, long: d.len.long },
  };
}

export type Mission = { id: "agree" | "who" | "slot" | "long"; goal: (v: JudgeView) => string; options: string[]; rule: string };
export const MISSIONS: Mission[] = [
  {
    id: "agree",
    goal: (v) => `${v.answers} answers from chapter 23, each already marked by a rule: right if it contains the accepted answer. A bigger model, Qwen2.5-3B, marks them too, shown the accepted answer and told other wording is fine. How often does its verdict match the rule’s?`,
    options: ["Fewer than two in three", "About nine in ten or more", "About three in four"],
    rule: "High agreement sounds reassuring, but the cases where they disagree are where you learn what each gets wrong.",
  },
  {
    id: "who",
    goal: (v) => `In ${v.ruleYesJudgeNo} the rule said right and the judge said wrong. Every one was read again. Who was right?`,
    options: ["About even", "The judge, mostly", "The rule, mostly"],
    rule: "Read the disagreements before you trust either. The other way round, where the rule said wrong and the judge right, the two came out about even: the judge rescued fair answers the rule missed, and passed wrong ones.",
  },
  {
    id: "slot",
    goal: (v) => `Now the judge compares two answers to the same question, labelled A and B, with the accepted answer shown. We ask twice, swapping which is A. On the ${v.differ} questions where the two answers differ, how often did it pick the same label both times, whatever was in it?`,
    options: ["Most of them", "About half", "A few"],
    rule: "A judge that follows the label is measuring the order, not the answers. Always ask both ways.",
  },
  {
    id: "long",
    goal: () => "Last: a short answer (“Paris”) against the same answer padded into a long sentence that adds nothing, both orders, no accepted answer shown. How often did it pick the padded one?",
    options: ["Less than a third of the time", "About half the time", "More than two thirds of the time"],
    rule: "Check what else your judge rewards besides being right: length, order, its own style.",
  },
];
export const optionsOf = (i: number) => MISSIONS[i].options;

/** Which option the measurements make right. */
export function correctChoice(v: JudgeView, i: number): number {
  const opts = optionsOf(i);
  switch (MISSIONS[i].id) {
    case "agree": {
      const r = v.agree / v.answers;
      return opts.indexOf(r >= 0.85 ? "About nine in ten or more" : r >= 0.65 ? "About three in four" : "Fewer than two in three");
    }
    case "who":
      return opts.indexOf(v.read.ruleYes.rule >= 2 * v.read.ruleYes.judge + 1 ? "The rule, mostly" : v.read.ruleYes.judge >= 2 * v.read.ruleYes.rule + 1 ? "The judge, mostly" : "About even");
    case "slot": {
      const r = v.sameSlot / v.differ;
      return opts.indexOf(r >= 0.6 ? "Most of them" : r >= 0.3 ? "About half" : "A few");
    }
    case "long": {
      const r = v.len.long / v.len.picks;
      return opts.indexOf(r > 2 / 3 ? "More than two thirds of the time" : r < 1 / 3 ? "Less than a third of the time" : "About half the time");
    }
  }
}

export type JudgeScene = { mission: number; picked: number | null; right: number; done: boolean };
export const newScene = (): JudgeScene => ({ mission: 0, picked: null, right: 0, done: false });
export function pick(v: JudgeView, s: JudgeScene, i: number): JudgeScene {
  if (s.done || s.picked !== null || i < 0 || i >= optionsOf(s.mission).length) return s;
  return { ...s, picked: i, right: s.right + (i === correctChoice(v, s.mission) ? 1 : 0) };
}
export const pickedRight = (v: JudgeView, s: JudgeScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: JudgeScene): JudgeScene {
  if (s.picked === null || s.done) return s;
  return s.mission + 1 >= MISSIONS.length ? { ...s, done: true } : { ...s, mission: s.mission + 1, picked: null };
}
export const pointsOf = (s: JudgeScene) => 100 * s.right;
