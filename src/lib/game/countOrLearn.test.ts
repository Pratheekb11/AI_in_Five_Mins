import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type BigramData,
  chanceOf,
  commonBet,
  CONTENDERS,
  copes,
  MISSIONS,
  newScene,
  nextMission,
  passes,
  pick,
  pointsOf,
  reelBets,
  set,
  SLACK,
  stopsOf,
  winner,
} from "./countOrLearn";

const data: BigramData = JSON.parse(readFileSync("public/data/bigram.json", "utf8"));
const schedule = JSON.parse(readFileSync("public/data/schedule.json", "utf8"));

const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
const passing = (m: number) => stopsOf(data, m).flatMap((_, i) => (passes(data, m, i) ? [i] : []));
const predict = missionOf("predict");

describe("count or learn: the rules", () => {
  it("never starts a slider mission already passed, and each can be passed", () => {
    let s = newScene();
    for (let m = 0; m < MISSIONS.length; m++) {
      if (MISSIONS[m].id === "predict") {
        expect(s.passed).toBe(false);
        s = nextMission(pick(data, s, 0));
        continue;
      }
      expect(passes(data, m, s.value), MISSIONS[m].id).toBe(false);
      const i = passing(m)[0];
      expect(i, MISSIONS[m].id).toBeGreaterThanOrEqual(0);
      s = nextMission(set(data, s, i));
    }
    expect(s.done).toBe(true);
  });

  it("clamps the slider and ignores a move once done", () => {
    const s = set(data, newScene(), 99);
    expect(s.value).toBe(stopsOf(data, 0).length - 1);
    const done = { ...s, done: true };
    expect(set(data, done, 0)).toBe(done);
  });

  it("will not move on before a pass", () => {
    const s = newScene();
    expect(nextMission(s)).toBe(s);
  });

  it("the prediction takes one tap, cannot be changed, and can be got wrong", () => {
    const at = { ...newScene(), mission: predict };
    const right = CONTENDERS.findIndex((c) => c.id === winner(data));
    const wrong = (right + 1) % CONTENDERS.length;
    const once = pick(data, at, wrong);
    expect(once.passed).toBe(true);
    expect(pick(data, once, right)).toBe(once);
    expect(set(data, at, 1)).toBe(at);
    expect(pointsOf(data, { ...once, done: true })).toBe(copes(data, CONTENDERS[wrong].id) ? 300 : 200);
    expect(pointsOf(data, { ...pick(data, at, right), done: true })).toBe(300);
    const five = CONTENDERS.findIndex((c) => c.id === "five");
    expect(pointsOf(data, { ...pick(data, at, five), done: true })).toBe(200);
  });

  it("a near tie counts: the net copes, the 5-letter table does not", () => {
    expect(copes(data, "three")).toBe(true);
    expect(copes(data, "net")).toBe(true);
    expect(copes(data, "five")).toBe(false);
  });

  it("no contender's note gives the answer away", () => {
    for (const c of CONTENDERS) expect(c.note).not.toMatch(/best|mission/i);
  });

  it("a slider move does nothing on the prediction, and a pick does nothing on a slider", () => {
    const s = newScene();
    expect(pick(data, s, 0)).toBe(s);
  });
});

