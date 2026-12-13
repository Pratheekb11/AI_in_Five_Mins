import { readFileSync } from "node:fs";
import path from "node:path";
import { CountOrLearn } from "@/components/games/CountOrLearn";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { CountReel } from "@/components/machines/CountReel";
import type { CheckBeat } from "@/lib/check";
import { type BigramData, chanceOf } from "@/lib/game/countOrLearn";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { videoFor } from "@/lib/videos";

const lesson = getLesson("counting-to-neural-net")!;
const video = videoFor("counting-to-neural-net")!;

export const metadata = lessonMetadata(lesson);

const data = readGameData<BigramData>("bigram.json");
const code = readFileSync(path.join(process.cwd(), "public", "code", "counting-to-neural-net.py"), "utf8");

/* Every number the copy quotes, read off the shipped measurements. */
const fmt = (n: number) => n.toLocaleString("en-GB");
const pc = (loss: number) => `${chanceOf(loss).toFixed(1)}%`;
const V = data.corpus.alphabet.length;
const blind = pc(data.blind);
const back = (n: number) => data.lengths.find((l) => l.back === n)!;
const pairLoss = back(1).heldOut!;
const best = back(3);
const [net, longer] = data.nets;
const never = data.seen.find((s) => s.id === "never")!;
const unseenFive = back(5).unseenLeadIns;
const share = (n: number) => Math.round((100 * n) / data.evalPositions);
const smooth = (k: number) => data.smoothing.find((s) => s.k === k)!;
const words = data.pairs.unseen.map((u) => `"${u.word}"`).join(" and ");
const t = data.pairs.rows.find((r) => r.after === "t")!;
const lastNet = data.net.curve.at(-1)!;
const child = data.example.leadIns.at(-1)!;

const SOURCES: Source[] = [
  {
    title: "Alice's Adventures in Wonderland",
    publisher: "Lewis Carroll, via Project Gutenberg",
    url: "https://www.gutenberg.org/ebooks/11",
    used: `Every table counted on the first ${fmt(data.corpus.train)} characters; every score on ${fmt(data.evalPositions)} letters of the last ${fmt(data.corpus.heldOut)}, never counted or trained on.`,
    licence: "Public domain",
  },
  {
    title: "The spelled-out intro to language modeling: building makemore",
    publisher: "Andrej Karpathy",
    url: "https://www.youtube.com/watch?v=PaCmpygFfXo",
    used: "The order of this chapter: a count table, fake counts, then a one-layer net trained to the same answer.",
  },
  {
    title: "A Neural Probabilistic Language Model",
    publisher: "Bengio, Ducharme, Vincent & Jauvin, JMLR (2003)",
    url: "https://www.jmlr.org/papers/volume3/bengio03a/bengio03a.pdf",
    used: "Why nets replaced count tables: a sequence never seen gets a sensible bet when it is made of words like ones seen before. On two large corpora their net beat the best count tables and used longer lead-ins. This page measures one small book, where it did not.",
  },
  {
    title: "Speech and Language Processing, chapter 3: N-gram Language Models",
    publisher: "Jurafsky & Martin (3rd edition draft)",
    url: "https://web.stanford.edu/~jurafsky/slp3/3.pdf",
    used: "The textbook names: n-gram, add-k smoothing, perplexity.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Which would you reach for first?",
    buckets: [
      { id: "count", label: "A count table", hint: "fast, exact on what it counted" },
      { id: "net", label: "A neural net", hint: "learns, then generalises" },
    ],
    items: [
      { id: "baseline", text: "The first number to beat, before training anything", bucket: "count" },
      { id: "short", text: "Predicting from the last letter or two, with plenty of text", bucket: "count" },
      { id: "long", text: "Predicting from the last thousand words", bucket: "net" },
      { id: "huge", text: "Billions of words, where nearly every long lead-in is new", bucket: "net" },
    ],
    because: `Counting is exact where it has counted: on this book the 3-letter table scored ${pc(best.heldOut!)} on new pages, ahead of chapter 7's net at ${pc(net.heldOut)}. A thousand words back, almost every lead-in is one nobody ever counted, and a table needs a hand-built fallback for each; a net learns to cope. Bengio et al. found nets ahead of the best count tables on two large text collections.`,
  },
  {
    kind: "choice",
    prompt: "A table scores well on the text it counted and infinitely badly on new text. What is wrong?",
    options: [
      "It bets 0% on a letter the new text has",
      "It counted too little of the book",
      "It needs to be a neural net instead",
    ],
    answer: 0,
    because: `One letter it gave 0% makes the surprise infinite, and an average with infinity in it is infinite. Here the pairs in ${words} were never counted. A pinch of fake counts fixed it: ${pc(smooth(0.1).heldOut!)} on new pages with 0.1 in every cell.`,
  },
];

