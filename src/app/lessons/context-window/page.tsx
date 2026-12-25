import { readFileSync } from "node:fs";
import path from "node:path";
import { PackTheWindow } from "@/components/games/PackTheWindow";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { WindowReel } from "@/components/machines/WindowReel";
import type { CheckBeat } from "@/lib/check";
import {
  against,
  type Arms,
  billOf,
  cacheBytes,
  type Diff,
  DOC_PLACES,
  type Ends,
  endsOf,
  fmt,
  hitsOf,
  LISTED,
  median,
  PAIR_PLACES,
  PASSAGES,
  pctOf,
  ruleError,
  share,
  times,
  TOKENIZERS,
  type Tokenizer,
  upTo,
  wide,
  type WindowData,
  windowView,
} from "@/lib/game/packTheWindow";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("context-window")!;

export const metadata = lessonMetadata(lesson);

/* Every count and every mark stays on the server; the reel and the game get a small view of them. */
const d = readGameData<WindowData>("window.json");
const v = windowView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "context-window.py"), "utf8");

/* Every number the copy quotes, read off the runs. */
const two = (x: number) => x.toFixed(2);
const secs = (x: number) => (x < 10 ? x.toFixed(1) : String(Math.round(x)));
const off = (text: string, k: Tokenizer) => Math.abs(Math.round(100 * ruleError(d.tokens.texts[text], k)));
const signed = (x: number) => `${x < 0 ? "−" : "+"}${Math.abs(Math.round(100 * x))}%`;
/** A difference of two shares, in points out of a hundred. */
const pts = (x: number) => (Math.round(100 * x) === 0 ? "0" : `${x < 0 ? "−" : "+"}${Math.abs(Math.round(100 * x))}`);
const pointsText = (g: Diff) => `${pts(g.mean)} (${pts(g.lo)} to ${pts(g.hi)})`;
const docs = d.docs.arms;
const lists = d.pairs.arms;
const docN = docs["15/1"].marks.length;
const pairN = lists["60/1"].marks.length;
const KEYS = Object.keys(TOKENIZERS) as Tokenizer[];
const TEXT_NAMES: Record<string, string> = {
  story: "A story (Alice)",
  English: "News, English",
  Spanish: "· the same in Spanish",
  German: "· German",
  French: "· French",
  Swahili: "· Swahili",
  Arabic: "· Arabic",
  Chinese: "· Chinese",
  Japanese: "· Japanese",
  Hindi: "· Hindi",
  code: "Python code",
  csv: `${d.tokens.rows} penguins, CSV`,
  table: "· Markdown table",
  once: "· JSON, names written once",
  json: "· JSON on one line",
  laid: "· JSON with indents",
  ids: "100 random ids",
};
type PlaceRow = { name: string; arms: Arms; n: number; places: readonly number[] };
const PLACE_ROWS: PlaceRow[] = [
  { name: "List of 20", arms: lists, n: 20, places: PAIR_PLACES[20] },
  { name: `List of ${LISTED}`, arms: lists, n: LISTED, places: PAIR_PLACES[LISTED] },
  { name: "5 passages", arms: docs, n: 5, places: DOC_PLACES[5] },
  { name: `${PASSAGES} passages`, arms: docs, n: PASSAGES, places: DOC_PLACES[PASSAGES] },
];
const FIRST_ROWS = [PLACE_ROWS[0], PLACE_ROWS[1], PLACE_ROWS[3]];
const contrasts = (e: Ends) => [against(e.first, e.middle), against(e.last, e.middle), against(e.first, e.last)];
const bigD = endsOf(d.bigDocs.arms, PASSAGES, DOC_PLACES[PASSAGES]);
const bigL = endsOf(d.bigPairs.arms, LISTED, PAIR_PLACES[LISTED]);
/** Checks that ran the list of 60 at the first, middle and last place only. */
const onLists = (arms: Arms): Ends => endsOf(arms, LISTED, PAIR_PLACES[LISTED]);
const cutTo = (e: Ends, n: number): Ends => ({ first: upTo(e.first, n), middle: upTo(e.middle, n), last: upTo(e.last, n) });
const bigFirst = (p: number) => against(d.checks.bigFirst[`first 15/${p}`], d.bigDocs.arms[`15/${p}`]);
const bigFirstN = d.checks.bigFirst["first 15/8"].marks.length;
const [bigDN, bigLN] = [bigD.first.marks.length, bigL.first.marks.length];
const BIG_ROWS = [
  { name: `${PASSAGES} passages, ${bigDN} questions`, model: "1.5B", ends: bigD, places: DOC_PLACES[PASSAGES] },
  { name: `${PASSAGES} passages, ${bigDN} questions`, model: "0.5B", ends: cutTo(endsOf(docs, PASSAGES, DOC_PLACES[PASSAGES]), bigDN), places: DOC_PLACES[PASSAGES] },
  { name: `List of ${LISTED}, ${bigLN} lists`, model: "1.5B", ends: bigL, places: PAIR_PLACES[LISTED] },
  { name: `List of ${LISTED}, ${bigLN} lists`, model: "0.5B", ends: cutTo(endsOf(lists, LISTED, PAIR_PLACES[LISTED]), bigLN), places: PAIR_PLACES[LISTED] },
];
const LIST_CHECKS = [
  { name: "As above", ends: endsOf(lists, LISTED, PAIR_PLACES[LISTED]) },
  { name: "One pair a line", ends: onLists(d.checks.layout) },
  { name: "Repetition penalty", ends: onLists(d.checks.penalty) },
  { name: "Both", ends: onLists(d.checks.layoutPenalty) },
  { name: "One prompt at a time", ends: onLists(d.checks.alone) },
];
const cured = [d.checks.layoutFirst, d.checks.layoutFirstPenalty].flatMap((a) => Object.values(a).map(share));
const top = (n: number) => d.docs.ranks.filter((r) => r <= n).length;
const after = [20, LISTED].flatMap((n) => PAIR_PLACES[n as 20].map((p) => lists[`${n}/${p}`]));
const letters = (as: { marks: string }[], m: string) => as.reduce((s, a) => s + [...a.marks].filter((x) => m.includes(x)).length, 0);
const listMiss = { all: letters(after, "okn"), o: letters(after, "o"), k: letters(after, "k"), n: letters(after, "n") };
const wideAdds = Object.values(docs).map((a) => hitsOf(wide(a)) - hitsOf(a));
/** Differences with an interval on this page: places, the 13th, settings of the list, more text, asking first, orders, one prompt at a time and the penalty, the second model. */
const compared = PLACE_ROWS.length * 3 + 2 + LIST_CHECKS.length * 2 + 3 + FIRST_ROWS.length * 3 + 7 + 3 + BIG_ROWS.length * 2 + 4;
const placeP = d.docs.placeTest.p;
const pOf = (p: number) => String(Number(p.toPrecision(2)));
const windowShare = (tokens: number) => `${Math.round((100 * tokens) / d.modelWindow)}%`;
const [askAlone, askPenalty] = [against(d.checks.docsAlone["first 15/8"], d.checks.docsAlone["15/8"]), against(d.checks.docsPenalty["first 15/8"], d.checks.docsPenalty["15/8"])];
const spread = Math.max(...Object.values(d.time.models).flatMap((m) => m.rows.map((r) => r.read[r.read.length - 1] / r.read[0])));
const [penaltyFirst, penaltyFifth] = [1, 5].map((t) => d.chat.penalty.find((x) => x.turn === t)!);
const onceTimes = times(d.tokens.texts.once, d.tokens.texts.csv, "qwen").toFixed(1);
const lineTimes = times(d.tokens.texts.json, d.tokens.texts.csv, "qwen").toFixed(1);
const turns = d.chat.turns;
const bill = billOf(turns);
const small = d.time.models["Qwen2.5-0.5B-Instruct"];
const large = d.time.models["Qwen2.5-1.5B-Instruct"];
const ex = against(docs["5/3"], docs["15/3"]);
/** Tokens the chat template adds a turn: what a call has more than the last one, its answer and the new message. */
const overhead = turns[1].sent - turns[0].sent - turns[0].wrote - turns[1].asked;
const cutAt = (room: number) => turns.filter((t) => t.wrote > room || (t.wrote === room && !t.ended)).length;
const readAt = (m: typeof small, n: number) => median(m.rows.find((r) => r.tokens === n)!.read);
const recall = d.chat.recall;
/** Gigabytes for 32,768 tokens, from a model's published settings. */
const gb = (s: Parameters<typeof cacheBytes>[0]) => ((32768 * cacheBytes(s)) / 1e9).toFixed(1);
/** Text and question, model, marks: the number of questions is the length of the marks. */
const CARD_ROWS: [string, string, Ends][] = [
  [`List of ${LISTED}, asked after`, "0.5B", endsOf(lists, LISTED, PAIR_PLACES[LISTED])],
  [`List of ${LISTED}, asked before and after`, "0.5B", endsOf(lists, LISTED, PAIR_PLACES[LISTED], "first ")],
  [`List of ${LISTED}, asked after`, "1.5B", bigL],
  [`${PASSAGES} passages, asked after`, "0.5B", endsOf(docs, PASSAGES, DOC_PLACES[PASSAGES])],
  [`${PASSAGES} passages, asked before and after`, "0.5B", endsOf(docs, PASSAGES, DOC_PLACES[PASSAGES], "first ")],
  [`${PASSAGES} passages, asked after`, "1.5B", bigD],
];

