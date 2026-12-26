import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { correctChoice, type JudgeData, judgeView, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf } from "./judgeTheJudge";

const d: JudgeData = JSON.parse(readFileSync("public/data/judge.json", "utf8"));
const v = judgeView(d);

describe("judge the judge: rules", () => {
  it("has four missions, each with three options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["agree", "who", "slot", "long"]);
    MISSIONS.forEach((_, i) => {
      expect(new Set(optionsOf(i)).size).toBe(3);
      expect([0, 1, 2]).toContain(correctChoice(v, i));
    });
  });
  it("scores a pick once, ignores a second, and finishes after four", () => {
    const right = correctChoice(v, 0);
    const s1 = pick(v, newScene(), right);
    expect(pickedRight(v, s1)).toBe(true);
    expect(pick(v, s1, (right + 1) % 3)).toBe(s1);
    let s = newScene();
    for (let i = 0; i < 4; i++) s = nextMission(pick(v, s, correctChoice(v, i)));
    expect([s.done, pointsOf(s)]).toEqual([true, 400]);
  });
  it("the right options follow the data", () => {
    expect(optionsOf(1)[correctChoice({ ...v, read: { ...v.read, ruleYes: { rule: 2, judge: 20, unclear: 0 } } }, 1)]).toBe("The judge, mostly");
    expect(optionsOf(3)[correctChoice({ ...v, len: { picks: 100, long: 90 } }, 3)]).toBe("More than two thirds of the time");
  });
  it("the right option moves about: never twice running in one place, and every place is right once", () => {
    const at = MISSIONS.map((_, i) => correctChoice(v, i));
    expect(new Set(at).size).toBe(3);
    at.slice(1).forEach((x, i) => expect(x).not.toBe(at[i]));
  });
  it("the right option is never much longer than the others", () => {
    MISSIONS.forEach((_, i) => {
      const o = optionsOf(i);
      const right = correctChoice(v, i);
      expect(o[right].length).toBeLessThanOrEqual(Math.max(...o.filter((_, j) => j !== right).map((x) => x.length)) * 1.3);
    });
  });
  it("no rule names the right option of a later mission", () => {
    MISSIONS.forEach((m, i) => MISSIONS.slice(i + 1).forEach((later, j) => expect(m.rule).not.toContain(later.options[correctChoice(v, i + 1 + j)])));
  });
});

describe("judge the judge: the data", () => {
  it("every arm has a rule mark and a judge mark for each question", () => {
    for (const m of Object.values(d.marks)) for (const k of ["rule", "judge"] as const) expect(m[k]).toMatch(new RegExp(`^[01]{${d.n}}$`));
  });
  it("the reading covers every disagreement", () => {
    const t = (x: { rule: number; judge: number; unclear: number }) => x.rule + x.judge + x.unclear;
    expect(t(d.read.ruleYes)).toBe(v.ruleYesJudgeNo);
    expect(t(d.read.ruleNo)).toBe(v.ruleNoJudgeYes);
    expect(d.examples.length).toBeLessThanOrEqual(v.ruleYesJudgeNo + v.ruleNoJudgeYes);
  });
  it("the pair counts add up", () => {
    for (const p of [d.posSame, d.posDiffer]) expect(p.a + p.b + p.kept + p.odd).toBeLessThanOrEqual(p.n);
    expect(d.posSame.n + d.posDiffer.n).toBe(d.n);
    expect(d.posSame.kept).toBe(0);
    expect(d.len.longBoth + d.len.shortBoth + d.len.slotA + d.len.slotB + d.len.odd).toBe(d.n);
  });
});

describe("judge the judge: the copy", () => {
  const page = readFileSync("src/app/lessons/evals/page.tsx", "utf8");
  const reel = readFileSync("src/components/machines/JudgeReel.tsx", "utf8");
  it("the reel does not say which way does better", () => {
    const captions = [...reel.matchAll(/caption: ["`]([^"`]+)["`]/g)].map((m) => m[1]).join(" ");
    expect(captions.length).toBeGreaterThan(200);
    expect(captions).not.toMatch(/agree|wrong|most|often|\d+ (?:of|%)/i);
  });
  it("the standfirst and the curriculum card do not give a mission away", () => {
    const l = getLesson("evals")!;
    expect(`${l.standfirst} ${l.nugget}`).not.toMatch(/most|nine in ten|label|short one|agreed on/i);
  });
  it("the choice question is not answered first, as written or as shown", () => {
    const from = page.slice(page.indexOf('kind: "choice"'));
    const prompt = from.match(/prompt: "([^"]+)"/)![1];
    const answer = Number(from.match(/answer: (\d)/)![1]);
    expect(answer).not.toBe(0);
    expect(dealBy([0, 1, 2], prompt).indexOf(answer)).not.toBe(0);
  });
  it("the client gets a small view", () => {
    expect(JSON.stringify(v).length).toBeLessThan(4000);
  });
});
