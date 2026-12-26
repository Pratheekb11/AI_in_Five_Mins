import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { armOf, correctChoice, count, type MultiData, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, splitView } from "./splitTheWork";

const d: MultiData = JSON.parse(readFileSync("public/data/multi.json", "utf8"));
const v = splitView(d);

describe("split the work: rules", () => {
  it("has four missions, each with three options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["agent", "two", "cost", "plus"]);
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
    const luck = { ...v.gaps.two, real: false };
    const down = { ...v.gaps.plus, real: true, mean: -0.1 };
    expect(optionsOf(1)[correctChoice({ ...v, gaps: { ...v.gaps, two: luck } }, 1)]).toBe("About as many");
    expect(optionsOf(3)[correctChoice({ ...v, gaps: { ...v.gaps, plus: down } }, 3)]).toBe("Clearly fewer");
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

describe("split the work: the data", () => {
  it("every way has one mark a question", () => {
    for (const a of Object.values(d.arms)) for (const k of ["ok", "both"] as const) expect(a[k]).toMatch(new RegExp(`^[01]{${d.n}}$`));
    expect(armOf(v, "split").right).toBe(count(d.arms.split.ok));
  });
  it("the team makes five calls a question", () => {
    expect([d.arms.split.calls, d.arms.splitplus.calls]).toEqual([5, 5]);
  });
  it("the reel's question was answered right by the team", () => {
    expect(d.arms.split.ok[d.reel.at]).toBe("1");
  });
});

describe("split the work: the copy", () => {
  const page = readFileSync("src/app/lessons/multi-agent/page.tsx", "utf8");
  const reel = readFileSync("src/components/machines/SplitReel.tsx", "utf8");
  it("the reel does not say which way does better", () => {
    const captions = [...reel.matchAll(/caption: ["`]([^"`]+)["`]/g)].map((m) => m[1]).join(" ");
    expect(captions.length).toBeGreaterThan(200);
    expect(captions).not.toMatch(/better|worse|fewer|cheap|cost|more right|\d+ (?:of|%|tokens)/i);
  });
  it("the standfirst and the curriculum card do not give a mission away", () => {
    const l = getLesson("multi-agent")!;
    expect(`${l.standfirst} ${l.nugget}`).not.toMatch(/fewer|more right|cheaper|as well as|beat|won|lost/i);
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
