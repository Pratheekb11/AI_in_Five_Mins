import { readFileSync } from "node:fs";
import path from "node:path";
import { ShipWhich } from "@/components/games/ShipWhich";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { LossReel } from "@/components/machines/LossReel";
import type { CheckBeat } from "@/lib/check";
import type { LossData } from "@/lib/game/shipWhich";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { videoFor } from "@/lib/videos";

const lesson = getLesson("loss-vs-accuracy")!;
const video = videoFor("loss-vs-accuracy")!;

export const metadata = lessonMetadata(lesson);

const data = readGameData<LossData>("loss.json");
const code = readFileSync(path.join(process.cwd(), "public", "code", "loss-vs-accuracy.py"), "utf8");
const fmt = (n: number) => n.toLocaleString("en-GB");
const model = (id: string) => data.models.find((m) => m.id === id)!;
const point = (passes: number) => data.runs.plain.find((p) => p.passes === passes)!;
const [p100, p1000, p3000] = [point(100), point(1000), point(3000)];
const words = model("words-1000");
const bayes = model("bayes");
const balanced = model("balanced-1000");
const missed = data.examples.find((x) => x.role === "missed")!;
const missedP = missed.p[data.checkpoints.indexOf(3000)];
const precision = (m: typeof words) => (100 * m.caught) / (m.caught + m.falseAlarms);
const recall = (m: typeof words) => (100 * m.caught) / data.split.testSpam;

const SOURCES: Source[] = [
  {
    title: "SMS Spam Collection v.1",
    publisher: "Almeida, Gómez Hidalgo & Yamakami",
    url: "https://archive.ics.uci.edu/dataset/228/sms+spam+collection",
    used: "Every filter trained on the same 4,459 texts and scored on the same 1,115 held back.",
    licence: "Free to use with attribution to the authors' 2011 paper",
  },
  {
    title: "On Calibration of Modern Neural Networks",
    publisher: "Guo, Pleiss, Sun & Weinberger (ICML 2017)",
    url: "https://arxiv.org/abs/1706.04599",
    used: "Held-out loss can get worse while accuracy keeps improving: the network grows overconfident.",
  },
  {
    title: "Predicting Good Probabilities with Supervised Learning",
    publisher: "Niculescu-Mizil & Caruana (ICML 2005)",
    url: "https://doi.org/10.1145/1102351.1102430",
    used: "Naive Bayes pushes its probabilities towards 0 and 1: accurate, and overconfident.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Which number decides each one?",
    buckets: [
      { id: "loss", label: "Loss", hint: "how honest its probabilities are" },
      { id: "fa", label: "False alarms", hint: "flagging what is fine" },
      { id: "miss", label: "Misses", hint: "letting through what is not" },
    ],
    items: [
      { id: "checkpoint", text: "Choosing which training checkpoint to keep", bucket: "loss" },
      { id: "rain", text: "A weather app that prints \"70% chance of rain\"", bucket: "loss" },
      { id: "delete", text: "A filter that deletes emails before anyone sees them", bucket: "fa" },
      { id: "ban", text: "Banning accounts it thinks are bots, with no appeal", bucket: "fa" },
      { id: "screen", text: "A first screening test: anyone flagged gets a careful second test", bucket: "miss" },
      { id: "smoke", text: "A smoke alarm", bucket: "miss" },
    ],
    because:
      "Training and any printed probability live on loss: it charges for every bit of misplaced confidence. Deleting and banning cannot be undone, so false alarms are the cost. A screen with a careful second step, or a smoke alarm, can afford false alarms; a miss is the disaster.",
  },
  {
    kind: "choice",
    prompt: "Over the last epoch, validation accuracy went from 91.0% to 91.2% and validation loss rose. What happened?",
    options: [
      "It grew surer of everything, mistakes included; keep the earlier checkpoint",
      "It is still learning; accuracy is what users see, so ignore the loss",
      "The learning rate is too low to help; raise it and train for longer",
    ],
    answer: 0,
    because: `Accuracy only asks which side of 50% each example lands on. Loss rising means the probabilities got worse overall, which here was the filter growing overconfident: from ${fmt(p1000.passes)} to ${fmt(p3000.passes)} passes, accuracy went ${p1000.test.accuracy.toFixed(2)}% to ${p3000.test.accuracy.toFixed(2)}% and loss ${p1000.test.loss.toFixed(4)} to ${p3000.test.loss.toFixed(4)}.`,
  },
];

