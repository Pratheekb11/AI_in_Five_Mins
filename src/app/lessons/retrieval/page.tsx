import { readFileSync } from "node:fs";
import path from "node:path";
import { CutAndSearch } from "@/components/games/CutAndSearch";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { RetrievalReel } from "@/components/machines/RetrievalReel";
import type { CheckBeat } from "@/lib/check";
import { against, answerGap, atBudget, budgetGap, type Cut, fmt, foundAt, keepOf, type RetrievalData, rightOf, searchView, type Setting, type Versus, wrongSplit } from "@/lib/game/cutAndSearch";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("retrieval")!;

export const metadata = lessonMetadata(lesson);

/* Every rank stays on the server; the game gets a small view of them. */
const d = readGameData<RetrievalData>("retrieval.json");
const v = searchView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "retrieval.py"), "utf8");

/* Every number the copy quotes, read off the runs. */
const N = d.corpora.A.questions;
const NB = d.corpora.B.questions;
const NQ = d.answered;
const B = d.budget;
const pts = (x: number) => (Math.round(100 * x) === 0 ? "0" : `${x < 0 ? "−" : "+"}${Math.abs(Math.round(100 * x))}`);
const ends = (g: { lo: number; hi: number }) => `${pts(g.lo)} to ${pts(g.hi)}`;
const pc = (x: number, of: number) => `${Math.round((100 * x) / of)}%`;
const at = (cut: Cut, s: "keywords" | "meaning" | "both" | "reorder" | "meaning2", c: "A" | "B" = "A", first?: number) => atBudget(d, c, cut, s, first);
const gap = (a: [Cut, "keywords" | "meaning" | "both" | "reorder"], b: [Cut, "keywords" | "meaning" | "both" | "reorder"], first?: number) => budgetGap(d, "A", a, b, first);
const right = (s: Setting) => rightOf(d.answers[s]);
const wide = (s: Setting) => [...d.answers[s].wide].filter((m) => m === "1").length;
const split = (s: Setting) => wrongSplit(d.answers[s]);
const SIZES: Cut[] = ["w32", "w64", "w128", "w256", "w512"];
const kwMe = gap(["w128", "keywords"], ["w128", "meaning"]);
const boKw = gap(["w128", "both"], ["w128", "keywords"]);
const boMe = gap(["w128", "both"], ["w128", "meaning"]);
const reBo = gap(["w128", "reorder"], ["w128", "both"]);
const over = budgetGap(d, "A", ["o128", "both"], ["w128", "both"]);
const sent = budgetGap(d, "A", ["s128", "both"], ["w128", "both"]);
const bestSize = SIZES.reduce((x, y) => (at(y, "both") > at(x, "both") ? y : x));
const vs32 = gap([bestSize, "both"], ["w32", "both"]);
const vs512 = gap([bestSize, "both"], ["w512", "both"]);
const reNone = answerGap(d, "reorder-w128", "none");
const goldRe = answerGap(d, "gold", "reorder-w128");
const bestVs512 = answerGap(d, "both-w128", "both-w512");
const rs = split("reorder-w128");
const bs = split("both-w128");
const reAns = answerGap(d, "reorder-w128", "both-w128");
const crowd = answerGap(d, "gold", "crowd");
const wideGap = (a: Setting, b: Setting) => against({ marks: d.answers[a].wide, tokens: 0 }, { marks: d.answers[b].wide, tokens: 0 });
/* Found at the budget by where the answer starts in its piece of 512 words, in quarters. */
const byQuarter = (cut: Cut, s: "keywords" | "meaning") => [0, 1, 2, 3].map((q) => {
  const idx = [...d.quarter.A].map((x, i) => (Number(x) === q ? i : -1)).filter((i) => i >= 0);
  return { n: idx.length, found: idx.filter((i) => { const r = d.ranks.A[cut][s]![i]; return r > 0 && r <= keepOf(cut, B); }).length };
});
const kw = d.ranks.A.w128;
const recallAt = (s: "keywords" | "meaning" | "both" | "reorder" | "meaning2", k: number) => foundAt(kw[s]!, k);
const rw = d.reworded;
const rwAt = (s: "keywords" | "meaning" | "both" | "reorder") => (rw ? foundAt(rw.ranks[s], keepOf("w128")) : 0);
const origAt = (s: "keywords" | "meaning" | "both" | "reorder") => at("w128", s, "A", NQ);
const meanOf = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const NAMES = { keywords: "Keywords (BM25)", meaning: "Meaning (MiniLM)", both: "Both, fused", reorder: "Both, then reordered", meaning2: "Meaning (bge-small)" } as const;
const SETTING_NAMES: Record<Setting, string> = {
  none: "No passage at all",
  gold: "The right paragraph, handed over",
  "keywords-w128": "Keywords, 4 pieces of 128 words",
  "meaning-w128": "Meaning, 4 pieces of 128 words",
  "both-w128": "Both, 4 pieces of 128 words",
  "reorder-w128": "Both reordered, 4 pieces of 128",
  "both-w32": "Both, 16 pieces of 32 words",
  "both-w512": "Both, 1 piece of 512 words",
  crowd: "The right paragraph among 3 other pieces",
};
const ms = (c: Cut) => Math.round(d.cuts.A[c].rerankMs ?? 0);
const ex = d.examples;

