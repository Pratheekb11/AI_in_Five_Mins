/**
 * Teach the Book: chapter 14's game. One small chat model,
 * Qwen2.5-0.5B-Instruct, asked 43 questions about a 1916 children's book it
 * does not know word for word, several ways, every answer greedy and
 * measured in this site's build (data/scripts/build-adapt.mjs,
 * finetune-adapt.py and whole-adapt.py).
 *
 * The page reads the full measurements (public/data/adapt.json) on the
 * server and hands the game and the reel a small view of them (bookView):
 * counts, a few answers it shows, and the paired tests, not every answer.
 */

export type CondId =
  | "ask"
  | "examples"
  | "retrieve"
  | "retrievePlain"
  | "goldPlain"
  | "retrieveRules"
  | "retrievePlainIdk"
  | "bm25Plain"
  | "whole";

export type Run = {
  id: string;
  /** The first answer only: cut where the model starts a new "Q:" of its own. */
  text: string;
  echoed: boolean;
  /** Prompt tokens, answer tokens (including the end-of-turn token if it came), and wall-clock milliseconds. */
  in: number;
  out: number;
  stopped: boolean;
  ms: number;
  right: boolean;
  /** Right after the hand check (coyote.json, audit). */
  hand: boolean;
  dontKnow: boolean;
  /** The regex's verdict with its false matches (coyote.json, audit) taken out. */
  dontKnowHand: boolean;
};

export type FtAnswer = Omit<Run, "in" | "ms">;

export type FtPass = {
  epoch: number;
  trainSeconds: number;
  loss: number | null;
  ask?: FtAnswer[];
  examples?: FtAnswer[];
  general?: FtAnswer[];
};

export type Summary = {
  right: number;
  hand: number;
  dontKnow: number;
  medianIn: number;
  medianOut: number;
  medianMs: number;
  totalIn: number;
  totalOut: number;
  totalMs: number;
};

type AuditEntry = { way: string; pass?: number; id: string; why: string };

export type AdaptData = {
  book: { title: string; author: string; year: number; gutenberg: number; url: string; text: string; words: number; tokens: number };
  model: string;
  onnx: string;
  dtype: string;
  contextLimit: number;
  embedder: { name: string; onnx: string; dims: number };
  scoring: string;
  audit: { rule: string; scoredRightButWrong: AuditEntry[]; scoredWrongButRight: AuditEntry[]; dontKnowRule: string; dontKnowFalseMatch: AuditEntry[] };
  dontKnow: string;
  maxNew: number;
  k: number;
  chunkWords: number;
  passages: number;
  indexMs: number;
  examples: [string, string][];
  rules: string;
  questions: { id: string; q: string; keys: string[]; quote: string }[];
  bm25: { k1: number; b: number };
  bm25IndexMs: number;
  search: { id: string; rank: number | null; ms: number; bm25Rank: number; bm25Ms: number }[];
  passageText: Record<string, string>;
  gold: Record<string, number>;
  top: Record<string, [number, number][]>;
  bm25Top: Record<string, [number, number][]>;
  whole: { runtime: string; prefixTokens: number; prefillMs: number; recheck: { id: string; same: boolean } };
  runs: Record<CondId, Run[]>;
  summary: Record<CondId, Summary>;
  finetune: {
    name: string;
    params: number;
    bookTokens: number;
    block: number;
    blocks: number;
    stepBlocks: number;
    lr: number;
    optimizer: string;
    seed: number;
    passes: number;
    evalAt: number[];
    dtype: string;
    threads: number;
    peakMemoryGB: number;
    torch: string;
    epochs: FtPass[];
  };
};

/* ----------------------------------------------------------- lookups -- */

export const N = (d: AdaptData) => d.questions.length;
export const questionOf = (d: AdaptData, id: string) => d.questions.find((q) => q.id === id)!;
export const runOf = (d: AdaptData, c: CondId, id: string) => d.runs[c].find((r) => r.id === id)!;
export const rightOf = (d: AdaptData, c: CondId) => d.runs[c].filter((r) => r.right).length;
export const handOf = (d: AdaptData, c: CondId) => d.runs[c].filter((r) => r.hand).length;
export const dontKnowOf = (d: AdaptData, c: CondId) => d.runs[c].filter((r) => r.dontKnow).length;
export const searchOf = (d: AdaptData, id: string) => d.search.find((s) => s.id === id)!;

