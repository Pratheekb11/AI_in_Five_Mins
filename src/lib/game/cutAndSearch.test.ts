import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { mcnemar } from "./keepOrClear";
import {
  against,
  answerGap,
  atBudget,
  budgetGap,
  correctChoice,
  CUTS,
  foundAt,
  keepOf,
  marksAt,
  MISSIONS,
  newScene,
  nextMission,
  optionsOf,
  pick,
  pickedRight,
  pointsOf,
  type RetrievalData,
  rightOf,
  searchView,
  wrongSplit,
} from "./cutAndSearch";

/* Only the shipped data is read here. What needs the raw runs is checked in the build script. */
const d: RetrievalData = JSON.parse(readFileSync("public/data/retrieval.json", "utf8"));
const v = searchView(d);

describe("cut and search: rules", () => {
  it("has four missions, each with three options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["size", "search", "wrong", "reorder"]);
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
    expect(pointsOf(s)).toBe(100);
  });

  it("refuses out-of-range picks and moving on before a pick", () => {
    const s = newScene();
    expect(pick(v, s, -1)).toBe(s);
    expect(pick(v, s, 3)).toBe(s);
    expect(nextMission(s)).toBe(s);
  });

  it("finishes after the fourth mission with up to 400 points", () => {
    let s = newScene();
    for (let i = 0; i < 4; i++) s = nextMission(pick(v, s, correctChoice(v, i)));
    expect(s.done).toBe(true);
    expect(pointsOf(s)).toBe(400);
    expect(nextMission(s)).toBe(s);
  });

  it("the right options follow the data, and where Wikipedia and the book part there is none", () => {
    expect(correctChoice({ ...v, sizeWin: [v.sizeWin[0], v.sizeWin[0] === "w32" ? "w512" : "w32", true] }, 0)).toBe(-1);
    expect(correctChoice({ ...v, sizeWin: [v.sizeWin[0], v.sizeWin[1], false] }, 0)).toBe(-1);
    expect(correctChoice({ ...v, kwMinusMeaning: { ...v.kwMinusMeaning, real: false } }, 1)).toBe(optionsOf(1).indexOf("About the same"));
    expect(correctChoice({ ...v, reordered: { ...v.reordered, gap: { ...v.reordered.gap, real: false } } }, 3)).toBe(optionsOf(3).indexOf("About as often"));
    const flip = { ...v.searches[0], b: v.searches[1].b - 1 };
    expect(correctChoice({ ...v, searches: [flip, v.searches[1], v.searches[2]] }, 1)).toBe(-1);
    expect(correctChoice({ ...v, wrong: { ...v.wrong, notFound: 100, missed: 10, again: { notFound: 10, missed: 100 } } }, 2)).toBe(-1);
    expect(correctChoice({ ...v, wrong: { ...v.wrong, notFound: 50, missed: 55, again: { notFound: 52, missed: 48 } } }, 2)).toBe(optionsOf(2).indexOf("About half each"));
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
    MISSIONS.forEach((m, i) => {
      MISSIONS.slice(i + 1).forEach((later, j) => expect(m.rule).not.toContain(later.options[correctChoice(v, i + 1 + j)]));
    });
  });
});

describe("cut and search: the sums", () => {
  it("found at k counts ranks 1 to k, and 0 is never found", () => {
    expect(foundAt([0, 1, 2, 5, 100], 2)).toBe(2);
    expect(foundAt([0, 0], 100)).toBe(0);
    expect(marksAt([3, 0, 1], 2).marks).toBe("001");
    expect(keepOf("w32")).toBe(16);
    expect(keepOf("w512")).toBe(1);
    expect(keepOf("o128")).toBe(4);
  });

  it("wrong answers split into not found and found but missed, and right ones are counted once", () => {
    const s = wrongSplit({ marks: "1100", ruled: "1100", found: "1010", wide: "1100", tokens: 0, words: 0 });
    expect(s).toEqual({ right: 2, rightFound: 1, notFound: 1, missed: 1 });
  });

  it("a gap is zero for one search against itself, and turns over with the arms", () => {
    expect(budgetGap(d, "A", ["w128", "both"], ["w128", "both"])).toMatchObject({ mean: 0, real: false });
    const [x, y] = [budgetGap(d, "A", ["w128", "keywords"], ["w128", "meaning"]), budgetGap(d, "A", ["w128", "meaning"], ["w128", "keywords"])];
    expect(x.mean).toBeCloseTo(-y.mean, 10);
  });
});

