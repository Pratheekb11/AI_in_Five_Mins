import { readFileSync } from "node:fs";
import path from "node:path";
import { TuneTheLoop } from "@/components/games/TuneTheLoop";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { FiftyLinesReel } from "@/components/machines/FiftyLinesReel";
import type { CheckBeat } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { type Message, PART_NAMES, type PartName, type PartsData, tuneView, type Versus } from "@/lib/game/tuneTheLoop";

const lesson = getLesson("first-agent")!;

export const metadata = lessonMetadata(lesson);

/* Every mark stays on the server; the game gets a small view of them. */
const d = readGameData<PartsData>("agent-parts.json");
const v = tuneView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "first-agent.py"), "utf8");

const N = d.n;
const PARTS: PartName[] = ["limit2", "limit12", "noerrors", "nonames", "three"];
const pts = (x: number) => (Math.round(100 * x) === 0 ? "0" : `${x < 0 ? "−" : "+"}${Math.abs(Math.round(100 * x))}`);
const ends = (g: { lo: number; hi: number }) => `${pts(g.lo)} to ${pts(g.hi)}`;
const last = d.runs[d.runs.length - 1];
const answerOf = (run: Message[]) => run[run.length - 1].content;
const queryOf = (run: Message[]) => {
  const c = run.find((m) => m.call)?.call ?? "";
  try {
    return (JSON.parse(c) as { query?: string }).query ?? c;
  } catch {
    return c;
  }
};
const foundOf = (run: Message[]) => (run.find((m) => m.role === "tool")?.content ?? "").split("\n\n");
const searchesOf = (run: Message[]) => run.filter((m) => m.call).length;

/* What changed before each run, and what its record showed. Written from the four records below. */
const STEPS_TAKEN: { change: string; saw: string }[] = [
  {
    change: "The script as first written: each paragraph of a file is a paragraph, headings included; 2 paragraphs a search.",
    saw: "One search. Half of what came back was a heading line. The answer gave the signing date, not the end date, and named the tenant as the person to tell.",
  },
  {
    change: "A heading now goes with the paragraph after it.",
    saw: "One search. The paragraph about whom to tell came back, and the answer named the agent and Ana Petrov, which is right as far as it goes. It still gave no end date, missed the break clause (six months, two months' notice in writing), and did not search again.",
  },
  {
    change: "The instructions now say: check that what you found answers every part of the question, and search again for a missing part.",
    saw: "One search again. The answer said the lease ends on the day it was signed: a date made up from the one date it had.",
  },
  {
    change: "Each search now returns 3 paragraphs: not a fix read from run 3, but the change we were measuring on 100 questions at the time. The paragraph it needed ranked sixth, so 3 could not reach it.",
    saw: "One search. The third paragraph was about the deposit. The answer named the right person to tell and said the end date is in the lease agreement.",
  },
];

const SOURCES: Source[] = [
  {
    title: "HotpotQA",
    publisher: "Yang, Qi, Zhang and others (2018); as published on Hugging Face",
    url: "https://huggingface.co/datasets/hotpotqa/hotpot_qa",
    used: `The first ${N} of chapter 23's questions, its library and its right-answer rule, for the measured changes.`,
    licence: "CC BY-SA 4.0",
  },
  {
    title: "Building effective agents",
    publisher: "Anthropic, Engineering (19 December 2024, opened 26 December 2026)",
    url: "https://www.anthropic.com/engineering/building-effective-agents",
    used: "An agent as a model using tools in a loop, with stopping conditions such as a maximum number of turns; and its advice to put care into the tools and their documentation.",
  },
  {
    title: "Qwen2.5-3B-Instruct",
    publisher: "Qwen team, Alibaba (2024)",
    url: "https://huggingface.co/Qwen/Qwen2.5-3B-Instruct",
    used: "The model in every run of this chapter, run on our computer with its own tool format: inside chapter 23's script for the 100 questions, and behind a small local server of ours for the recorded runs.",
    licence: "Qwen Research licence",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Your agent gave a wrong answer. Where in its record would you look first for each of these?",
    buckets: [
      { id: "query", label: "What it searched for", hint: "the call" },
      { id: "result", label: "What came back", hint: "the tool's message" },
      { id: "answer", label: "What it did next", hint: "the last reply" },
    ],
    items: [
      {
        id: "a",
        text: "It searched for a word that is not in your notes",
        bucket: "query",
      },
      {
        id: "b",
        text: "The right paragraph was never returned",
        bucket: "result",
      },
      {
        id: "c",
        text: "It had half the answer and stopped searching",
        bucket: "answer",
      },
      {
        id: "d",
        text: "A heading took one of the result slots",
        bucket: "result",
      },
    ],
    because: "A record of every message lets you put the fault in one place: the words of the search, what the tool sent back, or what the model did with it. Each needs a different fix.",
  },
  {
    kind: "choice",
    prompt: "After a change, your agent gets the one question you were watching right. What do you do before you keep the change?",
    options: ["Keep it, the record shows it worked", "Measure it on many known questions", "Try the same question twice more"],
    answer: 1,
    because:
      "One question, one run, can go either way by luck or by an accident of wording. In this chapter, taking the titles out of the search results gave 30 right answers against 26 on a hundred questions: it looks like a gain, and the test says it could well be luck (6 questions against 2). Measure on many, and test the difference.",
  },
];