export type SearchId = "embed" | "bm25";
const rankOf = (d: AdaptData, id: string, by: SearchId) => (by === "embed" ? searchOf(d, id).rank : searchOf(d, id).bm25Rank);
/** How many questions had the passage holding their answer among a search's top k. */
export const foundAt = (d: AdaptData, k: number, by: SearchId = "embed") =>
  d.questions.filter((q) => {
    const r = rankOf(d, q.id, by);
    return r !== null && r > 0 && r <= k;
  }).length;
export const found = (d: AdaptData, id: string, by: SearchId = "embed") => {
  const r = rankOf(d, id, by);
  return r !== null && r > 0 && r <= d.k;
};

export type CrossTab = { foundRight: number; foundWrong: number; missedRight: number; missedWrong: number };
/** A retrieval way's answers split by whether its search found the passage. */
export function crossTab(d: AdaptData, c: CondId = "retrievePlain", by: SearchId = "embed"): CrossTab {
  const t = { foundRight: 0, foundWrong: 0, missedRight: 0, missedWrong: 0 };
  for (const r of d.runs[c]) {
    const f = found(d, r.id, by);
    if (f && r.right) t.foundRight++;
    else if (f) t.foundWrong++;
    else if (r.right) t.missedRight++;
    else t.missedWrong++;
  }
  return t;
}

/** Answers the model made up: wrong, and not saying it did not know. */
export const madeUp = (d: AdaptData, c: CondId) => d.runs[c].filter((r) => !r.right && !r.dontKnow);

/** The fine-tuning passes the model was asked at, in order. */
export const askedPasses = (d: AdaptData) => d.finetune.epochs.filter((e) => e.ask);
export const passOf = (d: AdaptData, epoch: number) => d.finetune.epochs.find((e) => e.epoch === epoch)!;
export const lastPass = (d: AdaptData) => askedPasses(d).at(-1)!;
type FtPrompt = "ask" | "examples" | "general";
export const ftRight = (p: FtPass, prompt: FtPrompt) => (p[prompt] ?? []).filter((a) => a.right).length;
export const ftHand = (p: FtPass, prompt: FtPrompt) => (p[prompt] ?? []).filter((a) => a.hand).length;
export const ftDontKnow = (p: FtPass, prompt: FtPrompt) => (p[prompt] ?? []).filter((a) => a.dontKnow).length;
export const ftDontKnowHand = (p: FtPass, prompt: FtPrompt) => (p[prompt] ?? []).filter((a) => a.dontKnowHand).length;
/** Seconds spent training up to and including a pass. */
export const trainedBy = (d: AdaptData, epoch: number) =>
  d.finetune.epochs.filter((e) => e.epoch <= epoch).reduce((a, e) => a + e.trainSeconds, 0);
/** Tokens of book text trained on per pass. */
export const tokensPerPass = (d: AdaptData) => d.finetune.blocks * d.finetune.block;

/* ------------------------------------------------------------- noise -- */

