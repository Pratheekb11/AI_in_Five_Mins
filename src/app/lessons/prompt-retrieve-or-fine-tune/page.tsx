import { readFileSync } from "node:fs";
import path from "node:path";
import { TeachTheBook } from "@/components/games/TeachTheBook";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { AdaptReel } from "@/components/machines/AdaptReel";
import type { CheckBeat } from "@/lib/check";
import {
  type AdaptData,
  bookView,
  fmt,
  minutes,
  percent,
  pWords,
  RECALL_KS,
  secs,
  tokensPerPass,
  wilson,
} from "@/lib/game/teachTheBook";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("prompt-retrieve-or-fine-tune")!;

export const metadata = lessonMetadata(lesson);

/* The full measurements stay on the server; the reel and the game get a small view of them. */
const d = readGameData<AdaptData>("adapt.json");
const v = bookView(d);
/* Shown on the page without the 43 questions' rows, which the downloaded file has in full. */
const code = readFileSync(path.join(process.cwd(), "public", "code", "prompt-retrieve-or-fine-tune.py"), "utf8").replace(
  /^QUESTIONS = \[\n[\s\S]*?\n\]$/m,
  "QUESTIONS = [\n    # 43 rows of (id, question, accepted answers, the book's answering sentence): in the downloaded file\n]",
);

/* Every number the copy quotes, read off the measurements. */
const n = v.n;
const c = v.cells;
const k = v.k;
const f = d.finetune;
const ft = v.ft;
const last = ft.asked.at(-1)!;
const before = ft.asked[0];
const AT3 = RECALL_KS.indexOf(3);
const t = v.tests;
const [lo21, hi21] = wilson(c.retrievePlain.right, n);
const extraIn = c.bm25Plain.medianIn - c.ask.medianIn;
/* Exercise 1: a thousand questions a day */
const DAY = 1000;
const retrievalDayS = (DAY * c.bm25Plain.medianMs) / 1000;
const wholeDayS = (v.whole.prefillMs + DAY * c.whole.medianMs) / 1000;
/* Exercise 2: how well it reads when the search found the passage, applied to every question */
const readRate = v.cross.embed.foundRight / v.recall.embed[AT3];
/* Exercise 3: re-indexing one passage */
const perPassageMs = v.indexMs / v.passages;

