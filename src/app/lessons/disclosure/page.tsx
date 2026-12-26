import { readFileSync } from "node:fs";
import path from "node:path";
import { TheShortList } from "@/components/games/TheShortList";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { ShortListReel } from "@/components/machines/ShortListReel";
import type { CheckBeat } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { armOf, type DisclosureData, fmt, LIST_NAMES, type ListArm, shortListView, type Versus } from "@/lib/game/theShortList";

const lesson = getLesson("disclosure")!;

export const metadata = lessonMetadata(lesson);

const d = readGameData<DisclosureData>("disclosure.json");
const v = shortListView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "short-list.py"), "utf8");

const N = d.n;
const ARMS: ListArm[] = ["all", "names", "names3"];
const r = (a: ListArm) => armOf(v, a);
const pts = (x: number) => (Math.round(100 * x) === 0 ? "0" : `${x < 0 ? "−" : "+"}${Math.abs(Math.round(100 * x))}`);

const SOURCES: Source[] = [
  {
    title: "Berkeley Function Calling Leaderboard (BFCL), version 3",
    publisher: "Patil, Mao, Yan and others, UC Berkeley (dataset card, opened 26 December 2026)",
    url: "https://huggingface.co/datasets/gorilla-llm/Berkeley-Function-Calling-Leaderboard",
    used: `The requests, their functions and their accepted calls: all ${N} of “multiple” (two to four functions, one right), with others from other requests added to make ${d.tools}, the same lists as chapter 22. We marked calls the way its checker does, simplified.`,
    licence: "Apache 2.0",
  },
  {
    title: "Equipping agents for the real world with Agent Skills",
    publisher: "Anthropic engineering blog (16 October 2025), opened 26 December 2026",
    url: "https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills",
    used: "How a skill is laid out (a folder with a SKILL.md whose name and description load first, the body and other files only when needed), and the name for this: progressive disclosure.",
  },
  {
    title: "Model Context Protocol specification: Tools (version 2025-06-18)",
    publisher: "The Model Context Protocol project; read from its source on GitHub, 26 December 2026",
    url: "https://modelcontextprotocol.io/specification/2025-06-18/server/tools",
    used: "How a client asks a server for its tools: tools/list returns each tool's name, description and full input schema at once, so any shorter menu is the client's own doing.",
    licence: "MIT",
  },
  {
    title: "Qwen2.5-1.5B-Instruct",
    publisher: "Qwen team, Alibaba (2024)",
    url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct",
    used: "The model in every run: choosing from the menu, and writing the call.",
    licence: "Apache 2.0",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Show it up front, or only when asked for?",
    buckets: [
      { id: "front", label: "In every prompt" },
      { id: "later", label: "Only when the model asks" },
    ],
    items: [
      { id: "a", text: "The one-line description of each of 40 tools", bucket: "front" },
      { id: "b", text: "A 2,000-word guide to filling in one rare form", bucket: "later" },
      { id: "c", text: "The rule that the agent never sends email without asking", bucket: "front" },
      { id: "d", text: "Every parameter of a reporting tool used once a month", bucket: "later" },
    ],
    because: "What the model needs to choose, and rules that must always hold, go in every prompt. Long details of one tool or one task can wait until the model picks it; then measure that it still picks well.",
  },
  {
    kind: "choice",
    prompt: "Your agent picks its tool from a menu of names. It keeps calling search_files when it should call search_web. What do you change first?",
    options: ["Send every tool in full with each request", "Make each menu line say when to use it", "Use a bigger model"],
    answer: 1,
    because: "The menu line is all it has to choose from. Make each say what the tool does and when to use it, then measure the picks again on your requests before reaching for more tokens or a bigger model.",
  },
];

