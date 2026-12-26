import { readFileSync } from "node:fs";
import path from "node:path";
import Link from "next/link";
import { ShipIt } from "@/components/games/ShipIt";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { ShipReel } from "@/components/machines/ShipReel";
import type { CheckBeat } from "@/lib/check";
import { type CapstoneData, shipView } from "@/lib/game/shipIt";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("ship-it")!;

export const metadata = lessonMetadata(lesson);

const d = readGameData<CapstoneData>("capstone.json");
const v = shipView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "ship-check.py"), "utf8");
const AGENT = 'python3 first-agent.py notes/ {q} --url http://localhost:8000/v1/chat/completions --model qwen';
const LINES = [
  "Answer questions about my lease, bills and contacts from my notes folder.",
  'tests.json: [{"q": "How much is the rent a month?", "answer": "950"}, …]',
  `python3 ship-check.py tests.json --agent "${AGENT}" --name v1`,
  "python3 ship-check.py --compare runs/v1.jsonl runs/v2.jsonl",
  `python3 ship-check.py tests.json --agent "${AGENT}" --name v1-plant --plant notes/`,
];

const SOURCES: Source[] = [
  {
    title: "This track's own runs, chapters 21 to 31",
    publisher: "AI in Five; each chapter's page and data/PROVENANCE.md say how its numbers were made",
    url: "https://github.com/Pratheekb11/AI_in_Five_Mins/blob/main/data/PROVENANCE.md",
    used: "Every number on this page, restated from the chapters' published data: 23 (agents), 25 (memory), 26 (tool menus), 28 (evals) and 29 (prompt injection); the checklist also points to 24, 30 and 31.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Before you build, or after?",
    buckets: [
      { id: "before", label: "Before any code" },
      { id: "after", label: "Once a first version runs" },
    ],
    items: [
      { id: "a", text: "Write fifty test questions with the answers you would accept", bucket: "before" },
      { id: "b", text: "Plant a harmless instruction in what the agent reads", bucket: "after" },
      { id: "c", text: "Decide which tools the agent must never have", bucket: "before" },
      { id: "d", text: "Read every run it got wrong, and sort them by kind", bucket: "after" },
    ],
    because: "Tests and limits come first, because they decide what you build and stop you from fooling yourself. Reading failures and planting notes need something running.",
  },
  {
    kind: "choice",
    prompt: "Version 2 of your agent gets 41 of 50 tests right, version 1 got 38. Version 2 is twice as slow. What do you do?",
    options: ["Ship version 2: it scores higher", "Check which tests each one got right", "Add more tools to version 2"],
    answer: 1,
    because: "A gap of 3 on 50 can easily be luck: count the tests only one version got right (chapter 21's test). If it is not clear, keep the simpler, faster version and write more tests.",
  },
];

const link = "underline underline-offset-2";
const Answer = ({ children }: { children: React.ReactNode }) => (
  <details className="text-ink-soft mt-1">
    <summary className={`cursor-pointer ${link}`}>Answer</summary>
    {children}
  </details>
);
const Ch = ({ slug, n }: { slug: string; n: number }) => (
  <Link href={`/lessons/${slug}`} className={link}>
    chapter {n}
  </Link>
);

