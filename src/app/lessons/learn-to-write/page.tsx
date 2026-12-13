import { readFileSync } from "node:fs";
import path from "node:path";
import { TrainYourOwn } from "@/components/games/TrainYourOwn";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { LossChart } from "@/components/machines/LossChart";
import { WriteReel } from "@/components/machines/WriteReel";
import type { CheckBeat } from "@/lib/check";
import {
  CHEAT_SHEET,
  dealt,
  finalOf,
  stopStep,
  type WriteData,
} from "@/lib/game/fixTheRun";
import type { GridData } from "@/lib/game/trainYourOwn";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { videoFor } from "@/lib/videos";

const lesson = getLesson("learn-to-write")!;
const video = videoFor("learn-to-write")!;

export const metadata = lessonMetadata(lesson);

const data = readGameData<WriteData>("write.json");
const grid = readGameData<GridData>("write-grid.json");
const code = readFileSync(
  path.join(process.cwd(), "public", "code", "learn-to-write.py"),
  "utf8",
);

/* Every number the copy quotes, read off the shipped runs. */
const runs = dealt(data);
/** The run the cheat sheet draws for a shape: the reel's seed when it has one. */
const shapeRun = (kind: string) =>
  runs.find((r) => r.kind === kind && r.seed === data.reel.seed) ?? runs.find((r) => r.kind === kind)!;
const healthy = runs.find((r) => r.kind === "healthy" && r.seed === data.reel.seed)!;
const [, healthyTrain, healthyNew] = finalOf(healthy);
const blind = data.blind.toFixed(2);
const alphabet = data.corpus.alphabet.length;
const biggest = runs
  .filter((r) => r.kind === "big")
  .reduce((a, b) => (a.learningRate > b.learningRate ? a : b));
/* The big runs climb early, then sit on a plateau instead of going on up. */
const EARLY = 300;
const earlyPeak = Math.max(
  ...biggest.curve.filter(([s]) => s > 0 && s <= EARLY).map(([, , h]) => h),
);
const biggestEnd = finalOf(biggest)[2];
const memo = runs.find((r) => r.kind === "memorise" && r.seed === healthy.seed)!;
const [, memoTrain, memoNew] = finalOf(memo);
const memoStop = stopStep(memo);
const memoBest = memo.curve.find(([s]) => s === memoStop)![2];
const crawl = runs.find((r) => r.kind === "small" && r.seed === healthy.seed)!;
const crawlEnd = finalOf(crawl)[2];
/* The first recorded step where the healthy run was already lower than the
   crawling run ever got. */
const passedAt = healthy.curve.find(([, , h]) => h <= crawlEnd)![0];
/* Characters seen in training, over characters available: passes, or epochs. */
const seen = data.model.batch * data.model.steps;
const epochs = (r: { trainChars: number }) => seen / r.trainChars;
const bits = (nats: number) => nats / Math.LN2;
const fmt = (n: number) => n.toLocaleString("en-GB");
const m = data.model;