function choose(n: number, k: number) {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/** Exact two-sided McNemar test: of the questions where two ways disagree, is the split more lopsided than a coin? */
export function mcnemar(onlyA: number, onlyB: number): number {
  const n = onlyA + onlyB;
  if (n === 0) return 1;
  let tail = 0;
  for (let i = 0; i <= Math.min(onlyA, onlyB); i++) tail += choose(n, i);
  return Math.min(1, (2 * tail) / 2 ** n);
}

export type Paired = { a: number; b: number; onlyA: number; onlyB: number; p: number };
/** Two ways compared question by question. */
export function paired(as: boolean[], bs: boolean[]): Paired {
  let onlyA = 0;
  let onlyB = 0;
  as.forEach((x, i) => {
    if (x && !bs[i]) onlyA++;
    if (!x && bs[i]) onlyB++;
  });
  return { a: as.filter(Boolean).length, b: bs.filter(Boolean).length, onlyA, onlyB, p: mcnemar(onlyA, onlyB) };
}
export const pairedRuns = (d: AdaptData, a: CondId, b: CondId) =>
  paired(
    d.runs[a].map((r) => r.right),
    d.runs[b].map((r) => r.right),
  );

/**
 * The largest difference that could be luck in every case: even when every
 * question that differs goes the same way, a difference of d gives an exact
 * McNemar p of 2 × 0.5^d, which stays at or above 0.05 up to this d.
 */
export function luckUpTo(alpha = 0.05): number {
  let d = 0;
  while (mcnemar(d + 1, 0) >= alpha) d++;
  return d;
}

/** A 95% Wilson interval for k of n, as whole questions. */
export function wilson(k: number, n: number): [number, number] {
  const z = 1.959964;
  const p = k / n;
  const den = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return [Math.round(Math.max(0, mid - half) * n), Math.round(Math.min(1, mid + half) * n)];
}

/* ----------------------------------------------------------- wording -- */

/** A share as a percentage, with a decimal only when it is small. */
export function percent(x: number): string {
  if (!Number.isFinite(x) || x < 0) return "–";
  const p = 100 * x;
  if (p === 0) return "0%";
  if (Number(p.toFixed(1)) < 10) return `${p.toFixed(1)}%`;
  return `${Math.round(p)}%`;
}

export const fmt = (n: number) => n.toLocaleString("en-GB");

/** Seconds in words: "2.3 seconds", "41 minutes". */
export function minutes(s: number): string {
  if (s < 90) return `${s < 10 ? s.toFixed(1) : Math.round(s)} seconds`;
  return `${Math.round(s / 60)} minutes`;
}

/** 494,032,768 as "494 million". */
export const millions = (n: number) => `${Math.round(n / 1e6)} million`;

/** Milliseconds as "3 ms" or "2.3 s". */
export const secs = (ms: number) => (ms < 950 ? `${Math.max(1, Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`);

/** A p-value in words a beginner can read. */
export const pWords = (p: number) => (p < 0.001 ? "under 0.001" : p < 0.01 ? p.toFixed(3) : p.toFixed(2));

/** The first `n` characters, cut at a word, with an ellipsis if cut. */
export function clip(t: string, n: number): string {
  const s = t.replace(/\s+/g, " ").trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > n / 2 ? space : n).trimEnd()} …`;
}

/** Sentences, without breaking at an initial ("Thornton W. Burgess") or "Mr." and "Mrs.". */
export function sentences(t: string): string[] {
  const flat = t.replace(/\s+/g, " ").trim();
  const out: string[] = [];
  let start = 0;
  for (const m of flat.matchAll(/[.!?]+["”’)]*(?=\s|$)/g)) {
    const end = m.index + m[0].length;
    if (m[0] === "." && /(?:^|[\s("“])(?:[A-Z]|Mr|Mrs|Dr|St)$/.test(flat.slice(start, m.index))) continue;
    out.push(flat.slice(start, end).trim());
    start = end;
  }
  if (start < flat.length) out.push(flat.slice(start).trim());
  return out.filter(Boolean);
}

/** An answer as it is shown: its first sentence, without a leading "In the book … (1916)," or "A:", clipped. */
export function gist(t: string, n = 90): string {
  const first = sentences(t)[0] ?? "";
  const own = first
    .replace(/^A:\s*/, "")
    .replace(/^(?:In|According to) (?:the )?(?:children's )?(?:book|story)\b[^,]*,\s*/i, "")
    .replace(/^./, (c) => c.toUpperCase());
  return clip(own, n);
}

/** The words around the answering sentence in a passage, with the sentence itself picked out. */
export function around(passage: string, quote: string, before = 150, after = 70): { pre: string; quote: string; post: string } {
  const flat = passage.replace(/\s+/g, " ").trim();
  const q = quote.replace(/\s+/g, " ").trim();
  const at = flat.indexOf(q);
  if (at < 0) return { pre: clip(flat, before + after), quote: "", post: "" };
  let pre = flat.slice(Math.max(0, at - before), at);
  if (at > before) pre = `… ${pre.slice(pre.indexOf(" ") + 1)}`;
  let post = flat.slice(at + q.length, at + q.length + after);
  if (at + q.length + after < flat.length) post = `${post.slice(0, post.lastIndexOf(" "))} …`;
  return { pre, quote: q, post };
}

/* -------------------------------------------------------------- view -- */

export type Cell = { right: number; hand: number; dontKnow: number; madeUp: number; medianIn: number; medianOut: number; medianMs: number };
export type Shown = { q: string; said: string; book: string };

export const RECALL_KS = [1, 2, 3, 5, 10] as const;
/** The question the reel follows. */
export const REEL_Q = "hawk";
/** Cold answers shown in mission 1: confident, specific, and wrong. */
export const SHOW_ASK = ["ambush", "throw", "stole"] as const;

/** What the game and the reel need, read off the full measurements on the server. */
export function bookView(d: AdaptData) {
  const n = N(d);
  const cell = (c: CondId): Cell => {
    const s = d.summary[c];
    return {
      right: rightOf(d, c),
      hand: handOf(d, c),
      dontKnow: dontKnowOf(d, c),
      madeUp: madeUp(d, c).length,
      medianIn: s.medianIn,
      medianOut: s.medianOut,
      medianMs: s.medianMs,
    };
  };
  const conds = Object.keys(d.runs) as CondId[];
  const shown = (c: CondId, id: string): Shown => ({ q: questionOf(d, id).q, said: gist(runOf(d, c, id).text, 80), book: questionOf(d, id).keys[0] });
  const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  };
  const rq = questionOf(d, REEL_Q);
  const last = lastPass(d);
  const before = passOf(d, 0);
  const ftAnswer = (p: FtPass, id: string) => p.ask!.find((a) => a.id === id)!.text;
  const foundBools = (by: SearchId) => d.questions.map((q) => found(d, q.id, by));
  return {
    n,
    model: d.model,
    book: { title: d.book.title, author: d.book.author, year: d.book.year, words: d.book.words, tokens: d.book.tokens },
    contextLimit: d.contextLimit,
    passages: d.passages,
    chunkWords: d.chunkWords,
    k: d.k,
    dims: d.embedder.dims,
    maxNew: d.maxNew,
    indexMs: d.indexMs,
    searchMs: median(d.search.map((s) => s.ms)),
    bm25Ms: median(d.search.map((s) => s.bm25Ms)),
    cells: Object.fromEntries(conds.map((c) => [c, cell(c)])) as Record<CondId, Cell>,
    recall: {
      embed: RECALL_KS.map((k) => foundAt(d, k, "embed")),
      bm25: RECALL_KS.map((k) => foundAt(d, k, "bm25")),
    },
    foundTest: paired(foundBools("embed"), foundBools("bm25")),
    tests: {
      bm25VsEmbed: pairedRuns(d, "retrievePlain", "bm25Plain"),
      goldVsEmbed: pairedRuns(d, "retrievePlain", "goldPlain"),
      rulesExVsPlain: pairedRuns(d, "retrievePlain", "retrieve"),
      rulesVsPlain: pairedRuns(d, "retrievePlain", "retrieveRules"),
      idkVsPlain: pairedRuns(d, "retrievePlain", "retrievePlainIdk"),
      wholeVsEmbed: pairedRuns(d, "retrievePlain", "whole"),
      wholeVsBm25: pairedRuns(d, "bm25Plain", "whole"),
    },
    luckUpTo: luckUpTo(),
    cross: { embed: crossTab(d, "retrievePlain", "embed"), bm25: crossTab(d, "bm25Plain", "bm25") },
    whole: { prefixTokens: d.whole.prefixTokens, prefillMs: d.whole.prefillMs },
    shownAsk: SHOW_ASK.map((id) => shown("ask", id)),
    shownMadeUp: madeUp(d, "examples")
      .filter((r) => !r.text.includes(d.book.title))
      .slice(0, 3)
      .map((r) => shown("examples", r.id)),
    reel: {
      q: rq.q,
      quote: rq.quote,
      key: rq.keys[0],
      gaveUp: runOf(d, "examples", REEL_Q).dontKnow,
      passage: { ...around(d.passageText[String(d.gold[REEL_Q])], rq.quote), rank: searchOf(d, REEL_Q).rank, bm25Rank: searchOf(d, REEL_Q).bm25Rank },
      said: {
        ask: gist(runOf(d, "ask", REEL_Q).text, 120),
        examples: gist(runOf(d, "examples", REEL_Q).text, 60),
        retrieve: gist(runOf(d, "retrievePlain", REEL_Q).text, 60),
        finetune: gist(ftAnswer(last, REEL_Q), 90),
        whole: gist(runOf(d, "whole", REEL_Q).text, 60),
      },
      right: {
        ask: runOf(d, "ask", REEL_Q).right,
        examples: runOf(d, "examples", REEL_Q).right,
        retrieve: runOf(d, "retrievePlain", REEL_Q).right,
        finetune: last.ask!.find((a) => a.id === REEL_Q)!.right,
        whole: runOf(d, "whole", REEL_Q).right,
      },
    },
    ft: {
      params: d.finetune.params,
      passes: last.epoch,
      trainSeconds: trainedBy(d, last.epoch),
      threads: d.finetune.threads,
      peakMemoryGB: d.finetune.peakMemoryGB,
      losses: d.finetune.epochs.filter((e) => e.loss !== null).map((e) => e.loss!),
      asked: askedPasses(d).map((p) => ({
        epoch: p.epoch,
        rule: ftRight(p, "ask"),
        hand: ftHand(p, "ask"),
        dontKnow: ftDontKnow(p, "ask"),
        dontKnowHand: ftDontKnowHand(p, "ask"),
        rulesRule: ftRight(p, "examples"),
        rulesHand: ftHand(p, "examples"),
      })),
      general: { n: before.general!.length, before: ftRight(before, "general"), after: ftRight(last, "general") },
    },
  };
}
export type BookView = ReturnType<typeof bookView>;

/* ---------------------------------------------------------- missions -- */

/** Mission 4's bands, in right answers out of 43. */
export const FT_BANDS = [
  [0, 5],
  [6, 20],
  [21, Infinity],
] as const;
export const bandOf = (x: number) => FT_BANDS.findIndex(([lo, hi]) => x >= lo && x <= hi);

export const MISSIONS = [
  {
    id: "ask",
    goal: (v: BookView) => `${v.n} questions about a ${v.book.year} children's book, asked with no book in front of it. What does the model do?`,
    options: [
      "Gets most right: it has read old books",
      "Gets a few right, and says “I don't know” to most of the rest",
      "Gets next to none right, and makes up most of the rest",
    ],
    rule: () =>
      "A model cannot answer from a book it never read closely, and this small one seldom said so: it wrote something that sounded like the book instead.",
  },
  {
    id: "rules",
    goal: () => "Same questions, a better prompt: a few rules about how to answer, and three worked examples of good answers. What changes?",
    options: ["More right: the examples jog its memory", "Still none right, but it now gives up on most", "No change: it still makes answers up"],
    rule: () =>
      "A prompt changes how a model answers, not what it knows: cheap, and the right tool for format and manner, but no help for missing facts.",
  },
  {
    id: "retrieve",
    goal: (v: BookView) =>
      `Now search the book and paste the ${v.k} best-matching passages in with each question. Searching by meaning (an embedding model), the passage that answers was in the ${v.k} for ${v.recall.embed[RECALL_KS.indexOf(3)]} of ${v.n}. Searching by shared words instead (BM25 keyword search)?`,
    options: ["Fewer: shared words miss what meaning catches", "About as many", "Clearly more: the questions share the book's words"],
    rule: (v: BookView) =>
      `A model can only use what the search hands it. Handed the right passage itself, it got ${v.cells.goldPlain.right} of ${v.n}. Check the search before blaming the model, and try keyword search alongside meaning.`,
  },
  {
    id: "finetune",
    goal: (v: BookView) =>
      `Instead, train every one of its ${millions(v.ft.params)} weights on the book's plain text: ${v.ft.passes} passes, ${minutes(v.ft.trainSeconds)} on ${v.ft.threads} CPU cores. Then ask without the book. How many of the ${v.n} right?`,
    options: ["5 or fewer", "6 to 20", "21 or more"],
    rule: (v: BookView) => {
      const loss = v.ft.losses.at(-1)!;
      return `Its loss on the book fell to ${loss.toFixed(2)}: shown the book, it gives the right next token about a ${percent(Math.exp(-loss))} chance. But continuing a text is not answering questions about it. Trained this way, on the plain text, it learned few of the facts.`;
    },
  },
] as const;