const SOURCES: Source[] = [
  {
    title: "Lost in the Middle: How Language Models Use Long Contexts",
    publisher: "Liu and others, Stanford, UC Berkeley and Samaya AI (2023)",
    url: "https://arxiv.org/abs/2307.03172",
    used: "Both tasks, the wording of the prompts, the score, and the 2,655 questions with their passages (MIT). Tested on MPT-30B, LongChat-13B, GPT-3.5 and Claude 1.3, with GPT-4 on part of the questions: best with the right passage first or last, worst in between; GPT-3.5 lost more than 20 points at worst. Its own limits: Claude 1.3 was nearly perfect on the keys, the U “only appears in sufficiently large language models”, and Llama 2 with 7B leaned to the end only. It suggests two things to try: relevant passages nearer the start, or fewer of them.",
    licence: "MIT (data)",
  },
  {
    title: "RULER: What’s the Real Context Size of Your Long-Context Language Models?",
    publisher: "Hsieh and others, NVIDIA (2024)",
    url: "https://arxiv.org/abs/2404.06654",
    used: "17 models on 13 made-up tasks. Nearly all pass the simple test of finding one sentence in a long text, and nearly all get worse on the harder tasks as the text grows. All claim 32,000 tokens or more; “only half of them can maintain satisfactory performance” at 32,000. It does not control the place of the fact, and says that made-up tasks do not replace real ones.",
  },
  {
    title: "NoLiMa: Long-Context Evaluation Beyond Literal Matching",
    publisher: "Modarressi and others, LMU Munich and Adobe Research (2025)",
    url: "https://arxiv.org/abs/2502.05167",
    used: "13 models that take 128,000 tokens or more, asked for a fact that shares no words with the question. At 32,000 tokens 11 of them fell below half of what they scored on short texts; GPT-4o went from 99.3% to 69.7%. The loss in the middle showed mainly in its simpler questions; in the harder ones the length mattered more than the place.",
  },
  {
    title: "Context windows",
    publisher: "Anthropic, Claude docs (opened 24 December 2026)",
    url: "https://platform.claude.com/docs/en/build-with-claude/context-windows",
    used: "The window is everything the model can look at when it writes, “including the response itself”. System prompt, tool definitions, results, pictures and reasoning all count, and so do cached parts. “More context isn’t automatically better.” And what happens when it is full.",
  },
  {
    title: "Found in the Middle: Calibrating Positional Attention Bias Improves Long Context Utilization",
    publisher: "Hsieh and others (2024)",
    url: "https://arxiv.org/abs/2406.16008",
    used: "Measured in Vicuna 7B with 20 documents: attention is highest at the start and the end, also after shuffling, and wrong answers come more often from documents that get more of it. Evening it out raised scores by up to 15 points. On why: “The root cause of attention bias is unclear.”",
  },
  {
    title: "On the Emergence of Position Bias in Transformers",
    publisher: "Wu and others (2025)",
    url: "https://arxiv.org/abs/2502.01951",
    used: "A theory with small trained models: looking only backwards favours early words, marking positions favours recent ones. In its experiment, facts were lost in the middle only when the training data favoured both ends.",
  },
  {
    title: "Lost in the Middle: An Emergent Property from Information Retrieval Demands in LLMs",
    publisher: "Salvatore and others (2025)",
    url: "https://arxiv.org/abs/2510.10276",
    used: "Small models trained from nothing on two memory tasks show the U; larger ones show less of it. It proposes that the shape is an adaptation to what training asks for.",
  },
  {
    title: "Effective context engineering for AI agents",
    publisher: "Anthropic (opened 25 December 2026)",
    url: "https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents",
    used: "The words “context rot” and “attention budget”, and its explanation for them, which it gives without a measurement of its own there.",
  },
  {
    title: "Models overview",
    publisher: "Anthropic, Claude docs (opened 25 December 2026)",
    url: "https://platform.claude.com/docs/en/models/overview",
    used: "The window and the separate limit on the answer for its models.",
  },
  {
    title: "Prompt caching",
    publisher: "Anthropic, Claude docs (opened 25 December 2026)",
    url: "https://platform.claude.com/docs/en/build-with-claude/prompt-caching",
    used: "Fixed content goes first; a change breaks the cache from there on; it has a minimum length and lasts five minutes by default.",
  },
  {
    title: "openai-python: chat_completion.py",
    publisher: "OpenAI (source read 25 December 2026)",
    url: "https://github.com/openai/openai-python/blob/main/src/openai/types/chat/chat_completion.py",
    used: "What finish_reason “length” means. For stop_reason “max_tokens” we read Anthropic’s page on stop reasons.",
  },
  {
    title: "Ollama: server/prompt.go, and its page on context length",
    publisher: "Ollama (source read December 2026)",
    url: "https://github.com/ollama/ollama/blob/main/server/prompt.go",
    used: "How one widely used program cuts a chat that is too long: from the oldest message on, keeping the system messages and the last one, with a note in the debug log only. Its page on context length: “4k” tokens by default with less than 24 GB of graphics memory.",
  },
  {
    title: "WMT24++",
    publisher: "Deutsch and others, Google (2025)",
    url: "https://huggingface.co/datasets/google/wmt24pp",
    used: "The same English news in eight more languages, translated by people. We only counted its tokens.",
    licence: "Apache 2.0",
  },
  {
    title: "Palmer Penguins",
    publisher: "Horst, Hill and Gorman (2020)",
    url: "https://allisonhorst.github.io/palmerpenguins/",
    used: "The table of 344 penguins, saved in five layouts.",
    licence: "CC0",
  },
  {
    title: "What is a Context Window? Unlocking LLM Secrets",
    publisher: "IBM Technology, YouTube",
    url: "https://www.youtube.com/watch?v=-QVoIxEpFkM",
    used: "A short talk for more on the idea. We checked that it exists, but have not watched it.",
  },
  {
    title: "Qwen2.5-0.5B-Instruct and Qwen2.5-1.5B-Instruct",
    publisher: "Qwen team, Alibaba (2024)",
    url: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct",
    used: "The two models that answered, as published. Tokens were also counted with the tokenizers of Mistral 7B v0.3 and GPT-4o.",
    licence: "Apache 2.0",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "A chat program for customers has started to go wrong. For each report, which part of the budget do you look at first?",
    buckets: [
      { id: "history", label: "The history", hint: "what is kept of the talk" },
      { id: "docs", label: "The documents", hint: "what else you put in" },
      { id: "room", label: "The room", hint: "space for the answer" },
    ],
    items: [
      { id: "a", text: "After forty messages it asks for the order number again", bucket: "history" },
      { id: "b", text: "The last step of the instructions it wrote is half a word", bucket: "room" },
      { id: "c", text: "It quotes the delivery time from a leaflet about another product", bucket: "docs" },
      { id: "d", text: "The hundredth message costs far more than the first, though it is just as short", bucket: "history" },
    ],
    because: "What was said early may have been cut away, and every call sends all that is kept, so a long talk costs more with each message. Half a word at the end means that the answer hit its wall. And a fact from the wrong leaflet is what extra documents do: one that nearly fits can be taken for the right one.",
  },
  {
    kind: "choice",
    prompt: "You read that asking before the text as well as after it helps a model find facts. Your program sends ten passages with each question. What now?",
    options: ["Ask before and after from now on, as the repeated question costs few tokens", "Try both ways on questions with known answers, the right passage at several places", "Leave it: what was found with one model does not carry over to another one"],
    answer: 1,
    because: `Few tokens, but not always harmless: here it cured a list, and with ${PASSAGES} passages it helped a lot where the right one stood first, and in none of our checks where it stood in the middle. Such a result tells you what to test. Your own questions tell you what to do.`,
  },
];

