import { readFileSync } from "node:fs";
import path from "node:path";
import { LoopOrLine } from "@/components/games/LoopOrLine";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { AgentLoopReel } from "@/components/machines/AgentLoopReel";
import type { CheckBeat } from "@/lib/check";
import { type AgentData, ARM_NAMES, type ArmName, count, fmt, gap, loopView, type Versus } from "@/lib/game/loopOrLine";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("agents")!;

export const metadata = lessonMetadata(lesson);

/* Every mark stays on the server; the game gets a small view of them. */
const d = readGameData<AgentData>("agents.json");
const v = loopView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "agent-or-workflow.py"), "utf8");

/* Every number the copy quotes, read off the runs. */
const N = d.n;
const NC = d.nCheck;
const ARMS: ArmName[] = ["closed", "one", "two", "agent"];
const right = (a: ArmName) => count(d.arms[a].ok);
const wide = (a: ArmName) => count(d.arms[a].f1);
const both = (a: ArmName) => count(d.arms[a].both);
const tokens = (a: ArmName) => Math.round(d.arms[a].tokensIn + d.arms[a].tokensOut);
const first = (s: string) => s.slice(0, NC);
const agentOne = gap(d.arms.agent.ok, d.arms.one.ok);
const checkAgentOne = gap(d.check.agent.ok, d.check.one.ok);
const mainAgentOne = gap(first(d.arms.agent.ok), first(d.arms.one.ok));
const searched = count(d.agent.searched);
const searched3 = count(d.check.searched);
const searchedMain = count(first(d.agent.searched));
const pts = (x: number) => (Math.round(100 * x) === 0 ? "0" : `${x < 0 ? "−" : "+"}${Math.abs(Math.round(100 * x))}`);
const ends = (g: { lo: number; hi: number }) => `${pts(g.lo)} to ${pts(g.hi)}`;

const SOURCES: Source[] = [
  {
    title: "HotpotQA: A Dataset for Diverse, Explainable Multi-hop Question Answering",
    publisher: "Yang, Qi, Zhang and others (2018); the dataset as published on Hugging Face, opened 26 December 2026",
    url: "https://huggingface.co/datasets/hotpotqa/hotpot_qa",
    used: `${N} of its “bridge” questions from the distractor validation set, each with its accepted answer, its two needed paragraphs and eight that nearly fit; all ${fmt(d.library)} paragraphs pooled into one library. The paper's abstract: questions that need several documents.`,
    licence: "CC BY-SA 4.0",
  },
  {
    title: "Building effective agents",
    publisher: "Anthropic, Engineering (19 December 2024, opened 26 December 2026)",
    url: "https://www.anthropic.com/engineering/building-effective-agents",
    used: "The two words: workflows, where LLMs and tools follow code paths set in advance, and agents, where the model directs its own process and tool use. Agents are usually just a model using tools in a loop, with stopping conditions such as a maximum number of turns. Start with the simplest solution.",
  },
  {
    title: "Building more effective AI agents",
    publisher: "Anthropic, YouTube",
    url: "https://www.youtube.com/watch?v=uhJJgc-0iTQ",
    used: "A talk on the same subject. We checked that it exists (YouTube oEmbed, 26 December 2026), but have not watched it.",
  },
  {
    title: "ReAct: Synergizing Reasoning and Acting in Language Models",
    publisher: "Yao and others (2022)",
    url: "https://huggingface.co/papers/2210.03629",
    used: "A model that writes reasoning and actions in turns, tested among others on HotpotQA with a simple Wikipedia search (all question types, not the given paragraphs). Abstract only.",
  },
  {
    title: "Qwen2.5-1.5B-Instruct and Qwen2.5-3B-Instruct",
    publisher: "Qwen team, Alibaba (2024)",
    url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct",
    used: "The two models, with the tool format their chat template carries. The 3B is published under the Qwen Research licence.",
    licence: "Apache 2.0 (1.5B)",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Which fits each job better?",
    buckets: [
      { id: "flow", label: "A workflow", hint: "your code sets the steps" },
      { id: "agent", label: "An agent", hint: "the model picks its steps" },
    ],
    items: [
      { id: "a", text: "Every support email: find the order, look up its status, draft a reply", bucket: "flow" },
      { id: "b", text: "Fix a failing test in a codebase you have never seen", bucket: "agent" },
      { id: "c", text: "Summarise each new contract, then flag the clauses on a fixed list", bucket: "flow" },
      { id: "d", text: "Research a question whose sources and number of steps you cannot know in advance", bucket: "agent" },
    ],
    because: "When you can write the steps down, write them as code: cheaper, faster, easier to test. An agent can earn its cost where the steps depend on what each one turns up, and then it needs a limit, a log, and a race against the best workflow you can write, as in this chapter.",
  },
  {
    kind: "choice",
    prompt: "Your agent answers 70 of 100 test questions; a two-step workflow answers 74 of the same 100. What do you look at first?",
    options: ["Switch to a bigger model for the agent", "The questions only one of them got right", "Raise the agent's limit on tool calls"],
    answer: 1,
    because: "74 against 70 may be luck, so first count the questions only one of them got right (chapter 21's test). Then read the agent's runs on those: did it skip a search, search for the wrong words, stop too early? That tells you what to change.",
  },
];

