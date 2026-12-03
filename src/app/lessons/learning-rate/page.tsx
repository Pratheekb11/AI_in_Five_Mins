import { SetThePace } from "@/components/games/SetThePace";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import type { CheckBeat } from "@/lib/check";
import { chanceOf, chanceOfSetting, type ScheduleData, settingOf } from "@/lib/game/setThePace";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("learning-rate")!;

export const metadata = lessonMetadata(lesson);

const data = readGameData<ScheduleData>("schedule.json");
const fmt = (n: number) => n.toLocaleString("en-GB");
const pct = (id: string) => `${chanceOfSetting(settingOf(data, id)).toFixed(1)}%`;
const { batch, big, steps, letters, seeds } = data.model;
const bigSteps = settingOf(data, "sgd-b128-0.1").steps;
const alphabet = Math.round(Math.exp(data.blind));
/* The cosine from 0.01 to a tenth averages halfway between its ends. */
const avgRate = ((0.01 * (1 + 0.1)) / 2).toFixed(4);
const seedChances = settingOf(data, "adam-0.003").perSeed.map((l) => chanceOf(l!));
const spread = [Math.min(...seedChances), Math.max(...seedChances)].map((c) => c.toFixed(1));

const SOURCES: Source[] = [
  {
    title: "Alice's Adventures in Wonderland",
    publisher: "Lewis Carroll, via Project Gutenberg",
    url: "https://www.gutenberg.org/ebooks/11",
    used: `Chapter 1's model trained on the first ${fmt(data.corpus.train)} letters and scored on the last ${fmt(data.corpus.heldOut)}, which it never trains on.`,
    licence: "Public domain",
  },
  {
    title: "Adam: A Method for Stochastic Optimization",
    publisher: "Kingma & Ba (ICLR 2015)",
    url: "https://arxiv.org/abs/1412.6980",
    used: "The optimiser in missions 2 and 3, with the paper's own settings for its running averages.",
  },
  {
    title: "Accurate, Large Minibatch SGD: Training ImageNet in 1 Hour",
    publisher: "Goyal et al. (2017)",
    url: "https://arxiv.org/abs/1706.02677",
    used: "The linear scaling rule: multiply the batch, multiply the learning rate. And warmup, which they needed to make it hold at very large batches.",
  },
  {
    title: "An Empirical Model of Large-Batch Training",
    publisher: "McCandlish, Kaplan, Amodei et al. (2018)",
    url: "https://arxiv.org/abs/1812.06162",
    used: "The critical batch size: past it, a bigger batch stops saving steps, so the linear scaling rule runs out.",
  },
  {
    title: "SGDR: Stochastic Gradient Descent with Warm Restarts",
    publisher: "Loshchilov & Hutter (ICLR 2017)",
    url: "https://arxiv.org/abs/1608.03983",
    used: "The cosine curve the shrinking schedule follows.",
  },
  {
    title: "torch/optim/adam.py",
    publisher: "PyTorch",
    url: "https://github.com/pytorch/pytorch/blob/main/torch/optim/adam.py",
    used: "PyTorch's default learning rate for Adam, 0.001.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "What should happen to the learning rate?",
    buckets: [
      { id: "up", label: "Raise it", hint: "bigger nudges" },
      { id: "down", label: "Lower it", hint: "smaller nudges" },
    ],
    items: [
      { id: "batch", text: "With plain SGD, you make the batch four times bigger", bucket: "up" },
      { id: "adam", text: "You switch from plain SGD to Adam", bucket: "down" },
      { id: "end", text: "Training is nearly over", bucket: "down" },
      { id: "spike", text: "The loss jumps up and never comes back", bucket: "down" },
    ],
    because: `With plain SGD, four times the batch wanted four to eight times the rate: ${pct("sgd-b128-0.1")} at the old 0.1, ${pct("sgd-b128-0.4")} at 0.4. Adam given plain SGD's 0.1 fell to almost nothing (${pct("adam-0.1")}), worse than blind guessing. And letting the rate fall to a tenth by the end scored ${pct("adam-0.01-cos0.1")}, against ${pct("adam-0.003")} for Adam's best fixed rate.`,
  },
  {
    kind: "choice",
    prompt: "With plain SGD, a colleague makes the batch four times bigger and runs a quarter of the steps. It does worse. What do you try first?",
    options: ["Raise the learning rate to match", "Lower the learning rate to be safe", "Train it on less of the text"],
    answer: 0,
    because: `The same number of letters in fewer, bigger steps needs bigger nudges. Here, ${big} letters a step at the old rate of 0.1 scored ${pct("sgd-b128-0.1")}; at 0.4 it caught up with the small batch (${pct("sgd-b128-0.4")} against ${pct("sgd-b32-0.1")}) in a quarter of the steps.`,
  },
];