/** A table whose cells never push a phone sideways. */
const TH = ({ children, wide: first }: { children: React.ReactNode; wide?: boolean }) => <th className={`py-1 pr-1 align-bottom font-semibold sm:pr-2 ${first ? "sm:w-[26%]" : ""}`}>{children}</th>;
const TD = ({ children, bold }: { children?: React.ReactNode; bold?: boolean }) => <td className={`data py-1 pr-1 align-top sm:pr-2 ${bold ? "font-bold" : ""}`}>{children}</td>;
const Name = ({ children }: { children: React.ReactNode }) => <td className="py-1 pr-1 align-top sm:pr-2">{children}</td>;
const TABLE = "w-full text-left text-[0.6875rem] leading-snug sm:text-[0.8125rem]";
const ROW = "border-ink/10 border-b last:border-0";
const link = "underline underline-offset-2";
const Head = ({ cols }: { cols: string[] }) => (
  <thead>
    <tr className="border-ink/20 border-b">
      {cols.map((c, i) => (
        <TH key={c} wide={i === 0}>
          {c}
        </TH>
      ))}
    </tr>
  </thead>
);
/** A difference in points, its interval, and a word when it could be luck. */
const Points = ({ g }: { g: Diff }) => (
  <>
    {pts(g.mean)}{" "}
    <span className="text-ink-faint">
      ({pts(g.lo)} to {pts(g.hi)}){g.real ? "" : " luck"}
    </span>
  </>
);
const P = "prose-measure space-y-3 text-[0.9375rem] leading-relaxed";

