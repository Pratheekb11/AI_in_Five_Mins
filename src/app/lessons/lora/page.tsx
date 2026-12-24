import { readFileSync } from "node:fs";
import path from "node:path";
import { TrainASliver } from "@/components/games/TrainASliver";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { SliverReel } from "@/components/machines/SliverReel";
import type { CheckBeat } from "@/lib/check";
import { type Diff, fmt, mean, pct, two, withRange } from "@/lib/game/startWarm";
import {
  type Arm,
  breakEven,
  EARLY,
  gapAt,
  gapChosen,
  gapGentlest,
  GPT_LEVELS,
  gptGapAt,
  gptRows,
  LATE,
  LEVELS,
  type LoraData,
  longRow,
  patternRows,
  qwenAdapter,
  RANK,
  type RankRow,
  rankRows,
  scaleRows,
  sliver,
  sliverView,
  swapRows,
  tiny,
  trainingBytes,
} from "@/lib/game/trainASliver";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("lora")!;

export const metadata = lessonMetadata(lesson);

/* Every curve stays on the server; the reel and the game get a small view of them. */
const d = readGameData<LoraData>("lora.json");
const v = sliverView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "lora.py"), "utf8");

/* Every number the copy quotes, read off the runs. */
const all = rankRows(d, null);
const short = rankRows(d, 4);
const rowOf = (rows: RankRow[], arm: Arm) => rows.find((r) => r.arm === arm)!;
const tables = rowOf(all, "tables");
const top = rowOf(all, 50);
const r8 = rowOf(all, RANK);
const adam = rankRows(d, null, d.adam.cells, d.adam.picks);
const scaled = scaleRows(d);
const long = longRow(d);
const T = v.trade;
const gentle = LEVELS.map((level) => gapGentlest(d, RANK, level));
const scarce = LEVELS.filter((_, i) => gentle[i] && gentle[i]!.of[0] < d.grid.filter((c) => c.arm === RANK && c.pages === null).length);
/* Levels low enough to tell the ranks apart; the last is out of reach for most. */
const RANK_LEVELS = [2.05, 1.95, 1.87, 1.75];
const at = (arm: Arm, rate: number, level: number) => gapAt(d, arm, rate, rate, level)!;
const gpt = gptRows(d);
const g = (arm: "full" | number) => gpt.find((r) => r.arm === arm)!;
const G = d.gpt2;
const patterns = patternRows(d);
const Q = d.qwen;
const swap = swapRows(d);
const GB = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;
const MB = (bytes: number) => (bytes >= 1e9 ? GB(bytes) : `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`);
const millions = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} billion` : `${(n / 1e6).toFixed(1)} million`);
const q8 = qwenAdapter(d, RANK);
const capped = all.reduce((s, r) => s + r.capped, 0);
const luck = (x: Diff) => (x.real ? "beyond luck" : "within luck");
const [T1, T2] = d.model.tables;
const rateRatio = Math.round(g(RANK).rate / g("full").rate);
const svdAt = (rank: number) => {
  const i = G.checks.svd[0].ranks.indexOf(rank);
  const start = mean(G.checks.svd.map((s) => s.loss[0]));
  const loss = mean(G.checks.svd.map((s) => s.loss[i + 1]));
  return { share: mean(G.checks.svd.map((s) => s.share[i])), loss, gain: (start - loss) / (start - mean(G.checks.svd.map((s) => s.whole))) };
};
const need90 = G.checks.svd.flatMap((s) => s.need90);

const SOURCES: Source[] = [
  {
    title: "LoRA: Low-Rank Adaptation of Large Language Models",
    publisher: "Hu, Shen, Wallis, Allen-Zhu, Li, Wang, Wang & Chen, Microsoft (2021)",
    url: "https://arxiv.org/abs/2106.09685",
    used: "The method: section 4.1 gives W + BA, the random start for A and zero for B, and the scale α/r. On GPT-3 175B its authors report 10,000 times fewer trained parameters and 3 times less GPU memory than full tuning with Adam. A footnote in section 7.2: “we do not expect a small r to work for every task or dataset.”",
  },
  {
    title: "LoRA Learns Less and Forgets Less",
    publisher: "Biderman et al. (2024), Transactions on Machine Learning Research",
    url: "https://arxiv.org/abs/2405.09673",
    used: "Llama-2-7B on code and maths. “In the standard low-rank settings, LoRA substantially underperforms full finetuning”, while it “better maintains the base model’s performance on tasks outside the target domain.” Also the advice on learning rate, rank 256 and α = 2r (section 4.7), the rank of a full tune’s change (4.6), and the bytes per weight used here (appendix H).",
  },
  {
    title: "Qwen2.5-7B, config.json and weight index",
    publisher: "Qwen team, Alibaba, on Hugging Face",
    url: "https://huggingface.co/Qwen/Qwen2.5-7B/blob/main/config.json",
    used: `The table sizes in mission 1 and the memory arithmetic. Our count from the config, ${fmt(Q.params)} weights, matches the ${fmt(Q.bytes)} bytes its weight index gives, at two bytes a weight.`,
  },
  {
    title: "DistilGPT-2",
    publisher: "Hugging Face",
    url: "https://huggingface.co/distilbert/distilgpt2",
    used: `The real language model: ${fmt(G.params)} weights, 6 blocks, tables 768 to 3,072 wide.`,
  },
  {
    title: "LoRA, PEFT documentation",
    publisher: "Hugging Face",
    url: "https://huggingface.co/docs/peft/main/package_reference/lora",
    used: "The defaults (r 8, lora_alpha 8, bias “none”, B at zero), merge_and_unload to remove the delay a separate adapter adds, and the warning on training biases: “even when disabling the adapters, the model will not produce the same output as the base model would have without adaptation.”",
  },
  {
    title: "A Plain Cookery Book for the Working Classes; Alice’s Adventures in Wonderland; The Adventures of Old Man Coyote",
    publisher: "Francatelli (1852); Carroll; Burgess (1916). Project Gutenberg ebooks 22114, 11 and 46952",
    url: "https://www.gutenberg.org/ebooks/22114",
    used: `The new text, the old text and the third book. Recipes and Alice are split as in chapter 15: of ${d.texts.recipes.all} recipes, eight in ten to train on, one to choose on, one to report.`,
    licence: "Public domain in the USA",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "choice",
    prompt: "A rank 16 adapter scored well below full tuning on held-back examples, at the learning rate you always use for full tuning. What do you try first?",
    options: ["Full tuning, since LoRA has been shown not to work here", "Other learning rates for the adapter, chosen on the choosing set", "Training until the adapter’s training loss matches full tuning’s"],
    answer: 1,
    because: `An adapter’s best rate can be far from full tuning’s. On DistilGPT-2 they were ${rateRatio} times apart (${g(RANK).rate} and ${g("full").rate}); on the tiny model with Adam they were the same. Until both have had a fair search, the comparison says little. The training loss does not decide it either way.`,
  },
  {
    kind: "sort",
    prompt: "A model is being tuned with LoRA. Which numbers move?",
    buckets: [
      { id: "trained", label: "Trained", hint: "changes at every step" },
      { id: "frozen", label: "Frozen", hint: "the same before and after" },
      { id: "gone", label: "Not stored at all", hint: "worked out when needed" },
    ],
    items: [
      { id: "a", text: "The adapter’s columns and rows, B and A", bucket: "trained" },
      { id: "avg", text: "Adam’s running averages for A and B", bucket: "trained" },
      { id: "w", text: "The original tables of weights", bucket: "frozen" },
      { id: "emb", text: "The word table, when it is not a target", bucket: "frozen" },
      { id: "full", text: "The full-sized table of changes, B times A", bucket: "gone" },
      { id: "gw", text: "Adam’s running averages for the original weights", bucket: "gone" },
    ],
    because:
      "Only A and B learn, so only they need a gradient and Adam’s two averages. The original weights still sit in memory, which is why LoRA cuts training memory a lot but not to nothing. The full table of changes is needed only if you merge.",
  },
];

/** A difference, signed, and marked as luck when the seeds do not agree on it. */
const Change = ({ x }: { x: Diff }) => (
  <>
    {Math.abs(x.mean) < 0.005 ? "" : x.mean < 0 ? "−" : "+"}
    {two(Math.abs(x.mean))}
    {x.real ? null : <span className="text-ink-faint block">luck</span>}
  </>
);
/** The same in a sentence, with its interval. */
const signed = (x: Diff) => `${x.mean < 0 ? "−" : "+"}${two(Math.abs(x.mean))} (${x.lo < 0 ? "−" : ""}${two(Math.abs(x.lo))} to ${x.hi < 0 ? "−" : ""}${two(Math.abs(x.hi))})`;
const nameOf = (arm: Arm) => (arm === "all" ? "every weight" : arm === "tables" ? "two tables, whole" : `rank ${arm}`);

/** A table whose cells never push a phone sideways. */
const TH = ({ children, wide }: { children: React.ReactNode; wide?: boolean }) => (
  <th className={`py-1 pr-1 align-bottom font-semibold sm:pr-2 ${wide ? "sm:w-[27%]" : ""}`}>{children}</th>
);
const TD = ({ children, bold }: { children: React.ReactNode; bold?: boolean }) => <td className={`data py-1 pr-1 align-top sm:pr-2 ${bold ? "font-bold" : ""}`}>{children}</td>;
const TABLE = "w-full text-left text-[0.6875rem] leading-snug sm:text-[0.8125rem]";
const ROW = "border-ink/10 border-b last:border-0";
const link = "underline underline-offset-2";

export default function LoraLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you train one",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            LoRA: train <span className="text-blue-text">a sliver</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">
            Chapter 15 moved every weight to teach a model recipes. Here is a way to teach it and move none of them.
          </p>
          <SliverReel view={v} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <TrainASliver view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="lora-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="lora-card" className="display-md">
        What it means on Monday: tuning with LoRA
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        Measured on a tiny letter model ({fmt(d.model.params)} weights) and on DistilGPT-2 ({millions(G.params)}), one pair of books. Neither is the size you will
        tune. Where a line rests on bigger models, it says whose.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-teal border-l-4 pl-3">
          <strong>1. Do the memory sum first.</strong>{" "}Adam, the usual training method, keeps two running averages for every number it trains. Training Qwen2.5-7B in full, with plain Adam in 32-bit
          numbers on one GPU, holds {GB(trainingBytes(Q.params, null))}{" "}before any text goes through. Rank {RANK} beside its seven tables in every layer trains {millions(q8)}{" "}numbers, {tiny(q8 / Q.params)} of the
          model, and holds {GB(trainingBytes(Q.params, q8))}, frozen weights in 16-bit. If the first number does not fit, LoRA is the simplest way in. The others: split the model across several GPUs
          (sharding), use a smaller optimiser, or train in lower precision.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>2. Search the adapter&rsquo;s learning rate on its own.</strong>{" "}On DistilGPT-2, rank {RANK} did best at {g(RANK).rate}, full tuning at {g("full").rate}. Biderman and others, on a 7B
          model, advise about ten times the full-tuning rate. On the tiny model, trained on all the recipes, it was never higher: the same with
          Adam, the same or lower with plain gradient descent. So search from your full-tuning rate up to well above it, on examples you will not report.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>3. Start at rank 8 or 16, beside every table in the blocks. Raise it while the held-back score improves.</strong>{" "}On DistilGPT-2, rank 1 got{" "}
          {pct(mean(g(1).share))} of full tuning&rsquo;s gain, rank {RANK} {pct(mean(g(RANK).share))}, rank 64 all of it. On the tiny model rank {RANK} got {pct(v.rank.share.mean)}. Biderman and others advise
          the other end: rank 256 if memory allows, since &ldquo;ranks 16 &minus; 64 tend not to suffice for code tasks&rdquo;. We start low because a low rank is cheap to try, and was nearly enough for our small
          job. For a big change, or a lot of text, start from their end.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>4. Score the old skill at equal learning, not at the finish.</strong>{" "}Our rank {RANK} adapter ended with less Alice lost than full tuning ({two(T.lora.alice)} against{" "}
          {two(T.full.alice)}), and less recipe learned. At equal recipe scores, who had lost less changed with the score, the learning rate and the rank. Biderman and others, in a far larger study, found that LoRA
          forgot less: clearly on code, and by little on maths at rank 256. Expect that, and check it on your own model: save copies along the way and compare old scores where the new scores match.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>5. Keep the original, ship the adapter.</strong>{" "}Unplugged, ours gave the first model back bit for bit. One base can serve many adapters: DistilGPT-2&rsquo;s
          rank {RANK} file is {MB(G.checks.adapterBytes)}, the model {MB(G.checks.fullBytes)}. To run faster, merge a copy; do not count on subtracting it out again.
        </li>
        <li className="border-ink/40 border-l-4 pl-3">
          <strong>6. Tune every weight when the memory is there and rank is what holds you back.</strong>{" "}The sign: held-back scores still climbing at the highest rank you can
          afford. Biderman and others found LoRA well behind full tuning when a 7B model read billions of tokens of new code.
        </li>
      </ol>
      <table className={TABLE}>
        <caption className="label text-ink-faint pb-1 text-left">Share of full tuning&rsquo;s gain on unseen recipes, by rank</caption>
        <thead>
          <tr className="border-ink/20 border-b">
            <TH>Rank</TH>
            <TH>Tiny model: trained</TH>
            <TH>Gain</TH>
            <TH>Distil&shy;GPT&#8209;2: trained</TH>
            <TH>Gain</TH>
          </tr>
        </thead>
        <tbody>
          {[...new Set([...d.ranks, ...gpt.filter((r) => r.arm !== "full").map((r) => r.arm as number)])]
            .sort((a, b) => a - b)
            .map((r) => {
              const a = all.find((x) => x.arm === r);
              const b = gpt.find((x) => x.arm === r);
              const share = (x: number) => (x < 0.001 ? `${(100 * x).toFixed(2)}%` : x < 0.1 ? tiny(x) : pct(x));
              return (
                <tr key={r} className={ROW}>
                  <TD bold={r === RANK}>{r}</TD>
                  <TD>{a ? share(a.trained / d.model.params) : "–"}</TD>
                  <TD>{a ? pct(mean(a.share)) : "–"}</TD>
                  <TD>{b ? share(b.trained / G.params) : "–"}</TD>
                  <TD>{b ? pct(mean(b.share)) : "–"}</TD>
                </tr>
              );
            })}
        </tbody>
      </table>
      <p className="text-ink-faint text-[0.75rem] leading-snug">
        Each at the learning rate and step that did best on other recipes. {capped} of the {all.length * d.seeds} tiny-model runs, and most DistilGPT-2 ones, did best at the last step allowed, so more
        steps might still help. – means not run.
      </p>
      <p className="label text-ink-faint pt-1">The same words a paper uses</p>
      <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[0.875rem] leading-snug sm:grid-cols-[auto_1fr] sm:gap-y-1">
        <dt className="font-semibold max-sm:mt-1.5">the columns and rows beside a frozen table</dt>
        <dd>
          an <em>adapter</em>; the columns are <em>B</em>, the rows <em>A</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">how many of each</dt>
        <dd>
          the <em>rank</em>, <em>r</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">which tables get one</dt>
        <dd>
          <em>target modules</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">how loudly the change is added</dt>
        <dd>
          the <em>scale</em>, <em>&alpha;/r</em> (lora_alpha divided by r)
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">adding the change into the weights for good</dt>
        <dd>
          <em>merging</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">training a small part and freezing the rest</dt>
        <dd>
          <em>parameter-efficient fine-tuning</em>, <em>PEFT</em>
        </dd>
      </dl>
      <p className="text-ink-soft text-[0.875rem] leading-snug">
        With LoRA, nearly all the memory left is frozen weights: {GB(2 * Q.params)} of the {GB(trainingBytes(Q.params, q8))} above, at two bytes each. Nothing trains them. Do they need two
        bytes? That is the next question.
      </p>
    </section>
  );

  const tail = (
    <>
      <div data-section="deeper" className="space-y-4">
        <Fold title="The maths, step by step" note="The formula, what rank buys, forgetting at equal learning, and how low-rank a full tune is.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. The change.</strong>{" "}A layer multiplies its input x by a table: h = Wx. LoRA keeps W and adds a second route: h = Wx + (&alpha;/r)&middot;B(Ax). A has r rows, each as
              long as the input; B has r columns, each as long as the output. B times A is a full-sized table of changes, but one that is only r patterns deep: its <em>rank</em>{" "}is at most r. The scale
              &alpha;/r is a volume knob; ours is 1 (&alpha; = r).
            </p>
            <p>
              <strong>2. Learning it.</strong> If G is the blame (gradient) full tuning would give the whole table, then A&rsquo;s blame is B<sup>T</sup>G and B&rsquo;s is GA<sup>T</sup>. A starts at small
              random numbers and B at zero, so training starts from exactly the old model. Were both zero, both blames would be zero and nothing would ever learn.
            </p>
            <p>
              <strong>3. The count.</strong> A table of a by b holds ab weights; rank r trains r(a + b). They are equal at r = ab/(a + b). For Qwen2.5-7B&rsquo;s {fmt(v.count.big.in)}-square table that is
              rank {fmt(Math.round(breakEven({ in: v.count.big.in, out: v.count.big.out })))}, far above the usual ranks. For the Alice model&rsquo;s {T1.in} &times; {T1.out} and {T2.in} &times; {T2.out}{" "}
              tables it is {Math.floor(breakEven(T1))} and {Math.floor(breakEven(T2))}: at rank 50 the adapter holds {fmt(top.trained)}{" "}numbers, against {fmt(tables.trained)}{" "}in the tables. On a tiny
              model LoRA saves little, and at high rank it costs more.
            </p>
            <p>
              <strong>4. What rank buys, tiny model.</strong> All {Math.floor(d.texts.recipes.train / d.page)}{" "}pages, each row at its own best rate and step. &ldquo;Behind&rdquo; is the gap to moving every weight,
              seed by seed:
            </p>
            <table className={TABLE}>
              <thead>
                <tr className="border-ink/20 border-b">
                  <TH wide>What moves</TH>
                  <TH>Trained</TH>
                  <TH>Rate</TH>
                  <TH>Recipes</TH>
                  <TH>Behind</TH>
                  <TH>Alice</TH>
                </tr>
              </thead>
              <tbody>
                {all.map((r) => (
                  <tr key={String(r.arm)} className={ROW}>
                    <td className="py-1 pr-1 align-top sm:pr-2">{nameOf(r.arm)}</td>
                    <TD>{fmt(r.trained)}</TD>
                    <TD>{r.rate}</TD>
                    <TD>{two(mean(r.test))}</TD>
                    <TD>{r.arm === "all" ? "–" : <Change x={r.behind} />}</TD>
                    <TD>{two(mean(r.old))}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Freezing the letters&rsquo; own numbers and the biases costs little ({two(tables.behind.mean)}, {luck(tables.behind)}). Low rank costs the rest. Rank 50 can copy any change to either table, and still
              ends {two(top.behind.mean)} behind: training two thin tables is a different path from training one, not only a narrower one. On 4 pages, rank {RANK} scored{" "}
              {two(mean(rowOf(short, RANK).test))} and full tuning {two(mean(rowOf(short, "all").test))}, {withRange(rowOf(short, RANK).behind)} apart: less to learn from did not make the thin change the better one.
            </p>
            <p>
              Three checks that the gap is not our setup, all pages. A louder change (rank {RANK}, scale {scaled.map((s) => s.by).join(" and ")}): {scaled.map((s) => two(mean(s.test))).join(" and ")}, against{" "}
              {two(mean(r8.test))}. Three times the steps ({fmt(d.long.steps)}): {two(mean(long.test))}, still behind full tuning&rsquo;s {fmt(d.steps)} by {withRange(long.behind)}. Adam in place of plain gradient descent: full{" "}
              {two(mean(rowOf(adam, "all").test))}, rank 4 {two(mean(rowOf(adam, 4).test))}, rank 16 {two(mean(rowOf(adam, 16).test))}.
            </p>
            <p>
              <strong>5. Does it forget less?</strong>{" "}It depends where you look. At each one&rsquo;s best step for recipes, Alice&rsquo;s loss was {two(T.lora.alice)}{" "}at rank {RANK}{" "}and {two(T.full.alice)}{" "}in full.
              But rank {RANK} had also learned less: {two(T.lora.recipes)}{" "}on recipes, against {two(T.full.recipes)}.
            </p>
            <p>
              So compare them where they have learned the same. The table takes Alice&rsquo;s loss at the moment recipes first reach each score, and gives rank {RANK} minus full tuning. Below zero, LoRA had lost less.
            </p>
            <table className={TABLE}>
              <thead>
                <tr className="border-ink/20 border-b">
                  <TH>Recipe loss</TH>
                  <TH>Both at rate {T.full.rate}</TH>
                  <TH>Both at rate {T.otherRate}</TH>
                  <TH>Each at its gentlest rate</TH>
                </tr>
              </thead>
              <tbody>
                {LEVELS.map((level, i) => (
                  <tr key={level} className={ROW}>
                    <TD>{two(level)}</TD>
                    {[T.full.rate, T.otherRate].map((rate) => (
                      <TD key={rate}>
                        <Change x={at(RANK, rate, level)} />
                      </TD>
                    ))}
                    <TD>{gentle[i] ? <Change x={gentle[i]!.gap} /> : "–"}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              At rate {T.full.rate}, LoRA is ahead early and behind near the best it can reach. At {T.otherRate}{" "}it is level at first, then behind. No one row or column is the answer.
            </p>
            <p>
              &ldquo;Gentlest&rdquo; is the rate that kept most Alice at that score, chosen on one half of Alice&rsquo;s held-back pages and reported on the other. We show it only where each side had at least two rates to choose
              from. Even so, at {scarce.map(two).join(" and ")}{" "}LoRA had two and full tuning four, which favours full tuning.
            </p>
            <p>
              The rank matters as well. Each rank at the rate that suited its recipes best (0.1 for rank {RANK}, {T.otherRate}{" "}for the rest), against full tuning at {T.full.rate}. A dash: not every run got that far.
            </p>
            <table className={TABLE}>
              <thead>
                <tr className="border-ink/20 border-b">
                  <TH>Rank</TH>
                  {RANK_LEVELS.map((l) => (
                    <TH key={l}>At {two(l)}</TH>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.ranks.map((rank) => (
                  <tr key={rank} className={ROW}>
                    <TD bold={rank === RANK}>{rank}</TD>
                    {RANK_LEVELS.map((l) => {
                      const x = gapChosen(d, rank, l);
                      return <TD key={l}>{x ? <Change x={x} /> : "–"}</TD>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Rank 50 had lost less Alice at every score. Yet put full tuning at {T.otherRate}{" "}too, and at {two(1.75)}{" "}rank 50 had lost more, by {two(at(50, T.otherRate, 1.75).mean)}. So a claim that LoRA forgets less, or more, means
              little without the score, the rates and the rank.
            </p>
            <p>
              Give more weight to Biderman and others: a 7B model, four data sets, up to 20 billion tokens. LoRA forgot less than full tuning, by a lot on code and by little on maths at rank 256. At equal scores it
              seemed the better trade for code, and full tuning for maths; on coding instructions, rank 256 learned about as much as full tuning and forgot less. They too call it &ldquo;difficult to conclude whether LoRA and full finetuning offer fundamentally different learning-forgetting tradeoffs.&rdquo;
            </p>
            <p>
              <strong>6. Is a full tune&rsquo;s own change low-rank?</strong> Any table splits into patterns, strongest first (its <em>singular value decomposition</em>). We took the change full tuning made to the two tables (the
              &ldquo;two tables, whole&rdquo; row) and kept only the top r patterns of each:
            </p>
            <table className={TABLE}>
              <thead>
                <tr className="border-ink/20 border-b">
                  <TH>Top</TH>
                  <TH>Held, table 1</TH>
                  <TH>Held, table 2</TH>
                  <TH>Pure chance</TH>
                  <TH>Loss, cut down</TH>
                  <TH>Loss, adapter</TH>
                </tr>
              </thead>
              <tbody>
                {patterns.map((p) => {
                  const t = all.find((r) => r.arm === p.rank);
                  return (
                    <tr key={p.rank} className={ROW}>
                      <TD>{p.rank}</TD>
                      <TD>{pct(p.share[0])}</TD>
                      <TD>{pct(p.share[1])}</TD>
                      <TD>{p.chance.map(pct).join(", ")}</TD>
                      <TD>{two(p.loss)}</TD>
                      <TD>{p.rank === 0 ? two(v.rank.start) : t ? two(mean(t.test)) : "–"}</TD>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p>
              &ldquo;Held&rdquo; is the share of the squared change in the top patterns; &ldquo;pure chance&rdquo; is the same for a random table of each shape; &ldquo;loss, cut down&rdquo; is full tuning&rsquo;s recipe loss with only those patterns kept; &ldquo;loss, adapter&rdquo; is an adapter trained at that rank. The real change is only a little more concentrated than that. Part of it was worse than none: cut to its top 16 patterns or fewer, the model did worse on recipes than the untouched one. An adapter trained at the same rank does better:
              it looks for a good thin change instead of trimming a fat one. DistilGPT-2 is milder and points the same way: the top {RANK} of 768 patterns held {pct(svdAt(RANK).share)} of the squared change its full tune made to the tables in its blocks and{" "}
              {pct(svdAt(RANK).gain)} of the gain, while a trained rank {RANK} got {pct(mean(g(RANK).share))}. Holding 90% of the squared change took {Math.min(...need90)} to {Math.max(...need90)}{" "}patterns, table by table. So &ldquo;fine-tuning is low-rank&rdquo;
              is not what happened here. A low-rank answer existed; full tuning did not find it.
            </p>
            <p>
              <strong>7. Memory.</strong> Counting as Biderman and others do: a trained weight holds 16 bytes (itself 4, its gradient 4, Adam&rsquo;s two averages 8), a frozen one 2. Qwen2.5-7B, adapters beside all seven tables in each of{" "}
              {Q.layers} layers:
            </p>
            <table className={TABLE}>
              <thead>
                <tr className="border-ink/20 border-b">
                  <TH>What moves</TH>
                  <TH>Trained</TH>
                  <TH>Share</TH>
                  <TH>Held in training</TH>
                  <TH>To store, 2 bytes each</TH>
                </tr>
              </thead>
              <tbody>
                <tr className={ROW}>
                  <td className="py-1 pr-1 align-top sm:pr-2">everything</td>
                  <TD>{millions(Q.params)}</TD>
                  <TD>100%</TD>
                  <TD>{GB(trainingBytes(Q.params, null))}</TD>
                  <TD>{GB(2 * Q.params)}</TD>
                </tr>
                {[8, 16, 64, 256].map((r) => {
                  const n = qwenAdapter(d, r);
                  return (
                    <tr key={r} className={ROW}>
                      <td className="py-1 pr-1 align-top sm:pr-2">rank {r}</td>
                      <TD>{millions(n)}</TD>
                      <TD>{tiny(n / Q.params)}</TD>
                      <TD>{GB(trainingBytes(Q.params, n))}</TD>
                      <TD>{MB(2 * n)}</TD>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p>
              The first row is plain Adam in 32-bit on one GPU, not a floor. Split over 8 GPUs, Biderman and others put a 7B model at 14 GB each. Smaller optimisers and lower precision cut it as well. The text going through (<em>activations</em>) comes on top, grows with the batch, and LoRA does not remove it. In Biderman and others&rsquo; runs the saving fell from about 40% of peak memory at small batches to about 15% at large ones.
            </p>
            <p>
              <strong>8. Merging.</strong> W + BA is a table the shape of W, so it can replace W and cost nothing extra to run. On DistilGPT-2, merged and unmerged scored the same on the test recipes ({G.checks.merged.loss[0].toFixed(4)}), picked the
              same top token at every one of 2,048 places, and no raw score differed by more than {G.checks.merged.maxGap.toFixed(4)} (they average {Math.round(G.checks.merged.meanAbsLogit)} in size). Subtracting the change again left {pct(G.checks.unmergedWrong)} of the table weights
              slightly off in 32-bit numbers, from rounding. Keep the original.
            </p>
            <p>
              <strong>9. Luck.</strong>{" "}A seed fixes the random start, the order of the text and the adapter&rsquo;s random A. Every difference is taken seed by seed; it is beyond luck only if its 95% interval (Student&rsquo;s t) leaves out zero and all
              seeds agree. That covers the dice, not the choice of books or of model.
            </p>
          </div>
        </Fold>

        <Fold title="The real language model, in full" note={`DistilGPT-2 on the same recipes: ${v.gpt.seeds} seeds, score, memory, time, file size.`}>
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              The recipes as printed, {fmt(G.tokens.train)}{" "}tokens to train on, read 5 times at most, with Adam (AdamW). LoRA sits beside all four tables in each of the 6 blocks. Loss is per token, so do not set it beside the letter model&rsquo;s. Rates
              were searched on the choosing recipes with one seed; the best one then ran with two more.
            </p>
            <table className={TABLE}>
              <thead>
                <tr className="border-ink/20 border-b">
                  <TH>What moves</TH>
                  <TH>Million</TH>
                  <TH>Rate</TH>
                  <TH>Recipe loss</TH>
                  <TH>Behind</TH>
                  <TH>Alice loss</TH>
                </tr>
              </thead>
              <tbody>
                <tr className={ROW}>
                  <td className="py-1 pr-1 align-top sm:pr-2">none</td>
                  <TD>0</TD>
                  <TD>–</TD>
                  <TD>{two(g("full").start)}</TD>
                  <TD>–</TD>
                  <TD>{two(g("full").aliceStart)}</TD>
                </tr>
                {gpt.map((r) => (
                  <tr key={String(r.arm)} className={ROW}>
                    <td className="py-1 pr-1 align-top sm:pr-2">{r.arm === "full" ? "every weight" : `rank ${r.arm}`}</td>
                    <TD>{two(r.trained / 1e6)}</TD>
                    <TD>{r.rate}</TD>
                    <TD>{two(mean(r.test))}</TD>
                    <TD>{r.arm === "full" ? "–" : <Change x={r.behind} />}</TD>
                    <TD>{two(mean(r.alice))}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              &ldquo;Million&rdquo; counts the numbers trained. &ldquo;Luck&rdquo; does not mean equal: with {v.gpt.seeds} seeds, a gap has to be large and steady to show. Alice here is a sample of other writing the model was not tuned on. Every arm got worse at it.
            </p>
            <p>Did LoRA forget less here? Again, Alice&rsquo;s loss where recipes reach the same score, LoRA minus full tuning, each at the rate above:</p>
            <table className={TABLE}>
              <thead>
                <tr className="border-ink/20 border-b">
                  <TH>Rank</TH>
                  {GPT_LEVELS.map((l) => (
                    <TH key={l}>At {l.toFixed(1)}</TH>
                  ))}
                </tr>
              </thead>
              <tbody>
                {gpt
                  .filter((r) => r.arm !== "full")
                  .map((r) => (
                    <tr key={r.arm} className={ROW}>
                      <TD>{r.arm}</TD>
                      {GPT_LEVELS.map((l) => {
                        const x = gptGapAt(d, r.arm as number, l);
                        return <TD key={l}>{x ? <Change x={x} /> : "–"}</TD>;
                      })}
                    </tr>
                  ))}
              </tbody>
            </table>
            <p>
              Early on, ranks 8 and 64 had lost a little less. Near the best it reached, rank 8 had lost more. With {v.gpt.seeds}{" "}seeds and several scores tried, some of these could pass our test by chance: a hint, not a finding.
            </p>
            <table className={TABLE}>
              <thead>
                <tr className="border-ink/20 border-b">
                  <TH>What moves</TH>
                  <TH>Adam&rsquo;s averages</TH>
                  <TH>Seconds a step</TH>
                  <TH>Saved file</TH>
                </tr>
              </thead>
              <tbody>
                {gpt.map((r) => (
                  <tr key={String(r.arm)} className={ROW}>
                    <td className="py-1 pr-1 align-top sm:pr-2">{r.arm === "full" ? "every weight" : `rank ${r.arm}`}</td>
                    <TD>{MB(8 * r.trained)}</TD>
                    <TD>{G.time.seconds[String(r.arm)].toFixed(2)}</TD>
                    <TD>{r.arm === "full" ? MB(G.checks.fullBytes) : r.arm === RANK ? MB(G.checks.adapterBytes) : `about ${MB(4 * r.trained)}`}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Averages: 8 bytes a trained weight, by arithmetic. Time: the median of 20 steps of 8 blocks of 128 tokens on {G.time.threads}{" "}CPU cores, nothing else running. LoRA is not always quicker: Biderman and others measured about 15% fewer tokens a second with it on GPUs. Files:
              written to disk in 32-bit numbers, except those marked &ldquo;about&rdquo;, which are 4 bytes a number.
            </p>
          </div>
        </Fold>

        <Fold title="One base, several adapters" note="Unplug it, or plug in another. The Alice model with a second book.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              We trained a second rank {RANK} adapter on the same frozen Alice model, for Burgess&rsquo;s <em>The Adventures of Old Man Coyote</em>, at the rate the recipes chose. Loss on held-back pages of each book after {fmt(d.steps)} steps, average of {d.seeds} runs:
            </p>
            <table className={TABLE}>
              <thead>
                <tr className="border-ink/20 border-b">
                  <TH wide>Plugged in</TH>
                  <TH>Recipes</TH>
                  <TH>Alice</TH>
                  <TH>Coyote</TH>
                </tr>
              </thead>
              <tbody>
                {swap.map((r) => (
                  <tr key={r.id} className={ROW}>
                    <td className="py-1 pr-1 align-top sm:pr-2">{r.id === "base" ? "nothing" : r.id === "recipes" ? "recipes adapter" : "Coyote adapter"}</td>
                    {r.loss.map((x, i) => (
                      <TD key={i}>{two(x)}</TD>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              After all of it, the base&rsquo;s {fmt(d.off.weights / d.seeds)} weights were the same as a freshly trained Alice model&rsquo;s, bit for bit, in all {d.seeds} runs. A full fine-tune has no such way back unless you kept a copy. The text each one writes (first letters
              of one run, not picked):
            </p>
            {(["base", "recipes", "story"] as const).map((k) => (
              <p key={k} className="border-ink/20 border-l-2 pl-3">
                <span className="text-ink-faint block text-[0.75rem]">{k === "base" ? "nothing plugged in" : k === "recipes" ? "recipes adapter" : "Coyote adapter"}</span>
                <span className="font-data text-[0.8125rem] break-words">{d.writing[k]}</span>
              </p>
            ))}
            <p>
              Two warnings. PEFT can also train the biases; if you let it, the base is no longer intact with the adapter off. And two adapters trained apart are not promised to work together at once.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="The Alice model both ways in NumPy, under a minute on one CPU core.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It downloads both books, trains the Alice model, tunes it on recipes in full and with LoRA, then unplugs the adapter, merges and subtracts it, and takes the full tune&rsquo;s change apart. Try{" "}
              <code className="font-data">--rank 1</code> and <code className="font-data">--rank 50</code>.{" "}
              <a href="/code/lora.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-soft text-[0.9375rem]">For a real model, the usual tool is Hugging Face&rsquo;s PEFT. The settings this chapter is about:</p>
            <pre className="bg-paper-sunk border-ink/15 overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{`from peft import LoraConfig, get_peft_model

