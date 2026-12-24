import { readFileSync } from "node:fs";
import path from "node:path";
import { StartWarm } from "@/components/games/StartWarm";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { WarmReel } from "@/components/machines/WarmReel";
import type { CheckBeat } from "@/lib/check";
import {
  atCap,
  type Cell,
  cellOf,
  checkRow,
  colAt,
  diff,
  endOf,
  equalSteps,
  fmt,
  lostByRate,
  lostShare,
  mean,
  mixRows,
  OLD,
  pagesOf,
  pct,
  races,
  rateRows,
  SMALL,
  styleShare,
  TEST,
  two,
  type Diff,
  type WarmData,
  warmView,
  withRange,
} from "@/lib/game/startWarm";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("fine-tuning")!;

export const metadata = lessonMetadata(lesson);

/* Every curve stays on the server; the reel and the game get a small view of them. */
const d = readGameData<WarmData>("warm.json");
const v = warmView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "fine-tuning.py"), "utf8");

/* Every number the copy quotes, read off the runs. */
const warmEnd = { new: v.lines.warm.new.at(-1)![1], old: v.lines.warm.old.at(-1)![1] };
const race = races(d);
const small = race.find((r) => r.pages === SMALL)!;
const all = race.at(-1)!;
const rates = rateRows(d);
const mainRow = rates.find((r) => r.rate === d.main)!;
/* The next rate down from the one the recipes picked. */
const lower = rates[rates.indexOf(mainRow) - 1];
const slowRow = rates[0];
const topRow = rates.at(-1)!;
const mixes = mixRows(d, null);
const smallMixes = mixRows(d, SMALL);
const quarter = mixes.find((m) => m.share === 0.25 && !m.oldPages)!;
const half = mixes.find((m) => m.share === 0.5)!;
const few = mixes.find((m) => m.oldPages)!;
const reach = Object.fromEntries(v.reach.ways.map((w) => [w.id, w]));
const swapAll = checkRow(d.swap, null, d.main);
const swapSmall = checkRow(d.swap, SMALL, d.main);
const g = d.gpt;
const gptAll = checkRow(g.cells, null, g.tune.mixRate);
const gptSmall = checkRow(g.cells, SMALL, g.tune.mixRate);
const gptMix = cellOf(g.cells, { pages: null, rate: g.tune.mixRate, share: g.tune.mixShare });
const gptPlain = cellOf(g.cells, { pages: null, rate: g.tune.mixRate });
const gptOld = diff(endOf(gptPlain, OLD), endOf(gptMix, OLD));
const gptNew = diff(endOf(gptMix, TEST), endOf(gptPlain, TEST));
const chance = (loss: number) => pct(Math.exp(-loss));
const passes = (chars: number) => (d.steps * d.model.batch) / chars;
const mixCell = cellOf(d.mixes, { pages: null, rate: d.main, share: 0.25 });
const mixLost = mean(lostShare(d, mixCell));
const T = d.texts;
const equal = equalSteps(d);
const lostAt = lostByRate(d);
const cap16 = atCap(d, 16);
const capAll = atCap(d, null);
/* All pages at the main rate: what the last quarter of the steps did to the recipe score. */
const mainCell = cellOf(d.grid, { pages: null, rate: d.main });
const lastLeg = diff(endOf(mainCell, TEST), colAt(mainCell, d.points.indexOf(15000), TEST));
const worse = (c: Cell, base: Cell) => endOf(c, TEST).filter((x, i) => x > endOf(base, TEST)[i]).length;
const mixWorse = worse(mixCell, mainCell);
const gptWorse = worse(gptMix, gptPlain);
const luck = (x: Diff) => (x.real ? "beyond luck" : "within luck");
/* Half the 95% interval of a pass rate of 80%, in points. */
const wobble = (n: number) => Math.round(196 * Math.sqrt((0.8 * 0.2) / n));

