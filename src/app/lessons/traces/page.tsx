import { readFileSync } from "node:fs";
import path from "node:path";
import { ReadTheRecord } from "@/components/games/ReadTheRecord";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { RecordReel } from "@/components/machines/RecordReel";
import type { CheckBeat } from "@/lib/check";
import { recordView, type TracesData } from "@/lib/game/readTheRecord";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("traces")!;

export const metadata = lessonMetadata(lesson);

const d = readGameData<TracesData>("traces.json");
const v = recordView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "sort-runs.py"), "utf8");
const pts = (x: number) => Math.round(100 * Math.abs(x));
const words = (g: typeof v.gaps.fix, a: string, b: string) =>
  g.real ? `${pts(g.mean)} more in a hundred ${g.mean > 0 ? a : b}, probably between ${pts(g.lo)} and ${pts(g.hi)}; ${g.p < 0.01 ? "clear" : "just clear"}` : `${g.onlyA} right only ${a}, ${g.onlyB} only ${b}: could be luck`;

const SOURCES: Source[] = [
  {
    title: "HotpotQA: A Dataset for Diverse, Explainable Multi-hop Question Answering",
    publisher: "Yang, Qi, Zhang and others (2018); the distractor set as published on Hugging Face",
    url: "https://huggingface.co/datasets/hotpotqa/hotpot_qa",
    used: "Chapter 23's 200 two-fact questions, their accepted answers and the paragraphs searched; the stored records of chapter 23's agent runs on them.",
    licence: "CC BY-SA 4.0",
  },
  {
    title: "Qwen2.5-1.5B-Instruct and Qwen2.5-3B-Instruct",
    publisher: "Qwen team, Alibaba (2024)",
    url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct",
    used: "The agents whose records were sorted, and the 1.5B again for the fix.",
    licence: "Apache 2.0 (1.5B); Qwen Research licence (3B)",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Which fix fits which kind of failure?",
    buckets: [
      { id: "search", label: "It never searched" },
      { id: "found", label: "It searched, never saw the fact" },
      { id: "missed", label: "It saw the fact, answered wrong" },
    ],
    items: [
      { id: "a", text: "Make the first search for it", bucket: "search" },
      { id: "b", text: "Return more results per search", bucket: "found" },
      { id: "c", text: "Ask for a shorter, plainer answer", bucket: "missed" },
    ],
    because: "Each kind of failure points at a different part: the loop, the search, or the answering. Sorting the records first tells you which part to work on.",
  },
  {
    kind: "choice",
    prompt: "Your agent gets 60 of 100 right. You change its prompt and try five questions by hand; four look better. What next?",
    options: ["Ship it: four of five is good", "Run all 100 again and pair them", "Try five more questions by hand"],
    answer: 1,
    because: "Five questions cannot tell a fix from luck. Run the same 100, compare question by question, and keep the fix only if the gain is clear.",
  },
];

const link = "underline underline-offset-2";
const P = "prose-measure space-y-3 text-[0.9375rem] leading-relaxed";
const Answer = ({ children }: { children: React.ReactNode }) => (
  <details className="text-ink-soft mt-1">
    <summary className={`cursor-pointer ${link}`}>Answer</summary>
    {children}
  </details>
);

