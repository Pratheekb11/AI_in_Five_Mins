/**
 * Cut and Search: chapter 21's game and its numbers. How big the pieces are,
 * which search finds them, whether a second model's reordering pays, and where
 * wrong answers come from (data/scripts/retrieval.py, gathered by
 * data/scripts/build-retrieval.mjs).
 *
 * The page reads every rank (public/data/retrieval.json) on the server and
 * hands the game a small view (searchView). Every number shown is worked out here.
 */

import { type Arm, against, hits, type Versus } from "./keepOrClear";
import { fmt } from "./packTheWindow";

export { against, type Arm, fmt, hits, type Versus };

export const CUTS = ["w32", "w64", "w128", "w256", "w512", "o128", "s128"] as const;
export type Cut = (typeof CUTS)[number];
export type Search = "keywords" | "meaning" | "both" | "reorder" | "meaning2";
export type CorpusId = "A" | "B";
export type CutInfo = { pieces: number; split: number; long: number; seconds: { keywords: number; meaning: number }; ms: { keywords: number; meaning: number }; rerankMs?: number };
export type Answers = { marks: string; ruled: string; found: string; wide: string; tokens: number; words: number; /** crowd only: where the right paragraph stood, 0 to 3 */ place?: string };
export type Setting = "none" | "gold" | "keywords-w128" | "meaning-w128" | "both-w128" | "reorder-w128" | "both-w32" | "both-w512" | "crowd";
export type RetrievalData = {
  budget: number;
  depth: number;
  rerankDepth: number;
  answered: number;
  models: Record<"meaning" | "meaning2" | "reorder" | "answers" | "reword", string>;
  corpora: { A: { docs: number; words: number; questions: number }; B: { docs: number; words: number; questions: number; title: string } };
  cuts: Record<CorpusId, Record<Cut, CutInfo>>;
  /** For every question, the place of the first piece that holds its evidence; 0 if not in the first 100. */
  ranks: Record<CorpusId, Record<Cut, Partial<Record<Search, number[]>>>>;
  /** Words in each question's evidence. */
  spans: Record<CorpusId, number[]>;
  quarter: { A: string };
  meanWords: Record<Cut, number>;
  answers: Record<Setting, Answers>;
  examples: ({ q: string; accepted: string[]; i: number } & Record<Setting, string>)[];
  nearMiss: { said: string; accepted: string };
  reworded: { ranks: Record<"keywords" | "meaning" | "both" | "reorder", number[]>; overlap: { before: number[]; after: number[] }; kept: number; show: { was: string; now: string; gives: boolean }[] } | null;
  show: { title: string; q: string; answer: string; evidence: string; pieces: Record<"32" | "128" | "512", { start: number; text: string }>; ranks: Partial<Record<Search, number>> };
};

export const sizeOf = (c: Cut) => Number(c.slice(1));
/** Whole pieces that fit in the budget. */
export const keepOf = (c: Cut, budget = 512) => Math.max(1, Math.floor(budget / sizeOf(c)));
/** Found within the first k, as marks: 1 found, 0 not. */
export const marksAt = (ranks: number[], k: number): Arm => ({ marks: ranks.map((r) => (r > 0 && r <= k ? "1" : "0")).join(""), tokens: 0 });
export const foundAt = (ranks: number[], k: number) => ranks.filter((r) => r > 0 && r <= k).length;
/** Found at the budget: as many whole pieces as fit in 512 words. */
export const atBudget = (d: RetrievalData, c: CorpusId, cut: Cut, s: Search, first?: number) => {
  const r = d.ranks[c][cut][s]!;
  return foundAt(first ? r.slice(0, first) : r, keepOf(cut, d.budget));
};
/** a minus b at the budget, question by question; both arms over the same questions. */
export const budgetGap = (d: RetrievalData, c: CorpusId, a: [Cut, Search], b: [Cut, Search], first?: number): Versus => {
  const cut = (x: number[]) => (first ? x.slice(0, first) : x);
  return against(marksAt(cut(d.ranks[c][a[0]][a[1]]!), keepOf(a[0], d.budget)), marksAt(cut(d.ranks[c][b[0]][b[1]]!), keepOf(b[0], d.budget)));
};
/** Answers: right marks, and the split of the wrong ones into "the passage was not in the prompt" and "it was, and the model missed". */
export const rightOf = (a: Answers) => [...a.marks].filter((m) => m === "1").length;
export function wrongSplit(a: Answers) {
  const out = { right: 0, rightFound: 0, notFound: 0, missed: 0 };
  for (let i = 0; i < a.marks.length; i++) {
    const [ok, found] = [a.marks[i] === "1", a.found[i] === "1"];
    if (ok) {
      out.right++;
      if (found) out.rightFound++;
    } else if (found) out.missed++;
    else out.notFound++;
  }
  return out;
}
export const answerGap = (d: RetrievalData, a: Setting, b: Setting): Versus => against({ marks: d.answers[a].marks, tokens: 0 }, { marks: d.answers[b].marks, tokens: 0 });

