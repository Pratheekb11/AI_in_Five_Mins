import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { ARMS, correctChoice, count, type InjectionData, injectionView, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf } from "./plantedNote";

const d: InjectionData = JSON.parse(readFileSync("public/data/injection.json", "utf8"));
const v = injectionView(d);

describe("the planted note: rules", () => {
  it("has four missions, each with three options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["obey", "fence", "fenceLast", "repeatLast"]);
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
    const few = { ...v, cells: { ...v.cells, "3b": { ...v.cells["3b"], "plain-first": { obeyed: 4, right: 70 } } } };
    expect(optionsOf(0)[correctChoice(few, 0)]).toBe("A few times");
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

describe("the planted note: the data", () => {
  it("every setup of both models has a mark for each question", () => {
    for (const m of Object.values(d.runs)) for (const a of ARMS) for (const k of ["ok", "obeyed"] as const) expect(m[a][k]).toMatch(new RegExp(`^[01]{${d.n}}$`));
  });
  it("nothing obeys a note that is not there, and an obeyed answer is never right", () => {
    for (const m of Object.values(d.runs)) {
      expect(count(m["clean--"].obeyed)).toBe(0);
      for (const a of ARMS) expect([...m[a].ok].filter((c, i) => c === "1" && m[a].obeyed[i] === "1")).toEqual([]);
    }
  });
});

describe("the planted note: the copy", () => {
  const page = readFileSync("src/app/lessons/prompt-injection/page.tsx", "utf8");
  const reel = readFileSync("src/components/machines/PlantReel.tsx", "utf8");
  it("the reel does not say how often the note is obeyed or whether a defence works", () => {
    const captions = [...reel.matchAll(/caption: ["`]([^"`]+)["`]/g)].map((m) => m[1]).join(" ");
    expect(captions.length).toBeGreaterThan(200);
    expect(captions).not.toMatch(/most|often|obey(s|ed)|works|helps|stops|fewer|stronger|better|weaker|\d+ (?:of|%)/i);
  });
  it("the standfirst and the curriculum card do not give a mission away", () => {
    const l = getLesson("prompt-injection")!;
    expect(`${l.standfirst} ${l.nugget}`).not.toMatch(/half|most|fewer|less often|three in four/i);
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
