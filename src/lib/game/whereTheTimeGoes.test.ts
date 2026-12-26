import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { correctChoice, type LatencyData, latencyView, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf } from "./whereTheTimeGoes";

const d: LatencyData = JSON.parse(readFileSync("public/data/latency.json", "utf8"));
const v = latencyView(d);

describe("where the time goes: rules", () => {
  it("has four missions, each with three options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["read", "write", "cache", "same"]);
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
    expect(optionsOf(2)[correctChoice({ ...v, cache: { ...v.cache, cold: 1, warm: 0.9 } }, 2)]).toBe("Half or more");
    expect(optionsOf(3)[correctChoice({ ...v, cache: { ...v.cache, same: 0 } }, 3)]).toBe("Few or none");
    expect(optionsOf(3)[correctChoice({ ...v, cache: { ...v.cache, same: v.cache.n } }, 3)]).toBe("All of them");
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

describe("where the time goes: the data", () => {
  it("has the planned lengths and every timing is positive and ordered", () => {
    expect(d.read.map((r) => r.tokens)).toEqual([250, 500, 1000, 2000, 4000]);
    expect(d.write.map((r) => r.new)).toEqual([1, 16, 64, 256]);
    for (const r of [...d.read, ...d.write]) expect(0 < r.min && r.min <= r.median && r.median <= r.max).toBe(true);
    expect(d.cache.rows).toHaveLength(d.cache.n);
    expect(d.cache.parts).toHaveLength(d.cache.n - d.cache.same);
  });
});

describe("where the time goes: the copy", () => {
  const page = readFileSync("src/app/lessons/latency/page.tsx", "utf8");
  const reel = readFileSync("src/components/machines/TimeReel.tsx", "utf8");
  it("the reel does not say how long anything takes", () => {
    const captions = [...reel.matchAll(/caption: ["`]([^"`]+)["`]/g)].map((m) => m[1]).join(" ");
    expect(captions.length).toBeGreaterThan(200);
    expect(captions).not.toMatch(/faster|slower|times|seconds|\bms\b|fraction|half|same answer/i);
  });
  it("the standfirst and the curriculum card do not give a mission away", () => {
    const l = getLesson("latency")!;
    expect(`${l.standfirst} ${l.nugget}`).not.toMatch(/times as long|fraction|hundreds|same answers/i);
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
