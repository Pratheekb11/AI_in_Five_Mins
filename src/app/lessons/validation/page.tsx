import { CallTheStop } from "@/components/games/CallTheStop";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import type { CheckBeat } from "@/lib/check";
import { bestOf, chanceOf, runOf, sizeRuns, STOP_RUN, type StopData } from "@/lib/game/callTheStop";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("validation")!;

export const metadata = lessonMetadata(lesson);

const data = readGameData<StopData>("validation.json");
const fmt = (n: number) => n.toLocaleString("en-GB");
const run = runOf(data, STOP_RUN);
const best = bestOf(run);
const end = run.curve.at(-1)!;
const sizes = sizeRuns(data);
const smallest = sizes[0];
const whole = sizes.at(-1)!;
const { lookup, bayes } = data.leak;
const fresh = data.leak.test - data.leak.copies;

const SOURCES: Source[] = [
  {
    title: "Alice's Adventures in Wonderland",
    publisher: "Lewis Carroll, via Project Gutenberg",
    url: "https://www.gutenberg.org/ebooks/11",
    used: `Chapter 1's model trained on slices of the first ${fmt(data.corpus.train)} letters; the next ${fmt(data.corpus.validation)} held back for validation, the last ${fmt(data.corpus.test)} for test.`,
    licence: "Public domain",
  },
  {
    title: "SMS Spam Collection v.1",
    publisher: "Almeida, Gómez Hidalgo & Yamakami",
    url: "https://archive.ics.uci.edu/dataset/228/sms+spam+collection",
    used: `The test set of ${fmt(data.leak.test)} texts, split into the ${data.leak.copies} that also appear word for word in training and the ${fmt(fresh)} that do not.`,
    licence: "Free to use with attribution to the authors' 2011 paper",
  },
  {
    title: "Early Stopping: But When?",
    publisher: "Lutz Prechelt, in Neural Networks: Tricks of the Trade (Springer, 2012)",
    url: "https://doi.org/10.1007/978-3-642-35289-8_5",
    used: "Stopping on a validation set, and why its curve is noisy enough to need a rule.",
  },
  {
    title: "Leakage and the Reproducibility Crisis in ML-based Science",
    publisher: "Kapoor & Narayanan (Patterns, 2023)",
    url: "https://arxiv.org/abs/2207.07048",
    used: "Duplicates shared between training and test sets are one of the common kinds of leakage that inflate reported results.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Which block of data does each job?",
    buckets: [
      { id: "train", label: "Training", hint: "it learns from this" },
      { id: "val", label: "Validation", hint: "you choose with this" },
      { id: "test", label: "Test", hint: "you report this, once" },
    ],
    items: [
      { id: "weights", text: "Adjusting the model's numbers, step by step", bucket: "train" },
      { id: "stop", text: "Deciding which step to stop at", bucket: "val" },
      { id: "settings", text: "Picking between two learning rates", bucket: "val" },
      { id: "report", text: "The score you put in the final report", bucket: "test" },
    ],
    because: `The model learns from training data. Every choice you make, like when to stop, is a choice made by looking at validation data, so validation stops being a fair score. Test data stays shut until the end, for one honest number. On ${fmt(run.trainChars)} letters, validation said stop at step ${fmt(best.step)}.`,
  },
  {
    kind: "choice",
    prompt: "A filter scores 100% on part of your test set. What do you check first?",
    options: [
      "Whether those examples were in training",
      "Whether it is ready to ship to everyone",
      "Whether to drop the rest of the test set",
    ],
    answer: 0,
    because: `${data.leak.copies} of the ${fmt(data.leak.test)} SMS test texts were also in training, word for word. A filter that only memorises scored 100% on them and caught ${lookup.fresh.caught} of ${lookup.fresh.spam} spam on the rest.`,
  },
];

