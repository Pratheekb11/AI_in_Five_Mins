import { readFileSync } from "node:fs";
import path from "node:path";
import { TrainTheTokenizer } from "@/components/games/TrainTheTokenizer";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { TokenizerReel } from "@/components/machines/TokenizerReel";
import type { CheckBeat } from "@/lib/check";
import { perChar, ratio, rareShare, ROUND_MERGES, type TokenizerData } from "@/lib/game/trainTheTokenizer";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { videoFor } from "@/lib/videos";

const lesson = getLesson("build-a-tokenizer")!;
const video = videoFor("build-a-tokenizer")!;

export const metadata = lessonMetadata(lesson);

const data = readGameData<TokenizerData>("tokenizer.json");
const code = readFileSync(path.join(process.cwd(), "public", "code", "build-a-tokenizer.py"), "utf8");

/* Every number the copy quotes, read off the shipped measurements. */
const fmt = (n: number) => n.toLocaleString("en-GB");
const stop = (k: number) => data.stops.find((s) => s.merges === k)!;
const round = stop(ROUND_MERGES);
const two = stop(2000);
const all = data.stops.at(-1)!;
const x = (l: "fr" | "de", by: "ours" | "o200k") => `${ratio(data, l, by).toFixed(2)}×`;
const o = data.o200k.chapter;
const perWord = (o.en.tokens / o.en.words).toFixed(2);
const charsPerToken = (100 / o.en.per100).toFixed(1);
const pieces = (n: string) => data.o200k.numbers.find((v) => v.n === n)!.pieces.join("|");
const ours = (w: string) => data.o200k.words.find((v) => v.word === w)!;
const [m1, m2, m3] = data.firstMerges;
const longer = Math.round(100 * (data.corpus.chapter.fr / data.corpus.chapter.en - 1));
const pcx = (l: "fr" | "de", by: "ours" | "o200k") => `${perChar(data, l, by).toFixed(2)}×`;
const scripts = readGameData<{ languages: { name: string; timesEnglish: number }[] }>("scripts.json");
const script = (n: string) => `${scripts.languages.find((l) => l.name === n)!.timesEnglish.toFixed(2)}×`;
const pc = (v: number) => `${Math.round(100 * v)}%`;
const GPT2_VOCAB = 50257;
const GPT2_D = 768;