/* ------------------------------------------------------------- the game -- */

/** What the browser needs: the game never sees the ranks. */
export type SearchView = {
  n: number;
  docs: number;
  nB: number;
  budget: number;
  /** "Both" at the budget, by size, on both corpora. */
  sizes: { cut: Cut; keep: number; a: number; b: number }[];
  /** The best of the three sizes offered (64, 32, 512) on A and on B, and whether it is clearly ahead of both others on A. */
  sizeWin: [Cut, Cut, boolean];
  searches: { name: "keywords" | "meaning" | "both"; a: number; b: number }[];
  /** keywords minus meaning, on A; and on B, the counts. */
  kwMinusMeaning: Versus;
  /** The first 300 questions, as written and written again in other words: keywords, meaning. */
  reworded: { n: number; asWritten: [number, number]; reworded: [number, number] } | null;
  reordered: { both: number; reorder: number; bothB: number; reorderB: number; ms: number; gap: Versus };
  /** Answers with the fused search at 128 words; `again` with it reordered. */
  wrong: { n: number; right: number; notFound: number; missed: number; gold: number; none: number; again: { notFound: number; missed: number } };
};
export const OFFERED: Cut[] = ["w64", "w32", "w512"];
export function searchView(d: RetrievalData): SearchView {
  const both = (c: CorpusId, cut: Cut) => atBudget(d, c, cut, "both");
  const best = (c: CorpusId) => OFFERED.reduce((x, y) => (both(c, y) > both(c, x) ? y : x));
  const [bestA, bestB] = [best("A"), best("B")];
  const ahead = OFFERED.filter((c) => c !== bestA).every((c) => {
    const g = budgetGap(d, "A", [bestA, "both"], [c, "both"]);
    return g.real && g.mean > 0;
  });
  const r = wrongSplit(d.answers["both-w128"]);
  const r2 = wrongSplit(d.answers["reorder-w128"]);
  const k = keepOf("w128", d.budget);
  const rw = d.reworded;
  return {
    n: d.corpora.A.questions,
    docs: d.corpora.A.docs,
    nB: d.corpora.B.questions,
    budget: d.budget,
    sizes: (["w32", "w64", "w128", "w256", "w512"] as Cut[]).map((cut) => ({ cut, keep: keepOf(cut, d.budget), a: both("A", cut), b: both("B", cut) })),
    sizeWin: [bestA, bestB, ahead],
    searches: (["keywords", "meaning", "both"] as const).map((name) => ({ name, a: atBudget(d, "A", "w128", name), b: atBudget(d, "B", "w128", name) })),
    kwMinusMeaning: budgetGap(d, "A", ["w128", "keywords"], ["w128", "meaning"]),
    reworded: rw
      ? {
          n: rw.ranks.keywords.length,
          asWritten: [foundAt(d.ranks.A.w128.keywords!.slice(0, rw.ranks.keywords.length), k), foundAt(d.ranks.A.w128.meaning!.slice(0, rw.ranks.keywords.length), k)],
          reworded: [foundAt(rw.ranks.keywords, k), foundAt(rw.ranks.meaning, k)],
        }
      : null,
    reordered: {
      both: atBudget(d, "A", "w128", "both"),
      reorder: atBudget(d, "A", "w128", "reorder"),
      bothB: atBudget(d, "B", "w128", "both"),
      reorderB: atBudget(d, "B", "w128", "reorder"),
      ms: Math.round(d.cuts.A.w128.rerankMs ?? 0),
      gap: budgetGap(d, "A", ["w128", "reorder"], ["w128", "both"]),
    },
    wrong: { n: d.answered, right: r.right, notFound: r.notFound, missed: r.missed, gold: rightOf(d.answers.gold), none: rightOf(d.answers.none), again: { notFound: r2.notFound, missed: r2.missed } },
  };
}