export default function ValidationLesson() {
  const beats: Beat[] = [
    {
      id: "hook",
      cta: "Now you call it",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Better at practice, <span className="text-pink-text">worse at the job</span>
          </h1>
          <p className="text-ink-soft text-[0.9375rem] leading-snug">
            In chapter 1, a model given too little text started copying Alice.
            Train for long enough on too little and it memorises its practice
            pages instead of learning the language. Its score on
            those pages keeps rising. The only way to see it go wrong is to keep
            some pages back that it never trains on, and watch those.
          </p>
          <p className="text-ink-soft text-[0.9375rem] leading-snug">
            Those held-back pages are the <strong>validation set</strong>. A
            third block, the <strong>test set</strong>, stays shut until the very
            end.
          </p>
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <CallTheStop data={data} />,
    },
  ];

  const tail = (
    <>
      <section aria-labelledby="val-rules" className="plate prose-measure mb-4 space-y-3 p-4 sm:p-5">
        <h2 id="val-rules" className="display-md">
          Three blocks, two habits
        </h2>
        <ul className="space-y-2 text-[0.9375rem] leading-snug">
          <li><strong>Split before you train.</strong> Training data to learn from, validation data to choose with (when to stop, which settings), test data to report once at the end. Here: {fmt(data.corpus.train)}, {fmt(data.corpus.validation)} and {fmt(data.corpus.test)} letters of Alice.</li>
          <li><strong>Stop when validation stops improving.</strong> On {fmt(run.trainChars)} letters, the held-back chance peaked at {best.heldOut.toFixed(1)}% at step {fmt(best.step)}, and fell to {chanceOf(end[2]).toFixed(1)}% by step {fmt(end[0])} while practice climbed to {chanceOf(end[1]).toFixed(0)}%. Keep the best checkpoint, not the last.</li>
          <li><strong>More data pushes memorising later.</strong> With {fmt(smallest.trainChars)} letters the best step was {fmt(bestOf(smallest).step)}; with the whole training block it was {fmt(bestOf(whole).step)} of {fmt(data.model.steps)}, still improving.</li>
          <li><strong>Check the test set for copies.</strong> {data.leak.copies} of {fmt(data.leak.test)} SMS test texts were in training word for word. A memoriser scored {lookup.all.accuracy}% on the whole test and caught {lookup.fresh.caught} spam among the {fmt(fresh)} fresh texts. Naive Bayes, which learns word patterns, moved from {bayes.all.accuracy}% to {bayes.fresh.accuracy}%: real skill survives the check.</li>
        </ul>
        <p className="text-[0.9375rem] leading-snug">
          Choose with validation, report with test, and open the test only once.
        </p>
      </section>
      <div data-section="deeper" className="space-y-4">
        <Fold title="At work: both habits, in code" note="Drop copies across the split; keep the best checkpoint.">
          <div className="prose-measure space-y-3">
        <pre className="bg-paper-sunk border-ink/15 overflow-x-auto rounded-[2px] border p-2.5 text-[0.75rem] leading-snug"><code className="font-data">{`# 1. copies across the split inflate the test score
leaked = set(train_texts) & set(test_texts)
print(len(leaked), "test examples also in training")
test_texts = [t for t in test_texts if t not in leaked]

# 2. keep the checkpoint with the lowest validation loss
best, best_state, waited = float("inf"), None, 0
for epoch in range(max_epochs):
    train_one_epoch(model)
    val = validation_loss(model)
    if val < best:
        best, best_state, waited = val, copy.deepcopy(model.state_dict()), 0
    else:
        waited += 1
        if waited >= patience:   # validation is noisy: wait a few checks
            break
model.load_state_dict(best_state)`}</code></pre>
          </div>
        </Fold>
        <Fold title="Where the percentages come from" note="Loss, and the chance it stands for.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              Every {data.model.every} steps the model reads {fmt(data.model.evalPositions)} positions
              of its own pages and {fmt(data.model.evalPositions)} of the held-back block, and
              records its average loss: minus the log of the probability it put on the
              letter that really came next.
            </p>
            <p>
              The game prints <em>e</em> to the minus that loss. That is the geometric
              mean of those probabilities: the typical chance it gave the real next
              letter. A loss of {best.loss.toFixed(2)} is {best.heldOut.toFixed(1)}%; a loss
              of {end[2].toFixed(2)} is {chanceOf(end[2]).toFixed(1)}%.
            </p>
            <p>
              Mission 1 counts any step within 3% of the best chance as the best: the
              checks use a sample, so neighbouring steps differ by noise.
            </p>
          </div>
        </Fold>
        <Check slug={lesson.slug} beats={CHECK} />
      </div>
    </>
  );

  return <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} tail={tail} />;
}