const SOURCES: Source[] = [
  {
    title: T.cook.title,
    publisher: `${T.cook.author}, reprinted from the edition of 1852, Project Gutenberg ebook 22114`,
    url: T.cook.url,
    used: `The new text: its ${T.cook.recipes} recipes, without their numbers, the front matter, the index and the advertisements. Whole recipes were dealt out: ${fmt(T.cook.train)} characters to train on, ${fmt(T.cook.watch)} to make choices on, ${fmt(T.cook.test)} for the scores shown.`,
    licence: "Public domain in the USA",
  },
  {
    title: T.alice.title,
    publisher: `${T.alice.author}, Project Gutenberg ebook 11`,
    url: T.alice.url,
    used: `The old text, exactly as in chapter 1: the first ${fmt(T.alice.train)} characters trained the model, the last ${fmt(T.alice.heldOut)} were never trained on and are the Alice score.`,
    licence: "Public domain in the USA",
  },
  {
    title: "BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding",
    publisher: "Devlin, Chang, Lee & Toutanova (2018)",
    url: "https://arxiv.org/abs/1810.04805",
    used: "Its appendix gives the fine-tuning rates it tried, with Adam: “5e-5, 3e-5, 2e-5” (0.00005 to 0.00002), for 2, 3 or 4 epochs, and the rate it was pretrained at, 1e-4 (0.0001).",
  },
  {
    title: "How to Fine-Tune BERT for Text Classification?",
    publisher: "Sun, Qiu, Xu & Huang (2019)",
    url: "https://arxiv.org/abs/1905.05583",
    used: "Section 5.3.3: “a lower learning rate, such as 2e-5, is necessary to make BERT overcome the catastrophic forgetting problem”; at 4e-4 “the training set fails to converge.”",
  },
  {
    title: "Trainer and Callbacks",
    publisher: "Hugging Face Transformers documentation",
    url: "https://huggingface.co/docs/transformers/main_classes/callback",
    used: "The names to look for: EarlyStoppingCallback, which stops “when the specified metric worsens for early_stopping_patience evaluation calls”, and load_best_model_at_end, off by default. The Trainer page gives its default learning rate, 5e-5 (0.00005).",
  },
  {
    title: "Training language models to follow instructions with human feedback",
    publisher: "Ouyang et al., OpenAI (2022)",
    url: "https://arxiv.org/abs/2203.02155",
    used: "InstructGPT got worse at some public tests while it was being tuned. The authors write that they can “greatly reduce the performance regressions on these datasets by mixing PPO updates with updates that increase the log likelihood of the pretraining distribution”: old text, mixed back in.",
  },
  {
    title: "Fine-tuned Language Models are Continual Learners",
    publisher: "Scialom, Chakrabarty & Muresan (2022)",
    url: "https://arxiv.org/abs/2205.12393",
    used: "New tasks taught one after another to an instruction-tuned model. With no old examples kept it “catastrophically forgets” its earlier skills; “with only 0.25% rehearsal we observe an almost perfect stability.” The 0.25% is a share of each old task’s 100,000 training examples, kept and mixed in (section 3.2), not a share of each batch.",
  },
  {
    title: "Universal Language Model Fine-tuning for Text Classification",
    publisher: "Howard & Ruder (2018)",
    url: "https://arxiv.org/abs/1801.06146",
    used: "The case for starting warm: “with only 100 labeled examples, it matches the performance of training from scratch on 100x more data.” That is on film reviews (IMDb), and it also read 50,000 unlabelled ones; without those the figure was 10 times.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "choice",
    prompt:
      "Your support model was fine-tuned on billing questions. Its score on held-back billing questions went up, and a week later users say it has got worse at everything else. Which step was missing?",
    options: [
      "Scoring its old tasks before and after the fine-tune",
      "Training for longer, so the billing skill settles in",
      "Checking that the training loss had stopped falling",
    ],
    answer: 0,
    because: `The new score cannot show what the old skill lost. Here recipes improved from ${two(v.untouched)} to ${two(warmEnd.new)} while Alice went from ${two(v.aliceStart)} to ${two(warmEnd.old)}, and only the Alice test showed it. Training longer costs more of the old skill, not less.`,
  },
  {
    kind: "sort",
    prompt: "Six things seen during a fine-tune. What would you do about each?",
    buckets: [
      { id: "stop", label: "Stop, keep the best copy", hint: "it has had enough" },
      { id: "mix", label: "Mix old data in", hint: "it is forgetting" },
      { id: "on", label: "Carry on", hint: "nothing wrong yet" },
    ],
    items: [
      { id: "turn", text: "Held-back new examples were best at step 1,000 and have got worse at every check since", bucket: "stop" },
      { id: "passes", text: "Training loss is near zero, held-back new loss is climbing", bucket: "stop" },
      { id: "old", text: "New score still improving, old tasks slipping at every check, and you need both", bucket: "mix" },
      { id: "users", text: "The new skill is there, but it now answers old questions in the new style", bucket: "mix" },
      { id: "both", text: "Held-back new loss falling, old tasks holding level", bucket: "on" },
      { id: "jag", text: "One batch's training loss jumps, the held-back scores do not", bucket: "on" },
    ],
    because:
      "Stopping is decided on held-back new examples: once they keep getting worse, more steps are only memorising. Forgetting shows only on held-back old ones. Stopping early limits it; giving the old data a place in the batch limits it further, though here even that did not stop it. A jump on one batch is noise.",
  },
];

