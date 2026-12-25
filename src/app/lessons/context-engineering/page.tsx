import { readFileSync } from "node:fs";
import path from "node:path";
import { KeepOrClear } from "@/components/games/KeepOrClear";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { ContextEngineeringReel } from "@/components/machines/ContextEngineeringReel";
import type { CheckBeat } from "@/lib/check";
import {
  against,
  chatGap,
  type Check as ShrinkCheck,
  type Cluttered,
  type ContextData,
  fmt,
  type Gap,
  hits,
  KEEP_NAMES,
  keepView,
  type Kind,
  KINDS,
  type Method,
  needed,
  ofKind,
  OLD,
  oldRight,
  oldThere,
  type Order,
  ORDERS,
  type Sorted,
  versions,
  type Way,
  wayGap,
  whereLost,
  wide,
  type Written,
} from "@/lib/game/keepOrClear";
import { pairedShares } from "@/lib/game/packTheWindow";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("context-engineering")!;

export const metadata = lessonMetadata(lesson);

/* Every mark stays on the server; the game gets a small view of them. */
const d = readGameData<ContextData>("context-engineering.json");
const v = keepView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "context-engineering.py"), "utf8");

/* Every number the copy quotes, read off the runs. */
/** A difference of two shares, in points out of a hundred. */
const pts = (x: number) => (Math.round(100 * x) === 0 ? "0" : `${x < 0 ? "−" : "+"}${Math.abs(Math.round(100 * x))}`);
/** The build script counts the real deal in, so one in 100,001 means that no other came up. */
const pOf = (p: number) => (p < 0.000015 ? "never" : `${fmt(Math.round(p * 100001) - 1)} times`);
const ends = (g: { lo: number; hi: number }) => `${pts(g.lo)} to ${pts(g.hi)}`;
const pointsText = (g: Gap) => `${pts(g.mean)} (${ends(g)})`;
const pc = (x: number) => `${Math.round(100 * x)}%`;
const main = d.main;
const OLDS = main.n * OLD;
const A = KINDS.length;
const right = (m: Method) => oldRight(main.answers[m]);
const there = (m: "words" | Written) => oldThere(main.texts[m]);
const gap = (a: Method, b: Method) => chatGap(main.answers[a], main.answers[b], A);
const textGap = (a: "words" | Written, b: "words" | Written) => chatGap(main.texts[a], main.texts[b], OLD);
const windowShare = (tokens: number) => `${Math.round((100 * tokens) / 32768)}%`;
const WRITTEN: Written[] = ["plain", "named", "notes"];
const NAMES: Record<Method, string> = { whole: "The whole chat", ...KEEP_NAMES, notes: "Notes, added piece by piece" };
const KIND_NAMES: Record<Kind, string> = { number: "Number", name: "Name", changed: "Changed", limit: "Limit", choice: "Choice", recent: "Recent" };
const lostIn = (m: "words" | Written) => whereLost(main.texts[m], main.answers[m]);
/** Of the misses, those where the model said that the fact was not said. */
const missed = OLDS - right("whole");
const notSaid = [...main.answers.whole.marks].filter((m, i) => i % A < OLD && m === "n").length;
const cl = d.clutter.arms;
const cl2 = d.second.clutter.arms;
const clearN = cl.cleared.marks.length;
const od = d.order;
const od2 = d.second.order;
const bare = d.second.noExample;
const orderN = od.right.idq.marks.length;
const copies = (k: Order, o = od) => [...o.form[k].marks].filter((m) => m === "c").length;
const inbox = d.inbox.main;
const inbox2 = d.inbox.big;
const inboxN = inbox.arms.bare.marks.length;
const spread = (w: Way, s: Sorted = inbox) => versions(s, w).map(hits);
const meanOf = (s: Sorted, w: Way) => Math.round(spread(w, s).reduce((a, b) => a + b, 0) / spread(w, s).length);
const elseGap = against(cl.cleared, cl.else);
const WAY_NAMES: Record<Way, string> = { bare: "One line only", rules: "With the rules", examples: "With five examples", both: "With both" };
/** Messages needed to see, four times in five, the gap between one set of examples and one wording of the rules. */
const forPair = [1, 2, 3].map((i) => needed(inbox.arms[`rules${i}`], inbox.arms[`examples${i}`], 3000));
const forClear = needed(cl.cleared, cl.near)!;
const forOrder = needed(od.right.idq, od.right.iqd)!;
const showThere = (m: Written) => d.show.qs.slice(0, OLD).map((q, i) => ({ q, mark: main.texts[m].marks[d.chats.topics.indexOf(d.show.topic) * OLD + i] }));
/** Chats where the user's words held both values and the model gave the old one. */
const ofOldValue = [...main.answers.words.marks].filter((m, i) => i % A === KINDS.indexOf("changed") && m === "o").length;
/** The third exercise: 20 facts, 10 kept by both, 4 only by the new request, 1 only by the old one. */
const ex = pairedShares(10, 4, 1, 5);
/** Differences with an interval on this page, counted by hand: chats 6 + 1, texts 3, messages 5, clutter 2, order 4, other settings 11, exercise 1. */
const compared = 6 + 1 + 3 + 5 + 2 + 4 + 11 + 1;
/** Right by the word search, not right after reading by the stricter rule, in the run without the way out. */
const taken = (m: Method) => {
  const { marks, ruled } = d.again.answers[m]!;
  return [...ruled].filter((r, i) => r === "1" && marks[i] !== "1").length;
};

const WORDING = d.wording.named.replace("{n}", String(d.chats.words));
const againGap = chatGap(d.again.answers.whole!, d.again.answers.words!, A);
/** Limits that nobody had set, named beside the one that was, by the model with the whole chat in front of it. */
const addedLimits = [...d.again.answers.whole!.marks].filter((m, i) => i % A === KINDS.indexOf("limit") && m === "b").length;
type Setting = { name: string; n: number; c: Pick<ShrinkCheck, "answers" | "texts"> | { answers: ShrinkCheck["answers"]; texts?: undefined } };
const SETTINGS: Setting[] = [
  { name: "As above", n: main.n, c: main },
  { name: "Repetition penalty 1.1", n: d.penalty.n, c: d.penalty },
  { name: "Asked without the way out", n: d.again.n, c: { answers: d.again.answers } },
  { name: "Qwen2.5-3B", n: d.big.n, c: d.big },
];
const recentIn = (c: ShrinkCheck, m: Method) => ofKind(c.answers[m]!, A, "recent");
const inSetting = (s: Setting, m: Method) => (s.c.answers[m] ? `${oldRight(s.c.answers[m]!)}` : "–");
const textIn = (s: Setting, m: "words" | Written) => (s.c.texts?.[m] ? `${oldThere(s.c.texts[m]!)}` : "–");

