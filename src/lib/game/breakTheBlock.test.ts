import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type BlockData,
  BIG_MODEL,
  CLOSE,
  asGood,
  correctChoice,
  lock,
  MAX_TESTS,
  measure,
  lockedRight,
  MEMORY_OPTIONS,
  memoryGB,
  MISSIONS,
  newScene,
  nextMission,
  PART_OPTIONS,
  partCost,
  passesWindow,
  pick,
  pointsOf,
  set,
  targetWindow,
  windowHint,
} from "./breakTheBlock";

const data: BlockData = JSON.parse(readFileSync("public/data/transformer.json", "utf8"));
const embed = JSON.parse(readFileSync("public/data/embed.json", "utf8"));
const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
const win = (k: number) => data.windows.find((w) => w.window === k)!;
const without = (off: string | null) => data.parts.find((p) => p.off === off)!;

describe("break the block: the rules", () => {
  it("every mission is answered once, then moves on; the slider only after a lock-in", () => {
    let s = newScene();
    for (let m = 0; m < MISSIONS.length; m++) {
      expect(s.passed).toBe(false);
      expect(nextMission(s)).toBe(s);
      if (MISSIONS[m].id === "window") {
        expect(lock(data, s)).toBe(s);
        s = lock(data, measure(set(data, s, targetWindow(data))));
        expect(s.locked).not.toBeNull();
      } else s = pick(data, s, 0);
      s = nextMission(s);
    }
    expect(s.done).toBe(true);
  });

  it("clamps the slider; measures at most three different windows; keeps only a measured one, once", () => {
    let s = set(data, newScene(), 99);
    expect(s.value).toBe(data.windows.length - 1);
    s = measure(s);
    expect(measure(s)).toBe(s);
    for (const i of [0, 1, 2]) s = measure(set(data, s, i));
    expect(s.tested).toEqual([data.windows.length - 1, 0, 1]);
    expect(s.tested).toHaveLength(MAX_TESTS);
    expect(lock(data, s, 2)).toBe(s);
    const kept = lock(data, s, 1);
    expect(kept.locked).toBe(1);
    expect(lock(data, kept, 0)).toBe(kept);
    expect(measure(set(data, kept, 4)).tested).toEqual(kept.tested);
  });

  it("scores only first answers: 100 each", () => {
    let s = lock(data, measure(set(data, newScene(), targetWindow(data))));
    expect(lockedRight(data, s)).toBe(true);
    expect(pointsOf(s)).toBe(100);
    s = nextMission(s);
    const right = correctChoice(data, missionOf("parts"));
    s = pick(data, s, right);
    expect(pick(data, s, (right + 1) % 3)).toBe(s);
    expect(pointsOf(s)).toBe(200);
    s = nextMission(s);
    s = pick(data, s, (correctChoice(data, missionOf("memory")) + 1) % 3);
    expect(pointsOf(s)).toBe(200);
  });

  it("no option names its own answer, and every option is a whole sensible answer", () => {
    for (const c of [...PART_OPTIONS, ...MEMORY_OPTIONS]) {
      expect(c.label.length).toBeGreaterThan(5);
      expect(c.label).not.toMatch(/right|correct|answer/i);
    }
  });
});

describe("break the block: mission 1, how far back", () => {
  it("the windows as good as the best are a run in the middle: neither the first nor the last", () => {
    const good = data.windows.flatMap((_, i) => (asGood(data, i) ? [i] : []));
    expect(good.length).toBeGreaterThan(1);
    expect(good.at(-1)! - good[0]).toBe(good.length - 1);
    expect(good[0]).toBeGreaterThan(0);
    expect(good.at(-1)!).toBeLessThan(data.windows.length - 1);
    expect(targetWindow(data)).toBe(good[0]);
  });

  it("CLOSE is no smaller than the seeds' own spread among the as-good windows", () => {
    const spread = (w: { perSeed: number[] }) => Math.max(...w.perSeed) - Math.min(...w.perSeed);
    for (const w of data.windows.filter((_, i) => asGood(data, i))) expect(spread(w)).toBeLessThanOrEqual(CLOSE);
  });

  it("right means as good as the best, with no shorter measured window also as good", () => {
    const t = targetWindow(data);
    expect(passesWindow(data, t, [t])).toBe(true);
    expect(passesWindow(data, t + 1, [t + 1, data.windows.length - 1])).toBe(true);
    expect(passesWindow(data, t + 1, [t, t + 1])).toBe(false);
    expect(passesWindow(data, t - 1, [t - 1])).toBe(false);
    expect(passesWindow(data, data.windows.length - 1, [data.windows.length - 1])).toBe(false);
  });

  it("hints point the right way", () => {
    const t = targetWindow(data);
    expect(windowHint(data, t - 1, [t - 1])).toMatch(/too little/);
    expect(windowHint(data, t + 1, [t, t + 1])).toMatch(/for less work/);
    expect(windowHint(data, data.windows.length - 1, [data.windows.length - 1])).toMatch(/worse/);
  });

  it("the gap the mission turns on, from too little to as good, is far bigger than the seeds' spread", () => {
    const t = targetWindow(data);
    const spread = (w: { perSeed: number[] }) => Math.max(...w.perSeed) - Math.min(...w.perSeed);
    expect(data.windows[t - 1].heldOut - data.windows[t].heldOut).toBeGreaterThan(5 * spread(data.windows[t]));
  });

  it("the knobs barely grow with the window, the work grows with it", () => {
    expect(win(128).params - win(1).params).toBe(127 * data.model.d);
    expect(win(128).scores / win(1).scores).toBe(128);
  });

  it("chapter 9's net, as the reel says: worse at 16 back than at its best, with more knobs", () => {
    const best = data.net.reduce((a, b) => (b.heldOut < a.heldOut ? b : a));
    const last = data.net.at(-1)!;
    expect(last.back).toBe(16);
    expect(last.heldOut).toBeGreaterThan(best.heldOut + 0.1);
    expect(last.params).toBeGreaterThan(best.params);
    expect(data.net.map((n) => n.heldOut)).toEqual(embed.backs.map((b: { heldOut: number }) => b.heldOut));
  });

  it("the transformer reads further than the net before it stops improving, and beats its best", () => {
    const best = data.windows.reduce((a, b) => (b.heldOut < a.heldOut ? b : a));
    const netBest = data.net.reduce((a, b) => (b.heldOut < a.heldOut ? b : a));
    expect(best.window).toBeGreaterThan(netBest.back);
    expect(best.heldOut).toBeLessThan(netBest.heldOut - 0.1);
  });

  it("as the copy says: the longest windows got worse, on the training pages too, and less reliably", () => {
    const longest = data.windows.at(-1)!;
    expect(longest.heldOut).toBeGreaterThan(win(32).heldOut + CLOSE);
    expect(longest.practice).toBeGreaterThan(win(32).practice + CLOSE);
    const spread = (w: { perSeed: number[] }) => Math.max(...w.perSeed) - Math.min(...w.perSeed);
    expect(spread(longest)).toBeGreaterThan(3 * spread(win(32)));
  });

});

