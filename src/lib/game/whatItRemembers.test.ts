import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { armOf, correctChoice, count, MISSIONS, type MemoryData, memoryView, newScene, nextMission, only, optionsOf, pick, pickedRight, pointsOf } from "./whatItRemembers";

const d: MemoryData = JSON.parse(readFileSync("public/data/memory.json", "utf8"));
const v = memoryView(d);

describe("what it remembers: rules", () => {
  it("has four missions, each with three options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["full", "search", "cost", "notes"]);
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
    const luck = { ...v.gaps.search, real: false };
    const down = { ...v.gaps.search, real: true, mean: -0.1 };
    expect(optionsOf(1)[correctChoice({ ...v, gaps: { ...v.gaps, search: luck } }, 1)]).toBe("About as many");
    expect(optionsOf(3)[correctChoice({ ...v, gaps: { ...v.gaps, notes: down } }, 3)]).toBe("Clearly fewer");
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

describe("what it remembers: the data", () => {
  it("every arm has one mark a question, and the types split them", () => {
    for (const a of Object.values(d.arms)) expect(a.ok).toMatch(new RegExp(`^[01]{${d.n}}$`));
    expect(d.types).toMatch(new RegExp(`^[su]{${d.n}}$`));
    expect(v.nS + v.nU).toBe(d.n);
    expect(count(only(d.arms.full.ok, d.types, "s")) + count(only(d.arms.full.ok, d.types, "u"))).toBe(armOf(v, "full").right);
  });
  it("the reel's lines come from two chats, both before the question", () => {
    expect(d.reel.said.length).toBe(2);
    expect(d.reel.said[0].date < d.reel.said[1].date && d.reel.said[1].date < d.reel.date).toBe(true);
  });
});

describe("what it remembers: the copy", () => {
  const page = readFileSync("src/app/lessons/memory/page.tsx", "utf8");
  const reel = readFileSync("src/components/machines/MemoryReel.tsx", "utf8");
  it("the reel does not say which way of remembering does better", () => {
    const captions = [...reel.matchAll(/caption: ["`]([^"`]+)["`]/g)].map((m) => m[1]).join(" ");
    expect(captions.length).toBeGreaterThan(200);
    expect(captions).not.toMatch(/better|worse|fewer|best|cheap|\d+ (?:of|%)/i);
  });
  it("the standfirst and the curriculum card do not give a mission away", () => {
    const l = getLesson("memory")!;
    expect(`${l.standfirst} ${l.nugget}`).not.toMatch(/fewer|more right|cheaper|tenth|as well as|beat/i);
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
