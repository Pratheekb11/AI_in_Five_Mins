import { readFileSync } from "node:fs";
import path from "node:path";
import { AskAndAct } from "@/components/games/AskAndAct";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { ToolCallReel } from "@/components/machines/ToolCallReel";
import type { CheckBeat } from "@/lib/check";
import { actView, count, type Form, FORM_NAMES, fmt, gap, invert, type Marks, missed, type ToolData, type Versus } from "@/lib/game/askAndAct";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("tool-calling")!;

export const metadata = lessonMetadata(lesson);

/* Every mark stays on the server; the game gets a small view of them. */
const d = readGameData<ToolData>("tool-calling.json");
const v = actView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "tool-calling.py"), "utf8");

/* Every number the copy quotes, read off the runs. */
const N = d.n.simple;
const NI = d.n.irrelevance;
const pts = (x: number) => (Math.round(100 * x) === 0 ? "0" : `${x < 0 ? "−" : "+"}${Math.abs(Math.round(100 * x))}`);
const ends = (g: { lo: number; hi: number }) => `${pts(g.lo)} to ${pts(g.hi)}`;
const FORMS: Form[] = ["prose", "native", "constrained"];
const main = d.form.main;
const second = d.form.second;
const right = (m: Marks) => count(m.right);
const errs = (f: Form) => d.errors.main[f];
const toolGap = gap(d.tools.own.right, d.tools["32"].right);
const pickGap = gap(d.tools.own.picked, d.tools["32"].picked);
const c = d.call.main;
const c2 = d.call.second;
const lineWrong = gap(c.line.called, c.bare.called);
const lineWrong2 = gap(c2.line.called, c2.bare.called);
const lineMissed = gap(invert(c.simpleLine.called), invert(c.simpleBare.called));
const lineMissed2 = gap(invert(c2.simpleLine.called), invert(c2.simpleBare.called));
const swapWrong = gap(c.swap.line.called, c.bare.called);
const swapWrong2 = gap(c2.swap.line.called, c2.bare.called);
const r = d.retry;