const SOURCES: Source[] = [
  {
    title: "SQuAD: 100,000+ Questions for Machine Comprehension of Text",
    publisher: "Rajpurkar, Zhang, Lopyrev and Liang (2016)",
    url: "https://huggingface.co/datasets/rajpurkar/squad",
    used: `The ${d.corpora.A.docs} articles of the validation set and ${fmt(N)} of its questions, each with the place where a crowd worker marked the answer. From the paper (arXiv 1606.05250, sections 1 and 3): workers wrote up to five questions on each paragraph with it in front of them, were asked to use their own words, and could not copy and paste.`,
    licence: "CC BY-SA 4.0",
  },
  {
    title: "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks",
    publisher: "Lewis and others (2020)",
    url: "https://huggingface.co/papers/2005.11401",
    used: "The name and the idea: a search finds passages, and a model writes its answer from them. Abstract only.",
  },
  {
    title: "BEIR: A Heterogenous Benchmark for Zero-shot Evaluation of Information Retrieval Models",
    publisher: "Thakur and others (2021)",
    url: "https://huggingface.co/papers/2104.08663",
    used: "Across 18 sets, “BM25 is a robust baseline”, and reordering and late interaction do best on average, “at high computational costs”. Abstract only.",
  },
  {
    title: "Passage Re-ranking with BERT",
    publisher: "Nogueira and Cho (2019)",
    url: "https://huggingface.co/papers/1901.04085",
    used: "Reading question and passage together to reorder the first results; first on MS MARCO at the time, by 27% in MRR@10. Abstract only.",
  },
  {
    title: "Sentence-BERT: Sentence Embeddings using Siamese BERT-Networks",
    publisher: "Reimers and Gurevych (2019)",
    url: "https://huggingface.co/papers/1908.10084",
    used: "How a model turns a passage into one vector that can be compared with a question's. Abstract only.",
  },
  {
    title: "Introducing Contextual Retrieval",
    publisher: "Anthropic (19 September 2024; opened 26 December 2026, read whole)",
    url: "https://www.anthropic.com/news/contextual-retrieval",
    used: "Under about 200,000 tokens, put everything in the prompt; adding 50 to 100 tokens of context to each piece before indexing cut failures in the first 20 by 35% for embeddings, 49% with BM25 as well, 67% with reordering (5.7% to 1.9%). Their measure is the first 20; ours is what fits in 512 words.",
  },
  {
    title: "all-MiniLM-L6-v2",
    publisher: "sentence-transformers (model card, opened 26 December 2026)",
    url: "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2",
    used: "The meaning search. Its card says that text longer than 256 word pieces is cut off, and lists SQuAD 2.0's training questions among its 1 billion training pairs (the validation articles we searched are not in SQuAD's training set).",
    licence: "Apache 2.0",
  },
  {
    title: "ms-marco-MiniLM-L6-v2",
    publisher: "cross-encoder (model card, opened 26 December 2026)",
    url: "https://huggingface.co/cross-encoder/ms-marco-MiniLM-L6-v2",
    used: "The model that reorders: it reads question and passage together. Trained on MS MARCO's passage ranking task.",
    licence: "Apache 2.0",
  },
  {
    title: "bge-small-en-v1.5",
    publisher: "BAAI (model card, opened 26 December 2026)",
    url: "https://huggingface.co/BAAI/bge-small-en-v1.5",
    used: "A second meaning model, as a check, with the instruction its card gives for questions.",
    licence: "MIT",
  },
  {
    title: "Qwen2.5-0.5B-Instruct and Qwen2.5-1.5B-Instruct",
    publisher: "Qwen team, Alibaba (2024)",
    url: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct",
    used: "The 0.5B answered the questions; the 1.5B wrote the questions again in other words.",
    licence: "Apache 2.0",
  },
  {
    title: "What is Retrieval-Augmented Generation (RAG)?",
    publisher: "IBM Technology, YouTube",
    url: "https://www.youtube.com/watch?v=T-D1OfcDW1M",
    used: "A short talk for the idea. We checked that it exists (YouTube oEmbed, 26 December 2026), but have not watched it.",
  },
  {
    title: `${d.corpora.B.title}`,
    publisher: "Thornton W. Burgess (1916), Project Gutenberg 46952",
    url: "https://www.gutenberg.org/ebooks/46952",
    used: `Chapter 14's book and its ${NB} questions, which we wrote, each with the quote that answers it.`,
    licence: "Public domain",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Your support assistant answers from 2,000 help pages, and a third of its answers are wrong. For each finding, where do you work next?",
    buckets: [
      { id: "search", label: "The search", hint: "the passage never arrived" },
      { id: "model", label: "The prompt or the model", hint: "it arrived and was missed" },
      { id: "test", label: "The test", hint: "the score is misleading" },
    ],
    items: [
      { id: "a", text: "For most wrong answers, the page with the answer was not among the passages sent", bucket: "search" },
      { id: "b", text: "The right passage was sent, and the answer took a figure from another passage", bucket: "model" },
      { id: "c", text: "Your test questions were written by copying sentences from the pages", bucket: "test" },
      { id: "d", text: "Pieces of 600 words, and a meaning model that reads the first 256 word pieces", bucket: "search" },
    ],
    because: "Split the wrong answers first. Not found is the search's fault: cutting, search, reordering. Found and missed is the prompt's or the model's. And questions copied from the documents share their words, which flatters keyword search: test with questions in your users' words.",
  },
  {
    kind: "choice",
    prompt: "A colleague switches the search from keywords to an embedding model, and on the team's 40 test questions it finds 2 more passages. What do you say?",
    options: ["Switch, since a newer kind of search found more", "Not yet: count on more questions, written as users ask", "Switch back, since embeddings miss exact names"],
    answer: 1,
    because: "Two of 40 can be luck. And if the questions were written by reading the documents, they favour keywords; if by somebody who knew the search, the other way. Count on a hundred or more questions worded like your users', and look at the questions that only one search finds.",
  },
];