describe("count or learn: the data says what the copy says", () => {
  it("zero fake counts bets 0% on something that happened in the new pages", () => {
    const m = missionOf("zero");
    const stops = stopsOf(data, m);
    expect(stops[MISSIONS[m].start].k).toBe(0);
    expect(stops[MISSIONS[m].start].judged).toBeNull();
    expect(data.pairs.unseen.map((u) => u.word)).toEqual(["childhood", "jurymen"]);
    /* Drowning is visible only far out: a handful is barely worse, a thousand is far worse. */
    expect(passes(data, m, stops.length - 1)).toBe(false);
    expect(chanceOf(stops.at(-1)!.judged!)).toBeLessThan(chanceOf(stops[2].judged!) / 2);
  });

  it("fake counts: the rare pair gains while the common one pays", () => {
    const ks = stopsOf(data, missionOf("zero")).map((s) => s.k!);
    const row = data.pairs.rows.find((r) => r.after === "t")!;
    expect(commonBet(data, 0)).toBeCloseTo(row.top[0][1] / row.total, 6);
    for (let i = 1; i < ks.length; i++) expect(commonBet(data, ks[i])).toBeLessThan(commonBet(data, ks[i - 1]));
    expect(commonBet(data, 1000)).toBeLessThan(commonBet(data, 0) / 3);
  });

  it("the childhood letter: never counted after d, and no lead-in helps it", () => {
    expect(data.example.word).toBe("childhood");
    expect(data.example.byK[0]).toBe(0);
    for (let i = 1; i < data.example.byK.length; i++) expect(data.example.byK[i]).toBeGreaterThan(data.example.byK[i - 1]);
    for (const l of data.example.leadIns.slice(1)) expect(l.followed).toBe(0);
    expect(data.example.leadIns.at(-1)!.text).toBe("child");
    expect(data.example.leadIns.at(-1)!.counted).toBeGreaterThan(10);
  });

  it("more letters back: practice keeps improving, new pages peak at three", () => {
    const m = missionOf("back");
    const stops = stopsOf(data, m);
    for (let i = 1; i < stops.length; i++) expect(stops[i].practice!).toBeLessThan(stops[i - 1].practice!);
    expect(passing(m).map((i) => data.lengths[i].back)).toEqual([3]);
    expect(data.lengths[5].unseenLeadIns).toBeGreaterThan(data.lengths[3].unseenLeadIns);
  });

  it("the three-letter table beats chapter 7's net, even trained four times longer", () => {
    const three = data.lengths.find((l) => l.back === 3)!.heldOut!;
    for (const n of data.nets) expect(three).toBeLessThan(n.heldOut);
    /* Same setting, same seeds, same positions as chapter 7: same number. */
    const ch7 = schedule.settings.find((s: { id: string }) => s.id === "adam-0.01-cos0.1");
    expect(data.nets[0].heldOut).toBe(ch7.heldOut);
  });

  it("on lead-ins the 5-letter table never counted: blind, the net far better, the 3-letter table better still", () => {
    const never = data.seen.find((s) => s.id === "never")!;
    expect(never.table).toBeCloseTo(data.blind, 4);
    expect(chanceOf(never.net)).toBeGreaterThan(4 * chanceOf(never.table));
    expect(never.three).toBeLessThan(never.net);
    expect(winner(data)).toBe("three");
    expect(data.neverExamples).toHaveLength(3);
    for (const e of data.neverExamples) expect(e.five).toBeCloseTo(1 / data.corpus.alphabet.length, 4);
    expect(data.seen.reduce((a, s) => a + s.letters, 0)).toBe(data.evalPositions);
  });

  it("the one-layer net starts at blind, ends at the table's bets and score, and never bets zero", () => {
    const first = data.net.curve[0];
    const last = data.net.curve.at(-1)!;
    expect(first.heldOut).toBeCloseTo(data.blind, 3);
    const table = data.smoothing.find((s) => s.k === data.pinch)!.heldOut!;
    expect(Math.abs(last.heldOut - table)).toBeLessThan(0.001);
    const row = data.pairs.rows.find((r) => r.after === "t")!;
    last.afterT.forEach((p, i) => expect(Math.abs(p - row.top[i][1] / row.total)).toBeLessThan(0.002));
    expect(data.net.dh).toBeGreaterThan(0);
  });

  it("the reel's bets are the table's shares, then the net's, on the same letters", () => {
    const counted = reelBets(data, "count");
    const row = data.pairs.rows.find((r) => r.after === "t")!;
    expect(counted.map((b) => b.letter)).toEqual(row.top.map(([c]) => c));
    expect(counted[0].p).toBeCloseTo(row.top[0][1] / row.total, 6);
    const even = reelBets(data, "net", 0);
    for (const b of even) expect(b.p).toBeCloseTo(1 / data.corpus.alphabet.length, 3);
  });

  it("chance is e to the minus the loss, in percent", () => {
    expect(chanceOf(data.blind)).toBeCloseTo(100 / 36, 1);
    expect(SLACK).toBe(0.03);
  });
});