export default function CountingToNeuralNetLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Tune the tables",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Before the net, <span className="text-pink-text">just count</span>
          </h1>
          <p className="text-ink-soft text-[0.9375rem] leading-snug [text-wrap:pretty]">
            A language model bets on what comes next, as in chapter 1. The
            simplest one needs no knobs at all: count which letter follows
            which, and bet in proportion.
          </p>
          <CountReel data={data} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <CountOrLearn data={data} />,
    },
  ];

  const tail = (
    <>
      <section aria-labelledby="count-rules" className="plate prose-measure mb-4 space-y-3 p-4 sm:p-5">
        <h2 id="count-rules" className="display-md">
          Where to start, on Monday
        </h2>
        <ul className="space-y-2 text-[0.9375rem] leading-snug">
          <li>
            <strong>Count first.</strong> The 3-letter table scored {pc(best.heldOut!)}{" "}on
            new pages; chapter 7&rsquo;s net, {pc(net.heldOut)}, and {pc(longer.heldOut)}{" "}
            trained four times longer. A net that cannot beat the counts is not
            earning its keep.
          </li>
          <li>
            <strong>Never bet exactly 0%.</strong> One pair never counted, in {words},
            made the whole score infinite. Add a pinch of fake counts. A net
            never bets exactly 0%.
          </li>
          <li>
            <strong>Counting runs out.</strong> Past 3 letters back, too many
            lead-ins on new pages were counted never, or barely: with 5 back,{" "}
            {share(unseenFive)}% were never counted at all.
          </li>
          <li>
            <strong>Nets win with more text and longer lead-ins.</strong> They
            need no fallback for a lead-in nobody counted. On one small book,
            that was not enough to win.
          </li>
        </ul>
        <p className="label text-ink-faint pt-1">The same words a paper uses</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[0.875rem] leading-snug">
          <dt className="font-semibold">pair table</dt>
          <dd>a <em>bigram</em> model; with n letters back, an <em>n-gram</em> model</dd>
          <dt className="font-semibold">lead-in</dt>
          <dd>the <em>context</em></dd>
          <dt className="font-semibold">fake counts</dt>
          <dd><em>add-k smoothing</em> (add-one, or Laplace, when k is 1)</dd>
          <dt className="font-semibold">the number to beat</dt>
          <dd>the <em>baseline</em></dd>
          <dt className="font-semibold">falling back to fewer letters</dt>
          <dd><em>backoff</em>, or <em>interpolation</em></dd>
        </dl>
      </section>

      <div data-section="deeper" className="space-y-4">
        <Fold title="The maths, step by step" note="Counting, smoothing, and why the net lands on the counts.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. Counts become bets.</strong> With{" "}
              <span className="font-data">c(a, b)</span> the times b followed a,
              the bet on b after a is{" "}
              <span className="font-data">c(a, b) / Σ c(a, ·)</span>. After
              &ldquo;t&rdquo;: <span className="font-data">{fmt(t.top[0][1])} / {fmt(t.total)}</span>{" "}
              = {((100 * t.top[0][1]) / t.total).toFixed(1)}% on &ldquo;h&rdquo;.
              That share is the bet that makes the counted text most likely:
              no other table scores better on the pages it counted.
            </p>
            <p>
              <strong>2. Loss is surprise.</strong> As in chapter 1, each real
              next letter costs <span className="font-data">−ln p</span>, and the
              loss is the average. The game shows <span className="font-data">e^−loss</span>,
              the typical bet on the real letter. Betting evenly on {V}{" "}
              characters scores ln {V} = {data.blind.toFixed(3)}, so {blind}. A
              bet of 0 costs <span className="font-data">−ln 0 = ∞</span>, and
              one infinity makes the average infinite: that is the raw pair
              table on new pages.
            </p>
            <p>
              <strong>3. Fake counts.</strong> Add k to every cell:{" "}
              <span className="font-data">(c(a, b) + k) / (Σ c(a, ·) + k·{V})</span>.
              Nothing is 0 any more; with k = {data.pinch} the pair table
              scores {pairLoss.toFixed(3)}, so {pc(pairLoss)}. A small k barely
              moves a row counted thousands of times and takes a little from it
              for the cells counted never. A rare row gives up far more: after
              &ldquo;{child.text}&rdquo; ({fmt(child.counted)} counts), {data.pinch}{" "}
              in each of {V} cells is {(data.pinch * V).toFixed(1)} fake counts. A
              large k pulls every row towards an even bet: at k = 1,000 the pair
              table falls to {pc(smooth(1000).heldOut!)}.
            </p>
            <p>
              <strong>4. More letters back.</strong> An n-letter table has up
              to {V}<sup>n</sup> rows. With 3 letters back {fmt(back(3).leadIns)}{" "}
              distinct lead-ins appear in training, with 5 back{" "}
              {fmt(back(5).leadIns)}, spread over the same{" "}
              {fmt(data.corpus.train)} characters. Rows get thinner as they
              multiply. An empty row bets evenly, exactly {blind}; a thin one is
              mostly fake counts. Real systems fall back to fewer letters when a
              row is thin (<em>backoff</em>), which is why the 3-letter table
              beat the 5-letter one even on the lead-ins it never counted.
            </p>
            <p>
              <strong>5. The same table, learned.</strong> Give the net one
              knob <span className="font-data">W[a, b]</span> per pair. Its bets
              after a are the <em>softmax</em> of row a:{" "}
              <span className="font-data">p(b | a) = e^W[a,b] / Σ e^W[a,·]</span>.
              In code, a is fed in as a <em>one-hot</em> vector (all zeros, a 1
              at a), and multiplying it by W picks out row a: one layer, no
              bend. With N training pairs and N_a of them starting with a, the
              blame on each knob is{" "}
              <span className="font-data">(N_a · p(b | a) − c(a, b)) / N</span>,
              so the nudges stop only when every bet equals its share of the
              counts. After {fmt(lastNet.step)} nudges at learning rate{" "}
              {data.net.learningRate} on all the pairs at once, no bet was more
              than {(100 * data.net.maxGap).toFixed(1)}{" "}points from its share,
              and on new pages it scored {lastNet.heldOut.toFixed(3)}, the same
              as the table with {data.pinch}{" "}fake counts. It never reaches the
              raw counts exactly: a never-counted pair&rsquo;s bet only shrinks
              towards 0 (&ldquo;h&rdquo; after &ldquo;d&rdquo; ends at{" "}
              {Number((100 * data.net.dh).toPrecision(2))}%), so stopping early
              acts like a pinch of fake counts.
            </p>
            <p>
              <strong>6. Why bother, then.</strong>{" "}Reading one letter back, a
              net can only rediscover the table. With more letters, a table
              treats every lead-in as its own row and knows nothing about one
              it never counted, while a net reads lead-ins through shared knobs
              (chapter 1&rsquo;s embeddings) and still bets sensibly. On this
              book that was worth {pc(never.net)} against {pc(never.table)} for
              the 5-letter table, yet the plain 3-letter table did better again
              ({pc(never.three)}). Bengio et al. (2003) made the case on two
              large text collections, with words: there the net beat the best
              count tables and kept gaining from longer lead-ins.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="All of it in about 100 lines of NumPy, in two seconds.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It counts, prints missions 1 and 2, mission 3&rsquo;s two tables
              on the lead-ins the 5-letter table never counted, and trains the
              one-layer net from zero. The 5-letter net is chapter 7&rsquo;s
              script. The page scores {fmt(data.evalPositions)}{" "}
              sampled letters of the last tenth; the script scores every one,
              so its numbers differ a little and the shape does not. Then try
              add-k on the 3-letter table instead of the pair table.{" "}
              <a href="/code/counting-to-neural-net.py" download className="underline underline-offset-2">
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
              A pair table over 27 characters (the 26 letters and a full stop,
              as in Karpathy&rsquo;s names). How many cells, and what does it
              score before it has counted anything, with fake counts?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                27 × 27 = 729 cells. With nothing counted, every row is fake
                counts only, so every bet is 1/27 and the loss is ln 27 ≈ 3.30.
              </details>
            </li>
            <li>
              After &ldquo;q&rdquo; the counted part of the book has {fmt(data.pairs.rows[0].total)} pairs:{" "}
              {data.pairs.rows[0].top[0][1]}{" "}&ldquo;qu&rdquo; and 1 &ldquo;q.&rdquo;.
              With k = 1 over {V}{" "}characters, what is the bet on &ldquo;u&rdquo;?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                ({data.pairs.rows[0].top[0][1]} + 1) / ({data.pairs.rows[0].total} + {V}) ={" "}
                {(((data.pairs.rows[0].top[0][1] + 1) / (data.pairs.rows[0].total + V)) * 100).toFixed(1)}%,
                down from {((100 * data.pairs.rows[0].top[0][1]) / data.pairs.rows[0].total).toFixed(1)}%.
                A rare row gives up a lot to fake counts; a row counted
                thousands of times gives up almost nothing.
              </details>
            </li>
            <li>
              Your new model scores {longer.heldOut.toFixed(2)} on held-out
              text. A 3-letter count table on the same split scores{" "}
              {best.heldOut!.toFixed(2)}. What do you report?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                That it does not beat the baseline yet. Those are this
                page&rsquo;s own numbers: chapter 7&rsquo;s net trained four
                times longer, against the 3-letter table. Then look
                where it loses, as mission 3 did, before making it bigger.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note={video.why}>
          <div className="space-y-4">
            <VideoPanel video={video} />
            <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
              <li>
                <a
                  href="https://web.stanford.edu/~jurafsky/slp3/3.pdf"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline underline-offset-2"
                >
                  Jurafsky &amp; Martin, N-gram Language Models
                </a>
                : the textbook chapter. Read the parts on perplexity and
                smoothing; it is the same table with words instead of letters.
              </li>
              <li>
                <a
                  href="https://www.jmlr.org/papers/volume3/bengio03a/bengio03a.pdf"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline underline-offset-2"
                >
                  Bengio et al. (2003), A Neural Probabilistic Language Model
                </a>
                : the paper that made the case for nets over count tables, on
                two large text collections. Its abstract and introduction say
                why counting runs out.
              </li>
            </ul>
          </div>
        </Fold>
      </div>

      <Fold title="Check yourself" note="Two questions. It marks itself.">
        <Check slug={lesson.slug} beats={CHECK} />
      </Fold>
    </>
  );

  return <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} tail={tail} />;
}
