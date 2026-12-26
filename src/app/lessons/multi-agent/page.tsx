import { readFileSync } from "node:fs";
import path from "node:path";
import { SplitTheWork } from "@/components/games/SplitTheWork";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { SplitReel } from "@/components/machines/SplitReel";
import type { CheckBeat } from "@/lib/check";
import { armOf, fmt, gap, type MultiData, SPLIT_NAMES, type SplitArm, splitView, type Versus } from "@/lib/game/splitTheWork";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("multi-agent")!;

export const metadata = lessonMetadata(lesson);

const d = readGameData<MultiData>("multi.json");
const v = splitView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "split-the-work.py"), "utf8");

const N = d.n;
const ARMS: SplitArm[] = ["one", "two", "agent", "split", "splitplus"];
const r = (a: SplitArm) => armOf(v, a);
const pts = (x: number) => (Math.round(100 * x) === 0 ? "0" : `${x < 0 ? "−" : "+"}${Math.abs(Math.round(100 * x))}`);
const plusOne = gap(d.arms.splitplus.ok, d.arms.one.ok);
const splitOne = gap(d.arms.split.ok, d.arms.one.ok);

const SOURCES: Source[] = [
  {
    title: "HotpotQA: A Dataset for Diverse, Explainable Multi-hop Question Answering",
    publisher: "Yang, Qi, Zhang and others (2018); the distractor set as published on Hugging Face",
    url: "https://huggingface.co/datasets/hotpotqa/hotpot_qa",
    used: `Chapter 23's first ${N} questions of the “bridge” kind (two facts, the second found through the first), and the library of 1,986 paragraphs they come with.`,
    licence: "CC BY-SA 4.0",
  },
  {
    title: "How we built our multi-agent research system",
    publisher: "Anthropic engineering blog (13 June 2025), opened 26 December 2026",
    url: "https://www.anthropic.com/engineering/multi-agent-research-system",
    used: "A lead agent with subagents for research, its gain over one agent on their own evaluation, the cost (about 15 times the tokens of a chat), and the warning that work where the agents depend on each other is a poor fit.",
  },
  {
    title: "Building effective agents",
    publisher: "Anthropic engineering blog (19 December 2024)",
    url: "https://www.anthropic.com/engineering/building-effective-agents",
    used: "The advice to start with the simplest fixed steps that work, and the names for splitting work among workers.",
  },
  {
    title: "Qwen2.5-1.5B-Instruct",
    publisher: "Qwen team, Alibaba (2024)",
    url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct",
    used: "The model in every role, here and in chapter 23's runs we compare with.",
    licence: "Apache 2.0",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "A team of agents, or one agent?",
    buckets: [
      { id: "team", label: "Worth trying a team" },
      { id: "one", label: "Start with one" },
    ],
    items: [
      { id: "a", text: "Research five competitors, each on its own sites, then compare them", bucket: "team" },
      { id: "b", text: "Find who directed a film, then where that person was born", bucket: "one" },
      { id: "c", text: "Compare five suppliers on price, delivery and reviews, each looked up on its own", bucket: "team" },
      { id: "d", text: "Fix a bug where each step depends on what the last one found", bucket: "one" },
    ],
    because: "Helpers can pay off when the parts are open-ended and can be done on their own, side by side. When each step needs the last one's answer, a team only adds hand-offs; one agent or fixed steps keep the whole story in one place. Either way, try the simple version first and measure.",
  },
  {
    kind: "choice",
    prompt: "Your team of agents answers worse than one agent did. The lead only reads each helper's short summary. What do you check first?",
    options: ["Whether more helpers would help", "What the summaries dropped that the answer needed", "Whether a different lead prompt sounds better"],
    answer: 1,
    because: "A hand-off keeps only what the helper chose to pass on. Read the runs that went wrong: if the fact was in a paragraph but not in the summary, change what is passed on, then measure again.",
  },
];

