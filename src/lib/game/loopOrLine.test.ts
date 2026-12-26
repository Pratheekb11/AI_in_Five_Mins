import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { type AgentData, correctChoice, count, gap, loopView, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf } from "./loopOrLine";

/* Only the shipped data is read here. What needs the raw runs is checked in the build script. */
const d: AgentData = JSON.parse(readFileSync("public/data/agents.json", "utf8"));
const v = loopView(d);

describe("loop or line: rules", () => {
  it("has four missions, each with three options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["search", "second", "agent", "used"]);
    MISSIONS.forEach((_, i) => {
      expect(new Set(optionsOf(i)).size).toBe(3);
      expect([0, 1, 2]).toContain(correctChoice(v, i));
    });
  });

  it("scores a pick once, ignores a second, and lets a wrong pick go on", () => {
    const right = correctChoice(v, 0);
    let s = pick(v, newScene(), right);
    expect(pickedRight(v, s)).toBe(true);
    expect(pick(v, s, (right + 1) % 3)).toBe(s);
    s = nextMission(s);
    expect([s.mission, s.picked, pointsOf(s)]).toEqual([1, null, 100]);
    s = pick(v, s, (correctChoice(v, 1) + 1) % 3);
    expect(pickedRight(v, s)).toBe(false);
  });

  it("refuses out-of-range picks and moving on before a pick; finishes after four", () => {
    const s0 = newScene();
    expect(pick(v, s0, 3)).toBe(s0);
    expect(nextMission(s0)).toBe(s0);
    let s = newScene();
    for (let i = 0; i < 4; i++) s = nextMission(pick(v, s, correctChoice(v, i)));
    expect([s.done, pointsOf(s)]).toEqual([true, 400]);
  });

  it("the right options follow the data", () => {
    const luck = { ...v.gaps.search, real: false };
    const down = { ...v.gaps.search, real: true, mean: -0.1 };
    const up = { ...v.gaps.search, real: true, mean: 0.1 };
    expect(optionsOf(0)[correctChoice({ ...v, gaps: { ...v.gaps, search: luck } }, 0)]).toBe("About as many");
    expect(optionsOf(1)[correctChoice({ ...v, gaps: { ...v.gaps, second: down } }, 1)]).toBe("Clearly fewer");
    expect(optionsOf(2)[correctChoice({ ...v, gaps: { ...v.gaps, agent: up } }, 2)]).toBe("Clearly more");
    expect(correctChoice({ ...v, searched: 190 }, 3)).toBe(0);
    expect(correctChoice({ ...v, searched: 120 }, 3)).toBe(1);
    expect(correctChoice({ ...v, searched: 60 }, 3)).toBe(2);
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
      const longest = Math.max(...o.filter((_, j) => j !== right).map((x) => x.length));
      expect(o[right].length).toBeLessThanOrEqual(longest * 1.3);
    });
  });

  it("no rule names the right option of a later mission", () => {
    MISSIONS.forEach((m, i) => MISSIONS.slice(i + 1).forEach((later, j) => expect(m.rule).not.toContain(later.options[correctChoice(v, i + 1 + j)])));
  });
});

describe("loop or line: the data", () => {
  it("every arm has one mark for every question, the check one for each of its own", () => {
    for (const a of Object.values(d.arms)) for (const s of [a.ok, a.f1, a.both]) expect(s).toMatch(new RegExp(`^[01]{${d.n}}$`));
    for (const a of [d.check.one, d.check.agent]) expect(a.ok).toMatch(new RegExp(`^[01]{${d.nCheck}}$`));
    expect(d.agent.searched).toMatch(new RegExp(`^[01]{${d.n}}$`));
  });
  it("the agent's counts add up", () => {
    expect(Object.values(d.agent.searches).reduce((a, b) => a + b, 0)).toBe(d.n);
    expect(d.agent.searches["0"]).toBe(d.n - count(d.agent.searched));
    expect(d.agent.okSearched + d.agent.okNot).toBe(count(d.arms.agent.ok));
    expect(Object.values(d.agent.stops).reduce((a, b) => a + b, 0)).toBe(d.n);
  });
  it("from memory sees no paragraph, and a search is a search", () => {
    expect(count(d.arms.closed.both)).toBe(0);
    expect(d.arms.one.calls).toBe(1);
    expect(d.arms.two.calls).toBe(2);
    expect(gap("1111", "1111")).toMatchObject({ mean: 0, real: false });
  });
  it("the reel's run is a real one that searched once and was right", () => {
    expect(d.show.answer).toContain(d.show.gold);
    expect(d.show.call).toContain(d.show.query);
  });
});

describe("loop or line: the copy", () => {
  const page = readFileSync("src/app/lessons/agents/page.tsx", "utf8");
  const reel = readFileSync("src/components/machines/AgentLoopReel.tsx", "utf8");
  it("the reel does not say which way does better, or how often the agent searches", () => {
    const captions = [...reel.matchAll(/caption: "([^"]+)"/g)].map((m) => m[1]).join(" ");
    expect(captions.length).toBeGreaterThan(200);
    expect(captions).not.toMatch(/better|worse|fewer|rarely|often|seldom|\d+ (?:of|%)/i);
  });
  it("the standfirst and the curriculum card do not give a mission away", () => {
    const l = getLesson("agents")!;
    expect(l.standfirst).not.toMatch(/fewer|more|beat|worse|better|rarely|seldom/i);
    expect(l.nugget).not.toMatch(/fewer|more|beat|worse|better|rarely|seldom|second search/i);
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