describe("cut and search: the data", () => {
  it("every search has one rank for every question, at every cutting", () => {
    for (const c of ["A", "B"] as const)
      for (const cut of CUTS)
        for (const s of ["keywords", "meaning", "both"] as const) {
          expect(d.ranks[c][cut][s]!.length).toBe(d.corpora[c].questions);
          expect(foundAt(d.ranks[c][cut][s]!, 100)).toBeLessThanOrEqual(d.corpora[c].questions - d.cuts[c][cut].split);
        }
  });

  it("overlap leaves no answer cut by a border", () => {
    expect(d.cuts.A.o128.split).toBe(0);
    expect(d.cuts.B.o128.split).toBe(0);
    expect(d.cuts.A.w32.split).toBeGreaterThan(d.cuts.A.w128.split);
  });

  it("the meaning model reads at most 256 word pieces: nearly every piece of 256 words is longer, almost none of 128", () => {
    expect(d.cuts.A.w256.long / d.cuts.A.w256.pieces).toBeGreaterThan(0.9);
    expect(d.cuts.A.w128.long / d.cuts.A.w128.pieces).toBeLessThan(0.01);
    /* and meaning search falls as the pieces grow past what it reads */
    expect(atBudget(d, "A", "w512", "meaning")).toBeLessThan(atBudget(d, "A", "w256", "meaning"));
    expect(atBudget(d, "A", "w256", "meaning")).toBeLessThan(atBudget(d, "A", "w128", "meaning"));
  });

  it("answers: a perfect search beats none by far, and every setting was asked the same 300 questions", () => {
    for (const a of Object.values(d.answers)) {
      expect(a.marks.length).toBe(d.answered);
      expect(a.found.length).toBe(d.answered);
    }
    expect(answerGap(d, "gold", "none")).toMatchObject({ real: true });
    expect(rightOf(d.answers.gold)).toBeGreaterThan(rightOf(d.answers["reorder-w128"]));
  });

  it("what the answers found agrees with the ranks of the same search", () => {
    const k = keepOf("w128");
    const r = d.ranks.A.w128.reorder!.slice(0, d.answered);
    expect([...d.answers["reorder-w128"].found].map((f) => f === "1")).toEqual(r.map((x) => x > 0 && x <= k));
  });
});

