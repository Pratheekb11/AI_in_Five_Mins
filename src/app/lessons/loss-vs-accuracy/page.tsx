import { readFileSync } from "node:fs";
import path from "node:path";
import { SlideTheCutoff } from "@/components/games/SlideTheCutoff";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { LossReel } from "@/components/machines/LossReel";
import type { CheckBeat } from "@/lib/check";
import { cheapest, type LossData } from "@/lib/game/costOfSure";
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
const words = model("words");
const bayes = model("bayes");
const balanced = model("balanced");
const worst = data.costliest[0];
const share = Math.round(data.costliestShare * 100);
const jokes = data.costliest.filter((x) => x.joke).length;
const mistakes = (m: typeof words) => data.split.testSpam - m.caught + m.falseAlarms;
/* The loosest cut-off with no false alarm, per filter. */
const safe = (m: typeof words) => m.cuts.find((c) => c.falseAlarms === 0)!;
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
    used: "Modern networks are often surer than they are right, and held-out loss can worsen while accuracy holds or improves.",
  },
  {
    title: "Predicting Good Probabilities with Supervised Learning",
    publisher: "Niculescu-Mizil & Caruana (ICML 2005)",
    url: "https://doi.org/10.1145/1102351.1102430",
    used: "Naive Bayes pushes its probabilities towards 0 and 1.",
  },
  {
    title: "Pervasive Label Errors in Test Sets Destabilize Machine Learning Benchmarks",
    publisher: "Northcutt, Athalye & Mueller (NeurIPS 2021 Datasets and Benchmarks)",
    url: "https://arxiv.org/abs/2103.14749",
    used: "Widely used test sets carry label errors; reading the examples a model is surest it has wrong is one way to find them.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Which number decides each one?",
    buckets: [
      { id: "loss", label: "Loss", hint: "how good its probabilities are" },
      { id: "fa", label: "False alarms", hint: "flagging what is fine" },
      { id: "miss", label: "Misses", hint: "letting through what is not" },
    ],
    items: [
      { id: "doctor", text: "A risk score shown to doctors as a percentage", bucket: "loss" },
      { id: "rain", text: "A weather app that prints \"70% chance of rain\"", bucket: "loss" },
      { id: "delete", text: "A filter that deletes emails before anyone sees them", bucket: "fa" },
      { id: "ban", text: "Banning accounts it thinks are bots, with no appeal", bucket: "fa" },
      { id: "screen", text: "A first screening test: anyone flagged gets a careful second test", bucket: "miss" },
      { id: "smoke", text: "A smoke alarm", bucket: "miss" },
    ],
    because:
      "When people read the probability itself, its quality is the job, and loss measures it. Deleting and banning cannot be undone, so false alarms are the cost: set a strict cut-off. A screen with a careful second step, or a smoke alarm, can afford false alarms; a miss is the disaster: set a loose one.",
  },
  {
    kind: "choice",
    prompt: "After you add a month of new data, your fraud model's validation loss jumps, but its accuracy barely moves. What do you do first?",
    options: [
      "Read the validation examples with the highest loss",
      "Train for longer until the loss comes back down",
      "Ignore it, since accuracy is what gets reported",
    ],
    answer: 0,
    because: `Loss jumping while accuracy holds means a few examples became very expensive: sure and wrong. Read them before changing anything. In this chapter, five of ${fmt(data.split.test)} texts carried ${share}% of the loss, and ${jokes} of them are jokes with nothing to sell, labelled spam: a wrong label, or a joke service? Only reading tells you. The fault can be in the labels or the new data, not only the model.`,
  },
];

