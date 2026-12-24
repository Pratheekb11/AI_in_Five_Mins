import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import {
  adapterSize,
  bandOf,
  BASES,
  CARD_GB,
  correctChoice,
  costOf,
  evenId,
  evenMarks,
  fresh,
  gap,
  holdBytes,
  LEFT_BANDS,
  lossOf,
  mean,
  MISSIONS,
  nearestMark,
  newScene,
  nextMission,
  NF4,
  optionsOf,
  paired,
  pick,
  pickedRight,
  PLAIN,
  pointsOf,
  type QuantData,
  RANK,
  REST_BANDS,
  restOf,
  type Rounded,
  RULERS,
  rulerView,
  runOf,
  scored,
  stopRow,
  TIMES_BANDS,
  timesOf,
  total,
  tuneBytes,
  tuneRows,
  tuneRuns,
  versus,
  type Way,
  wayGap,
  wayRows,
  waysOf,
  type Which,
  WIDTHS,
  worthOf,
} from "./pickTheRuler";

/* Only the shipped data is read here. What needs the raw runs or the models is checked in the build scripts. */
const d: QuantData = JSON.parse(readFileSync("public/data/quant.json", "utf8"));
const v = rulerView(d);
const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
const BOTH: Which[] = ["distil", "qwen"];
const big = (name: string) => d.big.find((b) => b.name === name)!;
const cost = (w: Which, id: string) => costOf(d, w, id);
const row = (b: string) => tuneRows(d).find((r) => r.base === b)!;

describe("pick the ruler: rules", () => {
  it("has four missions, each with different options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["fit", "ruler", "bits", "tune"]);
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
    expect(pick(v, s, (right + 1) % 4)).toBe(s);
    const wrong = pick(v, newScene(), (right + 1) % 4);
    expect(pointsOf(wrong)).toBe(0);
    expect(nextMission(wrong).mission).toBe(1);
  });

  it("refuses out-of-range picks and moving on before a pick", () => {
    for (const bad of [-1, 4, 1.5]) expect(pick(v, newScene(), bad)).toEqual(newScene());
    expect(nextMission(newScene())).toEqual(newScene());
  });

  it("finishes after the fourth mission with up to 400 points", () => {
    let s = newScene();
    for (let i = 0; i < MISSIONS.length; i++) s = nextMission(pick(v, s, correctChoice(v, s.mission)));
    expect(s.done).toBe(true);
    expect(pointsOf(s)).toBe(400);
    expect(nextMission(s)).toBe(s);
  });

  it("the bands touch, do not overlap, and cover everything", () => {
    for (const bands of [REST_BANDS, TIMES_BANDS, LEFT_BANDS]) {
      for (let i = 1; i < bands.length; i++) expect(bands[i][0]).toBe(bands[i - 1][1]);
      for (let x = -1; x <= 10; x += 0.05) expect(bandOf(bands, x)).toBeGreaterThanOrEqual(0);
    }
  });

  it("the right options follow the data, not a fixed answer", () => {
    const p = structuredClone(v);
    p.big.bars[8].tables = 20;
    p.distil.group4 = p.distil.table4 - 0.1;
    expect(correctChoice(p, missionOf("fit"))).toBe(1);
    expect(correctChoice(p, missionOf("ruler"))).toBe(2);
    p.tune.rows.find((r) => r.base === "even3")!.after.mean = 0.001;
    expect(correctChoice(p, missionOf("tune"))).toBe(0);
  });

  it("the right option moves about: never twice running in one place, and every place of three is right once", () => {
    const at = MISSIONS.map((_, i) => correctChoice(v, i));
    for (let i = 1; i < at.length; i++) expect(at[i], `mission ${i + 1}`).not.toBe(at[i - 1]);
    expect(new Set(at).size).toBe(3);
  });

  it("the right option is never the longest by much", () => {
    MISSIONS.forEach((_, i) => {
      const o = optionsOf(i).map((x) => x.length);
      const right = o[correctChoice(v, i)];
      expect(right - Math.max(...o.filter((_, k) => k !== correctChoice(v, i)))).toBeLessThanOrEqual(8);
    });
  });

  it("questions state the settings their answers depend on", () => {
    expect(MISSIONS[missionOf("fit")].goal(v)).toMatch(/72\.7 billion.*graphics card.*48 GB.*Only the tables in its blocks.*16 bits/);
    expect(MISSIONS[missionOf("ruler")].goal(v)).toMatch(/4 bits, one ruler for each whole table, reaching its furthest weight.*every 64 weights.*still 4 bits/);
    expect(MISSIONS[missionOf("bits")].goal(v)).toMatch(/ruler for every 64 weights.*3 bits, 8 marks a ruler, same groups/);
    expect(MISSIONS[missionOf("tune")].goal(v)).toMatch(/3-bit model.*rank 8.*up to 5 passes.*unseen recipes/);
  });

  it("no answer turns up before its question, in the text the game and the reel show", () => {
    const reel = readFileSync("src/components/machines/RulerReel.tsx", "utf8");
    expect(reel).not.toMatch(/v\.(distil|qwen|tune|big)\b/);
    const seen = (i: number) => MISSIONS.slice(0, i + 1).map((m, k) => m.goal(v) + (k < i ? m.rule : "")).join(" ");
    expect(seen(0)).not.toMatch(/44\.5|4 bits/);
    expect(seen(missionOf("ruler"))).not.toContain(v.distil.group4.toFixed(2));
    expect(seen(missionOf("bits"))).not.toMatch(/costs more|below 4|tun(e|ing)/i);
    expect(seen(missionOf("tune"))).not.toMatch(/version you will run|repair/i);
  });
});