const SOURCES: Source[] = [
  {
    title: "Alice's Adventures in Wonderland",
    publisher: "Lewis Carroll, via Project Gutenberg",
    url: "https://www.gutenberg.org/ebooks/11",
    used: `The tokenizer trained on the first ${fmt(data.corpus.train)} characters; new pages are the last ${fmt(data.corpus.fresh)}, chapter 12 among them.`,
    licence: "Public domain",
  },
  {
    title: "Aventures d'Alice au pays des merveilles",
    publisher: "Lewis Carroll, translated by Henri Bué, via Project Gutenberg",
    url: "https://www.gutenberg.org/ebooks/55456",
    used: `Chapter 12 in French: ${fmt(data.corpus.chapter.fr)} characters.`,
    licence: "Public domain",
  },
  {
    title: "Alice's Abenteuer im Wunderland",
    publisher: "Lewis Carroll, translated by Antonie Zimmermann, via Project Gutenberg",
    url: "https://www.gutenberg.org/ebooks/19778",
    used: `Chapter 12 in German: ${fmt(data.corpus.chapter.de)} characters.`,
    licence: "Public domain",
  },
  {
    title: "tiktoken, o200k_base",
    publisher: "OpenAI, via the gpt-tokenizer package",
    url: "https://github.com/openai/tiktoken",
    used: `GPT-4o's tokenizer (a vocabulary of ${fmt(data.o200k.vocab)}): the same three chapters, and how it splits numbers.`,
  },
  {
    title: "Tokenization counts: the impact of tokenization on arithmetic in frontier LLMs",
    publisher: "Singh & Strouse (2024)",
    url: "https://arxiv.org/abs/2402.14903",
    used: "Writing numbers with commas, so they are chunked by thousands, made GPT-3.5 and GPT-4 much better at sums; the gap shrank on the bigger model.",
  },
  {
    title: "Neural Machine Translation of Rare Words with Subword Units",
    publisher: "Sennrich, Haddow & Birch, ACL (2016)",
    url: "https://arxiv.org/abs/1508.07909",
    used: "Byte-pair encoding applied to words: merge the commonest pair, repeat.",
  },
  {
    title: "Fishing for Magikarp: Automatically Detecting Under-trained Tokens in Large Language Models",
    publisher: "Land & Bartolo (2024)",
    url: "https://arxiv.org/abs/2405.05417",
    used: "Tokens in a vocabulary that the model itself barely saw in training, found across many open models.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "choice",
    prompt: "Your app serves English and French users. Their messages are the same length in characters, yet French conversations hit the context limit sooner. Why?",
    options: [
      "The model reads French more slowly and stops early",
      "The tokenizer splits French into more tokens per character",
      "The provider sets a smaller context limit for French",
    ],
    answer: 1,
    because: `A tokenizer is cheapest on what it learned from. Per character, French cost ${pcx("fr", "ours")} English on ours, trained on English, and ${pcx("fr", "o200k")} on GPT-4o's, trained on many languages. Same characters, more tokens.`,
  },
  {
    kind: "match",
    prompt: "Match each word an engineer uses to what it meant in the game.",
    pairs: [
      { left: "token", right: "one chip of the sentence" },
      { left: "merge", right: "two neighbours glued into one" },
      { left: "vocabulary size", right: "256 bytes plus every merge" },
      { left: "subword split", right: "an unseen word in smaller pieces" },
    ],
    because: `These are the words in every tokenizer's config. Ours stopped at ${fmt(ROUND_MERGES)} merges, a vocabulary of ${fmt(round.vocab)}; GPT-4o's vocabulary is ${fmt(data.o200k.vocab)}.`,
  },
];

