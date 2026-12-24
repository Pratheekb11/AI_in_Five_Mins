import { readFileSync } from "node:fs";
import path from "node:path";
import { Fragment } from "react";
import { PickTheRuler } from "@/components/games/PickTheRuler";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { RulerReel } from "@/components/machines/RulerReel";
import type { CheckBeat } from "@/lib/check";
import {
  type Base,
  cacheBytes,
  CARD_GB,
  costOf,
  evenId,
  fmt,
  fresh,
  type Gap,
  gap,
  GROUP,
  holdBytes,
  lossOf,
  mean,
  paired,
  type QuantData,
  RANK,
  type Paired,
  PLAIN,
  type Rounded,
  RULERS,
  type Ruler,
  rulerView,
  runOf,
  scored,
  total,
  tuneBytes,
  stopRow,
  tuneRows,
  two,
  versus,
  type Way,
  wayGap,
  wayRows,
  waysOf,
  type Which,
  WIDTHS,
  type Width,
  worthOf,
} from "@/lib/game/pickTheRuler";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("quantisation-and-qlora")!;

export const metadata = lessonMetadata(lesson);

/* Every run stays on the server; the reel and the game get a small view of them. */
const d = readGameData<QuantData>("quant.json");
const v = rulerView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "quantise.py"), "utf8");

/* Every number the copy quotes, read off the runs or worked out from the published configs. */
const [Q7, Q72] = ["Qwen2.5-7B", "Qwen2.5-72B"].map((n) => d.big.find((b) => b.name === n)!);
const NAME: Record<Which, string> = { distil: "DistilGPT-2", qwen: "Qwen2.5-0.5B" };
const BOTH: Which[] = ["distil", "qwen"];
const millions = (n: number) => `${Math.round(n / 1e6)} million`;
const GB = (bytes: number) => (bytes / 1e9).toFixed(1);
const pct = (x: number, places = 0) => `${(100 * x).toFixed(places)}%`;
const sign = (x: number) => (x < 0 ? "−" : "+");
/** A change in loss, to two places, or three where two would hide it. */
const move = (x: number, places = Math.abs(x) < 0.1 ? 3 : 2) => {
  const size = Math.abs(x).toFixed(places);
  return Number(size) === 0 ? size : `${sign(x)}${size}`;
};
const between = (g: { lo: number; hi: number }, places = 3) => `${g.lo < 0 ? "−" : ""}${Math.abs(g.lo).toFixed(places)} to ${g.hi < 0 ? "−" : ""}${Math.abs(g.hi).toFixed(places)}`;
const cost = (w: Which, id: string) => costOf(d, w, id);
const inBlocks = (w: Which) => d[w].tables.filter((t) => t.name !== "words");
const far = (w: Which) => [...inBlocks(w)].sort((a, b) => b.far - a.far);
/** A table of DistilGPT-2 in words; blocks counted from 0, as in its file. */
const TABLE_NAME: Record<string, string> = { "attn.c_attn": "the table that makes queries, keys and values", "attn.c_proj": "the table at the end of attention", "mlp.c_fc": "the first table after attention", "mlp.c_proj": "the last table" };
const short = (name: string) => {
  const [, block, table] = name.match(/^transformer\.h\.(\d+)\.(.+)$/)!;
  return `${TABLE_NAME[table]} in block ${block}`;
};
const only = inBlocks("distil").map((t) => ({ ...t, cost: cost("distil", `only-${t.name}`) }));
const worst = [...only].sort((a, b) => b.cost.mean - a.cost.mean)[0];
const furthest = [...only].sort((a, b) => b.far - a.far)[0];
const tune = tuneRows(d);
const row = (b: Base) => tune.find((r) => r.base === b)!;
/** What training on the rounded base was worth there: every seed both have, and at 4 bits the five fresh ones alone. */
const worth = { even3: worthOf(d, "even3"), nf4: worthOf(d, "nf4"), nf4Fresh: worthOf(d, "nf4", fresh) };
/** Run unrounded: an adapter trained on a rounded base against one trained on the unrounded model. */
const back = (b: Rounded) => paired(scored(d, waysOf(b).unrounded), scored(d, PLAIN));
/** At a rate that was not picked, seed 1: how much worse the adapter from the unrounded model does beside a rounded base than the one trained there. */
const otherRate = (b: Rounded, rate: number) => {
  const at = (trained: Base) => d.tune.mergeRates.find((x) => x.runs === b && x.trained === trained && x.rate === rate)!.test;
  return at("none") - at(b);
};
const ways = { nf4: wayRows(d, "nf4"), even3: wayRows(d, "even3") };
const agreeing = (g: Paired) => g.each.filter((x) => Math.sign(x) === Math.sign(g.mean)).length;
const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** The cost text by text, lowest and highest. */
const byText = (w: Which, id: string) => {
  const t = versus(d, w, id, "base").texts.map((x) => x.mean);
  return `${two(Math.min(...t))} to ${two(Math.max(...t))}`;
};
const clearOn = (w: Which, a: string, b: string) => versus(d, w, a, b).texts.filter((t) => t.real && t.mean < 0).length;
const onText = (w: Which, a: string, b: string, name: string) => versus(d, w, a, b).texts.find((t) => t.name === name)!;
/** What a card has left once the 72B is on it, and how much text that is. */
const left72 = CARD_GB - total(holdBytes(Q72, 4)) / 1e9;
const leftTokens = 1000 * Math.floor((left72 * 1e9) / cacheBytes(Q72) / 1000);
const atEnd = d.tune.runs.filter((r) => stopRow(r) === r.curve.at(-1)).length;
const WAY: Record<Way, string> = {
  beside: "Trained on the rounded base, run beside it",
  again: "The same, added to the rounded weights, rounded again",
  through: "The same, added to the unrounded weights, then rounded",
  unrounded: "The same, added to the unrounded weights, run unrounded",
  plainBeside: "Trained on the unrounded model, run beside the rounded base",
  plainThrough: "The same, added to its weights, then rounded",
};
/** The library's loss with its rulers rounded too, minus without. */
const doubled = (w: Which) => gap(d[w].bnb.double.loss, d[w].bnb.plain.loss);
const BASE_NAME: Record<Base, string> = { none: "unrounded, 32-bit", nf4: "4 bits, NF4", even3: "3 bits, even" };