export default function ContextWindowLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you pack",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            The context window: <span className="text-blue-text">what goes in?</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">Everything a model knows about your task has to fit into one block of text, on every call.</p>
          <WindowReel words={{ system: d.chat.system, asked: d.chat.first[0].q, answered: d.chat.first[0].a, question: d.chat.first[1].q, reply: d.chat.first[1].a, next: d.chat.third }} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <PackTheWindow view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="window-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="window-card" className="display-md">
        What it means on Monday: write the budget down
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        The <em>context window</em>{" "}is all the text a model can take in at once: your instructions, the talk so far, documents, the question and the answer it is writing. We counted real texts, and tested two small models, Qwen2.5-0.5B and 1.5B. Our longest list filled {windowShare(lists[`${LISTED}/1`].tokens)} of their window and our {PASSAGES} passages {windowShare(docs["15/1"].tokens)}, so facts got lost long before it was full. &ldquo;Clear&rdquo; means too large to be luck, by the test in the maths below. Larger models should find more, so take the checks from here, not the percentages.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-blue border-l-4 pl-3">
          <strong>1. Count, do not guess.</strong> Four characters a token guessed {off("English", "qwen")}% too many tokens for English news, and {off("csv", "qwen")}% too few for a table of figures. For Hindi it guessed {off("Hindi", "qwen")}% too few with one tokenizer and {off("Hindi", "o200k")}% with another. So count your own text with the <em>tokenizer</em>{" "}of the model you will call, the part that cuts text into tokens.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>2. Write the budget, with room for the answer in it.</strong> Window = instructions + history + documents + question + room. Many models also limit the answer by itself, below the window. In our chat {cutAt(d.chat.cap)} of {turns.length} answers were cut off at the {fmt(d.chat.cap)} tokens we allowed. So have your program check why each one ended: <code className="font-data">finish_reason</code> &ldquo;length&rdquo; (OpenAI) and <code className="font-data">stop_reason</code>{" "}&ldquo;max_tokens&rdquo; (Anthropic) mean cut off.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>3. The same facts, in a plainer layout.</strong> Against CSV, our table took {v.laid.qwen.toFixed(1)} times the tokens as JSON with indents and {lineTimes} times on one line, but {onceTimes}{" "}with each column&rsquo;s name written once. So the repeated names cost, more than JSON itself. Check that your model reads the plain one as well; we did not.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>4. Leave out what does not help.</strong> With the right passage third, right answers fell from {pctOf(share(docs["5/3"]))} with 5 passages to {pctOf(share(docs["15/3"]))} with 15. In the order of a real search, whose best five missed it for {docN - top(5)} of {docN} questions, the gain could be luck. So decide on 60 to 100 questions of your own, compared one by one, and keep the cheaper setting unless the gap is clear.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>5. Move one fact and see.</strong> Put the same fact first, in the middle and last. In a list both our models lost it in the middle. Among {PASSAGES} passages the smaller one did worst at the 13th; among 5 nothing showed. So put what matters at the start; the end helped less surely. And test with your real settings. A common one, the repetition penalty (words already used become less likely), lifted the middle of our list from {pctOf(v.list.ends.middle)} to {pctOf(share(d.checks.penalty[`${LISTED}/30`]))}.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>6. Asking first as well as last: only if your test says so.</strong> In the middle of a list it took the smaller model from {pctOf(v.list.ends.middle)} to {pctOf(v.list.ends.middleBoth)}. In the middle of {PASSAGES} passages it helped in none of our {v.docs.tries.length} checks. At our settings right answers even fell, from {pctOf(v.docs.ends[0])} to {pctOf(v.docs.ends[1])}; with that penalty, or on the larger model, the fall could be luck. A trick for one task may not suit another.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>7. In a chat, decide yourself what is dropped.</strong> The model keeps nothing between calls, so each one sends the whole talk: a chat of {fmt(bill.said)} tokens cost {fmt(bill.sent)} sent. When it no longer fits, some programs cut the oldest messages without telling you. Asked then for the budget of 900 pounds, ours said $500. With such facts in the instructions, it got all five right. So keep what must last there, and find out what your library does when the window is full.
        </li>
      </ol>
      <table className={TABLE}>
        <caption className="label text-ink-faint pb-1 text-left">Found or right, by where the wanted fact stood</caption>
        <Head cols={["Text and question", "Model", "Asked", "First", "Middle", "Last"]} />
        <tbody>
          {CARD_ROWS.map(([name, model, e]) => (
            <tr key={name + model} className={ROW}>
              <Name>{name}</Name>
              <TD>{model}</TD>
              <TD>{e.first.marks.length}</TD>
              <TD>{pctOf(share(e.first))}</TD>
              <TD>{pctOf(share(e.middle))}</TD>
              <TD>{pctOf(share(e.last))}</TD>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-ink-soft text-[0.8125rem] leading-snug">&ldquo;Asked&rdquo; is the number of questions, so rows with different numbers do not compare. The questions about passages were picked with the 0.5B: right from the passage alone, wrong without it.</p>
      <p className="label text-ink-faint pt-1">The same words a paper uses</p>
      <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[0.875rem] leading-snug sm:grid-cols-[auto_1fr] sm:gap-y-1">
        {[
          ["all the text a model can look at", <><em>context window</em>, <em>context length</em></>],
          ["the most tokens an answer may have", <><em>max tokens</em>, <em>max output tokens</em></>],
          ["facts lost between start and end", <em key="3">lost in the middle</em>],
          ["finding facts less well as the text grows", <em key="6">context rot</em>],
          ["reusing the stored start of a prompt", <em key="7">prompt caching</em>],
          ["finding one planted sentence in a long text", <em key="4">needle in a haystack</em>],
          ["passages that look right and are not", <em key="5">distractors</em>],
          ["cutting what does not fit", <><em>truncation</em>; from the oldest on, <em>sliding window</em></>],
        ].map(([a, b], i) => (
          <div key={i} className="contents">
            <dt className="text-ink-soft">{a}</dt>
            <dd className="mb-1 font-semibold sm:mb-0">{b}</dd>
          </div>
        ))}
      </dl>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: context engineering.</strong> Now you know what fits, what it costs and what gets lost. So what goes in, in what order, and what do you press into a few lines when the chat grows too long?
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="The maths" note="The budget, the bill of a chat, the memory, and what counts as luck.">
          <div className={P}>
            <p>
              <strong>1. The budget.</strong> window &ge; instructions + history + documents + question + room for the answer, all in tokens. Add the few tokens that the chat template puts around every message: in our chat, {overhead}{" "}a turn. The descriptions of tools it may call, pictures, and the thinking that some models write before the answer count as well.
            </p>
            <p>
              <strong>2. Characters a token.</strong>{" "}Divide the characters of a text by its tokens. The rule of thumb says 4. With c characters a token in truth, the rule is off by c / 4 &minus; 1: at 5 it guesses 25% too many, at 1.4 it guesses 65% too few.
            </p>
            <p>
              <strong>3. A chat&rsquo;s bill.</strong> Say the instructions take s tokens, each question q and each answer a. Call k sends s + k &times; q + (k &minus; 1) &times; a. Add up n calls: n &times; s + q &times; n(n + 1) / 2 + a &times; n(n &minus; 1) / 2. The length of the chat grows with n, the tokens sent grow with n&sup2;. Twice the turns, about four times the tokens sent. Ours, with its real lengths: {turns.length} turns, {fmt(bill.said)} tokens of chat, {fmt(bill.sent)} sent.
            </p>
            <p>
              <strong>4. Money.</strong>{" "}Cost = tokens sent &times; price in + tokens written &times; price out, each price divided by a million if it is given per million. Take both prices from your provider&rsquo;s page on the day; we print none, because they change. A repeated start can be cheaper if the provider keeps it ready (see &ldquo;What length costs&rdquo;). That changes the price, not the space it takes.
            </p>
            <p>
              <strong>5. Memory.</strong> For every token it has read, a model keeps a key and a value for each block and each key-value head (chapter 11). Bytes a token = 2 &times; blocks &times; key-value heads &times; numbers in a head &times; bytes a number. For Qwen2.5-0.5B that is 2 &times; {small.layers} &times; {small.kvHeads} &times; {small.headDim} &times; 2 = {fmt(cacheBytes(small))}. We counted the bytes of the real tensors after 256 to 8,192 tokens, on both our models: exactly that, every time.
            </p>
            <p>
              <strong>6. Luck.</strong> Every place gets the same questions, so we compare question by question. An interval like &ldquo;{pts(ex.lo)} to {pts(ex.hi)}&rdquo; is a 95% interval for a difference of two shares of right answers to the same questions (Newcombe&rsquo;s method 10, made for yes-or-no data and few questions). &ldquo;Clear&rdquo; means that it leaves out zero. It speaks for other questions of this kind, not for other models, wordings or lengths. This page makes about {compared} such comparisons. Where nothing is going on, about one in twenty still looks clear.
            </p>
            <p>
              <strong>7. Does the place matter at all?</strong> One test for all five places together. If the place did not matter, each question&rsquo;s right and wrong marks could be dealt to the places at random. We dealt them {fmt(d.docs.placeTest.deals)} times (seed {d.docs.placeTest.seed}). The share of deals that came out at least as uneven as ours is p: the smaller, the harder to put down to luck.
            </p>
            <p>
              <strong>8. The game.</strong> The ranges that decide missions 1 and 4 were set after we had seen the counts, and the options of mission 3 were reworded after a review, so that one is right at every setting we tried.
            </p>
          </div>
        </Fold>

        <Fold title="Tokens in real things" note="Seventeen texts, three tokenizers, and how wrong four characters a token is.">
          <div className={P}>
            <p>
              The same text, counted by the tokenizers of three models. &ldquo;Off&rdquo; is what the rule of four characters a token would have said, against the true count: +24% means that it guessed too many, &minus;66% too few. Too few is the dangerous side: a prompt you thought would fit does not.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Characters a token, and how far off the rule of four is</caption>
              <Head cols={["Text", "Characters", ...KEYS.map((k) => TOKENIZERS[k])]} />
              <tbody>
                {Object.entries(TEXT_NAMES).map(([k, name]) => (
                  <tr key={k} className={ROW}>
                    <Name>{name}</Name>
                    <TD>{fmt(d.tokens.texts[k].chars)}</TD>
                    {KEYS.map((t) => (
                      <TD key={t}>
                        {two(d.tokens.texts[k].chars / d.tokens.texts[k][t])} <span className="text-ink-faint">({signed(ruleError(d.tokens.texts[k], t))})</span>
                      </TD>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              <strong>Languages.</strong> The eight translations say the same as the English news. English takes {fmt(d.tokens.texts.English.qwen)} tokens with Qwen&rsquo;s tokenizer and Hindi {fmt(d.tokens.texts.Hindi.qwen)}, {times(d.tokens.texts.Hindi, d.tokens.texts.English, "qwen").toFixed(1)} times as many; with GPT-4o&rsquo;s, {times(d.tokens.texts.Hindi, d.tokens.texts.English, "o200k").toFixed(1)} times. So the same service costs more, and fits less, for a reader of Hindi, and by how much depends on the tokenizer.
            </p>
            <p>
              <strong>Layouts.</strong> The {d.tokens.rows} penguins are the same facts five times. As JSON with indents they take {times(d.tokens.texts.laid, d.tokens.texts.csv, "qwen").toFixed(1)}, {times(d.tokens.texts.laid, d.tokens.texts.csv, "mistral").toFixed(1)} and {times(d.tokens.texts.laid, d.tokens.texts.csv, "o200k").toFixed(1)} times the tokens of the CSV with the three tokenizers. JSON on one line repeats every column&rsquo;s name in every row, and indents add spaces and line breaks. With the names written once and the rows as plain lists, JSON takes {onceTimes} times the CSV&rsquo;s tokens on Qwen&rsquo;s tokenizer. That is a table of eight short columns. With long texts in the cells, the names weigh less, and the gap shrinks. And we only counted: which layout your model <em>reads</em> best, we did not test.
            </p>
            <p>
              <strong>Figures and random strings</strong> are among the worst: Qwen&rsquo;s tokenizer takes every digit apart, and a hundred random ids come to {two(d.tokens.texts.ids.chars / d.tokens.texts.ids.qwen)} characters a token. Hindi is lower still with that tokenizer, Chinese and Japanese with the other two.
            </p>
          </div>
        </Fold>

        <Fold title="Place by place" note="Lists and passages, five places each, and more text against position.">
          <div className={P}>
            <p>
              Two tasks from Liu and others (2023), on Qwen2.5-0.5B, always writing the likeliest next token. <strong>Lists:</strong> {pairN} lists of random keys and values, eight characters each (theirs were longer), and the question &ldquo;what is the value of this key?&rdquo; Found means that the exact value is in the answer. <strong>Passages:</strong> {docN} of their real questions, each with one Wikipedia passage that holds the answer and others that a search engine ranked high but that do not. The set of five has the four of them ranked highest, so the ten we add for {PASSAGES} are ranked lower. Right is their score: the first line contains an accepted answer. We kept only questions that this model gets right from the passage alone and wrong without it: {d.screen.chosen} of the {d.screen.seen} we tried, of which the {docN} first were used. So it could read each passage, at least once and alone. All of this is short: the longest list takes {windowShare(lists[`${LISTED}/1`].tokens)} of the model&rsquo;s window of {fmt(d.modelWindow)} tokens, the {PASSAGES} passages {windowShare(docs["15/1"].tokens)}.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Found or right, by the place of the wanted one (in brackets). Question asked after the text</caption>
              <Head cols={["Text", "Tokens", "First", "Early", "Middle", "Late", "Last"]} />
              <tbody>
                {PLACE_ROWS.map(({ name, arms, n, places }) => (
                  <tr key={name} className={ROW}>
                    <Name>{name}</Name>
                    <TD>{fmt(arms[`${n}/${places[0]}`].tokens)}</TD>
                    {places.map((p) => (
                      <TD key={p}>
                        {pctOf(share(arms[`${n}/${p}`]))} <span className="text-ink-faint">({p})</span>
                      </TD>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Differences in points out of a hundred, with 95% intervals</caption>
              <Head cols={["Text", "First − middle", "Last − middle", "First − last"]} />
              <tbody>
                {PLACE_ROWS.map(({ name, arms, n, places }) => (
                  <tr key={name} className={ROW}>
                    <Name>{name}</Name>
                    {contrasts(endsOf(arms, n, places)).map((g, i) => (
                      <TD key={i}>
                        <Points g={g} />
                      </TD>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              <strong>The lists</strong> show the U of the paper: with {LISTED} pairs, both ends clearly beat the middle, though the last place does not in every setting of the next table. With 20 pairs the first place clearly wins, and the lowest point lies at place 15, not in the middle. Most misses are real ones: of the {listMiss.all} misses in these two rows, {listMiss.o} gave another key&rsquo;s value, {listMiss.k} gave a key or nothing, and {listMiss.n} a string that is nowhere in the list.
            </p>
            <p>
              <strong>How sturdy is that loss?</strong>{" "}Our script, on lists laid out a little differently, first found far more in the middle. So we ran the {pairN} lists of {LISTED} again: with every pair and bracket on a line of its own, with the model&rsquo;s own recommended <em>repetition penalty</em> (1.1, it makes every token that is already there a little less likely), and with both. After a review we also ran them one prompt at a time, where all the others were answered several at once.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">List of {LISTED}, asked after, in five settings</caption>
              <Head cols={["Setting", "First", "Middle", "Last", "First − middle", "Last − middle"]} />
              <tbody>
                {LIST_CHECKS.map(({ name, ends }) => (
                  <tr key={name} className={ROW}>
                    <Name>{name}</Name>
                    <TD>{pctOf(share(ends.first))}</TD>
                    <TD>{pctOf(share(ends.middle))}</TD>
                    <TD>{pctOf(share(ends.last))}</TD>
                    <TD>
                      <Points g={against(ends.first, ends.middle)} />
                    </TD>
                    <TD>
                      <Points g={against(ends.last, ends.middle)} />
                    </TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              The middle is the lowest of the three each time, and the start clearly beats it. Its height moves a lot: from {pctOf(v.list.range[0])} to {pctOf(v.list.range[1])}. The penalty lifted it, and then the end&rsquo;s lead could be luck. One prompt at a time lowered it, though only the rounding differs: numbers of 16 bits add up a little differently when prompts share a run. With 32 bits, one at a time, it was {pctOf(share(d.checks.float[`${LISTED}/30`]))}. So read our {pctOf(v.list.ends.middle)}{" "}as &ldquo;about half&rdquo;, and test with the settings you will use.
            </p>
            <p>
              <strong>The passages.</strong> With {PASSAGES}, the place mattered: p = {pOf(placeP[15].score)} for all five together (test 7 in the maths), and {pOf(placeP[15].wide)} by the wider count below. The right passage was used least at the 13th. The two comparisons we had planned, first or last against the exact middle, could be luck. That the 13th lies clearly below the first, {pointsText(against(docs["15/13"], docs["15/1"]))}, and the last, {pointsText(against(docs["15/13"], docs["15/15"]))}, we picked out after seeing the numbers. With 5 passages nothing showed: p = {pOf(placeP[5].score)}. For Llama 2 the paper reports a U with 13B and 70B, and with 7B only a lean to the end, so do not expect one shape from every model.
            </p>
            <p>
              <strong>More text, or the place?</strong> Take the right passage at place 3 of 5 and add ten more. Put them so that it stays at place 3, so that it stays in the middle, or so that two still follow it:
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Right answers at place 3 of 5 ({pctOf(share(docs["5/3"]))}) against 15 passages</caption>
              <Head cols={["What stays the same", "Place", "Right", "5 passages − 15"]} />
              <tbody>
                {(
                  [
                    ["As much text before it", 3],
                    ["As far along", 8],
                    ["As much text after it", 13],
                  ] as const
                ).map(([name, p]) => (
                  <tr key={p} className={ROW}>
                    <Name>{name}</Name>
                    <TD>{p} of 15</TD>
                    <TD>{pctOf(share(docs[`15/${p}`]))}</TD>
                    <TD>
                      <Points g={against(docs["5/3"], docs[`15/${p}`])} />
                    </TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              So here the extra passages did the harm, wherever the right one stood. &ldquo;More text&rdquo; means more passages about nearly the same thing, each with a name or a date that could be the answer. The model can take one of those. One example: asked who discovered the neutron, with James Chadwick&rsquo;s passage first or last of 15, it says Chadwick. With it in the middle, it says Otto Hahn, who is in another passage. Ten passages about something else might do less harm; we did not try.
            </p>
            <p>
              <strong>Does the score decide it?</strong> Theirs is strict: it counts &ldquo;1952 to 1953&rdquo; as wrong where &ldquo;from 1952 until 1953&rdquo; is accepted. We also counted every answer that has all the words and figures of an accepted one, leaving out small words. That adds {Math.min(...wideAdds)} to {Math.max(...wideAdds)} right answers a column, and everything called clear in this fold stays clear.
            </p>
          </div>
        </Fold>

        <Fold title="The fixes, tested" note="Ask first as well, change the order, send fewer. On the same questions.">
          <div className={P}>
            <p>
              <strong>Ask before the text as well as after it.</strong> On lists this found nearly everything. It did so with one pair a line as well, without and with the repetition penalty: {pctOf(Math.min(...cured))} to {pctOf(Math.max(...cured))} at all three places. On 15 passages it helped only where the right one stood first; in the middle and at the end, right answers fell.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Asked before and after, and the change against asking only after</caption>
              <Head cols={["Text", "First", "Middle", "Last"]} />
              <tbody>
                {FIRST_ROWS.map(({ name, arms, n, places }) => (
                  <tr key={name} className={ROW}>
                    <Name>{name}</Name>
                    {[places[0], places[2], places[4]].map((p) => (
                      <TD key={p}>
                        {pctOf(share(arms[`first ${n}/${p}`]))} <Points g={against(arms[`first ${n}/${p}`], arms[`${n}/${p}`])} />
                      </TD>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Liu and others saw the same two sides on larger models: near perfect on keys, and on passages hardly any change, a little better at the very beginning and a little worse elsewhere. Our small model shows the second effect much more strongly.
            </p>
            <p>
              We checked the fall in the middle again. One prompt at a time: {pointsText(askAlone)}{askAlone.real ? `, clear by a hair: before rounding, the upper end is ${two(100 * askAlone.hi).replace("-", "−")}` : ", which could be luck"}. With the model&rsquo;s own repetition penalty: {pointsText(askPenalty)}{askPenalty.real ? "" : ", which could be luck"}, as it could on the larger model in the next fold. So take away that the cure for lists did not carry over, not that it always harms. The gain from sending 5 passages instead of 15 with the right one at place 3 held with the penalty too: {pointsText(against(d.checks.docsPenalty["5/3"], d.checks.docsPenalty["15/3"]))}.
            </p>
            <p>
              <strong>An order you can really make.</strong> You do not know which passage holds the answer, or you would not ask. So we let a small embedding model (chapter 14) sort the 15 by how close they are to the question. It put the right one first for {top(1)} of {docN} questions, and among the best five for {top(5)}.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Right answers, passages in the order a search gives</caption>
              <Head cols={["Sent", "Tokens", "Asked after", "Asked before and after", "Change"]} />
              <tbody>
                {(
                  [
                    ["All 15, best first", "best first 15"],
                    ["All 15, best last", "best last 15"],
                    ["The best 5, best first", "best first 5"],
                    ["The best 5, best last", "best last 5"],
                  ] as const
                ).map(([name, k]) => {
                  const both = d.follow.arms[`first ${k}`];
                  return (
                    <tr key={k} className={ROW}>
                      <Name>{name}</Name>
                      <TD>{fmt(docs[k].tokens)}</TD>
                      <TD>{pctOf(share(docs[k]))}</TD>
                      <TD>{both ? pctOf(share(both)) : "not run"}</TD>
                      <TD>{both ? <Points g={against(both, docs[k])} /> : ""}</TD>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p>
              Best first or best last: could be luck, with 15 and with 5. Sending 5 instead of 15 leaned the right way both times, {pointsText(against(docs["best first 5"], docs["best first 15"]))} best first and {pointsText(against(docs["best last 5"], docs["best last 15"]))} best last, though each could be luck too, and although the right passage was missing from the five for {docN - top(5)} of the {docN} questions. When it is surely there, 5 beat 15 clearly at the first place and in the comparisons of the fold above; at the last place too, but not by the wider count. The widest gap in the table, the best 5 best last against all 15 best first, looks clear at {pointsText(against(docs["best last 5"], docs["best first 15"]))}, but it changes two things at once, we picked it out afterwards, and by the wider count it could be luck ({pointsText(against(wide(docs["best last 5"]), wide(docs["best first 15"])))}). So the gain of sending less depends on how good your search is. Liu and others suggest the same two moves for their larger models: the best passages nearer the start, or fewer of them.
            </p>
            <p>
              The column &ldquo;asked before and after&rdquo; was planned after we had read the others, to see what asking first does to a real order. Nothing we can tell: {pointsText(against(d.follow.arms["first best first 15"], docs["best first 15"]))} with 15, {pointsText(against(d.follow.arms["first best first 5"], docs["best first 5"]))} with 5.
            </p>
          </div>
        </Fold>

        <Fold title="Why a fact gets lost" note="What was measured, and what is only proposed.">
          <div className={P}>
            <p>
              <strong>Measured.</strong> Hsieh and others (2024) looked inside Vicuna 7B, reading 20 documents. Its attention, how much it draws on each earlier word (chapter 11), was highest for the documents at the start and the end. It stayed so when they were shuffled, so the place did it, not the content. Wrong answers came more often from documents that got more attention. Evening it out raised scores by up to 15 points.
            </p>
            <p>
              <strong>Proposed.</strong>{" "}Why attention has that shape is not settled; the same authors call the root cause &ldquo;unclear&rdquo;. Three ideas:
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>How the model is built.</strong> It looks only backwards, which favours early words, and the way it marks positions favours recent ones (Wu and others, 2025). In their small trained models, though, facts were lost in the middle only when the training data favoured both ends.
              </li>
              <li>
                <strong>What training asks for.</strong> Some tasks need a fact from anywhere, others one just read, and the shape may be what serves both (Salvatore and others, 2025). Small models trained on just those two tasks showed it, larger ones less.
              </li>
              <li>
                <strong>Too much to look at.</strong> Anthropic writes of an &ldquo;attention budget&rdquo; that every new token uses up, and of training on mostly shorter texts. That is about <em>context rot</em>, getting worse with length, more than about the middle.
              </li>
            </ul>
            <p>We did not look inside our own models. We know that they lost facts, not why.</p>
          </div>
        </Fold>

        <Fold title="The second model" note="Qwen2.5-1.5B, three times the size, on the longer texts.">
          <div className={P}>
            <p>
              The same questions and lists, fewer of them, at three places, asked after the text. The questions had been picked for the smaller model.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Qwen2.5-1.5B, and the smaller model on the same ones</caption>
              <Head cols={["Text", "Model", "First", "Middle", "Last", "First − middle", "Last − middle"]} />
              <tbody>
                {BIG_ROWS.map(({ name, model, ends, places }) => (
                  <tr key={name + model} className={ROW}>
                    <Name>{name}</Name>
                    <TD>{model}</TD>
                    {[ends.first, ends.middle, ends.last].map((a, i) => (
                      <TD key={places[i]}>{pctOf(share(a))}</TD>
                    ))}
                    <TD>
                      <Points g={against(ends.first, ends.middle)} />
                    </TD>
                    <TD>
                      <Points g={against(ends.last, ends.middle)} />
                    </TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              The larger model finds more, and still loses facts in the middle: the first place clearly beats it on both tasks, though with passages only just: with the wider count of right answers above, that one could be luck ({pointsText(against(wide(bigD.first), wide(bigD.middle)))}). Its last place leans the same way each time. So both models lose facts in the middle of a list. For passages, the smaller one shows that the place matters, and the larger one only leans that way.
            </p>
            <p>
              <strong>Asking first as well,</strong> on {bigFirstN} of its questions about passages: {pointsText(bigFirst(1))} at the first place, {pointsText(bigFirst(8))} in the middle, {pointsText(bigFirst(15))} at the last. It did not help this model anywhere, and the losses could be luck. We did not ask first on its lists, nor run the other lengths or orders on it. Both are small. What a model of today with a window of a million tokens does, you can find out only by asking it.
            </p>
          </div>
        </Fold>

        <Fold title="What length costs" note="Seconds to read, seconds a new token, and memory. One CPU.">
          <div className={P}>
            <p>
              The opening of <em>Alice in Wonderland</em>, cut to six lengths and read by both models on this machine ({d.time.threads} cores, nothing else running), five times each in shuffled order. Then 16 new tokens. The middle one of five, with the fastest and slowest.
            </p>
            {Object.entries(d.time.models).map(([name, m]) => (
              <table key={name} className={TABLE}>
                <caption className="label text-ink-faint pb-1 text-left">{name.replace("-Instruct", "")}</caption>
                <Head cols={["Tokens in the prompt", "Seconds to read it", "Seconds a new token", "Memory kept"]} />
                <tbody>
                  {m.rows.map((r) => (
                    <tr key={r.tokens} className={ROW}>
                      <TD bold>{fmt(r.tokens)}</TD>
                      <TD>
                        {secs(median(r.read))} <span className="text-ink-faint">({secs(r.read[0])} to {secs(r.read[r.read.length - 1])})</span>
                      </TD>
                      <TD>
                        {median(r.step).toFixed(3)} <span className="text-ink-faint">({r.step[0].toFixed(3)} to {r.step[r.step.length - 1].toFixed(3)})</span>
                      </TD>
                      <TD>{Math.round(m.cacheBytes[r.tokens] / 1e6)} MB</TD>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
            <p>
              Reading takes about twice as long, or a little more, for twice the tokens: {secs(readAt(small, 1024))} seconds for 1,024 and {secs(readAt(small, 8192))} for 8,192 on the small model, {secs(readAt(large, 1024))} and {secs(readAt(large, 8192))} on the larger. That is the wait before the first word. A new token takes longer too, as it looks back at everything before it. The memory is the formula&rsquo;s, to the byte: {fmt(cacheBytes(small))} bytes a token for the small model and {fmt(cacheBytes(large))} for the larger. From their published settings, 32,768 tokens would take {gb(d.memory["Qwen2.5-7B"])} GB on Qwen2.5-7B and {gb(d.memory["Mistral 7B v0.3"])} GB on Mistral 7B v0.3, at two bytes a number, for one chat, next to the weights.
            </p>
            <p>
              This is one rented computer without a graphics card, one text, and one chat at a time. Some rounds ran much faster than others, up to {spread.toFixed(1)} times, though nothing else of ours was running; the ranges show it. A model you call over the internet runs on other machines and serves many people at once, so its seconds will differ. That more tokens mean more reading and more memory holds there too; measure how much.
            </p>
            <p>
              <strong>Reading the same start twice.</strong> Some services keep what the model worked out for the start of a prompt and reuse it: <em>prompt caching</em>, from{" "}
              <a href="/lessons/prompt-retrieve-or-fine-tune" className={link}>
                chapter 14
              </a>
              . It works only as far as the start is unchanged. With Anthropic it also needs a minimum length, and lasts five minutes unless you ask for more. So put first what stays the same, tools, instructions and fixed documents, and last what changes. Two moves of this chapter break it: a new question put before the documents, and dropping the oldest messages, which changes everything after the instructions.
            </p>
          </div>
        </Fold>

        <Fold title="A chat, turn by turn" note="What each call sent, and what was lost when we cut it.">
          <div className={P}>
            <p>
              We wrote {turns.length} messages about planning a day out for a team, and Qwen2.5-1.5B answered each, with the whole chat sent every time. The first message says that 14 people are coming, with 900 pounds, on 11 June, from Leeds, and that Priya cannot eat nuts.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Tokens at each turn</caption>
              <Head cols={["Turn", "New message", "Sent", "Answer", "Sent so far"]} />
              <tbody>
                {turns.map((t, i) =>
                  [0, 1, 2, 4, 7, 10, turns.length - 1].includes(i) ? (
                    <tr key={i} className={ROW}>
                      <TD bold>{i + 1}</TD>
                      <TD>{t.asked}</TD>
                      <TD>{fmt(t.sent)}</TD>
                      <TD>{t.ended ? fmt(t.wrote) : `${fmt(t.wrote)}, cut off`}</TD>
                      <TD>{fmt(turns.slice(0, i + 1).reduce((a, x) => a + x.sent, 0))}</TD>
                    </tr>
                  ) : null,
                )}
              </tbody>
            </table>
            <p>
              Then we asked five questions about those facts, three times: with the whole chat, {fmt(recall[0].sentFull)} tokens; with the chat cut to fit {fmt(d.chat.window)}, by dropping the oldest messages until the rest fits; and with the same cut, but the facts of turn 1 written into the instructions, which the cut keeps.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Facts from turn 1, asked at the end</caption>
              <Head cols={["Question", "Whole chat", "Oldest messages cut", "Cut, facts in the instructions"]} />
              <tbody>
                {recall.map((r) => (
                  <tr key={r.q} className={ROW}>
                    <Name>{r.q.replace(" Answer in a few words.", "")}</Name>
                    <Name>{r.full}</Name>
                    <Name>{r.cut}</Name>
                    <Name>{r.pinned}</Name>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Once the first message is gone, no model can know what it said. What matters is what it does then: twice it made something up, a budget and a city, and nothing in the answer tells you. It is one chat and one small model; a better one may admit more often that it does not know, but it cannot remember either. One sentence in the instructions brought all five facts back.
            </p>
            <p>
              <strong>What programs do when it does not fit</strong> differs, so look it up for yours:
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Refuse.</strong> Anthropic&rsquo;s API answers with an error, &ldquo;prompt is too long&rdquo;, if the prompt alone is over the window. If only prompt plus room is over it, its newer models start, and stop with the reason <code className="font-data break-all">model_context_window_exceeded</code> when the window is full.
              </li>
              <li>
                <strong>Drop the oldest messages.</strong>{" "}Ollama does, for a chat, unless you tell it not to: it keeps the system messages and the last one, and writes a note only in its debug log. That is the rule we used above. Its window starts at &ldquo;4k&rdquo; tokens on machines with less than 24 GB of graphics memory, whatever the model could take.
              </li>
              <li>
                <strong>Cut off the end.</strong> A tokenizer of the Transformers library, called with <code className="font-data">truncation=True, max_length=2048</code>, keeps the start of the text for our model. We gave it the same chat: of {fmt(d.chat.blunt.of)} tokens it kept the first {fmt(d.chat.blunt.kept)}, and the question was not among them. The model went on writing an old packing list.
              </li>
            </ul>
          </div>
        </Fold>

        <Fold title="Room for the answer" note="The same answers, with less and less room.">
          <div className={P}>
            <p>
              The most tokens an answer may have is a wall, not a wish: the model does not know of it, and is cut off mid-word. Always writing the likeliest token, a model with less room writes the same answer up to the cut. So from the lengths of our {turns.length} answers we can count how many a smaller room would have cut.
            </p>
            <table className={TABLE}>
              <caption className="label text-ink-faint pb-1 text-left">Answers cut short, of {turns.length}</caption>
              <Head cols={["Room, in tokens", "Cut short"]} />
              <tbody>
                {[64, 128, 256, 512, d.chat.cap].map((n) => (
                  <tr key={n} className={ROW}>
                    <TD bold>{fmt(n)}</TD>
                    <TD>{cutAt(n)}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              We ran one again with room for {d.chat.room.tokens}: &ldquo;{d.chat.room.asked}&rdquo; All that came back:
            </p>
            <pre className="bg-paper-sunk border-ink/15 overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug whitespace-pre-wrap">{d.chat.room.text}</pre>
            <p>
              The full one took {fmt(d.chat.room.full.tokens)}. These are chatty answers to open questions, and three of the longest went round in circles, where more room would not help. The model&rsquo;s repetition penalty was off. With it on, the fifth answer {penaltyFifth.ended ? `ended by itself after ${fmt(penaltyFifth.wrote)} tokens` : "was still cut off"}, and the first {penaltyFirst.ended ? `ended by itself after ${fmt(penaltyFirst.wrote)}` : `was still cut off at ${fmt(penaltyFirst.wrote)}`}. Your own will have other lengths. So look at the longest you need, give room for that and some more, and have the program check the reason for stopping. If you ask for a list or a table that another program reads, one cut row can spoil the whole.
            </p>
            <p>
              <strong>How large are windows?</strong> Our two models take {fmt(d.modelWindow)}{" "}tokens. Anthropic lists 1 million for its newest models and 200,000 for Claude Haiku 4.5, and a separate limit for the answer: 128,000 and 64,000 (read on 25 December 2026). Such numbers change, and the program in between can set a smaller window, as Ollama does. So look up three: the model&rsquo;s window, its limit for the answer, and what your program really passes on.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Count your files, budget them, price a chat, and test your model.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              With no file it repeats this chapter&rsquo;s sums, in seconds. With files of yours it counts their tokens, says whether they fit with room for an answer, and, for JSON, how much a plainer layout would save. <code className="font-data whitespace-nowrap">--turns</code> works out what a chat sends, and what it costs at prices you type in. <code className="font-data whitespace-nowrap">--places</code> hides one line of a list first, in the middle and last, and counts how often a model finds it, asked after the list and asked before it too. <code className="font-data whitespace-nowrap">--mine</code> does the same with your own questions and passages, one question a line in a file, and also tries fewer passages. Both take any server that speaks the usual chat format, or run Qwen2.5-0.5B on your own computer, where the list test took about five minutes on four cores. It needs Python 3.9 or newer.{" "}
              <a href="/code/context-window.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">Text files of up to 20 MB. Its test asks for an exact copy of a random string, which is easier than most real questions, and passages behaved differently here. So a model that passes may still lose facts in your documents: use <code className="font-data whitespace-nowrap">--mine</code>, with 60 to 100 questions. Twenty lists, as it runs by default, show large gaps only and scatter a lot. One such run of ours found 15 of 20 in the middle, where the {pairN} lists above say {pctOf(v.list.ends.middle)}.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Your window has 8,192 tokens. Instructions take 400, the question up to 100, and you want room for 800. Each passage is about 150 tokens. How many fit into a single question, and how many once there are 3,000 tokens of history?
              <details className="text-ink-soft mt-1">
                <summary className={`cursor-pointer ${link}`}>Answer</summary>
                8,192 &minus; 400 &minus; 100 &minus; 800 = 6,892, and 6,892 / 150 = 45.9, so 45. With the history, 3,892 / 150 = 25.9, so 25. That is how many <em>fit</em>. How many you should send is another question: with our small model 15 did worse than 5.
              </details>
            </li>
            <li>
              Instructions of 200 tokens, questions of 50, answers of 250. How many tokens does a chat of 10 turns send? And one of 20?
              <details className="text-ink-soft mt-1">
                <summary className={`cursor-pointer ${link}`}>Answer</summary>
                n = 10: 10 &times; 200 + 50 &times; 55 + 250 &times; 45 = 2,000 + 2,750 + 11,250 = 16,000. n = 20: 4,000 + 50 &times; 210 + 250 &times; 190 = 4,000 + 10,500 + 47,500 = 62,000. Twice the turns, 3.9 times the tokens. At a price of p per million tokens sent, multiply by p and divide by a million.
              </details>
            </li>
            <li>
              A colleague shows that your model finds a planted sentence anywhere in 100,000 tokens, every time. &ldquo;So we can paste in all our contracts.&rdquo; What do you answer?
              <details className="text-ink-soft mt-1">
                <summary className={`cursor-pointer ${link}`}>Answer</summary>
                That the test is the easy one. A planted sentence stands out, and nothing around it looks like the answer. Contracts are full of dates and sums that do. RULER found models nearly perfect on planted sentences that got worse on harder tasks as the text grew. Take 60 to 100 real questions whose answers you know. Ask each with few passages and with many, the right one at different places. Compare question by question, and keep the cheaper setting unless the gap is clear. The script does this with <code className="font-data whitespace-nowrap">--mine</code>.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="Three papers, a guide, a video, and what to look for in each.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <a href="https://arxiv.org/abs/2307.03172" target="_blank" rel="noreferrer noopener" className={link}>
                Liu et al., Lost in the Middle
              </a>
              : the figures with the U, then appendix E, where smaller models do not show it.
            </li>
            <li>
              <a href="https://arxiv.org/abs/2404.06654" target="_blank" rel="noreferrer noopener" className={link}>
                Hsieh et al., RULER
              </a>
              : how a model can pass the needle test and fail everything a little harder. Read the limitations as well.
            </li>
            <li>
              <a href="https://arxiv.org/abs/2502.05167" target="_blank" rel="noreferrer noopener" className={link}>
                Modarressi et al., NoLiMa
              </a>
              : what happens when question and fact share no words, on newer models.
            </li>
            <li>
              <a href="https://platform.claude.com/docs/en/build-with-claude/context-windows" target="_blank" rel="noreferrer noopener" className={link}>
                Anthropic, Context windows
              </a>
              : what counts towards the window, and what happens when it is full. Find the same page for the model you use.
            </li>
            <li>
              <a href="https://www.youtube.com/watch?v=-QVoIxEpFkM" target="_blank" rel="noreferrer noopener" className={link}>
                IBM Technology, What is a Context Window?
              </a>{" "}
              (YouTube): the idea in a talk. We checked that it exists, but have not watched it.
            </li>
          </ul>
        </Fold>
      </div>

      <Fold title="Check yourself" note="Two questions. It marks itself.">
        <Check slug={lesson.slug} beats={CHECK} />
      </Fold>
    </>
  );

  return <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} lead={lead} tail={tail} />;
}