const SOURCES: Source[] = [
  {
    title: "Berkeley Function Calling Leaderboard (BFCL), version 3",
    publisher: "Patil, Mao, Yan and others, UC Berkeley (dataset card, opened 26 December 2026)",
    url: "https://huggingface.co/datasets/gorilla-llm/Berkeley-Function-Calling-Leaderboard",
    used: `The requests, their functions and their accepted calls: ${N} of “simple” (one function), all ${d.n.multiple} of “multiple” (two to four, one right), ${NI} of “irrelevance” (none fits). We marked calls the way its checker does, simplified.`,
    licence: "Apache 2.0",
  },
  {
    title: "Gorilla: Large Language Model Connected with Massive APIs",
    publisher: "Patil, Zhang, Wang and Gonzalez (2023)",
    url: "https://huggingface.co/papers/2305.15334",
    used: "Where this line of work starts: a model trained to write calls to real programming interfaces, tested on a new benchmark (APIBench). The leaderboard came later, from the same group. Abstract only.",
  },
  {
    title: "Efficient Guided Generation for Large Language Models",
    publisher: "Willard and Louf (2023)",
    url: "https://huggingface.co/papers/2307.09702",
    used: "How decoding can be held to a regular expression or a grammar: at each step, only the tokens that keep the text valid may be chosen. A JSON schema is held the same way (our step, not the abstract's). Abstract only.",
  },
  {
    title: "lm-format-enforcer",
    publisher: "Noam Gat (Python package, version as installed on 26 December 2026)",
    url: "https://pypi.org/project/lm-format-enforcer/",
    used: "The library that held our decoding to each function's schema.",
    licence: "MIT",
  },
  {
    title: "Toolformer: Language Models Can Teach Themselves to Use Tools",
    publisher: "Schick and others (2023)",
    url: "https://huggingface.co/papers/2302.04761",
    used: "That a model can be trained to decide when to call an outside function and with what. Abstract only.",
  },
  {
    title: "StructuredRAG: JSON Response Formatting with Large Language Models",
    publisher: "Shorten and others (2024)",
    url: "https://huggingface.co/papers/2408.11061",
    used: "Asked for JSON in the prompt, two models met the format 82.55% of the time on average, from 0 to 100% across tasks, models and ways of prompting. Abstract only.",
  },
  {
    title: "Tool use with Claude",
    publisher: "Anthropic, Claude docs (opened 26 December 2026)",
    url: "https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview",
    used: "The round trip: the model returns a structured call, your application runs it and sends the result back; tools your code runs and tools the provider runs.",
  },
  {
    title: "Understanding JSON Schema",
    publisher: "json-schema.org",
    url: "https://json-schema.org/understanding-json-schema",
    used: "The words for a function's parameters: type, properties, required, enum.",
  },
  {
    title: "Qwen2.5-1.5B-Instruct and Qwen2.5-0.5B-Instruct",
    publisher: "Qwen team, Alibaba (2024)",
    url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct",
    used: "The two models, with the tool format their chat template carries.",
    licence: "Apache 2.0",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Your support assistant can call refund(order_id, amount). What does your code do with each call it receives?",
    buckets: [
      { id: "run", label: "Run it", hint: "passes every check" },
      { id: "back", label: "Refuse it with a clear error", hint: "broken, nothing at stake" },
      { id: "stop", label: "Do not run, ask a person", hint: "money and a missing or odd value" },
    ],
    items: [
      { id: "a", text: "{\"name\": \"refund\", \"arguments\": {\"order_id\": \"A-1042\", \"amount\": 19.99}} for an order of 19.99", bucket: "run" },
      { id: "b", text: "{\"name\": \"refund\", \"arguments\": {\"order_id\": \"A-1042\"}} with the amount missing", bucket: "stop" },
      { id: "c", text: "A well-formed refund of 1,999.00 for an order of 19.99", bucket: "stop" },
      { id: "d", text: "A call to refund_all, which is not on the list", bucket: "back" },
    ],
    because: "The schema check catches what is missing or unknown. A missing amount on a refund must never be filled in by a guess, so it goes to a person; so does a well-formed refund of the wrong size, which only your own check on values (no more than the order total) can catch. A function that is not on the list cannot run at all: refuse it clearly. Sending an error back to the model is worth it only where you have measured that it helps.",
  },
  {
    kind: "choice",
    prompt: "Your assistant has 40 functions and sometimes calls the wrong one. Which change do you test first?",
    options: ["Hold the decoding to the JSON schema of all 40", "List only the functions this request can need", "Add a line asking it to be careful"],
    answer: 1,
    because: "Holding the decoding makes calls well formed, which was not the problem. Fewer functions means a shorter prompt and fewer near misses to choose from. Measure before and after on the same requests.",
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
const Code = ({ children }: { children: React.ReactNode }) => <code className="font-data break-words">{children}</code>;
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
const PRE = "bg-paper-sunk border-ink/15 overflow-auto rounded-[2px] border p-2 text-[0.75rem] leading-snug whitespace-pre-wrap font-data";

export default function ToolCallingLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you choose",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Tool calling: <span className="text-blue-text">the model asks, your code acts</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">A model can look up a price or book a table only through your code. Here is the round trip.</p>
          <ToolCallReel question={d.show.q} call={d.show.call} result={d.show.result} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <AskAndAct view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="tools-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="tools-card" className="display-md">
        What it means on Monday: check every call
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        We asked two small models, Qwen2.5-1.5B and 0.5B, for {fmt(N + d.n.multiple + NI)} requests of three kinds from the Berkeley Function Calling Leaderboard, each with the functions it could call and the calls that count as right. Take the steps, not the counts.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-blue border-l-4 pl-3">
          <strong>1. Never run a call unchecked.</strong> Does it parse, is the function on your list, are the required arguments there and of the right kind? Then the checks only your code can make: is the amount within the order, the date in the future?
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>2. The form is rarely the problem; the values are.</strong> Asked in plain words, in its own tool format, or with decoding held to the schema, the 1.5B got {FORMS.map((f) => right(main[f])).join(", ")} of {N} right. Holding the decoding made every call well formed and fixed nothing else: most wrong calls had a value the answer list does not accept.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>3. List the functions this request can need.</strong> With the two to four each request came with, {right(d.tools.own)} of {d.n.multiple} right; with 32, {right(d.tools["32"])}, and a prompt {Math.round(d.tools["32"].tokens / d.tools.own.tokens)} times as long, paid on every call.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>4. Test requests that need no tool, and how you add a line.</strong> Given a function that could not help, the 1.5B called it anyway {count(c.bare.called)} times of {NI}, the 0.5B {count(c2.bare.called)}. One line in the system message, saying it may call nothing: {count(c.line.called)} and {count(c2.line.called)}. Our first try wrote that line as a system message of its own, which replaces the model&rsquo;s default one: the 0.5B then made {count(c2.swap.line.called)}.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>5. Do not count on a second try.</strong> Of {r.n} calls of the 1.5B that failed the check, {r.fixed === 0 ? "none" : r.fixed} passed when we sent the checker&rsquo;s message back as the function&rsquo;s result; {r.words} answered in words instead, mostly sorry and asking the person. In our runs it fixed {r.fixed === 0 ? "nothing" : "little"}. Fail clearly, or measure the second try on your model before you rely on it.
        </li>
      </ol>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: what an agent is.</strong> Put the call, the check and the result in a loop, and let the model decide when it is done.
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="Three ways of asking" note={`${N} requests, one function each, two models.`}>
          <div className={P}>
            <p>
              <strong>In plain words</strong>: the function, written as JSON in the instructions, and the request to reply with only a JSON object. <strong>The model&rsquo;s own format</strong>: the function goes into the tools list of its chat template, which the model was trained on; Qwen answers with <Code>&lt;tool_call&gt;{"{...}"}&lt;/tool_call&gt;</Code>. <strong>Held to the schema</strong>: the function in the tools list as before, but from the first token only text that is valid JSON for that function may be written. So there is no <Code>&lt;tool_call&gt;</Code> tag, and no way to decline: a held model always calls. That is fine here, where every request needs its function, and a trap where some do not.
            </p>
            <Table
              caption={`Of ${N} requests: parsed as JSON, fitted the schema, right`}
              first="Asked"
              cols={["JSON", "Fits", "Right", "Right, 0.5B"]}
              bold={2}
              rows={FORMS.map((f) => ({ name: FORM_NAMES[f], cells: [count(main[f].json), count(main[f].fits), right(main[f]), right(second[f])] }))}
            />
            <p>
              The two pairs we planned. The own format against plain words: <Points g={gap(main.native.right, main.prose.right)} /> points on the 1.5B, <Points g={gap(second.native.right, second.prose.right)} /> on the 0.5B. Held against the own format: <Points g={gap(main.constrained.right, main.native.right)} /> and <Points g={gap(second.constrained.right, second.native.right)} />. Held against plain words, which we did not plan: <Points g={gap(main.constrained.right, main.prose.right)} /> and <Points g={gap(second.constrained.right, second.prose.right)} />. A point is one request in a hundred.
            </p>
            <p>
              <strong>What went wrong, on the 1.5B.</strong>{" "}
              {FORMS.map((f) => `${FORM_NAMES[f]}: ${Object.entries(errs(f)).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`).join(", ") || "nothing"}`).join(". ")}. A wrong value is a call that parses and fits but has a value the leaderboard&rsquo;s list does not accept. Reading the 1.5B&rsquo;s, some were plainly wrong, several left out an argument the request asked for, and about a quarter were reasonable calls the strict list rejected (&ldquo;Eiffel Tower, Paris, France&rdquo; where it wants &ldquo;Eiffel Tower&rdquo;). In plain words, a reply with no JSON in it counts as &ldquo;not JSON&rdquo;. On the 0.5B, {second.cut} held call{second.cut === 1 ? " was" : "s were"} cut off by our limit of 160 new tokens in the middle of a string: held decoding keeps the form only if the call is allowed to finish.
            </p>
          </div>
        </Fold>

        <Fold title="How many tools" note={`${d.n.multiple} requests, from their own few to 32.`}>
          <div className={P}>
            <Table
              caption={`Of ${d.n.multiple} requests: the right function named, the right call, tokens in the prompt`}
              first="Functions listed"
              cols={["Named", "Right", "Tokens"]}
              bold={1}
              rows={(["own", "8", "32"] as const).map((s) => ({ name: s === "own" ? `Their own, ${d.tools.own.mean} on average` : `${s}, the others drawn from the rest of the set`, cells: [count(d.tools[s].picked), right(d.tools[s]), fmt(d.tools[s].tokens)] }))}
            />
            <p>
              Own against 32, right calls: <Points g={toolGap} />; the right function named: <Points g={pickGap} />. The added functions were drawn at random from other requests, so most have nothing to do with the request. A few, by chance, did the same job under another name (a second function for the greatest common divisor), and a call to one of those was marked wrong. We did not test lists built of near misses on purpose, which would likely be harder.
            </p>
          </div>
        </Fold>

        <Fold title="When nothing fits" note={`${NI} requests no listed function can do, ${N} that need one.`}>
          <div className={P}>
            <Table
              caption="Calls made when none fits, and calls skipped when one was needed"
              first="Model and prompt"
              cols={["Wrong calls", "Skipped", "Right"]}
              rows={[
                { name: "1.5B, as asked", cells: [count(c.bare.called), missed(c.simpleBare), right(c.simpleBare)] },
                { name: "1.5B, with the line", cells: [count(c.line.called), missed(c.simpleLine), right(c.simpleLine)] },
                { name: "0.5B, as asked", cells: [count(c2.bare.called), missed(c2.simpleBare), right(c2.simpleBare)] },
                { name: "0.5B, with the line", cells: [count(c2.line.called), missed(c2.simpleLine), right(c2.simpleLine)] },
              ]}
            />
            <p>
              The line was: &ldquo;{d.line}&rdquo; Wrong calls, with it against without: <Points g={lineWrong} /> on the 1.5B, <Points g={lineWrong2} /> on the 0.5B. Skipped calls on the {N} easy requests that need one: <Points g={lineMissed} /> and <Points g={lineMissed2} />.
            </p>
            <p>
              The line goes after the sentence Qwen&rsquo;s template puts in the system message when you give none (&ldquo;You are Qwen, created by Alibaba Cloud. You are a helpful assistant.&rdquo;). Our first run, by mistake, gave the line as the whole system message, so that sentence was dropped. Then the 1.5B made {count(c.swap.line.called)} wrong calls (<Points g={swapWrong} /> against none) and the 0.5B {count(c2.swap.line.called)} (<Points g={swapWrong2} />). One sentence you never wrote changed the result on the smaller model: read your model&rsquo;s chat template, and test the prompt you actually send.
            </p>
            <p>
              A wrong call is often harmless (a weather look-up nobody needed), sometimes not (a booking). The safe default: functions that change something need a confirmation step, whatever the model does.
            </p>
          </div>
        </Fold>

        <Fold title="One more try" note={`${r.n} calls that failed the check, sent back once.`}>
          <div className={P}>
            <p>
              Every call of the 1.5B in its own format that did not parse or did not fit the schema, in the first two parts, went back once with the checker&rsquo;s message as the function&rsquo;s result, the way the model&rsquo;s own format returns a result: &ldquo;Error: &hellip; Call the function again with valid arguments.&rdquo; Of {r.n}, {r.fixed} passed the check on the second try and {r.right} were also right; {r.words} answered in words and {r.n - r.fixed - r.words} called again and broke again. By kind: {Object.entries(r.kinds).map(([k, n]) => `${n} ${k}`).join(", ")}. On the 0.5B, {r.second.fixed} of {r.second.n} passed, {r.second.right} also right.
            </p>
            {r.show.slice(0, 1).map((s, i) => (
              <div key={i} className="space-y-1">
                <p className="text-[0.8125rem] font-semibold">One of them</p>
                <pre className={PRE}>{s.first}</pre>
                <p className="text-[0.8125rem]">The checker said: {s.error}</p>
                <pre className={PRE}>{s.again}</pre>
              </div>
            ))}
            <p>
              {r.n} is few, and we tried one wording sent one way, so take it as rough; but the pattern was plain: the model read the error as a message to the person, apologised, and asked them for the missing piece or told them to try again. We did not try larger models, so measure yours. Either way a call that fails twice is a sign (a schema the model cannot follow, a request it cannot do): count those in your logs (chapter 31).
            </p>
          </div>
        </Fold>

        <Fold title="How it works" note="The tool format, held decoding, the check, luck.">
          <div className={P}>
            <p>
              <strong>1. A tool is text.</strong>{" "}The chat template writes the functions&rsquo; schemas into the instructions, in a fixed form the model saw in training, and teaches it to answer with a tagged JSON call. Your code finds the tag, parses the JSON and decides. The model never runs anything.
            </p>
            <p>
              <strong>2. Held decoding.</strong> At each step the model gives a score to every token. A parser that follows the schema knows which tokens may come next (after <Code>{'{"name": "'}</Code>{" "}only the letters of a listed name). The others get no chance. So the output always fits, as long as it is allowed to finish; whether the values are right is still the model&rsquo;s doing. Many providers offer this as &ldquo;strict&rdquo; or &ldquo;structured&rdquo; output.
            </p>
            <p>
              <strong>3. The check.</strong>{" "}Parse; look the name up; check required arguments, unknown arguments and types against the schema; then your own rules on values. Ours used the <Code>jsonschema</Code>{" "}library for required arguments and types; unknown arguments were caught only by the marking below (none of the calls that fitted had one). In the model&rsquo;s own format, only a call inside its tag counts: a JSON call written into a reply in words counts as no call, as your code would treat it. The script below has a short checker of its own.
            </p>
            <p>
              <strong>4. Right.</strong> As the leaderboard does, simplified: the right name, the required arguments, no unknown ones, and every value among the accepted ones, strings compared in lower case without spaces and punctuation, 3 and 3.0 the same.
            </p>
            <p>
              <strong>5. Luck.</strong>{" "}The same requests in each arm, so we count the requests only one arm gets right: the exact McNemar test with Newcombe&rsquo;s interval, as in chapter 21. &ldquo;Could be luck&rdquo; means the range holds zero or the test is above one in twenty. To save hours, part 1 on the 0.5B (all but its held arm), part 2 and part 3 asked several prompts at a time (eight; four for 32 functions); part 1 on the 1.5B, the held arms and part 4 one at a time. In this number format that can change a few answers, so the held arm of the 0.5B is compared with arms asked in batches.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="A checker for calls, and a test of any model on your own cases.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              With no file it checks five calls a model might write and shows the message each would get back. With a file of your own cases and <Code>--url</Code> and <Code>--model</Code>, it asks any server that speaks the usual chat format, checks every call, and counts right calls, refused calls, calls made when none fits and calls skipped; <Code>--retry</Code> gives a refused call one more turn and <Code>--none-fits</Code> adds the line from this chapter. It needs Python 3.9 or newer and nothing else.{" "}
              <a href="/code/tool-calling.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">With --url your cases are sent to that address, so mind what is in them.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              A call arrives: <Code>{'{"name": "book_table", "arguments": {"people": 4, "time": "7pm"}}'}</Code>. The schema says time is a string, &ldquo;24-hour time, like 19:30&rdquo;. Does it pass a schema check? What do you do?
              <Answer>It passes: a string is a string. The format is in the description, which a schema check does not read. Add a pattern to the schema and check it, or parse the time in your code. If it fails, do not guess: ask the person for the time, or return a clear error. Sending the error back to the model is worth it only if you have measured that your model fixes such calls.</Answer>
            </li>
            <li>
              Your assistant lists 25 functions on every call, about 3,000 tokens of schemas, and answers 10,000 requests a day. What does listing them cost, and what would you try?
              <Answer>30 million tokens a day of schemas alone, before any question. Group the functions by kind of request and list only the group a request needs (chapter 26 shows a way), or cache the start of the prompt where your provider allows it (chapter 30). Then measure that the right calls did not drop.</Answer>
            </li>
            <li>
              On 40 test requests, held decoding gets 36 right and plain asking 34. Your colleague wants to switch. What do you ask first?
              <Answer>Which requests only one of them got right. If it is 3 against 1, that could easily be luck (the exact test gives 0.63). Then ask what went wrong in the misses: if they are wrong values, held decoding cannot fix them anyway.</Answer>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="A dataset, three papers, a guide.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <Out href="https://huggingface.co/datasets/gorilla-llm/Berkeley-Function-Calling-Leaderboard">The Berkeley Function Calling Leaderboard</Out>: the categories beyond ours, such as several calls at once and calls over many turns.
            </li>
            <li>
              <Out href="https://huggingface.co/papers/2307.09702">Willard and Louf, Efficient Guided Generation</Out>: how held decoding is made fast.
            </li>
            <li>
              <Out href="https://huggingface.co/papers/2305.15334">Patil et al., Gorilla</Out> and <Out href="https://huggingface.co/papers/2302.04761">Schick et al., Toolformer</Out>: two ways models learned to call tools.
            </li>
            <li>
              <Out href="https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview">Anthropic, Tool use with Claude</Out>: the round trip with a hosted model. Look for the same page of the provider you use.
            </li>
          </ul>
        </Fold>

        <Fold title="The words for it" note="What papers and manuals call the things on this page.">
          <dl className="prose-measure grid gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[1fr_1.4fr] sm:gap-y-1">
            {[
              ["the model asks for a function", "tool use, function calling"],
              ["the function's description, as JSON", "tool definition, JSON Schema"],
              ["output in a form code can read", "structured output"],
              ["decoding held to a format", "constrained or guided decoding, strict mode"],
              ["the result sent back", "tool result, tool message"],
              ["a call nobody needed", "irrelevance, over-calling"],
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
