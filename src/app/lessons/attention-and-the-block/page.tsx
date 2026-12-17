import { readFileSync } from "node:fs";
import path from "node:path";
import { BreakTheBlock } from "@/components/games/BreakTheBlock";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { BlockReel } from "@/components/machines/BlockReel";
import type { CheckBeat } from "@/lib/check";
import { BIG_MODEL, type BlockData, chance, CLOSE, partCost, PART_NAMES, targetWindow } from "@/lib/game/breakTheBlock";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { videoFor } from "@/lib/videos";

const lesson = getLesson("attention-and-the-block")!;
const video = videoFor("attention-and-the-block")!;

export const metadata = lessonMetadata(lesson);

const data = readGameData<BlockData>("transformer.json");
const code = readFileSync(path.join(process.cwd(), "public", "code", "attention-and-the-block.py"), "utf8");

/* Every number the copy quotes, read off the shipped measurements. */
const fmt = (n: number) => n.toLocaleString("en-GB");
const nats = (v: number) => v.toFixed(2);
/** Surprise as the typical chance given to the real next letter. */
const pct = (v: number) => `${(100 * chance(v)).toFixed(1)}%`;
const win = (k: number) => data.windows.find((w) => w.window === k)!;
const target = data.windows[targetWindow(data)];
const longest = data.windows.at(-1)!;
const bestNet = data.net.reduce((a, b) => (b.heldOut < a.heldOut ? b : a));
const lastNet = data.net.at(-1)!;
const whole = data.parts.find((p) => p.off === null)!;
const without = (off: "pos" | "attn" | "mlp" | "residual" | "norm") => data.parts.find((p) => p.off === off)!;
const kv = (m: string) => data.kv.find((k) => k.model === m)!;
const big = kv(BIG_MODEL);
const gpt2 = kv("GPT-2 small");
const ours = kv("This chapter's model");
const GB = (b: number) => `${(b / 1e9).toFixed(1)} GB`;
const MB = (b: number) => `${(b / 1e6).toFixed(1)} MB`;
const bigGB = Math.round(big.bytesFull / 1e9);
const bigWeightsGB = Math.round((big.weights * 2) / 1e9);
const groups = big.queryHeads! / big.kvHeads;
/* Exercise 2: an 80 GB GPU (80 GiB, as GPU makers count it), Llama 3.1 70B at one byte a weight. */
const GPU = 80 * 2 ** 30;
const left = GPU - big.weights;
const tokensLeft = Math.floor(left / big.bytesPerToken);
const lostPos = partCost(data, "pos");
const bestW = data.windows.reduce((a, b) => (b.heldOut < a.heldOut ? b : a));
/* The last window before it started getting worse. */
const past = data.windows[data.windows.findLastIndex((w) => w.heldOut <= bestW.heldOut + 0.01)];
const spread = (w: { perSeed: number[] }) => Math.max(...w.perSeed) - Math.min(...w.perSeed);
const spreadText = (w: { perSeed: number[] }) => (spread(w) < 0.01 ? "under 0.01" : nats(spread(w)));
const noSkips = data.parts.find((p) => p.off === "residual")!;