export default function LearningRateLesson() {
  const beats: Beat[] = [
    {
      id: "hook",
      cta: "Now you set it",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Same model, same text, <span className="text-pink-text">different nudges</span>
          </h1>
          <p className="text-ink-soft text-[0.9375rem] leading-snug">
            Training nudges every knob a little against its blame, over and
            over. How big each nudge is, the <strong>learning rate</strong>,
            decides whether the model crawls, settles, or flies off. In chapter
            1 it was a slider from tiny to giant; here it is the real number.
          </p>
          <p className="text-ink-soft text-[0.9375rem] leading-snug">
            The right size depends on three things: how many examples each
            nudge averages over (the <strong>batch</strong>), the rule that turns
            blame into nudges (the <strong>optimiser</strong>: plain SGD, as in
            chapter 1, or Adam), and how far into training you are (the{" "}
            <strong>schedule</strong>).
          </p>
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <SetThePace data={data} />,
    },
  ];

  const tail = (
    <>
      <section aria-labelledby="lr-rules" className="plate prose-measure mb-4 space-y-3 p-4 sm:p-5">
        <h2 id="lr-rules" className="display-md">
          Where to start, on Monday
        </h2>
        <ul className="space-y-2 text-[0.9375rem] leading-snug">
          <li><strong>Start from the optimiser&rsquo;s default.</strong> PyTorch&rsquo;s Adam ships with 0.001. Our model&rsquo;s best fixed rate was 0.003 ({pct("adam-0.003")}), right beside it. Chapter 1&rsquo;s plain SGD rate, 0.1, left Adam at almost nothing ({pct("adam-0.1")}): worse than blind guessing ({chanceOf(data.blind).toFixed(1)}%).</li>
          <li><strong>Try a few rates, three times apart.</strong> On the Adam slider, 0.001 and 0.01 both ended below 0.003 ({pct("adam-0.001")} and {pct("adam-0.01")}). The good range is narrow, and the only way to find it is to measure.</li>
          <li><strong>With plain SGD, change the batch, change the rate.</strong> {big} letters a step for {fmt(bigSteps)} steps reads the same {fmt(letters)} letters as {batch} a step for {fmt(steps)}. At the old 0.1 it scored {pct("sgd-b128-0.1")}; at 0.4 and 0.8, {pct("sgd-b128-0.4")} and {pct("sgd-b128-0.8")}, level with the small batch&rsquo;s {pct("sgd-b32-0.1")}; at 1.6 it overshot ({pct("sgd-b128-1.6")}). On a GPU the {big} letters of one step are read at once, so a quarter of the steps is the point. The rule has a limit: past a certain batch size, a bigger one stops buying fewer steps.</li>
          <li><strong>Let it fall.</strong> Adam started at 0.01 and falling to a tenth by the end scored {pct("adam-0.01-cos0.1")}; falling to zero, {pct("adam-0.01-cos0")}. Adam&rsquo;s best fixed rate, 0.003, scored {pct("adam-0.003")}. Part of that is a smaller average nudge (the curve to a tenth averages {avgRate}), but no fixed rate on the Adam slider matched it.</li>
        </ul>
        <p className="text-[0.9375rem] leading-snug">
          Pick the rate for this optimiser and this batch, then let it fall.
        </p>
      </section>
      <div data-section="deeper" className="space-y-4">
        <Fold title="At work: the usual setup, in code" note="Adam, a few rates, then a cosine fall.">
          <div className="prose-measure space-y-3">
        <pre className="bg-paper-sunk border-ink/15 overflow-x-auto rounded-[2px] border p-2.5 text-[0.75rem] leading-snug"><code className="font-data">{`import torch

# 1. find the best fixed rate: try 3e-4, 1e-3, 3e-3 (1e-3 is the default)
# 2. start a few times higher and let it fall
opt = torch.optim.Adam(model.parameters(), lr=1e-2)
total = 6000
sched = torch.optim.lr_scheduler.CosineAnnealingLR(
    opt, T_max=total, eta_min=1e-3)                     # fall to a tenth

for step in range(total):
    loss = model(next_batch()).loss
    loss.backward()
    opt.step()
    opt.zero_grad()
    sched.step()

# Made the batch 4x bigger? With plain SGD, try 4x the rate.
# The rule was shown for SGD: with Adam, measure a few.`}</code></pre>
          </div>
        </Fold>
        <Fold title="What did not help here: warmup" note="Measured, and left in.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              Warmup starts the rate near zero and climbs to its full size over the
              first few hundred steps. Big models and very big batches often need it:
              Goyal et al. used it to keep the linear scaling rule working at a batch
              of 8,192 images.
            </p>
            <p>
              On this small model it did nothing useful. The falling schedule from
              0.01 scored {pct("adam-0.01-cos0.1")} with no warmup,{" "}
              {pct("adam-0.01-cos0.1-warm100")} with 100 steps of it, and{" "}
              {pct("adam-0.01-cos0.1-warm500")} with 500. Reach for warmup when the
              loss jumps in the first steps, not by habit.
            </p>
          </div>
        </Fold>
        <Fold title="Where the percentages come from" note="Three seeds, one held-back block.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              Every setting was trained {seeds} times from different random starting
              knobs. At the last step each run reads {fmt(data.model.evalPositions)}{" "}
              letters of a block of the book it never trains on and records its
              average loss. The game shows the average of the {seeds}.
            </p>
            <p>
              It prints <em>e</em> to the minus that loss: the typical chance the
              model gave the real next letter. Guessing all {alphabet} characters it
              knows (letters, space and punctuation) equally often gives{" "}
              {chanceOf(data.blind).toFixed(1)}%.
            </p>
            <p>
              A setting at least 97% as good as the best on its slider counts as the best. The
              three seeds of Adam at 0.003 alone spread from {spread[0]}% to {spread[1]}%.
            </p>
          </div>
        </Fold>
        <Check slug={lesson.slug} beats={CHECK} />
      </div>
    </>
  );

  return <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} tail={tail} />;
}
