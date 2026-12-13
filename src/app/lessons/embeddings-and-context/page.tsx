import { readFileSync } from "node:fs";
import path from "node:path";
import { SizeTheLookup } from "@/components/games/SizeTheLookup";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { LookupReel } from "@/components/machines/LookupReel";
import type { CheckBeat } from "@/lib/check";
import type { BigramData } from "@/lib/game/countOrLearn";
import { chanceOf, type EmbedData } from "@/lib/game/sizeTheLookup";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { videoFor } from "@/lib/videos";

const lesson = getLesson("embeddings-and-context")!;
const video = videoFor("embeddings-and-context")!;

export const metadata = lessonMetadata(lesson);

const data = readGameData<EmbedData>("embed.json");
const bigram = readGameData<BigramData>("bigram.json");
const code = readFileSync(path.join(process.cwd(), "public", "code", "embeddings-and-context.py"), "utf8");

/* Every number the copy quotes, read off the shipped measurements. */
const fmt = (n: number) => n.toLocaleString("en-GB");
const pc = (loss: number) => `${chanceOf(loss).toFixed(1)}%`;
const V = data.corpus.alphabet.length;
const HIDDEN = 128;
const size = (n: number) => data.sizes.find((s) => s.size === n)!;
const back = (n: number) => data.backs.find((b) => b.back === n)!;
const longest = data.backs.at(-1)!;
const never = bigram.seen.find((s) => s.id === "never")!;
const word = (a: string, b: string) => data.words.find((w) => w.a === a && w.b === b)!.cos.toFixed(2);
const pair = (p: string) => {
  const bySeed = data.pairs.find((x) => x.pair === p)!.bySeed;
  return (bySeed.reduce((a, s) => a + s.cos, 0) / bySeed.length).toFixed(2);
};
const enders = pair("?!");
const th = pair("th");
const ab = pair("ab");
const follow = (c: string) => data.follows.find((f) => f.ch === c)!;
const quoted = (c: string) => `${Math.round((100 * follow(c).quote) / follow(c).total)}%`;
const fiveUnseen = bigram.lengths.find((l) => l.back === 5)!.unseenLeadIns;
const knobs = (d: number, n: number) => V * d + n * d * HIDDEN + HIDDEN + HIDDEN * V + V;
const punct = data.groups.find((g) => g.id === "punctuation")!;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

const SOURCES: Source[] = [
  {
    title: "Alice's Adventures in Wonderland",
    publisher: "Lewis Carroll, via Project Gutenberg",
    url: "https://www.gutenberg.org/ebooks/11",
    used: `Every net trained on the first ${fmt(data.corpus.train)} characters; every score on ${fmt(data.evalPositions)} letters of the last tenth, never trained on.`,
    licence: "Public domain",
  },
  {
    title: "Building makemore Part 2: MLP",
    publisher: "Andrej Karpathy",
    url: "https://www.youtube.com/watch?v=TCH_1BHY58I",
    used: "The net of this chapter: a lookup table of numbers per character, read side by side into one hidden layer. The 2-number map is his experiment, rerun on Alice.",
  },
  {
    title: "A Neural Probabilistic Language Model",
    publisher: "Bengio, Ducharme, Vincent & Jauvin, JMLR (2003)",
    url: "https://www.jmlr.org/papers/volume3/bengio03a/bengio03a.pdf",
    used: "The idea that a learned feature vector per word lets a net bet sensibly on sequences it never saw, because similar words get similar vectors.",
  },
  {
    title: "GloVe: Global Vectors for Word Representation",
    publisher: "Pennington, Socher & Manning, EMNLP (2014)",
    url: "https://aclanthology.org/D14-1162/",
    used: `The word vectors (6B tokens, 50 numbers per word) behind the closer's "hot" and "cold": ${word("hot", "cold")} against "hot" and "warm" at ${word("hot", "warm")}.`,
    licence: "PDDL v1.0",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "choice",
    prompt: "Your support bot searches past tickets by embedding. Asked to cancel a subscription, it fetches a ticket about renewing one. Why?",
    options: [
      "The two are used in the same kinds of sentences",
      "It matches on spelling, and the two words look alike",
      "Renewal tickets outnumber cancellations in the index",
    ],
    answer: 0,
    because: `Close means used alike, not means the same. In GloVe, "hot" sits nearer "cold" (${word("hot", "cold")}) than "warm" (${word("hot", "warm")}). Check the top matches by hand, and add a keyword filter or a reranker that reads the actual words.`,
  },
  {
    kind: "match",
    prompt: "Match each word an engineer uses to what it meant in the game.",
    pairs: [
      { left: "embedding", right: "a character's learned numbers" },
      { left: "embedding dimension", right: "how many numbers each one gets" },
      { left: "context length", right: "how many letters back it reads" },
      { left: "cosine similarity", right: "how alike two rows point" },
    ],
    because: `These are the words on every model card and every embeddings API. Here, 10 numbers per character, reading 5 letters back, was within 1 percentage point of the best on new pages; "?" and "!" scored ${enders} on the cosine.`,
  },
];