const SOURCES: Source[] = [
  {
    title: data.corpus.title,
    publisher: `${data.corpus.author}, via Project Gutenberg`,
    url: data.corpus.url,
    used: `All ${fmt(data.corpus.chars)} characters, lower-cased. The first ${fmt(data.corpus.trainChars)} are practice text; the last ${fmt(data.corpus.heldOutChars)} are never trained on and are the "new text" line.`,
    licence: data.corpus.licence,
  },
  {
    title: "A Neural Probabilistic Language Model",
    publisher: "Bengio, Ducharme, Vincent & Jauvin, JMLR (2003)",
    url: "https://www.jmlr.org/papers/volume3/bengio03a/bengio03a.pdf",
    used: "The model on this page: look each character up as a short list of numbers, pass them through one hidden layer, score every possible next character.",
  },
  {
    title: "makemore",
    publisher: "Andrej Karpathy",
    url: "https://github.com/karpathy/makemore",
    used: "The initialisation used here (a nearly silent output layer, so training starts at guessing blind) and the teaching order.",
  },
  {
    title: "Trainer: TrainingArguments",
    publisher: "Hugging Face Transformers documentation",
    url: "https://huggingface.co/docs/transformers/main_classes/trainer",
    used: "The real-world defaults quoted in the maths: learning rate 5e-5, the AdamW optimiser, a linear learning-rate schedule.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Six training charts, described. What would you do about each one?",
    buckets: [
      { id: "lower", label: "Smaller nudges", hint: "lower the learning rate" },
      { id: "raise", label: "Bigger nudges", hint: "raise the learning rate" },
      { id: "more", label: "More data, or stop earlier", hint: "memorising" },
      { id: "keep", label: "Keep it", hint: "healthy" },
    ],
    items: [
      { id: "jump", text: "Loss jumps above where it started within the first 200 steps", bucket: "lower" },
      { id: "flat", text: "Still high at the end, and the curve has barely bent", bucket: "raise" },
      { id: "rising", text: "Practice loss still falling, new-text loss rising since step 300", bucket: "more" },
      { id: "gap", text: "Practice loss far below new-text loss, and the gap keeps growing", bucket: "more" },
      { id: "knee", text: "Sharp early drop, then a gentle slope, both lines together", bucket: "keep" },
      { id: "jagged", text: "Loss for each batch is jagged, but its average falls steadily", bucket: "keep" },
    ],
    because:
      "Overshooting sends loss above where it started, early: smaller nudges. A curve that has barely bent was given nudges too small to get anywhere. A new-text line that turns up while practice keeps falling is memorising: more data, an earlier stop, or anything that makes memorising harder, like weight decay, dropout or a smaller model. Jagged batch-by-batch loss is noise from sampling 32 places at a time; it only matters if the average climbs.",
  },
  {
    kind: "choice",
    prompt: `After 1,000 steps, a character model with a ${alphabet}-character alphabet reports a loss of ${blind} on new text. What does that tell you?`,
    options: [
      "No better than guessing blind yet",
      `Doing well, since ${blind} is a low loss`,
      "Memorising, since a good loss is near 0",
    ],
    answer: 0,
    because: `An even bet over ${alphabet} characters scores ln ${alphabet} = ${blind} on average. Every run on this page starts exactly there. Still being there after 1,000 steps means nothing has been learned: check the learning rate first.`,
  },
];