export type MissionId = (typeof MISSIONS)[number]["id"];
export const optionsOf = (mission: number): readonly string[] => MISSIONS[mission].options;

/** The index of each mission's right option, decided by the data. */
export function correctChoice(v: BookView, mission: number): number {
  const n = v.n;
  switch (MISSIONS[mission].id) {
    case "ask": {
      const c = v.cells.ask;
      if (c.right / n >= 0.5) return 0;
      return c.dontKnow >= (n - c.right) / 2 ? 1 : 2;
    }
    case "rules": {
      const c = v.cells.examples;
      if (c.right - v.cells.ask.right >= Math.ceil(0.1 * n)) return 0;
      return c.dontKnow >= n / 2 ? 1 : 2;
    }
    case "retrieve": {
      /* the paired test on whether each search found the passage */
      const t = v.foundTest;
      if (t.p >= 0.05) return 1;
      return t.b > t.a ? 2 : 0;
    }
    case "finetune":
      return bandOf(v.ft.asked.at(-1)!.hand);
  }
}

/* ------------------------------------------------------------- scene -- */

export type BookScene = { mission: number; picked: number | null; passed: boolean; done: boolean; score: number };

export const newScene = (): BookScene => ({ mission: 0, picked: null, passed: false, done: false, score: 0 });

export function pick(v: BookView, s: BookScene, choice: number): BookScene {
  if (s.done || s.picked !== null) return s;
  if (!Number.isInteger(choice) || choice < 0 || choice >= optionsOf(s.mission).length) return s;
  const right = choice === correctChoice(v, s.mission);
  return { ...s, picked: choice, passed: true, score: s.score + (right ? 100 : 0) };
}

export const pickedRight = (v: BookView, s: BookScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);

export function nextMission(s: BookScene): BookScene {
  if (!s.passed || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { ...s, mission, picked: null, passed: false };
}

export const pointsOf = (s: BookScene) => s.score;