const SOURCES: Source[] = [
  {
    title: "QLoRA: Efficient Finetuning of Quantized LLMs",
    publisher: "Dettmers, Pagnoni, Holtzman & Zettlemoyer, University of Washington (2023)",
    url: "https://arxiv.org/abs/2305.14314",
    used: "The method, the 16 NF4 values (appendix E), groups of 64, and double quantisation: 0.5 bits a weight for the rulers down to 0.127 (section 3). Its table 2 has NF4 ahead of evenly spaced 4-bit marks in perplexity, averaged over models of 125M to 13B. It reports that 4-bit QLoRA matches 16-bit tuning “across scales, tasks, and datasets”, measured as benchmark scores, and says it did not establish that against full 16-bit tuning at 33B and 65B (section 8).",
  },
  {
    title: "LLM.int8(): 8-bit Matrix Multiplication for Transformers at Scale",
    publisher: "Dettmers, Lewis, Belkada & Zettlemoyer (2022)",
    url: "https://arxiv.org/abs/2208.07339",
    used: "On rulers: “a single outlier can reduce the quantization precision of all other values.” The outliers it is about are in the numbers flowing through a big model, from about 6.7 billion weights up, not in the weights as here. On speed: BLOOM-176B in 8 and 16 bits (table 6). Its method rounds those flowing numbers too.",
  },
  {
    title: "The Super Weight in Large Language Models",
    publisher: "Yu, Wang, Shan, Reed & Wan (2024)",
    url: "https://arxiv.org/abs/2411.07191",
    used: "Read as its abstract: removing “as few as a single parameter can destroy an LLM’s ability to generate text”, and keeping such weights exact while clipping the other outliers helps plain rounding with large groups. Our test on Qwen2.5-0.5B is of the same kind, on another model.",
  },
  {
    title: "Bitsandbytes, Transformers documentation",
    publisher: "Hugging Face",
    url: "https://huggingface.co/docs/transformers/main/en/quantization/bitsandbytes",
    used: "“You should use NF4 for training 4-bit base models”; for running one, the type of marks “does not have a huge impact on performance”; double quantisation saves 0.4 bits a weight. What the library leaves alone, its default (FP4) and PEFT’s 32-bit step were read in the installed code (transformers 5.27.1, peft 0.22.0) and checked by loading Qwen2.5-0.5B and DistilGPT-2 with bitsandbytes 0.51.0 on a CPU.",
  },
  {
    title: "Qwen2.5-7B and Qwen2.5-72B, config.json and weight index",
    publisher: "Qwen team, Alibaba, on Hugging Face",
    url: "https://huggingface.co/Qwen/Qwen2.5-72B/blob/main/config.json",
    used: `The memory arithmetic. Our counts, ${fmt(Q7.params)} and ${fmt(Q72.params)} weights, match the bytes their weight files hold at two a weight.`,
  },
  {
    title: "DistilGPT-2 and Qwen2.5-0.5B",
    publisher: "Hugging Face; Qwen team, Alibaba",
    url: "https://huggingface.co/distilbert/distilgpt2",
    used: `The two models rounded: ${fmt(d.distil.params)} and ${fmt(d.qwen.params)} weights.`,
  },
  {
    title: "ggml-quants.c, llama.cpp",
    publisher: "ggml-org, on GitHub",
    url: "https://github.com/ggml-org/llama.cpp/blob/master/ggml/src/ggml-quants.c",
    used: "Our evenly spaced marks are its Q4_0: 16 marks, zero among them, one end on the group’s furthest weight. It uses groups of 32. The search for a ruler’s length in the k-quants was read there too.",
  },
  {
    title: "GPTQ: Accurate Post-Training Quantization for Generative Pre-trained Transformers",
    publisher: "Frantar, Ashkboos, Hoefler & Alistarh (2022)",
    url: "https://arxiv.org/abs/2210.17323",
    used: "How it corrects as it rounds, and its results for OPT-175B on WikiText2 against plain rounding on the same rulers (table 5).",
  },
  {
    title: "AWQ: Activation-aware Weight Quantization for LLM Compression and Acceleration",
    publisher: "Lin and others (2023)",
    url: "https://arxiv.org/abs/2306.00978",
    used: "How it protects the weights that matter most, its results for Llama-2-7B (table 4), and the speed of its own 4-bit program.",
  },
  {
    title: "LLM-QAT: Data-Free Quantization Aware Training for Large Language Models",
    publisher: "Liu and others (2023)",
    url: "https://arxiv.org/abs/2305.17888",
    used: "Training a model with the rounding in place, and the quoted sentence from its abstract.",
  },
  {
    title: "GGUF, Hub documentation",
    publisher: "Hugging Face",
    url: "https://huggingface.co/docs/hub/gguf",
    used: "The layout of the k-quants: weights a ruler, and bits a weight.",
  },
  {
    title: "Choose a method, Transformers documentation",
    publisher: "Hugging Face",
    url: "https://huggingface.co/docs/transformers/main/en/quantization/selecting",
    used: "The quoted words on AWQ and GPTQ.",
  },
  {
    title: "Alice’s Adventures in Wonderland; A Plain Cookery Book for the Working Classes; The Adventures of Old Man Coyote; Dolly 15k",
    publisher: "Carroll; Francatelli (1852); Burgess (1916), Project Gutenberg ebooks 11, 22114 and 46952; Databricks (2023)",
    url: "https://huggingface.co/datasets/databricks/databricks-dolly-15k",
    used: `The text both models are scored on: ${d.text.each} passages of ${d.text.tokens} tokens from each. Only losses are shown. The recipes are also the tuning text, split as in chapters 15 and 16.`,
    licence: "Books: public domain in the USA. Dolly: CC BY-SA 3.0",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "choice",
    prompt: "A 4-bit model scores far worse than its 16-bit original. The tool gave each whole table one ruler, reaching its furthest weight. What do you try first, still at 4 bits?",
    options: ["Longer rulers, to leave room past the furthest weight", "A ruler for every 64 weights, at half a bit a weight", "More exact sums, done in 32 bits and not in 16"],
    answer: 1,
    because: `One far weight stretches a whole table’s ruler, and the rest land on a few marks. On DistilGPT-2 the change took the 4-bit cost from ${two(cost("distil", "even4-table").mean)} to ${two(cost("distil", "even4-64").mean)}. Longer rulers spread the marks wider still, and exact sums cannot bring back what rounding threw away.`,
  },
  {
    kind: "sort",
    prompt: "You tune a model with QLoRA, on the library’s usual settings. Where does each thing sit?",
    buckets: [
      { id: "four", label: "4 bits, frozen", hint: "rounded once" },
      { id: "wide", label: "16 bits or more, frozen", hint: "left alone" },
      { id: "trained", label: "Trained", hint: "changes at every step" },
    ],
    items: [
      { id: "a", text: "The adapter’s columns and rows, B and A", bucket: "trained" },
      { id: "t", text: "The big tables inside the blocks", bucket: "four" },
      { id: "o", text: "The output table, which scores the next word", bucket: "wide" },
      { id: "avg", text: "Adam’s running averages for the adapter", bucket: "trained" },
      { id: "e", text: "The word table, which reads each token", bucket: "wide" },
    ],
    because: "Only the tables inside the blocks are rounded, and they hold most of a big model’s weights. The library leaves the word and output tables alone. The adapter must take tiny steps, and a 16-mark ruler has no room for those, so it is kept in 16 bits or more.",
  },
];