describe("cut and search: what the copy claims", () => {
  const k = keepOf("w128");
  it("64 words did best on Wikipedia, clearly ahead of 32 and 512, and only just ahead of 128; on the book 128 did best", () => {
    const sizes = ["w32", "w64", "w128", "w256", "w512"] as const;
    const best = (c: "A" | "B") => sizes.reduce((x, y) => (atBudget(d, c, y, "both") > atBudget(d, c, x, "both") ? y : x));
    expect(best("A")).toBe("w64");
    expect(best("B")).toBe("w128");
    for (const o of ["w32", "w512"] as const) expect(budgetGap(d, "A", ["w64", "both"], [o, "both"]).real).toBe(true);
    expect(budgetGap(d, "A", ["w64", "both"], ["w128", "both"]).mean).toBeLessThan(0.04);
  });
  it("overlap by half is clearly ahead of plain windows of 128; whole sentences could be luck and held fewer words", () => {
    expect(budgetGap(d, "A", ["o128", "both"], ["w128", "both"])).toMatchObject({ real: true });
    expect(budgetGap(d, "A", ["s128", "both"], ["w128", "both"]).real).toBe(false);
    expect(d.meanWords.s128).toBeLessThan(128);
  });
  it("keywords beat meaning as written; both against keywords could be luck; a second meaning model is no different", () => {
    expect(budgetGap(d, "A", ["w128", "keywords"], ["w128", "meaning"])).toMatchObject({ real: true });
    expect(budgetGap(d, "A", ["w128", "both"], ["w128", "keywords"]).real).toBe(false);
    expect(budgetGap(d, "A", ["w128", "meaning2"], ["w128", "meaning"]).real).toBe(false);
  });
  it("in other words, keywords and meaning came out level, and every search lost finds", () => {
    const rw = d.reworded!;
    expect(against(marksAt(rw.ranks.keywords, k), marksAt(rw.ranks.meaning, k)).real).toBe(false);
    expect(Math.abs(foundAt(rw.ranks.keywords, k) - foundAt(rw.ranks.meaning, k))).toBeLessThan(10);
    for (const s of ["keywords", "meaning", "both", "reorder"] as const) expect(foundAt(rw.ranks[s], k)).toBeLessThan(foundAt(d.ranks.A.w128[s]!.slice(0, rw.ranks[s].length), k));
  });
  it("reordering finds clearly more, but its gain in answers could be luck, by either count", () => {
    expect(budgetGap(d, "A", ["w128", "reorder"], ["w128", "both"])).toMatchObject({ real: true });
    expect(answerGap(d, "reorder-w128", "both-w128").real).toBe(false);
    expect(against({ marks: d.answers["reorder-w128"].wide, tokens: 0 }, { marks: d.answers["both-w128"].wide, tokens: 0 }).real).toBe(false);
  });
  it("every answer comparison on the page points the same way by both counts", () => {
    const pairs = [["reorder-w128", "none"], ["gold", "reorder-w128"], ["both-w128", "both-w512"], ["reorder-w128", "both-w128"], ["gold", "crowd"]] as const;
    for (const [a, b] of pairs) {
      const strict = answerGap(d, a, b).mean;
      const wide = against({ marks: d.answers[a].wide, tokens: 0 }, { marks: d.answers[b].wide, tokens: 0 }).mean;
      expect(Math.sign(strict)).toBe(Math.sign(wide));
    }
  });
  it("most wrong answers had the passage in front of the model, with either search", () => {
    for (const s of ["both-w128", "reorder-w128"] as const) {
      const w = wrongSplit(d.answers[s]);
      expect(w.missed).toBeGreaterThan(2 * w.notFound);
    }
  });
  it("three other pieces beside the right paragraph clearly cost answers", () => {
    expect(answerGap(d, "gold", "crowd")).toMatchObject({ real: true });
    expect(d.answers.crowd.place).toMatch(/^[0-3]{300}$/);
  });
  it("exercise 1's worked answer: 14 against 4 is below one in twenty, 12 against 4 is not", () => {
    expect(mcnemar(14, 4)).toBeLessThan(0.05);
    expect(mcnemar(14, 4)).toBeCloseTo(0.031, 3);
    expect(mcnemar(12, 4)).toBeGreaterThan(0.05);
    expect(mcnemar(12, 4)).toBeCloseTo(0.077, 3);
  });
  it("exercise 3's fusion sums", () => {
    expect(1 / 62 + 1 / 100).toBeCloseTo(0.0261, 4);
    expect(2 / 69).toBeCloseTo(0.029, 4);
  });
  it("meaning search falls with where the answer stands in a piece of 512 words; keyword search does not", () => {
    const q = (s: "keywords" | "meaning", part: number) => {
      const idx = [...d.quarter.A].map((x, i) => (Number(x) === part ? i : -1)).filter((i) => i >= 0);
      return idx.filter((i) => d.ranks.A.w512[s]![i] === 1).length / idx.length;
    };
    expect(q("meaning", 0)).toBeGreaterThan(2 * q("meaning", 3));
    expect(q("keywords", 3)).toBeGreaterThan(0.5);
  });
});

describe("cut and search: the copy", () => {
  it("the curriculum card does not give a mission away either", () => {
    expect(getLesson("retrieval")!.nugget).not.toMatch(/keyword|BM25|64|128|missed by the model/i);
  });
  const page = readFileSync("src/app/lessons/retrieval/page.tsx", "utf8");
  const reel = readFileSync("src/components/machines/RetrievalReel.tsx", "utf8");
  it("the reel does not say which size, which search or whether reordering pays", () => {
    const captions = [...reel.matchAll(/caption: "([^"]+)"/g)].map((m) => m[1]).join(" ");
    expect(captions.length).toBeGreaterThan(200);
    expect(captions).not.toMatch(/better|worse|best|more often|finds more|wins|\d+ (?:of|%)/i);
  });
  it("the standfirst does not give a mission away", () => {
    expect(getLesson("retrieval")!.standfirst).not.toMatch(/keyword|BM25|128|missed/i);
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