export default function LossVsAccuracyLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you slide it",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Two numbers that <span className="text-blue-text">disagree</span>
          </h1>
          <p className="text-ink-soft text-[0.9375rem] leading-snug">
            <strong>Accuracy</strong> is the share a model gets right.{" "}
            <strong>Loss</strong>{" "}is chapter 1&rsquo;s surprise again, the
            number training lowers: the smaller the chance a model put on the
            right answer, the bigger the cost. Sure and wrong costs most.
          </p>
          <LossReel data={data} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <SlideTheCutoff data={data} />,
    },
  ];

  const tail = (
    <>
      <section aria-labelledby="loss-rules" className="plate prose-measure mb-4 space-y-3 p-4 sm:p-5">
        <h2 id="loss-rules" className="display-md">
          Which number, when
        </h2>
        <ul className="space-y-2 text-[0.9375rem] leading-snug">
          <li><strong>Loss charges the bet on the truth.</strong> 90% on the truth costs 0.11, 1% costs 4.6; the surest wrong text here cost {worst.loss.toFixed(2)}. Accuracy counts every answer as one, sure or not.</li>
          <li><strong>When people read the percentage itself, loss is the number.</strong> A risk score or a chance of rain is only as good as its probabilities, and loss grades every one of them.</li>
          <li><strong>About as accurate, very different loss.</strong> The word-odds filter (naive Bayes): {bayes.accuracy.toFixed(2)}%, loss {bayes.loss.toFixed(3)}. The word-count filter: {words.accuracy.toFixed(2)}%, {words.loss.toFixed(3)}: {Math.round(((bayes.accuracy - words.accuracy) / 100) * data.split.test)} texts apart out of {fmt(data.split.test)}. {Math.round(bayes.lossFromWrong * 100)}% of the word-odds filter&rsquo;s loss is its {mistakes(bayes)} mistakes. Ship the lower loss when people read the score; compare the two at your cut-off when they only see yes or no.</li>
          <li><strong>When loss jumps, read the costliest examples.</strong> Five of {fmt(data.split.test)} texts carried {share}% of the loss; {jokes} are jokes with nothing to sell, labelled spam. A wrong label, or a joke service? Only reading tells you.</li>
          <li><strong>Price the two mistakes, then set the cut-off.</strong> If binning a real text costs more than letting a spam through, raise the cut-off; if missing spam costs more, lower it. At the default 50% the word-odds filter would delete {bayes.falseAlarms} real texts.</li>
          <li><strong>Never report accuracy alone.</strong> Flagging nothing at all scores {data.flagNothing.accuracy.toFixed(2)}% here.</li>
        </ul>
      </section>

      <div data-section="deeper" className="space-y-4">
        <Fold title="At work: pricing the mistakes, and three habits" note="Cut-offs for two real jobs, and the code.">
          <div className="prose-measure space-y-3">
            <p className="text-[0.9375rem] leading-snug">To delete unseen, where one lost real text costs 10 spam, the word-odds filter is cheapest flagging over {Math.round(cheapest(data, bayes, "delete").cut * 100)}%: {cheapest(data, bayes, "delete").caught} of {data.split.testSpam} caught, no real text lost. For a scam banner, where a missed scam costs 5 needless banners, the same filter is cheapest over {Math.round(cheapest(data, bayes, "banner").cut * 100)}%. At the default 50% it would delete {bayes.falseAlarms} real texts. Choose the cut-off on data held back for choosing, not on the test and leave a margin: 0 real texts flagged out of {fmt(data.split.test - data.split.testSpam)} still fits a true rate of up to about 1 in {Math.round((data.split.test - data.split.testSpam) / 3)}.</p>
        <pre className="bg-paper-sunk border-ink/15 overflow-x-auto rounded-[2px] border p-2.5 text-[0.75rem] leading-snug"><code className="font-data">{`import numpy as np
from sklearn.metrics import log_loss, precision_recall_curve, classification_report

p = model.predict_proba(X_val)[:, 1]           # y_val is 0/1
print("loss", log_loss(y_val, p))

# 1. read the costliest examples first
cost = -np.log(np.clip(np.where(y_val == 1, p, 1 - p), 1e-12, 1))
for i in np.argsort(-cost)[:10]:
    print(round(cost[i], 2), y_val[i], texts_val[i])

# 2. pick the cut-off for the job on validation, not 0.5
prec, rec, cut = precision_recall_curve(y_val, p)
ok = prec[:-1] >= 0.999                          # e.g. delete only when almost certain
if not ok.any():
    raise SystemExit("no cut-off is that precise: fix the model first")
thr = cut[ok].min()                              # it flags when p >= thr
print("cut-off", thr, "recall", rec[:-1][ok].max())

# 3. report both kinds of mistake at that cut-off, on a test set you never tuned on
p_test = model.predict_proba(X_test)[:, 1]
print(classification_report(y_test, p_test >= thr, digits=3))`}</code></pre>
        <p className="text-[0.9375rem] leading-snug">
          Decide which mistake costs you before you look at any number, or the
          biggest one will choose for you.
        </p>
          </div>
        </Fold>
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
              <span className="font-data">{worst.p.toPrecision(2)}</span>, as the
              word filter put on the costliest text, {worst.loss.toFixed(1)}. One
              sure mistake outweighs dozens of good answers.
            </p>
            <p>
              <strong>2. What accuracy cannot see.</strong> Accuracy counts{" "}
              <span className="font-data">p &gt; 0.5</span>. Moving a right
              answer from 0.6 to 0.99, or a wrong one from 0.4 to 0.001, changes
              nothing it can see, and its gradient is zero almost everywhere,
              which is why nothing is trained on it directly. Loss moves with
              every change in confidence.
            </p>
            <p>
              <strong>3. Why they can disagree.</strong> Two filters can make
              about the same number of mistakes and still differ in how sure
              they were. Naive Bayes multiplies one probability per word as if
              words were independent, which pushes its answers towards 0 and 1;
              of its {mistakes(bayes)} mistakes, {bayes.sureWrong} were over 99%
              sure, and those carry {Math.round(bayes.lossFromWrong * 100)}% of
              its loss. Loss mixes two things, being right and being suitably
              sure. Measuring the second alone is calibration (Guo and
              colleagues); this chapter does not measure it.
            </p>
            <p>
              <strong>4. Precision, recall and the cut-off.</strong> Precision
              is caught ÷ (caught + false alarms): of what it flags, how much is
              spam. Recall is caught ÷ all spam: of the spam, how much it flags.
              Both move with the cut-off. At 50% the word filter has{" "}
              {precision(words).toFixed(1)}% precision and{" "}
              {recall(words).toFixed(1)}% recall; naive Bayes{" "}
              {precision(bayes).toFixed(1)}% and {recall(bayes).toFixed(1)}%; the
              balanced filter, trained so each class counts equally,{" "}
              {precision(balanced).toFixed(1)}% and {recall(balanced).toFixed(1)}%.
              Accuracy mixes the two kinds of mistake into one number and
              weights them by how common each class is.
            </p>
            <p>
              <strong>5. How it was measured.</strong> Logistic regression on
              which words appear, full batch, learning rate 2, no
              regularisation, {fmt(data.passes)}{" "}passes; once plain and once
              with class-balanced weights. Naive Bayes with add-one smoothing,
              and a balanced classifier on a frozen pretrained encoder. All on
              the site&rsquo;s one split: {fmt(data.split.train)} texts to train,{" "}
              {fmt(data.split.test)} held back, {data.split.testSpam} of them
              spam. The jokes were picked out by reading the five costliest
              texts, not by any program.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Plain Python, no libraries. Trains the real filter.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              Downloads the dataset, makes this page&rsquo;s split, trains naive
              Bayes, and prints its accuracy and loss ({bayes.accuracy.toFixed(2)}%,{" "}
              {bayes.loss.toFixed(3)}), its five costliest texts, and the cut-off
              table with a price on each mistake.{" "}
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
              Naive Bayes at a 50% cut-off flags {bayes.falseAlarms} real texts.
              Your product deletes flagged texts. Do you need a new model?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Not yet. Move the cut-off: flagging only over{" "}
                {Math.round(safe(bayes).cut * 100)}% flags no real text and
                still catches {safe(bayes).caught} of {data.split.testSpam} spam.
                The same probabilities serve different jobs at different
                cut-offs.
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
