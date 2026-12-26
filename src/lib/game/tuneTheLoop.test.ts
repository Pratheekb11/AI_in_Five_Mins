import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { again, correctChoice, count, MISSIONS, newScene, nextMission, optionsOf, type PartsData, pick, pickedRight, pointsOf, tuneView } from "./tuneTheLoop";

/* Only the shipped data is read here. What needs the raw runs is checked in the build script. */
const d: PartsData = JSON.parse(readFileSync("public/data/agent-parts.json", "utf8"));
const v = tuneView(d);

describe("tune the loop: rules", () => {
  it("has four missions, each with three options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["limit", "more", "seen", "workflow"]);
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
    expect(pick(v, newScene(), 3)).toEqual(newScene());
    let s = newScene();
    for (let i = 0; i < 4; i++) s = nextMission(pick(v, s, correctChoice(v, i)));
    expect([s.done, pointsOf(s)]).toEqual([true, 400]);
  });

  it("the right options follow the data", () => {
    const up = { ...v.workflow.gap, real: true, mean: 0.1 };
    const luck = { ...v.seen, real: false };
    expect(optionsOf(3)[correctChoice({ ...v, workflow: { ...v.workflow, gap: up } }, 3)]).toBe("Clearly more");
    expect(optionsOf(2)[correctChoice({ ...v, seen: luck }, 2)]).toBe("About as often");
    expect(correctChoice({ ...v, parts: { ...v.parts, limit2: { ...v.parts.limit2, limit: 80 } } }, 0)).toBe(0);
    expect(correctChoice({ ...v, parts: { ...v.parts, limit2: { ...v.parts.limit2, limit: 25 } } }, 0)).toBe(1);
    expect(correctChoice({ ...v, parts: { ...v.parts, limit2: { ...v.parts.limit2, limit: 3 } } }, 0)).toBe(2);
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

describe("tune the loop: the data", () => {
  it("every part has one mark for every question, and its counts add up", () => {
    for (const m of [d.base, ...Object.values(d.parts)]) {
      expect(m.ok).toMatch(new RegExp(`^[01]{${d.n}}$`));
      expect(Object.values(m.searches).reduce((a, b) => a + b, 0)).toBe(d.n);
      expect(Object.values(m.stops).reduce((a, b) => a + b, 0)).toBe(d.n);
    }
    expect(again(d.base)).toBe(v.base.again);
    expect(count(d.base.ok)).toBe(v.base.right);
  });
  it("the recorded runs start with a question and end with an answer", () => {
    expect(d.runs.length).toBe(4);
    for (const run of d.runs) {
      expect(run[0].role).toBe("user");
      expect(run.at(-1)!.role).toBe("assistant");
      expect(run.at(-1)!.call).toBeUndefined();
    }
  });
});

describe("tune the loop: the copy", () => {
  const page = readFileSync("src/app/lessons/first-agent/page.tsx", "utf8");
  const reel = readFileSync("src/components/machines/FiftyLinesReel.tsx", "utf8");
  it("the reel does not say which change helps", () => {
    const captions = [...reel.matchAll(/caption: "([^"]+)"/g)].map((m) => m[1]).join(" ");
    expect(captions.length).toBeGreaterThan(200);
    expect(captions).not.toMatch(/better|worse|fewer|rarely|helps|\d+ (?:of|%)/i);
  });
  it("the standfirst and the curriculum card do not give a mission away", () => {
    const l = getLesson("first-agent")!;
    expect(`${l.standfirst} ${l.nugget}`).not.toMatch(/nothing|no change|fewer|more right|rarely|title/i);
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
