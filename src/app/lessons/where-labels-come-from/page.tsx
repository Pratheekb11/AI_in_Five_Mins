import { readFileSync } from "node:fs";
import path from "node:path";
import { SpendTheLabels } from "@/components/games/SpendTheLabels";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { LabelReel } from "@/components/machines/LabelReel";
import type { CheckBeat } from "@/lib/check";
import { answerOf, type LabelsData } from "@/lib/game/labelBudget";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { videoFor } from "@/lib/videos";

const lesson = getLesson("where-labels-come-from")!;
const video = videoFor("where-labels-come-from")!;

export const metadata = lessonMetadata(lesson);

const data = readGameData<LabelsData>("labels.json");
const code = readFileSync(path.join(process.cwd(), "public", "code", "where-labels-come-from.py"), "utf8");
const fmt = (n: number) => n.toLocaleString("en-GB");
const row = (n: number) => data.curve.find((r) => r.labelled === n)!;
const fewest = data.curve[0];
const all = data.curve[data.curve.length - 1];
const sureRow = (n: number) => data.curve.find((r) => r.labelled === n)!;
const two = data.groups["2"];
const spammy = two.spamShare.indexOf(Math.max(...two.spamShare));
const eight = data.groups["8"];
const topShare = Math.round(Math.max(...eight.spamShare));
/* groups.8's caught and mistakes count every group more than half spam. */
const mostlySpam = eight.spamShare.filter((x) => x > 50).sort((a, b) => a - b).map(Math.round);
const r1000 = row(1000);
/* The largest budget pretrained won in at least 9 of 10 random tries. */
const lastSure = data.curve.filter((r) => answerOf(r) === "pretrained" && r.meaningsWins >= 9).at(-1)!.labelled;
const [warm] = data.weather.groups;

const SOURCES: Source[] = [
  {
    title: "SMS Spam Collection v.1",
    publisher: "Almeida, Gómez Hidalgo & Yamakami",
    url: "https://archive.ics.uci.edu/dataset/228/sms+spam+collection",
    used: "All 5,574 real messages and their labels: the spam picked out by hand from phone users' complaints, the rest from collections of everyday texts. The same 1,115 held back for every score.",
    licence: "Free to use with attribution to the authors' 2011 paper",
  },
  {
    title: "all-MiniLM-L6-v2",
    publisher: "sentence-transformers (Hugging Face model card)",
    url: "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2",
    used: "The pretrained text encoder, frozen: 384 numbers per message, for the pretrained filters and for grouping with no labels. Trained on about a billion sentence pairs, mostly ones that occur naturally (a Reddit comment and its reply, a paper's title and abstract) plus some smaller human-labelled sets. Nothing labelled spam.",
    licence: "Apache 2.0",
  },
  {
    title: "Historic station data: Oxford",
    publisher: "Met Office",
    url: "https://www.metoffice.gov.uk/pub/data/weather/uk/climate/stationdata/oxforddata.txt",
    used: "360 months, 1996 to 2025, of average high and sunshine, grouped with no labels.",
    licence: "Open Government Licence",
  },
  {
    title: "Universal Language Model Fine-tuning for Text Classification",
    publisher: "Howard & Ruder (2018)",
    url: "https://arxiv.org/abs/1801.06146",
    used: "Fine-tuning a pretrained model on 100 labels matched training from scratch on 100 times more.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Where does each model's answer come from?",
    buckets: [
      { id: "sup", label: "Supervised", hint: "a person's answer for each example" },
      { id: "unsup", label: "Unsupervised", hint: "no answers at all" },
      { id: "self", label: "Self-supervised", hint: "the answer is part of the example" },
    ],
    items: [
      { id: "fraud", text: "Flag fraud from the payments customers later disputed", bucket: "sup" },
      { id: "reviews", text: "Predict a review's star rating from its text", bucket: "sup" },
      { id: "shoppers", text: "Group customers by what they buy", bucket: "unsup" },
      { id: "songs", text: "Find which songs tend to be played together", bucket: "unsup" },
      { id: "colour", text: "Colour old photos, trained on colour photos turned grey", bucket: "self" },
      { id: "patch", text: "Learn about photos by filling in a patch that was cut out", bucket: "self" },
    ],
    because:
      "A disputed payment and a star rating are people's answers, collected for free as a by-product: supervised. Grouping shoppers or songs has no answers to learn from: unsupervised. The colour and the missing patch were in the data already: self-supervised, free at any scale. Many books count self-supervised as a kind of unsupervised, since no person gives a label; what sets it apart is that it turns the data into a question with an answer.",
  },
  {
    kind: "choice",
    prompt:
      "Your team labelled 800 support tickets and measured both ways over ten random splits. Each won about half. The pretrained one sends far more tickets wrongly to the urgent queue, which pages the on-call engineer. What do you ship?",
    options: [
      "The pretrained one: with few labels, starting pretrained is the safer bet",
      "Your own model: fewer of the mistakes that page someone",
      "Neither yet: a tie over ten splits means the measurement has failed",
    ],
    answer: 1,
    because: `When the random tries split, the approaches are level on mistakes, and the cost of each kind of mistake decides. This chapter saw the same thing: at 1,000 labels pretrained won ${r1000.meaningsWins} tries and your own model ${r1000.wordsWins}, but pretrained raised ${r1000.meaningsFalseAlarms} false alarms to ${r1000.wordsFalseAlarms}. A tie is a result, not a failure. "Start pretrained" is the rule for few labels, and 800 is not few here. One more lever before shipping: either model's cut-off can be moved to trade false alarms for misses (chapter 5).`,
  },
];

