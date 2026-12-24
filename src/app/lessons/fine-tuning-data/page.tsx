import { readFileSync } from "node:fs";
import path from "node:path";
import { SiftTheSet } from "@/components/games/SiftTheSet";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { PassLines } from "@/components/machines/PassLines";
import { RowsReel } from "@/components/machines/RowsReel";
import type { CheckBeat } from "@/lib/check";
import { type Gap, paired, type Paired } from "@/lib/game/pickTheRuler";
import {
  afterPasses,
  against,
  type Arm,
  armRuns,
  brokeEach,
  bySeed,
  capped,
  CLEAN,
  clean,
  cleanWorth,
  COPIED,
  doseOf,
  emptyEach,
  fmt,
  formEmpty,
  formStops,
  GOOD,
  keepCost,
  LEAK_ROWS,
  leakLine,
  leakRuns,
  loss,
  lossOf,
  lyingCost,
  lyingPick,
  mean,
  placeLoss,
  RATES,
  sifted,
  siftView,
  type Slip,
  slipCost,
  SLIPS,
  splitGap,
  splitRuns,
  spoilt,
  SPOILT,
  stops,
  type TuneData,
  two,
  wordOf,
} from "@/lib/game/siftTheSet";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("fine-tuning-data")!;

export const metadata = lessonMetadata(lesson);

/* Every run stays on the server; the reel and the game get a small view of them. */
const d = readGameData<TuneData>("tunedata.json");
const v = siftView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "fine-tuning-data.py"), "utf8");

/* Every number the copy quotes, read off the runs. */
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const pct = (x: number, places = 0) => `${(100 * x).toFixed(places)}%`;
const move = (x: number, places = 2) => (Number(Math.abs(x).toFixed(places)) === 0 ? (0).toFixed(places) : `${x < 0 ? "−" : "+"}${Math.abs(x).toFixed(places)}`);
/** An end that rounds to zero without being zero gets more digits, so that nobody has to guess on which side it lies. */
const end = (x: number, places: number): string => (x !== 0 && places < 5 && Number(Math.abs(x).toFixed(places)) === 0 ? end(x, places + 1) : move(x, places));
const between = (g: Gap, places = 2) => `${end(g.lo, places)} to ${end(g.hi, places)}`;
/** Clear needs two things; which of them failed? */
const note = (g: Gap) => (g.real ? "" : g.lo > 0 || g.hi < 0 ? " not all seeds" : " luck");
const flip = (g: Paired): Paired => ({ ...g, mean: -g.mean, lo: -g.hi, hi: -g.lo, each: g.each.map((x) => -x) });
const LOW = CLEAN[0];
const HIGH = CLEAN[CLEAN.length - 1];
const step = (a: number, b: number, rate?: number) => against(d.runs, clean(b), clean(a), undefined, rate);
const LOW_RATE = RATES[0];
const HIGH_RATE = RATES[1];
const DOUBLING = CLEAN.filter((n) => n !== 300);
const near8 = d.count.by["0.8"];
const [shareLow, shareMean, shareHigh] = d.related.share["0.6 or passage"];
const swapBig = keepCost(d.runs, spoilt("swap", 1600, 0.5));
const hurtAt = (rate?: number) => SPOILT.filter((a) => wordOf(keepCost(d.runs, a, undefined, rate)) === "worse").length;
const worseBy = SPOILT.filter((a) => keepCost(d.runs, a).mean > 0).length;
const dose = (times: number, rate?: number) => keepCost(d.runs, doseOf(times), undefined, rate);
const empties = (id: string) => emptyEach(d, id);
/** The share of its rows a draw of n should have in common with another. */
const shared = (n: number) => n / d.pool.train;
const splits = splitRuns(d);
const other: [string, (rate?: number) => Paired][] = [
  ["50 good rows doubled", (r) => step(50, 100, r)],
  ["100 good rows doubled", (r) => step(100, GOOD, r)],
  [`${GOOD} good rows doubled`, (r) => step(GOOD, 400, r)],
  ["400 good rows doubled", (r) => step(400, 800, r)],
  ["800 good rows doubled", (r) => step(800, 1600, r)],
  ...SPOILT.filter((a) => a.share === 0.5).map((a): [string, (rate?: number) => Paired] => [`${fmt(a.rows)} rows, half ${a.kind === "swap" ? "swapped" : "cut off"}, against the good half`, (r) => keepCost(d.runs, a, undefined, r)]),
  [`A tenth of ${GOOD} rows saved once more`, (r) => dose(1, r)],
  ["… three times more", (r) => dose(3, r)],
  ["… ten times more", (r) => dose(10, r)],
  ["A tenth of 50 rows saved ten times more", (r) => keepCost(d.runs, COPIED[0], undefined, r)],
  [`Half of a held-out set copies, ${LEAK_ROWS} rows: cost of its stop`, (r) => lyingCost(leakRuns(d.leak, LEAK_ROWS, r), 0.5)],
  ["Relatives kept apart: held-out rows that had one", (r) => flip(splitGap(d, "related", "1", r))],
  [`Relatives kept apart: all ${v.split.held}`, (r) => flip(splitGap(d, "all", "1", r))],
  ["Last line break missing, 400 rows", (r) => slipCost(d, "newline", "whole", r)],
];/** How surprised the model is by an answer behind somebody else's question: lower means it looks at the question less. */
const wrongQ = (a: Arm) => mean([...bySeed(armRuns(d.runs, a), (r) => r.wrongQuestion).values()]);
const deaf = (a: Arm) => against(d.runs, a, sifted(a), (r) => r.wrongQuestion);
const SWAPS = SPOILT.filter((a) => a.kind === "swap");
const leak1 = leakRuns(d.leak, LEAK_ROWS);
const leak4 = leakRuns(d.leak, 400);
const picks = (rs: typeof leak1, share: number, set?: "copiesOpened") => [...new Set(rs.map((r) => lyingPick(r, share, set).passes))].sort((a, b) => a - b).join(" or ");
const often = (a: Arm) => mean(armRuns(d.runs, a).map((r) => r.often!));
const once = (a: Arm) => mean(armRuns(d.runs, a).map((r) => r.once!));
const noStop = stops(d.wrote.filter((w) => w.arm.startsWith("nostop")));
const cutStop = stops(d.wrote.filter((w) => w.arm.startsWith("cut")));
const goodStop = stops(d.wrote.filter((w) => w.arm.startsWith("clean")));
const withStop = formStops(d, "same");
const chatCost = (id: string) => loss(d.chat[id].test) - loss(d.chat.same.test);
const qwen = (a: Arm) => d.qwen.filter((r) => r.kind === a.kind && r.rows === a.rows && r.share === a.share).sort((x, y) => x.seed - y.seed);
const qLoss = (a: Arm) => mean(qwen(a).map((r) => loss(r.test)));
const qGap = (a: Arm, b: Arm) => paired(bySeed(qwen(a)), bySeed(qwen(b)));
const q = (kind: string): Paired => qGap(spoilt(kind as "swap", 200, 0.5), clean(100));
const leakQ = leakRuns(d.qwenLeak, 100);
/** Rows Qwen is scored on: the first 150 of the 300. */
const QWEN_TEST = 150;
/** Twice the rows once, minus the rows twice: about equal steps. */
const twice = (n: number) => paired(bySeed(armRuns(d.runs, clean(2 * n)), afterPasses(1)), bySeed(armRuns(d.runs, clean(n)), afterPasses(2)));
/** A set's loss at the honest stop. */
const at = (rs: typeof leak1, set: Parameters<typeof leakLine>[1]) => leakLine(rs, set).find((p) => p[0] === v.leak.stop)![1];
const KIND: Record<string, string> = { swap: "another question’s answer", cut: "answer cut off", copy: "own copies" };
const KIND_NAME: Record<string, string> = { open_qa: "facts", classification: "sorting into kinds", brainstorming: "ideas", general_qa: "general", creative_writing: "creative writing" };
const KINDS = Object.keys(d.pool.kinds).filter((k) => d.pool.kinds[k] >= 30);
const byKind = (a: Arm, b: Arm, k: string) => against(d.runs, a, b, (r) => loss(r.by[k]));

