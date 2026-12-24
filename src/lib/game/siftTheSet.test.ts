import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { paired, type Paired } from "@/lib/game/pickTheRuler";
import {
  against,
  APART_BANDS,
  armRuns,
  bandOf,
  capped,
  CLEAN,
  clean,
  cleanWorth,
  COPIED,
  correctChoice,
  doseOf,
  emptyEach,
  formStops,
  GOOD,
  keepCost,
  leakRuns,
  loss,
  lyingCost,
  lyingPick,
  mean,
  MISSIONS,
  newScene,
  nextMission,
  optionsOf,
  pick,
  pickedRight,
  placeLoss,
  pointsOf,
  rateOf,
  RATES,
  sifted,
  siftView,
  slipCost,
  SMALL_SHARES,
  splitGap,
  splitRuns,
  spoilt,
  SPOILT,
  steady,
  stops,
  TIMES,
  type TuneData,
  wordOf,
} from "./siftTheSet";

/* Only the shipped data is read here. What needs the raw runs is checked in the build script. */
const d: TuneData = JSON.parse(readFileSync("public/data/tunedata.json", "utf8"));
const v = siftView(d);
const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);

describe("sift the set: rules", () => {
  it("has four missions, each with different options and exactly one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["copies", "shape", "stop", "split"]);
    MISSIONS.forEach((_, i) => {
      const o = optionsOf(i);
      expect(new Set(o).size).toBe(o.length);
      expect(correctChoice(v, i)).toBeGreaterThanOrEqual(0);
      expect(correctChoice(v, i)).toBeLessThan(o.length);
    });
  });

  it("scores a pick once, ignores a second, and lets a wrong pick go on", () => {
    const right = correctChoice(v, 0);
    const s = pick(v, newScene(), right);
    expect(pointsOf(s)).toBe(100);
    expect(pickedRight(v, s)).toBe(true);
    expect(pick(v, s, (right + 1) % 3)).toBe(s);
    const wrong = pick(v, newScene(), (right + 1) % 3);
    expect(pointsOf(wrong)).toBe(0);
    expect(nextMission(wrong).mission).toBe(1);
  });

  it("refuses out-of-range picks and moving on before a pick", () => {
    for (const bad of [-1, 3, 1.5]) expect(pick(v, newScene(), bad)).toEqual(newScene());
    expect(nextMission(newScene())).toEqual(newScene());
  });

  it("finishes after the fourth mission with up to 400 points", () => {
    let s = newScene();
    for (let i = 0; i < MISSIONS.length; i++) s = nextMission(pick(v, s, correctChoice(v, s.mission)));
    expect(s.done).toBe(true);
    expect(pointsOf(s)).toBe(400);
    expect(nextMission(s)).toBe(s);
  });

  it("the bands touch and cover everything", () => {
    for (let i = 1; i < APART_BANDS.length; i++) expect(APART_BANDS[i][0]).toBe(APART_BANDS[i - 1][1]);
    for (let x = -1; x <= 3; x += 0.01) expect(bandOf(APART_BANDS, x)).toBeGreaterThanOrEqual(0);
  });

  it("the right options follow the data, not a fixed answer", () => {
    const p = structuredClone(v);
    p.doses = p.doses.map((a) => ({ ...a, real: false }));
    p.leak.lie = 1;
    p.chat.broke = 39;
    p.split.related.mean = -0.1;
    expect(correctChoice(p, missionOf("copies"))).toBe(1);
    expect(correctChoice(p, missionOf("stop"))).toBe(0);
    expect(correctChoice(p, missionOf("shape"))).toBe(-1);
    expect(correctChoice(p, missionOf("split"))).toBe(0);
  });

  it("the right option moves about: never twice running in one place, and every place is right once", () => {
    const at = MISSIONS.map((_, i) => correctChoice(v, i));
    for (let i = 1; i < at.length; i++) expect(at[i], `mission ${i + 1}`).not.toBe(at[i - 1]);
    expect(new Set(at).size).toBe(3);
  });

  it("the right option is never much longer than the others", () => {
    MISSIONS.forEach((_, i) => {
      const o = optionsOf(i).map((x) => x.length);
      const right = o[correctChoice(v, i)];
      expect(right, `mission ${i + 1}`).toBeLessThanOrEqual(Math.max(...o.filter((_, j) => j !== correctChoice(v, i))) * 1.25);
    });
  });
});

