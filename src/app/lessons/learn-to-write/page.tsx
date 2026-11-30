import { readFileSync } from "node:fs";
import path from "node:path";
import { FixTheRun } from "@/components/games/FixTheRun";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { WriteReel } from "@/components/machines/WriteReel";
import type { CheckBeat } from "@/lib/check";
import { finalOf, peakOf, start as dealRuns, type WriteData } from "@/lib/game/fixTheRun";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { videoFor } from "@/lib/videos";

const lesson = getLesson("learn-to-write")!;
const video = videoFor("learn-to-write")!;

export const metadata = lessonMetadata(lesson);

const data = readGameData<WriteData>("write.json");
const initialScene = dealRuns(
  data,
  Array.from({ length: 12 }, () => Math.random()),
);
const code = readFileSync(
  path.join(process.cwd(), "public", "code", "learn-to-write.py"),
  "utf8",
);

/* Every number the copy quotes, read off the shipped runs. */
const run = (id: string) => data.runs.find((r) => r.id === id)!;
const healthy = run(data.reel.run);
const [, healthyTrain, healthyNew] = finalOf(healthy);
const blind = data.blind.toFixed(2);
const alphabet = data.corpus.alphabet.length;
const biggest = data.runs
  .filter((r) => r.kind === "big")
  .reduce((a, b) => (peakOf(a) > peakOf(b) ? a : b));
const memo = data.runs.find((r) => r.kind === "memorise" && r.seed === healthy.seed)!;
const [, memoTrain, memoNew] = finalOf(memo);
const crawl = data.runs.find((r) => r.kind === "small" && r.seed === healthy.seed)!;
const crawlEnd = finalOf(crawl)[2];
/* The first recorded step where the healthy run was already lower than the
   crawling run ever got. */
const passedAt = healthy.curve.find(([, , h]) => h <= crawlEnd)![0];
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
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Five training dashboards. What would you do about each one?",
    buckets: [
      { id: "lower", label: "Lower the learning rate", hint: "steps too big" },
      { id: "more", label: "More data, or stop earlier", hint: "memorising" },
      { id: "leave", label: "Leave it running", hint: "healthy" },
    ],
    items: [
      { id: "jump", text: "Loss jumps above where it started within 200 steps", bucket: "lower" },
      { id: "swing", text: "Loss swings up and down wildly and never settles", bucket: "lower" },
      { id: "rising", text: "Training loss still falling, validation rising since step 300", bucket: "more" },
      { id: "gap", text: "Training loss far below validation, and the gap keeps growing", bucket: "more" },
      { id: "together", text: "Both losses falling steadily, close together", bucket: "leave" },
    ],
    because:
      "Overshooting shows up as loss going the wrong way or thrashing, and smaller steps fix it. A widening gap between practice and new text is memorising, and only more data or an earlier stop fixes that. Two lines falling together is the shape you want.",
  },
  {
    kind: "choice",
    prompt: `A character model with a ${alphabet}-character alphabet reports a loss of ${blind}. What does that tell you?`,
    options: [
      "Guessing blind, an even bet on each",
      `It is right ${blind}% of the time`,
      "It has learned about half of English",
    ],
    answer: 0,
    because: `The loss of an even bet over ${alphabet} characters is ln ${alphabet} = ${blind}. Every run on this page starts exactly there, and a run that ends above it has learned less than nothing.`,
  },
];

export default function LearnToWriteLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you fix one",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Watch a model{" "}
            <span className="text-pink-text">learn to write</span>
          </h1>
          <p className="text-ink-soft text-[0.9375rem] leading-snug">
            Trained from nothing on <em>Alice in Wonderland</em>. Its only
            goal: be less surprised by the next letter.
          </p>
          <WriteReel data={data} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      node: <FixTheRun initialData={data} initialScene={initialScene} />,
    },
  ];

  const tail = (
    <>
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
              knobs. A large language model is the same idea with billions.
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
              This is called <em>cross-entropy</em>, and it is the loss behind
              every language model you have used.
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
              <em>perplexity</em>.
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
              averaged over {m.batch} random places in the book at a time,
              which is why it is called <em>stochastic</em> gradient descent:
              a noisy but cheap estimate of downhill.
            </p>
            <p>
              <strong>7. Why big steps blow up.</strong> Picture the simplest
              valley, <span className="font-data">loss = a·w²/2</span>. One
              nudge gives <span className="font-data">w ← (1 − η·a)·w</span>.
              If <span className="font-data">η·a</span> is more than 2, the
              bracket is below −1: every step lands farther from the bottom
              than the last, on the other side. That is the steps-too-big
              curve, and why the worst run here reached{" "}
              {Math.round(peakOf(biggest))} at a learning rate of{" "}
              {biggest.learningRate}.
            </p>
            <p>
              <strong>8. Why small steps crawl.</strong> The step is
              proportional to η, so a learning rate a hundred times smaller
              moves every knob a hundredth as far. After {fmt(m.steps)} steps
              at {crawl.learningRate}, the crawling run had reached{" "}
              {crawlEnd.toFixed(2)} on new text, a level the run at{" "}
              {healthy.learningRate} had already passed by step {passedAt}.
            </p>
            <p>
              <strong>9. Why memorising happens.</strong> The memorising runs
              practise on as little as {fmt(memo.trainChars)} characters with{" "}
              {fmt(m.params)} knobs: more knobs than characters, so it can
              store the text instead of learning English. Its practice loss
              reached {memoTrain.toFixed(2)} while new text rose to{" "}
              {memoNew.toFixed(2)}
              {memoNew > data.blind ? ", worse than guessing blind" : ""}. The fixes are
              more data, or stopping at the step where new-text loss was lowest
              (<em>early stopping</em>). Only a held-out set can tell you which
              step that was.
            </p>
          </div>
        </Fold>

        <Fold
          title="Run it yourself"
          note="The same model in about 60 lines of NumPy. No deep learning library, so every step is visible."
        >
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              Run it, then change one thing at a time: the learning rate to
              0.001, then to 5, then train on{" "}
              <span className="font-data">text[:2000]</span>. You will have
              made all four curves from the game yourself.{" "}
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
                ln 50,257 ≈ 10.8. If a GPT-2-sized run starts much higher than
                that, the initialisation is wrong. Karpathy&rsquo;s makemore
                Part 3 opens with exactly this check.
              </details>
            </li>
            <li>
              In the valley <span className="font-data">loss = 3w²/2</span>,
              what is the largest learning rate that does not blow up?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Here a = 3, and it diverges when η·a &gt; 2, so η must stay
                below 2/3. Steeper valleys need smaller steps.
              </details>
            </li>
            <li>
              Training loss {healthyTrain.toFixed(2)}, new-text loss{" "}
              {healthyNew.toFixed(2)}. Healthy or memorising?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Healthy: those are the reel&rsquo;s own final numbers. A gap
                of a tenth is normal. Memorising looks like a gap of a whole
                unit or more, and a new-text line that is rising, not just
                higher.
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

      <Fold title="Check yourself" note="Two questions. It marks itself, and nothing is sent anywhere.">
        <Check slug={lesson.slug} beats={CHECK} />
      </Fold>
    </>
  );

  return (
    <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} tail={tail} />
  );
}