/** A table whose cells never push a phone sideways. */
const TH = ({ children, wide }: { children: React.ReactNode; wide?: boolean }) => <th className={`py-1 pr-1 align-bottom font-semibold sm:pr-2 ${wide ? "sm:w-[30%]" : ""}`}>{children}</th>;
const TD = ({ children, bold }: { children: React.ReactNode; bold?: boolean }) => <td className={`data py-1 pr-1 align-top sm:pr-2 ${bold ? "font-bold" : ""}`}>{children}</td>;
const Name = ({ children }: { children: React.ReactNode }) => <td className="py-1 pr-1 align-top sm:pr-2">{children}</td>;
const TABLE = "w-full text-left text-[0.6875rem] leading-snug sm:text-[0.8125rem]";
const ROW = "border-ink/10 border-b last:border-0";
const link = "underline underline-offset-2";
const Head = ({ cols }: { cols: string[] }) => (
  <thead>
    <tr className="border-ink/20 border-b">
      {cols.map((c, i) => (
        <TH key={c} wide={i === 0}>
          {c}
        </TH>
      ))}
    </tr>
  </thead>
);
/** A change with the mark that says its interval takes in zero. */
const Move = ({ g }: { g: Gap }) => (
  <>
    {move(g.mean)}
    {g.real ? null : <span className="text-ink-faint block">luck</span>}
  </>
);