const HALF_BAD = SPOILT.filter((a) => a.share === 0.5);
const step = (a: number, b: number, rate?: number) => against(d.runs, clean(b), clean(a), undefined, rate);
const verdict = (g: Paired) => wordOf(g);

describe("sift the set: every run counts", () => {
  it("has five seeds of every set at both rates, and picks the rate on the choosing rows alone", () => {
    for (const a of [...CLEAN.map(clean), ...SPOILT, ...COPIED, ...TIMES.map(doseOf)]) {
      for (const r of RATES) expect(armRuns(d.runs, a, r).map((x) => x.seed), `${a.kind} ${a.rows} ${r}`).toEqual([1, 2, 3, 4, 5]);
      const tried = RATES.map((r) => mean(armRuns(d.runs, a, r).map((x) => Math.min(...x.curve.map((c) => c[1])))));
      expect(rateOf(d.runs, a)).toBe(RATES[tried.indexOf(Math.min(...tried))]);
      /* The page says so in one sentence. */
      expect(rateOf(d.runs, a)).toBe(0.001);
    }
  });

  it("only 1,600-row runs reach the last step allowed", () => {
    for (const a of [...CLEAN.map(clean), ...SPOILT, ...COPIED, ...TIMES.map(doseOf)]) if (a.rows < 1600) expect(capped(d.runs, a), `${a.kind} ${a.rows}`).toBe(0);
    expect(capped(d.runs, clean(1600))).toBeLessThan(5);
    expect(capped(d.runs, spoilt("swap", 1600, 0.5))).toBe(5);
  });

  it("a set's kinds of question add up to its test loss", () => {
    for (const r of d.runs) {
      const parts = Object.values(r.by);
      expect(parts.reduce((s, p) => s + p[1], 0)).toBe(r.test[1]);
      expect(parts.reduce((s, p) => s + p[0], 0)).toBeCloseTo(r.test[0], 1);
    }
  });
});

describe("sift the set: what the missions rest on, at both learning rates", () => {
  it("copies: ten more of a tenth of 200 rows clearly hurt; one more does not", () => {
    expect(steady(d.runs, doseOf(10), clean(GOOD))).toBe(true);
    expect(verdict(keepCost(d.runs, doseOf(10)))).toBe("worse");
    expect(steady(d.runs, doseOf(1), clean(GOOD))).toBe(true);
    expect(verdict(keepCost(d.runs, doseOf(1)))).toBe("luck");
  });

  it("shape: at least 40 of the chat model's 50 answers begin with the missing break, and as many end as before", () => {
    expect(v.chat.asked).toBe(50);
    expect(v.chat.broke).toBeGreaterThanOrEqual(40);
    expect(v.chat.ended[0]).toBe(v.chat.ended[1]);
  });

  it("shape: “most answers are empty” fails the plan's rule, so no mission may ask it", () => {
    const most = (id: string, rate: number) => emptyEach(d, id, rate).every((n) => n > 25);
    expect(RATES.every((r) => most("markers", r) && most("tight", r))).toBe(false);
  });

  it("stop: a held-out set half of copies picks a later pass on every seed, at both sizes, both rates, with a new opening or not", () => {
    for (const [n, rate] of [[100, 0.001], [100, 0.003], [400, 0.001]])
      for (const set of ["copies", "copiesOpened"] as const) {
        const rs = leakRuns(d.leak, n, rate);
        expect(rs).toHaveLength(5);
        for (const r of rs) expect(lyingPick(r, 0.5, set).passes).toBeGreaterThan(lyingPick(r, 0).passes);
        expect(lyingCost(rs, 0.5, set).each.every((x) => x > 0)).toBe(true);
      }
  });

  it("stop: 5 to 15% of copies move it on two runs of ten, by one pass and at no cost", () => {
    const all = [...leakRuns(d.leak, 100), ...leakRuns(d.leak, 400)];
    expect(v.leak.moved).toBe(2);
    for (const share of SMALL_SHARES) {
      expect(all.map((r) => lyingPick(r, share).passes - lyingPick(r, 0).passes).filter(Boolean)).toEqual([1, 1]);
      for (const n of [100, 400]) expect(lyingCost(leakRuns(d.leak, n), share).mean).toBeLessThan(0.005);
    }
  });

  it("split: rows with a relative rise into the same band at both rates and after every number of passes scored", () => {
    for (const rate of RATES)
      for (const p of ["0.5", "1", "1.5"]) {
        const at = (part: Parameters<typeof splitGap>[1]) => splitGap(d, part, p, rate);
        expect(at("related").real).toBe(true);
        expect(bandOf(APART_BANDS, -at("related").mean)).toBe(correctChoice(v, missionOf("split")));
        /* Without the one puzzle that comes 225 times it is smaller, still clear and still in the band; without any sorting question it is not in it. */
        expect(at("unpuzzled").real).toBe(true);
        expect(bandOf(APART_BANDS, -at("unpuzzled").mean)).toBe(1);
        expect(-at("other").mean).toBeLessThan(0.2);
        expect(-at("all").mean).toBeLessThan(0.05);
      }
    /* The page: small, and not clear after half a pass. */
    expect(splitGap(d, "other", "0.5").real).toBe(false);
    expect(splitGap(d, "other", "1").real).toBe(true);
  });
});