config = LoraConfig(
    r=8,                         # the rank
    lora_alpha=8,                # scale = lora_alpha / r; Biderman et al. use 2 * r
    target_modules="all-linear", # which tables get an adapter
    bias="none",                 # or the way back is lost
)
model = get_peft_model(model, config)
model.print_trainable_parameters()
# ... train, scoring held-back new AND old examples ...
model.save_pretrained("adapter")        # the small file
merged = model.merge_and_unload()       # weights + change, to serve; keep the base file`}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">We ran this on DistilGPT-2 for five steps to check it: PEFT counts the same {fmt(g(RANK).trained)}{" "}trained numbers. The runs on this page use our own few lines, in the project&rsquo;s data/scripts.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Qwen2.5-7B&rsquo;s v_proj table takes {fmt(Q.tables[2].in)} numbers in and gives {fmt(Q.tables[2].out)} out. How many numbers does rank 16 train beside it, and what share of the table is that?
              <details className="text-ink-soft mt-1">
                <summary className={`cursor-pointer ${link}`}>Answer</summary>16 &times; ({fmt(Q.tables[2].in)} + {fmt(Q.tables[2].out)}) = {fmt(sliver(Q.tables[2], 16))}, against {fmt(Q.tables[2].in * Q.tables[2].out)}:{" "}
                {tiny(sliver(Q.tables[2], 16) / (Q.tables[2].in * Q.tables[2].out))}. A narrow table saves less than a square one: for the {fmt(v.count.big.in)}-square table, rank 16 is {tiny((2 * v.count.big.sliver) / v.count.big.whole)}.
              </details>
            </li>
            <li>
              A teammate sets every weight frozen, starts both A and B at zero &ldquo;so the model starts unchanged&rdquo;, and reports that the loss never moves. Why?
              <details className="text-ink-soft mt-1">
                <summary className={`cursor-pointer ${link}`}>Answer</summary>A&rsquo;s blame is B<sup>T</sup>G and B&rsquo;s is GA<sup>T</sup>. With both at zero, both blames are zero at step 1, so nothing moves, and the same holds at every step after. One of them has to start
                away from zero. LoRA starts A at random and B at zero: the change is still nothing at first, but B gets a blame at once.
              </details>
            </li>
            <li>
              A post says: &ldquo;Our LoRA run did {pct(1 - (T.lora.alice - T.start) / (T.full.alice - T.start))}{" "}less damage to the old skill than full tuning, so LoRA protects against forgetting.&rdquo; It scored both runs once, at the end. (Ours
              looks the same: Alice went from {two(T.start)} to {two(T.lora.alice)} with LoRA and {two(T.full.alice)} in full.) What would you ask?
              <details className="text-ink-soft mt-1">
                <summary className={`cursor-pointer ${link}`}>Answer</summary>
                How far did each get on the new task? Ours reached {two(T.lora.recipes)} with LoRA and {two(T.full.recipes)} in full, so LoRA had also learned less. Then ask for the old score at several equal new scores, and at more than one
                learning rate. Ours, LoRA minus full: at recipe loss {two(EARLY)}, {signed(at(RANK, T.full.rate, EARLY))}; at {two(LATE)}, {signed(at(RANK, T.full.rate, LATE))}, both at rate {T.full.rate}. At rate {T.otherRate}:{" "}
                {signed(at(RANK, T.otherRate, EARLY))} and {signed(at(RANK, T.otherRate, LATE))}. One number at the end cannot tell these apart. The post may still be right about its own model.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="Three papers and two videos, and what to look for in each.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <a href="https://arxiv.org/abs/2106.09685" target="_blank" rel="noreferrer noopener" className={link}>
                Hu et al., LoRA
              </a>
              : read section 4 for the method, then table 6, where rank 1 already does well on two tasks with GPT-3, and the footnote under it on when they would not expect that.
            </li>
            <li>
              <a href="https://arxiv.org/abs/2405.09673" target="_blank" rel="noreferrer noopener" className={link}>
                Biderman et al., LoRA Learns Less and Forgets Less
              </a>
              : figure 3 plots learning against forgetting, the comparison in part 5 of our maths. Section 4.7 is the best short list of settings to try.
            </li>
            <li>
              <a href="https://arxiv.org/abs/2012.13255" target="_blank" rel="noreferrer noopener" className={link}>
                Aghajanyan et al., Intrinsic Dimensionality
              </a>
              : the idea LoRA grew from. They tuned RoBERTa through only 200 trained numbers and got 90% of the full score on one task (MRPC). That is one shared set of numbers for the whole model, not a rank.
            </li>
            <li>
              <a href="https://www.youtube.com/watch?v=PXWYUTMt-AU" target="_blank" rel="noreferrer noopener" className={link}>
                Umar Jamil, LoRA: Low-Rank Adaptation of Large Language Models, explained visually + PyTorch code from scratch
              </a>{" "}
              (YouTube): for writing it yourself in PyTorch.
            </li>
            <li>
              <a href="https://www.youtube.com/watch?v=dA-NhCtrrVE" target="_blank" rel="noreferrer noopener" className={link}>
                Chris Alexiuk, Low-rank Adaption of Large Language Models: Explaining the Key Concepts Behind LoRA
              </a>{" "}
              (YouTube): for the ideas again in another voice.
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
