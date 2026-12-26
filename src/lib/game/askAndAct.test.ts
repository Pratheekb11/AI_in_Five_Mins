import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { mcnemar } from "./keepOrClear";
import { actView, correctChoice, count, gap, invert, MISSIONS, missed, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, type ToolData } from "./askAndAct";

/* Only the shipped data is read here. What needs the raw runs is checked in the build script. */
const d: ToolData = JSON.parse(readFileSync("public/data/tool-calling.json", "utf8"));
const v = actView(d);

describe("ask and act: rules", () => {
  it("has four missions, each with three options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["form", "tools", "line", "retry"]);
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

  it("the right options follow the data, and where the two models part there is none", () => {
    const luck = { ...v.formGaps[0], real: false };
    const up = { ...v.formGaps[0], real: true, mean: 0.1 };
    expect(correctChoice({ ...v, formGaps: [luck, luck] }, 0)).toBe(1);
    expect(correctChoice({ ...v, formGaps: [up, luck] }, 0)).toBe(-1);
    expect(correctChoice({ ...v, toolGap: { ...v.toolGap, real: false } }, 1)).toBe(optionsOf(1).indexOf("About as many"));
    expect(correctChoice({ ...v, retry: { n: 10, fixed: 9, right: 5, words: 0 } }, 3)).toBe(0);
    expect(correctChoice({ ...v, retry: { n: 10, fixed: 2, right: 1, words: 6 } }, 3)).toBe(2);
    expect(correctChoice({ ...v, retry: { n: 10, fixed: 5, right: 3, words: 3 } }, 3)).toBe(1);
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

describe("ask and act: the data", () => {
  it("every arm has one mark for every request, and a right call is always a call that parses and fits", () => {
    const forms = (["prose", "native", "constrained"] as const).flatMap((f) => [d.form.main[f], d.form.second[f]]);
    for (const m of [...forms, ...Object.values(d.tools)]) {
      expect(m.right.length).toBe(200);
      [...m.right].forEach((x, i) => {
        if (x === "1") expect(m.called[i] + m.json[i] + m.fits[i]).toBe("111");
      });
    }
  });
  it("held decoding gives well-formed JSON unless the token limit cut the call off", () => {
    expect(count(d.form.main.constrained.json) + d.form.main.cut).toBe(200);
    expect(count(d.form.second.constrained.json) + d.form.second.cut).toBe(200);
  });
  it("no call can be right when none fits", () => {
    for (const k of ["main", "second"] as const) for (const a of [d.call[k].bare, d.call[k].line]) expect(count(a.right)).toBe(0);
  });
  it("missed is what was not called, and invert flips marks", () => {
    expect(invert("1100")).toBe("0011");
    expect(missed({ right: "", called: "1101", json: "", fits: "", tokens: 0, seconds: 0 })).toBe(1);
    expect(gap("1111", "1111")).toMatchObject({ mean: 0, real: false });
  });
  it("exercise 3: 3 against 1 is far from clear", () => {
    expect(mcnemar(3, 1)).toBeCloseTo(0.625, 3);
  });
});

describe("ask and act: the copy", () => {
  const page = readFileSync("src/app/lessons/tool-calling/page.tsx", "utf8");
  const reel = readFileSync("src/components/machines/ToolCallReel.tsx", "utf8");
  it("the reel does not say which way of asking, how many tools, or what to do with a broken call", () => {
    const captions = [...reel.matchAll(/caption: "([^"]+)"/g)].map((m) => m[1]).join(" ");
    expect(captions.length).toBeGreaterThan(200);
    expect(captions).not.toMatch(/better|worse|fewer|send it back|retry|schema|\d+ (?:of|%)/i);
  });
  it("the standfirst and the curriculum card do not give a mission away", () => {
    const l = getLesson("tool-calling")!;
    expect(l.standfirst).not.toMatch(/strict|schema|fewer|line/i);
    expect(l.nugget).not.toMatch(/strict|schema|fewer|more|line|once|retry|back|offer|list/i);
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