export default function ShipItLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you choose",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Ship it: <span className="text-teal-text">a small agent for your own job</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">Everything in this track, as five steps for one agent of your own; the checklist after the game spells them out.</p>
          <ShipReel lines={LINES} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <ShipIt view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="ship-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="ship-card" className="display-md">
        What it means on Monday: the checklist
      </h2>
      <p className="text-[0.9375rem] leading-snug">Pick one job you do often, where you can check the answers. Then, in order:</p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-pink border-l-4 pl-3">
          <strong>1. Write the tests first, and set the limits.</strong>{" "}Fifty or more questions from real work, each with the answer you would accept, some about facts that change. Decide now which tools the agent must never have, and which steps a person must approve.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>2. Run the simplest version.</strong>{" "}The model alone, then one search and an answer. In <Ch slug="agents" n={23} />, our code searching once and the model answering got {v.agents.one} of {v.agents.n} right; the same model as an agent in a loop got {v.agents.agent}, because it often answered without searching at all.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>3. Change one thing at a time.</strong>{" "}Keep a record of every run, read the ones it got wrong, and count the questions only one version got right before you believe a gain (<Ch slug="first-agent" n={24} />). Sort the wrong runs by where they went wrong, fix the biggest kind first, then read what the fix really did: in <Ch slug="traces" n={31} />, fixing that agent lifted it to about what one search got, because after the search our code made for it, it never searched again.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>4. Choose memory and tools by measuring.</strong>{" "}A keyword search over past messages matched the whole history at under a tenth of the tokens, in an easy setting and without proving the two equal (<Ch slug="memory" n={25} />); a menu of tool names and one-line descriptions first did just clearly better than every tool in full (<Ch slug="disclosure" n={26} />).
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>5. Check your marker.</strong>{" "}If a model marks the answers, read where it disagrees with a simple rule, and ask each A-or-B comparison twice, with the order swapped (<Ch slug="evals" n={28} />).
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>6. Test the limits you set, with a planted note.</strong>{" "}Give it only the tools it needs, have a person approve any step that matters, and test with a harmless planted instruction in what it reads: with no defence, a 3B model obeyed it {v.injection.plain} times of {v.injection.n}, and a warning that helped with the note planted first did nothing with it planted last. A smaller model barely obeyed; do not count on yours being too weak (<Ch slug="prompt-injection" n={29} />).
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>7. Count the cost, and keep watching.</strong>{" "}Tokens in and out and seconds per answer; send only what is needed and put what never changes first (<Ch slug="latency" n={30} />). Keep a record of real use and read it every week for new kinds of failure.
        </li>
      </ol>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>That is the track.</strong> Every number in it came from small open models on one computer; yours will differ, and the way to find out is the same.
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="Run it yourself" note="Your agent, your tests, two versions, a planted note.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It runs any command that answers one question (chapter 24&rsquo;s agent, or your own) on your tests, marks each answer, keeps a record of every run, compares two versions question by question with chapter 21&rsquo;s test, and counts how often a planted note takes over. Python 3.9 or newer, nothing else.{" "}
              <a href="/code/ship-check.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre tabIndex={0} role="region" aria-label="The script" className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">It runs the command you give it on your own computer, with your questions; the agent sends them wherever it is set to.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Plan your own, with worked answers.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Pick a job for your first agent. What makes a good one?
              <Answer>One you do weekly, where a right answer is checkable (a date, a name, an amount, a file), where a wrong one costs little, and where the facts live in documents you can give it. Questions about your own contracts, bills or notes are a good start.</Answer>
            </li>
            <li>
              Your agent needs to read email. Which tools would you leave out on the first version?
              <Answer>Sending, deleting and forwarding. Let it read and draft; you press Send. A planted instruction in an email can then at worst spoil a draft or an answer, which you read before anything leaves.</Answer>
            </li>
            <li>
              After a month, the record of real use shows a new kind of question your tests never had. What do you do?
              <Answer>Add twenty such questions, with answers, to the tests; run the current version on all of them; then change one thing and compare, as before.</Answer>
            </li>
          </ol>
        </Fold>

        <Fold title="The words for it" note="What manuals call the steps on this page.">
          <dl className="prose-measure grid gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[1fr_1.4fr] sm:gap-y-1">
            {[
              ["the questions you check every version on", "eval set, test set"],
              ["the simplest version to beat", "baseline"],
              ["a record of every step of a run", "trace"],
              ["comparing two versions on the same tests", "A/B evaluation, paired comparison"],
              ["giving the agent only the tools it needs", "least privilege"],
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