const Points = ({ g }: { g: Versus }) =>
  g.onlyA + g.onlyB === 0 ? (
    <span className="text-ink-faint">the same answers, question by question</span>
  ) : (
    <>
      {pts(g.mean)}{" "}
      <span className="text-ink-faint">
        ({ends(g)}){g.real ? "" : ", could be luck"}
      </span>
    </>
  );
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

function Record({ run }: { run: Message[] }) {
  return (
    <ol className="space-y-1">
      {run.map((m, i) => (
        <li key={i} className={`border-l-4 pl-2 text-[0.8125rem] leading-snug ${m.role === "tool" ? "border-teal" : m.role === "assistant" ? "border-pink" : "border-blue"}`}>
          <span className="text-ink-faint font-semibold">{m.role === "tool" ? "tool" : m.role === "assistant" ? "model" : "you"}: </span>
          <span className="font-data [overflow-wrap:anywhere] whitespace-pre-wrap">{m.call ? `search ${m.call}` : m.content}</span>
        </li>
      ))}
    </ol>
  );
}

export default function FirstAgentLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you choose",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Build your first agent, <span className="text-blue-text">and read what it did</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">Five parts, under a hundred lines in all. Here is each part, and what it did in a real run.</p>
          <FiftyLinesReel
            run={{
              paras: d.notes.length,
              found: foundOf(last)
                .map((p) => p.slice(0, 70))
                .join(" / "),
              call: `search(${JSON.stringify(queryOf(last))})`,
              messages: last.length,
              answer: answerOf(last),
            }}
          />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <TuneTheLoop view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="first-agent-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="first-agent-card" className="display-md">
        What it means on Monday: keep the record, then measure
      </h2>
      <p className="text-[0.9375rem] leading-snug">We ran the script below with Qwen2.5-3B on a small folder of made-up notes, read each run, and changed one thing at a time. Then we measured the same kind of changes on {N} questions with known answers.</p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-blue border-l-4 pl-3">
          <strong>1. The loop is short; write it yourself once.</strong> A library, one tool, one call to the model, a loop that runs the tool and sends back the result, and two ways to stop. Frameworks wrap these same parts.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>2. Record every message.</strong> In each of our {d.runs.length} runs the record showed where it went wrong: a heading that took a result slot, a search whose words missed the paragraph with the end date, an answer made from half the facts.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>3. One question proves nothing.</strong> Our three changes each made sense, and the watched question still had no end date after {d.runs.length} runs. On {N} questions, taking the titles out looked like a gain ({v.parts.nonames.right} against {v.base.right}), and the test says it could be luck.
          Measure each change on many questions with known answers.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>4. Tune what the runs actually use.</strong> On {N} questions, a limit of 2 or 12 searches instead of 6 changed {v.parts.limit2.gap.onlyA + v.parts.limit2.gap.onlyB + v.parts.limit12.gap.onlyA + v.parts.limit12.gap.onlyB === 0 ? "no answer at all" : "little"}: only {v.base.again} runs searched more
          than once.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>5. Finding is not answering.</strong> With 3 paragraphs a search instead of 2, both facts a question needs reached the model in {v.parts.three.both} runs of {N} instead of {v.base.both}; right answers{" "}
          {v.base.right === v.parts.three.right ? `stayed at ${v.base.right}` : `went from ${v.base.right} to ${v.parts.three.right}`}. And the fixed one-search workflow, seeing both facts in {v.workflow.both}, got {v.workflow.right}. Count what the tool found and what the model made of it separately, as chapter 21 did
          for search.
        </li>
      </ol>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: memory.</strong> What an agent should carry from one conversation to the next, and when remembering makes answers worse.
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="The script" note="Under a hundred lines, nothing to install.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              Give it a folder of notes, a question, and a server that speaks the usual chat format with tools: a local model, or a hosted one with your key. <code className="font-data">--trace</code> writes the record of the run, one message a line; <code className="font-data">--limit</code> sets the stop.{" "}
              <a href="/code/first-agent.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre tabIndex={0} role="region" aria-label="The script" className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">Your question and the paragraphs it finds are sent to the address you give, so mind what is in them.</p>
          </div>
        </Fold>

        <Fold title="Four runs, read one by one" note="The made-up notes, one question, a change before each run after the first.">
          <div className={P}>
            <p>
              The question: &ldquo;{d.runs[0][0].content.split("\n")[0]}&rdquo; The notes: three made-up files, {d.notes.length} paragraphs (they are in{" "}
              <a href="/code/first-agent-notes/lease.md" className={link}>
                lease.md
              </a>
              ,{" "}
              <a href="/code/first-agent-notes/contacts.md" className={link}>
                contacts.md
              </a>{" "}
              and{" "}
              <a href="/code/first-agent-notes/bills.md" className={link}>
                bills.md
              </a>
              ). The answer is in them: the lease runs twelve months from 1 March 2026, a break clause allows leaving after six months with two months&rsquo; notice, and notices go to Ana Petrov at Harbour Lettings.
            </p>
            <ol className="list-decimal space-y-3 pl-5">
              {d.runs.map((run, i) => (
                <li key={i} className="space-y-1">
                  <p>
                    <strong>Changed:</strong> {STEPS_TAKEN[i].change}
                  </p>
                  <p>
                    <strong>
                      Searched {searchesOf(run)} time
                      {searchesOf(run) === 1 ? "" : "s"}
                    </strong>
                    , for &ldquo;{queryOf(run)}&rdquo;. <strong>The record showed:</strong> {STEPS_TAKEN[i].saw}
                  </p>
                  <details>
                    <summary className={`cursor-pointer ${link} text-[0.875rem]`}>The whole record</summary>
                    <Record run={run} />
                  </details>
                </li>
              ))}
            </ol>
            <p>
              The paragraph that gives the lease&rsquo;s length says &ldquo;It runs for twelve months from 1 March 2026&rdquo;: its subject is &ldquo;It&rdquo;, not &ldquo;the lease&rdquo;, so it holds none of the model&rsquo;s search words except through the file name glued to every paragraph. For the model&rsquo;s
              query it ranked sixth of {d.notes.length}. Most natural rewordings (&ldquo;when does the lease end&rdquo;, &ldquo;lease term&rdquo;) miss it too; its own words (&ldquo;runs&rdquo;, &ldquo;months&rdquo;) would find it. The break clause, which answers &ldquo;leave early&rdquo;, says &ldquo;break&rdquo; and
              &ldquo;notice&rdquo;, and was never found either. Keyword search fails on such word mismatches; a search by meaning (chapter 21) might help, and we did not test it here. One run is one run: what to keep is decided on many questions, below.
            </p>
            <p>
              How they ran: our small local server, likeliest token, at most 256 new tokens, the default limit of 6. Run 1 took about four minutes. The first try at run 2 gave up after the script&rsquo;s wait of 300 seconds, because the computer was busy with other runs; we added the{" "}
              <code className="font-data">--wait</code> setting and ran it again with 1,200 seconds, and runs 3 and 4 with 1,500. The saved earlier versions of the script have that setting too, since we added it to them before saving them; nothing else changed.
            </p>
          </div>
        </Fold>

        <Fold title="The parts, measured" note={`Qwen2.5-3B as an agent, ${N} questions, one change at a time.`}>
          <div className={P}>
            <p>Chapter 23&rsquo;s questions and library, the first {N}. Each row changes one part from the agent as it was there, and is compared with it on the same questions.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[0.75rem] leading-snug sm:text-[0.8125rem]">
                <caption className="label text-ink-faint pb-1 text-left">Of {N} questions: right answers, runs with 2 or more searches, runs that saw both needed paragraphs, model calls and tokens a question</caption>
                <thead>
                  <tr className="border-ink/20 border-b">
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Agent
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Right
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      2+ searches
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Both seen
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Calls
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Tokens
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { name: "As in chapter 23", r: v.base },
                    ...PARTS.map((p) => ({
                      name: PART_NAMES[p],
                      r: v.parts[p],
                    })),
                  ].map(({ name, r }) => (
                    <tr key={name} className="border-ink/10 border-b last:border-0">
                      <th scope="row" className="py-1 pr-2 align-top font-normal">
                        {name}
                      </th>
                      <td className="data py-1 pr-2 align-top">{r.right}</td>
                      <td className="data py-1 pr-2 align-top">{r.again}</td>
                      <td className="data py-1 pr-2 align-top">{r.both}</td>
                      <td className="data py-1 pr-2 align-top">{r.calls}</td>
                      <td className="data py-1 pr-2 align-top">{r.tokens}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Against the agent as it was, right answers:{" "}
              {PARTS.map((p, i) => (
                <span key={p}>
                  {PART_NAMES[p].toLowerCase()} <Points g={v.parts[p].gap} />
                  {i < PARTS.length - 1 ? "; " : "."}
                </span>
              ))}{" "}
              &ldquo;As in chapter 23&rdquo;: at most 6 searches, 2 paragraphs a search with their titles, an error message for a broken call. Its limit counts searches; the script above counts model turns, which is close but not the same when one turn holds several calls. The one-search workflow on the same model and
              questions (not in our plan): {v.workflow.right} right, both paragraphs seen {v.workflow.both}; the 3-paragraph agent against it, <Points g={v.workflow.gap} />. Broken calls it could not read: {d.base.unreadable} in the agent as it was, so taking away the error message had nothing to act on. Both needed
              paragraphs seen: {v.base.both} as it was, {v.parts.three.both} with 3 paragraphs a search.
            </p>
          </div>
        </Fold>

        <Fold title="How it works" note="The server, the record, the stop, luck.">
          <div className={P}>
            <p>
              <strong>1. The server.</strong>{" "}Any address that takes the usual chat request with a list of tools and answers with tool calls. Ours was a small script that runs Qwen2.5-3B on this computer with its own tool format and turns its tagged calls into that answer; a hosted model works the same with a key.
            </p>
            <p>
              <strong>2. The record.</strong>{" "}Every message, yours, the model&rsquo;s and the tool&rsquo;s, in order. It is the trace that chapter 31 builds on: the thing you read first when a run goes wrong.
            </p>
            <p>
              <strong>3. The stop.</strong>{" "}The script counts every turn with the tool, a broken call too, so a model that keeps writing bad calls still stops. After the limit it takes the tool away and asks for an answer from what it has.
            </p>
            <p>
              <strong>4. Luck.</strong>{" "}The same {N}{" "}questions for each change, so we count those only one version gets right: the exact McNemar test with Newcombe&rsquo;s interval, as in chapter 21. The changes were planned before chapter 23&rsquo;s runs, for the 1.5B; after those runs showed the 1.5B rarely
              searching, we moved them to the 3B, and added the 3-paragraph change while the first change was running. Both changes to the plan are dated at the top of chapter 23&rsquo;s script. The search tool&rsquo;s description still said &ldquo;the 2 best paragraphs, each with its title&rdquo; when it returned 3,
              or no titles. The comparison with the one-search workflow was not planned.
            </p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Your agent loops: in the record, it searches for the same words five times. Name two changes, one to the tool and one to the loop.
              <Answer>To the tool: when a query repeats, say so in the result (&ldquo;You searched this already; try other words.&rdquo;). To the loop: stop or warn after the second identical call, and log it, so you can count how often it happens.</Answer>
            </li>
            <li>
              A run with the 3B took from four to over ten minutes on our computer, which was busy with other work, for two model calls. What would you measure before putting such an agent in front of users?
              <Answer>Time and tokens per question on many questions, not one: the share that answers within the time a user will wait, and the cost at your expected volume. Then whether a smaller model, a workflow, or fewer tokens a call (chapter 30) keeps the right answers.</Answer>
            </li>
            <li>
              In the parts table, why did a limit of 12 change nothing, and what would make it matter?
              <Answer>Only {v.base.again} runs searched more than once, so almost no run came near 6, let alone 12. It would matter for an agent that searches more: a stronger model, or instructions and a tool that lead it to search again (and then you would check it does not loop).</Answer>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="An article, and your own notes.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <Out href="https://www.anthropic.com/engineering/building-effective-agents">Anthropic, Building effective agents</Out>, especially its appendix on writing tools for a model.
            </li>
            <li>Run the script on your own folder with five questions you know the answers to, keep each record, and change one thing at a time.</li>
          </ul>
        </Fold>

        <Fold title="The words for it" note="What papers and manuals call the things on this page.">
          <dl className="prose-measure grid gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[1fr_1.4fr] sm:gap-y-1">
            {[
              ["the record of a run", "trace, trajectory, transcript"],
              ["the loop", "agent loop, tool loop"],
              ["the most turns", "max iterations, max steps"],
              ["the tool's message", "tool result, observation"],
              ["the code that wraps these parts", "agent framework, SDK"],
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