const RULER_NAME: Record<string, string> = { table: "a whole table", row: "a row", "64": `${GROUP} weights` };
/** Loss change by width and ruler, for one model. */
const WidthTable = ({ w }: { w: Which }) => (
  <table className={TABLE}>
    <caption className="label text-ink-faint pb-1 text-left">
      {NAME[w]}, {two(lossOf(d, w, "base"))} unrounded: change in loss (rounding error)
    </caption>
    <Head cols={["Bits", ...RULERS.map((r) => `One ruler for ${RULER_NAME[String(r)]}`)]} />
    <tbody>
      {WIDTHS.map((b) => (
        <tr key={b} className={ROW}>
          <TD bold>{b}</TD>
          {RULERS.map((r: Ruler) => (
            <TD key={r}>
              {move(cost(w, evenId(b, r)).mean)} <span className="text-ink-faint">({pct(runOf(d, w, evenId(b, r)).err, runOf(d, w, evenId(b, r)).err < 0.1 ? 1 : 0)})</span>
            </TD>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);

const HOLD: { width: Width; name: string }[] = [
  { width: 16, name: "16 bits" },
  { width: 8, name: "8 bits" },
  { width: 4, name: "4 bits" },
  { width: "4dq", name: "4 bits, rulers in 8" },
];

export default function QuantisationLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you pick",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Quantisation: fewer bits, <span className="text-blue-text">same model?</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">
            Most of a model&rsquo;s memory is its weights, and each is a number written in so many bits. Write it in fewer, and what happens?
          </p>
          <RulerReel view={v} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <PickTheRuler view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="quant-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="quant-card" className="display-md">
        What it means on Monday: fewer bits
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        Measured by rounding DistilGPT-2 ({millions(d.distil.params)} weights) and Qwen2.5-0.5B ({millions(d.qwen.params)}). We round each weight to its nearest mark and do nothing else; better methods lose less at the same bits (&ldquo;What practice adds&rdquo;, below). Rounding is simulated, so this is about quality, not speed. The memory figures are sums from the published shapes of two larger models; we did not run those.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-teal border-l-4 pl-3">
          <strong>1. Do the memory sum first.</strong>{" "}&ldquo;4 bits&rdquo; is really 4.5 with a ruler for every {GROUP}{" "}weights, and the word table, the output table and the norms usually stay at 16. So Qwen2.5-7B takes {GB(total(holdBytes(Q7, 4)))}{" "}GB, not {GB(Q7.params / 2)}. Then add room for the text: for every 1,000 tokens, {((1000 * cacheBytes(Q7)) / 1e9).toFixed(2)}{" "}GB on that model and{" "}
          {((1000 * cacheBytes(Q72)) / 1e9).toFixed(2)}{" "}on the 72B one, for each text at once (its KV cache, the notes it keeps on what it has read). At 4 bits the 72B leaves a {CARD_GB}{" "}GB graphics card {left72.toFixed(1)}{" "}GB: about {fmt(leftTokens)}{" "}tokens.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>2. Take the most bits that fit.</strong>{" "}With plain rounding, 8 bits and a ruler a row, which is how bitsandbytes stores them, moved the loss by {Math.max(...BOTH.map((w) => Math.abs(cost(w, "even8-row").mean))).toFixed(3)}{" "}at most. 4 bits with a ruler for every {GROUP}{" "}weights added {two(cost("distil", "even4-64").mean)}{" "}on DistilGPT-2 and {two(cost("qwen", "even4-64").mean)}{" "}on Qwen; 3 bits {two(cost("distil", "even3-64").mean)}{" "}and {two(cost("qwen", "even3-64").mean)}. So with plain rounding 8 is close to free, 4 has a price to measure, and 3 is a last resort. (bitsandbytes&rsquo; 8-bit mode also rounds the numbers flowing through the model. We did not test that.)
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>3. Ask how many weights share a ruler.</strong>{" "}At 4 bits, one ruler a table wrecked both models: loss up {two(cost("distil", "even4-table").mean)}{" "}and {two(cost("qwen", "even4-table").mean)}. The common formats group finely: 64 in bitsandbytes at 4 bits, 32 in llama.cpp&rsquo;s Q4_0. In bitsandbytes (the library behind 4-bit loading in Hugging Face&rsquo;s transformers) choose NF4, which puts more of its marks near zero, over the default, FP4. It cost our models {two(-versus(d, "distil", "nf4-64", "fp4-64").all.mean)}{" "}and {two(-versus(d, "qwen", "nf4-64", "fp4-64").all.mean)}{" "}less, and less on each of the four texts.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>4. Leave the layer that scores the next word at 16 bits.</strong>{" "}The usual library does it for you. Rounded to 4 bits as well, it cost DistilGPT-2 another {two(versus(d, "distil", "even4-64+words", "even4-64").all.mean)}{" "}and Qwen another {two(versus(d, "qwen", "even4-64+words", "even4-64").all.mean)}: it depends on the model. On a big one there is little to win. In the 72B, everything outside the blocks is {pct(1 - Q72.inBlocks / Q72.params)}{" "}of the weights.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>5. Tune on the version you will run.</strong>{" "}We ran two adapters beside the same 3-bit DistilGPT-2. The one trained on the unrounded model ended {two(v.tune.elsewhere)}{" "}behind; the one trained on the 3-bit model, {two(row("even3").behind.mean)}. That is {two(worth.even3.mean)}{" "}better ({between(worth.even3, 2)}, {COUNT[worth.even3.seeds.length]}{" "}seeds). At 4 bits the gain was small and only just outside luck: {worth.nf4Fresh.mean.toFixed(3)}{" "}({between(worth.nf4Fresh)}, {COUNT[worth.nf4Fresh.seeds.length]}{" "}seeds).
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>6. Too big to tune at 16 bits? Use QLoRA.</strong>{" "}The blocks&rsquo; tables frozen in 4-bit NF4, a rank {RANK}{" "}adapter beside them: {GB(tuneBytes(Q7, 4, RANK, true))}{" "}GB for the 7B, not {GB(tuneBytes(Q7, 16, RANK))}. The price on DistilGPT-2: it ended {row("nf4").behind.mean.toFixed(3)}{" "}behind the unrounded model tuned the same way ({between(row("nf4").behind)}, {COUNT[row("nf4").behind.seeds.length]}{" "}seeds), from {(row("nf4").start - row("none").start).toFixed(3)}{" "}before tuning. The paper, on benchmark scores, found that tuning recovers it all; against tuning every weight, it had not shown that for 33B and 65B.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>7. Score what you ship.</strong>{" "}Keep the adapter beside the base it was trained on. Merging ours into the rounded weights and rounding again undid part of the tuning on every seed: {two(wayGap(d, "nf4", "again", "beside").mean)}{" "}worse at 4 bits, {two(wayGap(d, "even3", "again", "beside").mean)}{" "}at 3. Whatever you end up shipping, compare that exact version with the 16-bit one on your own held-back text.
        </li>
      </ol>
      <table className={TABLE}>
        <caption className="label text-ink-faint pb-1 text-left">Qwen2.5-7B and 72B, GB before any text: to hold, and to tune a rank {RANK} adapter</caption>
        <Head cols={["Blocks’ tables at", "7B: hold", "7B: tune", "72B: hold", "72B: tune"]} />
        <tbody>
          {HOLD.map((h) => (
            <tr key={h.name} className={ROW}>
              <Name>{h.name}</Name>
              {[Q7, Q72].flatMap((m) => [
                <TD key={`${m.name}h`} bold>
                  {GB(total(holdBytes(m, h.width)))}
                </TD>,
                <TD key={`${m.name}t`}>{GB(tuneBytes(m, h.width, RANK, h.width !== 16))}</TD>,
              ])}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-ink-faint text-[0.75rem] leading-snug">
        1 GB is a billion bytes. At 8 bits a ruler serves a row, at 4 bits {GROUP}{" "}weights. Tuning adds 16 bytes for each adapter number, as in chapter 16. On a rounded base it also counts the usual preparation by PEFT, Hugging Face&rsquo;s library for adapters, which turns what was left at 16 bits into 32: skip that step and it is {GB(holdBytes(Q7, 4).rest)}{" "}and {GB(holdBytes(Q72, 4).rest)}{" "}GB less. Left out: the numbers kept while text goes through, which grow with its length and how many texts at once. So tuning the 72B at 4 bits is too much for a {CARD_GB}{" "}GB card, and with its rulers in 8 bits {(CARD_GB - tuneBytes(Q72, "4dq", RANK, true) / 1e9).toFixed(1)}{" "}GB is all that is left. Card makers count a GB as 2<sup>30</sup>{" "}bytes, so a real {CARD_GB}{" "}GB card holds {((CARD_GB * 2 ** 30) / 1e9).toFixed(1)}{" "}of ours: with plain 4 bits that still leaves the tuning only{" "}
        {((CARD_GB * 2 ** 30 - tuneBytes(Q72, 4, RANK, true)) / 1e9).toFixed(1)}.
      </p>
      <p className="label text-ink-faint pt-1">The same words a paper uses</p>
      <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[0.875rem] leading-snug sm:grid-cols-[auto_1fr] sm:gap-y-1">
        {[
          ["rounding weights to fewer bits", <><em>quantisation</em> (American: <em>quantization</em>)</>],
          ["how far apart a ruler’s marks stand", <>the <em>scale</em> or <em>step size</em></>],
          ["one ruler for a table, a row, a small group", <><em>per-tensor</em>, <em>per-channel</em>, <em>per-group</em> or <em>block-wise</em></>],
          ["16 marks, closer together near zero", <><em>NF4</em>, 4-bit NormalFloat</>],
          ["rounding the rulers too", <><em>double</em> or <em>nested quantisation</em></>],
          ["a frozen 4-bit model with an adapter trained beside it", <em key="q">QLoRA</em>],
        ].map(([a, b], i) => (
          <Fragment key={i}>
            <dt className="font-semibold max-sm:mt-1.5">{a}</dt>
            <dd>{b}</dd>
          </Fragment>
        ))}
      </dl>
      <p className="text-ink-soft text-[0.875rem] leading-snug">
        Now a model of {(Q7.params / 1e9).toFixed(1)}{" "}billion weights can be tuned in {GB(tuneBytes(Q7, "4dq", RANK, true))}{" "}GB, before any text. Memory is no longer the hard part. What you feed it is: how many examples, how clean, in what shape, and which ones you hold back. That is the next question.
      </p>
    </section>
  );

  const tail = (
    <>
      <div data-section="deeper" className="space-y-4">
        <Fold title="The maths, step by step" note="Rounding by hand, what each bit costs, outliers, NF4, which tables, and the bytes.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. What 16, 8 and 4 bits mean.</strong>{" "}b bits can say 2<sup>b</sup>{" "}different things: 65,536 at 16 bits, 256 at 8, 16 at 4. The 16-bit formats spend theirs like scientific notation. <em>float16</em>{" "}has one bit
              for the sign, 5 for the size and 10 for the digits; <em>bfloat16</em>, the usual one for language models, has 1, 8 and 7: a wider reach, fewer digits. On DistilGPT-2, published in 32 bits, float16 moved the weights by {pct(runOf(d, "distil", "float16").err, 2)} of their size and bfloat16 by{" "}
              {pct(runOf(d, "distil", "bfloat16").err, 2)}. Neither moved the loss by as much as 0.0001. At 8 bits and below, the marks need a ruler to say how large they are.
            </p>
            <p>
              <strong>2. Rounding by hand.</strong>{" "}Take a group of weights w that share a ruler. Find the one furthest from zero, m. The step is s = m / &minus;2<sup>b&minus;1</sup>. Store q = round(w / s), a whole number from &minus;2<sup>b&minus;1</sup>{" "}to 2<sup>b&minus;1</sup>{" "}&minus; 1, and s once for the group. The model reads back
              q &times; s. The minus sign puts m itself exactly on the end mark. At 4 bits this is llama.cpp&rsquo;s Q4_0. The errors are spread roughly evenly over half a step either side, so their typical size is about s/&radic;12: halve the marks and the error doubles.
            </p>
            <p>
              <strong>3. What each bit costs.</strong>{" "}&ldquo;Rounding error&rdquo; is the typical size of the moves (root mean square) as a share of the typical size of the weights. All tables inside the blocks rounded; {d.text.names.length * d.text.each} passages of real text.
            </p>
            <WidthTable w="distil" />
            <p>
              Read down the last column: the error doubles with every bit taken away, and the change in loss grows faster: nearly five times from 4 bits to 3. That is why, with plain rounding, 8 bits looks free, 4 bits costs something and 3 costs a lot. (Rounding is a small shake, and at 8 bits with a ruler a row it happened to land {Math.abs(cost("distil", "even8-row").mean).toFixed(3)}{" "}on the good side.) Intervals for the last column: 4 bits {between(cost("distil", "even4-64"))}, 3 bits{" "}
              {between(cost("distil", "even3-64"), 2)}. Smaller groups help and larger ones hurt: at 4 bits, {[32, 64, 128, 256].map((g) => `${move(cost("distil", `even4-${g}`).mean)} with ${g}`).join(", ")}. Qwen went the same way: {[32, 64, 128].map((g) => move(cost("qwen", `even4-${g}`).mean)).join(", ")}{" "}with 32, 64 and 128.
            </p>
            <p>
              <strong>4. Outliers, and where a ruler ends.</strong>{" "}Most weights are small, and a few are not. In {short(furthest.name)}{" "}of DistilGPT-2 (blocks counted from 0), one weight in a thousand is beyond {furthest.thousandth.toFixed(1)}{" "}times the typical size (the standard deviation), and one is at {Math.round(furthest.far)}{" "}times. A whole-table ruler that reaches it at 4 bits
              puts {fmt(d.look.table[8])}{" "}of the {fmt(d.look.in * d.look.out)}{" "}weights on zero. Not every DistilGPT-2 table is that bad: the furthest weight is {Math.round(Math.min(...inBlocks("distil").map((t) => t.far)))}{" "}times the typical size in the mildest of them. In Qwen2.5-0.5B it runs from{" "}
              {Math.round(Math.min(...inBlocks("qwen").map((t) => t.far)))} to {Math.round(far("qwen")[0].far)}.
            </p>
            <p>
              How far out is not how much it hurts. Round one table at a time, 4 bits, one ruler each: {short(furthest.name)}, wiped almost to zero, costs {move(furthest.cost.mean, 2)}; {short(worst.name)}, whose furthest weight is only {Math.round(worst.far)}{" "}times the typical size, costs {move(worst.cost.mean, 2)}.
            </p>
            <p>
              A ruler need not reach the furthest weight. Stop it short, cut the far weights back to the end mark, and choose the length that makes the total squared error smallest. One such ruler a table costs DistilGPT-2 {move(cost("distil", "clip8-table").mean)}{" "}at 8 bits, where stretched ones cost{" "}
              {move(cost("distil", "even8-table").mean)}, and still {move(cost("distil", "clip4-table").mean)}{" "}at 4. That is no general advice: on Qwen the same step was a disaster, for a reason in point 6.
            </p>
            <p>
              (The outliers in the LLM.int8() paper are a different kind: a few of the numbers flowing through a big model, not its weights. The same reasoning applies: one huge number spoils a shared ruler.)
            </p>
            <p>
              <strong>5. Uneven marks: NF4.</strong>{" "}Most weights sit near zero, so the QLoRA paper puts more marks there. If the weights follow a bell curve, each NF4 mark is used about equally often. Against our evenly spaced marks, both 16 marks, NF4&rsquo;s change in loss minus the even marks&rsquo;:
            </p>
            <table className={TABLE}>
              <Head cols={["One ruler for", "DistilGPT-2 (texts where it is clear)", "Qwen2.5-0.5B (same)"]} />
              <tbody>
                {(["row", 32, 64, 128, 256] as const).map((g) => (
                  <tr key={g} className={ROW}>
                    <Name>{g === "row" ? "a row" : `${g} weights`}</Name>
                    {BOTH.map((w) => {
                      if (!d[w].runs[`nf4-${g}`] || !d[w].runs[`even4-${g}`]) return <TD key={w}>–</TD>;
                      const x = versus(d, w, `nf4-${g}`, `even4-${g}`).all;
                      return (
                        <TD key={w}>
                          <Move g={x} /> <span className="text-ink-faint">({clearOn(w, `nf4-${g}`, `even4-${g}`)} of {d.text.names.length})</span>
                        </TD>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Over all the text NF4 did better at every grouping we ran, on both models (– means not run). Text by text it is less even. On Qwen, with a ruler for every {GROUP}, its gain on Dolly, the one modern text, was {onText("qwen", "even4-64", "nf4-64", "dolly").mean.toFixed(3)}{" "}and within luck ({between(onText("qwen", "even4-64", "nf4-64", "dolly"))}); with 32, only one text in four showed a clear gain. So against evenly spaced marks in small groups, the gain is small and depends on the text.
            </p>
            <p>
              The choice bitsandbytes offers is another one: NF4 or its default 4-bit marks, FP4. There NF4 was better by {versus(d, "distil", "fp4-64", "nf4-64").all.mean.toFixed(3)}{" "}({between(versus(d, "distil", "fp4-64", "nf4-64").all)}) and {versus(d, "qwen", "fp4-64", "nf4-64").all.mean.toFixed(3)}{" "}({between(versus(d, "qwen", "fp4-64", "nf4-64").all)}), with a ruler for every {GROUP}, and clearly so on every text and both models.{" "}
              We checked against the library: of {fmt(d.distil.bnb.codes)}{" "}weights in DistilGPT-2&rsquo;s blocks and {fmt(d.qwen.bnb.codes)}{" "}in Qwen&rsquo;s, its NF4 and ours differ on {d.distil.bnb.codesDiffer + d.qwen.bnb.codesDiffer}. Hugging Face&rsquo;s guide advises NF4 for training, and says that for running a model the type of marks has no huge impact. Ours are two small models scored on loss, so take the size of this gap as theirs, not yours.
            </p>
            <p>
              <strong>6. Error is not loss.</strong>{" "}Ways of rounding should not be ranked by their error alone. In Qwen2.5-0.5B, at 8 bits with one ruler a table, cutting the rulers short brings the error down from {pct(runOf(d, "qwen", "even8-table").err, 1)}{" "}to {pct(runOf(d, "qwen", "clip8-table").err, 1)}{" "}and the cost in loss <em>up</em>{" "}from {move(cost("qwen", "even8-table").mean)}{" "}to{" "}
              {move(cost("qwen", "clip8-table").mean)}. Then we gave the {fmt(runOf(d, "qwen", "clipkeep8-table").kept!)}{" "}weights that had been cut, out of {millions(d.qwen.inBlocks)}, their own values back: {move(cost("qwen", "clipkeep8-table").mean)}. So a few far weights carry a lot. Yu and others found models that lose the ability to write when a single such weight is removed. DistilGPT-2 did not mind the cut: which way is
              better depends on the model, so score it.
            </p>
            <p>
              <strong>7. Which tables.</strong>{" "}The word table is {pct(d.distil.words / d.distil.params)}{" "}of DistilGPT-2 and {pct(d.qwen.words / d.qwen.params)}{" "}of Qwen2.5-0.5B, and both use it twice: to read each token, and as the output table, to score every possible next one. Round it too, and the loss moves by this much more than with the blocks alone:
            </p>
            <table className={TABLE}>
              <Head cols={["Word table and blocks at", "DistilGPT-2", "Qwen2.5-0.5B"]} />
              <tbody>
                {(
                  [
                    ["8 bits, even, 64 a ruler", "even8-64"],
                    ["4 bits, even, a row a ruler", "even4-row"],
                    ["4 bits, even, 64 a ruler", "even4-64"],
                    ["4 bits, even, 32 a ruler", "even4-32"],
                    ["4 bits, NF4, 64 a ruler", "nf4-64"],
                  ] as const
                ).map(([name, id]) => (
                  <tr key={id} className={ROW}>
                    <Name>{name}</Name>
                    {BOTH.map((w) => (
                      <TD key={w}>
                        <Move g={versus(d, w, `${id}+words`, id).all} />
                      </TD>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              At 4 bits it hurts DistilGPT-2 badly under every ruler we tried, and Qwen far less. We have no test that says why. On DistilGPT-2 it is the scoring that suffers: with NF4, rounding only the copy that reads costs {move(cost("distil", "read-nf4").mean)}, only the copy that scores {move(cost("distil", "write-nf4").mean)}. There NF4, better inside the blocks, does worse than even marks, although its rounding error on
              that table is smaller. bitsandbytes, through transformers, leaves such a shared table alone: we loaded both models to check. By its code it leaves a separate output table alone too.
            </p>
            <p>
              <strong>8. The bytes.</strong>{" "}For n weights at b bits with a 32-bit ruler for each {GROUP}: n &times; b / 8 + n / {GROUP} &times; 4 bytes. At 4 bits that is 4.5 bits a weight, not 4. We packed one DistilGPT-2 table of {fmt(d.pack.weights)}{" "}weights two to a byte and wrote it to disk: {fmt(d.pack.bytes)}{" "}bytes, exactly the sum, against {fmt(d.pack.float16Bytes)}{" "}at 16 bits.
              The paper&rsquo;s <em>double quantisation</em>{" "}stores the rulers in 8 bits too, with one 32-bit number for each 256 of them: 4.127 bits a weight.
              {" "}bitsandbytes did the same on our two models, and its own bytes match: {fmt(d.distil.bnb.plain.bytes)}{" "}for DistilGPT-2&rsquo;s blocks. Rounding the rulers as well moved the loss by {move(doubled("distil").mean, 4)}{" "}and {move(doubled("qwen").mean, 4)}.
            </p>
            <p>
              <strong>9. Luck.</strong>{" "}Rounding has no dice, so there are no seeds. What could differ is the text. Every change in loss is taken passage by passage, and we call it luck when its 95% interval (Student&rsquo;s t, over {d.text.names.length * d.text.each}{" "}passages) takes in zero. That interval speaks for these four texts, not for all text, and passages from one book are alike, so it is on the narrow side. The cost itself depends on the text: 3 bits with a ruler for every {GROUP}{" "}cost DistilGPT-2 {byText("distil", "even3-64")}{" "}from text to text, where the interval over all of them is {between(cost("distil", "even3-64"), 2)}; 4 bits cost Qwen {byText("qwen", "even4-64")}. Both cost least on Dolly. The passages come from three old books and one set of modern questions and answers; the two models may have met all of
              them in training.
            </p>
          </div>
        </Fold>

        <Fold title="The second model" note={`The same rounding on Qwen2.5-0.5B, ${(d.qwen.params / d.distil.params).toFixed(0)} times larger.`}>
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>Qwen2.5-0.5B was published in bfloat16, so 16 bits is where it starts. The same passages, the same marks and rulers.</p>
            <WidthTable w="qwen" />
            <p>
              The last two columns tell the same story as DistilGPT-2&rsquo;s: 8 bits close to free, then each bit costs more than the last. The first does not. One ruler a table at 8 bits cost Qwen {move(cost("qwen", "even8-table").mean)}{" "}and DistilGPT-2 {move(cost("distil", "even8-table").mean)}. So on DistilGPT-2, 4 bits with a ruler for every {GROUP}{" "}beats 8 bits with one a table; on Qwen it is the other way round. Do
              not expect a rule about bits against rulers to carry over from one model to another.
            </p>
            <p>
              Once a model is broken, fewer bits need not look worse: with one ruler a table, Qwen&rsquo;s loss at 4 bits is higher than at 2. At 4, 3 and 2 bits those losses are all above {Math.log(151936).toFixed(1)}, what an even guess over its {fmt(151936)}{" "}tokens would score. They are not usable models.
            </p>
            <p>Its sums run in bfloat16 inside the blocks and 32 bits at the output. As a check, 4 bits with a ruler for every {GROUP}{" "}was scored again all in 32 bits: {move(gap(d.qwen32.group4, d.qwen32.base).mean, 4)}, against {move(cost("qwen", "even4-64").mean, 4)}.</p>
          </div>
        </Fold>

        <Fold title="What practice adds" note="Better ways to round than ours, and whether fewer bits run faster. From papers; we ran none of these.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              Everything we measured rounds each weight to its nearest mark and stops. That is what bitsandbytes does as it loads a model. It needs no example text. Methods that work harder lose less at the same number of bits, so our prices for 4 and 3 bits are prices for plain rounding.
            </p>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>GPTQ</strong>{" "}rounds a table piece by piece, and after each piece adjusts the weights still to come to make up for the error so far. It reads some sample text to know which errors matter. In its paper, OPT-175B rounded to 3 bits with a ruler a row went from a perplexity (e to the power of the loss; lower is better) of 8.34 to 8.68. Rounded to the nearest mark on the same rulers, it went to 7,300.
              </li>
              <li>
                <strong>AWQ</strong>{" "}also reads sample text, finds the few weights that meet the largest inputs, and scales them up before rounding so that they lose less. For Llama-2-7B at 3 bits, a ruler for every 128 weights, its paper has perplexity going from 5.47 to 6.24, against 6.66 for plain rounding. At 4 bits the two are close: 5.60 and 5.73.
              </li>
              <li>
                <strong>GGUF k-quants</strong>, the formats named like Q4_K in llama.cpp, give every 16 or 32 weights a ruler and store the rulers in few bits too: Q4_K comes to 4.5 bits a weight. The code tries several lengths for each ruler and keeps the one with the smallest error, where ours always reaches the furthest weight.
              </li>
              <li>
                <strong>Quantisation-aware training</strong>{" "}trains the model itself with the rounding in place, so that its weights learn to live with it. It costs a training run. The LLM-QAT paper reports &ldquo;large improvements over training-free methods, especially in the low-bit settings&rdquo;. Our 3-bit adapter is a small cousin: the base stayed frozen and only the adapter learned around it.
              </li>
            </ul>
            <p>
              Hugging Face&rsquo;s guide to choosing sums it up for 4 bits: AWQ and GPTQ &ldquo;often lead but need calibration&rdquo;, which is the sample text.
            </p>
            <p>
              <strong>Fewer bits is not by itself faster.</strong>{" "}There are fewer bytes to fetch, which saves time, but they must be turned back into wider numbers before the sums, which takes time. Which one wins depends on the code and the card. In the LLM.int8() paper, a model of 176 billion weights on the same eight cards took 253 thousandths of a second a token in 8 bits and 239 in 16, one text at a time. AWQ&rsquo;s authors wrote their own program for 4 bits and report more than three times the speed of Hugging Face&rsquo;s 16-bit one. Time your own model on your own card.
            </p>
          </div>
        </Fold>

        <Fold title="Tuning on a rounded base, and merging" note={`DistilGPT-2 on the recipes: three bases, then what to do with the adapter.`}>
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              Chapter 16&rsquo;s fine-tune, through the same code: a rank {RANK}{" "}adapter beside all four tables in each of the 6 blocks, the same recipes read 5 times at most, scored every half pass. Only the frozen base differs. Each base got its own search for a learning rate (0.001, 0.003 and 0.01), and rate and stopping step were
              chosen on recipes kept for choosing. The scores are on other recipes.
            </p>
            <table className={TABLE}>
              <Head cols={["Base", "Rate", "Recipes, before", "Recipes, after", "Behind", "Alice, after"]} />
              <tbody>
                {tune.map((r) => (
                  <tr key={r.base} className={ROW}>
                    <Name>{BASE_NAME[r.base]}</Name>
                    <TD>{r.rate}</TD>
                    <TD>{two(r.start)}</TD>
                    <TD>{two(mean(r.test))}</TD>
                    <TD>{r.base === "none" ? "–" : <Move g={r.behind} />}</TD>
                    <TD>{two(mean(r.alice))}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-ink-faint text-[0.8125rem] leading-snug">
              Loss, lower is better, averaged over {row("nf4").test.length}{" "}seeds for the first two and {row("even3").test.length}{" "}for 3 bits. &ldquo;Behind&rdquo; pairs runs of the same seed: seeds 6 to 10 for 4 bits, 1 to 3 for 3 bits. &ldquo;Before&rdquo; is after rounding and before tuning. Alice stands for the old skill: {two(row("none").aliceStart)}{" "}in the untouched model. Both rounded bases have a ruler for every {GROUP}{" "}weights.
            </p>
            <p>
              <strong>3 bits.</strong>{" "}{two(row("even3").start - row("none").start)}{" "}behind before tuning, {two(row("even3").behind.mean)}{" "}after ({between(row("even3").behind, 2)}). The adapter learned recipes, and made up for part of the rounding on the way. Not all: at each of the three rates it stayed behind.
            </p>
            <p>
              <strong>4 bits.</strong>{" "}{(row("nf4").start - row("none").start).toFixed(3)}{" "}behind before, {row("nf4").behind.mean.toFixed(3)}{" "}after ({between(row("nf4").behind)}), on every one of five seeds. Those five are a later batch, and here is why. We planned three seeds; all were behind, but the interval took in zero, so we added two, and then it did not. Adding runs until the answer is clear makes luck look like a finding. So we fixed five fresh seeds, no more to follow, and counted only those. (Seeds 1 to 5:{" "}
              {row("nf4").early.mean.toFixed(3)}, {between(row("nf4").early)}. All ten: {row("nf4").all.mean.toFixed(3)}, {between(row("nf4").all)}.) The rounded base stayed a little behind, and tuning did not visibly close the gap.
            </p>
            <p>
              The paper says that tuning fully recovers what 4-bit rounding loses. It measured something else: scores on benchmarks, on models up to 65B, with rank 64. A gap of a few hundredths in loss, which is what we can see here, might not show in such a score. We have one small model, rank {RANK}, one book to learn from and plain rounding. {atEnd}{" "}of our {d.tune.runs.length}{" "}runs did best at the last step allowed, so more steps might change these gaps.
            </p>
            <p>
              <strong>Then what do you run?</strong>{" "}An adapter can run beside a base, or be merged: added into the weights, so that nothing extra runs. With a rounded base there is a choice of where it is trained, which copy of the weights it joins, and whether to round again. We scored them all, on recipes:
            </p>
            <table className={TABLE}>
              <Head cols={["The adapter", "4 bits, NF4", "3 bits, even"]} />
              <tbody>
                {ways.nf4.map((m, i) => (
                  <tr key={m.id} className={ROW}>
                    <Name>{WAY[m.id]}</Name>
                    {[m, ways.even3[i]].map((x, k) => (
                      <TD key={k}>
                        {x.test.toFixed(3)}
                        {x.move ? (
                          <span className="block">
                            {move(x.move.mean)}{" "}
                            <span className="text-ink-faint">
                              ({between(x.move)}){x.move.real ? null : " luck"}
                            </span>
                          </span>
                        ) : null}
                      </TD>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-ink-faint text-[0.8125rem] leading-snug">
              Loss, then the change from the first row with its 95% interval, seed by seed: {ways.nf4[1].move!.seeds.length}{" "}seeds at 4 bits, {ways.even3[1].move!.seeds.length}{" "}at 3. &ldquo;Luck&rdquo;: the interval takes in zero, or the seeds do not all point the same way.
            </p>
            <p>
              <strong>Where you train.</strong>{" "}At 3 bits it matters a great deal. The adapter trained on the unrounded model expects weights that are no longer there: beside the 3-bit base it did {two(worth.even3.mean)}{" "}worse ({between(worth.even3, 2)}) than the one trained there, and at the other two learning rates it was worse too, by{" "}
              {two(otherRate("even3", 0.001))} and {two(otherRate("even3", 0.01))}{" "}(one seed each). Training on the rounded base won back most of what rounding lost. At 4 bits, where rounding does less harm, there was less to win: {worth.nf4Fresh.mean.toFixed(3)}{" "}on the five fresh seeds ({between(worth.nf4Fresh)}), {worth.nf4.mean.toFixed(3)}{" "}on all ten ({between(worth.nf4)}), with {COUNT[agreeing(worth.nf4)]}{" "}of the ten pairs pointing that way. That is only just outside luck on the five, and it did not hold at every learning rate: at 0.001 it was {move(otherRate("nf4", 0.001))}, and at 0.01 training there did worse, {move(otherRate("nf4", 0.01))}{" "}(one seed each). Count on a small gain at best.
            </p>
            <p>
              It works in the other direction as well. Run unrounded, the adapter trained on the 3-bit base was {two(back("even3").mean)}{" "}behind the one trained on the unrounded model ({between(back("even3"), 2)}), and the one trained at 4 bits {two(back("nf4").mean)}{" "}({between(back("nf4"))}). So tune on the version you will run. If that is the 16-bit one and it fits while you tune, tune there. If it does not fit, QLoRA is what makes tuning possible: saving memory is its first purpose.
            </p>
            <p>
              <strong>Merging.</strong>{" "}Adding the adapter to the rounded weights and rounding again undid part of the tuning on every seed, at both widths, and at 3 bits most of it. Tuning&rsquo;s changes are small next to the space between two marks: at 4 bits, {pct(mean(d.tune.still.map((x) => x.sameMark)))}{" "}of the weights sat on the same mark after the second rounding as before. PEFT merges into a 4-bit model that way, and warns of it. So keep the adapter beside its base. If you must merge, add it to the unrounded weights and round once: that cost {two(wayGap(d, "nf4", "through", "beside").mean)}{" "}at 4 bits and {two(wayGap(d, "even3", "through", "beside").mean)}{" "}at 3. Then score what came out.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="DistilGPT-2 rounded in plain NumPy, then the real library’s settings.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It downloads DistilGPT-2 (353 MB), finds its furthest weight, rounds the tables in its blocks five ways, scores each on passages of Alice, and packs one table into 4 bits on disk. About a minute on one CPU core once the file is there. Try <code className="font-data">--bits 3</code> and{" "}
              <code className="font-data">--group 256</code>.{" "}
              <a href="/code/quantise.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-soft text-[0.9375rem]">For real work the usual tools are bitsandbytes, through Hugging Face&rsquo;s transformers, and PEFT for the adapter:</p>
            <pre className="bg-paper-sunk border-ink/15 overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{`import torch
from transformers import AutoModelForCausalLM, BitsAndBytesConfig
from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training

config = BitsAndBytesConfig(
    load_in_4bit=True,
    bnb_4bit_quant_type="nf4",             # the default is "fp4"
    bnb_4bit_use_double_quant=True,        # the rulers in 8 bits too
    bnb_4bit_compute_dtype=torch.bfloat16, # the sums; the default is 32-bit
)
model = AutoModelForCausalLM.from_pretrained("your/model", quantization_config=config)
print(model.get_output_embeddings())       # Linear, not Linear4bit: left alone

model = prepare_model_for_kbit_training(model)  # what was left at 16 bits becomes 32
model = get_peft_model(model, LoraConfig(r=8, lora_alpha=8, target_modules="all-linear"))
# ... train, scoring held-back examples, then:
model.save_pretrained("adapter")           # keep it, and the name of the base`}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">The set-up, down to the line with the dots, was run on Qwen2.5-0.5B on a CPU: the output table stayed unrounded, and the preparation step took the word table from 16 bits to 32. The training itself was not run this way: ours simulates the rounding. On your own GPU, check the current documentation for its settings.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Four weights share a 4-bit ruler: 0.8, &minus;0.3, 0.06 and &minus;0.12. With our evenly spaced marks, what does the model read back for each?
              <details className="text-ink-soft mt-1">
                <summary className={`cursor-pointer ${link}`}>Answer</summary>The furthest is 0.8, so the marks stand 0.8 / 8 = 0.1 apart. 0.8 stays 0.8, &minus;0.3 stays &minus;0.3, 0.06 becomes 0.1, and &minus;0.12 becomes &minus;0.1. Now swap 0.8 for 8: the marks stand 1 apart, and the other three all become 0.
              </details>
            </li>
            <li>
              Qwen2.5-7B has {fmt(Q7.inBlocks)}{" "}weights in the tables of its blocks and {fmt(Q7.params - Q7.inBlocks)}{" "}elsewhere. A post says that it takes 3.8 GB at 4 bits. What did they leave out?
              <details className="text-ink-soft mt-1">
                <summary className={`cursor-pointer ${link}`}>Answer</summary>
                3.8 GB is every weight at 4 bits and nothing else. The blocks take {fmt(Q7.inBlocks)} / 2 = {GB(holdBytes(Q7, 4).tables)}{" "}GB. The rulers, one 32-bit number for each {GROUP}{" "}weights, add {GB(holdBytes(Q7, 4).rulers)}. The rest, mostly the word table and the output table, stay at 2 bytes each: {GB(holdBytes(Q7, 4).rest)}. In all{" "}
                {GB(total(holdBytes(Q7, 4)))}{" "}GB, or {GB(total(holdBytes(Q7, "4dq")))}{" "}with the rulers in 8 bits. Then the text going through needs room as well.
              </details>
            </li>
            <li>
              A teammate compares two ways of rounding by their rounding error, and ships the one with the smaller error. What would you ask for before agreeing?
              <details className="text-ink-soft mt-1">
                <summary className={`cursor-pointer ${link}`}>Answer</summary>
                {"The loss of both on the same held-back text. "}The error counts every weight alike, and the model does not: at 8 bits with one ruler a table, Qwen2.5-0.5B did far worse with the rulers that halved its error (point 6 of the maths). Ask as well what each one takes in memory, rulers included, which layers were left at 16 bits, and whether the difference is larger than its interval.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="Two papers, a video, and what to look for in each.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <a href="https://arxiv.org/abs/2305.14314" target="_blank" rel="noreferrer noopener" className={link}>
                Dettmers et al., QLoRA
              </a>
              : section 3 is the whole method in two pages. Then read section 8, what they did not show: 33B and 65B against 16-bit tuning, and 3-bit bases.
            </li>
            <li>
              <a href="https://arxiv.org/abs/2208.07339" target="_blank" rel="noreferrer noopener" className={link}>
                Dettmers et al., LLM.int8()
              </a>
              : section 3 on rulers and outliers, and figure 1, where plain 8-bit rounding is fine for smaller models and fails from about 6.7 billion weights. Ours are far below that.
            </li>
            <li>
              <a href="https://www.youtube.com/watch?v=t1caDsMzWBk" target="_blank" rel="noreferrer noopener" className={link}>
                Mark Hennings, LoRA &amp; QLoRA Fine-tuning Explained In-Depth
              </a>{" "}
              (YouTube): for the settings an engineer has to choose, in another voice.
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