export default function LearnToWriteLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you train one",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Watch a model{" "}
            <span className="text-pink-text">learn to write</span>
          </h1>
          <p className="text-ink-soft text-[0.9375rem] leading-snug">
            Trained from nothing on <em>Alice in Wonderland</em>. Its only
            goal: be less surprised by the next letter. That surprise is the{" "}
            <strong>loss</strong>, and the line measures it on text the model
            never trains on.
          </p>
          <WriteReel data={data} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      node: <TrainYourOwn initialData={grid} />,
    },
  ];

  const tail = (
    <>
      <section
        aria-labelledby="cheat-sheet"
        className="plate prose-measure mb-4 space-y-3 p-4 sm:p-5"
      >
        <h2 id="cheat-sheet" className="display-md">
          Your cheat sheet
        </h2>
        <p className="text-ink-soft text-[0.9375rem] leading-snug">
          The bars you watched, drawn over a whole run: loss on{" "}
          <span className="text-blue-text font-semibold">its own pages</span>{" "}
          and on <span className="text-pink-text font-semibold">pages it never saw</span>,
          lower is better. Four real runs, one of each shape.
        </p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {CHEAT_SHEET.map((c) => {
            const run = shapeRun(c.kind);
            return (
              <li key={c.kind} className="text-[0.875rem] leading-snug">
                <LossChart
                  lines={[
                    { id: "own", points: run.curve.map(([st, tr]) => [st, tr]), ink: "blue" },
                    { id: "new", points: run.curve.map(([st, , ho]) => [st, ho]), ink: "pink" },
                  ]}
                  blind={data.blind}
                  steps={data.model.steps}
                  height={110}
                  label={`${c.shape}: a real run ending at ${finalOf(run)[1]} on its own pages and ${finalOf(run)[2]} on pages it never saw.`}
                />
                <strong>{c.shape}.</strong> {c.fix}
              </li>
            );
          })}
        </ul>
        <p className="text-ink-faint text-[0.75rem]">Dashed line: guessing every letter blind.</p>
        <p className="label text-ink-faint pt-1">The same words a dashboard uses</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[0.875rem] leading-snug">
          <dt className="font-semibold">practice text</dt>
          <dd>training set; its line is the training loss</dd>
          <dt className="font-semibold">new text</dt>
          <dd>validation (or held-out) set; its line is the validation loss</dd>
          <dt className="font-semibold">nudge size</dt>
          <dd>learning rate</dd>
          <dt className="font-semibold">one step</dt>
          <dd>one nudge of every knob (every <em>parameter</em>), from one batch of examples</dd>
          <dt className="font-semibold">one pass</dt>
          <dd>an <em>epoch</em>: the model has seen its whole training set once</dd>
        </dl>
      </section>

      <div data-section="deeper" className="space-y-4">
        <Fold
          title="The maths, step by step"
          note="The real theory, one idea at a time. No step is skipped."
        >
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. The model is a function with knobs.</strong> It reads
              the last {m.context} characters. Each one is looked up as a list
              of {m.embed} numbers (an <em>embedding</em>), the {m.context * m.embed}{" "}
              numbers go through {m.hidden} neurons, and out come {alphabet}{" "}
              scores, one per possible next character. Counting every number it
              can adjust:{" "}
              <span className="font-data">
                {alphabet}×{m.embed} + {m.context * m.embed}×{m.hidden} + {m.hidden} + {m.hidden}×{alphabet} + {alphabet} = {fmt(m.params)}
              </span>{" "}
              knobs. Engineers call them <em>parameters</em>. A large language
              model is the same idea with billions of them, plus{" "}
              <em>attention</em>, which lets it look back over thousands of
              tokens instead of {m.context} characters.
            </p>
            <p>
              <strong>2. Scores become probabilities.</strong> The{" "}
              <em>softmax</em> turns the {alphabet} scores into chances that add
              up to one:{" "}
              <span className="font-data">p_k = e^(score_k) / Σ e^(score_j)</span>.
            </p>
            <p>
              <strong>3. Loss is surprise.</strong> For each real next
              character, the loss is{" "}
              <span className="font-data">−ln p(the character that actually came)</span>.
              Put 100% on it and the loss is 0. Put a tiny chance on it and the
              loss is large. Training reports the average over many characters.
              This is called <em>cross-entropy</em>, and it is the loss every
              language model is first trained on. Why this one: minimising it
              is the same as making the real text as likely as possible under
              the model (<em>maximum likelihood</em>), and it is lowest only
              when the model&rsquo;s chances are honest. Overconfidence is
              punished hard: a character it gave 1% costs 4.6, one it gave
              0.01% costs 9.2.
            </p>
            <p>
              <strong>4. Guessing blind has a number.</strong> An even bet puts{" "}
              <span className="font-data">1/{alphabet}</span> on every
              character, so its loss is{" "}
              <span className="font-data">ln {alphabet} = {blind}</span>. That
              is the dashed line on every chart. Turn any loss back into
              something you can picture with{" "}
              <span className="font-data">e^loss</span>: the healthy run ends at{" "}
              {healthyNew.toFixed(2)} on new text, and{" "}
              <span className="font-data">e^{healthyNew.toFixed(2)} ≈ {Math.round(Math.exp(healthyNew))}</span>,
              as unsure as picking between {Math.round(Math.exp(healthyNew))}{" "}
              characters instead of {alphabet}. Engineers call that number{" "}
              <em>perplexity</em>. Two cautions. This uses the natural log, so
              the unit is <em>nats</em>; divide by ln 2 for bits, and{" "}
              {healthyNew.toFixed(2)} nats is {bits(healthyNew).toFixed(2)} bits
              per character. And perplexity only compares models that predict
              the same pieces: a model reading whole word-pieces (tokens) has a
              different, larger number for the same text.
            </p>
            <p>
              <strong>5. The gradient says which way is downhill.</strong> For
              every knob: if I nudge this one up a little, does the loss go up
              or down, and how fast? At the output it has a famously clean
              form:{" "}
              <span className="font-data">∂loss/∂score_k = p_k − 1 (if k is right) or p_k (if not)</span>.
              Push the right character up by how much it was missed, push every
              other down by how much it was believed. Working that backwards
              through the layers to every knob is <em>backpropagation</em>,
              which is chapter 2.
            </p>
            <p>
              <strong>6. The nudge.</strong> Every knob moves a little against
              its gradient:{" "}
              <span className="font-data">w ← w − η × ∂loss/∂w</span>. The
              Greek η (eta) is the <em>learning rate</em>. Here the gradient is
              averaged over {m.batch} random places in the book at a time (a{" "}
              <em>batch</em>), which is why it is called <em>stochastic</em>{" "}
              gradient descent: a noisy but cheap estimate of downhill. The
              charts here are smooth because every point is measured on the
              same {fmt(m.evalPositions)}{" "}positions. A real dashboard plots each
              batch&rsquo;s own loss, which is jagged. Jagged with a falling
              average is noise. A climb that keeps going is a problem.
            </p>
            <p>
              <strong>7. Why big nudges go wrong.</strong> Picture the simplest
              valley, <span className="font-data">loss = a·w²/2</span>, where{" "}
              <span className="font-data">a</span> is how sharply it curves.
              One nudge gives <span className="font-data">w ← (1 − η·a)·w</span>.
              If <span className="font-data">η·a</span> is more than 2, the
              bracket is below −1 and every step lands farther from the bottom
              than the last. In a network, <span className="font-data">a</span>{" "}
              is the sharpest curve in any direction (the largest eigenvalue of
              the Hessian, <span className="font-data">λ_max</span>), so the
              limit is <span className="font-data">η &lt; 2/λ_max</span>.
            </p>
            <p>
              That explains the trigger, not the whole chart. At a learning
              rate of {biggest.learningRate}, new-text loss shot from {blind} to{" "}
              {earlyPeak.toFixed(1)} within {EARLY} steps, then did not run off
              to infinity: it ended at {biggestEnd.toFixed(1)}. The overshoot
              pushed the neurons to the ends of their range, where{" "}
              <span className="font-data">tanh</span> is flat and passes back
              almost no gradient (chapter 2 shows why), and the output locked
              onto a few characters with total confidence. The run is stuck,
              repeating itself, not exploding. Either way, the fix is the same.
            </p>
            <p>
              <strong>8. Why small nudges crawl.</strong> The step is
              proportional to η, so a learning rate a hundred times smaller
              moves every knob a hundredth as far. After {fmt(m.steps)} steps
              at {crawl.learningRate}, the crawling run had reached{" "}
              {crawlEnd.toFixed(2)} on new text, a level the run at{" "}
              {healthy.learningRate} had already passed by step {passedAt}. A
              curve that flattens high even with sensible nudges can mean
              something else: the model is too small for the job. Then the
              lever is a bigger model, not a bigger learning rate.
            </p>
            <p>
              <strong>9. Why memorising happens.</strong> Every run sees{" "}
              {m.batch} × {fmt(m.steps)} = {fmt(seen)} characters in training.
              The healthy run has {fmt(healthy.trainChars)} to practise on, so
              that is about {epochs(healthy).toFixed(1)} pass (<em>epoch</em>)
              over its text. The memorising run has {fmt(memo.trainChars)}, so
              it goes over the same text about {Math.round(epochs(memo))}{" "}
              times, with {fmt(m.params)} knobs to store it in. Its practice
              loss reached {memoTrain.toFixed(2)} while new text rose to{" "}
              {memoNew.toFixed(2)}
              {memoNew > data.blind ? ", worse than guessing blind" : ""}. Its
              best new-text loss was {memoBest.toFixed(2)}, at step{" "}
              {fmt(memoStop)}: stopping there is <em>early stopping</em>. Other
              fixes make memorising harder: more data, <em>weight decay</em>{" "}
              (pull every knob gently toward zero), <em>dropout</em> (switch off
              random neurons during training), or a smaller model.
            </p>
            <p>
              <strong>10. Validation is not the last word.</strong> The
              new-text line plays the part of a <em>validation set</em>: you
              look at it to make decisions, like when to stop. Every decision
              made by watching it leaks a little of it into your choices, so
              serious work keeps a third slice, the <em>test set</em>, and looks
              at it once, at the end.
            </p>
            <p>
              <strong>11. What changes at work.</strong> This page uses the
              plainest method, one fixed learning rate for the whole run, so the
              curves are easy to read. Real training uses <em>AdamW</em>, which
              sizes each knob&rsquo;s nudge by its own recent history, and a{" "}
              <em>schedule</em>{" "}that changes the learning rate during the run
              (the reel cut it to a tenth for its last quarter). So the numbers
              here do not transfer: Hugging Face&rsquo;s Trainer defaults to a
              learning rate of 5e-5 with AdamW and a linear schedule, thousands
              of times smaller than this page&rsquo;s healthy{" "}
              {healthy.learningRate}. The shapes do transfer. Too big still
              jumps, too small still crawls, memorising still parts the lines.
            </p>
          </div>
        </Fold>

        <Fold
          title="Run it yourself"
          note="The same model in about 80 lines of NumPy. No deep learning library, so every step is visible."
        >
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              Run it, then change one thing at a time: the learning rate to
              0.001, then to 5. To make it memorise, train on only the first
              2,000 characters by changing the training line to{" "}
              <span className="font-data">pos = rng.integers(C, C + 2000, B)</span>.
              You will have made all four curves from the game yourself. The
              page&rsquo;s own numbers come from a JavaScript copy of this model
              in the site&rsquo;s build, with a different random number
              generator, so yours will be close but not identical.{" "}
              <a
                href="/code/learn-to-write.py"
                download
                className="underline underline-offset-2"
              >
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
              A model ends at loss 2.3 on new text. As unsure as picking
              between how many characters?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                e^2.3 ≈ 10. It has narrowed {alphabet} characters to about 10.
              </details>
            </li>
            <li>
              GPT-2 chooses among 50,257 tokens. What loss does an untrained
              GPT-2 start at?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                ln 50,257 ≈ 10.8. If a run starts much higher than that, the
                initialisation is wrong. Karpathy&rsquo;s makemore Part 3 opens
                with the same check for 27 characters: ln 27 ≈ 3.30.
              </details>
            </li>
            <li>
              In the valley <span className="font-data">loss = 3w²/2</span>,
              what is the largest learning rate that does not blow up?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Here a = 3, and it diverges when η·a &gt; 2, so η must stay
                below 2/3. At exactly 2/3 it bounces between w and −w for ever.
                The fastest is η = 1/3: η·a = 1, and one step lands on the
                bottom. Steeper valleys need smaller nudges.
              </details>
            </li>
            <li>
              Training loss {healthyTrain.toFixed(2)}, new-text loss{" "}
              {healthyNew.toFixed(2)}. Healthy or memorising?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Healthy: those are a healthy run&rsquo;s own final numbers. A
                small gap is normal, since practice text is the text it learned
                from. What marks memorising is not the size of the gap but its
                direction: a new-text line that has turned and is rising.
              </details>
            </li>
            <li>
              Why does a held-out set have to be text the model never trains
              on, even once?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Because the model can store what it sees. The moment held-out
                text is trained on, a low loss on it stops telling you about
                new text and starts telling you about memory.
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
                  href="https://www.youtube.com/watch?v=PaCmpygFfXo"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline underline-offset-2"
                >
                  Karpathy, The spelled-out intro to language modeling
                </a>
                : the step before this one, a model that looks at only one
                character, built first by counting and then as a network.
              </li>
              <li>
                <a
                  href="https://www.youtube.com/watch?v=P6sfmUTpUmc"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline underline-offset-2"
                >
                  Karpathy, makemore Part 3: Activations &amp; Gradients
                </a>
                : why the first loss should be guessing blind, and what goes
                wrong in training when it is not.
              </li>
              <li>
                <a
                  href="https://www.youtube.com/watch?v=IHZwWFHWa-w"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline underline-offset-2"
                >
                  3Blue1Brown, Gradient descent, how neural networks learn
                </a>
                : the downhill picture, drawn beautifully.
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
                : the paper this model comes from. Section 1 and Figure 1 are
                readable without the rest.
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

  return (
    <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} tail={tail} />
  );
}