export default function LossVsAccuracyLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Read the runs",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Two numbers that <span className="text-blue-text">disagree</span>
          </h1>
          <p className="text-ink-soft text-[0.9375rem] leading-snug">
            <strong>Accuracy</strong> is the share a model gets right.{" "}
            <strong>Loss</strong> is the number training lowers: how much
            probability it put on the wrong answers. Watch both on three real
            texts while a spam filter trains.
          </p>
          <LossReel data={data} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      node: <ShipWhich initialData={data} />,
    },
  ];

  const tail = (
    <>
      <section aria-labelledby="loss-rules" className="plate prose-measure mb-4 space-y-3 p-4 sm:p-5">
        <h2 id="loss-rules" className="display-md">
          Which number, in four lines
        </h2>
        <ul className="space-y-2 text-[0.9375rem] leading-snug">
          <li><strong>Train and choose checkpoints on held-out loss.</strong> From {fmt(p100.passes)} to {fmt(p1000.passes)} passes, loss fell {p100.test.loss.toFixed(4)} to {p1000.test.loss.toFixed(4)} while accuracy moved {(p1000.test.accuracy - p100.test.accuracy).toFixed(2)} points.</li>
          <li><strong>Accuracy up and loss up means overconfident.</strong> By {fmt(p3000.passes)} passes it was {(100 * (1 - missedP)).toFixed(2)}% sure of a text it had wrong.</li>
          <li><strong>Ship on the mistake the job pays for.</strong> Naive Bayes is the more accurate ({bayes.accuracy.toFixed(2)}% against {words.accuracy.toFixed(2)}%) and would delete {bayes.falseAlarms} real texts; the word filter, {words.falseAlarms}.</li>
          <li><strong>Never report accuracy alone.</strong> Flagging nothing at all scores {data.flagNothing.accuracy.toFixed(2)}% here.</li>
        </ul>
        <p className="label text-ink-faint pt-1">At work: print all three</p>
        <pre className="bg-paper-sunk border-ink/15 overflow-x-auto rounded-[2px] border p-2.5 text-[0.75rem] leading-snug"><code className="font-data">{`from sklearn.metrics import log_loss, confusion_matrix, classification_report
from sklearn.calibration import calibration_curve

p = model.predict_proba(X_val)[:, 1]
print("loss", log_loss(y_val, p))
print(confusion_matrix(y_val, p > 0.5))   # [[kept, false alarms], [misses, caught]]
print(classification_report(y_val, p > 0.5, digits=3))

# do its "90%" texts come true 90% of the time?
frac, said = calibration_curve(y_val, p, n_bins=10)
# while training: keep the checkpoint with the lowest validation loss`}</code></pre>
        <p className="text-[0.9375rem] leading-snug">
          Decide which mistake costs you before you look at any number, or the
          biggest one will choose for you.
        </p>
      </section>

      <div data-section="deeper" className="space-y-4">
        <Fold title="The maths, step by step" note="Cross-entropy, why accuracy is blind to it, precision and recall.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. Cross-entropy.</strong> For a text with label{" "}
              <span className="font-data">y</span> (1 spam, 0 not) and predicted
              spam probability <span className="font-data">p</span>, the loss is{" "}
              <span className="font-data">−[y·ln p + (1−y)·ln(1−p)]</span>: minus
              the log of the probability put on the truth. Training lowers its
              average over the training set. At{" "}
              <span className="font-data">p = 0.9</span> on a spam it costs 0.11;
              at <span className="font-data">0.5</span>, 0.69; at{" "}
              <span className="font-data">{missedP.toPrecision(2)}</span>, as the
              filter ended up on the joke text, {(-Math.log(missedP)).toFixed(1)}.
              One confident mistake outweighs dozens of good answers.
            </p>
            <p>
              <strong>2. Why accuracy is blind.</strong> Accuracy counts{" "}
              <span className="font-data">p &gt; 0.5</span>. Moving a right
              answer from 0.73 to 0.98 changes nothing it can see, and its
              gradient is zero almost everywhere, which is why nothing is
              trained on it. Loss moves with every change in confidence.
            </p>
            <p>
              <strong>3. Why they can disagree.</strong> Train long enough and the
              weights grow, pushing every probability towards 0 or 1. Right
              answers get a little cheaper; wrong ones get much dearer. Accuracy
              can still tick up while the average charge rises. Guo and
              colleagues found the same in modern neural networks: held-out loss
              overfits before accuracy does.
            </p>
            <p>
              <strong>4. Precision and recall.</strong> Precision is caught ÷
              (caught + false alarms): of what it flags, how much is spam.
              Recall is caught ÷ all spam: of the spam, how much it flags. The
              word filter: {precision(words).toFixed(1)}% precision,{" "}
              {recall(words).toFixed(1)}% recall. Naive Bayes:{" "}
              {precision(bayes).toFixed(1)}% and {recall(bayes).toFixed(1)}%. The
              balanced filter, trained so each class counts equally:{" "}
              {precision(balanced).toFixed(1)}% and {recall(balanced).toFixed(1)}%.
              Accuracy mixes the two kinds of mistake into one number and
              weights them by how common each class is.
            </p>
            <p>
              <strong>5. How it was measured.</strong> Logistic regression on
              which words appear, full batch, learning rate 2, no regularisation,
              checkpoints from 1 to 3,000 passes; once plain and once with
              class-balanced weights. Naive Bayes with add-one smoothing, and a
              classifier on a frozen pretrained encoder, for the other filters.
              All on the site&rsquo;s one split: {fmt(data.split.train)} texts to
              train, {fmt(data.split.test)} held back, {data.split.testSpam} of
              them spam.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Plain Python, no libraries.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              Accuracy and loss on the reel&rsquo;s three texts, then precision
              and recall for two filters.{" "}
              <a href="/code/loss-vs-accuracy.py" download className="underline underline-offset-2">
                Download the script
              </a>
              .
            </p>
            <pre className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
          </div>
        </Fold>

        <Fold title="Exercises" note="Four, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              A model gives a spam text 0.01. What does that one text add to the
              loss, and what would it add at 0.4?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                −ln 0.01 = 4.61, and −ln 0.4 = 0.92. Both are wrong answers to
                accuracy; loss charges the confident one five times more.
              </details>
            </li>
            <li>
              A filter flags nothing at all. Its accuracy is{" "}
              {data.flagNothing.accuracy.toFixed(2)}%. What are its precision and
              recall?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Recall is 0: it catches none of the {data.split.testSpam} spam.
                Precision is undefined, since it flags nothing. That is why
                accuracy alone is never enough.
              </details>
            </li>
            <li>
              Training loss keeps falling, validation loss started rising three
              epochs ago, validation accuracy is flat. What do you ship?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                The checkpoint from three epochs ago, where validation loss was
                lowest. Training loss always falls; it tells you nothing about
                new data. The next chapter is about exactly this.
              </details>
            </li>
            <li>
              Two models: one 95% precision and 60% recall, the other 70% and
              95%. Which do you use to flag transactions for a fraud team to
              review?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                The second. A person reviews every flag, so false alarms cost a
                few minutes; a missed fraud costs money. Recall is the job&rsquo;s
                number.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note={video.why}>
          <VideoPanel video={video} />
        </Fold>
      </div>

      <Fold title="Check yourself" note="Two questions. It marks itself.">
        <Check slug={lesson.slug} beats={CHECK} />
      </Fold>
    </>
  );

  return <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} tail={tail} />;
}