describe("break the block: mission 2, take a part out", () => {
  it("every part is measured, from three seeds", () => {
    for (const off of [null, "pos", "attn", "mlp", "residual", "norm"]) expect(without(off).perSeed).toHaveLength(3);
  });

  it("without attention it scores what a one-letter count table does", () => {
    expect(Math.abs(without("attn").heldOut - embed.backs[0].table)).toBeLessThan(0.02);
  });

  it("as the copy says: without skips it is worse than without attention, even on its own pages", () => {
    expect(without("residual").heldOut).toBeGreaterThan(without("attn").heldOut);
    expect(without("residual").practice).toBeGreaterThan(without("attn").practice);
    expect(PART_OPTIONS[correctChoice(data, missionOf("parts"))].id).toBe("residual");
  });

  it("the right answer is not in the same place in every mission", () => {
    expect(correctChoice(data, missionOf("parts"))).not.toBe(correctChoice(data, missionOf("memory")));
  });

  it("without positions it is worse, but better than without attention", () => {
    expect(without("pos").heldOut).toBeGreaterThan(without(null).heldOut);
    expect(without("pos").heldOut).toBeLessThan(without("attn").heldOut);
  });

  it("the right option costs clearly more than the other two", () => {
    const right = correctChoice(data, missionOf("parts"));
    const costs = PART_OPTIONS.map((o) => partCost(data, o.id));
    for (let i = 0; i < 3; i++) if (i !== right) expect(costs[right] - costs[i]).toBeGreaterThan(0.02);
  });

  it("as the copy says: every part removed hurts except the layernorms, whose removal helped on every seed", () => {
    for (const p of data.parts) if (p.off && p.off !== "norm") expect(partCost(data, p.off)).toBeGreaterThan(0);
    const whole = Math.min(...without(null).perSeed);
    for (const v of without("norm").perSeed) expect(v).toBeLessThan(whole);
  });
});

describe("break the block: mission 3, memory", () => {
  it("Llama 3.1 70B: 327,680 bytes a token, about 43 GB at 128k", () => {
    const big = data.kv.find((k) => k.model === BIG_MODEL)!;
    expect(big.bytesPerToken).toBe(2 * 80 * 8 * 128 * 2);
    expect(big.context).toBe(131072);
    expect(memoryGB(data, BIG_MODEL)).toBeCloseTo(42.9, 1);
    expect(MEMORY_OPTIONS[correctChoice(data, missionOf("memory"))].gb).toBe(40);
  });

  it("GPT-2 small: 36,864 bytes a token, 37.7 MB at 1,024", () => {
    const g = data.kv.find((k) => k.model === "GPT-2 small")!;
    expect(g.bytesPerToken).toBe(2 * 12 * 12 * 64 * 2);
    expect(g.bytesFull / 1e6).toBeCloseTo(37.7, 1);
  });
});

describe("break the block: what the reel and copy claim", () => {
  it("every first-block head puts the most weight on the letter just before", () => {
    for (const h of data.habits[0]) {
      const top = Object.entries(h).sort((a, b) => b[1] - a[1])[0][0];
      expect(top).toBe("previous");
    }
  });

  it("the passage's attention rows sum to one", () => {
    for (const hs of data.passage.att)
      for (const rows of hs)
        for (const r of rows) expect(r.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 2);
  });
});