describe("sift the set: what the page says", () => {
  it("every doubling of good rows helps clearly at the rate they picked, 100 to 200 only just", () => {
    for (const n of [50, 100, 200, 400, 800]) expect(verdict(step(n, 2 * n)), `${n}`).toBe("better");
    expect(step(100, 200).hi).toBeGreaterThan(-0.001);
    expect(verdict(step(200, 400, 0.003))).toBe("better");
    expect(verdict(step(400, 800, 0.003))).toBe("better");
    for (const n of [50, 100, 800]) expect(verdict(step(n, 2 * n, 0.003)), `${n}`).toBe("luck");
  });

  it("a reader who follows the advice on more rows is not led wrong by our own curve", () => {
    /* A quarter, half and all of n rows: the last step still falls, on every seed, wherever we could see that more rows went on helping. */
    for (const n of [200, 400, 800, 1600]) expect(step(n / 2, n).each.every((x) => x < 0), `${n}`).toBe(true);
    /* At the rate that lost the search, the last step would have said stop, or nothing. */
    expect(step(800, 1600, 0.003).each.some((x) => x > 0)).toBe(true);
  });

  it("no spoilt set is clearly better than its good rows alone, at either rate; at the picked one none is clearly worse", () => {
    for (const a of SPOILT) {
      expect(verdict(keepCost(d.runs, a)), `${a.kind} ${a.rows} ${a.share}`).toBe("luck");
      expect(verdict(keepCost(d.runs, a, undefined, 0.003)), `${a.kind} ${a.rows} ${a.share}`).not.toBe("better");
    }
    const cut = keepCost(d.runs, spoilt("cut", 1600, 0.5));
    expect(cut.lo > 0 && cut.each.filter((x) => x < 0).length === 1).toBe(true);
    /* By kind of question one cell goes the other way: the page says so. */
    const cells = SPOILT.flatMap((a) => ["open_qa", "classification", "brainstorming", "general_qa"].map((k) => ({ id: `${a.kind} ${a.rows} ${a.share} ${k}`, g: keepCost(d.runs, a, (r) => r.by[k][0] / r.by[k][1]) })));
    expect(cells.filter((c) => wordOf(c.g) === "better").map((c) => c.id)).toEqual(["swap 400 0.25 open_qa"]);
    expect(cells.find((c) => c.id === "swap 400 0.5 open_qa")!.g.real).toBe(true);
  });

  it("swapped answers teach the model to look at the question less, in every set", () => {
    for (const a of SPOILT.filter((x) => x.kind === "swap")) {
      const g = against(d.runs, a, sifted(a), (r) => r.wrongQuestion);
      expect(g.real && g.mean < 0, `${a.rows} ${a.share}`).toBe(true);
    }
  });

  it("copies did more harm than either kind of bad row at 200 good rows; at 50 it could be luck", () => {
    for (const k of ["swap", "cut"] as const) {
      expect(against(d.runs, COPIED[1], spoilt(k, 400, 0.5)).real).toBe(true);
      const small = against(d.runs, COPIED[0], spoilt(k, 100, 0.5));
      expect(small.mean).toBeGreaterThan(0);
      expect(small.real).toBe(false);
    }
    expect(v.small.real || v.qwen.real).toBe(false);
    expect(v.small.mean > 0 && v.qwen.mean > 0).toBe(true);
  });

  it("no half-bad set is worth more than its good half", () => {
    for (const a of HALF_BAD) expect(cleanWorth(d.runs, a) ?? 0).toBeLessThanOrEqual(a.rows / 2);
  });

  it("the lost line break costs on one token more than on all the others; the blank line costs nothing", () => {
    for (const r of RATES) {
      expect(slipCost(d, "newline", "whole", r).real).toBe(true);
      expect(slipCost(d, "newline", "first", r).mean).toBeGreaterThan(3 * slipCost(d, "newline", "rest", r).mean);
      expect(slipCost(d, "blank", "whole", r).real).toBe(false);
    }
    const c = d.chatPlaces;
    expect(placeLoss(c.newline, "rest")).toBeLessThan(placeLoss(c.same, "rest"));
    expect(placeLoss(c.open, "rest")).toBeLessThan(placeLoss(c.same, "rest"));
    for (const id of ["markers", "none"]) expect(placeLoss(c[id], "rest")).toBeGreaterThan(placeLoss(c.same, "rest"));
    expect(placeLoss(c.newline, "whole")).toBeCloseTo(loss(d.chat.newline.test), 2);
  });

  it("without the stop token nothing stops; cut-off rows make fewer answers stop", () => {
    const at = (arm: string) => stops(d.wrote.filter((w) => w.arm.startsWith(arm)));
    expect(at("nostop")).toEqual([0, 250]);
    expect(at("cut")[1]).toBe(at("clean")[1]);
    for (const s of [1, 2, 3, 4, 5]) {
      const of = (arm: string) => d.wrote.find((w) => w.arm.startsWith(arm) && w.seed === s)!.stopped;
      expect(of("cut")).toBeLessThan(of("clean"));
    }
    expect(formStops(d, "same")[1]).toBe(250);
  });

  it("the second model: bad rows clearly hurt, and half copies pick a later pass on every seed", () => {
    const at = (kind: string, rows: number) => new Map(d.qwen.filter((r) => r.kind === kind && r.rows === rows).map((r) => [r.seed, loss(r.test)]));
    for (const k of ["swap", "cut"]) {
      const g = paired(at(k, 200), at("clean", 100));
      expect(g.real && g.mean > 0, k).toBe(true);
    }
    for (const r of d.qwenLeak) expect(lyingPick(r, 0.5).passes).toBeGreaterThan(lyingPick(r, 0).passes);
  });

  it("shares and counts are what the script and the page quote", () => {
    expect(d.count.rows).toBe(15011);
    expect(d.count.whole).toBe(8);
    expect(d.count.exact).toBe(17);
    expect(d.related.dropped).toBe(d.count.by["0.8"].answersToo);
    const [lo, m, hi] = d.related.share["0.6 or passage"];
    expect(lo < m && m < hi).toBe(true);
    expect(mean(splitRuns(d).map((s) => s.related / s.held))).toBeCloseTo(v.split.share, 4);
  });
});