/** A change, signed, and marked as luck when the seeds do not agree on it. */
const Change = ({ x }: { x: Diff }) => (
  <>
    {Math.abs(x.mean) < 0.005 ? "" : x.mean < 0 ? "−" : "+"}
    {two(Math.abs(x.mean))}
    {x.real ? null : <span className="text-ink-faint block">luck</span>}
  </>
);

/** A table whose cells never push a phone sideways. */
const TH = ({ children, wide }: { children: React.ReactNode; wide?: boolean }) => (
  <th className={`py-1 pr-1.5 align-bottom font-semibold ${wide ? "w-[34%]" : ""}`}>{children}</th>
);
const TD = ({ children, bold }: { children: React.ReactNode; bold?: boolean }) => <td className={`data py-1 pr-1.5 align-top ${bold ? "font-bold" : ""}`}>{children}</td>;
const TABLE = "w-full table-fixed text-left text-[0.75rem] leading-snug sm:text-[0.8125rem]";
const ROW = "border-ink/10 border-b last:border-0";

export default function FineTuningLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you tune it",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Fine-tuning: the same loop, <span className="text-pink-text">starting warm</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">
            Take chapter 1&rsquo;s Alice model and train it further, on recipes. Watch the new style arrive.
          </p>
          <WarmReel view={v} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <StartWarm view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="warm-checklist" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="warm-checklist" className="display-md">
        What it means on Monday: before you press train
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        The numbers are from a tiny model: {fmt(d.model.params)} weights, letters not words, one pair of books, {d.seeds} random starts. Take the checks to
        work, not the sizes. Where a line rests on tests of real language models, it says whose.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-teal border-l-4 pl-3">
          <strong>1. Put three sets aside, and train on none of them.</strong>{" "}New examples to make choices on, new examples to report on, and a sample of what
          the model does today. Score the untouched model first. Here: {two(v.untouched)} on recipes, {two(v.aliceStart)} on Alice.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>2. Start from a trained model, above all when text is short.</strong>{" "}On {SMALL} pages, tuning the Alice model beat training from nothing by{" "}
          {two(small.lead.mean)}. On all {v.allPages} the lead was {two(all.lead.mean)}, and it was a lead in steps: given {fmt(2 * d.steps)} instead of{" "}
          {fmt(d.steps)}, as many as the Alice model had in all, the model from nothing scored {two(equal.constant.long)} against {two(equal.constant.warm)}, a
          gap {luck(equal.constant.leadLong)}.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>3. Start from a published learning rate for a model like yours, and try a smaller one beside it.</strong>{" "}For BERT, a language model, its authors
          tried 0.00002 to 0.00005 (papers write 2e-5 to 5e-5); Sun and others found it needed a low one not to forget. Here {d.main} and {lower.rate} tied on
          recipes, and the smaller kept more Alice: {two(lower.end.old)}, not {two(mainRow.end.old)}. Our two rates suit our tiny model only.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>4. Set a limit on the old score, then save and score a copy as you go.</strong>{" "}Of the copies inside the limit, keep the one that does best on the
          choosing set. The new score alone will pick a copy that has forgotten a lot: ours lost more Alice at every check. On {SMALL} pages at rate{" "}
          {d.main}, the best copy scored {two(v.small.stopNew)} and the last {two(v.small.endNew)}, worse than no tuning; at {v.slowRate} the last scored{" "}
          {two(v.small.gentleEnd)}, no harm done.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>5. Mix some of the old kind of data in.</strong>{" "}With a quarter of each batch from Alice, Alice ended at {two(quarter.old)}, not{" "}
          {two(warmEnd.old)}, with no clear cost on recipes ({mixWorse} of {d.seeds} runs slightly worse, on average by {two(quarter.dNew.mean)}). It still lost{" "}
          {pct(mixLost)}{" "}of its Alice skill. OpenAI mixed old text into InstructGPT&rsquo;s tuning. The share is yours to measure.
        </li>
        <li className="border-ink/40 border-l-4 pl-3">
          <strong>6. Report both scores on the sets you did not choose with.</strong>{" "}If the old one is past your limit, go back to 3 or 5. The training loss has no
          vote.
        </li>
      </ol>
      <table className={TABLE}>
        <caption className="label text-ink-faint pb-1 text-left">Loss on unseen recipes, by how much text there was (lower is better)</caption>
        <thead>
          <tr className="border-ink/20 border-b">
            <TH wide>Recipes to train on</TH>
            <TH>From nothing</TH>
            <TH>From Alice</TH>
            <TH>Lead</TH>
          </tr>
        </thead>
        <tbody>
          {race.map((r) => (
            <tr key={r.chars} className={ROW}>
              <td className="py-1 pr-1.5">{pagesOf(d, r.pages)}</td>
              <TD>{two(mean(r.cold))}</TD>
              <TD>{two(mean(r.warm))}</TD>
              <TD>{two(r.lead.mean)}</TD>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-ink-faint text-[0.75rem] leading-snug">
        The Alice model with no tuning scores {two(v.untouched)}. Each cell: the learning rate and step that did best on other recipes, with{" "}
        {fmt(d.steps)} steps at most. On 16 pages and on all of them, {cap16.warm + cap16.cold + capAll.warm + capAll.cold} of the {4 * d.seeds} runs picked the last
        step there was, so those scores are where we stopped, not the best they could do. A page is {fmt(d.page)} characters.
      </p>
      <p className="label text-ink-faint pt-1">The same words a paper uses</p>
      <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[0.875rem] leading-snug sm:grid-cols-[auto_1fr] sm:gap-y-1">
        <dt className="font-semibold max-sm:mt-1.5">training on Alice first</dt>
        <dd>
          <em>pretraining</em>; the result is the <em>base model</em> or <em>checkpoint</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">starting from it</dt>
        <dd>
          a <em>warm start</em>, <em>transfer learning</em>; from nothing, a <em>cold start</em>, <em>from scratch</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">training every weight further</dt>
        <dd>
          <em>full fine-tuning</em>; on more plain text, <em>continued pretraining</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">losing the old skill</dt>
        <dd>
          <em>catastrophic forgetting</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">mixing old data back in</dt>
        <dd>
          <em>rehearsal</em> or <em>replay</em>
        </dd>
        <dt className="font-semibold max-sm:mt-1.5">keeping the best copy</dt>
        <dd>
          <em>early stopping</em> on a <em>validation set</em>
        </dd>
      </dl>
      <p className="text-ink-soft text-[0.875rem] leading-snug">
        Every run here moved all {fmt(d.model.params)}{" "}weights. Whether a new style needs all of them moved is the next question.
      </p>
    </section>
  );

  const tail = (
    <>
      <div data-section="deeper" className="space-y-4">
        <Fold title="The maths, step by step" note="What changes in the loop, how forgetting is scored, every rate and every mix.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. The loop.</strong> Loss is the average of &minus;ln p(next letter). Each step takes {d.model.batch}{" "}places in the text and moves
              every weight a little against its blame: w &larr; w &minus; &eta; &nabla;L<sub>new</sub>(w), where &eta; is the learning rate. Fine-tuning
              changes the text and the first w: the Alice model&rsquo;s weights in place of random ones. Ours also held &eta; at {d.main}, where chapter 1 cut it to{" "}
              {d.model.pre.rate / 10} for the last {fmt(d.model.pre.steps - d.model.pre.decayAt)} steps; part 6 tries the cut. L<sub>new</sub> is measured on recipes only.
              Alice appears nowhere in it, so any weight that serves Alice moves as soon as moving it helps a recipe.
            </p>
            <p>
              <strong>2. How much is gone.</strong> Alice loss was {two(v.aliceStart)} before and {two(warmEnd.old)} after. A model with the same recipes and
              steps, started from nothing, ends at {two(v.lost.never)}. (That is the yardstick&rsquo;s 100%, not blind guessing, which scores {two(d.blind)}.) So the share lost is ({two(warmEnd.old)} &minus; {two(v.aliceStart)}) &divide; (
              {two(v.lost.never)} &minus; {two(v.aliceStart)}), worked out seed by seed: {pct(v.lost.mean)} on average, {pct(v.lost.min)} to{" "}
              {pct(v.lost.max)}. In chances: e<sup>&minus;loss</sup> is the typical (geometric mean) chance it gave the right next letter, down from{" "}
              {chance(v.aliceStart)} to {chance(warmEnd.old)} on Alice, up from {chance(v.untouched)} to {chance(warmEnd.new)} on recipes. The share depends on the learning rate: from {lostAt[0].rate} to {lostAt.at(-1)!.rate} it was{" "}
              {lostAt.map((x) => pct(x.lost)).join(", ")}. We set the game&rsquo;s three bands after a trial run, not blind.
            </p>
            <p>
              <strong>3. The learning rate.</strong> All {v.allPages} pages, {fmt(d.steps)}{" "}steps, one constant rate. A smaller rate always ends with more
              Alice, but it has also learned less. The fair comparison is the last column: Alice&rsquo;s loss at the moment recipes first reach{" "}
              {two(slowRow.end.new)}, where the smallest rate ends.
            </p>
            <table className={TABLE}>
              <thead>
                <tr className="border-ink/20 border-b">
                  <TH>Rate</TH>
                  <TH>Recipes, end</TH>
                  <TH>Alice, end</TH>
                  <TH>Alice at recipes {two(slowRow.end.new)}</TH>
                  <TH>Steps to get there</TH>
                </tr>
              </thead>
              <tbody>
                {rates.map((r) => (
                  <tr key={r.rate} className={ROW}>
                    <TD bold={r.rate === d.main}>{r.rate}</TD>
                    <TD>{two(r.end.new)}</TD>
                    <TD>{two(r.end.old)}</TD>
                    <TD>{r.matched ? two(r.matched.old) : "not reached"}</TD>
                    <TD>{r.matched ? fmt(Math.round(r.matched.steps / 100) * 100) : "–"}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              In bold, the rate used unless the page says otherwise, chosen by its score on the recipes set aside for choosing. At {topRow.rate} the run is worse on
              both books than before it started. The rates here are constant; part 6 lets one fall, as real fine-tunes usually do.
            </p>
            <p>
              <strong>4. Rehearsal.</strong> With a share &rho; of each batch drawn from Alice, the loop minimises (1 &minus; &rho;) L<sub>new</sub>{" "}+ &rho; L
              <sub>old</sub>. The old text is back in the score. Endings after {fmt(d.steps)}{" "}steps, with the change from no mixing. &ldquo;Luck&rdquo; marks a change
              the {d.seeds} seeds cannot tell from zero:
            </p>
            <table className={TABLE}>
              <thead>
                <tr className="border-ink/20 border-b">
                  <TH>Alice in each batch</TH>
                  <TH>Recipes, end</TH>
                  <TH>Alice, end</TH>
                  <TH>Change, recipes</TH>
                  <TH>Change, Alice</TH>
                </tr>
              </thead>
              <tbody>
                {mixes.map((m) => (
                  <tr key={`${m.share}-${m.oldPages ?? 0}`} className={ROW}>
                    <td className="py-1 pr-1.5 align-top">
                      {m.share ? pct(m.share) : "none"}
                      {m.oldPages ? <span className="text-ink-faint block">from {m.oldPages} pages only</span> : null}
                    </td>
                    <TD>{two(m.new)}</TD>
                    <TD>{two(m.old)}</TD>
                    <TD>{m.share ? <Change x={m.dNew} /> : "–"}</TD>
                    <TD>{m.share ? <Change x={m.dOld} /> : "–"}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Even {few.oldPages} pages of Alice, repeated, kept most of the benefit: {two(few.old)} against {two(quarter.old)} with all of it. But recipes then ended{" "}
              {two(few.dNew.mean)} worse than with no mixing, {luck(few.dNew)}. At a quarter with all of Alice, {mixWorse} of the {d.seeds} runs were slightly worse on
              recipes: no clear cost, which is not proof of none. On only {SMALL}{" "}
              pages of recipes, mixing helped the new skill too: with half the batch from Alice, recipes ended at{" "}
              {two(smallMixes.find((m) => m.share === 0.5)!.new)} instead of {two(smallMixes[0].new)}, which fits a model with less chance to memorise those pages. The loss hides one price: write freely, and of the words
              only one of the books uses, {pct(styleShare(d.writing.mix).at(-1)!)} are the recipes&rsquo; at a quarter share, against{" "}
              {pct(styleShare(d.writing.warm).at(-1)!)} with none. If the new style must win every time, watch for that.
            </p>
            <p>
              <strong>5. Three ways to one score.</strong> The game&rsquo;s last mission stops each run when recipes reach the same loss (about{" "}
              {two(v.reach.level)}, the highest of the three endings, seed by seed; between scored steps, read off the straight line). They stop on the reported recipes, not on the choosing set, which is fair for comparing three
              runs but no way to pick one to ship. Alice then stands at{" "}
              {two(reach.same.old)} with no change, {two(reach.slow.old)} at a rate of {v.slowRate}, {two(reach.mix.old)} with a quarter Alice. Mixing beat the
              smaller rate by {withRange(v.reach.by.find((b) => b.id === "slow")?.d ?? v.reach.by[0].d)}, and no change by{" "}
              {withRange(v.reach.by.find((b) => b.id === "same")?.d ?? v.reach.by[0].d)}. Both changes together, run to the end, gave recipes {two(v.reach.both.new)} and Alice{" "}
              {two(v.reach.both.old)}.
            </p>
            <p>
              <strong>6. A head start, in steps.</strong> The tuned model had already had {fmt(d.model.pre.steps)} steps on Alice. So we also gave the model from nothing{" "}
              {fmt(2 * d.steps)} steps, the same total, and ran each with chapter 1&rsquo;s cut in the rate for the last{" "}
              {fmt(d.model.pre.steps - d.model.pre.decayAt)}. All {v.allPages} pages, loss on unseen recipes:
            </p>
            <table className={TABLE}>
              <thead>
                <tr className="border-ink/20 border-b">
                  <TH>Rate</TH>
                  <TH>From Alice, {fmt(d.steps)}</TH>
                  <TH>From nothing, {fmt(d.steps)}</TH>
                  <TH>From nothing, {fmt(2 * d.steps)}</TH>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["constant", equal.constant],
                    ["cut at the end", equal.drop],
                  ] as const
                ).map(([name, e]) => (
                  <tr key={name} className={ROW}>
                    <td className="py-1 pr-1.5 align-top">{name}</td>
                    <TD>{e.warm.toFixed(3)}</TD>
                    <TD>{e.cold.toFixed(3)}</TD>
                    <TD>{e.long.toFixed(3)}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              For the same number of steps on recipes, the trained start leads: by {withRange(equal.constant.lead)}, and with the cut by {withRange(equal.drop.lead)}. For
              the same total, the gaps are {Math.abs(equal.constant.leadLong.mean).toFixed(3)} and {Math.abs(equal.drop.leadLong.mean).toFixed(3)}, {equal.constant.leadLong.real === equal.drop.leadLong.real ? `both ${luck(equal.drop.leadLong)}` : `${luck(equal.constant.leadLong)} and ${luck(equal.drop.leadLong)}`}. On 16 pages the longer run from nothing scored {two(equal.sixteen.long)}, still behind {two(equal.sixteen.warm)}. With
              plenty of text, a trained start mostly saves steps. With little, it gets you somewhere the text alone does not.
            </p>
            <p>
              <strong>7. Luck.</strong>{" "}A seed fixes the random starting weights, the order of the text and which pages a small slice is cut from. Every
              difference is taken seed by seed, and we call it beyond luck only if its 95% interval (Student&rsquo;s t, {d.seeds} seeds) leaves out zero and every seed
              agrees. That covers the luck of the dice. It does not cover the choice of books or of model, which is what the next fold is for.
            </p>
          </div>
        </Fold>

        <Fold title="Does it hold for another pair, or a better model?" note="The books swapped, and chapter 11's transformer.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>Swapped:</strong> the same model learned recipes first, then Alice, at the same rate. On {SMALL} pages the warm start led by{" "}
              {withRange(swapSmall.lead)}; on all of Alice&rsquo;s training text by {withRange(swapAll.lead)}. Its recipe loss went from{" "}
              {two(swapAll.oldStart)} to {two(swapAll.oldEnd)}: it forgot recipes just as it had forgotten Alice.
            </p>
            <p>
              <strong>Chapter 11&rsquo;s transformer</strong> ({fmt(g.params)} weights, reading {g.T} letters back, trained with Adam) was put through the same
              fine-tune, but a shorter one: {fmt(g.tune.steps)} steps at {g.tune.mixRate}, {g.seeds} seeds. On {SMALL} pages the warm start led by {withRange(gptSmall.lead)}; on all{" "}
              {v.allPages} by {withRange(gptAll.lead)}. Alice went from {two(gptAll.oldStart)} to {two(gptAll.oldEnd)}. A quarter Alice in each batch brought that
              ending down by {withRange(gptOld)}, and recipes ended {two(Math.abs(gptNew.mean))} {gptNew.mean < 0 ? "better" : "worse"}
              {gptNew.real ? "" : `, within luck though all ${gptWorse} runs leaned that way`}. The model from nothing had only those {fmt(g.tune.steps)} steps, so its gap says
              little about longer runs.
            </p>
            <p>
              What carries over to a real language model? Not the sizes. That tuning can cost old skills has been measured there too: InstructGPT slipped on some
              public tests while being tuned, and mixing pretraining text back in greatly reduced it. What this page cannot tell you is how much your model
              will lose, or on what. That is why the checklist starts with three sets.
            </p>
          </div>
        </Fold>

        <Fold title="Tuning a real language model: five more checks" note="Common practice, not tested here except where a chapter is named.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <strong>Beat the prompt first.</strong>{" "}Score the untuned model with your best prompt on the same examples (chapter 14). If tuning does not beat that, do
              not ship it.
            </li>
            <li>
              <strong>Bring enough examples.</strong>{" "}A pass rate of 80% on 100 examples is only good to about {wobble(100)} points either way; on 400, about{" "}
              {wobble(400)}. Score both models on the same examples and count where they differ.
            </li>
            <li>
              <strong>Look for copies.</strong>{" "}An example in both training and test makes the test too easy. Search for near copies as well as exact ones, and split by
              customer or document, not by line. We split whole recipes.
            </li>
            <li>
              <strong>Let the rate fall.</strong>{" "}Most training tools lower it during the run (chapter 7). Ours stayed constant to keep the comparisons plain; part 6 of the
              maths shows what a cut did.
            </li>
            <li>
              <strong>Expect a smaller rate than in pretraining.</strong>{" "}Our best tuning rate, {d.main}, is the one chapter 1 trained with. That is not usual: BERT was
              pretrained at 0.0001 and tuned at 0.00002 to 0.00005.
            </li>
          </ul>
        </Fold>

        <Fold title="Run it yourself" note="The same two books and the same model in NumPy, under a minute on one CPU core.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It downloads both books, trains chapter 1&rsquo;s model on Alice, then prints both losses for three runs: from Alice, from nothing, and from Alice with a quarter
              Alice mixed in. Try <code className="font-data">--pages 4</code> and watch the recipes line turn round.{" "}
              <a href="/code/fine-tuning.py" download className="underline underline-offset-2">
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
              Each step reads {d.model.batch} letters. How many passes (epochs) do {fmt(d.steps)} steps make over {SMALL} pages, and over all{" "}
              {fmt(T.cook.train)} characters? At a rate of {d.main}, which run would you worry about?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                {fmt(d.steps)} &times; {d.model.batch} = {fmt(d.steps * d.model.batch)} letters read. Over {fmt(SMALL * d.page)} characters that is{" "}
                {Math.round(passes(SMALL * d.page))} passes; over {fmt(T.cook.train)}, {passes(T.cook.train).toFixed(1)}. The first: it ended at{" "}
                {two(v.small.endNew)} on unseen recipes, worse than the {two(v.untouched)} it started from. The second ended at {two(warmEnd.new)}, and its last{" "}
                {fmt(d.steps - 15000)} steps moved that by {two(Math.abs(lastLeg.mean))}, {luck(lastLeg)}. Passes alone do not decide it: at a rate of {v.slowRate} the same{" "}
                {Math.round(passes(SMALL * d.page))} passes ended at {two(v.small.gentleEnd)}, better than the start.
              </details>
            </li>
            <li>
              With a quarter of each batch from Alice, Alice&rsquo;s loss ended at {two(quarter.old)}. It started at {two(v.aliceStart)}, and a model that never
              read Alice ends at {two(v.lost.never)}. What share of the Alice training was lost, and how does that compare with no mixing?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>({two(quarter.old)} &minus; {two(v.aliceStart)}) &divide; (
                {two(v.lost.never)} &minus; {two(v.aliceStart)}) is about {pct(mixLost)}, against {pct(v.lost.mean)}. The change in
                recipes ({two(quarter.dNew.mean)}) was {luck(quarter.dNew)}. At a half share recipes ended {two(half.dNew.mean)} worse,{" "}
                {luck(half.dNew)}, with Alice at {two(half.old)}: where to stop depends on what the old skill is worth to you.
              </details>
            </li>
            <li>
              You cut the learning rate by ten, run the same number of steps, and the old skill holds up much better. A colleague calls it solved. What else must
              you look at?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                The new skill, because a run that learned less also forgets less. Here, at {rates[1].rate} against {d.main}, Alice ended at{" "}
                {two(rates.find((r) => r.rate === v.slowRate)!.end.old)} against {two(mainRow.end.old)}, but recipes at{" "}
                {two(rates.find((r) => r.rate === v.slowRate)!.end.new)} against {two(mainRow.end.new)}. Compare them at the same new score: then the gap in Alice
                is {two(reach.same.old - reach.slow.old)}. Still real, but smaller than the {two(mainRow.end.old - rates.find((r) => r.rate === v.slowRate)!.end.old)} it
                looked like, and it took {fmt(Math.round(reach.slow.steps / 100) * 100)} steps instead of {fmt(Math.round(reach.same.steps / 100) * 100)}.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="Three papers, and what to look for in each.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <a href="https://arxiv.org/abs/1801.06146" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                Howard &amp; Ruder, Universal Language Model Fine-tuning
              </a>
              : an early, careful recipe for fine-tuning a language model. Look for its three ways to forget less: a different rate for each layer, a rate that rises
              then falls, and unfreezing layers one at a time.
            </li>
            <li>
              <a href="https://arxiv.org/abs/2203.02155" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                Ouyang et al., InstructGPT
              </a>
              : rehearsal in a real chat model. Look for &ldquo;PPO-ptx&rdquo; and the phrase &ldquo;alignment tax&rdquo;, their name for what tuning cost on
              other tests.
            </li>
            <li>
              <a href="https://arxiv.org/abs/2308.08747" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                Luo et al., An Empirical Study of Catastrophic Forgetting in Large Language Models
              </a>
              : models of 1 to 7 billion weights tuned on one set of instructions after another. They report that forgetting &ldquo;is generally
              observed&rdquo; across those sizes.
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