const SOURCES: Source[] = [
  {
    title: "Alice's Adventures in Wonderland",
    publisher: "Lewis Carroll, via Project Gutenberg",
    url: "https://www.gutenberg.org/ebooks/11",
    used: `Every model trained on the first ${fmt(data.corpus.train)} characters and was scored on ${fmt(data.evalPositions)} letters of the rest.`,
    licence: "Public domain",
  },
  {
    title: "Attention Is All You Need",
    publisher: "Vaswani et al., NeurIPS (2017)",
    url: "https://arxiv.org/abs/1706.03762",
    used: "Scaled dot-product attention, multiple heads, and the block of attention and a position-wise net, each with a skip and a layernorm.",
  },
  {
    title: "Language Models are Unsupervised Multitask Learners (GPT-2), code and configuration",
    publisher: "OpenAI (2019)",
    url: "https://github.com/openai/gpt-2",
    used: `GPT-2 small's shape for the memory sums: ${gpt2.layers} blocks, ${gpt2.kvHeads} heads of ${gpt2.headDim}, a ${fmt(gpt2.context)}-token window.`,
  },
  {
    title: "Llama 3.1 model configurations and model card",
    publisher: "Meta, llama-models repository",
    url: "https://github.com/meta-llama/llama-models",
    used: `Llama 3.1 70B: ${big.layers} blocks, ${big.queryHeads} query heads sharing ${big.kvHeads} key-value heads of ${big.headDim}, a 128k-token window.`,
  },
  {
    title: "The Impact of Positional Encoding on Length Generalization in Transformers",
    publisher: "Kazemnejad et al., NeurIPS (2023)",
    url: "https://arxiv.org/abs/2305.19466",
    used: "A decoder with no position numbers at all can still learn order, because the causal mask lets it count how many letters came before.",
  },
  {
    title: "Deep Residual Learning for Image Recognition",
    publisher: "He et al., CVPR (2016)",
    url: "https://arxiv.org/abs/1512.03385",
    used: "The skip connection: each part adds to its input instead of replacing it.",
  },
  {
    title: "On Layer Normalization in the Transformer Architecture",
    publisher: "Xiong et al., ICML (2020)",
    url: "https://arxiv.org/abs/2002.04745",
    used: "Why the layernorm goes before each part (pre-LN), as in GPT-2 and this chapter's model: deep stacks then train without a warm-up crutch.",
  },
  {
    title: "Layer Normalization",
    publisher: "Ba, Kiros & Hinton (2016)",
    url: "https://arxiv.org/abs/1607.06450",
    used: "Rescaling each position's numbers to a steady size before each part.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "choice",
    prompt: "Your team wants to move a summariser from an 8k to a 32k context window. What should you check first?",
    options: [
      "Whether its published long-context benchmark score is higher",
      "Whether scores improve on your own documents, and the memory per conversation",
      "Only the price per token, since the model and its answers stay the same",
    ],
    answer: 1,
    because: `A published benchmark is someone else's documents. A longer window helps only if what helps is far away in yours. Here, past ${target.window} letters the gain was under ${CLOSE} nats, about the noise between runs, while attention's work per letter kept doubling. Every token of context also keeps its keys and values in memory: ${fmt(big.bytesPerToken)} bytes a token on ${BIG_MODEL}.`,
  },
  {
    kind: "match",
    prompt: "Match each word an engineer uses to what it meant in the game.",
    pairs: [
      { left: "context length", right: "how far back it reads" },
      { left: "attention head", right: "one question asked of every earlier letter" },
      { left: "residual connection", right: "a part's output added to its input" },
      { left: "KV cache", right: "what it stores per token while it writes" },
    ],
    because: `These are the words in every model config and serving dashboard. Ours has ${data.model.layers} blocks of ${data.model.heads} heads; ${BIG_MODEL} has ${big.layers} blocks of ${big.queryHeads}.`,
  },
];