type Line = { name: React.ReactNode; cells: React.ReactNode[] };
/** A table for a phone too: there, the name of a row stands on a line of its own, above its numbers. */
function Table({ caption, first, cols, rows, bold }: { caption: string; first: string; cols: string[]; rows: Line[]; bold?: number }) {
  const cell = "py-1 pr-1.5 align-top sm:pr-2";
  return (
    <table className="w-full text-left text-[0.75rem] leading-snug sm:text-[0.8125rem]">
      <caption className="label text-ink-faint pb-1 text-left">{caption}</caption>
      <thead>
        <tr className="border-ink/20 border-b">
          <th scope="col" className="hidden py-1 pr-2 align-bottom font-semibold sm:table-cell sm:w-[32%]">
            {first}
          </th>
          {cols.map((c) => (
            <th key={c} scope="col" className="py-1 pr-1.5 align-bottom text-[0.6875rem] font-semibold sm:pr-2 sm:text-[0.8125rem]">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      {rows.map((r, i) => (
        <tbody key={i} className="border-ink/10 border-b last:border-0">
          <tr className="sm:hidden">
            <th scope="rowgroup" colSpan={cols.length} className="pt-1.5 font-semibold">
              {r.name}
            </th>
          </tr>
          <tr>
            <th scope="row" className={`hidden font-normal sm:table-cell ${cell}`}>
              {r.name}
            </th>
            {r.cells.map((c, k) => (
              <td key={k} className={`${cell} data ${k === bold ? "font-bold" : ""}`}>
                {c}
              </td>
            ))}
          </tr>
        </tbody>
      ))}
    </table>
  );
}
/** A difference in points out of a hundred, its interval, and a word when it could be luck. */
const Points = ({ g }: { g: Versus }) => (
  <>
    {pts(g.mean)}{" "}
    <span className="text-ink-faint">
      ({ends(g)}){g.real ? "" : ", could be luck"}
    </span>
  </>
);
const link = "underline underline-offset-2";
const P = "prose-measure space-y-3 text-[0.9375rem] leading-relaxed";
const Code = ({ children }: { children: React.ReactNode }) => <code className="font-data break-words">{children}</code>;
const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer noopener" className={link}>
    {children}
  </a>
);
const Answer = ({ children }: { children: React.ReactNode }) => (
  <details className="text-ink-soft mt-1">
    <summary className={`cursor-pointer ${link}`}>Answer</summary>
    {children}
  </details>
);

export default function RetrievalLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you choose",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Retrieval: <span className="text-pink-text">find the passage first</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">A model can only answer from your documents if a search puts the right passage in front of it. Here is what that search does.</p>
          <RetrievalReel title={d.show.title.replaceAll("_", " ")} question={d.show.q} evidence={d.show.evidence} at32={Math.floor(-d.show.pieces["512"].start / 32)} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <CutAndSearch view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="retrieval-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="retrieval-card" className="display-md">
        What it means on Monday: measure the search first
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        We searched {d.corpora.A.docs} Wikipedia articles ({fmt(d.corpora.A.words)} words) for {fmt(N)} questions, and a {NB}-question book to check, then let a small model answer {NQ} of them. Take the steps, not the counts: your documents and questions will differ.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-pink border-l-4 pl-3">
          <strong>1. Write a hundred questions first, with where the answer stands.</strong> A question in your users&rsquo; words and a short quote that answers it. Then you can count instead of guess. Fewer will not do: here a gap of {Math.round(100 * reAns.mean)} answers in every 100, on {NQ} questions, could still be luck.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>2. Count what reaches the prompt, at your budget.</strong> Not &ldquo;is it in the first 20&rdquo; but &ldquo;is it in what you actually send&rdquo;. Ours: {B} words of passages.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>3. Cut to the budget, and overlap.</strong> Of {fmt(N)}, pieces of 64 words put the answer in the prompt {fmt(at("w64", "both"))} times, 128 words {fmt(at("w128", "both"))}, 32 words {fmt(at("w32", "both"))}, one piece of 512 words {fmt(at("w512", "both"))}. On the book 128 did best. Pieces of 128 that overlap by half: {fmt(at("o128", "both"))}, at twice the pieces to store. And check how much your meaning model reads: ours stops after 256 tokens.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>4. Try keywords, then add meaning.</strong>{" "}Keyword search (BM25) scores a piece by the question&rsquo;s words in it, rare words worth more; it found {fmt(at("w128", "keywords"))}, meaning search {fmt(at("w128", "meaning"))}. But people wrote these questions with the passage open, so they share its words.{rw ? ` On the first ${NQ}, as written: ${origAt("keywords")} and ${origAt("meaning")}; written again in other words by a model: ${rwAt("keywords")} and ${rwAt("meaning")}. A lean, from one rewriter.` : ""} Fusing both is the safe default.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>5. Reorder the first 30, and check the answers.</strong> A second model raised the fused search from {fmt(at("w128", "both"))} to {fmt(at("w128", "reorder"))} found, for about {fmt(ms("w128"))} ms a question on four processor cores. The right answers rose by {Math.round(100 * reAns.mean)} in every 100, which could be luck.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>6. Measure the ceiling, then split the wrong answers.</strong> Handed the right paragraph alone, the model got {right("gold")} of {NQ}: as good as it gets. With the fused search, {right("both-w128")}. Of its wrong answers, {bs.notFound} had no passage with the answer and {bs.missed} had it and missed it. That sends you to the prompt or the model, not the search.
        </li>
      </ol>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: structured output and tool calling.</strong> A search is a tool your program calls. How does the model ask for one, in a form your code can read?
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="Size, piece by piece" note={`${fmt(N)} questions, ${B} words of passages, every size.`}>
          <div className={P}>
            <p>
              Each article was cut into windows of a fixed number of words, and the prompt got as many whole pieces as fit in {B} words: sixteen of 32 words, four of 128, one of 512. A question counts as found when one piece in the prompt holds the whole of its answer. An answer cut by a border between two pieces is in neither: that is what overlap is for.
            </p>
            <Table
              caption={`Answer in the prompt, of ${fmt(N)} Wikipedia questions (and of ${NB} in the book)`}
              first="Pieces"
              cols={["Keywords", "Meaning", "Both", "Cut by a border"]}
              bold={2}
              rows={[...SIZES, "o128" as Cut, "s128" as Cut].map((c) => ({
                name: c === "o128" ? "128 words, each overlapping the last by half" : c === "s128" ? "Whole sentences, up to 128 words" : `${c.slice(1)} words, ${keepOf(c)} in the prompt`,
                cells: [`${fmt(at(c, "keywords"))} (${at(c, "keywords", "B")})`, `${fmt(at(c, "meaning"))} (${at(c, "meaning", "B")})`, `${fmt(at(c, "both"))} (${at(c, "both", "B")})`, `${d.cuts.A[c].split} (${d.cuts.B[c].split})`],
              }))}
            />
            <p>
              <strong>Small pieces</strong> lose answers that a border cuts ({d.cuts.A.w32.split} at 32 words), and a piece of 32 words may hold the answer without the words of the question, which stand a sentence away. <strong>Large pieces</strong> take the whole budget with one guess. On Wikipedia {bestSize.slice(1)} words did best, ahead of 32 by <Points g={vs32} /> points and of 512 by <Points g={vs512} />. On the book the best was {SIZES.reduce((x, y) => (at(y, "both", "B") > at(x, "both", "B") ? y : x)).slice(1)} words. So: somewhere in the middle, and measured on your own documents.
            </p>
            <p>
              <strong>Why meaning search falls so fast with size.</strong> all-MiniLM-L6-v2 reads at most 256 tokens, the pieces of words a model reads (a word of English is one to two). Of the pieces of 256 words, {fmt(d.cuts.A.w256.long)} of {fmt(d.cuts.A.w256.pieces)} were longer than that, and of 512 words, {fmt(d.cuts.A.w512.long)} of {fmt(d.cuts.A.w512.pieces)}: the model judged them by their start, and the rest did not count. At 128 words only {d.cuts.A.w128.long} were cut. You can see it by where the answer stands in its piece of 512 words. Meaning search found it, by quarter from the start, {byQuarter("w512", "meaning").map((x) => pc(x.found, x.n)).join(", ")} of the time; keyword search {byQuarter("w512", "keywords").map((x) => pc(x.found, x.n)).join(", ")}. Look up how much your embedding model reads before you choose a size.
            </p>
            <p>
              <strong>Overlap and sentences.</strong> Windows that overlap by half found <Points g={over} /> points more than plain windows of 128, with the budget the same; there are twice as many pieces to store and to search. Packing whole sentences changed <Points g={sent} />, but those pieces held {d.meanWords.s128} words on average, so four of them sent less than {B} words: the comparison is not quite fair to them.
            </p>
          </div>
        </Fold>

        <Fold title="Keywords, meaning, both" note="Which search, and why the questions matter as much as the search.">
          <div className={P}>
            <p>
              <strong>Keywords</strong> (BM25) score a piece by the question&rsquo;s words in it, rare words counting more. <strong>Meaning</strong> turns question and piece into vectors and compares their direction. <strong>Both</strong> merges the two lists by place (reciprocal rank fusion), so a piece high in either list rises.
            </p>
            <Table
              caption={`Pieces of 128 words: answer in the first k, of ${fmt(N)}`}
              first="Search"
              cols={["k = 1", "3", "4 (the budget)", "10", "20"]}
              bold={2}
              rows={(["keywords", "meaning", "meaning2", "both", "reorder"] as const).map((s) => ({ name: NAMES[s], cells: [1, 3, 4, 10, 20].map((k) => fmt(recallAt(s, k))) }))}
            />
            <p>
              Here a <em>point</em> is one question in a hundred. At the budget, keywords against meaning: <Points g={kwMe} /> points. Both against keywords: <Points g={boKw} />; against meaning: <Points g={boMe} />. On the book, keywords found {at("w128", "keywords", "B")}, meaning {at("w128", "meaning", "B")}, both {at("w128", "both", "B")} of {NB}. A second meaning model, bge-small, found {fmt(at("w128", "meaning2"))} on Wikipedia and {at("w128", "meaning2", "B")}{" "}on the book. And the meaning model had a head start on Wikipedia: its training data includes SQuAD 2.0&rsquo;s 87,599 training questions (other articles than ours). It still lost.
            </p>
            {rw ? (
              <>
                <p>
                  <strong>The catch: who wrote the questions.</strong> SQuAD&rsquo;s crowd workers wrote each question with its paragraph in front of them, and we did the same for the book. They were asked to use their own words, and copying was switched off, but on average {pc(meanOf(rw.overlap.before), 1)} of a question&rsquo;s words were also in its paragraph, which is exactly what BM25 rewards. Users do not have the passage. So, after seeing the results above, we had Qwen2.5-1.5B write the first {NQ} questions again in other words, without the passage. That share fell to {pc(meanOf(rw.overlap.after), 1)}. {rw.kept ? `${rw.kept} rewrites gave the answer away and were left as they were. ` : ""}
                </p>
                <Table
                  caption={`The first ${NQ} questions, 4 pieces of 128 words: answer in the prompt`}
                  first="Search"
                  cols={["As written", "In other words"]}
                  rows={(["keywords", "meaning", "both", "reorder"] as const).map((s) => ({ name: NAMES[s], cells: [origAt(s), rwAt(s)] }))}
                />
                <p>
                  This check was added after the main results, on {NQ} questions, by one model&rsquo;s rewriting, and nobody checked that each rewrite still asks the same thing; every search lost finds, so some rewrites may simply be worse questions. A lean, not a finding. It is the reason step 4 says to fuse both. Two rewrites: &ldquo;{rw.show[0].was}&rdquo; became &ldquo;{rw.show[0].now}&rdquo;, and &ldquo;{rw.show[1].was}&rdquo; became &ldquo;{rw.show[1].now}&rdquo;.
                </p>
              </>
            ) : null}
          </div>
        </Fold>

        <Fold title="Reordering, and what it costs" note="A slower model for the first 30 only.">
          <div className={P}>
            <p>
              A search model reads every piece once, when it is stored, and the question once; comparing them is a sum. A reordering model (a cross-encoder) reads the question and a piece <em>together</em>, which is better and far slower, so it only sees the first {d.rerankDepth} of the fused list. Its order replaces theirs.
            </p>
            <p>
              At 128 words the answer reached the prompt {fmt(at("w128", "reorder"))} times instead of {fmt(at("w128", "both"))}: <Points g={reBo} /> points. On the book, {at("w128", "reorder", "B")} instead of {at("w128", "both", "B")}. It took about {fmt(ms("w64"))} ms a question for pieces of 64 words, {fmt(ms("w128"))} for 128 and {fmt(ms("w256"))} for 256, on four CPU cores; a graphics card is many times faster. Keyword search took {d.cuts.A.w128.ms.keywords} ms a question, everything included, in plain Python. For meaning search we only timed reading the questions, 64 at a time: under {Math.ceil(d.cuts.A.w128.ms.meaning)} ms each, before any comparing.
            </p>
            <p>
              On the first {NQ} questions, reordering pieces of 64 words put the answer in the prompt {at("w64", "reorder", "A", NQ)} times (fused, before reordering: {at("w64", "both", "A", NQ)}), 128 words {at("w128", "reorder", "A", NQ)} ({at("w128", "both", "A", NQ)}), 256 words {at("w256", "reorder", "A", NQ)} ({at("w256", "both", "A", NQ)}).
            </p>
          </div>
        </Fold>

        <Fold title="From found to answered" note={`${NQ} questions, Qwen2.5-0.5B, nine ways of filling the prompt.`}>
          <div className={P}>
            <Table
              caption={`Right answers of ${NQ}; in brackets, the wider count; then how often the answer was in the prompt, and tokens sent`}
              first="Prompt"
              cols={["Right", "Found", "Tokens"]}
              bold={0}
              rows={(Object.keys(SETTING_NAMES) as Setting[]).map((s) => ({
                name: SETTING_NAMES[s],
                cells: [`${right(s)} (${wide(s)})`, s === "none" ? "–" : s === "gold" ? String(NQ) : String(split(s).rightFound + split(s).missed), fmt(d.answers[s].tokens)],
              }))}
            />
            <p>
              Handed the right paragraph, the model got {right("gold")} right; with no passage, {right("none")}. With the best search {right("reorder-w128")}: <Points g={reNone} /> points over none, and <Points g={goldRe} /> behind the right paragraph alone. Four pieces of 128 against one of 512: <Points g={bestVs512} />. Reordering found the passage {pts(reBo.mean)} points more often, but the answers it gained over the fused search came to <Points g={answerGap(d, "reorder-w128", "both-w128")} />: a better search did not carry through to this model in full.
            </p>
            <p>
              <strong>Found is not answered.</strong> Of its {NQ - right("reorder-w128")} wrong answers, {rs.notFound} had no piece with the answer and {rs.missed} had one and missed it. Even handed the right paragraph alone it missed {NQ - right("gold")}. <strong>Do the other pieces cost answers?</strong>{" "}After a review asked, we handed it the right paragraph again, this time with the three pieces the reordered search ranked highest that do not hold the answer, the paragraph at a place drawn at random: {right("crowd")} right instead of {right("gold")}, <Points g={crowd} /> points. So three likely-looking pieces beside the right one cost this small model about {Math.round((100 * (right("gold") - right("crowd"))) / right("gold"))}% of its right answers. We did not read the answers one by one; a rough check of one setting suggested that about half of such misses took a name or a date from another piece. A larger model is steadier, and fewer pieces or the best one last are the next things to test.
            </p>
            <p>
              <strong>How we marked.</strong> Right means that, lower case and without punctuation or &ldquo;a&rdquo;, &ldquo;an&rdquo;, &ldquo;the&rdquo;, the answer holds one of SQuAD&rsquo;s accepted answers as whole words. That misses near answers (&ldquo;{d.nearMiss.said}&rdquo; for &ldquo;{d.nearMiss.accepted}&rdquo;), so the wider count in brackets also takes an answer whose words overlap an accepted one by half or more (SQuAD&rsquo;s F1). That one is too kind instead: it also lets through some answers that name a wrong thing beside a right one. The truth lies between. Every comparison on this page points the same way by both counts, but by the wider one, reordering&rsquo;s gain in answers shrinks to {pts(wideGap("reorder-w128", "both-w128").mean)}.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-[0.875rem]">
              {ex.slice(0, 4).map((e) => (
                <li key={e.i}>
                  {e.q} <span className="text-ink-soft">Accepted: {e.accepted.join(" / ")}. No passage: &ldquo;{e.none}&rdquo;. Best search: &ldquo;{e["reorder-w128"]}&rdquo;.</span>
                </li>
              ))}
            </ul>
          </div>
        </Fold>

        <Fold title="The maths" note="BM25, cosine, fusion, and when a gap is more than luck.">
          <div className={P}>
            <p>
              <strong>1. BM25.</strong>{" "}For each word w of the question, a piece gets idf(w) &times; f(k1 + 1) / (f + k1(1 &minus; b + b &times; len/avg)), where f is how often w is in the piece, len its length and avg the average length. idf(w) = ln(1 + (N &minus; n + 0.5)/(n + 0.5)), N pieces, n of them with w: a word in every piece counts for almost nothing. k1 = 1.2 makes the tenth &ldquo;Tesla&rdquo; worth less than the first; b = 0.75 keeps long pieces from winning by length.
            </p>
            <p>
              <strong>2. Meaning.</strong> Question and piece become vectors q and p of 384 numbers, scaled to length 1. Their score is q &middot; p, the cosine of the angle between them. All pieces are read once, when stored; a question costs one reading and {fmt(d.cuts.A.w128.pieces)} sums.
            </p>
            <p>
              <strong>3. Fusion.</strong> A piece at place r in a list gets 1/(60 + r); its score is the sum over both lists. Places, not scores, so the two scales never have to agree.
            </p>
            <p>
              <strong>4. The budget.</strong>{" "}Pieces of s words, budget W: k = &lfloor;W/s&rfloor; pieces go in. Found at the budget = the share of questions whose answer is in one of those k. Recall at a fixed k favours large pieces, which cost more; at a fixed budget each size pays the same.
            </p>
            <p>
              <strong>5. Luck.</strong>{" "}Two searches are run on the same questions, so we count the questions only one finds. If the searches were alike, each such question could as well have gone the other way: the exact McNemar test. The range in brackets is Newcombe&rsquo;s interval for paired shares. &ldquo;Could be luck&rdquo; means the range holds zero or the test is above one in twenty. A point is one question in a hundred. The tests treat questions as separate, but many share an article ({fmt(N)} questions, {d.corpora.A.docs} articles), so the ranges are a little too narrow.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Your documents, your questions: how often each search finds the answer.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              Give it a folder of text files and a file of questions, each with a short quote from the documents that answers it. It cuts at several sizes, searches by keywords (no other library needed) and, with <Code>--meaning</Code>, by meaning and by both, and with <Code>--reorder</Code> reorders the first 30. It prints how often the quote reaches the prompt at your budget, how many quotes a border cuts, and the questions it missed, with what it found instead. Without files it runs a tiny made-up example. It needs Python 3.9 or newer, and only reads your files.{" "}
              <a href="/code/retrieval.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Your prompt has room for 1,500 words of passages. Pieces of 300 words found the answer for 70 of 100 questions, pieces of 100 words for 80. Your embedding model reads 512 tokens. Which do you keep, and what do you check?
              <Answer>
                At this budget the 100-word pieces put fifteen in the prompt and found 10 more of 100. Before you trust that, count the questions only one size finds. If it is 14 against 4, the exact test gives about 0.03, below one in twenty: keep the smaller pieces. If it were 12 against 4, it would give 0.08, and that could be luck: write more questions first. 300 words is about 400 tokens, inside what the model reads, so cutting off is not the reason here.
              </Answer>
            </li>
            <li>
              With the right passage handed over, your model gets 80 of 100 right. With your search, 55. The search finds the passage for 85. Where do the 25 lost answers come from, at least?
              <Answer>
                15 questions had no passage: those are lost unless the model knew the answer anyway. That leaves at least 10 lost with the passage there, because other pieces beside it misled the model, or the order did. So test fewer pieces, the best one last, and a stronger model, as well as a better search.
              </Answer>
            </li>
            <li>
              Fusion: a piece is 2nd by keywords and 40th by meaning; another is 9th in both. Which ranks higher after fusion with k = 60?
              <Answer>
                First: 1/62 + 1/100 = 0.0261. Second: 2 &times; 1/69 = 0.0290. The second wins: being good in both lists beats being very good in one.
              </Answer>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="A post, five papers, two model cards, a video.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <Out href="https://www.anthropic.com/news/contextual-retrieval">Anthropic, Introducing Contextual Retrieval</Out>: when not to search at all, and a cheap way to give each piece its context.
            </li>
            <li>
              <Out href="https://huggingface.co/papers/2104.08663">Thakur et al., BEIR</Out>: how searches trained on one set do on eighteen others, BM25 among them.
            </li>
            <li>
              <Out href="https://huggingface.co/papers/1901.04085">Nogueira and Cho, Passage Re-ranking with BERT</Out>: where reordering comes from.
            </li>
            <li>
              <Out href="https://huggingface.co/papers/2005.11401">Lewis et al., Retrieval-Augmented Generation</Out>: the paper that named it.
            </li>
            <li>
              <Out href="https://huggingface.co/papers/1606.05250">Rajpurkar et al., SQuAD</Out>: how the questions were written, which is why keywords do so well on them.
            </li>
            <li>The model cards of all-MiniLM-L6-v2 and ms-marco-MiniLM-L6-v2: what each was trained on, and how much text it reads.</li>
            <li>
              <Out href="https://www.youtube.com/watch?v=T-D1OfcDW1M">IBM Technology, What is Retrieval-Augmented Generation (RAG)?</Out> (YouTube): a short talk. We checked that it exists, but have not watched it.
            </li>
          </ul>
        </Fold>

        <Fold title="The words for it" note="What papers and manuals call the things on this page.">
          <dl className="prose-measure grid gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[1fr_1.4fr] sm:gap-y-1">
            {[
              ["finding passages, then answering from them", "retrieval-augmented generation (RAG)"],
              ["a piece of a document", "chunk"],
              ["search by shared words", "lexical or sparse retrieval, BM25"],
              ["search by meaning, with vectors", "dense retrieval, embeddings"],
              ["merging two lists by place", "reciprocal rank fusion (RRF), hybrid search"],
              ["a slower model that reorders the first results", "reranker, cross-encoder"],
              ["answer within the first k", "recall@k"],
            ].map(([a, b]) => (
              <div key={b} className="contents">
                <dt className="text-ink-soft">{a}</dt>
                <dd className="mb-1 font-semibold sm:mb-0">{b}</dd>
              </div>
            ))}
          </dl>
        </Fold>
      </div>

      <Fold title="Check yourself" note="Two questions. It marks itself.">
        <Check slug={lesson.slug} beats={CHECK} />
      </Fold>
    </>
  );

  return <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} lead={lead} tail={tail} />;
}