const Points = ({ g }: { g: Versus }) =>
  g.onlyA + g.onlyB === 0 ? (
    <span className="text-ink-faint">the same answers, question by question</span>
  ) : (
    <>
      {pts(g.mean)}{" "}
      <span className="text-ink-faint">
        ({pts(g.lo)} to {pts(g.hi)}){g.real ? "" : ", could be luck"}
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
const said = (g: Versus) => (g.real ? "a clear gap" : "a gap that could be luck");

export default function MultiAgentLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you choose",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Several agents: <span className="text-blue-text">when splitting the work pays</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">One small model, three roles: a lead and two helpers, in steps our code fixes. Here is one question, worked that way.</p>
          <SplitReel q={d.reel.q} q1={d.reel.q1} a1={d.reel.a1} q2={d.reel.q2} a2={d.reel.a2} answer={d.reel.answer} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <SplitTheWork view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="multi-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="multi-card" className="display-md">
        What it means on Monday: beat the simple version first
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        Qwen2.5-1.5B worked chapter 23&rsquo;s first {N}{" "}two-fact questions as a small team: a lead that splits each question into two smaller ones, and a helper that answers each from what our code&rsquo;s search finds for it. No role chooses a tool or loops; the steps are fixed, so this is the simplest form of a lead with helpers, not a team of free agents. We compared it with chapter 23&rsquo;s runs of the same model on the same questions.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-blue border-l-4 pl-3">
          <strong>1. The fixed team beat one agent.</strong>{" "}It got {r("split").right} right; one agent in a loop, searching as it chose, got {r("agent").right} ({said(v.gaps.agent)}; neither this comparison nor the next count was planned). One likely reason: the agent searched for only {d.agentSearched} of the {N} questions and otherwise answered without looking or said it did not know. It also read fewer paragraphs and wrote longer answers, so we cannot say which mattered.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>2. The simple versions kept up.</strong>{" "}Two searches in a fixed order, no lead and no helpers, got {r("two").right}: no clear gap from the team, though the true one could be anything from {Math.abs(Math.round(100 * v.gaps.two.lo))} in a hundred against the team to {Math.round(100 * v.gaps.two.hi)} for it. A single search, one call, got {r("one").right}; neither team setup clearly beat that either (not planned).
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>3. A team pays for its talking.</strong>{" "}It made {r("split").calls} model calls a question against {r("two").calls} for the workflow and {r("one").calls} for one search, read and wrote about {fmt(r("split").tokens)} tokens against {fmt(r("two").tokens)} and {fmt(r("one").tokens)}, and took about {r("split").seconds} seconds against {r("two").seconds}, one call after another.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>4. Decide what each hand-off carries.</strong>{" "}When the lead read the helpers&rsquo; paragraphs as well as their answers, the team got {r("splitplus").right}, against {r("split").right} ({said(v.gaps.plus)}), at about {fmt(r("splitplus").tokens)} tokens. Here the short answers lost little that we could measure; with longer findings, what a helper leaves out is where to look first.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>5. Split work that splits.</strong>{" "}These questions are a chain: the second fact is found through the first. And the lead often did not split them: in {d.seen.q2Most} its second smaller question repeated most of the question, and in {d.seen.oneHelperBoth} of the {r("split").both}{" "}where the helpers found both needed paragraphs, one helper&rsquo;s search found both. Anthropic reports that its research team of agents beat one agent on parts that can be done side by side, at about 15 times the tokens of a chat, and warns against work full of dependencies. A 1.5B model in every role says little about a large lead with helpers working in parallel; measure yours against one agent and fixed steps.
        </li>
      </ol>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: evals.</strong> Every chapter so far marked answers with a fixed rule. Next, a model marks them, and we measure how far to trust it.
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="Five ways, side by side" note={`${N} questions, one model.`}>
          <div className={P}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[0.75rem] leading-snug sm:text-[0.8125rem]">
                <caption className="label text-ink-faint pb-1 text-left">Right answers, both needed paragraphs among what was read, model calls and tokens read and written for each question</caption>
                <thead>
                  <tr className="border-ink/20 border-b">
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Way
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Right of {N}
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
                  {ARMS.map((a) => (
                    <tr key={a} className="border-ink/10 border-b last:border-0">
                      <th scope="row" className="py-1 pr-2 align-top font-normal">
                        {SPLIT_NAMES[a]}
                      </th>
                      <td className="data py-1 pr-2 align-top font-bold">{r(a).right}</td>
                      <td className="data py-1 pr-2 align-top">{r(a).both}</td>
                      <td className="data py-1 pr-2 align-top">{r(a).calls}</td>
                      <td className="data py-1 pr-2 align-top">{fmt(r(a).tokens)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Pairs, right answers, as planned: the team against two searches <Points g={v.gaps.two} />; the team with paragraphs against two searches <Points g={v.gaps.plusTwo} />; the team with paragraphs against the team <Points g={v.gaps.plus} />. Not planned: the team against one agent <Points g={v.gaps.agent} />; the team against one search <Points g={splitOne} />; the team with paragraphs against one search <Points g={plusOne} />. A point is one question in a hundred; the range is where the true gap probably lies, and could be luck means it holds zero, or the test says such a split would come by chance more than one time in twenty.
            </p>
            <p>
              The ways do not see the same paragraphs: each helper reads the 3 best for its question, {d.seen.distinct}{" "}different ones between the two on average because their searches overlap; the fixed workflow reads 4, one search 3, the agent 2 a search. Both seen counts the questions where the two needed paragraphs were among what was read; for the team that means by either helper, in separate calls, and the lead without paragraphs never saw them. Chapter 23&rsquo;s runs were made earlier the same day, with the same model, settings and marking.
            </p>
          </div>
        </Fold>

        <Fold title="How it works" note="The three roles, the prompts, luck.">
          <div className={P}>
            <p>
              <strong>1. The lead.</strong>{" "}It gets the question and &ldquo;To answer the question, what must be found out first? Reply with one short question.&rdquo; After the first helper answers, it gets the question, its first question and the answer, and &ldquo;Now, using that, what single question would give the final answer? Reply with one short question.&rdquo; Last, it answers from the two questions and their answers (and, in the second setup, the paragraphs the helpers read).
            </p>
            <p>
              <strong>2. The helpers.</strong>{" "}Our code searches the library by keywords (BM25, chapter 21) with the lead&rsquo;s question and gives the helper the 3 best paragraphs; it answers &ldquo;with a few words only&rdquo;. A helper is never shown the original question, but the lead often handed it nearly the whole thing: {d.seen.q2Same} second questions were the question itself, and {d.seen.q1Most} first and {d.seen.q2Most} second questions repeated four in five of its words or more. We counted these after the runs.
            </p>
            <p>
              <strong>3. One model.</strong>{" "}All three roles are the same Qwen2.5-1.5B, one prompt at a time, so the helpers ran one after the other. Real teams often run helpers side by side and use a bigger model as the lead.
            </p>
            <p>
              <strong>4. Luck.</strong>{" "}The same questions in each way, so we count the questions only one way gets right: the exact McNemar test with Newcombe&rsquo;s interval, as in chapter 21. The plan was written and committed before the runs, at the top of the script.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Your own paragraphs and questions, two ways.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              With no file it prints the prompts each role gets for a made-up question. With your own paragraphs and questions, and a server that speaks the usual chat format, it runs the fixed workflow and the team and counts right answers, calls, prompt tokens (not the tokens written) and the questions only one way got right. Python 3.9 or newer, nothing else.{" "}
              <a href="/code/split-the-work.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre tabIndex={0} role="region" aria-label="The script" className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">Your paragraphs and questions are sent to the address you give, so mind what is in them.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              A lead with four helpers costs 5 calls a question, each reading about 1,500 tokens. One agent averages 3 calls of 2,000. At 10,000 questions a day, how many more tokens does the team read?
              <Answer>Team: 5 × 1,500 = 7,500 a question; one agent: 3 × 2,000 = 6,000. That is 1,500 more a question, 15 million more a day. Worth it only if the team gets clearly more right on your own questions.</Answer>
            </li>
            <li>
              Your helpers each summarise what they found in one line for the lead. Half the wrong answers had the fact in a helper&rsquo;s paragraphs. What do you change?
              <Answer>What the helpers pass on: the paragraphs, or quotes from them, with the summary. Then measure again: more for the lead to read can help, or can bury the fact.</Answer>
            </li>
            <li>
              Which of these suits helpers working side by side: checking 30 job applications against the same list, or planning a trip where each booking depends on the last?
              <Answer>The applications: each can be checked on its own and the results gathered. The trip is a chain; one agent, or fixed steps, keeps every choice in view.</Answer>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="Two engineering write-ups.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <Out href="https://www.anthropic.com/engineering/multi-agent-research-system">Anthropic, How we built our multi-agent research system</Out>: a lead agent and subagents for research, what it gained, what it cost, and where it does not fit.
            </li>
            <li>
              <Out href="https://www.anthropic.com/engineering/building-effective-agents">Anthropic, Building effective agents</Out>: start with the simplest steps that work, and the patterns for splitting work.
            </li>
          </ul>
        </Fold>

        <Fold title="The words for it" note="What papers and manuals call the things on this page.">
          <dl className="prose-measure grid gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[1fr_1.4fr] sm:gap-y-1">
            {[
              ["several agents working on one task", "multi-agent system"],
              ["the agent that splits the work and answers", "lead agent, orchestrator"],
              ["an agent given one part", "subagent, worker"],
              ["what one agent passes to another", "hand-off"],
              ["a question whose second fact is found through the first", "multi-hop (bridge) question"],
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