export default function BuildATokenizerLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Train one",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            A model reads <span className="text-pink-text">tokens</span>, and you pay per token
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">
            Chapter 9&rsquo;s net read one character at a time. Chat models read
            bigger pieces, called <em>tokens</em>, and every price and context
            limit is counted in them. Here is how the pieces get chosen.
          </p>
          <TokenizerReel data={data} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <TrainTheTokenizer data={data} />,
    },
  ];

  const lead = (
      <section aria-labelledby="token-rules" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
        <h2 id="token-rules" className="display-md">
          What it means on Monday
        </h2>
        <ul className="space-y-2 text-[0.9375rem] leading-snug">
          <li>
            <strong>Budget in tokens, counted by the model&rsquo;s own tokenizer.</strong>{" "}
            On chapter 12 in English, GPT-4o&rsquo;s tokenizer made {perWord} tokens a
            word, {charsPerToken} characters a token. Our small tokenizer made{" "}
            {round.charsPerToken.toFixed(1)} characters a token on new pages. Rules of
            thumb belong to one tokenizer and one language: count a sample of your
            real inputs.
          </li>
          <li>
            <strong>Every language pays its own rate.</strong> Trained on English,
            ours cut the same chapter into {x("fr", "ours")} the tokens in French and{" "}
            {x("de", "ours")} in German. GPT-4o&rsquo;s, trained on many languages,{" "}
            {x("fr", "o200k")} and {x("de", "o200k")}; the French text is {longer}% longer,
            so per character that is {pcx("fr", "o200k")}. Other scripts cost more on
            GPT-4o&rsquo;s: per character, Hindi {script("Hindi")} English and Japanese{" "}
            {script("Japanese")}. Price, latency and context fit all scale with that.{" "}
            <a href="/lessons/tokens" className="underline underline-offset-2">
              Count your own text live
            </a>
            .
          </li>
          <li>
            <strong>Models see numbers in chunks, not digit by digit.</strong>{" "}GPT-4o&rsquo;s tokenizer reads
            1234567 as {pieces("1234567")} and 2024 as {pieces("2024")}: chunks that do
            not line up by place value. Send sums, digit counts and anything letter
            by letter to a calculator or a code tool.
          </li>
          <li>
            <strong>A bigger vocabulary has a hidden cost.</strong> On this one
            book of {fmt(data.corpus.train)} characters, at {fmt(two.merges)} merges{" "}
            {fmt(two.rare)} of the {fmt(two.merges)} learned tokens appeared under{" "}
            {data.rareBelow}{" "}times. A model learns each token&rsquo;s numbers from where it
            appears, so a rare token is barely trained. Real tokenizers train on far
            more text, but the same gap opens when a tokenizer is trained on different
            text from its model: Land and Bartolo (2024) found such tokens, like the
            infamous &ldquo;SolidGoldMagikarp&rdquo;, across many open models, where they
            can make the model misbehave.
          </li>
        </ul>
        <p className="label text-ink-faint pt-1">The same words a paper uses</p>
        <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[0.875rem] leading-snug sm:grid-cols-[auto_1fr] sm:gap-y-1">
          <dt className="font-semibold max-sm:mt-1.5">a chip</dt>
          <dd>a <em>token</em>; its number is its <em>token id</em></dd>
          <dt className="font-semibold max-sm:mt-1.5">every chip it knows</dt>
          <dd>the <em>vocabulary</em>; its size is <em>vocab_size</em></dd>
          <dt className="font-semibold max-sm:mt-1.5">gluing a pair</dt>
          <dd>a <em>merge</em>; this method is <em>byte-pair encoding</em> (BPE)</dd>
          <dt className="font-semibold max-sm:mt-1.5">splitting into words first</dt>
          <dd><em>pre-tokenization</em></dd>
          <dt className="font-semibold max-sm:mt-1.5">unseen word in smaller pieces</dt>
          <dd>a <em>subword split</em>; byte-level BPE never needs an unknown token, since every byte is in its vocabulary</dd>
        </dl>
      </section>
  );

  const tail = (
    <>
      <div data-section="deeper" className="space-y-4">
        <Fold title="The maths, step by step" note="Bytes, pre-tokens, training, encoding, and what a vocabulary costs.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. Text is bytes.</strong>{" "}UTF-8 writes a to z in one byte
              each, an accented letter like é in two, a curly apostrophe ’ in
              three. Before any merge, the book&rsquo;s new pages cost{" "}
              {data.stops[0].fresh.toFixed(1)} tokens per 100 characters: more than
              one per character, mostly because of those curly quotes.
            </p>
            <p>
              <strong>2. Split first, then merge.</strong>{" "}A regular expression
              (GPT-2&rsquo;s) cuts text into words with their leading space,
              numbers and punctuation, and merges never cross those cuts. That is
              why &ldquo;␣the&rdquo; can be a token but &ldquo;e␣t&rdquo; never is.
              The training text had {fmt(data.preTokens)} distinct pieces.
            </p>
            <p>
              <strong>3. Training.</strong>{" "}Count every pair of neighbouring tokens
              across all pieces, weighted by how often each piece occurs. Glue the
              commonest into a new token, give it the next id, repeat. Here the
              first three merges were &ldquo;{m1.a.replace(" ", "␣")}&rdquo;+&ldquo;{m1.b}&rdquo; ({fmt(m1.n)}{" "}times),
              &ldquo;{m2.a}&rdquo;+&ldquo;{m2.b}&rdquo; ({fmt(m2.n)}), then the two bytes that start every curly
              quote and dash ({fmt(m3.n)}). After {fmt(data.maxMerges)} merges no
              pair occurred twice and training stopped: the book was used up.
            </p>
            <p>
              <strong>4. Encoding.</strong>{" "}To tokenize new text, split it the same
              way, start from bytes, and keep applying whichever learned merge
              came earliest in training. Every word goes in: &ldquo;␣Alice&rdquo; is
              one token, but &ldquo;␣ALICE&rdquo;, which the book never prints in capitals, is{" "}
              {ours(" ALICE").pieces.length} ({ours(" ALICE").pieces.map((p) => p.replace(" ", "␣")).join("|")}). Case and a
              leading space make different tokens.
            </p>
            <p>
              <strong>5. What a vocabulary costs.</strong> Each token gets a row of
              numbers in the embedding table (chapter 9), which GPT-2 also
              reuses to score its output. GPT-2: {fmt(GPT2_VOCAB)} tokens × {GPT2_D} numbers ={" "}
              {fmt(GPT2_VOCAB * GPT2_D)} numbers for the table alone. A bigger
              vocabulary means shorter inputs but more rows, each learned only from
              where its token appears. At {fmt(all.merges)} merges,{" "}
              {pc(rareShare(all))} of ours were seen under {data.rareBelow} times.
              Real tokenizers train on far more text so a vocabulary of tens of
              thousands still gets seen.
            </p>
            <p>
              <strong>6. Digits.</strong>{" "}GPT-4o&rsquo;s pre-tokenizer cuts numbers
              into runs of at most three digits, from the left: {pieces("12345")}{" "}
              for 12345, {pieces("3.14159")} for 3.14159. To add 1 to 2024 it must
              work on {pieces("2024")}: a &ldquo;202&rdquo; that is not hundreds and a
              &ldquo;4&rdquo; that is the units, with nothing in the tokens saying so.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="The same tokenizer in about 100 lines of plain Python, about a minute.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It downloads the three books, trains, and prints the slider&rsquo;s
              numbers and the French and German ratios. It uses no libraries and
              makes the same {fmt(data.maxMerges)}{" "}merges in the same order, so those
              numbers match the page&rsquo;s exactly. GPT-4o&rsquo;s counts come from
              tiktoken, in Go further.{" "}
              <a href="/code/build-a-tokenizer.py" download className="underline underline-offset-2">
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
              A prompt is 3,000 English words. About how many tokens is it for
              GPT-4o, using this chapter&rsquo;s measurement?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                {perWord} tokens a word × 3,000 = about{" "}
                {fmt(Math.round((o.en.tokens / o.en.words) * 3000))}. That rate was
                measured on a novel; code, tables and numbers run higher, so count
                a sample of your own.
              </details>
            </li>
            <li>
              A support reply costs 600 tokens in English on whichever tokenizer
              your model uses. Budget the same reply in French, on GPT-4o&rsquo;s
              tokenizer and on one trained on English only.
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                600 × {ratio(data, "fr", "o200k").toFixed(2)} ≈{" "}
                {fmt(Math.round(600 * ratio(data, "fr", "o200k")))} on GPT-4o&rsquo;s; 600 ×{" "}
                {ratio(data, "fr", "ours").toFixed(2)} ≈ {fmt(Math.round(600 * ratio(data, "fr", "ours")))} on
                ours. Which tokenizer the model uses matters as much as the language.
              </details>
            </li>
            <li>
              Why might a model asked to reverse the letters of
              &ldquo;Wonderland&rdquo;, in the middle of a sentence, get it wrong?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                GPT-4o&rsquo;s tokenizer gives it &ldquo;{ours(" Wonderland").o200k.join("|").replace(" ", "␣")}&rdquo;:
                one piece, with no letters inside to look at. At the start of a
                line, with no space before it, it is &ldquo;{ours("Wonderland").o200k.join("|")}&rdquo;
                instead: a leading space makes a different token. (Ours never trained on
                the word, which appears only in the title and on the last pages,
                and splits it into{" "}
                {ours(" Wonderland").pieces.length}.) It has to have learned the
                spelling of that token from elsewhere. A one-line
                program gets it right every time.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note={video.why}>
          <div className="space-y-4">
            <VideoPanel video={video} />
            <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
              <li>
                <a href="https://arxiv.org/abs/1508.07909" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  Sennrich et al. (2016), subword units
                </a>
                : where BPE for language comes from. Its algorithm 1 is this
                chapter&rsquo;s training loop in about ten lines.
              </li>
              <li>
                <a href="https://arxiv.org/abs/2405.05417" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  Land &amp; Bartolo (2024), Fishing for Magikarp
                </a>
                : how to find tokens a model barely learned, and how many real
                models have them.
              </li>
              <li>
                <a href="https://github.com/openai/tiktoken" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  tiktoken
                </a>
                : the tokenizer library behind GPT-4o&rsquo;s counts above. Count
                your own prompts with it before you budget.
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

  return <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} lead={lead} tail={tail} />;
}