export default function TracesLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you choose",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Traces: <span className="text-pink-text">read the record</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">Keep every message an agent sends and gets. Then a wrong answer can be traced to where it went wrong.</p>
          <RecordReel q={d.reel.q} gold={d.reel.gold} answer={d.reel.answer} searches={d.reel.searches} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <ReadTheRecord view={v} />,
    },
  ];

  const k15 = v.kinds["1.5b"];
  const k3 = v.kinds["3b"];
  const lead = (
    <section aria-labelledby="traces-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="traces-card" className="display-md">
        What it means on Monday: keep the record, sort it, fix the biggest kind
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        Chapter 23 kept a record of every run of its agent: each message, each search and what came back. Here those records are sorted by where each run went wrong, the biggest kind is fixed as the plan said, and the fix is run on the same {v.n}{" "}questions.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-pink border-l-4 pl-3">
          <strong>1. Keep every message.</strong>{" "}A score says how often the agent was wrong; only the record says where. Save each run&rsquo;s messages, tool calls and what the tools returned, with the question, so any wrong answer can be read later.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>2. Sort before you fix.</strong>{" "}Of Qwen2.5-1.5B&rsquo;s {v.n - k15.right}{" "}wrong runs, {k15["no search"]}{" "}answered without searching at all, {k15["not found"]}{" "}searched but never saw both facts, and {k15["found, missed"]}{" "}saw both and still got it wrong. One kind was most of the problem.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>3. Each model fails its own way.</strong>{" "}The same agent run by Qwen2.5-3B on the first 100: {k3["no search"]}{" "}without a search, {k3["not found"]}{" "}searched without finding, {k3["found, missed"]}{" "}found and missed. Almost every one searched once and stopped: a better first search, or a second one, is where its fix would lie.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>4. Fix that kind, measure on the same questions.</strong>{" "}With our code making the first search, so that no run could skip it, the 1.5B went from {v.right.agent} right to {v.right.fix}{" "}({words(v.gaps.fix, "with the fix", "without it")}). After the search made for it, {v.after["not found"]}{" "}runs never saw both facts: that is the next kind to read.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>5. Read what the fix really did.</strong>{" "}After that first search the model answered at once, every time; it never searched again. Chapter 23&rsquo;s plainest setup, one search and an answer, got {v.right.one}, a count the fix matched on different questions ({words(v.gaps.one, "for the fixed agent", "for one search")}). The fixed agent wrote whole sentences, which our rule for right favours, and saw 2 paragraphs where one search saw 3. The score said the fix worked; the records say the loop was doing nothing.
        </li>
      </ol>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: putting it all together.</strong>{" "}A short checklist for shipping an agent, each step backed by a chapter&rsquo;s measurement.
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="How it works" note="The sort, the fix, what counts.">
          <div className={P}>
            <p>
              <strong>1. The records.</strong>{" "}Chapter 23 ran its agent (a search tool over a shared library of about 2,000 paragraphs, 2 paragraphs a search, up to 6 searches) on {v.n}{" "}HotpotQA questions with Qwen2.5-1.5B and on the first 100 with Qwen2.5-3B, and stored every run: the searches made, the messages (cut at 1,500 characters), the answer, and whether the two paragraphs the answer needs were both shown.
            </p>
            <p>
              <strong>2. The sort.</strong>{" "}Each run goes into the first kind that applies: right (the answer contains the accepted one, chapter 23&rsquo;s rule); answered without searching; searched, but the two paragraphs the answer needs were never both shown; both were shown and it is still wrong. No model is asked; it is a count over the stored runs, and &ldquo;never saw both&rdquo; comes from the flag stored with each run, not from rereading the messages. One run that wrote its search as bare text, which the agent could not read as a call, counts as answering without searching.
            </p>
            <p>
              <strong>3. The fix.</strong>{" "}The plan, written before the sort was counted, named a fix for each possible biggest kind: make the first search in code; return four paragraphs a search instead of two; or change the answer request to &ldquo;Answer with the name, date or number only, a few words at most.&rdquo; The sort picked the first. Our code searches with the question before the model&rsquo;s first turn; the model sees the result and may search again or answer, as before.
            </p>
            <p>
              <strong>4. What counts.</strong>{" "}Paired by question, exact McNemar and Newcombe&rsquo;s interval: the fix against the agent as it was, and against one search. Not planned: that the fixed agent never searched a second time, and chapter 23&rsquo;s two-search setup, which got {v.right.two}{" "}({words(v.gaps.two, "for two searches", "for the fixed agent")}). We knew before writing the plan that most of chapter 23&rsquo;s runs had not searched, so the choice of fix was all but known; the size of its effect was not.
            </p>
            <p>
              <strong>5. Limits.</strong>{" "}One small model on one set of questions, one fix. The rule for right passes any answer that contains the accepted words, so long answers gain: of 14 questions we read among the 50 only the fix got right, one was a wrong answer that happened to contain the accepted name (&ldquo;&hellip; is not mentioned in the provided information&rdquo;) and two were unclear. The fixed agent wrote longer answers than one search (up to 96 new tokens against 32), so the tie with one search is a tie of counts, not of answers. The sort trusts the dataset&rsquo;s marking of which paragraphs are needed.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Sort your own agent's records.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It reads the records that chapter 24&rsquo;s script writes with <code className="font-data">--trace</code>, one file a run, with a file of your questions and the answers they should get, and counts the runs by kind. With no files it sorts two made-up records. Python 3.9 or newer, nothing else.{" "}
              <a href="/code/sort-runs.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre tabIndex={0} role="region" aria-label="The script" className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Your support agent is wrong on 40 of 200 tickets. Its records show 25 where it looked up the wrong customer, 10 where it found the right one and misread the order, and 5 where it never looked anything up. Where do you start?
              <Answer>The look-up: 25 of the 40. Read a handful of those records to see why it picks the wrong customer (a vague query? two people with one name?), fix that, then run the same 200 again.</Answer>
            </li>
            <li>
              Your fix takes the agent from 120 right to 126 on the same 200 questions. Is it a fix?
              <Answer>Maybe not. Pair the runs by question: if 20 went from wrong to right and 14 from right to wrong, that is within luck. Keep it only if the paired test says clear, and read the 14 it broke.</Answer>
            </li>
            <li>
              What should a record hold so that you can sort it later?
              <Answer>The question, every message in order, each tool call with its arguments and what came back, the final answer, the model and settings, and the time and tokens. Without what the tools returned you cannot tell &ldquo;never found&rdquo; from &ldquo;found and missed&rdquo;.</Answer>
            </li>
          </ol>
        </Fold>

        <Fold title="The words for it" note="What papers and manuals call the things on this page.">
          <dl className="prose-measure grid gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[1fr_1.4fr] sm:gap-y-1">
            {[
              ["the record of one run", "trace"],
              ["one step in it, like a tool call", "span"],
              ["keeping and reading records", "observability"],
              ["sorting mistakes into kinds", "error analysis"],
              ["running the same tests after a change", "regression testing"],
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
