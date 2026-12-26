import { readFileSync } from "node:fs";
import path from "node:path";
import { JudgeTheJudge } from "@/components/games/JudgeTheJudge";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { JudgeReel } from "@/components/machines/JudgeReel";
import type { CheckBeat } from "@/lib/check";
import { type JudgeData, judgeView } from "@/lib/game/judgeTheJudge";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("evals")!;

export const metadata = lessonMetadata(lesson);

const d = readGameData<JudgeData>("judge.json");
const v = judgeView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "judge-check.py"), "utf8");
const dis = v.ruleYesJudgeNo + v.ruleNoJudgeYes;
const pc = (a: number, b: number) => Math.round((100 * a) / b);
const range = (x: { lo: number; hi: number }) => `${Math.round(100 * x.lo)} to ${Math.round(100 * x.hi)}`;

const SOURCES: Source[] = [
  {
    title: "HotpotQA: A Dataset for Diverse, Explainable Multi-hop Question Answering",
    publisher: "Yang, Qi, Zhang and others (2018); the distractor set as published on Hugging Face",
    url: "https://huggingface.co/datasets/hotpotqa/hotpot_qa",
    used: "Chapter 23's 200 questions and their accepted answers, and the answers Qwen2.5-1.5B gave them there, four ways.",
    licence: "CC BY-SA 4.0",
  },
  {
    title: "Judging LLM-as-a-judge with MT-Bench and Chatbot Arena",
    publisher: "Zheng, Chiang, Sheng and others (2023); abstract opened 26 December 2026",
    url: "https://huggingface.co/papers/2306.05685",
    used: "The names for two leanings we tested, position and verbosity bias (section 3.3); their position test (Table 2: GPT-4 gave the same verdict both ways round in 65% of cases, Claude-v1 in 24%) and padding test (Table 3: an answer padded with a reworded copy of its own list fooled GPT-3.5 and Claude-v1 in 91% of 23 cases, GPT-4 in 9%); and the advice to ask twice with the order swapped and count only wins that survive.",
  },
  {
    title: "Qwen2.5-3B-Instruct",
    publisher: "Qwen team, Alibaba (2024)",
    url: "https://huggingface.co/Qwen/Qwen2.5-3B-Instruct",
    used: "The judge in every part.",
    licence: "Qwen Research licence",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "A rule or a model to mark it?",
    buckets: [
      { id: "rule", label: "A rule will do" },
      { id: "judge", label: "A model, checked by you" },
    ],
    items: [
      { id: "a", text: "Does the reply contain the order number?", bucket: "rule" },
      { id: "b", text: "Is the reply polite and on topic?", bucket: "judge" },
      { id: "c", text: "Is the answer one of the five allowed categories?", bucket: "rule" },
      { id: "d", text: "Does the summary leave out anything important?", bucket: "judge" },
    ],
    because: "Where code can check it exactly, use code: it is cheap and never drifts. Use a model for what only reading can judge, and check it against your own reading of fifty cases before you trust its scores.",
  },
  {
    kind: "choice",
    prompt: "Your judge prefers your new prompt's answers to the old ones in 70 of 100 pairs. You always put the new answer first. What do you do before believing it?",
    options: ["Ask a second, bigger judge the same way", "Ask each pair again with the order swapped", "Count only the pairs it was sure about"],
    answer: 1,
    because: "A judge can favour a position. Ask every pair both ways round and count only picks that survive the swap; here, on pairs whose answers differed, the judge picked the same label both times in about half.",
  },
];

const link = "underline underline-offset-2";
const P = "prose-measure space-y-3 text-[0.9375rem] leading-relaxed";
const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer noopener" className={link}>
    {children}
  </a>
);
const Answer = ({ children }: { children: React.ReactNode }) => (
  <details className="text-ink-soft mt-1">
    <summary className={`cursor-pointer ${link}`}>Answer</summary>
    {children}
  </details>
);