const badCells = SPOILT.flatMap((a) => KINDS.map((k) => ({ a, k, g: byKind(a, sifted(a), k) })));
const factsAt = (share: number) => byKind(spoilt("swap", 400, share), sifted(spoilt("swap", 400, share)), "open_qa");

const copyKinds = KINDS.map((k) => byKind(COPIED[1], clean(GOOD), k)).sort((a, b) => a.mean - b.mean);

const SOURCES: Source[] = [
  {
    title: "Databricks Dolly 15k, data card",
    publisher: "Databricks, on Hugging Face (2023)",
    url: "https://huggingface.co/datasets/databricks/databricks-dolly-15k",
    used: "Every row in this chapter. Written by thousands of Databricks employees. Part-way through they could also answer questions posed by others, and “were asked to rephrase the original question”: some look-alikes are there by design.",
    licence: "CC BY-SA 3.0",
  },
  {
    title: "LIMA: Less Is More for Alignment",
    publisher: "Zhou and others, Meta AI (2023)",
    url: "https://arxiv.org/abs/2305.11206",
    used: "A 65B model tuned on 1,000 curated examples. On a 7B one, 2,000 filtered examples against 2,000 unfiltered from the same site were half a point apart on a scale of 1 to 6. Doubling the examples from one site, from 2,000 up to 32,000, “does not improve response quality” there. Its own cautions: such examples take “significant” mental effort, the result is “not as robust as product-grade models”, and loss did not follow the quality of the writing, so its authors chose where to stop by other means.",
  },
  {
    title: "Deduplicating Training Data Makes Language Models Better",
    publisher: "Lee and others, Google Research (2021)",
    url: "https://arxiv.org/abs/2107.06499",
    used: "About pretraining, not fine-tuning. Over 1% of what a model wrote unprompted was copied word for word from its training text, ten times less after near copies were taken out; 4.6% of C4’s validation examples had a near copy in training, and 14.4% of RealNews’s. Its table 5 scores the examples with a copy apart from those without: perplexity halves on them for Transformer-XL trained on LM1B, and falls less, “not quite as stark”, for GROVER trained on RealNews.",
  },
  {
    title: "Rethinking Benchmark and Contamination for Language Models with Rephrased Samples",
    publisher: "Yang and others, UC Berkeley (2023)",
    url: "https://arxiv.org/abs/2311.04850",
    used: "Rewording a test question gets it past checks that compare letters, and embedding search struggles with it too. They use embeddings to find candidates, and a language model to judge them.",
  },
  {
    title: "AlpaGasus: Training a Better Alpaca with Fewer Data",
    publisher: "Chen and others (2023)",
    url: "https://arxiv.org/abs/2307.08701",
    used: "ChatGPT scored 52,000 examples; a model tuned on the best 9,000 beat the one tuned on them all.",
  },
  {
    title: "How Abilities in Large Language Models are Affected by Supervised Fine-tuning Data Composition",
    publisher: "Dong and others, Alibaba (2023)",
    url: "https://arxiv.org/abs/2310.05492",
    used: "Maths and code kept improving with more data; “general abilities plateau after roughly a thousand samples”.",
  },
  {
    title: "Chat templates; Writing a chat template, Transformers documentation",
    publisher: "Hugging Face",
    url: "https://huggingface.co/docs/transformers/main/en/chat_templating",
    used: "What a template is, the advice to train and serve through the tokenizer’s own, and the warning that “with the wrong control tokens, these models would have drastically worse performance”.",
  },
  {
    title: "Instruction Fine-Tuning: Does Prompt Loss Matter?",
    publisher: "Huerta-Enochian & Ko (2024)",
    url: "https://arxiv.org/abs/2401.13586",
    used: "We score only the answer in training, a common choice. They find that a small weight on the prompt helped when answers are short. We did not test it.",
  },
  {
    title: "Cross-validation: grouped data, source text of the scikit-learn user guide",
    publisher: "scikit-learn developers, on GitHub",
    url: "https://raw.githubusercontent.com/scikit-learn/scikit-learn/main/doc/modules/cross_validation.rst",
    used: "The usual name and tool for keeping relatives together, GroupKFold and its cousins. We read this file, not the finished web page.",
  },
  {
    title: "SFT Trainer; Reducing memory usage; SFTConfig, TRL documentation and source",
    publisher: "Hugging Face, on GitHub",
    url: "https://github.com/huggingface/trl/blob/main/docs/source/sft_trainer.md",
    used: "How a common library scores only the answers, and that it cuts rows longer than max_length, 1,024 tokens unless told otherwise, keeping the start. Read as text on GitHub in December 2026; defaults change.",
  },
  {
    title: "The Data Provenance Initiative",
    publisher: "Longpre and others (2023)",
    url: "https://arxiv.org/abs/2310.16787",
    used: "An audit of over 1,800 text datasets: on widely used hosting sites, licences were missing for over 70% and wrong for over 50%. We read the abstract.",
  },
  {
    title: "Extracting Training Data from Large Language Models",
    publisher: "Carlini and others (2020)",
    url: "https://arxiv.org/abs/2012.07805",
    used: "Names, phone numbers and email addresses drawn out of GPT-2, even from text that was in only one training document. We read the abstract.",
  },
  {
    title: "Self-Instruct; The False Promise of Imitating Proprietary LLMs",
    publisher: "Wang and others (2022); Gudibande and others (2023)",
    url: "https://arxiv.org/abs/2305.15717",
    used: "Rows written by a model: the first (arXiv 2212.10560) found they helped GPT-3 follow instructions; the second, that they passed on a stronger model’s style, “but not its factuality”. We read the abstracts.",
  },
  {
    title: "DistilGPT-2 and Qwen2.5-0.5B-Instruct",
    publisher: "Hugging Face; Qwen team, Alibaba",
    url: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct",
    used: "The models tuned and scored, and the Instruct model’s own chat template.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "You are cleaning a file of support questions. You want a score for questions of a kind the model has not seen. What do you do with each find?",
    buckets: [
      { id: "drop", label: "Take one out", hint: "it adds nothing" },
      { id: "group", label: "Keep both, on one side", hint: "useful, but related" },
      { id: "free", label: "Leave to chance", hint: "nothing links them" },
    ],
    items: [
      { id: "a", text: "Two rows, same question and same answer, one with a full stop missing", bucket: "drop" },
      { id: "b", text: "The same question answered by two different people", bucket: "group" },
      { id: "c", text: "Two questions about the same pasted contract", bucket: "group" },
      { id: "e", text: "“Cancel my order” and “Change my password”, from two customers", bucket: "free" },
      { id: "f", text: "One ticket, exported twice", bucket: "drop" },
    ],
    because: "A copy teaches nothing new, and one on each side of the split makes the score count what was learnt by heart, so one goes. A relative does teach something, so it stays. Split a pair of relatives, and the score is for questions like those in training; keep the pair on one side, and it is for new ones, which is what this file is for.",
  },
  {
    kind: "choice",
    prompt: "A tuned model scores well on held-out rows, and in your product its answers are poor. Data and model are the same. What do you check first?",
    options: ["The number of training rows, which was probably too small", "The text your product sends, compared with one training row", "The rank of the adapter, which was probably too low"],
    answer: 1,
    because: `The held-out score went through the training code, the product through its own. If more rows or a higher rank were the trouble, the held-out rows would show it too. Compare them character by character: a lost line break left ${sum(empties("newline"))} of ${v.empty.asked} answers of our tuned model empty, and a chat model hid the same slip by repairing it. After that, check that your held-out rows look like what users really ask.`,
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
/** A difference, its interval, and a word when it could be luck. */
const Move = ({ g, places = 3 }: { g: Gap; places?: number }) => (
  <>
    {move(g.mean, places)}{" "}
    <span className="text-ink-faint">
      ({between(g, places)}){note(g)}
    </span>
  </>
);
const P = "prose-measure space-y-3 text-[0.9375rem] leading-relaxed";

const WORTH = SPOILT.filter((a) => a.share === 0.5);
const worth = (a: Arm) => {
  const n = cleanWorth(d.runs, a);
  return n === null ? `under ${LOW}` : `about ${fmt(n)}`;
};
const SLIP: Record<Slip | "same", [string, string]> = {
  same: ["As in training", "### Question:⏎ … ⏎⏎### Answer:⏎"],
  newline: ["Last line break missing", "### Question:⏎ … ⏎⏎### Answer:"],
  blank: ["Blank line missing", "### Question:⏎ … ⏎### Answer:⏎"],
  markers: ["Other markers, a space at the end", "User: … ⏎Assistant:␣"],
  tight: ["Other markers, no space", "User: … ⏎Assistant:"],
  none: ["No template", "…⏎"],
};
const CHAT: [string, string][] = [
  ["same", "Its own template"],
  ["newline", "Last line break missing"],
  ["open", "No “assistant” line to start the answer"],
  ["system", "No system line"],
  ["markers", "Our tuned model’s template"],
  ["none", "No template"],
];

export default function FineTuningDataLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you sift",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Fine-tuning data: <span className="text-blue-text">more, or cleaner?</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">The rows you train on decide what a fine-tune becomes. So what is in them?</p>
          <RowsReel rows={d.reel} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <SiftTheSet view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="data-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="data-card" className="display-md">
        What it means on Monday: check the rows
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        We tuned DistilGPT-2, a small and old model, by training a small adapter (chapter 16) on short question-and-answer rows of Dolly, {v.seeds}{" "}seeds for each kind of file. Three things we also ran on Qwen2.5-0.5B, three seeds each: bad rows, copies, and copies in the held-out set. &ldquo;Loss&rdquo; is how surprised the model is, on average, by each token of the right answers to {d.pool.test} questions unlike any in training; lower is better. For scale: {fmt(HIGH)} good rows instead of {LOW} took {two(-step(LOW, HIGH).mean)}{" "}off it. &ldquo;Clear&rdquo; means that all seeds agree and the 95% interval leaves out zero.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-blue border-l-4 pl-3">
          <strong>1. No training row in the held-out set.</strong> With half of it copies, it told us to train on to pass {picks(leak1, 0.5)}, not {v.leak.stop}. With 5 to 15% copies, nearer to what is found in real sets, the stop moved in {v.leak.moved} runs of {v.leak.runs}{" "}and cost nothing. But the check takes a minute, so compare the two files, even if somebody else split them.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>2. Decide what the score is for, then split.</strong> Do you want the score for kinds of question, customers or documents the model has not seen? Then put each family of rows on one side. In a random tenth of Dolly, {pct(shareMean)} of the held-out rows have a relative in training; with relatives kept apart, the loss on such rows was {two(-v.split.related.mean)} higher (without one much-repeated puzzle, {two(-v.split.unpuzzled.mean)}). The average over all held-out rows rose by only {two(-v.split.all.mean)}, so it will not warn you. If your users will ask the same kinds of question again, a random split answers the right question.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>3. One layout, one piece of code.</strong>{" "}Use the same function to build the text in training and in your product; for a chat model, the tokenizer&rsquo;s own template. A slip may not show: the chat model wrote its missing line break itself, {v.chat.broke} times of {v.chat.asked}. Our own tuned model left {sum(empties("newline"))} of {v.empty.asked} answers empty, {Math.max(...empties("newline"))} of them from one of {v.seeds} seeds. End every answer with the stop token. Without it, {noStop[0]} of {noStop[1]} answers ended by themselves.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>4. Read fifty rows, and count the good ones.</strong> No half-bad file did clearly better than its good half alone. On DistilGPT-2 keeping the bad half was a little worse in {worseBy} of {SPOILT.length} files, though each could be luck. On Qwen2.5-0.5B it clearly hurt: {two(q("swap").mean)} with wrong answers, {two(q("cut").mean)} with cut-off ones. So taking bad rows out never clearly lost, and sometimes won.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>5. More good rows? Ask your own data.</strong> Papers often start near a thousand. Train on a quarter of your good rows, on half, and on all, with three seeds each, and look for the learning rate again at the largest size. If the loss is still falling at the last step, more rows of the same kind will probably help. Ours was still falling at {fmt(HIGH)}. Followed on our own files, this advice pointed the right way from every size; at too high a learning rate it would have said stop too early.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>6. Repeats inside the training file: count them.</strong> A tenth of {GOOD} rows saved once more, or three times, did nothing we could measure. Ten times more cost {two(dose(10).mean)}. With 50 rows, and on Qwen with 100, that dose leaned the same way but could be luck. Dolly&rsquo;s {fmt(d.count.rows)} rows hold only {d.related.dropped} near copies that a check on letters finds. So the main reason to take copies out is the split: a copy may land on the other side.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>7. Then read the answers.</strong> Loss is cheap and picks a stop. It does not know whether an answer is true, kind or useful. The authors of LIMA found that it did not follow the quality of the writing, and chose where to stop on 50 held-back prompts instead.
        </li>
      </ol>
      <table className={TABLE}>
        <caption className="label text-ink-faint pb-1 text-left">DistilGPT-2, doubling a set of good rows: change in loss on unseen rows, with 95% intervals</caption>
        <Head cols={["Added to the good rows", "50 good rows", `${GOOD} good rows`, "800 good rows"]} />
        <tbody>
          <tr className={ROW}>
            <Name>As many good rows</Name>
            {[50, GOOD, 800].map((n) => (
              <TD key={n}>
                <Move g={step(n, 2 * n)} />
              </TD>
            ))}
          </tr>
          {(["swap", "cut", "copy"] as const).map((k) => (
            <tr key={k} className={ROW}>
              <Name>{{ swap: "Rows with another question’s answer", cut: "Rows with the answer cut off", copy: "Copies: a tenth of the rows, ten more times" }[k]}</Name>
              {[50, GOOD, 800].map((n) => (
                <TD key={n}>{k === "copy" && n === 800 ? "not run" : <Move g={keepCost(d.runs, spoilt(k, 2 * n, 0.5))} />}</TD>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="label text-ink-faint pt-1">The same words a paper uses</p>
      <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[0.875rem] leading-snug sm:grid-cols-[auto_1fr] sm:gap-y-1">
        {[
          ["taking out copies and near copies", <em key="1">deduplication</em>],
          ["held-out rows with a copy or relative in training", <><em>leakage</em>, or <em>contamination</em></>],
          ["keeping families on one side", <><em>group split</em>, <em>grouped cross-validation</em></>],
          ["the choosing rows and the reporting rows", <><em>validation set</em> and <em>test set</em></>],
          ["the layout around question and answer", <><em>prompt template</em>, <em>chat template</em></>],
          ["scoring only the answer in training", <><em>prompt masking</em>, <em>loss masking</em></>],
        ].map(([a, b], i) => (
          <div key={i} className="contents">
            <dt className="text-ink-soft">{a}</dt>
            <dd className="mb-1 font-semibold sm:mb-0">{b}</dd>
          </div>
        ))}
      </dl>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: building with it.</strong> That is the end of changing a model. You can train one, tune it, shrink it and feed it well. From here the model stays as it is, and the work is what you put in front of it: how much text fits, what each token costs, and why a fact in the middle of a long prompt can get lost. The context window, as an engineer sees it.
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="The maths" note="How alike two questions are, what a copy weighs, and what counts as luck.">
          <div className={P}>
            <p>
              <strong>1. How alike.</strong>{" "}Lower the case, turn punctuation into spaces, put a space at each end, and cut each question into every run of four characters. Divide the runs that both have by the runs that either has: |A &cap; B| / |A &cup; B|, the <em>Jaccard</em> measure. 1 is the same text, 0 has nothing in common. We call two questions <em>relatives</em> at 0.6 or more, and two rows near copies when question and answer are both at 0.8 or more. Both lines are ours.
            </p>
            <p>
              <strong>2. What it finds in Dolly.</strong> {d.count.whole} rows repeat an earlier one in every field. {d.count.exact} have the same question and answer as an earlier row, but for capitals and punctuation, and {d.count.sameQuestion} ask an earlier question again. {fmt(near8.pairs)} pairs of questions are at least 0.8 alike, but in only {near8.answersToo} of those pairs are the answers alike too. We read a sample of twenty such pairs: all were real repeats. Of twenty where the answers differ, about half were the same question answered by somebody else. The rest were different questions: the winner of the 2020 prize and of the 2022 one. So likeness alone must not delete a row. It is enough to keep two rows on one side.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Where to draw the line, on Dolly&rsquo;s {fmt(d.count.rows)} rows</caption>
              <Head cols={["Questions alike by", "Pairs", "Rows in a family", "Largest family", "Held-out rows with a relative in training"]} />
              <tbody>
                {["0.5", "0.6", "0.7", "0.8", "0.9"].map((t) => (
                  <tr key={t} className={ROW}>
                    <TD bold>{t}</TD>
                    <TD>{fmt(d.count.by[t].pairs)}</TD>
                    <TD>{fmt(d.count.by[t].inFamilies)}</TD>
                    <TD>{d.count.by[t].largest}</TD>
                    <TD>{pct(d.related.share[t][1])}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              The last column holds out a random tenth, {d.related.splits} times. At 0.6, and counting rows about the same passage as relatives too, it is {pct(shareMean)}, from {pct(shareLow)} to {pct(shareHigh)}. The largest family, {d.count.by["0.6"].largest}{" "}rows, is one puzzle, &ldquo;Identify which instrument is string or percussion&rdquo;, again and again with other instruments.
            </p>
            <p>
              <strong>3. What a copy weighs.</strong> Training adds up the loss of every row it sees, so a row that is there eleven times pulls eleven times as hard. In the {COPIED[1].rows}-row set, 20 rows make up {220} of the {COPIED[1].rows}. At its stop, the model&rsquo;s loss was {two(often(COPIED[1]))} on those 20 and {two(once(COPIED[1]))} on the rows it had seen once a pass.
            </p>
            <p>
              <strong>4. What a mixed held-out set says.</strong>{" "}With a share s of copies, it reports (1 &minus; s) &times; the loss on unseen rows + s &times; the loss on copies. The first rises once the model starts to overfit; the second keeps falling. The larger s, the later the sum turns. We added them up so, giving each part its share; a real set&rsquo;s parts also differ in length.
            </p>
            <p>
              <strong>5. Luck.</strong>{" "}Each seed draws its own training rows, order and starting adapter, the same for every kind of set. We take the difference seed by seed, then a 95% interval with Student&rsquo;s t: mean &plusmn; 2.78 &times; s / &radic;5. It counts as clear when that leaves out zero and all five seeds agree; &ldquo;not all seeds&rdquo; means that only the first holds. The intervals speak for new training runs, not for new held-out rows: those are the same {d.pool.test} throughout. And the five draws come from one pool of {fmt(d.pool.train)}, so two draws of 800 rows share about {pct(shared(800))} of them, and two of 1,600 about {pct(shared(1600))}. They are not fully independent, and the intervals there are probably a little too narrow. This page makes well over a hundred comparisons. Where nothing is going on, about five intervals in a hundred still leave out zero, so do not lean on one that is only just clear.
            </p>
            <p>
              <strong>6. A fair race.</strong> Every kind of set got the same search: two learning rates, {LOW_RATE} and {HIGH_RATE}, on all five seeds. The rate with the lower mean loss on {d.pool.choose} choosing rows won, and that was {LOW_RATE} every time. Every run stops where the choosing loss is lowest, and after 300 steps at most. That cap was reached at 1,600 rows only: by {capped(d.runs, clean(1600))} of the five runs on good rows, all {capped(d.runs, spoilt("swap", 1600, 0.5))} with half swapped and {capped(d.runs, spoilt("cut", 1600, 0.5))} with half cut off. Those might have gained from more steps. Results are on {d.pool.test} other rows. So sets differ in the number of steps they took, as they would in practice.
            </p>
          </div>
        </Fold>

        <Fold title="How many rows?" note={`From ${LOW} good rows to ${fmt(HIGH)}, and what bad ones are worth.`}>
          <div className={P}>
            <PassLines title="loss on unseen rows" axis="good rows, doubling scale" doubling ring={false} places={2} lines={[{ name: "", tone: "blue", points: DOUBLING.map((n) => [n, lossOf(d.runs, clean(n))]) }]} label={`Loss by number of good rows: ${DOUBLING.map((n) => `${n}: ${two(lossOf(d.runs, clean(n)))}`).join(", ")}.`} />
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Change in loss for each doubling, by kind of question</caption>
              <Head cols={["Good rows", "All", ...KINDS.map((k) => `${KIND_NAME[k]} (${d.pool.kinds[k]})`)]} />
              <tbody>
                {(
                  [
                    [50, 100],
                    [100, 200],
                    [200, 400],
                    [400, 800],
                    [800, 1600],
                  ] as const
                ).map(([a, b]) => (
                  <tr key={b} className={ROW}>
                    <TD bold>
                      {a} to {fmt(b)}
                    </TD>
                    <TD bold>
                      {move(step(a, b).mean)}
                      {note(step(a, b))}
                    </TD>
                    {KINDS.map((k) => (
                      <TD key={k}>
                        {move(byKind(clean(b), clean(a), k).mean)}
                        {note(byKind(clean(b), clean(a), k))}
                      </TD>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Every doubling helped clearly over all questions, the one from 100 to 200 only just. The gain is not shared out evenly. Over the whole range, {KIND_NAME.classification} gained {two(-byKind(clean(HIGH), clean(LOW), "classification").mean)}, where many answers share one pattern, and questions about facts {two(-byKind(clean(HIGH), clean(LOW), "open_qa").mean)}. (The {d.pool.kinds.creative_writing} creative rows are too few to show.)
            </p>
            <p>
              <strong>Rows, or more passes over the same ones?</strong> At about equal steps, we compared twice the rows once with half of them twice. New rows were clearly better from 200 rows ({move(twice(200).mean, 3)}). From 50, 400 and 800 they leaned the same way ({move(twice(50).mean, 3)}, {move(twice(400).mean, 3)}, {move(twice(800).mean, 3)}), and from 100 the other ({move(twice(100).mean, 3)}), but none of the four was clear. Here the scores are on the choosing rows, which choose nothing when the number of steps is fixed.
            </p>
            <p>
              <strong>What is a half-bad set worth?</strong> How many good rows, and no bad ones, give the same loss? Read off the curve above:{" "}
              {WORTH.map((a) => `${fmt(a.rows)} rows, half with ${a.kind === "swap" ? "another question’s answer" : "the answer cut off"}: ${worth(a)}`).join("; ")}. That is only a rough guide: the curve joins the sizes we ran, and stops at {LOW}.
            </p>
            <p>
              Published advice differs. LIMA tuned a 65B model on 1,000 chosen examples. Dong and others found general abilities flat after about a thousand, while maths and code kept gaining. Those are far larger models, judged on their answers rather than on loss. And LIMA&rsquo;s authors went from 2,000 to 32,000 examples of one site without better answers. So a loss that still falls is a hint, not a promise: read the answers at the largest size too.
            </p>
          </div>
        </Fold>

        <Fold title="What kind of bad?" note="Wrong answers and cut-off answers do different damage.">
          <div className={P}>
            <p>Two ways to spoil a row: give it another question&rsquo;s answer, or cut its answer after a third of its tokens and end it there. Your bad rows may be of a third kind, and do something else. The table compares each file with two others: its own good rows alone, which is the choice you really face, and a file as large with nothing wrong in it.</p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Change in loss on unseen rows</caption>
              <Head cols={["Rows, and the bad ones", "Against the good ones alone", "Against as many rows, all good"]} />
              <tbody>
                {[...SPOILT, ...COPIED].map((a) => (
                  <tr key={`${a.kind}${a.rows}${a.share}`} className={ROW}>
                    <Name>
                      {fmt(a.rows)}, {pct(a.share)} {KIND[a.kind]}
                    </Name>
                    <TD>
                      <Move g={keepCost(d.runs, a)} />
                    </TD>
                    <TD>
                      <Move g={against(d.runs, a, clean(a.rows))} />
                    </TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Look at the middle column first. Over all questions, bad rows never clearly helped, and on this model none of the eight files was clearly hurt by them either: {worseBy} of {SPOILT.length} came out a little worse. (With half of 1,600 cut off, the interval leaves out zero, but one seed disagrees.) At the higher learning rate {hurtAt(HIGH_RATE)} of the {SPOILT.length} were clearly hurt, and on Qwen2.5-0.5B both files we ran. So do not count on bad rows being harmless. If sifting is dear, sift part of the file and compare. The right-hand column shows that a good row in the place of a bad one is worth having: clear in {SPOILT.filter((a) => against(d.runs, a, clean(a.rows)).real).length} of {SPOILT.length}.
            </p>
            <p>
              <strong>By kind of question it is less tidy.</strong> On DistilGPT-2, {badCells.length} comparisons ({SPOILT.length} files, {KINDS.length} kinds of question) give {badCells.filter((c) => c.g.real && c.g.mean > 0).length} where the bad rows clearly hurt and {badCells.filter((c) => c.g.real && c.g.mean < 0).length} where they clearly helped. The one that was helped is facts, with a quarter of {fmt(400)}{" "}rows swapped: {move(factsAt(0.25).mean, 3)} ({between(factsAt(0.25), 3)}). With half swapped the same questions were clearly hurt, {move(factsAt(0.5).mean, 3)} ({between(factsAt(0.5), 3)}). In so many comparisons one or two come out clear by chance, so we would not build on either. If one kind of question matters most to you, compare on that kind.
            </p>
            <p>
              <strong>Loss does not show everything.</strong> We also put {60}{" "}answers behind the wrong question. A model that reads the question should be surprised. After rows with other questions&rsquo; answers it was less so, in every set: at 1,600 rows, half of them swapped, {two(wrongQ(SWAPS[3]))}, against {two(wrongQ(sifted(SWAPS[3])))} with the 800 good ones ({between(deaf(SWAPS[3]))}). It had learnt to look away from the question, although its loss on the right answers moved by only {move(swapBig.mean)}.
            </p>
            <p>
              Copies are the odd ones out. They are perfectly good rows, and ten more of each did more harm at {GOOD} than either kind of bad one ({move(against(d.runs, COPIED[1], spoilt("swap", 400, 0.5)).mean)} against swapped, {move(against(d.runs, COPIED[1], spoilt("cut", 400, 0.5)).mean)} against cut off, both clear). At 50 good rows the order was the same, but could be luck. By kind of question, the cost of the copies at {GOOD} ran from {move(copyKinds[0].mean)}{copyKinds[0].real ? "" : " (luck)"} to {move(copyKinds[copyKinds.length - 1].mean)}, highest for {KIND_NAME.classification}. Lighter doses did little: saved once more {move(dose(1).mean, 3)} ({between(dose(1), 3)}), three times more {move(dose(3).mean, 3)} ({between(dose(3), 3)}), both luck. That does not prove them harmless: at the higher learning rate three more copies came out clear, at {move(dose(3, HIGH_RATE).mean, 3)}.
            </p>
          </div>
        </Fold>

        <Fold title="The held-out set that lies" note="Copies, copies with a new opening, and relatives, one at a time.">
          <div className={P}>
            <p>
              <strong>Copies.</strong> One run on {LEAK_ROWS}{" "}good rows and one on 400, scored after each pass on unseen rows and on copies of rows from training. Then we mixed the two in different shares, and asked each mixture where to stop. Copies &ldquo;with a new opening&rdquo; were changed by a rule: an opening such as &ldquo;Quick question.&rdquo;, and a word or two swapped where a short list had one. That is not much of a rewording. Of the {d.openings[LEAK_ROWS].copies} copies used with {LEAK_ROWS} rows, {d.openings[LEAK_ROWS].questionOnlyOpened} questions had nothing but the opening changed, and {d.openings[LEAK_ROWS].answerUntouched} answers nothing at all. We tried real rewordings by a small language model on 60 rows; too many came back with another meaning, so we have no result on those.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Where a held-out set says to stop, and what that costs on unseen rows</caption>
              <Head cols={["Share of copies", `${LEAK_ROWS} rows: stop after pass`, "cost", "400 rows: stop after pass", "cost"]} />
              <tbody>
                <tr className={ROW}>
                  <Name>none</Name>
                  <TD bold>{picks(leak1, 0)}</TD>
                  <TD> </TD>
                  <TD bold>{picks(leak4, 0)}</TD>
                  <TD> </TD>
                </tr>
                {([undefined, "copiesOpened"] as const).flatMap((set) =>
                  [0.1, 0.25, 0.5].map((s) => (
                    <tr key={`${set}${s}`} className={ROW}>
                      <Name>
                        {pct(s)}
                        {set ? ", new opening" : ""}
                      </Name>
                      {[leak1, leak4].flatMap((rs, i) => [
                        <TD key={`${i}a`} bold>
                          {picks(rs, s, set)}
                        </TD>,
                        <TD key={`${i}b`}>
                          {move(lyingCost(rs, s, set).mean)}
                          {Math.abs(lyingCost(rs, s, set).mean) < 0.005 ? "" : note(lyingCost(rs, s, set))}
                        </TD>,
                      ])}
                    </tr>
                  )),
                )}
              </tbody>
            </table>
            <p>
              So 5, 10 or 15% moved the stop on {v.leak.moved} runs of {v.leak.runs}, by one pass and at no cost; a quarter mostly moved it, and half always did. Lee and others found that 4.6% and 14.4% of the validation examples of two large sets had a near copy in training, so half is a bad accident, not the usual case. We scored after passes 1, 2, 4 and {leak1[0].points.at(-1)!.passes} ({leak4[0].points.at(-1)!.passes} with 400 rows, plus one at half a pass), so the stops are coarse, and half copies picked the last pass we had on most seeds. After {v.leak.stop} passes over {LEAK_ROWS} rows, the loss was {two(at(leak1, "copies"))} on copies, {two(at(leak1, "copiesOpened"))} on those with a new opening and {two(at(leak1, "test"))} on unseen rows. Unseen rows with a new opening were harder too ({two(at(leak1, "testOpened"))}).
            </p>
            <p>
              <strong>Relatives.</strong> Five times, we held out {v.split.held} of the {fmt(d.pool.short)} short rows at random and trained on {v.split.rows} others. Then we swapped every training row related to a held-out one ({Math.min(...splits.map((s) => s.replaced))} to {Math.max(...splits.map((s) => s.replaced))} of them) for a row that is not, and trained again. Same held-out rows, same number of steps, and the learning rate our search gave 800 good rows ({LOW_RATE}). Each of the five has its own held-out rows, so here the intervals cover those too.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Change in loss once relatives are kept apart</caption>
              <Head cols={["Held-out rows", "After half a pass", "After 1 pass", "After 1.5"]} />
              <tbody>
                {(
                  [
                    ["related", `with a relative (${Math.min(...splits.map((s) => s.related))} to ${Math.max(...splits.map((s) => s.related))})`],
                    ["puzzle", "· one puzzle"],
                    ["unpuzzled", "· the others"],
                    ["other", "· those that are not sorting questions"],
                    ["rest", "with none"],
                    ["all", "all"],
                  ] as const
                ).map(([part, name]) => (
                  <tr key={part} className={ROW}>
                    <Name>{name}</Name>
                    {["0.5", "1", "1.5"].map((p) => (
                      <TD key={p}>
                        <Move g={flip(splitGap(d, part, p))} />
                      </TD>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              How much depends on the family. One puzzle, which instrument is string and which percussion, comes {v.split.again}{" "}times with other instruments, and made up {Math.min(...splits.map((s) => s.puzzle))}{" "}to {Math.max(...splits.map((s) => s.puzzle))}{" "}of the held-out rows with a relative. Its loss moved most. Leave it out, and the rest still rose clearly, by {two(-splitGap(d, "unpuzzled").mean)}; leave out every sorting question, and the rise is small, {two(-splitGap(d, "other").mean)}, and not clear after half a pass. Reading those rows, what a relative gives the model is mostly how such an answer goes, not the answer.
            </p>
            <p>
              <strong>So which score is right?</strong> Both. The first model really is better on those rows, because it has seen their kind. If people will keep asking those kinds of question, the random split measures what they will get. If you want to know about kinds, customers or documents that are new, it does not, and the grouped split does. The average will not tell you that there is a difference: it rose by only {two(-v.split.all.mean)}, since about one held-out row in {Math.round(1 / v.split.share)} has a relative and those answers are short. In a set with more look-alikes, such as tickets from a few customers or questions about a few documents, it could move far more; we did not test one. It also differs by task: in Dolly, a random tenth leaves {pct(d.related.byKind.classification)} of the sorting questions with a relative in training, and {pct(d.related.byKind.creative_writing)} of the creative ones.
            </p>
            <p>
              Lee and others scored examples with a near copy in training apart from the rest, for models made by others. For one of them, Transformer-XL, trained on LM1B, perplexity (a measure built from the loss) was half as high on the first. For GROVER, trained on RealNews, the gap was there, but &ldquo;not quite as stark&rdquo;.
            </p>
          </div>
        </Fold>

        <Fold title="The layout, slip by slip" note="Our tuned model, and a chat model as published.">
          <div className={P}>
            <p>
              The layout around question and answer is called a <em>template</em>. DistilGPT-2, tuned on 400 good rows, was given the same questions in six layouts (&#9166; is a line break, &#9251; a space). &ldquo;Ended&rdquo; counts the answers, out of {withStop[1]}, that ended by themselves within 100 tokens; &ldquo;empty&rdquo;, those with no words in them, seed by seed.
            </p>
            <table className={TABLE}>
              <Head cols={["Prompt", "Text sent", "Ended", "Empty", "Each seed"]} />
              <tbody>
                {(["same", ...SLIPS] as const).map((s) => (
                  <tr key={s} className={ROW}>
                    <Name>{SLIP[s][0]}</Name>
                    <TD>{SLIP[s][1]}</TD>
                    <TD>{formStops(d, s)[0]}</TD>
                    <TD bold>{formEmpty(d, s)}</TD>
                    <TD>{empties(s).join(", ")}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              With the last line break missing, about as many answers end by themselves, so a count of finished answers would look fine. But {formEmpty(d, "newline")} had nothing in them, {Math.max(...empties("newline"))} of them from one of the five models and none from another. Same slip, same data, different symptom. With other markers it hung on one space. A token of ordinary text usually carries the space before it, so a prompt that ends in a space leaves the model where it has rarely been: {formEmpty(d, "markers")} empty answers with the space, {formEmpty(d, "tight")} without. At the higher learning rate the pattern was the same in total ({formEmpty(d, "newline", HIGH_RATE)}, {formEmpty(d, "markers", HIGH_RATE)} and {formEmpty(d, "tight", HIGH_RATE)} for these three), but one seed left only {Math.min(...emptyEach(d, "markers", HIGH_RATE))} empty with the space.
            </p>
            <p>
              <strong>What the loss says, and where.</strong> The loss of the right answers behind each layout, cut into the first token of the answer and all the others.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Change in loss a token, against the layout of training</caption>
              <Head cols={["Prompt", "Whole answer", "From its first token", "From the rest"]} />
              <tbody>
                {SLIPS.map((s) => (
                  <tr key={s} className={ROW}>
                    <Name>{SLIP[s][0]}</Name>
                    {(["whole", "first", "rest"] as const).map((w) => (
                      <TD key={w}>
                        <Move g={slipCost(d, s, w)} />
                      </TD>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Most of the {two(slipCost(d, "newline").mean)} for the lost line break sits on one token. The model expects a line break there, and the score asks for the first word instead. If the model writes the break first, the text is again the one it was trained on, and from there the loss is the same as with the right prompt. So a gap in loss like this does not say that the answers got that much worse. Read what comes back. Ours wrote the break first {sum(brokeEach(d, "newline"))} times of {v.empty.asked}.
            </p>
            <p>
              <strong>The stop token.</strong> The same 400 rows without the token at the end: {noStop[0]} of {noStop[1]} answers ended. Chapter 12 showed why. A model stops only if stopping was in its rows. Cut-off answers hurt here too, although they end early: after 400 rows with half cut off, {cutStop[0]} of {cutStop[1]} answers ended, against {goodStop[0]} of {goodStop[1]} after the 200 good ones.
            </p>
            <p>
              <strong>A published chat model.</strong> Qwen2.5-0.5B-Instruct, not tuned by us, on 100 Dolly answers, and {d.chat.same.asked} answers written by it, cut at 100 tokens. One model and one pass over the rows, so no seeds and no interval.
            </p>
            <table className={TABLE}>
              <Head cols={["Prompt", "Loss on Dolly’s answers", "Change", "Ended"]} />
              <tbody>
                {CHAT.map(([id, name]) => (
                  <tr key={id} className={ROW}>
                    <Name>{name}</Name>
                    <TD>{two(loss(d.chat[id].test))}</TD>
                    <TD>{id === "same" ? "0" : move(chatCost(id))}</TD>
                    <TD>
                      {d.chat[id].stopped} of {d.chat[id].asked}
                    </TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Without its last line break, this model mostly repairs the prompt: {d.chat.newline.broke} of {d.chat.newline.asked} answers begin by writing the break, then carry on. As many ended by themselves as before. The loss still goes up by {two(chatCost("newline"))}, and all of that is the first token: the rest of the answer scores {two(placeLoss(d.chatPlaces.same, "rest") - placeLoss(d.chatPlaces.newline, "rest"))} <em>lower</em>. Its loss alone would have told you a wrong story. Leaving out the line that hands over to the assistant also puts all of its {two(chatCost("open"))} there. Our tuned model&rsquo;s layout and no template at all are different: there the rest of the answer got worse, by {two(placeLoss(d.chatPlaces.markers, "rest") - placeLoss(d.chatPlaces.same, "rest"))} and {two(placeLoss(d.chatPlaces.none, "rest") - placeLoss(d.chatPlaces.same, "rest"))}, and few answers ended in time. Without the system line, which its template adds by itself, the loss on Dolly&rsquo;s short human answers was {two(-chatCost("system"))} lower, and more answers ended. That is one set of answers, not a reason to drop it. You cannot guess, so match first, then measure any change, and read some answers.
            </p>
            <p>
              In Hugging Face&rsquo;s transformers, <code className="font-data">apply_chat_template</code> builds this text for you. Use it on both sides: with <code className="font-data">add_generation_prompt=False</code> for training rows, and <code className="font-data">True</code> when you want an answer. Its guide also warns against adding special tokens twice.
            </p>
          </div>
        </Fold>

        <Fold title="The second model" note="Bad rows, copies, and copies in the held-out set, again on Qwen2.5-0.5B.">
          <div className={P}>
            <p>
              The base model, not the chat one, with the same adapter, rows and layout. Three seeds, one learning rate ({LOW_RATE}) for every kind of set and no search, {QWEN_TEST} rows to report on. Over three seeds an interval is wide, so only a large effect comes out clear. Its loss is lower from the start: {two(loss(d.qwenLeak[0].points[0].test))} untuned.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Qwen2.5-0.5B: 100 good rows, and 100 more on top</caption>
              <Head cols={["Trained on", "Loss on unseen rows", "Against the 100 alone"]} />
              <tbody>
                <tr className={ROW}>
                  <Name>100 good rows</Name>
                  <TD bold>{two(qLoss(clean(100)))}</TD>
                  <TD>0</TD>
                </tr>
                {(["swap", "cut", "copy"] as const).map((k) => (
                  <tr key={k} className={ROW}>
                    <Name>and 100 {{ swap: "with another question’s answer", cut: "with the answer cut off", copy: "copies: ten of them, ten more times" }[k]}</Name>
                    <TD bold>{two(qLoss(spoilt(k, 200, 0.5)))}</TD>
                    <TD>
                      <Move g={q(k)} />
                    </TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              <strong>What changed.</strong> On DistilGPT-2, bad rows on top of as many good ones could not be told from luck. Here both kinds did clear harm. We have not tested why.
            </p>
            <p>
              <strong>What held.</strong> Copies were worse on every seed, though with three seeds the interval just takes in zero. And a held-out set that is half copies says to train too long: unseen rows were best after pass {picks(leakQ, 0)}, the mixed set picked {picks(leakQ, 0.5)}, on every seed; with a new opening on the copies, {picks(leakQ, 0.5, "copiesOpened")}. With a quarter copies, {picks(leakQ, 0.25)}; with a tenth, {picks(leakQ, 0.1)}. This model learns rows by heart faster. After four passes its loss was {two(leakLine(leakQ, "copies").at(-1)![1])} on copies and {two(leakLine(leakQ, "test").at(-1)![1])} on unseen rows. Not run on this model: the number of good rows, other shares of bad rows, lighter doses of copies, relatives, a second learning rate, and layouts sent to a tuned model.
            </p>
          </div>
        </Fold>

        <Fold title="At the other learning rate" note="Which of these results hold at 0.003 as well, and which do not.">
          <div className={P}>
            <p>
              The numbers so far are at {LOW_RATE} unless they say otherwise: the rate that won on the choosing rows, for every kind of file. An earlier version of this page had picked the rate on one seed, and some of its results turned over when we used all five. So here is the same list with both sides at {HIGH_RATE}, the worse rate.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Change in loss on unseen rows, DistilGPT-2, five seeds</caption>
              <Head cols={["Comparison", `At ${LOW_RATE}`, `At ${HIGH_RATE}`, "Same verdict?"]} />
              <tbody>
                {other.map(([name, of]) => (
                  <tr key={name} className={ROW}>
                    <Name>{name}</Name>
                    {RATES.map((r) => (
                      <TD key={r}>
                        <Move g={of(r)} />
                      </TD>
                    ))}
                    <TD bold>{wordOf(of(LOW_RATE)) === wordOf(of(HIGH_RATE)) ? "yes" : "no"}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              What holds at both: doubling 200 or 400 good rows helps, ten extra copies hurt at {GOOD} rows, one extra does not show, relatives matter for the rows that have them, and a lost line break raises the loss. What depends on the rate: whether the other doublings help clearly, whether bad rows clearly hurt, whether three extra copies do, and whether the average over all held-out rows clearly notices relatives (its size, about {two(-v.split.all.mean)}, does not). At the higher rate the model overfits sooner, which is a likely reason, not one we tested. The cost of the wrong stop is above zero on every seed at both rates, but at the higher one two seeds paid far more than the others, so its interval is wide.
            </p>
          </div>
        </Fold>

        <Fold title="What practice adds" note="Library settings, licences, model-written rows, better sieves. We ran none of these.">
          <div className={P}>
            <p>
              <strong>Answers only, in a library.</strong> We scored only the answer in training. In Hugging Face&rsquo;s TRL, rows split into <code className="font-data">prompt</code> and <code className="font-data">completion</code> are trained that way by default; for rows of chat messages you ask for it, with <code className="font-data">assistant_only_loss=True</code>, and the chat template must mark where the answers are. Whichever you use, print one batch and look at which tokens count.
            </p>
            <p>
              <strong>The length limit can eat the stop token.</strong> TRL cuts each row at <code className="font-data">max_length</code>, 1,024 tokens unless you say otherwise, and keeps the start. So a long row loses the end of its answer, stop token and all, and teaches the model not to stop. Count the rows over the limit, and shorten or drop them yourself. (We kept only short rows, so nothing was cut.)
            </p>
            <p>
              <strong>Whose rows are they?</strong>{" "}Check the licence of a data set at its source. An audit of 1,800 text data sets found that hosting sites left it out for over 70% and had it wrong for over 50%. Dolly&rsquo;s, CC BY-SA 3.0, allows business use, with credit and the same licence on what you adapt from it. If a hosted model wrote the rows, read its terms too.
            </p>
            <p>
              <strong>Personal data.</strong> A model can repeat its training text: names, phone numbers and email addresses have been drawn out of GPT-2. Take them out before training, with secrets and passwords; there is no simple way to take them out after.
            </p>
            <p>
              <strong>Rows written by a model.</strong>{" "}They are cheap and can help: Self-Instruct&rsquo;s authors tuned GPT-3 on its own filtered rows, and it followed instructions far better. But another group found that rows copied from a stronger model pass on its style, not its knowledge. Give them the same checks as any row, and look-alikes above all: they tend to repeat a pattern.
            </p>
            <p>
              <strong>Finding copies in large sets.</strong>{" "}Comparing every pair does not scale. MinHash finds likely pairs quickly; Lee and others used it, then checked each pair. For fine-tuning sets of up to about 20,000 rows, a plain check like our script&rsquo;s will do.
            </p>
            <p>
              <strong>Finding reworded copies.</strong> Any check on letters misses a good paraphrase. Yang and others show this for test questions. Comparing embeddings (chapter 9) struggles with the same rows, they find, so they use embeddings only to pick candidates and let a language model judge each pair.
            </p>
            <p>
              <strong>Judging quality.</strong> Reading rows yourself does not scale either. AlpaGasus had ChatGPT score 52,000 examples and tuned on the best 9,000, which beat using them all. A judge has tastes of its own, so check it against your own marks on fifty rows.
            </p>
            <p>
              <strong>Variety.</strong>{" "}LIMA&rsquo;s authors put variety beside quality: more of the same kind of prompt added little. We did not test variety.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Check your own file: copies, look-alikes, the split, the template.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              Plain Python, nothing to install, for files of up to about 20,000 rows. With no file it downloads Dolly (13 MB) and checks that, in under a minute on one CPU core; 20,000 rows of our own making took under a minute too, and 50,000 had not finished after six. With your own file it takes out only rows that repeat another in every field, and rows with nothing in them. Look-alikes it keeps, writes to a list for you to judge, and puts on one side of the split. It warns when a family is a large part of the file, or the held-out set comes out short. <code className="font-data">--test</code> checks a split you already have; <code className="font-data">--trained</code> with <code className="font-data">--served</code> says whether your prompt is the one you trained on, or stops too early.{" "}
              <a href="/code/fine-tuning-data.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">It compares letters, so it misses a good paraphrase. On Dolly its counts differ a little from the table above: it counts full repeats apart, and it keeps symbols such as &lt; and =, which our measuring dropped. Its random split is one draw of its own, so its share of held-out rows with a relative differs a little from the mean of {d.related.splits} draws above.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Cut &ldquo;cat&rdquo; and &ldquo;cats&rdquo; into runs of two letters. How alike are they by the Jaccard measure? And &ldquo;cat&rdquo; and &ldquo;act&rdquo;?
              <details className="text-ink-soft mt-1">
                <summary className={`cursor-pointer ${link}`}>Answer</summary>
                cat gives ca, at. cats gives ca, at, ts. They share two of three: 2 / 3 = 0.67. act gives ac, ct, and shares nothing with cat: 0, although the letters are the same. Runs keep the order.
              </details>
            </li>
            <li>
              Your held-out set of 200 rows has loss 2.40. You find that 50 of them are copies of training rows, with loss 1.20. Say every row has the same number of tokens. What is the loss on the honest rows, and what do you report?
              <details className="text-ink-soft mt-1">
                <summary className={`cursor-pointer ${link}`}>Answer</summary>
                2.40 = 0.25 &times; 1.20 + 0.75 &times; x, so x = (2.40 &minus; 0.30) / 0.75 = 2.80. Report 2.80, on 150 rows. Then run the search again: the stop and the learning rate were chosen with the copies in, so they lean towards memorising. The 150 rows also helped to choose them, so the final figure needs rows that chose nothing.
              </details>
            </li>
            <li>
              You have 4,000 support tickets from 90 customers, and want to know how a tuned model will do for a new customer. How do you split?
              <details className="text-ink-soft mt-1">
                <summary className={`cursor-pointer ${link}`}>Answer</summary>
                By customer: hold out all the tickets of some of them, say nine for choosing and nine for reporting. A random split answers another question: how the model does for customers whose other tickets it has seen. If the product will only ever serve these 90, that is the question, and it is no mistake to have all 90 in training. Then split by time: train on the older tickets, and test on the newest. The split should copy the situation you want the score for.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="Two papers, a guide, a video, and what to look for in each.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <a href="https://arxiv.org/abs/2305.11206" target="_blank" rel="noreferrer noopener" className={link}>
                Zhou et al., LIMA
              </a>
              : section 2 on how the 1,000 were chosen, section 5 on quality, variety and quantity, and the footnote on why they did not trust loss.
            </li>
            <li>
              <a href="https://arxiv.org/abs/2107.06499" target="_blank" rel="noreferrer noopener" className={link}>
                Lee et al., Deduplicating Training Data
              </a>
              : table 5, where the same models are scored on examples with and without a near copy in training. For one the gap is a halving, for the other far less.
            </li>
            <li>
              <a href="https://huggingface.co/docs/transformers/main/en/chat_templating" target="_blank" rel="noreferrer noopener" className={link}>
                Hugging Face, Chat templates
              </a>
              : print the text your own model&rsquo;s template makes, and look at the last line.
            </li>
            <li>
              <a href="https://www.youtube.com/watch?v=pCX_3p40Efc" target="_blank" rel="noreferrer noopener" className={link}>
                sentdex, Building an LLM fine-tuning Dataset
              </a>{" "}
              (YouTube): somebody building a set from raw text. We checked that it exists, but have not watched it.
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