const Points = ({ g }: { g: Versus }) =>
  g.onlyA + g.onlyB === 0 ? (
    <span className="text-ink-faint">the same calls, request by request</span>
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

export default function DisclosureLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you choose",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Skills and tool menus: <span className="text-teal-text">show the model less, then more</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">An agent with many tools reads every one in full on every request. Here is another way.</p>
          <ShortListReel q={d.reel.q} menu={d.reel.menu} more={d.reel.more} step1={d.reel.step1} call={d.reel.call} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <TheShortList view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="disclosure-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="disclosure-card" className="display-md">
        What it means on Monday: a short menu first, details on demand, and measure the picks
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        We gave Qwen2.5-1.5B {N} requests from the Berkeley Function Calling Leaderboard, each with {d.tools}{" "}functions to choose from and one right, three ways: every function in full up front (its one-line description and all its parameters); a menu of names and descriptions first, then the chosen one in full; a menu, then up to three in full. In this data each description is a single sentence, so the menu held back the parameters, which are most of a definition.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-teal border-l-4 pl-3">
          <strong>1. Every tool in the prompt is paid for on every request.</strong>{" "}Up front, the prompt came to about {fmt(r("all").tokens)} tokens a request; the menu way, both prompts together, about {fmt(r("names").tokens)}, about a fifth. With each new tool the menu grows by a line, not by a full definition. Two costs go the other way: the menu way makes a second call, and a fixed list of tools at the start of every prompt is the part a provider can cache.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>2. Here the menu way did better, not worse.</strong>{" "}Right calls: {r("all").right} up front, {r("names").right} the menu way{v.gaps.names.real ? `, just clear (${v.gaps.names.onlyA} requests right only that way, ${v.gaps.names.onlyB} only up front; one request either way would change the verdict)` : ", a gap that could be luck"}. It differs in two things at once, a separate step to choose and fewer tools in view when writing the call, and we did not test them apart. Not planned: on the {d.bothHit.n} requests where both ways chose the right function, {d.bothHit.all} calls were right up front and {d.bothHit.names} the menu way, so most of the gain came in writing the call. A bigger model may lose less to a long list; test yours.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>3. The menu line is all it has to choose by.</strong>{" "}From the one-line menu it named the right function in {r("names").hit} of {N}. Every request here had a right tool and the step asked for one name; we did not test requests no tool fits, where a menu that demands a pick could do worse. Write each line to say what the tool does and when to use it.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>4. A wider short list did not add much here.</strong>{" "}Naming up to three and reading all of them had the right one among them in {r("names3").hit} and got {r("names3").right} right calls, against {r("names").right} naming one{v.gaps.three.real ? ", a clear gap" : ", a gap that could be luck"}, at about {fmt(r("names3").tokens)} tokens instead of {fmt(r("names").tokens)}.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>5. Skills build this in; with MCP it is your choice.</strong>{" "}A skill loads only its name and description until the model needs its instructions. An MCP server hands your program every tool&rsquo;s full definition, parameters included; how much of that the model sees is up to your code. Test the choice on your own requests.
        </li>
      </ol>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: several agents.</strong> Split a question among helpers, each with its own search and its own short prompt, and measure whether it beats one agent, and what it costs.
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="Three ways, side by side" note={`${N} requests, one model.`}>
          <div className={P}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[0.75rem] leading-snug sm:text-[0.8125rem]">
                <caption className="label text-ink-faint pb-1 text-left">Right calls, the right function chosen, prompt tokens and typical seconds for each request</caption>
                <thead>
                  <tr className="border-ink/20 border-b">
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Way
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Right of {N}
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Right function
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Tokens
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Seconds
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ARMS.map((a) => (
                    <tr key={a} className="border-ink/10 border-b last:border-0">
                      <th scope="row" className="py-1 pr-2 align-top font-normal">
                        {LIST_NAMES[a]}
                      </th>
                      <td className="data py-1 pr-2 align-top font-bold">{r(a).right}</td>
                      <td className="data py-1 pr-2 align-top">{r(a).hit}</td>
                      <td className="data py-1 pr-2 align-top">{fmt(r(a).tokens)}</td>
                      <td className="data py-1 pr-2 align-top">{r(a).seconds}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Pairs, right calls, as planned: the menu way against every tool in full up front <Points g={v.gaps.names} />; up to three against every tool in full <Points g={v.gaps.names3} />; up to three against one <Points g={v.gaps.three} />. A point is one request in a hundred; the range is where the true gap probably lies, and could be luck means it holds zero, or the test says such a split would come by chance more than one time in twenty.
            </p>
            <p>
              Right function means: up front, the call named it; the menu way, the menu step named it (up to three, it was among them). Not planned: on the {d.bothHit.n} requests where both of the first two ways chose the right function, right calls were {d.bothHit.all} up front and {d.bothHit.names} the menu way. These two counts are not planned, and they measure choosing differently: up front, the call named the function; the menu way, the first step did. Up front matches chapter 22&rsquo;s {d.tools}-function arm within a request (that one asked four prompts at a time, this one alone). Tokens are prompt tokens only; the menu way also writes a short answer in its first step. Seconds are the median on one computer&rsquo;s processor, one request at a time; part of the up-front run overlapped other work on that computer, so its average ({d.arms.all.seconds}) is higher than typical. Three pairs at once, with no correction for that, so treat a just-clear gap with care.
            </p>
          </div>
        </Fold>

        <Fold title="How it works" note="The lists, the two steps, luck.">
          <div className={P}>
            <p>
              <strong>1. The lists.</strong>{" "}Each of the leaderboard&rsquo;s {N} &ldquo;multiple&rdquo; requests comes with two to four functions, one right. We added functions from other requests to make {d.tools}, the same lists as chapter 22. Most added ones have nothing to do with the request, so this is easier than a real agent&rsquo;s tools, which often overlap.
            </p>
            <p>
              <strong>2. Up front.</strong>{" "}All {d.tools}{" "}functions in full, descriptions and parameters, in the model&rsquo;s own tool format; one call.
            </p>
            <p>
              <strong>3. The menu way.</strong>{" "}Step 1: the request, then &ldquo;These functions are available:&rdquo; and one line each, the name and the first sentence of its description (here nearly always the whole description), then &ldquo;Which one function would you use for this request? Reply with its name only.&rdquo; Step 2: the request again, with only the named function in full, parameters and all. A name not on the menu ends the request as a miss. Up to three works the same way, asking &ldquo;Which functions might you need for this request? Reply with the names of up to 3 functions, one a line, nothing else.&rdquo; and giving all of them in full, in menu order. Names must match the menu exactly. The first sentence was cut at a full stop, which shortened a few descriptions at &ldquo;U.S.&rdquo;; it touched two requests.
            </p>
            <p>
              <strong>4. Luck.</strong>{" "}The same requests in each way, so we count the requests only one way gets right: the exact McNemar test with Newcombe&rsquo;s interval, as in chapter 21. The plan was written and committed before the runs, at the top of the script.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Your own tools and requests, two ways.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              With no file it prints both prompts for six made-up tools. With your own tools and requests, and a server that speaks the usual chat format with tools, it runs both ways and counts right tools, the requests only one way got right, and prompt tokens. It checks the tool&rsquo;s name only; this chapter checked whole calls. Python 3.9 or newer, nothing else.{" "}
              <a href="/code/short-list.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre tabIndex={0} role="region" aria-label="The script" className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">Your requests are sent to the address you give, so mind what is in them.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Your agent has 60 tools, each taking 150 tokens in full, and handles 10,000 requests a day. How many tokens a day go on tool definitions alone if you send them all every time?
              <Answer>60 × 150 = 9,000 tokens a request, so 90 million a day, before a word of the request. A menu of 60 lines of about 20 tokens is 1,200 a request, plus one tool in full when one is chosen, and a second call. If your provider caches a fixed start of the prompt, the full list may cost less than this sum says: check its prices.</Answer>
            </li>
            <li>
              The menu way saves tokens, but right calls fall from 160 to 150 on your 200 requests. What do you look at before deciding?
              <Answer>Count the requests only one way got right (chapter 21): 14 against 4 is clear, 12 against 2 too, 20 against 10 is not. Then read the menu picks that were wrong: if two tools&rsquo; lines read alike, rewrite them and measure again.</Answer>
            </li>
            <li>
              A skill&rsquo;s description says &ldquo;Helps with documents.&rdquo; Why might the agent never use it, and what would you write instead?
              <Answer>The model sees only that line when it decides. Say what the skill does and when to use it: &ldquo;Fills in and checks PDF forms; use when the user asks to fill in, sign or read a form.&rdquo;</Answer>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="Skills, MCP and the leaderboard.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <Out href="https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills">Anthropic, Equipping agents for the real world with Agent Skills</Out>: three levels of a skill, from its name and description to files it reads only when needed.
            </li>
            <li>
              <Out href="https://modelcontextprotocol.io/specification/2025-06-18/server/tools">The Model Context Protocol, tools</Out>: how a server offers tools to any client that speaks it, each with its full definition.
            </li>
            <li>
              <Out href="https://huggingface.co/datasets/gorilla-llm/Berkeley-Function-Calling-Leaderboard">The Berkeley Function Calling Leaderboard</Out>: requests and tools to test your own choices on.
            </li>
          </ul>
        </Fold>

        <Fold title="The words for it" note="What papers and manuals call the things on this page.">
          <dl className="prose-measure grid gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[1fr_1.4fr] sm:gap-y-1">
            {[
              ["showing a short list first, details later", "progressive disclosure"],
              ["a folder of instructions an agent loads when needed", "skill (Agent Skills)"],
              ["a standard way for a program to offer tools to a model", "Model Context Protocol (MCP)"],
              ["the program that offers them", "MCP server"],
              ["a function's name, description and parameters", "tool definition, input schema"],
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