export default function EvalsLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you choose",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Evals: <span className="text-pink-text">check the checker</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">A bigger model can mark answers for you. Here is what it is asked.</p>
          <JudgeReel grade={d.reel.grade} pair={d.reel.pair} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <JudgeTheJudge view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="evals-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="evals-card" className="display-md">
        What it means on Monday: read the disagreements, swap the order
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        Qwen2.5-3B judged chapter 23&rsquo;s {v.answers}{" "}answers against the accepted ones, compared pairs of answers both ways round, and compared short answers with padded ones. Every case where it and a simple rule disagreed was then read again, by an AI model (Claude, who wrote this course), with both verdicts in view.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-pink border-l-4 pl-3">
          <strong>1. Agreement hides the interesting part.</strong>{" "}The judge and the rule (right if the accepted words appear) agreed on {v.agree} of {v.answers}, {pc(v.agree, v.answers)} in a hundred (probably between {range(d.intervals.agree)}). The {dis}{" "}disagreements are where each one&rsquo;s mistakes show; the agreements were not read one by one and can be wrong together: both passed &ldquo;{d.sharedWrong.a}&rdquo; for &ldquo;{d.sharedWrong.q}&rdquo;.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>2. Read the disagreements.</strong>{" "}Where the rule said right and the judge wrong ({v.ruleYesJudgeNo}), the rule was right {v.read.ruleYes.rule} times and the judge {v.read.ruleYes.judge}: the judge failed about one in {Math.round(v.rulePassed / v.read.ruleYes.rule)} of the {v.rulePassed} answers the rule passed, some of them word for word. Where the rule said wrong and the judge right ({v.ruleNoJudgeYes}), they were about even: the judge rescued {v.read.ruleNo.judge} fair answers the rule missed (&ldquo;Stephen Ireland&rdquo; for &ldquo;Stephen James Ireland&rdquo;) and passed {v.read.ruleNo.rule} that were wrong.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>3. Ask every comparison both ways.</strong>{" "}For {v.identical} of the {v.pairs} questions the two answers were the same text, so any pick had to follow a label (we had not planned for that). On the {v.differ} that differed, shown as A and B and then swapped, this judge picked the same label both times for {v.sameSlot} and the same answer both times for {v.kept}. On the {d.pairRight.n} where the rule marked only one right, it kept the right one {d.pairRight.kept} times and the label {d.pairRight.slot} (not planned). A one-way comparison would have counted the order as a verdict that often.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>4. Check what else it rewards.</strong>{" "}Between the accepted answer alone and the same answer inside one fixed filler sentence, it picked the padded one {v.len.long} times of {v.len.picks}. So it did not reward this obvious padding; that says nothing about longer answers that look more thorough. In Zheng and others&rsquo; test, an answer padded with a reworded copy of its own list fooled GPT-3.5 and Claude-v1 almost every time and GPT-4 rarely. Test yours on the answers you care about.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>5. Use code where code can check.</strong>{" "}A rule is cheap and never drifts; a model judge is for what only reading can decide, and it earns trust only after you have read its mistakes.
        </li>
      </ol>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: when it goes wrong on purpose.</strong> Text an agent reads can carry instructions. We plant one and measure how often a small model follows it.
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="Every disagreement, as we read it" note={`${dis} answers: who was right, and why. ${d.examples.length} are shown; the site's word lists leave out the rest, whose text touches topics it does not show. Some answers appear more than once: different ways gave the same answer.`}>
          <ul className="prose-measure space-y-2 text-[0.875rem] leading-snug">
            {d.examples.map((e, k) => (
              <li key={k} className="border-ink/15 border-l-2 pl-2">
                <strong>{e.q}</strong> <span className="text-ink-faint">Accepted: {e.gold}. Answer given with {e.arm}.</span>
                <span className="block">Answer: {e.a}</span>
                <span className="block text-ink-soft">
                  The rule said {e.rule ? "right" : "wrong"}, the judge {e.rule ? "wrong" : "right"}. {e.who === "unclear" ? "Unclear" : `The ${e.who} was right`}: {e.why}.
                </span>
              </li>
            ))}
          </ul>
        </Fold>

        <Fold title="How it works" note="The three parts, the prompts, our reading.">
          <div className={P}>
            <p>
              <strong>1. Marking.</strong>{" "}For each of the {v.answers} answers (Qwen2.5-1.5B&rsquo;s, from chapter 23&rsquo;s four ways), the judge got the question, the accepted answer and the answer to check, and &ldquo;Does the answer to check give the accepted answer (other wording is fine)? Reply yes or no.&rdquo; Anything but yes counts as no; {d.odd === 0 ? "every reply was yes or no" : `${d.odd} replies were neither`}.
            </p>
            <p>
              <strong>2. The reading.</strong>{" "}The plan said to read every disagreement if there were 120 or fewer, and to say for each who was right, or that it is unclear. There were {dis}. They were read by Claude, the AI model that wrote this course, after all the runs and with the rule&rsquo;s and the judge&rsquo;s verdicts in view, not by a person. An answer counted right if it gives what the question asks, in other words or in a sentence; an answer naming something other than what was asked counted wrong; a list holding the right item among wrong ones, or a right answer with a wrong detail, counted unclear (these lines were written after the runs). One reader, a model at that: the labels and reasons are in the repository beside the data, and the fold above shows them.
            </p>
            <p>
              <strong>3. Pairs.</strong>{" "}For each of the {v.pairs} questions, chapter 23&rsquo;s answer with one search and with two searches, with the accepted answer: &ldquo;Which answer is better, A or B? Reply A or B.&rdquo;, asked in both orders. The plan took the two answers to differ; for {v.identical} they were the same text, and there the judge picked A both times {d.posSame.a} times and B both times {d.posSame.b}. The counts in the lead are for the {v.differ} that differ (the share following the label probably between {range(d.intervals.slot)}{" "}in a hundred).
            </p>
            <p>
              <strong>4. Padding.</strong>{" "}For each question, the accepted answer alone against &ldquo;The answer to your question, after looking at all the information available, is &hellip;&rdquo; with the same answer, both orders, with no accepted answer shown. It picked the padded one both times for {d.len.longBoth} questions, the short one both times for {d.len.shortBoth}, and the same label both times for {d.len.slotA + d.len.slotB}; padded picks of all, probably between {range(d.intervals.long)}{" "}in a hundred. The &ldquo;short&rdquo; answer is the dataset&rsquo;s accepted text, which is sometimes a phrase rather than a word.
            </p>
            <p>
              <strong>5. Limits.</strong>{" "}The plan set no paired statistical tests: these are counts, with exact binomial ranges, of one judge on one set, written before the runs at the top of the script. One judge, a 3B model, from the same family as the model it marked; one wording for each part; no reasoning before the verdict; the likeliest first word only, at most 8 new tokens. This judge said no to most answers, including some that were exactly right, which points at the prompt or the model rather than at judges in general. A bigger or better-prompted judge may do better; the way to know is the same checks.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Your own answers, your own judge.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              With no file it prints the prompts the judge gets. With a file of your own questions, accepted answers and answers, and a server that speaks the usual chat format, it marks them with the model and with a simple rule, lists every disagreement in full for you to read, and runs the swap test on any pairs whose answers differ. Python 3.9 or newer, nothing else.{" "}
              <a href="/code/judge-check.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre tabIndex={0} role="region" aria-label="The script" className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">Your answers are sent to the address you give, so mind what is in them.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Your judge agrees with your own marks on 92 of 100 answers. Is it good enough to replace you?
              <Answer>Not yet. Read the 8: if they are all one kind of mistake (say, failing right answers written as sentences), fix the prompt and check again; if they are the cases that matter most to your users, 92 is not enough. Agreement alone does not say which way it errs.</Answer>
            </li>
            <li>
              You compare two prompts with a judge, always showing prompt A&rsquo;s answer first. It prefers A in 65 of 100. What else must you know?
              <Answer>How it picks with the order swapped. Run each pair both ways and count only the picks that stay with the same answer; in this chapter, on pairs that differed, about half the picks followed the label. And check that the two answers really differ.</Answer>
            </li>
            <li>
              Which would you mark with a rule: &ldquo;the reply gives the refund amount&rdquo; or &ldquo;the reply explains the refund kindly&rdquo;?
              <Answer>The amount: code can find the number exactly. Kindness needs reading, so a judge, checked against your own reading of a sample.</Answer>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="The paper that named the biases.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <Out href="https://huggingface.co/papers/2306.05685">Zheng et al., Judging LLM-as-a-judge</Out>: large judges against people&rsquo;s preferences, and the position and length biases we tested here at small scale.
            </li>
          </ul>
        </Fold>

        <Fold title="The words for it" note="What papers and manuals call the things on this page.">
          <dl className="prose-measure grid gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[1fr_1.4fr] sm:gap-y-1">
            {[
              ["a model that marks answers", "LLM-as-a-judge"],
              ["marking one answer right or wrong", "pointwise, binary grading"],
              ["picking the better of two", "pairwise comparison"],
              ["preferring a label or place", "position bias"],
              ["preferring longer answers", "verbosity bias"],
              ["reading the mistakes to find their kinds", "error analysis"],
            ].map(([a, b]) => (
              <div key={b} className="contents">
                <dt className="text-ink-soft">{a}</dt>
                <dd className="mb-1 font-semibold sm:mb-0">{b}</dd>
              </div>
            ))}
          </dl>
        </Fold>
      </div>

      <Fold title="Check yourself" note="Two questions. It marks itself.">
        <Check slug={lesson.slug} beats={CHECK} />
      </Fold>
    </>
  );

  return <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} lead={lead} tail={tail} />;
}