describe("sift the set: nothing gives an answer away", () => {
  const reel = readFileSync("src/components/machines/RowsReel.tsx", "utf8");
  it("the reel says nothing of what copies, bad rows, a slip or relatives do", () => {
    const captions = [...reel.matchAll(/caption: "([^"]+)"/g)].map((m) => m[1]).join(" ");
    expect(captions).not.toMatch(/worse|better|harm|hurt|later|leak|loss|score/i);
  });
  it("no rule or option names the measured size of a later answer", () => {
    MISSIONS.forEach((m, i) => {
      for (const later of MISSIONS.slice(i + 1)) expect(m.rule).not.toContain(later.options[correctChoice(v, missionOf(later.id))]);
    });
  });
});

describe("sift the set: the check", () => {
  it("the choice question is not answered first, as written or as shown", () => {
    const page = readFileSync("src/app/lessons/fine-tuning-data/page.tsx", "utf8");
    const from = page.slice(page.indexOf('kind: "choice"'));
    const prompt = from.match(/prompt: "([^"]+)"/)![1];
    const answer = Number(from.match(/answer: (\d)/)![1]);
    expect(answer).not.toBe(0);
    expect(dealBy([0, 1, 2], prompt).indexOf(answer)).not.toBe(0);
  });

  it("the client gets a small view", () => {
    expect(JSON.stringify(v).length).toBeLessThan(5000);
  });
});