export default function AttentionAndTheBlockLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Break one",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Every letter can <span className="text-pink-text">look back</span> at any other
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">
            Chapter 9&rsquo;s net read a fixed few letters and got worse when it
            read more. A transformer reads with <em>attention</em>{" "}instead. Here
            is a real one, trained on Alice in this site&rsquo;s build.
          </p>
          <BlockReel data={data} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <BreakTheBlock data={data} />,
    },
  ];

  const lead = (
    <section aria-labelledby="block-rules" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="block-rules" className="display-md">
        What it means on Monday
      </h2>
      <ul className="space-y-2 text-[0.9375rem] leading-snug">
        <li>
          <strong>A longer context is a cost; measure what it buys.</strong> Our
          model gave the real next letter a typical chance of {pct(win(1).heldOut)}{" "}
          reading 1 letter, {pct(target.heldOut)} reading {target.window}, and at best{" "}
          {pct(bestW.heldOut)} reading {bestW.window}: from {target.window} letters on,
          the differences were about as big as those between three runs of the same
          window. With our small, fixed training budget, past {past.window} letters it
          got worse ({pct(longest.heldOut)} at {longest.window}). Meanwhile
          attention&rsquo;s work per letter doubles with every doubling of the window.
          Run your evaluation at two or three lengths and keep the shortest that
          scores as well.
        </li>
        <li>
          <strong>Budget memory per conversation, not just for the weights.</strong>{" "}
          While it writes, a model keeps every earlier token&rsquo;s keys and values.{" "}
          {BIG_MODEL}: {fmt(big.bytesPerToken)} bytes a token, {bigGB} GB for one
          conversation filling its 128k window, on top of {bigWeightsGB} GB of weights
          at 2 bytes each. Multiply by the conversations you serve at once.
        </li>
        <li>
          <strong>Attention moves information between tokens; skips make the stack trainable.</strong>{" "}
          Without attention ours fell to {pct(without("attn").heldOut)} on the real
          letter, what a one-letter count table manages, because each letter could see
          only itself. Without the skips it did worse still,{" "}
          {pct(without("residual").heldOut)}, even on the pages it trained on. Without
          the position numbers, {pct(without("pos").heldOut)}; whole, {pct(whole.heldOut)}.
        </li>
        <li>
          <strong>Heads learn their own jobs.</strong> Nobody told ours where to
          look. Training made every first-block head put the most weight on the
          letter just before. An attention map shows where a head looked, not why
          the answer was right.
        </li>
      </ul>
      <p className="label text-ink-faint pt-1">The same words a paper uses</p>
      <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[0.875rem] leading-snug sm:grid-cols-[auto_1fr] sm:gap-y-1">
        <dt className="font-semibold max-sm:mt-1.5">letters it can see</dt>
        <dd>the <em>context length</em>; nanoGPT calls it <em>block_size</em></dd>
        <dt className="font-semibold max-sm:mt-1.5">question, label, message</dt>
        <dd><em>query</em>, <em>key</em>, <em>value</em></dd>
        <dt className="font-semibold max-sm:mt-1.5">no peeking ahead</dt>
        <dd>the <em>causal mask</em></dd>
        <dt className="font-semibold max-sm:mt-1.5">the small net</dt>
        <dd>the <em>MLP</em> or <em>feed-forward</em> layer</dd>
        <dt className="font-semibold max-sm:mt-1.5">skips</dt>
        <dd><em>residual connections</em>; the running numbers are the <em>residual stream</em></dd>
        <dt className="font-semibold max-sm:mt-1.5">kept keys and values</dt>
        <dd>the <em>KV cache</em>; heads sharing them is <em>grouped-query attention</em></dd>
      </dl>
    </section>
  );

  const tail = (
    <>
      <div data-section="deeper" className="space-y-4">
        <Fold title="The maths, step by step" note="One head, many heads, the block, and what context costs.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. One head.</strong>{" "}Each letter&rsquo;s {data.model.d} running
              numbers x are multiplied by three learned tables: a query q = xW
              <sub>q</sub>, a key k = xW<sub>k</sub>, a value v = xW<sub>v</sub>. The
              letter at t scores every letter u ≤ t by q<sub>t</sub>·k<sub>u</sub>/√d
              <sub>head</sub>, softmax turns the scores into weights that sum to 1,
              and the head&rsquo;s output is the weighted sum of the values. Letters
              after t get no score at all: that is the causal mask.
            </p>
            <p>
              <strong>2. Many heads.</strong>{" "}The {data.model.d} numbers are split
              into {data.model.heads} heads of {data.model.d / data.model.heads}, each
              with its own question; their outputs are joined and mixed by one more
              table, W<sub>o</sub>.
            </p>
            <p>
              <strong>3. The block.</strong>{" "}x ← x + attention(layernorm(x)), then
              x ← x + MLP(layernorm(x)), where the MLP widens each letter&rsquo;s numbers
              to {data.model.mlp}, bends them (GELU), and narrows them back. Ours stacks{" "}
              {data.model.layers}{" "}blocks, then a layernorm and one table turn each
              letter&rsquo;s numbers into {data.corpus.alphabet}{" "}bets. Surprise is in nats, chapter 1&rsquo;s measure; e to the minus surprise is
              the typical chance on the real letter ({nats(whole.heldOut)} nats is{" "}
              {pct(whole.heldOut)}). Taken apart at a window of {data.main} and retrained: whole,{" "}
              {nats(whole.heldOut)}; without the layernorms, {nats(without("norm").heldOut)};
              without the {PART_NAMES.mlp}, {nats(without("mlp").heldOut)}; without the
              position numbers, {nats(without("pos").heldOut)}; without attention,{" "}
              {nats(without("attn").heldOut)}; without the skips,{" "}
              {nats(without("residual").heldOut)}. Guessing blind is {nats(data.blind)}.
              The layernorms were not needed at two blocks, and ours did a little
              better without them; Xiong et al. (2020) show why deep stacks need them,
              in the place GPT-2 puts them, before each part.
            </p>
            <p>
              <strong>4. Knobs do not grow with the window; work does.</strong>{" "}Every
              distance uses the same W<sub>q</sub>, W<sub>k</sub>, W<sub>v</sub>. Only
              the position table grows, {data.model.d} numbers a letter: {fmt(win(1).params)}{" "}
              numbers at a window of 1, {fmt(longest.params)} at {longest.window}.
              Chapter 9&rsquo;s net grew {fmt(10 * 128)} numbers for every letter back and
              did worse past {bestNet.back} ({nats(bestNet.heldOut)} there,{" "}
              {nats(lastNet.heldOut)} at {lastNet.back}). The work is another matter:
              each letter scores every earlier one, so a window of T costs about T²/2
              scores per head per block, {fmt(longest.window ** 2 / 2)} at {longest.window}.
              Why did the longest windows do worse? Not because reading far is bad, but
              because of this experiment&rsquo;s budget: every run had{" "}
              {fmt(data.model.steps)} nudges of {data.model.tokensPerStep} predictions. At a
              window of {longest.window} that is {data.model.tokensPerStep / longest.window}{" "}
              stretches of text a nudge, so each of the {longest.window} position rows sees{" "}
              {data.model.tokensPerStep / longest.window} examples a nudge, against{" "}
              {data.model.tokensPerStep / data.main} at {data.main}; and the score is taken
              at the last position, the row furthest out. Its three seeds landed{" "}
              {nats(spread(longest))} apart, against {spreadText(win(data.main))} at {data.main}.
              Treat it as a warning about undertrained long windows, not a law: real
              long-context models get extra training at long lengths.
            </p>
            <p>
              <strong>5. The KV cache.</strong>{" "}When a model writes one token at a
              time, the keys and values of earlier tokens do not change, so they are
              kept rather than recomputed. Per token that is 2 (key and value) ×
              blocks × key-value heads × head size × bytes a number. Ours:{" "}
              {fmt(ours.bytesPerToken)} bytes. GPT-2 small: {fmt(gpt2.bytesPerToken)} bytes,{" "}
              {MB(gpt2.bytesFull)} for its {fmt(gpt2.context)} tokens. {BIG_MODEL}:{" "}
              {fmt(big.bytesPerToken)} bytes, {GB(big.bytesFull)} for 131,072 tokens. Its{" "}
              {big.queryHeads} query heads share {big.kvHeads} sets of keys and values,{" "}
              {groups} heads a set, which cuts the cache {groups} times.
            </p>
            <p>
              <strong>6. Order without positions.</strong>{" "}Attention on its own treats
              the letters before it as a bag. The position table tells it which is
              which. With the causal mask, though, the first letter can attend only to
              itself, the second to two letters, and so on, so a model can count;
              Kazemnejad et al. (2023) found decoders without position numbers can
              work well. Ours lost {nats(lostPos)} nats without them, yet still did far
              better than with no attention at all ({nats(without("pos").heldOut)} against{" "}
              {nats(without("attn").heldOut)}).
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="The same model in NumPy, forward and backward written out, 3 to 8 minutes a run.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It downloads the book, trains one window from one seed, and prints the
              surprise on new pages. Pass a window and a part to take out to repeat
              the game&rsquo;s runs; each takes 3 to 8 minutes on a laptop. Its random
              numbers differ from the page&rsquo;s JavaScript. For the whole block at
              windows up to {data.main}, expect to land within a few hundredths of the
              page. At {longest.window / 2} and {longest.window}{" "}letters and without the
              skips, the page&rsquo;s own three seeds spread up to {nats(spread(noSkips))},
              so one seed can land anywhere in that range; the order of the big gaps is
              what to check.{" "}
              <a href="/code/attention-and-the-block.py" download className="underline underline-offset-2">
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
              How much memory do GPT-2 small&rsquo;s keys and values take with its
              whole {fmt(gpt2.context)}-token window full, at 2 bytes a number?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                2 × {gpt2.layers} blocks × {gpt2.kvHeads} heads × {gpt2.headDim} × 2 bytes ={" "}
                {fmt(gpt2.bytesPerToken)} bytes a token; × {fmt(gpt2.context)} ={" "}
                {MB(gpt2.bytesFull)}. Small next to its weights; at {BIG_MODEL}&rsquo;s size
                and window it is not.
              </details>
            </li>
            <li>
              One 80 GB GPU holds {BIG_MODEL} at 1 byte a weight, about{" "}
              {fmt(big.weights / 1e9)} billion bytes. Roughly how many tokens of
              key-value memory are left for all conversations together?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                An &ldquo;80 GB&rdquo; GPU holds 80 GiB, {fmt(Math.round(GPU / 1e8) / 10)} billion
                bytes. Less about {fmt(big.weights / 1e9)} billion for the weights leaves
                about {fmt(Math.round(left / 1e9))} billion, before the working memory a run
                also needs. ÷ {fmt(big.bytesPerToken)} bytes a token ≈{" "}
                {fmt(Math.round(tokensLeft / 1000) * 1000)} tokens, shared by every
                conversation: about a third of one full 128k window. Hence smaller caches
                (8-bit keys and values), shorter windows, or more GPUs.
              </details>
            </li>
            <li>
              You double our model&rsquo;s window from {longest.window / 2} to{" "}
              {longest.window}. What grows, and by how much?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                The numbers it learns grow by one position row per extra letter:{" "}
                {fmt(longest.params - win(longest.window / 2).params)} more. The scores each
                new letter computes double; the scores for a whole window roughly
                quadruple. The surprise on new pages went from{" "}
                {nats(win(longest.window / 2).heldOut)} to {nats(longest.heldOut)}.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note={video.why}>
          <div className="space-y-4">
            <VideoPanel video={video} />
            <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
              <li>
                <a href="https://www.youtube.com/watch?v=eMlx5fFNoYc" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  3Blue1Brown, Attention in transformers, step-by-step
                </a>
                : queries, keys and values drawn as arrows. Watch for why the
                scores are divided by the square root of the head size.
              </li>
              <li>
                <a href="https://arxiv.org/abs/1706.03762" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  Vaswani et al. (2017), Attention Is All You Need
                </a>
                : section 3.2 is this chapter&rsquo;s maths fold in two pages. Its
                block puts the layernorm after the skip; GPT-2 and ours put it
                before, which trains more easily.
              </li>
              <li>
                <a href="https://github.com/karpathy/nanoGPT" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  nanoGPT
                </a>
                : the same block in about 300 lines of PyTorch, with the GPT-2
                weights loadable into it.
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
