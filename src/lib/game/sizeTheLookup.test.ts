import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type EmbedData,
  chanceOf,
  CONTENDERS,
  MISSIONS,
  newScene,
  nextMission,
  passes,
  pick,
  pointsOf,
  set,
  stopsOf,
  winner,
  hint,
  lock,
  lockedRight,
} from "./sizeTheLookup";

const data: EmbedData = JSON.parse(readFileSync("public/data/embed.json", "utf8"));
const bigram = JSON.parse(readFileSync("public/data/bigram.json", "utf8"));

const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
const passing = (m: number) => stopsOf(data, m).flatMap((_, i) => (passes(data, m, i) ? [i] : []));

describe("size the lookup: the rules", () => {
  it("every mission is answered once, then moves on; the slider ones only after a lock-in", () => {
    let s = newScene();
    for (let m = 0; m < MISSIONS.length; m++) {
      expect(s.passed).toBe(false);
      expect(nextMission(s)).toBe(s);
      if (MISSIONS[m].id === "predict") {
        s = nextMission(pick(data, s, 0));
        continue;
      }
      expect(lock(data, s)).toBe(s);
      s = lock(data, set(data, s, passing(m)[0]));
      expect(s.locked).not.toBeNull();
      s = nextMission(s);
    }
    expect(s.done).toBe(true);
  });

  it("clamps the slider, ignores a move once done, and keeps the slider free after the lock-in", () => {
    const s = set(data, newScene(), 99);
    expect(s.value).toBe(stopsOf(data, 0).length - 1);
    const done = { ...s, done: true };
    expect(set(data, done, 0)).toBe(done);
    const locked = lock(data, s);
    expect(set(data, locked, 0).value).toBe(0);
    expect(set(data, locked, 0).locked).toBe(locked.locked);
    expect(lock(data, set(data, locked, 0))).toEqual(set(data, locked, 0));
  });

  it("scores only first answers: 100 each", () => {
    const m1 = missionOf("size");
    const wrong = stopsOf(data, m1).length - 1;
    let s = lock(data, set(data, newScene(), wrong));
    expect(lockedRight(data, s)).toBe(false);
    expect(pointsOf(s)).toBe(0);
    s = nextMission(s);
    s = nextMission(lock(data, set(data, s, passing(missionOf("back"))[0])));
    expect(pointsOf(s)).toBe(100);
    const right = CONTENDERS.findIndex((c) => c.id === winner(data));
    const picked = pick(data, s, right);
    expect(pick(data, picked, (right + 1) % CONTENDERS.length)).toBe(picked);
    expect(pointsOf(picked)).toBe(200);
    expect(set(data, picked, 1)).toBe(picked);
  });

  it("following the pages it trained on picks wrong in mission 1", () => {
    const m = missionOf("size");
    const stops = stopsOf(data, m);
    const top = stops.reduce((a, x, i) => (x.practice < stops[a].practice ? i : a), 0);
    expect(passes(data, m, top)).toBe(false);
  });

  it("no contender's note names the answer", () => {
    for (const c of CONTENDERS) expect(c.note).not.toMatch(/nearest|closest|alike|best|word/i);
  });
});

describe("size the lookup: mission 1, numbers per character", () => {
  const m = missionOf("size");
  const stops = stopsOf(data, m);

  it("only the fewest numbers within a point of the best passes", () => {
    const best = Math.max(...stops.map((s) => chanceOf(s.judged)));
    const within = stops.findIndex((s) => best - chanceOf(s.judged) < 1);
    expect(passing(m)).toEqual([within]);
    expect(stops[within].label).toBe("10");
  });

  it("each step up buys less on new pages, as the copy says", () => {
    const gains = stops.slice(1).map((s, i) => chanceOf(s.judged) - chanceOf(stops[i].judged));
    for (const g of gains) expect(g).toBeGreaterThan(0);
    expect(gains[0]).toBeGreaterThan(gains.at(-1)!);
  });

  it("the gap to the pages it trained on grows with size", () => {
    const gap = (s: (typeof stops)[number]) => chanceOf(s.practice!) - chanceOf(s.judged);
    expect(gap(stops.at(-1)!)).toBeGreaterThan(gap(stops[0]));
  });

  it("a stop above the pass is told it costs more for little, without naming the answer", () => {
    expect(hint(data, m, stops.length - 1)).toMatch(/smaller/i);
    expect(hint(data, m, stops.length - 1)).not.toMatch(/\b10\b/);
    expect(hint(data, m, 0)).toMatch(/more/i);
  });
});

