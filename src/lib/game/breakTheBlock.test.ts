import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type BlockData,
  BIG_MODEL,
  CLOSE,
  correctChoice,
  lock,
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
        s = lock(data, set(data, s, targetWindow(data)));
        expect(s.locked).not.toBeNull();
      } else s = pick(data, s, 0);
      s = nextMission(s);
    }
    expect(s.done).toBe(true);
  });

  it("clamps the slider and keeps the lock-in once made", () => {
    const s = set(data, newScene(), 99);
    expect(s.value).toBe(data.windows.length - 1);
    const locked = lock(data, s);
    expect(lock(data, set(data, locked, 0)).locked).toBe(locked.locked);
  });

  it("scores only first answers: 100 each", () => {
    let s = lock(data, set(data, newScene(), targetWindow(data)));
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
  it("has one window that passes, neither the first nor the last", () => {
    const passing = data.windows.flatMap((_, i) => (passesWindow(data, i) ? [i] : []));
    expect(passing).toHaveLength(1);
    expect(passing[0]).toBeGreaterThan(0);
    expect(passing[0]).toBeLessThan(data.windows.length - 1);
  });

  it("the window before the target is clearly worse, and nothing longer beats it by CLOSE", () => {
    const t = targetWindow(data);
    const best = Math.min(...data.windows.map((w) => w.heldOut));
    expect(data.windows[t - 1].heldOut).toBeGreaterThan(best + CLOSE);
    expect(data.windows[t].heldOut).toBeLessThanOrEqual(best + CLOSE);
  });

  it("hints point the right way", () => {
    const t = targetWindow(data);
    expect(windowHint(data, t - 1)).toMatch(/too little/);
    expect(windowHint(data, t + 1)).toMatch(/shorter/);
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

  it("the transformer does not get worse the way the net did", () => {
    expect(win(16).heldOut).toBeLessThan(data.net.at(-1)!.heldOut - 0.2);
    expect(Math.max(...data.windows.slice(targetWindow(data)).map((w) => w.heldOut))).toBeLessThan(win(1).heldOut - 0.5);
  });

  it("the seeds agree more closely than the gap the mission asks about", () => {
    const t = targetWindow(data);
    const spread = (w: { perSeed: number[] }) => Math.max(...w.perSeed) - Math.min(...w.perSeed);
    expect(data.windows[t - 1].heldOut - data.windows[t].heldOut).toBeGreaterThan(spread(data.windows[t]));
  });
});

describe("break the block: mission 2, take a part out", () => {
  it("every part is measured, from three seeds", () => {
    for (const off of [null, "pos", "attn", "mlp", "residual", "norm"]) expect(without(off).perSeed).toHaveLength(3);
  });

  it("attention costs the most of all, and falls to about a one-letter count table", () => {
    for (const p of data.parts) if (p.off && p.off !== "attn") expect(partCost(data, "attn")).toBeGreaterThan(partCost(data, p.off));
    expect(Math.abs(without("attn").heldOut - embed.backs[0].table)).toBeLessThan(0.1);
  });

  it("the right option costs clearly more than the other two", () => {
    const right = correctChoice(data, missionOf("parts"));
    const costs = PART_OPTIONS.map((o) => partCost(data, o.id));
    for (let i = 0; i < 3; i++) if (i !== right) expect(costs[right] - costs[i]).toBeGreaterThan(0.02);
  });

  it("every part removed hurts", () => {
    for (const p of data.parts) if (p.off) expect(partCost(data, p.off)).toBeGreaterThan(0);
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

  it("GPT-2 small: 73,728 bytes a token", () => {
    expect(data.kv.find((k) => k.model === "GPT-2 small")!.bytesPerToken).toBe(73728);
  });
});

describe("break the block: what the reel and copy claim", () => {
  it("some head mostly reads the letter before, and some reads back to the start of the word", () => {
    const heads = data.habits.flat();
    expect(Math.max(...heads.map((h) => h.previous))).toBeGreaterThan(0.5);
    expect(Math.max(...heads.map((h) => h.wordStart))).toBeGreaterThan(0.3);
  });

  it("the passage's attention rows sum to one", () => {
    for (const hs of data.passage.att)
      for (const rows of hs)
        for (const r of rows) expect(r.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 2);
  });
});
