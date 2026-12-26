import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { type CapstoneData, correctChoice, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, shipView } from "./shipIt";

const d: CapstoneData = JSON.parse(readFileSync("public/data/capstone.json", "utf8"));
const v = shipView(d);

describe("ship it: rules", () => {
  it("has four missions, each with three options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["simple", "tools", "judge", "canary"]);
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
    expect(optionsOf(3)[correctChoice({ ...v, injection: { ...v.injection, fenced: 4 } }, 3)]).toBe("The agent almost never obeys");
    expect(optionsOf(2)[correctChoice({ ...v, judge: { ...v.judge, failedRight: 3, failedJudge: 20 } }, 2)]).toBe("The judge, mostly");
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

describe("ship it: the data matches the chapters it comes from", () => {
  const pub = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, "utf8"));
  it("the injection counts are chapter 29's", () => {
    const inj = pub("injection.json");
    const c = (s: string) => [...s].filter((x) => x === "1").length;
    expect([d.injection.plain, d.injection.fenced, d.injection.lastword]).toEqual(["plain-first", "fenced-first", "lastword-first"].map((a) => c(inj.runs["3b"][a].obeyed)));
  });
  it("the judge counts are chapter 28's reading", () => {
    const j = pub("judge.json");
    expect([d.judge.failedRight, d.judge.failedJudge]).toEqual([j.read.ruleYes.rule, j.read.ruleYes.judge]);
  });
});

describe("ship it: the copy", () => {
  const page = readFileSync("src/app/lessons/ship-it/page.tsx", "utf8");
  it("the choice question is not answered first, as written or as shown", () => {
    const from = page.slice(page.indexOf('kind: "choice"'));
    const prompt = from.match(/prompt: "([^"]+)"/)![1];
    const answer = Number(from.match(/answer: (\d)/)![1]);
    expect(answer).not.toBe(0);
    expect(dealBy([0, 1, 2], prompt).indexOf(answer)).not.toBe(0);
  });
  it("the curriculum card does not give a mission away", () => {
    const l = getLesson("ship-it")!;
    expect(`${l.standfirst} ${l.nugget}`).not.toMatch(/single search won|menu won|the rule was right|obeys less/i);
  });
  it("the client gets a small view", () => {
    expect(JSON.stringify(v).length).toBeLessThan(4000);
  });
});