describe("size the lookup: mission 2, letters back", () => {
  const m = missionOf("back");
  const stops = stopsOf(data, m);

  it("the net peaks at 3 or 5 letters back, and both pass", () => {
    expect(passing(m).map((i) => stops[i].label)).toEqual(["3", "5"]);
  });

  it("past its peak the net slips, even on the pages it trained on", () => {
    const five = data.backs.find((b) => b.back === 5)!;
    const last = data.backs.at(-1)!;
    expect(last.heldOut).toBeGreaterThan(five.heldOut);
    expect(last.practice).toBeGreaterThan(five.practice);
  });

  it("at 3 back the count table still edges the net, as the rule says", () => {
    const three = data.backs.find((b) => b.back === 3)!;
    expect(three.table).toBeLessThan(three.heldOut);
  });

  it("the count table falls much further than the net at the longest lead-in", () => {
    const last = data.backs.at(-1)!;
    expect(chanceOf(last.table)).toBeLessThan(5);
    expect(chanceOf(last.heldOut)).toBeGreaterThan(2 * chanceOf(last.table));
  });

  it("the count tables agree with chapter 8's, on the same letters", () => {
    for (const b of data.backs.filter((x) => x.back <= 5)) {
      const ch8 = bigram.lengths.find((l: { back: number }) => l.back === b.back);
      expect(b.table).toBeCloseTo(ch8.heldOut, 4);
    }
  });

  it("the 10-number, 5-back net is chapter 8's net, run for run", () => {
    const five = data.backs.find((b) => b.back === 5)!;
    expect(five.perSeed).toEqual(bigram.nets[0].perSeed);
  });
});

describe("size the lookup: mission 3, the space's nearest", () => {
  it("the hyphen is the space's nearest neighbour in every run", () => {
    expect(winner(data)).toBe("hyphen");
    for (const n of data.near.find((x) => x.ch === " ")!.bySeed) expect(n[0][0]).toBe("-");
    for (const s of data.pairs.find((x) => x.pair === " -")!.bySeed) expect(s.rank).toBe(1);
  });

  it("space and hyphen are mostly followed by a letter, the full stop is not", () => {
    const f = (c: string) => data.follows.find((x) => x.ch === c)!;
    expect(f(" ").letter / f(" ").total).toBeGreaterThan(0.8);
    expect(f("-").letter / f("-").total).toBeGreaterThan(0.5);
    expect(f(".").letter / f(".").total).toBeLessThan(0.1);
  });

  it("? and ! sit closest of the pairs the closer quotes, and t and h far apart", () => {
    const c = (pair: string) => {
      const p = data.pairs.find((x) => x.pair === pair)!;
      return p.bySeed.reduce((a, s) => a + s.cos, 0) / p.bySeed.length;
    };
    expect(c("?!")).toBeGreaterThan(0.8);
    expect(c("th")).toBeLessThan(0.1);
    expect(c("ab")).toBeLessThan(0.1);
  });

  it("punctuation sits closer to its own kind than to letters, in every run", () => {
    for (const s of data.groups.find((g) => g.id === "punctuation")!.bySeed) expect(s.within).toBeGreaterThan(s.outside);
  });

  it("on GloVe, an opposite sits nearer than a near-synonym, as the closer says", () => {
    const w = (a: string, b: string) => data.words.find((x) => x.a === a && x.b === b)!.cos;
    expect(w("hot", "cold")).toBeGreaterThan(w("hot", "warm"));
  });
});

describe("size the lookup: why ? and ! meet", () => {
  it("both close speech far more often than . and , do", () => {
    const q = (c: string) => {
      const f = data.follows.find((x) => x.ch === c)!;
      return f.quote / f.total;
    };
    expect(Math.min(q("?"), q("!"))).toBeGreaterThan(2 * Math.max(q("."), q(",")));
  });
});

describe("size the lookup: the map", () => {
  const frames = data.map.frames;
  const spread = (f: (typeof frames)[number], chars: string) => {
    const pts = f.points.filter(([c]) => chars.includes(c));
    const mx = pts.reduce((a, [, x]) => a + x, 0) / pts.length;
    const my = pts.reduce((a, [, , y]) => a + y, 0) / pts.length;
    return pts.reduce((a, [, x, y]) => a + Math.hypot(x - mx, y - my), 0) / pts.length;
  };
  const all = data.corpus.alphabet;

  it("runs from the random start to the end of training", () => {
    expect(frames[0].step).toBe(0);
    expect(frames.at(-1)!.step).toBe(data.steps);
  });

  it("the punctuation pulls together from where it started, as the reel says", () => {
    const P = ".,;:!?";
    const ratio = (f: (typeof frames)[number]) => spread(f, P) / spread(f, all);
    expect(ratio(frames.at(-1)!)).toBeLessThan(0.6 * ratio(frames[0]));
  });

  it("? and ! point the same way from the centre at the end, as the reel draws", () => {
    const end = frames.at(-1)!.points;
    const v = (c: string) => end.find(([x]) => x === c)!;
    const [, ax, ay] = v("?");
    const [, bx, by] = v("!");
    expect((ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by))).toBeGreaterThan(0.95);
  });
});