describe("pick the ruler: the arithmetic", () => {
  it("draws the marks the runs used", () => {
    const m = evenMarks(4, 0.8);
    expect(m).toHaveLength(16);
    expect(m.map((x) => Math.round(x * 10))).toEqual([-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
    /* the first exercise */
    expect([0.8, -0.3, 0.06, -0.12].map((x) => +m[nearestMark(x, m)].toFixed(3))).toEqual([0.8, -0.3, 0.1, -0.1]);
    const far = evenMarks(4, 8);
    expect([-0.3, 0.06, -0.12].map((x) => Math.abs(far[nearestMark(x, far)]))).toEqual([0, 0, 0]);
    expect(NF4).toHaveLength(16);
    expect([...NF4].sort((a, b) => a - b)).toEqual(NF4);
    /* closer together near zero */
    expect(NF4[8] - NF4[7]).toBeLessThan((NF4[15] - NF4[14]) / 3);
  });

  it("a paired interval, by hand", () => {
    const a = Array.from({ length: 24 }, (_, i) => (i % 2 ? 1 : 3));
    const g = gap(a, Array(24).fill(0));
    expect(g.mean).toBe(2);
    expect(g.hi - g.mean).toBeCloseTo((2.06866 * Math.sqrt(24 / 23)) / Math.sqrt(24), 6);
    expect(g.real).toBe(true);
  });

  it("weights and bytes of the two big models", () => {
    for (const b of d.big) {
      expect(2 * b.params).toBe(b.bytes);
      expect(b.inBlocks + 2 * b.words + b.small).toBe(b.params);
      expect(b.inBlocks % 64).toBe(0);
    }
    const [q7, q72] = [big("Qwen2.5-7B"), big("Qwen2.5-72B")];
    expect(total(holdBytes(q7, 16))).toBe(q7.bytes);
    expect(total(holdBytes(q7, 4)) / 1e9).toBeCloseTo(5.85, 2);
    expect(total(holdBytes(q72, 8)) / 1e9).toBeCloseTo(75.23, 2);
    expect(total(holdBytes(q72, 4)) / 1e9).toBeCloseTo(44.48, 2);
    expect(adapterSize(q7, RANK)).toBe(20185088);
    /* chapter 16's sum for LoRA on 16-bit weights */
    expect(tuneBytes(q7, 16, RANK) / 1e9).toBeCloseTo(15.55, 1);
    /* 4.5 and 4.127 bits a weight */
    const bits = (w: 4 | "4dq") => { const b = holdBytes(q7, w); return (8 * (b.tables + b.rulers)) / q7.inBlocks; };
    expect(bits(4)).toBe(4.5);
    expect(bits("4dq")).toBeCloseTo(4 + 8 / 64 + 32 / (64 * 256), 6);
  });

  it("mission 1: only 4 bits fits the card, with and without room for the rulers, and 8 is far off", () => {
    const q = big("Qwen2.5-72B");
    expect(total(holdBytes(q, 4)) / 1e9).toBeLessThan(CARD_GB);
    expect(total(holdBytes(q, 8)) / 1e9).toBeGreaterThan(CARD_GB * 1.5);
  });

  it("the arithmetic is what a file and the real library hold", () => {
    expect(d.pack.bytes).toBe(d.pack.weights / 2 + (4 * d.pack.weights) / 64);
    for (const w of BOTH) {
      expect(d[w].bnb.plain.weights).toBe(d[w].inBlocks);
      expect(d[w].bnb.plain.bytes).toBe(d[w].inBlocks / 2 + d[w].inBlocks / 16);
      expect(d[w].bnb.codes).toBe(d[w].inBlocks);
    }
  });
});

describe("pick the ruler: the data says what the copy says", () => {
  it("holds 96 paired losses for every run", () => {
    for (const w of BOTH) for (const r of Object.values(d[w].runs)) expect(r.loss).toHaveLength(d.text.names.length * d.text.each);
  });

  it("mission 2: with small groups under a tenth of the rise is left, on both models, on every text, for even marks and NF4, and next to a ruler cut short", () => {
    expect(correctChoice(v, missionOf("ruler"))).toBe(0);
    for (const w of BOTH) {
      expect(restOf(v[w])).toBeLessThan(0.05);
      const left = (a: string, b: string, i: number) => {
        const part = (id: string) => mean(runOf(d, w, id).loss.slice(i * d.text.each, (i + 1) * d.text.each));
        return (part(a) - part("base")) / (part(b) - part("base"));
      };
      for (let i = 0; i < d.text.names.length; i++) for (const [a, b] of [["even4-64", "even4-table"], ["nf4-64", "nf4-table"], ["even4-64", "clip4-table"]]) expect(left(a, b, i), `${w} ${a} ${i}`).toBeLessThan(0.1);
    }
  });

  it("mission 3: 3 bits cost over three times what 4 do, on both models and every text, with a ruler a row as well", () => {
    expect(correctChoice(v, missionOf("bits"))).toBe(2);
    for (const w of BOTH)
      for (const r of ["64", "row"])
        for (let i = 0; i < d.text.names.length; i++) {
          const part = (id: string) => mean(runOf(d, w, id).loss.slice(i * d.text.each, (i + 1) * d.text.each));
          expect((part(`even3-${r}`) - part("base")) / (part(`even4-${r}`) - part("base")), `${w} ${r} ${i}`).toBeGreaterThan(3);
        }
    expect(timesOf(v.distil)).toBeGreaterThan(4);
  });

  it("mission 4: part of the 3-bit gap is left on every seed, and at every rate tried", () => {
    expect(correctChoice(v, missionOf("tune"))).toBe(1);
    const e = row("even3");
    const n = row("none");
    e.test.forEach((x, i) => expect(bandOf(LEFT_BANDS, (x - n.test[i]) / (e.start - n.start))).toBe(1));
    expect(e.behind.real).toBe(true);
    for (const rate of [0.001, 0.003, 0.01]) {
      const at = (b: "none" | "even3") => stopRow(tuneRuns(d, b, rate)[0])[2];
      expect(bandOf(LEFT_BANDS, (at("even3") - at("none")) / (e.start - n.start)), String(rate)).toBe(1);
    }
  });

  it("each bit taken away costs more than the last, with a ruler for every 64", () => {
    for (const w of BOTH) {
      const c = WIDTHS.map((b) => cost(w, evenId(b, 64)).mean);
      expect(Math.abs(c[0])).toBeLessThanOrEqual(0.0012);
      for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThan(c[i - 1]);
      const err = WIDTHS.map((b) => runOf(d, w, evenId(b, 64)).err);
      expect(err[3] / err[2]).toBeCloseTo(2, 1);
      expect(err[4] / err[3]).toBeCloseTo(2, 1);
      expect(c[3] / c[2]).toBeGreaterThan(4);
      for (const r of RULERS) for (const b of WIDTHS) expect(d[w].runs[evenId(b, r)]).toBeDefined();
    }
  });

  it("NF4 against the library's other choice, FP4: less on both models and on every text", () => {
    for (const w of BOTH) {
      const x = versus(d, w, "nf4-64", "fp4-64");
      for (const g of [x.all, ...x.texts]) expect(g.real && g.mean < 0, w).toBe(true);
    }
  });

  it("NF4 against evenly spaced marks: less over all the text at every grouping, but not on every text", () => {
    const clear = (w: Which, g: string | number) => versus(d, w, `nf4-${g}`, `even4-${g}`).texts.filter((t) => t.real && t.mean < 0).map((t) => t.name);
    for (const w of BOTH) {
      for (const g of ["row", 32, 64, 128, 256]) if (d[w].runs[`nf4-${g}`] && d[w].runs[`even4-${g}`]) expect(versus(d, w, `nf4-${g}`, `even4-${g}`).all, `${w} ${g}`).toMatchObject({ real: true });
      for (const other of ["minmax-64", "sym-64"]) expect(versus(d, w, "nf4-64", other).all.real, `${w} ${other}`).toBe(true);
    }
    expect(clear("distil", 64)).toHaveLength(4);
    /* the page says so: not on Dolly with 64, and on one text of four with 32 */
    expect(clear("qwen", 64)).toEqual(["alice", "recipes", "coyote"]);
    expect(clear("qwen", 32)).toHaveLength(1);
  });

  it("8 bits is close to free with a ruler a row as well, and the row column rises with every bit taken away", () => {
    for (const w of BOTH) {
      expect(Math.abs(cost(w, "even8-row").mean)).toBeLessThan(0.005);
      const c = WIDTHS.map((b) => cost(w, evenId(b, "row")).mean);
      for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThan(c[i - 1]);
    }
    const t = WIDTHS.map((b) => cost("distil", evenId(b, "table")).mean);
    expect(t.some((x, i) => i > 0 && x < t[i - 1])).toBe(true);
    /* smaller groups, on both models */
    for (const w of BOTH) expect(cost(w, "even4-32").mean < cost(w, "even4-64").mean && cost(w, "even4-64").mean < cost(w, "even4-128").mean).toBe(true);
  });

  it("the cost depends on the text, and Dolly pays least where the page says so", () => {
    for (const [w, id] of [["distil", "even3-64"], ["qwen", "even4-64"]] as [Which, string][]) {
      const t = versus(d, w, id, "base").texts;
      expect(t.reduce((a, b) => (b.mean < a.mean ? b : a)).name).toBe("dolly");
      expect(Math.max(...t.map((x) => x.mean))).toBeGreaterThan(cost(w, id).hi);
    }
  });

  it("what depends on the model: bits against rulers, a ruler cut short, and the word table", () => {
    const flips = (a: string, b: string) => BOTH.map((w) => versus(d, w, a, b).all).map((x) => (x.real ? Math.sign(x.mean) : 0));
    expect(flips("even4-64", "even8-table")).toEqual([-1, 1]);
    expect(flips("clip8-table", "even8-table")).toEqual([-1, 1]);
    /* the smaller error, and the worse model */
    expect(runOf(d, "qwen", "clip8-table").err).toBeLessThan(0.6 * runOf(d, "qwen", "even8-table").err);
    const words = (w: Which) => versus(d, w, "even4-64+words", "even4-64").all.mean;
    expect(words("distil")).toBeGreaterThan(1);
    expect(words("qwen")).toBeLessThan(0.1);
    expect(words("qwen")).toBeGreaterThan(0);
  });

  it("giving the cut weights back repairs Qwen", () => {
    const [cut, kept] = ["clip8-table", "clipkeep8-table"].map((id) => cost("qwen", id).mean);
    expect(kept).toBeLessThan(0.05 * cut);
    expect(runOf(d, "qwen", "clipkeep8-table").kept!).toBeGreaterThan(0);
  });

  it("broken models lose to an even guess, or nearly", () => {
    expect(lossOf(d, "qwen", "even4-table")).toBeGreaterThan(lossOf(d, "qwen", "even2-table"));
    for (const b of [4, 3, 2]) expect(lossOf(d, "qwen", evenId(b, "table"))).toBeGreaterThan(Math.log(151936));
  });

  it("the library: its marks are ours, it leaves the output table alone, and its loss is our NF4's", () => {
    for (const w of BOTH) {
      expect(d[w].bnb.codesDiffer).toBeLessThan(d[w].bnb.codes * 1e-5);
      expect(d[w].bnb.plain.head).toBe("Linear");
      expect(Math.abs(mean(d[w].bnb.plain.loss) - lossOf(d, w, "nf4-64"))).toBeLessThan(0.005);
    }
  });

  it("tuning: rates searched alike and none picked at an end, the same seeds paired", () => {
    for (const b of BASES) {
      const rates = [...new Set(d.tune.runs.filter((r) => r.base === b).map((r) => r.rate))].sort((x, y) => x - y);
      expect(rates).toEqual([0.001, 0.003, 0.01]);
      expect(d.tune.picks[b]).toBe(0.003);
      expect(tuneRuns(d, b).map((r) => r.seed)).toEqual(b === "even3" ? [1, 2, 3] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    }
    /* every way, for every seed that has the adapter it needs */
    for (const b of ["nf4", "even3"] as Rounded[]) {
      const seeds = tuneRuns(d, b).map((r) => r.seed);
      for (const way of Object.values(waysOf(b))) expect([...scored(d, way).keys()], way).toEqual(way.startsWith("plain") ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : seeds);
      expect(wayRows(d, b)).toHaveLength(6);
    }
  });

  it("a paired comparison keeps to shared seeds, and calls luck what does not point one way", () => {
    const a = new Map([[1, 3], [2, 5], [3, 4], [9, 100]]);
    const b = new Map([[1, 1], [2, 2], [3, 2]]);
    expect(paired(a, b)).toMatchObject({ seeds: [1, 2, 3], each: [2, 3, 2], real: true });
    const ten = new Map(Array.from({ length: 10 }, (_, i) => [i, i ? 1 + i / 100 : -0.01]));
    const g = paired(ten, new Map([...ten.keys()].map((k) => [k, 0])));
    expect(g.lo).toBeGreaterThan(0);
    expect(g.real).toBe(false);
  });

  it("4 bits: the five fresh seeds alone put the tuned rounded base behind, every one of them, and it is they that the page and the game show", () => {
    const f = row("nf4");
    expect(f.behind.seeds).toEqual([6, 7, 8, 9, 10]);
    expect(f.behind.real).toBe(true);
    expect(f.behind.mean).toBeGreaterThan(0);
    expect(v.tune.rows.find((r) => r.base === "nf4")!.after.mean).toBeCloseTo(f.behind.mean, 4);
    /* tuning did not visibly close the gap: what it was before is inside the interval, or near it */
    expect(Math.abs(f.behind.mean - (f.start - row("none").start))).toBeLessThan(0.02);
    for (const rate of [0.001, 0.003, 0.01]) expect(stopRow(tuneRuns(d, "nf4", rate)[0])[2]).toBeGreaterThan(stopRow(tuneRuns(d, "none", rate)[0])[2]);
  });

  it("3 bits: training on the rounded base wins back most of what an adapter trained elsewhere loses there, on every seed and at every rate", () => {
    const w = worthOf(d, "even3");
    expect(w.seeds).toEqual([1, 2, 3]);
    expect(w.real).toBe(true);
    expect(w.lo).toBeGreaterThan(0.05);
    expect(w.mean / v.tune.elsewhere).toBeGreaterThan(0.5);
    expect(v.tune.elsewhere).toBeCloseTo(mean(row("even3").behind.seeds.map((s) => scored(d, waysOf("even3").plainBeside).get(s)! - scored(d, PLAIN).get(s)!)), 3);
    for (const rate of [0.001, 0.01]) {
      const at = (trained: string) => d.tune.mergeRates.find((x) => x.runs === "even3" && x.trained === trained && x.rate === rate)!.test;
      expect(at("none") - at("even3"), String(rate)).toBeGreaterThan(0.05);
    }
    /* merged first and rounded after, the same story */
    expect(wayGap(d, "even3", "plainThrough", "beside")).toMatchObject({ real: true });
  });

  it("4 bits: the same gain is small, only just outside luck on the fresh seeds, not on every seed of ten nor at every rate", () => {
    const w = worthOf(d, "nf4", fresh);
    expect(w.seeds).toEqual([6, 7, 8, 9, 10]);
    expect(w.real).toBe(true);
    expect(w.lo).toBeGreaterThan(0);
    expect(w.lo).toBeLessThan(0.005);
    const all = worthOf(d, "nf4");
    expect(all.lo).toBeGreaterThan(0);
    expect(all.each.filter((x) => x > 0)).toHaveLength(8);
    expect(all.mean).toBeLessThan(0.2 * worthOf(d, "even3").mean);
    const at = (trained: string, rate: number) => d.tune.mergeRates.find((x) => x.runs === "nf4" && x.trained === trained && x.rate === rate)!.test;
    expect(at("none", 0.001)).toBeGreaterThan(at("nf4", 0.001));
    expect(at("none", 0.01)).toBeLessThan(at("nf4", 0.01));
  });

  it("the other direction: run unrounded, an adapter trained on a rounded base is behind one trained on the unrounded model", () => {
    for (const b of ["nf4", "even3"] as Rounded[]) {
      const g = paired(scored(d, waysOf(b).unrounded), scored(d, PLAIN));
      expect(g.real && g.mean > 0, b).toBe(true);
    }
  });

  it("merging into the rounded weights and rounding again loses recipes and brings Alice back, on every seed at both widths, and most of the tuning at 3 bits", () => {
    for (const b of ["nf4", "even3"] as Rounded[]) {
      const g = wayGap(d, b, "again", "beside");
      expect(g.real && g.mean > 0, b).toBe(true);
      const alice = (w: Way) => scored(d, waysOf(b)[w], "alice");
      /* one rounding, of the adapter added to the unrounded weights, costs less than two */
      expect(wayGap(d, b, "through", "beside")).toMatchObject({ real: true });
      expect(wayGap(d, b, "again", "through")).toMatchObject({ real: true });
      expect(wayGap(d, b, "again", "through").mean).toBeGreaterThan(0);
      for (const [seed, x] of alice("again")) expect(x, `${b} ${seed}`).toBeLessThan(alice("beside").get(seed)!);
    }
    const e = row("even3");
    expect(wayGap(d, "even3", "again", "beside").mean / (e.start - mean(e.test))).toBeGreaterThan(0.5);
    for (const x of d.tune.still) expect(x.sameMark).toBeGreaterThan(0.9);
  });

  it("the page does not say what the data refuses", () => {
    const page = readFileSync("src/app/lessons/quantisation-and-qlora/page.tsx", "utf8");
    expect(page).not.toMatch(/no gain in quality|bought us memory|What QLoRA saved is memory/);
    expect(page).toMatch(/Tune on the version you will run/);
  });

  it("on the word table NF4 has the smaller error and the worse model", () => {
    const t = d.distil.tables.find((x) => x.name === "words")!;
    expect(t.err.nf4).toBeLessThan(t.err["64"]);
    expect(versus(d, "distil", "nf4-64+words", "even4-64+words").all.mean).toBeGreaterThan(1);
    for (const id of ["even4-row", "even4-32", "even4-64", "nf4-64"]) expect(versus(d, "distil", `${id}+words`, id).all.mean, id).toBeGreaterThan(5 * versus(d, "qwen", `${id}+words`, id).all.mean);
  });

  it("the check in 32-bit sums gives the same cost", () => {
    expect(gap(d.qwen32.group4, d.qwen32.base).mean).toBeCloseTo(cost("qwen", "even4-64").mean, 2);
  });

  it("the quiz's right answer is not shown first", () => {
    const page = readFileSync("src/app/lessons/quantisation-and-qlora/page.tsx", "utf8");
    const prompt = page.match(/kind: "choice",\n\s+prompt: "([^"]+)"/)![1];
    const answer = Number(page.match(/answer: (\d)/)![1]);
    expect(answer).not.toBe(0);
    expect(dealBy([0, 1, 2], prompt).indexOf(answer)).not.toBe(0);
  });

  it("the client gets a small view", () => {
    expect(JSON.stringify(v).length).toBeLessThan(8000);
  });
});