const SOURCES: Source[] = [
  {
    title: d.book.title,
    publisher: `${d.book.author} (${d.book.year}), Project Gutenberg ebook ${d.book.gutenberg}`,
    url: d.book.url,
    used: `The book every question is about: ${fmt(d.book.words)} words once Project Gutenberg's header and licence are cut, ${fmt(d.book.tokens)} tokens for this model. 42 of the ${n} questions were written from it before any model ran; the 43rd replaced one whose answer the book's title gave away.`,
    licence: "Public domain in the USA",
  },
  {
    title: "Qwen2.5-0.5B-Instruct",
    publisher: "Qwen team, Alibaba Cloud, on Hugging Face",
    url: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct",
    used: `The model that answered every question: the fp32 ONNX build at onnx-community for prompting and retrieval, PyTorch for fine-tuning and the whole book. Its config.json gives the ${fmt(d.contextLimit)}-token limit.`,
    licence: "Apache 2.0",
  },
  {
    title: "all-MiniLM-L6-v2",
    publisher: "sentence-transformers, on Hugging Face",
    url: "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2",
    used: `The meaning search: ${v.dims} numbers a passage. Its model card says input longer than 256 word pieces is cut off; our longest passage is 182.`,
    licence: "Apache 2.0",
  },
  {
    title: "Introducing Contextual Retrieval",
    publisher: "Anthropic (2024)",
    url: "https://www.anthropic.com/news/contextual-retrieval",
    used: "A vendor's engineering post: embedding models “can miss crucial exact matches”, which BM25 finds, and retrieval improves “by combining the embeddings and BM25 techniques”; a knowledge base under 200,000 tokens can go whole into the prompt, with prompt caching “reducing latency by > 2x and costs by up to 90%” on their API.",
  },
  {
    title: "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks",
    publisher: "Lewis et al., NeurIPS (2020)",
    url: "https://arxiv.org/abs/2005.11401",
    used: "Where the name RAG comes from: a model with a dense vector index of Wikipedia, searched by a neural retriever, set the state of the art on three open-domain question-answering tasks.",
  },
  {
    title: "Fine-Tuning or Retrieval? Comparing Knowledge Injection in LLMs",
    publisher: "Ovadia, Brief, Mishaeli & Elisha (2023)",
    url: "https://arxiv.org/abs/2312.05934",
    used: "Unsupervised fine-tuning against retrieval on knowledge-intensive tasks: “RAG consistently outperforms it”, models “struggle to learn new factual information through unsupervised fine-tuning”, and “exposing them to numerous variations of the same fact during training could alleviate this problem.”",
  },
  {
    title: "Does Fine-Tuning LLMs on New Knowledge Encourage Hallucinations?",
    publisher: "Gekhman et al. (2024)",
    url: "https://arxiv.org/abs/2405.05904",
    used: "Supervised fine-tuning on closed-book question answering: examples that bring new facts “are learned significantly slower” than ones the model already knows, and once learned “they linearly increase the model's tendency to hallucinate”.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "choice",
    prompt:
      "Your document assistant answers many questions wrongly. You paste the right page in by hand for the questions it missed, and now it gets most of them right. What do you fix first?",
    options: [
      "The search, which is not finding the right pages",
      "The model: switch to a bigger one that reads better",
      "The prompt: tell it to say “I don't know” when unsure",
    ],
    answer: 0,
    because: `If the model answers once the right page is in front of it, the reader is not the problem. Here, handed the passage that answers, it got ${c.goldPlain.right} of ${n}; with the meaning search's top ${k}, ${c.retrievePlain.right}. And an "I don't know" rule on top of retrieval took it down to ${c.retrievePlainIdk.right}, not up.`,
  },
  {
    kind: "match",
    prompt: "Match each result from this chapter's test to what it tells you.",
    pairs: [
      { left: `asked cold: ${c.ask.right} right, ${c.ask.madeUp} made up`, right: "a small model guesses rather than admits it does not know" },
      { left: `handed the right passage: ${c.goldPlain.right} right`, right: "the reader is good enough; look at the search" },
      { left: `rules and examples on retrieval: ${c.retrievePlain.right} down to ${c.retrieve.right}`, right: "test every rule and example you add" },
      { left: `trained on the book's text: ${last.hand} right`, right: "plain-text training did not teach these facts" },
    ],
    because: `All four are from one ${(ft.params / 1e9).toFixed(1)}-billion-weight model and ${n} questions, so they are leads to test on your own task, not laws.`,
  },
];

export default function PromptRetrieveOrFineTuneLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Teach the book",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Prompt, retrieve, <span className="text-teal-text">or fine-tune?</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">
            How do you make a model answer about things it never learned? One real question about a real book, asked five ways.
          </p>
          <AdaptReel view={v} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <TeachTheBook view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="adapt-chart" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="adapt-chart" className="display-md">
        What it means on Monday: the decision chart
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        Measured on one half-billion-weight model, one children&rsquo;s book and {n} questions: a small test, so read each number as a lead, not a
        law. With {n} questions, a difference of {v.luckUpTo} or fewer could be luck. Take the task your model gets wrong and go down the questions;
        stop at the first yes.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-teal border-l-4 pl-3">
          <strong>1. Does it need facts it was never trained on?</strong> Your documents, your customers, anything recent. Asked cold about the book, it
          got {c.ask.right} of {n}, hedged on {c.ask.dontKnow} and made up the other {c.ask.madeUp}. If yes, go on to 2; if not, skip to 4.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>2. Do the facts fit in the prompt?</strong> This book did: {fmt(d.book.tokens)} tokens, against the {fmt(d.contextLimit)} the model
          reads. Pasted in whole, it got {c.whole.right} of {n}. Read it once and reuse that reading (a <em>cached prefix</em>): {secs(v.whole.prefillMs)}{" "}
          once, then {secs(c.whole.medianMs)} a question. Many APIs sell the same reuse as <em>prompt caching</em>. Compare it with retrieval on your own
          questions: here keyword retrieval did better ({c.bm25Plain.right} against {c.whole.right}, p {pWords(t.wholeVsBm25.p)}).
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>3. Does the search find the right passage?</strong> Check it before you blame the model. The meaning search put the answering
          passage in its top {k} for {v.recall.embed[AT3]} of {n}; a keyword search (BM25) for {v.recall.bm25[AT3]}. Handed the right passage, the model
          got {c.goldPlain.right}. Try keyword search alongside meaning. (We wrote these questions looking at the book&rsquo;s sentences, which helps
          keyword search.)
        </li>
        <li className="border-yellow border-l-4 pl-3">
          <strong>4. Is the answer the wrong shape, or does it bluff?</strong> Prompt: rules and worked examples cut a typical answer from{" "}
          {c.ask.medianOut} tokens to {c.examples.medianOut}, and it said &ldquo;I don&rsquo;t know&rdquo; {c.examples.dontKnow} times instead of making
          things up, for {c.examples.medianIn - c.ask.medianIn} more prompt tokens. It added no facts: {c.examples.right} right. Test each rule and
          example you add: on top of retrieval, the rules alone kept {c.retrieveRules.right} of {c.retrievePlain.right}; rules and examples, one of which
          answers &ldquo;I don&rsquo;t know&rdquo;, left {c.retrieve.right}.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>5. Is it a behaviour that prompting cannot hold?</strong>{" "}A house style, a strict format. Fine-tuning is the usual tool for that: common
          practice, not tested here. What was tested: training on the book&rsquo;s plain text for {ft.passes} passes ({minutes(ft.trainSeconds)} on{" "}
          {ft.threads} CPU cores) taught few facts, {last.hand} of {n} on a hand check. Training on questions and answers, or on many rewordings of each
          fact, is a different recipe we did not try. Chapter 15 runs a fine-tune of its own.
        </li>
        <li className="border-ink/40 border-l-4 pl-3">
          <strong>6. Have you written your own questions and answers?</strong> Write them from your documents before you run anything, as we did for 42
          of these {n}, and score every change against them.
        </li>
      </ol>
      <table className="w-full table-fixed text-left text-[0.75rem] leading-snug sm:text-[0.8125rem]">
        <caption className="label text-ink-faint pb-1 text-left">What each way got and cost, per question (typical, the median)</caption>
        <thead>
          <tr className="border-ink/20 border-b">
            <th className="w-[40%] py-1 pr-1 font-semibold">Way</th>
            <th className="py-1 pr-1 font-semibold">Right of {n}</th>
            <th className="py-1 pr-1 font-semibold">Prompt tokens</th>
            <th className="py-1 font-semibold">Seconds</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-ink/10 border-b">
            <td className="py-1 pr-1">Ask cold</td>
            <td className="data py-1 pr-1">{c.ask.right}</td>
            <td className="data py-1 pr-1">{c.ask.medianIn}</td>
            <td className="data py-1">{(c.ask.medianMs / 1000).toFixed(1)}</td>
          </tr>
          <tr className="border-ink/10 border-b">
            <td className="py-1 pr-1">Rules + examples</td>
            <td className="data py-1 pr-1">{c.examples.right}</td>
            <td className="data py-1 pr-1">{c.examples.medianIn}</td>
            <td className="data py-1">{(c.examples.medianMs / 1000).toFixed(1)}</td>
          </tr>
          <tr className="border-ink/10 border-b">
            <td className="py-1 pr-1">
              Meaning search, top {k}
              <span className="text-ink-faint block text-[0.6875rem]">index once: {secs(v.indexMs)}</span>
            </td>
            <td className="data py-1 pr-1">{c.retrievePlain.right}</td>
            <td className="data py-1 pr-1">{c.retrievePlain.medianIn}</td>
            <td className="data py-1">{(c.retrievePlain.medianMs / 1000).toFixed(1)}</td>
          </tr>
          <tr className="border-ink/10 border-b">
            <td className="py-1 pr-1">
              Keyword search, top {k}
              <span className="text-ink-faint block text-[0.6875rem]">index once: {secs(d.bm25IndexMs)}</span>
            </td>
            <td className="data py-1 pr-1">
              {c.bm25Plain.right}
              {c.bm25Plain.hand !== c.bm25Plain.right ? <span className="text-ink-faint"> ({c.bm25Plain.hand})</span> : null}
            </td>
            <td className="data py-1 pr-1">{c.bm25Plain.medianIn}</td>
            <td className="data py-1">{(c.bm25Plain.medianMs / 1000).toFixed(1)}</td>
          </tr>
          <tr className="border-ink/10 border-b">
            <td className="py-1 pr-1">
              Whole book
              <span className="text-ink-faint block text-[0.6875rem]">read once: {secs(v.whole.prefillMs)}</span>
            </td>
            <td className="data py-1 pr-1">{c.whole.right}</td>
            <td className="data py-1 pr-1">{fmt(c.whole.medianIn)}</td>
            <td className="data py-1">{(c.whole.medianMs / 1000).toFixed(1)}</td>
          </tr>
          <tr>
            <td className="py-1 pr-1">
              Fine-tuned, asked cold
              <span className="text-ink-faint block text-[0.6875rem]">training once: {minutes(ft.trainSeconds)}</span>
            </td>
            <td className="data py-1 pr-1">
              {last.rule} <span className="text-ink-faint">({last.hand})</span>
            </td>
            <td className="py-1 pr-1">as cold</td>
            <td className="py-1">not timed</td>
          </tr>
        </tbody>
      </table>
      <p className="text-ink-faint text-[0.75rem] leading-snug">
        Right: by the scoring rule; in brackets, where it differs, after reading every answer by hand. Seconds are wall-clock on this site&rsquo;s build
        machine (4 CPU cores, one question at a time) and include writing the answer, which asked cold ran to the {v.maxNew}-token cap. All in
        transformers.js except the whole book (PyTorch, which can keep the book&rsquo;s reading between questions). The tuned model is the same size, so a
        question costs it what asking cold does; we did not time it.
      </p>
      <p className="label text-ink-faint pt-1">The same words a paper uses</p>
      <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[0.875rem] leading-snug sm:grid-cols-[auto_1fr] sm:gap-y-1">
        <dt className="font-semibold max-sm:mt-1.5">asking with no documents</dt>
        <dd>
          <em>closed-book</em> question answering
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">a confident wrong answer</dt>
        <dd>
          a <em>hallucination</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">worked examples in the prompt</dt>
        <dd>
          <em>few-shot prompting</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">search, then paste in</dt>
        <dd>
          <em>retrieval-augmented generation</em>, <em>RAG</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">search by meaning</dt>
        <dd>
          <em>dense</em> or <em>embedding</em> retrieval; by shared words, <em>sparse</em> or <em>keyword</em> retrieval, such as <em>BM25</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">how often the search finds it</dt>
        <dd>
          <em>recall@k</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">reusing the reading of a long start</dt>
        <dd>
          a <em>KV cache</em> or <em>prefix cache</em>; on an API, <em>prompt caching</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">training a trained model further</dt>
        <dd>
          <em>fine-tuning</em>; on plain text, <em>unsupervised</em> fine-tuning; one pass over the data, an <em>epoch</em>
        </dd>
      </dl>
    </section>
  );

  const tail = (
    <>
      <div data-section="deeper" className="space-y-4">
        <Fold title="The maths, step by step" note="The score, the two searches, luck, the token bill, and the fine-tune.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. The score.</strong>{" "}Only the model&rsquo;s first answer counts: if it goes on to write a new &ldquo;Q:&rdquo; of its own,
              copying the worked examples, the text is cut there. An answer is right if, lower-cased with punctuation turned to spaces, it contains
              one of the question&rsquo;s accepted answers as whole words. It &ldquo;said it did not know&rdquo; if it says so in so many words,
              including &ldquo;the book does not explicitly state&rdquo;. Then every answer the rule marked right was read by hand, and so were the
              wrong ones of every retrieval way and the whole book: {d.audit.scoredRightButWrong.length}{" "}of the fine-tuned model&rsquo;s right
              answers only used the key word inside a wrong one (&ldquo;a hollow log&rdquo; for a hollow tree), and{" "}
              {d.audit.scoredWrongButRight.length}{" "}keyword-search answer was right in other words (&ldquo;by jumping&rdquo;). Both counts are kept.
            </p>
            <p>
              <strong>2. The two searches.</strong> The book was cut into {v.passages} passages of at most {v.chunkWords} words, sentence by sentence.
              The <em>meaning search</em> turns each passage, and the question, into {v.dims} numbers with an embedding model and ranks passages by the
              cosine of the angle between them. The <em>keyword search</em>, BM25, scores a passage by the question&rsquo;s words it contains: a word
              counts for more the rarer it is in the book, repeats count for less and less, and long passages are evened out (k<sub>1</sub> ={" "}
              {d.bm25.k1}, b = {d.bm25.b}, set before scoring and not tuned). How often the answering passage was in the top k:
            </p>
            <table className="w-full text-left text-[0.8125rem]">
              <thead>
                <tr className="border-ink/20 border-b">
                  <th className="py-1 pr-2 font-semibold">top k</th>
                  {RECALL_KS.map((kk) => (
                    <th key={kk} className="py-1 pr-2 font-semibold">
                      {kk}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-ink/10 border-b">
                  <td className="py-1 pr-2">meaning</td>
                  {v.recall.embed.map((x, i) => (
                    <td key={i} className="data py-1 pr-2">
                      {x}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-1 pr-2">keyword</td>
                  {v.recall.bm25.map((x, i) => (
                    <td key={i} className="data py-1 pr-2">
                      {x}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
            <p>
              Indexing took {secs(v.indexMs)} for the meaning search; a search, about {secs(v.searchMs)}. The keyword search&rsquo;s word counts took {secs(d.bm25IndexMs)}, and a search under a millisecond. Our
              questions were written looking at the sentences that answer them, so they share the book&rsquo;s words more than a stranger&rsquo;s
              questions might: that helps the keyword search, and this test cannot say by how much. BM25 was added after review, as a check on the
              search; the meaning search with rules and examples ({c.retrieve.right} right) was the retrieval planned from the start.
            </p>
            <p>
              <strong>3. Search or reader?</strong> With the meaning search, of the {v.recall.embed[AT3]} questions whose passage was found the model
              got {v.cross.embed.foundRight} right; of the {v.cross.embed.missedRight + v.cross.embed.missedWrong} it did not find, {v.cross.embed.missedRight}{" "}
              (from other passages that mention the same thing). With the keyword search, {v.cross.bm25.foundRight} of {v.recall.bm25[AT3]} and{" "}
              {v.cross.bm25.missedRight} of {v.cross.bm25.missedRight + v.cross.bm25.missedWrong}. Handed the one passage that holds the answer:{" "}
              {c.goldPlain.right}.
            </p>
            <p>
              <strong>4. Luck.</strong> Each way answered the same {n} questions, so two ways are compared question by question: only the questions
              where they disagree say anything, and the exact McNemar test asks how likely a split that lopsided would be if each disagreement were a
              coin toss (the p-value). Even when every disagreement goes one way, a difference of {v.luckUpTo} or fewer gives p of 0.05 or more.
              Keyword against meaning, passage found: {v.foundTest.b} against {v.foundTest.a}, p {pWords(v.foundTest.p)}. Right answers:{" "}
              {t.bm25VsEmbed.b} against {t.bm25VsEmbed.a}, p {pWords(t.bm25VsEmbed.p)}, which could be luck. The right passage against the meaning
              search: {t.goldVsEmbed.b} against {t.goldVsEmbed.a}, p {pWords(t.goldVsEmbed.p)}. The whole book against the keyword search:{" "}
              {t.wholeVsBm25.b} against {t.wholeVsBm25.a}, p {pWords(t.wholeVsBm25.p)}; against the meaning search, {t.wholeVsEmbed.b} against{" "}
              {t.wholeVsEmbed.a}, p {pWords(t.wholeVsEmbed.p)}. On its own, {c.retrievePlain.right} of {n} has a 95% Wilson interval of about {lo21} to{" "}
              {hi21}.
            </p>
            <p>
              <strong>5. The token bill.</strong> A typical prompt asked cold was {c.ask.medianIn} tokens; with rules and examples,{" "}
              {c.examples.medianIn}; with {k} passages, {c.bm25Plain.medianIn}; with the whole book, {fmt(c.whole.medianIn)}. Without reuse, the
              model reads every one of those tokens for every question. With a cached prefix the book is read once ({fmt(v.whole.prefixTokens)} tokens,{" "}
              {secs(v.whole.prefillMs)}{" "}here, and less when the download script repeated it: the one-off cost moves with the machine&rsquo;s load)
              and each question adds only its own few tokens and its answer ({secs(c.whole.medianMs)} here). Answers
              cost too: asked cold, the model wrote {fmt(d.summary.ask.totalOut)} tokens for {n} questions; with the rules,{" "}
              {fmt(d.summary.examples.totalOut)}.
            </p>
            <p>
              <strong>6. The fine-tune.</strong> The book&rsquo;s plain text, in {f.blocks} blocks of {f.block} tokens ({fmt(tokensPerPass(d))}{" "}
              tokens a pass, the last block overlapping the one before), with the loss the model was pretrained with: the average of &minus;log p(next
              token). {f.optimizer} ({f.lr}), {f.stepBlocks} blocks a step, all {fmt(f.params)} weights, {f.dtype}, {f.threads} threads, seed {f.seed}.
              Mean loss over each pass: {ft.losses.map((x) => x.toFixed(2)).join(", ")}. A loss L means the right next token got, on average (the
              geometric mean), a chance of e<sup>&minus;L</sup>: {percent(Math.exp(-ft.losses[0]))} in the first pass,{" "}
              {percent(Math.exp(-ft.losses.at(-1)!))} in the last. Right of {n} asked cold, by the rule (by hand):{" "}
              {ft.asked.map((p) => `${p.epoch === 0 ? "untrained" : `after ${p.epoch}`}: ${p.rule} (${p.hand})`).join("; ")}. With the rules prompt:{" "}
              {ft.asked.map((p) => `${p.rulesRule} (${p.rulesHand})`).join(", ")}. It said it did not know more after
              training: asked cold, {before.dontKnowHand} times untrained, {last.dontKnowHand} after {last.epoch} passes (the regex matched{" "}
              {last.dontKnow}; {last.dontKnow - last.dontKnowHand}{" "}of those were the phrase inside a made-up answer, such as &ldquo;some unknown
              force&rdquo;). Twenty general questions (capitals,
              planets and the like): {ft.general.before} right before, {ft.general.after} after, though not the same ones. Memory at its peak, about{" "}
              {ft.peakMemoryGB} GB, against {((4 * f.params) / 1e9).toFixed(1)} GB for the weights alone: training keeps a gradient and two optimizer
              averages for every weight.
            </p>
          </div>
        </Fold>

        <Fold title="Rules, examples and retrieval: what did what" note="Four prompts on the same passages, measured after review.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              The retrieval planned from the start pasted the meaning search&rsquo;s {k} passages in with the rules (&ldquo;{d.rules}&rdquo;) and the
              same three worked examples, one of them answered &ldquo;I don&rsquo;t know&rdquo;. It got {c.retrieve.right} right and gave up on{" "}
              {c.retrieve.dontKnow}. Taking pieces away, on the same passages:
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                a plain instruction, &ldquo;answer in a few words&rdquo;: {c.retrievePlain.right} right, {c.retrievePlain.dontKnow} gave up;
              </li>
              <li>
                the rules without the examples: {c.retrieveRules.right} right, {c.retrieveRules.dontKnow} gave up (p {pWords(t.rulesVsPlain.p)} against
                plain);
              </li>
              <li>
                plain, plus the one sentence &ldquo;If you do not know, reply: I don&rsquo;t know.&rdquo;: {c.retrievePlainIdk.right} right,{" "}
                {c.retrievePlainIdk.dontKnow} gave up (p {pWords(t.idkVsPlain.p)});
              </li>
              <li>
                the rules and the examples: {c.retrieve.right} right, {c.retrieve.dontKnow} gave up (p {pWords(t.rulesExVsPlain.p)}).
              </li>
            </ul>
            <p>
              So the rules alone cost nothing here, and the examples did the damage: shown a worked example that answers &ldquo;I don&rsquo;t
              know&rdquo;, this small model gave up even with the answer in front of it. That is one model on one book; a larger model may weigh the same
              examples differently. The lesson that travels is to test each rule and each example on your own questions, rather than adding them
              because they sound careful.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="The same book, questions, prompts and both searches, in PyTorch. About a 1 GB download.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It downloads the book from Project Gutenberg and the two models from Hugging Face, builds both searches, and asks all {n}{" "}questions with
              the rules prompt, with each search&rsquo;s passages, and with the right passage, printing each score. Add <code className="font-data">--ask</code>{" "}
              for the slow cold ask, <code className="font-data">--whole</code> for the whole book with its reading reused, and{" "}
              <code className="font-data">--finetune 3</code> to train on the book for three passes and ask again (about 12 GB of memory, 4 minutes a pass
              on 4 cores).{" "}
              <a href="/code/prompt-retrieve-or-fine-tune.py" download className="underline underline-offset-2">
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
              At {fmt(DAY)} questions a day, how long does the model spend a day with keyword retrieval ({secs(c.bm25Plain.medianMs)} a typical question)
              against the whole book read once and reused ({secs(v.whole.prefillMs)} once, then {secs(c.whole.medianMs)} a question)?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Retrieval: {fmt(DAY)} × {(c.bm25Plain.medianMs / 1000).toFixed(1)} s = {minutes(retrievalDayS)}. Whole book:{" "}
                {(v.whole.prefillMs / 1000).toFixed(0)} s + {fmt(DAY)} × {(c.whole.medianMs / 1000).toFixed(1)} s = {minutes(wholeDayS)}. Close: once the
                book&rsquo;s reading is kept, a question costs little more than with retrieval. Without the reuse, each question would read all{" "}
                {fmt(v.whole.prefixTokens)} tokens again, about {secs(v.whole.prefillMs)} each on this machine. Retrieval&rsquo;s prompt is{" "}
                {fmt(extraIn)}{" "}tokens longer than asking cold; on an API, price both with your provider&rsquo;s rates for fresh and for cached input.
              </details>
            </li>
            <li>
              When the meaning search found the passage, the model got {v.cross.embed.foundRight} of {v.recall.embed[AT3]} right. If every search found
              it and the model read as well as that every time, how many of the {n} would you expect?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                {v.cross.embed.foundRight} ÷ {v.recall.embed[AT3]} = {percent(readRate)}, and {percent(readRate)} of {n} is about {Math.round(readRate * n)}.
                Handed the right passage, the build measured {c.goldPlain.right}. So most of the gap between {c.retrievePlain.right} and{" "}
                {c.goldPlain.right} is the search: improve it before reaching for a bigger model.
              </details>
            </li>
            <li>
              A new edition changes one passage of the book. What must you redo to keep each way up to date, and how long did that take here?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Retrieval: index the one changed passage again, about {Math.round(perPassageMs)} milliseconds for the meaning search (the whole index took{" "}
                {secs(v.indexMs)} for {v.passages}). The whole book: read it once more, {secs(v.whole.prefillMs)}. Prompting: nothing, as the prompt holds
                no facts. Fine-tuning: train again; here {ft.passes} passes took {minutes(ft.trainSeconds)}, and training cannot cleanly remove the old
                fact, only train over it.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="Three readings, each checked against what this chapter measured.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <a href="https://www.anthropic.com/news/contextual-retrieval" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                Anthropic, Introducing Contextual Retrieval
              </a>
              : a vendor&rsquo;s engineering post. Read the part on BM25, which finds the exact words an embedding can miss, and the note that a small
              enough knowledge base can simply go into the prompt with prompt caching: the same two branches as this chapter&rsquo;s chart.
            </li>
            <li>
              <a href="https://arxiv.org/abs/2312.05934" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                Ovadia et al., Fine-Tuning or Retrieval?
              </a>
              : the same comparison across several knowledge-intensive tasks. Watch for their finding that many rewordings of each fact help
              fine-tuning learn it, the recipe this chapter did not try.
            </li>
            <li>
              <a href="https://arxiv.org/abs/2405.05904" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                Gekhman et al., Does Fine-Tuning LLMs on New Knowledge Encourage Hallucinations?
              </a>
              : supervised fine-tuning on questions and answers. New facts are learned slowly, and once learned they make the model more likely to make
              things up.
            </li>
          </ul>
        </Fold>
      </div>

      <Fold title="Check yourself" note="Two questions. It marks itself.">
        <Check slug={lesson.slug} beats={CHECK} />
      </Fold>
    </>
  );

  return <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} lead={lead} tail={tail} />;
}