export default function WhereLabelsComeFromLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Spend the labels",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Who wrote the <span className="text-pink-text">answers</span>?
          </h1>
          <p className="text-ink-soft text-[0.9375rem] leading-snug">
            A model learns from examples with answers, called <strong>labels</strong>.
            Where the labels come from decides what you can build, and what it
            costs. One real message, three ways.
          </p>
          <LabelReel data={data} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      node: <SpendTheLabels data={data} />,
    },
  ];

  const tail = (
    <>
      <section aria-labelledby="label-rules" className="plate prose-measure mb-4 space-y-3 p-4 sm:p-5">
        <h2 id="label-rules" className="display-md">
          Labels, in four lines
        </h2>
        <ul className="space-y-2 text-[0.9375rem] leading-snug">
          <li><strong>Supervised:</strong> people wrote the answers. Use it when only a person knows the answer you want, like which texts you call junk.</li>
          <li><strong>Unsupervised:</strong> no answers; it finds groups. On Oxford weather it found summer ({warm.aprToSep} of its {warm.months} warm months fall April to September). On spam, junking the spammier of two groups made {two.topGroupMistakes} mistakes: a little better than junking nothing ({data.testSpam}), far worse than a filter trained on the labels ({all.wordsMistakes}). It finds structure, not your question.</li>
          <li><strong>Self-supervised:</strong> the answer is in the data, like the next word. Free, so it scales to billions. It is how every chatbot is pretrained, and how the pretrained model here began.</li>
          <li><strong>Few labels? Start from a pretrained model.</strong> With {fewest.labelled} labels it made {fewest.meaningsMistakes} mistakes, against {fewest.wordsMistakes} for a filter trained from scratch. With all {fmt(all.labelled)}, from scratch won ({all.wordsMistakes} against {all.meaningsMistakes}). In between, measure both.</li>
        </ul>
      </section>

      <div data-section="deeper" className="space-y-4">
        <Fold title="At work: a few hundred labels, both ways" note="The fuller numbers, and code to measure your own task.">
          <div className="prose-measure space-y-3">
            <p className="text-[0.9375rem] leading-snug">With {fewest.labelled} labels: {fewest.meaningsMistakes} mistakes against {fewest.wordsMistakes}. With all {fmt(all.labelled)}: {all.meaningsMistakes} against {all.wordsMistakes}. Pretrained won clearly up to {lastSure} labels; your own model only with all {fmt(all.labelled)}. In between, the random tries split both ways: measure both. That counts every mistake the same; pretrained raised far more false alarms ({row(1000).meaningsFalseAlarms} to {row(1000).wordsFalseAlarms} at 1,000 labels), so if a binned real text costs more than a missed spam, count that too. It holds for this task and these models.</p>
        <pre className="bg-paper-sunk border-ink/15 overflow-x-auto rounded-[2px] border p-2.5 text-[0.75rem] leading-snug"><code className="font-data">{`from sentence_transformers import SentenceTransformer
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import RepeatedStratifiedKFold, cross_validate
from sklearn.pipeline import make_pipeline

enc = SentenceTransformer("all-MiniLM-L6-v2")      # never saw your labels
clf = lambda: LogisticRegression(max_iter=5000, class_weight="balanced")
pretrained = (enc.encode(texts), clf())
own = (texts, make_pipeline(CountVectorizer(binary=True), clf()))

cv = RepeatedStratifiedKFold(n_splits=5, n_repeats=10, random_state=0)
for name, (X, model) in {"pretrained": pretrained, "own": own}.items():
    s = cross_validate(model, X, labels, cv=cv, scoring=["precision", "recall"])  # labels 0/1; >2 classes: _macro
    print(name, s["test_precision"].mean(), s["test_recall"].mean())`}</code></pre>
        <p className="text-[0.9375rem] leading-snug">
          With a few hundred labels, one split leaves a handful of the rare
          class to score on, so repeat the split many times, as this chapter
          did, and read precision and recall, not accuracy.
          The encoder here is frozen: only the small classifier on top learns,
          which is why thousands of labels overtook it. Fine-tuning the encoder
          itself was not measured here; Howard and Ruder, fine-tuning a whole
          pretrained model, matched training from scratch on 100 times the
          labels.
        </p>
          </div>
        </Fold>
        <Fold title="The maths, step by step" note="What each kind of learning minimises, and why the curves cross.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. Supervised.</strong> Data comes in pairs{" "}
              <span className="font-data">(x, y)</span>: a message and the label
              a person gave it. Training makes the prediction for{" "}
              <span className="font-data">x</span> close to{" "}
              <span className="font-data">y</span>, measured by a loss. Here the
              model is logistic regression, and from scratch its inputs are which
              words appear: one weight per word it has seen.
            </p>
            <p>
              <strong>2. Unsupervised.</strong> Only{" "}
              <span className="font-data">x</span>. k-means picks{" "}
              <span className="font-data">k</span> centres and makes the total
              squared distance from each point to its nearest centre as small as
              it can. On {fmt(data.split.train)} messages, two groups came out{" "}
              {fmt(two.sizes[0])} and {fmt(two.sizes[1])} strong, {Math.round(two.spamShare[0])}%
              and {Math.round(two.spamShare[1])}% spam. One holds{" "}
              {two.spamCounts[spammy]} of the {two.trainSpam} training spam, so it
              did find a spam-ish direction, but calling it spam makes{" "}
              {two.topGroupMistakes} mistakes on the held-back messages, against{" "}
              {data.testSpam} for flagging nothing and {all.wordsMistakes} for a
              filter trained on the labels. With eight groups,{" "}
              {mostlySpam.length} were mostly spam ({mostlySpam.join("% and ")}%), and a
              person naming them would catch {eight.spamCaught} of{" "}
              {eight.spamTotal} spam with {eight.mistakes} mistakes. Naming them
              is a label.
            </p>
            <p>
              <strong>3. Self-supervised.</strong> Make the pairs out of{" "}
              <span className="font-data">x</span> itself. For a text{" "}
              <span className="font-data">w₁ … w_T</span>, every word is the label
              for the words before it:{" "}
              <span className="font-data">(w₁ … w_(t−1)) → w_t</span>, T − 1
              labels nobody wrote. A chatbot&rsquo;s pretraining is exactly this,
              scored with cross-entropy. The encoder used here began as a
              smaller copy of a model pretrained by filling in
              hidden words, then was trained to match
              sentences that go together, mostly pairs that occur naturally (a
              comment and its reply, a title and its post), across about a
              billion pairs.
            </p>
            <p>
              <strong>4. Why pretrained wins with few labels.</strong>{" "}A message
              becomes the encoder&rsquo;s 384 numbers, and the classifier learns
              just 385 weights. A message full of words no label ever
              showed still lands near messages that did. From scratch, {fewest.labelled} messages teach a
              handful of words; most new messages are full of words it has never
              seen: it caught {fewest.wordsCaught} of {data.testSpam} spam.
            </p>
            <p>
              <strong>5. Why the lines cross.</strong> The encoder is frozen, so
              more labels only retrain the 385 weights on top:{" "}
              {sureRow(lastSure).meaningsMistakes} mistakes at {lastSure} labels,{" "}
              {all.meaningsMistakes} at {fmt(all.labelled)}. From scratch keeps
              learning this task&rsquo;s own words: {all.wordsMistakes} with every
              label. Between {lastSure} and {fmt(all.labelled)} the random tries
              split both ways; that is the zone where you measure both. The cost
              of a label decides which side you can afford to be on.
            </p>
            <p>
              <strong>6. How it was measured.</strong> The same 80/20 split as every
              spam number on this site. For each budget, ten random tries of that
              many labelled training messages (each with at least one spam), both
              models trained with class-balanced weights (spam is rare, so each
              class counts equally) until training loss stopped improving (by
              less than one part in a million over 25 passes, at most 20,000),
              both scored on the {fmt(data.split.test)}{" "}
              held-back messages, averaged, and each try&rsquo;s winner counted.
              A mistake is a missed spam or a false alarm.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Plain Python, no libraries.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It shows labelled pairs, makes next-word labels out of one Alice
              sentence, and runs k-means with no labels. Then try it: ask k-means
              for three groups. The headline comparison is the at-work snippet
              above, run once per budget.{" "}
              <a href="/code/where-labels-come-from.py" download className="underline underline-offset-2">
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
              A web page has 1,000 words. How many next-word labels does it hold?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                999: every word after the first is the answer for the words before it.
              </details>
            </li>
            <li>
              With {fewest.labelled} labels, the from-scratch model caught only{" "}
              {fewest.wordsCaught} of {data.testSpam} spam, yet its accuracy was{" "}
              {fewest.words}%. How?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Most messages are not spam: flagging nothing at all scores{" "}
                {data.flagNothing}%. Accuracy hides a model that has learned almost
                nothing, which is why this chapter counts mistakes and the next
                one takes accuracy apart.
              </details>
            </li>
            <li>
              A model learns to colour black-and-white photos, trained on colour
              photos turned grey. Which kind of learning is it?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Self-supervised: the colour photo is its own label. Nobody coloured anything by hand.
              </details>
            </li>
            <li>
              k-means made eight groups and one was {topShare}% spam. What did it
              take to know that?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Labels. The groups came with no names; the share was counted using
                the labels people gave. Unsupervised methods find the groups, and
                a person, or some labels, still says what they mean.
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