type Line = { name: React.ReactNode; cells: React.ReactNode[] };
function Table({ caption, first, cols, rows, bold }: { caption: string; first: string; cols: string[]; rows: Line[]; bold?: number }) {
  const cell = "py-1 pr-1.5 align-top sm:pr-2";
  return (
    <table className="w-full text-left text-[0.75rem] leading-snug sm:text-[0.8125rem]">
      <caption className="label text-ink-faint pb-1 text-left">{caption}</caption>
      <thead>
        <tr className="border-ink/20 border-b">
          <th scope="col" className="hidden py-1 pr-2 align-bottom font-semibold sm:table-cell sm:w-[32%]">
            {first}
          </th>
          {cols.map((x) => (
            <th key={x} scope="col" className="py-1 pr-1.5 align-bottom text-[0.6875rem] font-semibold sm:pr-2 sm:text-[0.8125rem]">
              {x}
            </th>
          ))}
        </tr>
      </thead>
      {rows.map((row, i) => (
        <tbody key={i} className="border-ink/10 border-b last:border-0">
          <tr className="sm:hidden">
            <th scope="rowgroup" colSpan={cols.length} className="pt-1.5 font-semibold">
              {row.name}
            </th>
          </tr>
          <tr>
            <th scope="row" className={`hidden font-normal sm:table-cell ${cell}`}>
              {row.name}
            </th>
            {row.cells.map((x, k) => (
              <td key={k} className={`${cell} data ${k === bold ? "font-bold" : ""}`}>
                {x}
              </td>
            ))}
          </tr>
        </tbody>
      ))}
    </table>
  );
}
const Points = ({ g }: { g: Versus }) => (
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

export default function AgentsLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you choose",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            What an agent is: <span className="text-teal-text">a model, a tool, a loop, a reason to stop</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">Chapter 22&rsquo;s round trip, run again and again until the model decides it is done.</p>
          <AgentLoopReel question={d.show.q} call={d.show.call} found={d.show.found} answer={d.show.answer} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <LoopOrLine view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="agents-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="agents-card" className="display-md">
        What it means on Monday: start with a workflow
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        We asked a small model, Qwen2.5-1.5B, {N} questions that each need two facts from a library of {fmt(d.library)} paragraphs, four ways, with one prompt we did not tune. Take the steps, not the counts: a larger model or a better prompt may score higher.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-teal border-l-4 pl-3">
          <strong>1. Write the steps down if you can.</strong> From memory it got {right("closed")} right. With one search our code ran first, {right("one")}; with a second search for a follow-up the model wrote, {right("two")}. Fixed steps are cheap to run and easy to test.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>2. An agent is the same parts in a loop the model steers.</strong> Given the search tool and free rein, it got {right("agent")}: <Points g={agentOne} /> points against one search. It searched in only {searched} of {N} runs, and answered the rest without looking (or said it did not know).
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>3. Always race the agent against the plain workflow</strong>, on the same questions, counting right answers, model calls and tokens. Here the 1.5B agent was cheap ({d.arms.agent.calls} calls a question) only because it rarely searched; freedom is not skill.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>4. Log what it does, not only what it says.</strong> How often each tool is called, how often it stops at the limit, and which questions it never searched for. The {N - searched} runs without a search were most of the story here.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>5. A bigger model is not a fix by itself.</strong> Qwen2.5-3B, on the first {NC}, searched in {searched3} runs (the 1.5B in {searchedMain}), but once in {d.check.searches["1"] ?? 0} of them, and as an agent got {count(d.check.agent.ok)} against {count(d.check.one.ok)} with one search ({checkAgentOne.real ? (checkAgentOne.mean > 0 ? "more, just past our bar" : "fewer, just past our bar") : "a gap that could be luck"}, in a check we added on {NC} questions). Each agent search returned 2 paragraphs where one search gave 3, which may explain part of that. Chapter 24 changes one part of the loop at a time, the paragraph count among them.
        </li>
      </ol>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: build one.</strong> The whole loop in under a hundred lines of your own, with real runs read message by message.
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="Four ways, side by side" note={`${N} questions, one model.`}>
          <div className={P}>
            <Table
              caption={`Of ${N} questions: right, right by shared words, both needed paragraphs seen; per question, model calls and tokens`}
              first="Way"
              cols={["Right", "Shared words", "Both seen", "Calls", "Tokens"]}
              bold={0}
              rows={ARMS.map((a) => ({ name: ARM_NAMES[a], cells: [right(a), wide(a), a === "closed" ? "–" : both(a), d.arms[a].calls, fmt(tokens(a))] }))}
            />
            <p>
              Right: the answer contains the accepted one as whole words, in lower case without punctuation. The shared-words count takes answers that share at least half their words with the accepted one (token F1, as in SQuAD). The two rules lean opposite ways on long answers: &ldquo;contains&rdquo; credits a long sentence or a list that happens to hold the answer (most of the agent&rsquo;s right answers are sentences), and shared words punishes it. The agent&rsquo;s answers were the longest, so its true count sits between the two. &ldquo;Both seen&rdquo;: both paragraphs the question needs were put in front of the model at some point.
            </p>
            <p>
              Pairs, right answers, as planned: one search against memory <Points g={v.gaps.search} />; two searches against one <Points g={v.gaps.second} /> (4 paragraphs against 3, so the follow-up query and the extra paragraph both count); the agent against one search <Points g={agentOne} /> and against two <Points g={v.gaps.agent} />. A point is one question in a hundred.
            </p>
          </div>
        </Fold>

        <Fold title="What the agent did" note={`${N} runs, read by what happened.`}>
          <div className={P}>
            <p>
              Searches in a run: {Object.entries(d.agent.searches).sort(([a], [b]) => Number(a) - Number(b)).map(([k, n]) => `${k} in ${n}`).join(", ")}. Right when it searched: {d.agent.okSearched} of {searched}; when it did not: {d.agent.okNot} of {N - searched}. Every run ended with an answer before the limit; calls our code could not read: {d.agent.unreadable}, though once a search call written without the model&rsquo;s tags counted as the answer.
            </p>
            <p>
              When it did search, it nearly always searched once and then answered: in {searched - both("agent")} of its {searched} runs with a search, the paragraphs it saw never held both facts the question needs. The workflow&rsquo;s second step forced the follow-up that the agent left out (both facts seen in {both("two")} runs, against {both("agent")}).
            </p>
            <ul className="space-y-2">
              {d.examples.slice(0, 3).map((e) => (
                <li key={e.q} className="border-ink/15 border-l-2 pl-2 text-[0.875rem] leading-snug">
                  <strong>{e.q}</strong> <span className="text-ink-faint">Accepted: {e.gold}.</span>
                  <br />
                  One search: {e.one} <span className="text-ink-faint">({e.ok.one ? "right" : "wrong"})</span>
                  <br />
                  Agent{e.searched ? "" : ", no search"}: {e.agent} <span className="text-ink-faint">({e.ok.agent ? "right" : "wrong"})</span>
                </li>
              ))}
            </ul>
          </div>
        </Fold>

        <Fold title="A larger model" note={`Qwen2.5-3B on the first ${NC} questions.`}>
          <div className={P}>
            <Table
              caption={`Of the first ${NC} questions: right answers, and agent runs with a search`}
              first="Model"
              cols={["One search", "Agent", "Searched"]}
              rows={[
                { name: "Qwen2.5-1.5B", cells: [count(first(d.arms.one.ok)), count(first(d.arms.agent.ok)), searchedMain] },
                { name: "Qwen2.5-3B", cells: [count(d.check.one.ok), count(d.check.agent.ok), searched3] },
              ]}
            />
            <p>
              Agent against one search: <Points g={checkAgentOne} /> on the 3B, <Points g={mainAgentOne} /> on the 1.5B over the same {NC}. The 3B searched in every run, but {Object.entries(d.check.searches).sort(([a], [b]) => Number(a) - Number(b)).map(([k, n]) => `${k} time${k === "1" ? "" : "s"} in ${n}`).join(", ")}: one search of 2 paragraphs, where the workflow gave 3. {NC} questions is few, so a gap of a few could be luck.
            </p>
          </div>
        </Fold>

        <Fold title="How it works" note="The library, the search, the loop, the stop, luck.">
          <div className={P}>
            <p>
              <strong>1. The questions.</strong>{" "}HotpotQA&rsquo;s &ldquo;bridge&rdquo; questions name one thing and ask about another that you reach through it (the father of a composer, then when he died). Each comes with the two paragraphs that answer it and eight that nearly fit. We pooled all of them, so a search can also bring up another question&rsquo;s paragraphs.
            </p>
            <p>
              <strong>2. The search.</strong> BM25 by keywords, as in chapter 21: the best 3 paragraphs for one search, 2 per search otherwise, each with its title, cut at 120 words.
            </p>
            <p>
              <strong>3. The loop.</strong>{" "}The agent gets the question with &ldquo;Use the search tool as often as you need. When you know, answer with a few words only.&rdquo; The tool is described as searching &ldquo;the library of encyclopedia paragraphs&rdquo;; nothing says the answer is only there. Each turn, our code reads the model&rsquo;s reply: a call to search, in the model&rsquo;s tags, runs it and sends 2 paragraphs back as the tool&rsquo;s result; anything else is the answer (once, a call written without the tags). One prompt, no examples and no thinking step as in ReAct, nothing tuned: a different prompt could change how often it searches.
            </p>
            <p>
              <strong>4. The stop.</strong> After 6 searches the tool is taken away and the model is told to answer from what it has. A call our code could not read gets one message back, then the model must answer.
            </p>
            <p>
              <strong>5. Luck.</strong>{" "}The same questions in each arm, so we count the questions only one arm gets right: the exact McNemar test with Newcombe&rsquo;s interval, as in chapter 21. &ldquo;Could be luck&rdquo; means the range holds zero or the test is above one in twenty. The plan was written before the runs, at the top of the script.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Your notes, your questions, four ways.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              With no files it shows, on a made-up library, why a question that needs two facts needs two searches. With a folder of notes, a file of questions with their answers, and a server that speaks the usual chat format, it runs the four ways of this chapter and counts right answers, model calls, searches and tokens. It needs Python 3.9 or newer and nothing else.{" "}
              <a href="/code/agent-or-workflow.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">Your questions and the paragraphs it finds are sent to the address you give, so mind what is in them.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Your agent makes on average 4 model calls per question, each reading about 1,500 tokens; the workflow makes 2 calls of 800. At 10,000 questions a day, how many more tokens does the agent read?
              <Answer>Agent: 4 × 1,500 = 6,000 a question; workflow: 2 × 800 = 1,600. The difference, 4,400 a question, is 44 million tokens a day. It has to buy you right answers to be worth it.</Answer>
            </li>
            <li>
              Your agent hits its limit of 6 tool calls in a third of its runs. Name two things that could be going on, and how you would tell them apart.
              <Answer>It may be looping: searching the same words again (read the queries in the logs; repeats give it away). Or the tasks may truly need more steps (the runs that hit the limit are wrong more often, and the queries move on each time). The first calls for a better tool reply or prompt, the second for a higher limit or a workflow that does the known steps.</Answer>
            </li>
            <li>
              In this chapter the agent searched in {searched} of {N} runs. Write one change to try, and say how you would know it worked.
              <Answer>For example, tell it in the instructions to search before every answer, or make the first search a fixed step and let the agent take over from there. It worked if, on the same {N} questions, it searches more often and gets clearly more right, with the right-answer pairs tested as in chapter 21, and the token count did not grow beyond what the gain is worth.</Answer>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="An article, a talk, a paper, a dataset.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <Out href="https://www.anthropic.com/engineering/building-effective-agents">Anthropic, Building effective agents</Out>: workflows and agents, the common patterns, and when to use neither.
            </li>
            <li>
              <Out href="https://www.youtube.com/watch?v=uhJJgc-0iTQ">Anthropic, Building more effective AI agents</Out> (YouTube): a talk. We checked that it exists, but have not watched it.
            </li>
            <li>
              <Out href="https://huggingface.co/papers/2210.03629">Yao et al., ReAct</Out>: interleaving reasoning and actions, tested among others on HotpotQA with a Wikipedia search instead of given paragraphs.
            </li>
            <li>
              <Out href="https://huggingface.co/datasets/hotpotqa/hotpot_qa">HotpotQA</Out>: the other question types, and the setting where the paragraphs are not given.
            </li>
          </ul>
        </Fold>

        <Fold title="The words for it" note="What papers and manuals call the things on this page.">
          <dl className="prose-measure grid gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[1fr_1.4fr] sm:gap-y-1">
            {[
              ["steps your code sets", "workflow, chain, pipeline"],
              ["the model picks its steps in a loop", "agent, agentic loop"],
              ["a question that needs one fact to find the next", "multi-hop question, bridge question"],
              ["the limit on turns", "max iterations, step budget"],
              ["thinking and acting in turns", "ReAct"],
              ["one record of a run", "trace, trajectory"],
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