export default function EmbeddingsAndContextLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Size the lookup",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Every letter becomes <span className="text-pink-text">a few numbers</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">
            Chapter 8&rsquo;s count table knows nothing about a lead-in it never
            counted. A net gets round that by giving each character a short list
            of numbers, called its <em>embedding</em>, and learning them.
          </p>
          <LookupReel data={data} never={{ net: never.net, table: never.table }} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <SizeTheLookup data={data} />,
    },
  ];

  const tail = (
    <>
      <section aria-labelledby="lookup-rules" className="plate prose-measure mb-4 space-y-3 p-4 sm:p-5">
        <h2 id="lookup-rules" className="display-md">
          What it means on Monday
        </h2>
        <ul className="space-y-2 text-[0.9375rem] leading-snug">
          <li>
            <strong>Close means used alike, not means the same.</strong>{" "}The net
            put the hyphen nearest the space in every run, and &ldquo;?&rdquo;
            and &ldquo;!&rdquo; at {enders}, while &ldquo;t&rdquo; and
            &ldquo;h&rdquo;, side by side thousands of times, sat at {th}.
            Word vectors do it too: in GloVe, an older word model,
            &ldquo;hot&rdquo; sits nearer &ldquo;cold&rdquo; ({word("hot", "cold")}) than
            &ldquo;warm&rdquo; ({word("hot", "warm")}). Modern search embeddings are trained
            to do better, but opposites and negations still blur: check the top
            matches by hand, and add a keyword filter or a reranker.
          </li>
          <li>
            <strong>Bigger buys less and less, so measure before you pay.</strong>{" "}
            10 numbers per character scored {pc(size(10).heldOut)} on new pages
            and 20 scored {pc(size(20).heldOut)}; past 20 was not measured. The
            pages it trained on kept rising, so judge on new pages only. In a
            search index the cost is real: a million documents at 3,072 numbers
            each is about 12.3 GB, at 1,024 about 4.1 GB. Try both sizes on your
            own questions first.
          </li>
          <li>
            <strong>Count first, still.</strong> On this book, counting 3
            letters back scored {pc(back(3).table)}{" "}on new pages, ahead of every
            net here. The net&rsquo;s edge is that it fails gently: {longest.back}{" "}
            letters back, the table fell to {pc(longest.table)} and the net only to{" "}
            {pc(longest.heldOut)}, because letters it knows still mean something
            in a lead-in it never saw.
          </li>
          <li>
            <strong>A wider window is not free.</strong> Past 5 letters back this
            net did worse, even on the pages it trained on: each extra letter
            brings its own knobs to learn from the same nudges. More training
            or more text would help; the fix every chat model uses is{" "}
            <em>attention</em>, chapter 11.
          </li>
        </ul>
        <p className="label text-ink-faint pt-1">The same words a paper uses</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[0.875rem] leading-snug">
          <dt className="font-semibold">a character&rsquo;s numbers</dt>
          <dd>its <em>embedding</em>, or <em>vector</em></dd>
          <dt className="font-semibold">numbers per character</dt>
          <dd>the <em>embedding dimension</em> (<em>d_model</em> in a transformer)</dd>
          <dt className="font-semibold">the lookup</dt>
          <dd>the <em>embedding table</em>, or embedding matrix</dd>
          <dt className="font-semibold">letters back</dt>
          <dd>the <em>context length</em> (<em>block_size</em> in Karpathy&rsquo;s code)</dd>
          <dt className="font-semibold">how alike</dt>
          <dd><em>cosine similarity</em></dd>
        </dl>
      </section>

      <div data-section="deeper" className="space-y-4">
        <Fold title="The maths, step by step" note="The lookup, its size, how it learns, and how alike is measured.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. A lookup is a multiplication.</strong> Keep a table{" "}
              <span className="font-data">C</span> with one row of d numbers per
              character: {V} × d. Feeding in a character as a <em>one-hot</em>{" "}
              vector (all zeros, a 1 at its place) and multiplying by{" "}
              <span className="font-data">C</span> picks out its row. Code skips
              the multiplication and indexes the row directly:{" "}
              <span className="font-data">C[x]</span>.
            </p>
            <p>
              <strong>2. Side by side, then neurons.</strong> For a lead-in of n
              characters the n rows are laid end to end, n·d numbers, and go
              through {HIDDEN} tanh neurons and a softmax, as in chapter 1. The
              knobs: <span className="font-data">{V}·d + n·d·{HIDDEN} + {HIDDEN} + {HIDDEN}·{V} + {V}</span>.
              With d = 10 and n = 5 that is {fmt(knobs(10, 5))}; with n ={" "}
              {longest.back}, {fmt(knobs(10, longest.back))}. Each slot has its own
              weights into the neurons, so an &ldquo;e&rdquo; in slot 1 and an
              &ldquo;e&rdquo; in slot 4 are learned separately. That is why the
              wider window cost more than it gave in {fmt(data.steps)} nudges:
              practice scores fell from {pc(back(5).practice)} at 5 back to{" "}
              {pc(longest.practice)} at {longest.back}.
            </p>
            <p>
              <strong>3. The rows learn.</strong> Backpropagation (chapter 2)
              sends blame into the row of every character in the lead-in, and
              the row is nudged like any knob. Two characters followed by the
              same things get the same nudges, so their rows drift together.
              After a space a letter comes{" "}
              {Math.round((100 * follow(" ").letter) / follow(" ").total)}% of the
              time, after a hyphen{" "}
              {Math.round((100 * follow("-").letter) / follow("-").total)}%: both
              start a word. A closing quote mark follows {quoted("?")}{" "}of
              &ldquo;?&rdquo; and {quoted("!")} of &ldquo;!&rdquo;, against{" "}
              {quoted(".")} of &ldquo;.&rdquo; and {quoted(",")}{" "}of &ldquo;,&rdquo;:
              both close a line of speech. Nothing told the net any of this.
            </p>
            <p>
              <strong>4. How alike: the cosine.</strong>{" "}
              <span className="font-data">cos(u, v) = u·v / (|u| |v|)</span>, the
              cosine of the angle between two rows: 1 the same direction, 0 at
              right angles, −1 opposite. Averaged over {data.seeds}{" "}runs:
              &ldquo;?&rdquo; and &ldquo;!&rdquo; {enders}, &ldquo;t&rdquo; and
              &ldquo;h&rdquo; {th}{" "}(&ldquo;t&rdquo; is most often followed by
              &ldquo;{follow("t").top[0][0]}&rdquo;, &ldquo;h&rdquo; by &ldquo;{follow("h").top[0][0]}&rdquo;: they
              predict different things), &ldquo;a&rdquo; and &ldquo;b&rdquo; {ab}. The six
              punctuation marks . , ; : ! ? averaged{" "}
              {mean(punct.bySeed.map((s) => s.within)).toFixed(2)} with each other and{" "}
              {mean(punct.bySeed.map((s) => s.outside)).toFixed(2)}{" "}with the letters. A single run&rsquo;s numbers mean nothing on
              their own: a fresh seed rotates the whole table, and only the angles
              between rows carry over.
            </p>
            <p>
              <strong>5. Why the size matters.</strong> With d = 1 every
              character is a point on a line, and two that should be alike in one
              way and different in another cannot be both. More numbers give more
              directions to be alike in: {pc(size(1).heldOut)} at 1,{" "}
              {pc(size(2).heldOut)} at 2, {pc(size(10).heldOut)} at 10,{" "}
              {pc(size(20).heldOut)} at 20 on new pages. Each doubling bought less
              and the pages it trained on pulled further ahead, the start of
              memorising (chapter 6).
            </p>
            <p>
              <strong>6. Why a table falls and a net slips.</strong>{" "}A table&rsquo;s
              row for a lead-in it never counted is empty, so it bets evenly, and
              the longer the lead-in, the more of them it never counted: with 5
              back, chapter 8 found {fiveUnseen} of {fmt(data.evalPositions)}. A
              10-number net scored {pc(never.net)} on those letters, the 5-letter
              table {pc(never.table)}, and the plain 3-letter table{" "}
              {pc(never.three)}. The net has no row per lead-in at all, only rows per character,
              each trained on every lead-in that character appeared in. The same
              idea scales to words, where Bengio et al. (2003) first made it work,
              and to the tokens of every chat model.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="The same net in about 100 lines of NumPy, under a minute.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It trains the net at five sizes and five lead-in lengths, then
              prints how alike five pairs are and the nearest neighbours of the
              space and of &ldquo;?&rdquo;. It trains one seed and scores every letter of
              the last tenth, so its numbers differ a little from the page&rsquo;s;
              on one run, 20 numbers can edge more than a point past 10. The shape
              does not change. Then try plotting <span className="font-data">C</span>{" "}
              with 2 numbers per character.{" "}
              <a href="/code/embeddings-and-context.py" download className="underline underline-offset-2">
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
              A vocabulary of 50,000 tokens with 768 numbers each. How many
              numbers in the lookup table, and how many bytes at 2 bytes a number?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                50,000 × 768 = 38,400,000 numbers, so 76,800,000 bytes, about 77
                MB. For a small model the lookup can be a large share of all its
                knobs.
              </details>
            </li>
            <li>
              Two rows are <span className="font-data">(1, 0)</span> and{" "}
              <span className="font-data">(3, 0)</span>. What is their cosine, and
              what does it ignore?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                3 / (1 × 3) = 1: they point the same way. The cosine ignores
                length, which is why it is the usual measure for embedding search.
              </details>
            </li>
            <li>
              You store 1 million documents as embeddings, 3,072 or 1,024 numbers
              each, 4 bytes a number. What does the bigger size cost in memory, and
              what would you check before paying it?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                About 12.3 GB against 4.1 GB. Check both sizes on a set of your
                own questions with known right answers, as the slider did, and pay
                for the bigger one only if it is clearly better there.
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
                  href="https://www.jmlr.org/papers/volume3/bengio03a/bengio03a.pdf"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline underline-offset-2"
                >
                  Bengio et al. (2003), A Neural Probabilistic Language Model
                </a>
                : the paper this net comes from. Section 1 says why a learned
                vector per word beats counting.
              </li>
              <li>
                <a
                  href="https://arxiv.org/abs/1301.3781"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline underline-offset-2"
                >
                  Mikolov et al. (2013), word2vec
                </a>
                : embeddings trained on their own, cheaply, from billions of words.
                Look for the tables of nearest words.
              </li>
              <li>
                <a
                  href="https://aclanthology.org/D14-1162/"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline underline-offset-2"
                >
                  Pennington et al. (2014), GloVe
                </a>
                : the word vectors behind &ldquo;hot&rdquo; and &ldquo;cold&rdquo; above.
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