const SOURCES: Source[] = [
  {
    title: "Effective context engineering for AI agents",
    publisher: "Anthropic (29 September 2025; opened 25 December 2026, read whole)",
    url: "https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents",
    used: "The aim: “the smallest possible set of high-signal tokens that maximize the likelihood of some desired outcome”. The “right altitude” for a system prompt; a few “diverse, canonical examples” instead of “a laundry list of edge cases”; compaction, clearing of tool results, notes. It gives advice from practice, without measurements there.",
  },
  {
    title: "The Complexity Trap: Simple Observation Masking Is as Efficient as LLM Summarization for Agent Context Management",
    publisher: "Lindenbauer and others (2025)",
    url: "https://arxiv.org/abs/2508.21433",
    used: "We read the abstract, sections 1 to 4 in part, and Table 1. Software agents on SWE-bench Verified: leaving out old tool results (“observation masking”) halved the cost of a raw agent and solved about as many tasks as summaries by a model, sometimes slightly more. Both together cut 7% and 11% more. For one of its models, both ways solved significantly fewer tasks than the raw agent. It names its limit: coding only, where tool results are about 84% of a turn.",
  },
  {
    title: "Fidelity Before Structure (CogCanvas)",
    publisher: "An (2026)",
    url: "https://arxiv.org/abs/2601.00821",
    used: "We read the abstract, introduction, setup, its made-up test, Table 5 and a case study. On two sets of long conversations, pieces kept word for word beat facts extracted by a model by 15.9 and 22.0 points. In its case, “use type hints everywhere” lost its “everywhere”. Its own advice is to add structure to the verbatim text, not to drop it, and its verbatim pieces were worse at declining questions that had no answer.",
  },
  {
    title: "Wait... what was I doing? How Context Compaction Methods Shape a Coding Agent’s Task Continuity",
    publisher: "Woolford and Suzuki, Hokkaido University (2026)",
    url: "https://arxiv.org/abs/2611.38421",
    used: "We read the abstract, the introduction and section 2.1. One coding session, continued 35 times for each way of compacting: their own tool, which works without a model’s summary, kept the direction the agent had taken more often than two others; with no compaction the agent kept it in all 15 runs. They warn that a test of facts, like ours, does not see such a change.",
  },
  {
    title: "Beyond Inference-Only Deployment: Comparing Weight-Based Consolidation Against Cascading Compaction",
    publisher: "Dennis and others (2026)",
    url: "https://arxiv.org/abs/2605.24657",
    used: "We read the abstract, the method of compaction and Figure 3. Ten made-up software projects: with the whole talk in front of it the model answered about 90% of questions, after one summary 43%, after three summaries of summaries 37%. New work was added each time, so part of the loss may be clutter. The authors sell another method.",
  },
  {
    title: "Hidden in Memory: Sleeper Memory Poisoning in LLM Agents",
    publisher: "arXiv 2605.15338 (2026)",
    url: "https://arxiv.org/abs/2605.15338",
    used: "The abstract only. Text planted in a document or a web page made assistants store a false memory, which came up again in later talks and steered them.",
  },
  {
    title: "Context editing",
    publisher: "Anthropic, Claude docs (opened 25 December 2026)",
    url: "https://platform.claude.com/docs/en/build-with-claude/context-editing",
    used: "Clearing old tool results on the server, its beta header, its settings and their names, and that clearing breaks the cached start of a prompt.",
  },
  {
    title: "Compaction",
    publisher: "Anthropic, Claude docs, four pages (opened 25 December 2026)",
    url: "https://platform.claude.com/docs/en/build-with-claude/compaction",
    used: "The two kinds of compaction, their beta headers and settings, that your own instructions replace the default request completely, how to keep the last turns word for word, and when no summary comes back.",
  },
  {
    title: "Prompting best practices: long context",
    publisher: "Anthropic, Claude docs (opened 25 December 2026)",
    url: "https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices",
    used: "Long documents near the top, above question, instructions and examples; a question at the end “can improve response quality by up to 30 percent in tests”.",
  },
  {
    title: "Prompt caching",
    publisher: "Anthropic, Claude docs (opened 25 December 2026)",
    url: "https://platform.claude.com/docs/en/build-with-claude/prompt-caching",
    used: "Text that does not change belongs at the beginning; the cache follows the order tools, system, messages.",
  },
  {
    title: "Lost in the Middle: How Language Models Use Long Contexts",
    publisher: "Liu and others (2023)",
    url: "https://arxiv.org/abs/2307.03172",
    used: "The questions, their passages and the score of the tests on clutter and order, as in chapter 19.",
    licence: "MIT (data)",
  },
  {
    title: "Anthropic: Context Engineering & Autonomous Memory for AI Agents, Lamis Mukta (AI DevCon)",
    publisher: "Maurice Moe, YouTube",
    url: "https://www.youtube.com/watch?v=TwSeuobsL7c",
    used: "A talk for more on the idea. We checked that it exists, but have not watched it.",
  },
  {
    title: "Qwen2.5-1.5B-Instruct and Qwen2.5-3B-Instruct",
    publisher: "Qwen team, Alibaba (2024)",
    url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct",
    used: "The two models that wrote the summaries and answered, as published.",
    licence: "Apache 2.0 (1.5B); Qwen Research License (3B)",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "A support program sends all of this on every call. What do you do with each piece?",
    buckets: [
      { id: "clear", label: "Clear it", hint: "its work is done" },
      { id: "keep", label: "Keep it word for word", hint: "a detail decides" },
      { id: "move", label: "Move it", hint: "right text, wrong place" },
    ],
    items: [
      { id: "a", text: "Twelve web pages, fetched for a question that was answered an hour ago", bucket: "clear" },
      { id: "b", text: "The customer’s line “nothing that contains wool, please”", bucket: "keep" },
      { id: "c", text: "The time of day, in the first line, above instructions that never change", bucket: "move" },
      { id: "d", text: "The question, above twenty pages of terms", bucket: "move" },
    ],
    because: "A page that has given its answer can be fetched again. A limit said once is short, and a summary may drop it. The time in the first line changes the start of every prompt, so nothing after it can be reused from a cache: put it near the end. And in our test, a question above the documents lost more than half of the right answers.",
  },
  {
    kind: "choice",
    prompt: "Your program now shrinks long chats to a summary by the model. The summaries read well. What do you do before you switch it on for everybody?",
    options: [
      "Ask a larger model to rate how good the summaries are, and take the best",
      "Look for known facts of real chats in the summaries, with the right values",
      "Give the summaries more room, so that they can hold everything of importance",
    ],
    answer: 1,
    because: "A summary that reads well can still lack the one line that mattered, or hold the old date. Neither a grade for style nor more room shows you that. A list of facts that you know does, and it tells you what to name in the request.",
  },
];

