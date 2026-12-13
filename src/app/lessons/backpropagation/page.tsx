import { readFileSync } from "node:fs";
import path from "node:path";
import { FollowTheBlame } from "@/components/games/FollowTheBlame";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { BackpropReel } from "@/components/machines/BackpropReel";
import type { CheckBeat } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { videoFor } from "@/lib/videos";
import type { GradData } from "@/lib/game/whoToBlame";

const lesson = getLesson("backpropagation")!;
const video = videoFor("backpropagation")!;

export const metadata = lessonMetadata(lesson);

type BlameData = {
  model: { context: number; embed: number; hidden: number; params: number; batch: number; alphabet: number };
  loss: number;
  slowForwardPasses: number;
  step: number;
  agreement: {
    maxAbsDifference: number;
    medianRelativeError: number;
    worstRelativeError: number;
    comparedKnobs: number;
  };
  zeroBlame: { knobs: number; embeddingKnobs: number; absentCharacters: string; absentCount: number };
};

const fmt = (n: number) => n.toLocaleString("en-GB");
const data = readGameData<BlameData>("blame.json");
const grads = readGameData<GradData>("gradnorms.json");
const ratios = (kind: string) =>
  grads.runs.filter((r) => r.kind === kind).flatMap((r) => r.norms.map((g, i) => (100 * g) / r.weights[i]));
const pctOf = (p: number) => (p >= 100 ? `${fmt(Math.round(p / 100) * 100)}%` : p >= 1 ? `${Math.round(p)}%` : `${p.toFixed(1)}%`);
const scale = {
  vanishing: pctOf(Math.max(...ratios("vanishing"))),
  healthyLow: pctOf(Math.min(...ratios("healthy"))),
  healthyHigh: pctOf(Math.max(...ratios("healthy"))),
  exploding: pctOf(Math.min(...ratios("exploding"))),
};
const code = readFileSync(path.join(process.cwd(), "public", "code", "backpropagation.py"), "utf8");
const m = data.model;
const a = data.agreement;
const z = data.zeroBlame;

const SOURCES: Source[] = [
  {
    title: "micrograd",
    publisher: "Andrej Karpathy",
    url: "https://github.com/karpathy/micrograd",
    used: "The engine this chapter is built on: values that remember how they were made, and a backward pass of local rules. The reel's neuron is the worked example from his lecture.",
  },
  {
    title: "Learning representations by back-propagating errors",
    publisher: "Rumelhart, Hinton & Williams, Nature (1986)",
    url: "https://www.nature.com/articles/323533a0",
    used: "The paper that made backpropagation the standard way to train neural networks.",
  },
  {
    title: "Alice's Adventures in Wonderland",
    publisher: "Lewis Carroll, via Project Gutenberg",
    url: "https://www.gutenberg.org/ebooks/11",
    used: `One batch of ${m.batch} places, for the measurement in the maths: backpropagation against nudging every one of ${fmt(m.params)} knobs.`,
    licence: "Public domain",
  },
  {
    title: "Delving Deep into Rectifiers",
    publisher: "He, Zhang, Ren & Sun (2015)",
    url: "https://arxiv.org/abs/1502.01852",
    used: "The starting scale for weights in a ReLU network. The game's deep network is started at this scale, at half of it, and at double it.",
  },
  {
    title: "Scaling Laws for Neural Language Models",
    publisher: "Kaplan et al. (2020)",
    url: "https://arxiv.org/abs/2001.08361",
    used: "The standard accounting of training cost: about 2 operations per knob per token forward, and about twice that backward.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "choice",
    prompt: "y = a × b + c, with a = 2, b = 4, c = 1. Which knob, nudged up a little, moves y the most, and which way?",
    options: [
      "a, and y goes up: its blame is b, which is 4",
      "b, and y goes up: it is the biggest knob",
      "c, and y goes up: it is added straight on",
    ],
    answer: 0,
    because:
      "a's blame is b's value, 4. b's blame is a's value, 2. c is added, so its blame is 1. a carries the most, neither the biggest knob nor the smallest, and its blame is positive, so turning it up raises y.",
  },
  {
    kind: "sort",
    prompt: "What do you see on the dashboard? File each reading under what it means.",
    buckets: [
      { id: "vanishing", label: "Vanishing", hint: "too little blame" },
      { id: "exploding", label: "Exploding", hint: "too much blame" },
      { id: "bug", label: "A bug", hint: "in your code" },
    ],
    items: [
      { id: "flat", text: "Every layer's blame is 0.001% of its weights, and the loss has not moved in 300 steps", bucket: "vanishing" },
      { id: "start", text: "Weights started tiny; the loss sits at exactly guessing blind", bucket: "vanishing" },
      { id: "nan", text: "Blame is 10,000 times the weights, then the loss reads NaN", bucket: "exploding" },
      { id: "spike", text: "The logged gradient size spikes, then the loss jumps to hundreds", bucket: "exploding" },
      { id: "zero", text: "Blame on step 2 equals step 1's plus step 2's", bucket: "bug" },
      { id: "check", text: "In float64, your new operation's blame disagrees with nudging it", bucket: "bug" },
    ],
    because:
      "Vanishing is blame too small to move anything: tiny ratios and a loss that will not move. Exploding is blame so big one step throws the weights away: huge ratios, spikes, NaN. Blame that carries over between steps is a forgotten zero_grad, and a float64 gradient check that disagrees means the backward rule was written wrong.",
  },
];

