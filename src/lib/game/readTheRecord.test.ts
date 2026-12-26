import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { correctChoice, count, KINDS, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, recordView, type TracesData } from "./readTheRecord";

const d: TracesData = JSON.parse(readFileSync("public/data/traces.json", "utf8"));
const v = recordView(d);

describe("read the record: rules", () => {
  it("has four missions, each with three options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["small", "big", "fix", "one"]);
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
    const k = { right: 0, "no search": 1, "not found": 9, "found, missed": 2 };
    expect(optionsOf(0)[correctChoice({ ...v, kinds: { ...v.kinds, "1.5b": k } }, 0)]).toBe("Searched, never saw both facts");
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

describe("read the record: the data", () => {
  it("every way has a mark for each question", () => {
    for (const s of Object.values(d.ok)) expect(s).toMatch(new RegExp(`^[01]{${d.n}}$`));
  });
  it("the kinds add up, and right matches the marks", () => {
    const sum = (k: Record<string, number>) => KINDS.reduce((a, x) => a + k[x], 0);
    expect(sum(d.kinds["1.5b"])).toBe(d.n);
    expect(sum(d.kinds["3b"])).toBe(100);
    expect(sum(d.after)).toBe(d.n);
    expect(d.kinds["1.5b"].right).toBe(count(d.ok.agent));
    expect(d.after.right).toBe(count(d.ok.fix));
  });
  it("the fix is the one the plan names for the biggest kind", () => {
    const k = d.kinds["1.5b"];
    const big = (["no search", "not found", "found, missed"] as const).reduce((a, b) => (k[b] > k[a] ? b : a));
    expect(d.fix).toBe(big);
  });
});

describe("read the record: the copy", () => {
  const page = readFileSync("src/app/lessons/traces/page.tsx", "utf8");
  const reel = readFileSync("src/components/machines/RecordReel.tsx", "utf8");
  it("the reel does not say how the runs fell or whether the fix helped", () => {
    const captions = [...reel.matchAll(/caption: ["`]([^"`]+)["`]/g)].map((m) => m[1]).join(" ");
    const shown = [...reel.matchAll(/text: "([^"]+)"/g), ...reel.matchAll(/footnote="([^"]+)"/g)].map((m) => m[1]).join(" ");
    expect(captions.length).toBeGreaterThan(200);
    expect(`${captions} ${shown}`).not.toMatch(/most|often|more|fewer|better|helped|\d+ (?:of|%)/i);
    expect(d.reel.answer).not.toBe("");
  });
  it("the standfirst and the curriculum card do not give a mission away", () => {
    const l = getLesson("traces")!;
    expect(`${l.standfirst} ${l.nugget}`).not.toMatch(/without search|never searched|first search|most of|not found/i);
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