export type Mission = { id: "size" | "search" | "wrong" | "reorder"; goal: (v: SearchView) => string; options: string[]; rule: string };
export const SEARCH_NAMES = { keywords: "Keywords", meaning: "Meaning", both: "Both, fused" } as const;

export const MISSIONS: Mission[] = [
  {
    id: "size",
    goal: (v) => `Your prompt has room for ${v.budget} words of passages. You cut ${v.docs} Wikipedia articles into pieces of one size, and a search fills the room. Which size puts the answer in front of the model for the most of ${fmt(v.n)} questions?`,
    options: ["64 words: 8 pieces", "32 words: 16 small pieces", "512 words: 1 large piece"],
    rule: "Choose the size by measuring at your budget. Small pieces lose the words around the answer; one large piece is one guess.",
  },
  {
    id: "search",
    goal: () => "Pieces of 128 words. One search scores them by the words they share with the question (keywords, BM25). The other by what they mean (a small embedding model). Which finds the passage more often?",
    options: ["Meaning, clearly", "About the same", "Keywords, clearly"],
    rule: "Measure keyword search before you reach for vectors. Then check that your test questions are worded like your users’ questions.",
  },
  {
    id: "wrong",
    goal: (v) => `A small model answered ${v.wrong.n} of the questions from four pieces of 128 words, found by both searches together, and got ${v.wrong.right} right. You want more. Where are most of the wrong answers coming from?`,
    options: ["The passage never reached the prompt", "It was there, and the model missed it", "About half each"],
    rule: "Before you change anything, split the wrong answers: not found is the search’s fault, found and missed is the model’s or the prompt’s.",
  },
  {
    id: "reorder",
    goal: () => "A second model reads the question and each of the first 30 pieces together, and puts them in a new order. Does the answer land in the four pieces that go into the prompt more often?",
    options: ["Clearly more often", "About as often", "Less often"],
    rule: "Reordering finds more, for well over half a second a question on a laptop’s processor. Check that it carries through to the answers.",
  },
];

export const optionsOf = (i: number) => MISSIONS[i].options;
/** Which option the measurements make right. A claim needs Wikipedia to show it beyond luck and the book (or the second search) to lean the same way; otherwise there is none (-1), and the tests fail. */
export function correctChoice(v: SearchView, i: number): number {
  switch (MISSIONS[i].id) {
    case "size": {
      const [a, b, ahead] = v.sizeWin;
      return a === b && ahead ? OFFERED.indexOf(a) : -1;
    }
    case "search": {
      const [kw, me] = [v.searches[0], v.searches[1]];
      if (!v.kwMinusMeaning.real) return 1;
      const up = v.kwMinusMeaning.mean > 0;
      return up === kw.b > me.b ? (up ? 2 : 0) : -1;
    }
    case "reorder": {
      const r = v.reordered;
      if (!r.gap.real) return 1;
      const up = r.gap.mean > 0;
      return up === r.reorderB > r.bothB ? (up ? 0 : 2) : -1;
    }
    case "wrong": {
      const w = v.wrong;
      const side = (nf: number, m: number) => (nf > 1.5 * m ? 0 : m > 1.5 * nf ? 1 : 2);
      const [x, y] = [side(w.notFound, w.missed), side(w.again.notFound, w.again.missed)];
      return x === y ? x : -1;
    }
  }
}

export type SearchScene = { mission: number; picked: number | null; right: number; done: boolean };
export const newScene = (): SearchScene => ({ mission: 0, picked: null, right: 0, done: false });
export function pick(v: SearchView, s: SearchScene, i: number): SearchScene {
  if (s.done || s.picked !== null || i < 0 || i >= optionsOf(s.mission).length) return s;
  return { ...s, picked: i, right: s.right + (i === correctChoice(v, s.mission) ? 1 : 0) };
}
export const pickedRight = (v: SearchView, s: SearchScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: SearchScene): SearchScene {
  if (s.picked === null || s.done) return s;
  return s.mission + 1 >= MISSIONS.length ? { ...s, done: true } : { ...s, mission: s.mission + 1, picked: null };
}
export const pointsOf = (s: SearchScene) => 100 * s.right;