export default function BackpropagationLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you try it",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Who gets the <span className="text-pink-text">blame</span>?
          </h1>
          <p className="text-ink-soft text-[0.9375rem] leading-snug">
            Training nudges every knob to make the loss smaller. To know which
            way, each knob needs one number: if it moved a little, how much
            would the output move? That is its <strong>blame</strong> (its{" "}
            <em>gradient</em>). Backpropagation finds every one in a single
            pass, backwards.
          </p>
          <BackpropReel />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      node: <FollowTheBlame grads={grads} />,
    },
  ];

  const tail = (
    <>
      <section aria-labelledby="blame-rules" className="plate prose-measure mb-4 space-y-3 p-4 sm:p-5">
        <h2 id="blame-rules" className="display-md">
          The rules of blame
        </h2>
        <p className="text-[0.9375rem] leading-snug">
          <strong>Why backwards:</strong>{" "}on chapter 1&rsquo;s model, finding every
          knob&rsquo;s blame the slow way took {fmt(data.slowForwardPasses)} forward
          passes. One backward pass found the same numbers.
        </p>
        <ul className="space-y-2 text-[0.9375rem] leading-snug">
          <li><strong>Add:</strong> passes blame through unchanged, to every input.</li>
          <li><strong>Multiply:</strong> each input gets the other one&rsquo;s value times the blame. A 0 beside a knob means it gets none.</li>
          <li><strong>Used twice:</strong> the blames add up. Blame is not a share of a pot: it can be bigger than 1.</li>
          <li><strong>The squash:</strong> lets less through the flatter it is. At its flat ends, almost nothing gets through.</li>
          <li><strong>Which way:</strong> positive blame means turning the knob up raises the loss, so training turns each knob a little against its blame.</li>
        </ul>
      </section>

      <div data-section="deeper" className="space-y-4">
        <Fold title="At work: when a run stops learning" note="Print every layer's blame, then read it with this list.">
          <div className="prose-measure space-y-3">
        <pre className="bg-paper-sunk border-ink/15 overflow-x-auto rounded-[2px] border p-2.5 text-[0.75rem] leading-snug"><code className="font-data">{`for name, p in model.named_parameters():
    if p.grad is None:
        print(name, "NO GRAD")  # the loss never reaches it
    else:
        print(name, (p.grad.norm() / p.norm()).item())`}</code></pre>
        <ol className="list-decimal space-y-1.5 pl-5 text-[0.9375rem] leading-snug">
          <li><strong>NO GRAD</strong>: that layer is cut off from the loss (detached, frozen, or never used). The most common silent bug of the lot.</li>
          <li><strong>Tiny on every layer, loss stuck</strong> (<em>vanishing</em>): weights started too small, or squashing functions stuck flat. Fix the starting scale.</li>
          <li><strong>Huge, loss jumping or NaN</strong> (<em>exploding</em>): weights started too large, or a learning rate too high. Fix the scale, and clip: <span className="font-data">torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)</span> returns the total size before clipping. Log it every step and watch for spikes.</li>
          <li><strong>Blame carried over</strong>: blame adds, so zero it once per optimizer step (<span className="font-data">optimizer.zero_grad()</span>). Skipping it on purpose, to sum several small batches before one step, is <em>gradient accumulation</em>.</li>
        </ol>
          </div>
        </Fold>
        <Fold title="The maths, step by step" note="The chain rule, run backwards, and a measurement on a real model.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. Blame is a derivative.</strong> The blame on a knob{" "}
              <span className="font-data">w</span> is{" "}
              <span className="font-data">∂out/∂w</span>: the change in the
              output per unit change in <span className="font-data">w</span>,
              for a small enough nudge. A nudge of{" "}
              <span className="font-data">h</span> moves the output by about{" "}
              <span className="font-data">h × ∂out/∂w</span>. The arrows in
              the game are exactly this, worked out backwards.
            </p>
            <p>
              <strong>2. Every box knows its own slope.</strong> Each operation
              has a <em>local derivative</em>: for{" "}
              <span className="font-data">c = a + b</span>, ∂c/∂a = 1; for{" "}
              <span className="font-data">c = a·b</span>, ∂c/∂a = b; for{" "}
              <span className="font-data">c = tanh(a)</span>, ∂c/∂a = 1 − c².
              Those are three of the rules, written as maths; the fourth,
              used twice, is step 4.
            </p>
            <p>
              <strong>3. The chain rule joins them.</strong> If{" "}
              <span className="font-data">w</span> affects the output only
              through <span className="font-data">c</span>, then{" "}
              <span className="font-data">∂out/∂w = ∂out/∂c × ∂c/∂w</span>:
              the blame arriving at <span className="font-data">c</span>,
              times the local slope. Backpropagation is this, applied from the
              output back, so each box is visited once.
            </p>
            <p>
              <strong>4. Many paths add.</strong> If{" "}
              <span className="font-data">w</span> reaches the output by
              several paths, its blame is the sum over the paths (the{" "}
              <em>multivariable chain rule</em>). That is why code writes{" "}
              <span className="font-data">grad +=</span>, never{" "}
              <span className="font-data">grad =</span>, and why the blame must
              be set to zero once per optimizer step.
            </p>
            <p>
              <strong>5. Why it matters: cost.</strong>{" "}The slow way to find
              every blame is to nudge each knob up and down and re-run the
              model: two forward passes per knob, nudging it up and down. One
              backward pass covers every knob at once, at about twice the cost
              of a forward pass (the standard accounting, from Kaplan et al.
              2020). We measured the agreement on chapter 1&rsquo;s model shape ({fmt(m.params)}{" "}
              knobs, one batch of {m.batch} places in the book): the slow way
              took {fmt(data.slowForwardPasses)} forward passes; backpropagation
              took one forward and one backward. Over the{" "}
              {fmt(a.comparedKnobs)} knobs with blame to compare, the two
              differed by a median of{" "}
              {(a.medianRelativeError * 1e9).toFixed(1)} billionths and at worst{" "}
              {(a.worstRelativeError * 1e6).toFixed(1)} millionths of their size:
              the same numbers, up to the rounding of the slow method.
            </p>
            <p>
              <strong>6. Zero blame is information.</strong> {fmt(z.knobs)}{" "}
              knobs got exactly zero blame, all in the embedding table: the
              rows for the {z.absentCount} characters (
              <span className="font-data">{z.absentCharacters.split("").join(" ")}</span>) the
              model never read in that batch: none of them was among the five
              characters before any of the {m.batch} places. A knob that took
              no part in the answer cannot be blamed for it. Plain gradient
              descent leaves it alone this step; optimisers such as AdamW
              still move it a little, through momentum and weight decay.
            </p>
            <p>
              <strong>7. Vanishing and exploding.</strong> Going back through{" "}
              <span className="font-data">k</span> layers multiplies{" "}
              <span className="font-data">k</span>{" "}local slopes together. A
              saturated tanh has a slope near 0, and ten slopes of 0.5 give
              0.5¹⁰ ≈ 0.001: the first layers barely learn. Ten slopes of 2
              give 2¹⁰ = 1,024: the nudges blow up. Careful starting values
              (chapter 1&rsquo;s initialisation), normalisation layers and
              shortcut connections are how modern networks keep the product
              near 1. The game&rsquo;s last round shows a different cause: a
              wrong starting scale, which makes the blame too small or too big
              on every layer at once. That network, started at half, exactly
              and double the scale He et al. (2015) worked out for ReLU layers,
              had blame at most {scale.vanishing} of the weights,{" "}
              {scale.healthyLow} to {scale.healthyHigh}, and at least{" "}
              {scale.exploding}. Those numbers belong to that network; compare
              your own runs against one that trains. Chapter 3 builds the layers that make
              this real.
            </p>
            <p>
              <strong>8. Checking your own backward pass.</strong> Engineers
              writing a new operation compare its blame with the slow way on a
              few knobs, exactly as the measurement above did. This is a{" "}
              <em>gradient check</em>, and{" "}
              <span className="font-data">torch.autograd.gradcheck</span>{" "}does
              it for you. Give it float64 inputs: in float32 the slow way&rsquo;s
              rounding alone can fail the check.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="A micrograd-style engine in plain Python. No libraries.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It prints the reel&rsquo;s neuron, the nudge check, a value used
              twice, and two training steps that forget to zero the blame. Then
              add a <span className="font-data">__pow__</span> or{" "}
              <span className="font-data">exp</span> operation with its own
              local rule (wrap plain numbers in <span className="font-data">Value</span>{" "}
              first), and check it with a nudge.{" "}
              <a href="/code/backpropagation.py" download className="underline underline-offset-2">
                Download the script
              </a>
              .
            </p>
            <pre className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
          </div>
        </Fold>

        <Fold title="Exercises" note="Five, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <span className="font-data">y = a·b</span> with a = 3, b = −4.
              What is the blame on a, and on b?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Each gets the other&rsquo;s value: a gets −4, b gets 3.
              </details>
            </li>
            <li>
              <span className="font-data">y = a·a</span> with a = 5. What is
              the blame on a?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                a is used twice, and each use gets the other&rsquo;s value, 5.
                They add: 10. That matches the calculus, d(a²)/da = 2a = 10.
              </details>
            </li>
            <li>
              <span className="font-data">y = tanh(x)</span> and y = 0.9. How
              much of the blame reaches x?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                1 − 0.9² = 0.19. At y = 0.99 it would be 0.0199: the flatter
                the tanh, the less gets through.
              </details>
            </li>
            <li>
              A model has a billion knobs. How many forward passes would the
              slow way need for one set of blames, nudging each knob up and
              down?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Two billion. Backpropagation needs one forward and one
                backward, which is why training large models is possible at
                all.
              </details>
            </li>
            <li>
              You train two steps, on inputs 2 and then 3, through{" "}
              <span className="font-data">y = w · x</span>, and never zero
              the blame. What is w&rsquo;s blame on step 2?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                5, when it should be 3: step 1&rsquo;s blame of 2 is still
                there and step 2&rsquo;s is added on top. The script prints
                exactly this. Step 2 is pushed by both inputs, which is a bug
                unless you meant it (gradient accumulation).
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note={video.why}>
          <div className="space-y-4">
            <VideoPanel video={video} />
            <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
              <li>
                <a href="https://www.youtube.com/watch?v=q8SA3rM6ckI" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  Karpathy, Becoming a Backprop Ninja
                </a>
                : the backward pass of a real network written out by hand,
                layer by layer.
              </li>
              <li>
                <a href="https://www.youtube.com/watch?v=Ilg3gGewQ5U" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  3Blue1Brown, Backpropagation, intuitively
                </a>
                : the picture before the maths.
              </li>
              <li>
                <a href="https://www.youtube.com/watch?v=tIeHLnjs5U8" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  3Blue1Brown, Backpropagation calculus
                </a>
                : the chain rule, drawn.
              </li>
              <li>
                <a href="https://www.nature.com/articles/323533a0" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  Rumelhart, Hinton &amp; Williams (1986)
                </a>
                : the original paper. Four pages.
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