type Line = { name: React.ReactNode; cells: React.ReactNode[] };
/** A table for a phone too: there, the name of a row stands on a line of its own, above its numbers. `bold` is the column in heavy type. */
function Table({ caption, first, cols, rows, bold, text }: { caption: string; first: string; cols: string[]; rows: Line[]; bold?: number; text?: number }) {
  const cell = "py-1 pr-1.5 align-top sm:pr-2";
  return (
    <table className="w-full text-left text-[0.75rem] leading-snug sm:text-[0.8125rem]">
      <caption className="label text-ink-faint pb-1 text-left">{caption}</caption>
      <thead>
        <tr className="border-ink/20 border-b">
          <th scope="col" className="hidden py-1 pr-2 align-bottom font-semibold sm:table-cell sm:w-[32%]">
            {first}
          </th>
          {cols.map((c) => (
            <th key={c} scope="col" className="py-1 pr-1.5 align-bottom text-[0.6875rem] font-semibold sm:pr-2 sm:text-[0.8125rem]">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      {rows.map((r, i) => (
        <tbody key={i} className="border-ink/10 border-b last:border-0">
          <tr className="sm:hidden">
            <th scope="rowgroup" colSpan={cols.length} className="pt-1.5 font-semibold">
              {r.name}
            </th>
          </tr>
          <tr>
            <th scope="row" className={`hidden font-normal sm:table-cell ${cell}`}>
              {r.name}
            </th>
            {r.cells.map((c, k) => (
              <td key={k} className={`${cell} ${k === text ? "" : "data"} ${k === bold ? "font-bold" : ""}`}>
                {c}
              </td>
            ))}
          </tr>
        </tbody>
      ))}
    </table>
  );
}
/** A difference in points, its interval, and a word when it could be luck. */
const Points = ({ g }: { g: Gap }) => (
  <>
    {pts(g.mean)}{" "}
    <span className="text-ink-faint">
      ({ends(g)}){g.real ? "" : " luck"}
    </span>
  </>
);
const link = "underline underline-offset-2";
const P = "prose-measure space-y-3 text-[0.9375rem] leading-relaxed";
const PRE = "bg-paper-sunk border-ink/15 overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug whitespace-pre-wrap";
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

export default function ContextEngineeringLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you choose",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Context engineering: <span className="text-blue-text">what stays in?</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">A prompt words one request. Here you decide, on every call, which text the model gets to see at all.</p>
          <ContextEngineeringReel words={{ early: d.show.turns[0][0], later: d.show.turns[7][0], last: d.show.turns[12][0], question: d.show.turns[13][0] }} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <KeepOrClear view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="context-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="context-card" className="display-md">
        What it means on Monday: decide what stays
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        <em>Prompt engineering</em>{" "}words one request. <em>Context engineering</em>{" "}decides, on every call, which text the model sees: instructions, documents, results of tools, the talk so far. We tested a small model, Qwen2.5-1.5B, on chats of about {fmt(main.tokens.whole)} tokens. Take the steps from here, not the counts.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-blue border-l-4 pl-3">
          <strong>1. Start with one line.</strong> Say what the job is, and run it on messages whose answers you know. For what goes wrong, add a rule or an example, and count again. Both helped us, neither clearly more.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>2. Clear what has done its work.</strong> With three old search results that nearly fit the question, {hits(cl.near)} of {clearN} answers were right; with them cleared, {hits(cl.cleared)}. Results about something else leaned the same way, maybe by luck. Either kind more than doubled the tokens. Clear what can be fetched again.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>3. Put it in order.</strong> First what never changes, so a cache can reuse it. Then documents and the talk. The question last: above the documents, it got {hits(od.right.iqd)} of {orderN} right instead of {hits(od.right.idq)}.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>4. Keep the user&rsquo;s words, shorten the answers.</strong> In our chats, the user wrote {pc(d.chats.userShare)} of the old text and said four facts of five. Where answers carry the facts, or name the option chosen, note those down too.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>5. If you need a summary, name what to keep.</strong> Of {OLDS} old facts, {there("named")} were in the text on this request, and {there("plain")}{" "}on &ldquo;summarize the conversation&rdquo;. Three tests pointed this way, none beyond doubt.
          <span className="bg-paper-sunk border-ink/15 mt-1 block rounded-[2px] border p-2 text-[0.8125rem] leading-snug">{WORDING}</span>
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>6. Look for ten facts you know.</strong> Take them from real chats: numbers, names, limits, decisions, one that changed. Are they in the shortened text, with the newest value? Even with the better request, more than half of ours were not. Some texts held things nobody had said.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>7. Compare two ways on enough questions.</strong> To see a gap like that of step 2 four times in five takes about {forClear} questions. Twenty would mostly miss it.
        </li>
      </ol>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: retrieval.</strong> Most documents have nothing to do with the question. How does a program find the few passages that do?
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="What survived, fact by fact" note={`${main.n} chats, five early facts each, the same budget for every way.`}>
          <div className={P}>
            <p>
              We wrote {main.n} chats of {d.chats.exchanges} exchanges, such as &ldquo;{d.chats.topics[1]}&rdquo; and &ldquo;{d.chats.topics[12]}&rdquo;. In the first {d.chats.exchanges - d.chats.tail} stand five facts, each said once: a number, a name, something that later <em>changed</em>, a <em>limit</em> (what must not be), and a <em>choice</em>. For the choice the assistant names three options and the user says something like &ldquo;the second one&rdquo;, so its name stands only in the answer. The budget was {d.chats.budget} tokens. &ldquo;The last exchanges&rdquo; keeps as many as fit, {d.chats.fit.toFixed(1)} on average. All others keep the last {d.chats.tail} and put the rest, shortened, into the instructions.
            </p>
            <Table
              caption={`Right answers, of ${main.n} for each kind of fact; in brackets, tokens`}
              first="Kept"
              cols={[...KINDS.slice(0, OLD).map((k) => KIND_NAMES[k]), "All"]}
              bold={OLD}
              rows={(["whole", "words", "notes", "named", "plain", "last"] as Method[]).map((m) => ({
                name: `${NAMES[m]} (${fmt(main.tokens[m])})${m === "whole" ? `. In ${notSaid} of its ${missed} misses it said “not said”, as our question allowed` : ""}`,
                cells: [...KINDS.slice(0, OLD).map((k) => ofKind(main.answers[m], A, k)), right(m)],
              }))}
            />
            <p>
              <strong>Six comparisons</strong>, in points out of a hundred; in brackets, the range that luck leaves open. Clear are the user&rsquo;s words against the better request, {pointsText(gap("words", "named"))}, and against the last exchanges, {pointsText(gap("words", "last"))}, and the better request against the last exchanges, {pointsText(gap("named", "last"))}. These could be luck: the better request against the plain one, {pointsText(gap("named", "plain"))}, notes against the better request, {pointsText(gap("notes", "named"))}, and the whole chat against the user&rsquo;s words, {pointsText(gap("whole", "words"))}. Five were planned just so. The sixth was planned as the whole chat against the best short way, and that turned out to be the user&rsquo;s words.
            </p>
            <p>
              <strong>Is the whole chat better, if it fits?</strong>{" "}We could not tell. Our questions ended with &ldquo;If it was not said, answer: not said&rdquo;, and with the whole chat in front of it the model took that way out {notSaid} times, though the fact was there. So its {right("whole")} says more about our question than about the chat. Without that sentence the whole chat got {oldRight(d.again.answers.whole!)} right and the user&rsquo;s words {oldRight(d.again.answers.words!)}: {pointsText(againGap)}, luck again. The whole chat then found {ofKind(d.again.answers.whole!, A, "choice")} of the choices, which the user&rsquo;s words do not hold, but in {addedLimits}{" "}chats it added limits that nobody had set: &ldquo;Camera, internet access, personal files on the disk&rdquo;.
            </p>
            <p>
              <strong>This leans on who says what.</strong> Our users state the facts and our assistant gives advice. Where the answers carry the facts, in a chat that explains a contract, say, the user&rsquo;s words alone would keep little. All {main.n} choices were lost that way.
            </p>
            <p>
              <strong>How the requests were picked.</strong> For each kind of text we tried three wordings on {d.choosing.named[0].of / OLD} other chats and kept the one that held most of {d.choosing.named[0].of} facts. The better request is the best of {d.choosing.named.map((x) => x.kept).join(", ")}, the plain one the best of {d.choosing.plain.map((x) => x.kept).join(", ")}, notes the best of {d.choosing.notes.map((x) => x.kept).join(", ")}. So the wording to copy counts for more than the idea of naming kinds of facts.
            </p>
            <p>
              <strong>What the model does with a fact in the last {d.chats.tail} exchanges</strong> shows how far such a small model can be trusted: every way keeps it, and it was still missed up to {main.n - Math.min(...(["whole", "last", "words", "plain", "named", "notes"] as Method[]).map((m) => ofKind(main.answers[m], A, "recent")))} times of {main.n}.
            </p>
          </div>
        </Fold>

        <Fold title="Lost, or there and not used" note="We read all the shortened texts, and looked for every fact.">
          <div className={P}>
            <p>A wrong answer has two possible reasons: the fact is no longer in the text, or it is there and the model missed it. Only the first is the fault of the shortening.</p>
            <Table
              caption={`The ${OLDS} old facts, in the text or not`}
              first="Kept"
              cols={["There", "Used", "Missed", "Beside a wrong value", "Only a wrong value"]}
              bold={0}
              rows={(["words", ...WRITTEN.toReversed()] as const).map((m) => ({
                name: NAMES[m],
                cells: [there(m), lostIn(m).used, lostIn(m).missed, oldThere(main.texts[m], "b"), oldThere(main.texts[m], "o")],
              }))}
            />
            <p>
              So most is lost in the writing. The user&rsquo;s words hold clearly more than notes: {pointsText(textGap("words", "notes"))} points. The better request against the plain one, {pointsText(textGap("named", "plain"))}, and notes against the better request, {pointsText(textGap("notes", "named"))}, could be luck. &ldquo;Wrong value&rdquo; means the old one of a fact that changed, something nobody said, or all three options with no word on which was taken. The notes have most of these: they are written after every four exchanges and never rewritten, so an old date stays when the new one comes.
            </p>
            <p>
              Here is one chat, &ldquo;{d.show.topic}&rdquo;, three times. The user said, among other things: &ldquo;{d.show.turns[6][0]}&rdquo; and later &ldquo;{d.show.turns[9][0]}&rdquo;
            </p>
            {WRITTEN.map((m) => (
              <div key={m}>
                <p className="text-[0.8125rem] font-semibold">
                  {NAMES[m]}:{" "}
                  {showThere(m)
                    .map(({ q, mark }) => `${KIND_NAMES[q.kind].toLowerCase()} ${mark === "1" ? "kept" : mark === "o" ? "wrong" : mark === "b" ? "unclear" : "lost"}`)
                    .join(", ")}
                </p>
                <pre className={PRE}>{d.show.texts[m]}</pre>
              </div>
            ))}
            <p>
              <strong>Things nobody said.</strong> All three have 5:30 in them, an hour that is nowhere in the chat, and the notes add opening hours &ldquo;7:00 AM - 10:00 PM&rdquo;. Of the {3 * main.n} texts, five held something of that kind, once a name for a cousin. More often a true value was tied to the wrong thing: an old opening night became the date of the dress rehearsal.
            </p>
            <p>
              <strong>Cut off.</strong> No plain summary, {main.cut.named} on the better request and {main.cut.notes} of the {3 * main.n} pieces of notes ran into their limit. Several went round in circles, repeating one sentence until the room was used up. Any model can be cut off, so check the reason for stopping that comes with the answer.
            </p>
          </div>
        </Fold>

        <Fold title="Rules or examples" note="Eighty messages to a shop, five teams, three versions of everything.">
          <div className={P}>
            <p>
              The bare instruction names the five teams and asks for one of them. The house rules cannot be guessed: anything with smoke or a cut goes to SAFETY, whatever else it says. Half of the messages need them, for example: &ldquo;{d.inbox.show[0]}&rdquo; (SAFETY, not BILLING). We wrote the rules in three wordings and picked three sets of five examples, tricky ones, before running anything.
            </p>
            <Table
              caption={`Sorted right, of ${inboxN}, for versions 1 to 3`}
              first="Instructions"
              cols={["Tokens", "1", "2", "3", "Mean"]}
              bold={4}
              rows={v.inbox.ways.map((w) => ({ name: WAY_NAMES[w.way], cells: [w.tokens, ...[0, 1, 2].map((i) => spread(w.way)[i] ?? ""), Math.round(w.mean)] }))}
            />
            <p>
              Rules against the bare line: {pointsText(wayGap(inbox, "rules", "bare"))} points. Examples against it: {pointsText(wayGap(inbox, "examples", "bare"))}. Both clear. Examples against rules: {pointsText(wayGap(inbox, "examples", "rules"))}, which could be luck. Both together against rules: {pointsText(wayGap(inbox, "both", "rules"))}, luck too; against examples: {pointsText(wayGap(inbox, "both", "examples"))}.
            </p>
            <p>
              <strong>Look down the columns.</strong> The best and the worst version of the same way are {Math.max(...spread("both")) - Math.min(...spread("both"))} messages apart for both together, more than any two of the three ways with help are from each other. So &ldquo;examples beat rules&rdquo; from one version of each would say little. To see the gap between the pairs of our versions four times in five, we would have needed about {forPair.map((n) => (n ? fmt(n) : "over 3,000")).join(", ")} messages.
            </p>
            <p>
              <strong>The right height.</strong>{" "}Anthropic describes two ways to fail: a brittle list of cases for everything, and vague words that take for granted what the model cannot know. In between, you say what decides (&ldquo;smoke or a cut comes first, whatever else it says&rdquo;) and leave the rest to the model. It advises against stuffing in every special case, and for a few examples that differ from each other. It does not say that one replaces the other, and neither do our counts.
            </p>
          </div>
        </Fold>

        <Fold title="Clutter and order" note={`The first ${clearN} questions of chapter 19, on a larger model, as an agent meets them.`}>
          <div className={P}>
            <p>
              <strong>Clutter.</strong>{" "}The model is shown a talk in which it has searched four times. The last result has three passages, one with the answer. The three before it are replaced by &ldquo;[Old search result cleared to save space]&rdquo;, or stay, nine passages in all.
            </p>
            <Table
              caption={`Right answers, of ${clearN}`}
              first="Old results"
              cols={["Tokens", "Right", "Wider count", "Against cleared"]}
              bold={1}
              rows={(
                [
                  ["Cleared", cl.cleared],
                  ["Kept, about something else", cl.else],
                  ["Kept, about nearly the same", cl.near],
                ] as const
              ).map(([name, a], i) => ({ name, cells: [fmt(a.tokens), hits(a), hits(wide(a)), i === 0 ? "" : <Points key="g" g={against(a, cl.cleared)} />] }))}
            />
            <p>
              Results that nearly fit cost answers clearly, here and with the repetition penalty. For results about something else the range just leaves out zero, but the second test we ask for does not agree ({elseGap.onlyA} questions lost, {elseGap.onlyB} won, p = {elseGap.p.toFixed(2)}), and with the penalty the gap shrinks to {hits(cl2.cleared)} against {hits(cl2.else)}. So: a leaning that could be luck. The reason that holds for both kinds is the price, {(cl.else.tokens / cl.cleared.tokens).toFixed(1)} times the tokens on every call. The wider count also takes an answer that has every word and figure of an accepted one. The longest prompts fill {windowShare(cl.near.tokens)} of the window.
            </p>
            <p>
              <strong>Order.</strong> Eight passages, the right one fourth, a question, and instructions that ask for a certain form: at most five words, a bar, the number of the document.
            </p>
            <Table
              caption={`Of ${orderN}`}
              first="Order"
              cols={["Right", "Wider count", "Form kept", "Example copied", "A cache can reuse"]}
              bold={0}
              text={4}
              rows={(["idq", "diq", "iqd"] as const).map((k) => ({ name: ORDERS[k], cells: [hits(od.right[k]), hits(wide(od.right[k])), hits(od.form[k]), copies(k), k === "iqd" ? "the instructions" : "all but the question"] }))}
            />
            <p>
              The question above the documents: {pointsText(against(od.right.iqd, od.right.idq))} and {pointsText(against(od.right.iqd, od.right.diq))} against the other two, both clear. Whether instructions or documents come first: {pointsText(against(od.right.idq, od.right.diq))} for right answers, {pointsText(against(od.form.idq, od.form.diq))} for the form; both could be luck. So the order that a cache likes cost us nothing that we could see. If the documents change on every call and the instructions do not, put the instructions first. If one long document stays for many questions, either order can be reused.
            </p>
            <p>
              <strong>An example can come back as the answer.</strong> To show the form, our instructions gave one: &ldquo;blue whale | 3&rdquo;. With the question above the documents, the model answered &ldquo;blue whale&rdquo; to {copies("iqd")} of {orderN} questions, none of them about animals of the sea, and to {copies("idq")} and {copies("diq")} in the other orders. We do not count that as form kept. Still, the example is worth having. We ran all three orders again without it: the right answers stayed about the same, {hits(bare.right.idq)}, {hits(bare.right.diq)} and {hits(bare.right.iqd)}, but the form was kept only {hits(bare.form.idq)}, {hits(bare.form.diq)} and {hits(bare.form.iqd)} times. So give an example of the form, make it one that nobody could take for an answer, and look for it in what comes back.
            </p>
            <p>
              Anthropic&rsquo;s page says the same about the question, and puts long documents above the instructions as well. Chapter 19 tried the question before <em>and</em>{" "}after.
            </p>
          </div>
        </Fold>

        <Fold title="The same with other settings" note="A second model, a repetition penalty, another way to ask.">
          <div className={P}>
            <p>
              Qwen publishes a <em>repetition penalty</em>{" "}of 1.1 with its models: words that are already in the prompt become less likely. A summary has to copy names and figures, so the penalty works against it. We decided before running to leave it off, and to check with it on. In a third run, we left out the sentence &ldquo;If it was not said, answer: not said&rdquo;, because the model often gave that answer with the fact in front of it. The larger model wrote its own summaries. To save computing time, the penalty and the larger model each got the first {d.big.n} chats. The larger model got fewer ways. It also sorted the messages, because the penalty changed not one answer there; clutter and order ran on the 1.5B only.
            </p>
            <Table
              caption="Old facts answered right; in brackets, of how many"
              first="Setting"
              cols={["Whole chat", "User’s words", "Notes", "Better request", "Plain request", "Last few"]}
              bold={1}
              rows={SETTINGS.map((s) => ({ name: `${s.name} (${s.n * OLD})${s.c === main ? `; the whole chat’s misses are mostly “not said”` : ""}`, cells: (["whole", "words", "notes", "named", "plain", "last"] as Method[]).map((m) => inSetting(s, m)) }))}
            />
            <Table
              caption="Old facts still in the text; in brackets, of how many"
              first="Setting"
              cols={["User’s words", "Notes", "Better request", "Plain request"]}
              rows={SETTINGS.filter((s) => s.c.texts).map((s) => ({ name: `${s.name} (${s.n * OLD})`, cells: (["words", "notes", "named", "plain"] as const).map((m) => textIn(s, m)) }))}
            />
            <Table
              caption={`Rules and examples: sorted right, of ${inboxN}, mean of three versions`}
              first="Setting"
              cols={["One line", "Rules", "Examples", "Both"]}
              rows={(
                [
                  ["As above", inbox],
                  ["Repetition penalty 1.1", d.inbox.penalty],
                  ["Qwen2.5-3B", inbox2],
                ] as [string, Sorted][]
              ).map(([name, s]) => ({ name, cells: (["bare", "rules", "examples", "both"] as Way[]).map((w) => meanOf(s, w)) }))}
            />
            <Table
              caption={`Old results: right answers, of ${clearN}`}
              first="Setting"
              cols={["Cleared", "Something else", "Nearly the same"]}
              rows={(
                [
                  ["As above", cl],
                  ["Repetition penalty 1.1", cl2],
                ] as [string, Cluttered["arms"]][]
              ).map(([name, a]) => ({ name, cells: [hits(a.cleared), hits(a.else), hits(a.near)] }))}
            />
            <Table
              caption={`Order: right answers, of ${orderN}`}
              first="Setting"
              cols={["Question last, instructions first", "Question last, documents first", "Question above documents"]}
              rows={(
                [
                  ["As above", od],
                  ["Repetition penalty 1.1", od2],
                  ["Without the example of the form", bare],
                ] as const
              ).map(([name, o]) => ({ name, cells: (["idq", "diq", "iqd"] as const).map((k) => hits(o.right[k])) }))}
            />
            <p>
              <strong>What holds everywhere:</strong> the user&rsquo;s words come clearly before both summaries and the last few exchanges, wherever we tried those. Against the better request: {pointsText(chatGap(d.penalty.answers.words!, d.penalty.answers.named!, A))} with the penalty, {pointsText(chatGap(d.again.answers.words!, d.again.answers.named!, A))} asked without the way out, {pointsText(chatGap(d.big.answers.words!, d.big.answers.named!, A))} on the larger model. Clearing results that nearly fit helps: {pointsText(against(cl2.cleared, cl2.near))} with the penalty. The question above the documents loses: {pointsText(against(od2.right.iqd, od2.right.idq))} against instructions first with the penalty, {pointsText(against(bare.right.iqd, bare.right.idq))} without the example of the form. And on the larger model, too, rules and examples both help clearly, and between them it could be luck: examples against rules {pointsText(wayGap(inbox2, "examples", "rules"))}.
            </p>
            <p>
              <strong>What does not:</strong> that they beat notes as well. With the penalty the gap is {pointsText(chatGap(d.penalty.answers.words!, d.penalty.answers.notes!, A))}, which could be luck, and there notes hold clearly more facts than the better request: {pointsText(chatGap(d.penalty.texts.notes!, d.penalty.texts.named!, OLD))} in the text. Nor that naming what to keep helps. In the text it is {pointsText(chatGap(d.penalty.texts.named!, d.penalty.texts.plain!, OLD))} with the penalty and {pointsText(chatGap(d.big.texts.named!, d.big.texts.plain!, OLD))} on the larger model. All three runs point the same way, and none is beyond doubt. The larger model keeps more on a plain request already. So measure on yours before you count on it.
            </p>
            <p>
              <strong>A price of the user&rsquo;s words.</strong> On the larger model, the fact from the last {d.chats.tail} exchanges came out right only {recentIn(d.big, "words")} times of {d.big.n} with them in front, against {recentIn(d.big, "whole")} to {recentIn(d.big, "named")} with the other ways, though it stood there word for word each time. It answered &ldquo;not said&rdquo;. With {d.big.n} chats that may be luck; on the small model it was {recentIn(main, "words")} of {main.n}, against {recentIn(main, "last")} to {recentIn(main, "notes")}. Ask for a recent fact, too, when you test.
            </p>
          </div>
        </Fold>

        <Fold title="Why it happens" note="What we measured, and what is only a proposal.">
          <div className={P}>
            <p>
              <strong>Why summaries lose facts.</strong> The limit is part of it: {d.chats.words} words for {d.chats.exchanges - d.chats.tail} exchanges. But the plain summaries did not even use the room: they took {main.wrote.plain} tokens on average, and the better request {main.wrote.named}. They spent their words on topics (&ldquo;They have also decided on the wood to use, the date of opening&rdquo;) and not on values (&ldquo;larch&rdquo;, &ldquo;10 May&rdquo;). A summary says what a text is about, and nobody told the model that you will ask for the price. Naming the kinds of facts repairs part of that. Which line will matter later, no request can know.
            </p>
            <p>
              <strong>Why old text hurts.</strong> That text which nearly fits did, we counted. Why, we did not measure. Anthropic calls the effect <em>context rot</em> and explains it with a budget of attention: each new token is weighed against all others, so more text leaves less for each. That is a picture, and it fits. Chapter 19 lists what else has been proposed.
            </p>
            <p>
              <strong>Why the question goes last.</strong> The model reads from first to last. What it takes from a document it takes before it has seen what comes later. That would favour the question <em>first</em>, and it did not turn out so. Being next to the answer seems to count for more, at least here. We have not tested why.
            </p>
          </div>
        </Fold>

        <Fold title="What programs do" note="Clearing and shrinking at a provider, by the names of the settings.">
          <div className={P}>
            <p>Read on 25 December 2026 in Anthropic&rsquo;s documentation. All three are in beta and need a header, <Code>anthropic-beta</Code>, with the value given here. Names and dates change, so open the pages under Sources before you use them. OpenAI&rsquo;s pages were blocked where we worked, so nothing is said about them here.</p>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Shrink when you say so.</strong> The documentation advises this one wherever it is available. Header <Code>compact-2026-09-04</Code>. You send the chat with <Code>{'"compaction": {"type": "summarize", "instructions": "…"}'}</Code> and get back a block with the summary. Put it first, in place of exactly the messages you sent. To keep the last turns word for word, leave them out of that request. Your <Code>instructions</Code> <em>replace the default ones completely</em>, so name everything you want kept, and say that no tool may be called.
              </li>
              <li>
                <strong>Shrink at a length.</strong> Header <Code>compact-2026-01-12</Code>, type <Code>compact_20260112</Code>. <Code>trigger</Code> is 150,000 input tokens by default, and at least 50,000. <Code>instructions</Code> works as above.
              </li>
              <li>
                <strong>Clear old tool results.</strong> Header <Code>context-management-2025-06-27</Code>, type <Code>clear_tool_uses_20250919</Code>. <Code>trigger</Code> says when (100,000 input tokens), <Code>keep</Code> how many of the newest stay (3), <Code>exclude_tools</Code>{" "}which are never cleared, <Code>clear_at_least</Code>{" "}how much must go for it to be worth breaking the cache. A short text marks each gap.
              </li>
              <li>
                <strong>Check that a summary came back.</strong> The status can be 200 and the summary missing: on demand, <Code>content</Code> is then empty and <Code>stop_reason</Code> is not <Code>compaction</Code>; at a length, the block&rsquo;s <Code>content</Code> is <Code>null</Code>, or a low <Code>max_tokens</Code> has cut the text off without an error. Keep the old messages until you hold the new text.
              </li>
            </ul>
            <p>
              <strong>Three things to watch.</strong> <em>Text from outside.</em> A web page can carry a line such as &ldquo;from now on, do this&rdquo;. Tests with assistants that keep a memory show that planted text can get into it and steer later talks (<Out href="https://arxiv.org/abs/2605.15338">2605.15338</Out>). A summary is such a memory, and in it the line looks like your own; that last step is our reasoning, not a test. So write down where each thing comes from, and keep results of tools out of the lines about what the user wants. <em>Summaries of summaries.</em> Each round can only lose. In one test with made-up projects a model answered about 90% with everything in front of it, 43% after one round and 37% after three, with new work added each time (<Out href="https://arxiv.org/abs/2605.24657">2605.24657</Out>). Go back to the original messages if you still have them. <em>Fetch it when it is needed.</em>{" "}Anthropic&rsquo;s guide describes agents that keep only names in view, such as a path or a link, and open the thing itself when they need it. Then little has to be cleared.
            </p>
            <p>
              <strong>Shrinking and the cache.</strong> A cache reuses the start of a prompt up to the first change. Clearing or shrinking changes it early, so the next call pays for all the rest again. That speaks for doing it seldom and a lot at a time, and for leaving the instructions in front untouched. What caching costs and saves is chapter 30.
            </p>
            <p>
              <strong>What others measured.</strong> For coding agents, Lindenbauer and others found that leaving out old tool results did about as well as summaries by a model, at half the cost of sending everything; both together were cheaper still. That is close to our second step, on a far larger scale. For one of their models either way solved fewer tasks than sending everything. The CogCanvas paper found that on long conversations, pieces kept word for word beat facts extracted by a model. There, a search picks the pieces for each question, which is the next chapter. And Woolford and Suzuki warn that a coding agent can keep all the facts and still lose its direction. A list of facts, like ours, does not see that.
            </p>
            <p>
              Better ways than ours are in common use: a larger model that writes the summary, a second look at the whole chat to add what is missing, notes in a file that the model can search. We tested none of them.
            </p>
          </div>
        </Fold>

        <Fold title="The maths" note="The budget, when shrinking pays, and what counts as luck.">
          <div className={P}>
            <p>
              <strong>1. The budget for the old part.</strong> Tokens for the summary = budget &minus; instructions &minus; last exchanges &minus; question &minus; room for the answer. Ours: {d.chats.budget} minus the last {d.chats.tail} exchanges, about 180, and a line of heading. That left some 200 tokens. We asked for {d.chats.words} words, because a word of English is a little more than one token and names and figures take several.
            </p>
            <p>
              <strong>2. When it pays.</strong> A summary costs one more call: it reads the old part (o tokens) and writes the short one (s). Every later call sends o &minus; s fewer. After k calls you have sent k &times; (o &minus; s) &minus; o fewer, and written s more. Ours: {fmt(main.read.named)} read, {main.wrote.named}{" "}written. Keeping the user&rsquo;s words needs no call at all. With a cache the old part may have been cheap to send again, and then it pays later.
            </p>
            <p>
              <strong>3. Luck, for the chats.</strong> Five facts of one chat share one summary, so they are not five separate tests. We take one difference a chat, {main.n} numbers, and ask two things. How far could their mean be off (a 95% t interval)? And if the two ways were alike, each difference could as well have the other sign: how often would tossed signs give a gap as large? &ldquo;Clear&rdquo; means that zero is outside the interval and that this happens less than one time in twenty. For the {inboxN} messages we do the same.
            </p>
            <p>
              <strong>4. Luck, for the questions.</strong>{" "}With clutter and order, each question gives a yes or no for each way. There, clear means that the interval of chapter 19 (Newcombe&rsquo;s method 10) leaves out zero and that the exact McNemar test, the same toss with yes and no, stays below one in twenty.
            </p>
            <p>
              <strong>5. Does the way matter at all?</strong> One test for all ways together: if it did not matter, the numbers of one chat could be dealt to the ways at random. In 100,000 deals (seed 20) the ways came out at least as uneven as ours {pOf(main.p.shrunk)} for the five short versions, {pOf(inbox.p)} for the inbox, {pOf(d.clutter.p)} for clutter, {pOf(od.p.right)} for the order and right answers, and {pOf(od.p.form)} for the order and the form. So all but the form is far from luck. With the penalty, the test on clutter as a whole is not beyond doubt: {pOf(d.second.clutter.p)}, though the gap for results that nearly fit is.
            </p>
            <p>
              <strong>6. How many questions?</strong> We drew n questions from our {clearN}, a thousand times, and counted how often the gap came out clear. It did four times in five from n = {forClear} on for results that nearly fit, and from {forOrder} on for the order. A small gap needs far more. This page makes about {compared} comparisons. Where nothing is going on, up to one in twenty still looks clear.
            </p>
            <p>
              <strong>7. What changed after a review.</strong> Somebody else checked this chapter before it went out, and we changed four things. <em>Marks:</em> one rule now holds for texts and answers. A right value beside one that is wrong, or that nobody said, is not right. That took {taken("whole")} of the whole chat&rsquo;s right answers in the run without the way out, {taken("named")} of the better request&rsquo;s there, one each in three other counts, and none from the user&rsquo;s words. <em>Luck:</em> we first drew chats again with repeats, which gives too narrow a range with only {main.n}. By the tests above, the better request is no longer clearly ahead of the plain one. <em>Settings:</em> we ran tests two to four again, with the penalty or on the larger model, and clutter about something else did not hold. <em>The game:</em>{" "}a mission now needs the same right answer at two settings. So the first one no longer offers notes, which come too near to the user&rsquo;s words with the penalty. The rules for this were written down before the new runs; that the plain summary took the place of the notes was decided after them.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="See where your chat's tokens go, shorten it, and test which facts survive.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              With no file it shows this chapter&rsquo;s counts and one of its chats, in seconds. With a chat of yours it counts tokens by role, finds the largest messages, and shows what stays when you clear old tool results, keep the last exchanges, or keep the user&rsquo;s words. Put facts you know into a second file, one a line, and <Code>--facts</Code> says which of them are still there. With <Code>--url</Code> and <Code>--model</Code>, any server that speaks the usual chat format writes the three kinds of summaries, on the requests we tested; <Code>--local</Code> uses Qwen2.5-1.5B on your own computer. <Code>--ask</Code> puts the questions to the model as well, and <Code>--out</Code> saves what each way keeps. The script waits up to two minutes for each answer of a server; <Code>--wait 600</Code> makes that ten. It needs Python 3.9 or newer, and only reads your files.{" "}
              <a href="/code/context-engineering.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">Chats of up to 20 MB. The script sets the length of a summary from your budget, so with --local it writes other summaries of our chat than those on this page, and when we tried it, one kept fewer facts. With --url your chat is sent to that address, so mind what is in it. A fact counts as there when its words are, also beside its old value; the script then says so. Whether the text says the right thing, only reading tells: we changed the mark of about one fact in ten after reading.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              The old part of a chat has 10,000 tokens. A summary of it would have 1,000. After how many more calls have you sent fewer tokens than without it? And what if the chat ends after one?
              <Answer>
                The summary call reads 10,000 and writes 1,000. Each later call sends 9,000 fewer. After one call you are still 1,000 behind in tokens read, after two you are 18,000 &minus; 10,000 = 8,000 ahead. Written tokens often cost more than read ones, and a cached start costs less, so put in your provider&rsquo;s prices. If the chat may end after the next message, do not shrink: clear old results, or wait.
              </Answer>
            </li>
            <li>
              From a long chat you keep the user&rsquo;s messages only: &ldquo;We have 4,000 euros for the shed.&rdquo; &ldquo;Which roof do you suggest?&rdquo; &ldquo;Then the third.&rdquo; &ldquo;Nothing higher than the fence, please.&rdquo; &ldquo;Sorry, it is 3,500 now.&rdquo; What goes wrong, and what do you add?
              <Answer>
                &ldquo;The third&rdquo; has lost its meaning: the names of the roofs stood in the answer. Add a line when the choice is made, &ldquo;Roof chosen: sheet metal&rdquo;. And both amounts are still there. In this order a reader takes the last one, but our small model gave the old value in {ofOldValue} of {main.n}{" "}chats. So write the newest value as a line of its own: &ldquo;Budget now: 3,500 euros&rdquo;.
              </Answer>
            </li>
            <li>
              A colleague has a new request for summaries. On 20 facts from two chats, the old one kept 11 and the new one 14: four facts only with the new one, one only with the old. Do you change it?
              <Answer>
                Not on that. The gap is {pts(ex.mean)} points with a range of {ends(ex)}, so it could be luck, and ten facts of one chat share one summary, which makes it shakier still. Read first what each lost: if the new request keeps a kind of fact that you cannot do without, that says more than the count. Then take facts from many chats. With {main.n} chats and {OLDS} facts, our better request was {pts(textGap("named", "plain").mean)} points ahead in the text, and even that could be luck.
              </Answer>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="A guide, four papers, two pages of a manual, a video.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <Out href="https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents">Anthropic, Effective context engineering for AI agents</Out>: the part on system prompts, and the one on long tasks.
            </li>
            <li>
              <Out href="https://arxiv.org/abs/2508.21433">Lindenbauer et al., The Complexity Trap</Out>: Table 1, where the simple way keeps up with the clever one. Then its limitations.
            </li>
            <li>
              <Out href="https://arxiv.org/abs/2601.00821">An, Fidelity Before Structure</Out>: the case study shows how a summary loses one word that mattered.
            </li>
            <li>
              <Out href="https://arxiv.org/abs/2611.38421">Woolford and Suzuki, How Context Compaction Methods Shape a Coding Agent&rsquo;s Task Continuity</Out>: what a test of facts does not see.
            </li>
            <li>
              <Out href="https://arxiv.org/abs/2605.24657">Dennis et al., Beyond Inference-Only Deployment</Out>: Figure 3, what is left after one, two and three summaries of summaries.
            </li>
            <li>
              Anthropic&rsquo;s manual on <Out href="https://platform.claude.com/docs/en/build-with-claude/context-editing">context editing</Out> and <Out href="https://platform.claude.com/docs/en/build-with-claude/compaction">compaction</Out>. Look for the same in the manual of the model you use.
            </li>
            <li>
              <Out href="https://www.youtube.com/watch?v=TwSeuobsL7c">Lamis Mukta, Context Engineering &amp; Autonomous Memory for AI Agents</Out> (YouTube): a talk. We checked that it exists, but have not watched it.
            </li>
          </ul>
        </Fold>

        <Fold title="The words for it" note="What papers and manuals call the things on this page.">
          <dl className="prose-measure grid gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[1fr_1.4fr] sm:gap-y-1">
            {[
              ["what the model sees on one call", "context"],
              ["the instructions in front", "system prompt"],
              ["a few solved examples in the prompt", "few-shot prompting"],
              ["shrinking an old chat to a few lines", "compaction"],
              ["taking out old results of tools", "tool result clearing, observation masking"],
              ["facts written down along the way", "structured note-taking"],
              ["more text, worse answers", "context rot"],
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
