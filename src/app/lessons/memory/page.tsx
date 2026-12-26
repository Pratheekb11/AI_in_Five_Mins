import { readFileSync } from "node:fs";
import path from "node:path";
import { WhatItRemembers } from "@/components/games/WhatItRemembers";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { MemoryReel } from "@/components/machines/MemoryReel";
import type { CheckBeat } from "@/lib/check";
import { armOf, fmt, gap, MEM_NAMES, type MemArm, type MemoryData, memoryView, only, type Versus } from "@/lib/game/whatItRemembers";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("memory")!;

export const metadata = lessonMetadata(lesson);

const d = readGameData<MemoryData>("memory.json");
const v = memoryView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "memory-test.py"), "utf8");

const N = d.n;
const ARMS: MemArm[] = ["none", "full", "notes", "search"];
const r = (a: MemArm) => armOf(v, a);
const pts = (x: number) => (Math.round(100 * x) === 0 ? "0" : `${x < 0 ? "−" : "+"}${Math.abs(Math.round(100 * x))}`);
const ends = (g: { lo: number; hi: number }) => `${pts(g.lo)} to ${pts(g.hi)}`;
const byType = (a: MemArm, b: MemArm, t: "s" | "u") => gap(only(d.arms[a].ok, d.types, t), only(d.arms[b].ok, d.types, t));
const fullNoneS = byType("full", "none", "s");
const fullNoneU = byType("full", "none", "u");
const searchFullS = byType("search", "full", "s");
const searchFullU = byType("search", "full", "u");

const SOURCES: Source[] = [
  {
    title: "LongMemEval: Benchmarking Chat Assistants on Long-Term Interactive Memory",
    publisher: "Wu, Wang, Yu and others (2024); the cleaned files as published on Hugging Face, opened 26 December 2026",
    url: "https://huggingface.co/datasets/xiaowu0162/longmemeval-cleaned",
    used: `The chats, questions and accepted answers: the “oracle” file, where each question comes with only the earlier chats that hold its answer. We took every question of two types whose answer is three words or fewer: ${v.nS} about something said once, ${v.nU} about something the user changed later.`,
    licence: "MIT",
  },
  {
    title: "LongMemEval (paper)",
    publisher: "Wu and others (2024)",
    url: "https://huggingface.co/papers/2410.10813",
    used: "The question types, among them knowledge updates (a fact the user changed). Abstract only.",
  },
  {
    title: "Qwen2.5-1.5B-Instruct",
    publisher: "Qwen team, Alibaba (2024)",
    url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct",
    used: "The model in every run: answering, and writing the notes.",
    licence: "Apache 2.0",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Which way of remembering suits each assistant first?",
    buckets: [
      { id: "full", label: "Keep the whole history" },
      { id: "search", label: "Search what was said" },
    ],
    items: [
      { id: "a", text: "A help chat that rarely runs past twenty messages", bucket: "full" },
      { id: "b", text: "A tutor that has talked with the same student for a year", bucket: "search" },
      { id: "c", text: "A form-filling assistant used once per customer", bucket: "full" },
      { id: "d", text: "A personal assistant that should recall a dentist's name from months ago", bucket: "search" },
    ],
    because: "Short histories fit in the prompt and cost little. Long ones do not fit, and most of each prompt would be irrelevant, so search what was said, and test it on questions about old chats, including facts that changed.",
  },
  {
    kind: "choice",
    prompt: "Your assistant keeps notes the model writes after each chat. A user changed their address last week; the assistant still uses the old one. What do you check first?",
    options: ["Whether a bigger model writes better notes", "Whether the notes hold the new address, dated", "Whether the prompt says to be careful"],
    answer: 1,
    because: "Notes keep only what the model chose to write. Read them: if the new address is missing, the fix is in what the notes keep; if both are there with no dates, the model cannot tell which is newer.",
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

export default function MemoryLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you choose",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Memory: <span className="text-pink-text">what an assistant carries to the next chat</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">Each conversation starts from nothing. Here is one user, two chats, and a question a month later.</p>
          <MemoryReel said={d.reel.said} question={d.reel.q} date={d.reel.date} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <WhatItRemembers view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="memory-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="memory-card" className="display-md">
        What it means on Monday: choose what to carry, and test it
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        We asked Qwen2.5-1.5B {N} questions about earlier chats from LongMemEval, four ways. Each question came with only the one or two chats that hold its answer, about {fmt(d.words)} words: the easy case. Real histories are longer, with much more that does not matter.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-pink border-l-4 pl-3">
          <strong>1. The model remembers nothing; your code does.</strong>{" "}With no memory it got {r("none").right} right; with the earlier chats in the prompt, {r("full").right}.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>2. Here a search did as well as the whole history, at a tenth of the tokens.</strong>{" "}Searching the user&rsquo;s own past messages by keywords and keeping the best 4 got {r("search").right}, the same as the whole history, with prompts of about {fmt(r("search").tokens)} tokens instead of {fmt(r("full").tokens)}. That is no proof they are equal: each got {v.gaps.search.onlyA} questions the other missed, and the search could still be up to {Math.abs(Math.round(100 * v.gaps.search.lo))} in a hundred worse. And here the search was easy: the user wrote about {d.said} messages a question (about {d.saidS} for a fact said once), so 4 was often most of them. Over months of chats it has to be good, and you have to test it.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>3. Watch facts that change.</strong>{" "}On the {v.nU} questions about something the user later changed, the whole history got {r("full").u} and the search {r("search").u}; on the {v.nS} about something said once, {r("full").s} and {r("search").s}. Neither difference is clear. Reading the whole history&rsquo;s wrong answers after the runs, several gave the value from the earlier chat (&ldquo;Chicago&rdquo; when Rachel had since moved to the suburbs), though every chat in the prompt carried its date, and so did the question. Dates alone did not settle it; a few questions even ask for the earlier value. Test your own memory on facts that change.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>4. Notes keep what the model chose.</strong>{" "}Notes written after each chat, and nothing else, got {r("notes").right}, against the whole history&rsquo;s {r("full").right}{v.gaps.notes.real ? ": a clear gap" : ", a gap that could be luck"}. Of the {d.notesLost.n} questions the whole history got right and the notes wrong, {d.notesLost.missing} had the answer nowhere in the notes, word for word: the model had not written it down. These notes came from one untuned instruction to a small model; a bigger model or a better instruction may keep more, and only a test on your own questions will tell.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>5. Test memory with questions about the past.</strong>{" "}Write questions whose answers sit in earlier chats, some about facts that changed, and run each design on them before you choose.
        </li>
      </ol>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: skills and tools on demand.</strong> Show the model a short list first and the details only when it asks, and measure what that saves.
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="Four ways, side by side" note={`${N} questions, one model.`}>
          <div className={P}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[0.75rem] leading-snug sm:text-[0.8125rem]">
                <caption className="label text-ink-faint pb-1 text-left">Right answers, all and by kind of question; tokens read for each question</caption>
                <thead>
                  <tr className="border-ink/20 border-b">
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Memory
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Right of {N}
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Said once ({v.nS})
                    </th>
                    <th scope="col" className="py-1 pr-2 font-semibold">
                      Changed ({v.nU})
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
                        {MEM_NAMES[a]}
                      </th>
                      <td className="data py-1 pr-2 align-top font-bold">{r(a).right}</td>
                      <td className="data py-1 pr-2 align-top">{r(a).s}</td>
                      <td className="data py-1 pr-2 align-top">{r(a).u}</td>
                      <td className="data py-1 pr-2 align-top">{fmt(r(a).tokens)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Pairs, right answers, as planned: the whole history against none <Points g={v.gaps.full} />; on the questions said once <Points g={fullNoneS} />, on those changed later <Points g={fullNoneU} />. Notes against the whole history <Points g={v.gaps.notes} />; the search against the whole history <Points g={v.gaps.search} />. Not planned, by kind: the search against the whole history <Points g={searchFullS} /> on facts said once, <Points g={searchFullU} /> on facts changed later. A point is one question in a hundred; the range in brackets is where the true gap probably lies. Could be luck means that range holds zero, or the test says such a split would come by chance more than one time in twenty.
            </p>
            <p>
              Tokens for the notes count writing them too: the model reads each chat once to write its notes ({fmt(d.arms.notes.noteTokens ?? 0)} tokens), then only the notes are sent ({fmt(d.arms.notes.tokens)}). Here each question had its own chats, so its notes were written once and read once; in an assistant they are written once and read for every later question, so they cost less there. The search&rsquo;s best 4 held a message the dataset marks as holding the answer in {d.foundLast.s} of the {v.nS} questions said once; for the {v.nU} changed later, it held the newer of the two in {d.foundLast.u}. Right means the answer contains the accepted one. That misses some fair answers (&ldquo;under the bed&rdquo; for &ldquo;under my bed&rdquo;) and credits some lists and guesses (a &ldquo;Yes&rdquo; from no memory). Every prompt also carries the model&rsquo;s own default system line, which is most of no memory&rsquo;s tokens.
            </p>
          </div>
        </Fold>

        <Fold title="The notes it wrote" note="One question the notes got wrong, the commonest way.">
          <div className={P}>
            <p>
              <strong>{d.notesShow.q}</strong> <span className="text-ink-faint">Accepted: {d.notesShow.gold}.</span>
            </p>
            {d.notesShow.notes.map((n, i) => (
              <div key={i}>
                <p className="text-[0.8125rem] font-semibold">{d.notesShow.notes.length > 1 ? `Notes after chat ${i + 1}` : "Notes after the chat"}</p>
                <pre className="bg-paper-sunk border-ink/15 overflow-auto rounded-[2px] border p-2 text-[0.75rem] leading-snug whitespace-pre-wrap font-data">{n}</pre>
              </div>
            ))}
            <p>
              From the notes it answered &ldquo;{d.notesShow.answer}&rdquo;; from the whole history, &ldquo;{d.notesShow.full}&rdquo;. We picked this question after the runs, as the first about something said once where the whole history was right, the notes wrong and the answer nowhere in the notes, the commonest way the notes lost. The reel&rsquo;s question was also picked after the runs, as an example of a fact that changed; there the notes and the search were right and the whole history wrong, which is not typical.
            </p>
          </div>
        </Fold>

        <Fold title="Answers, side by side" note="The first three questions of each kind in the file, four ways. Here notes and the search do better than over all 111.">
          <ul className="prose-measure space-y-2 text-[0.875rem] leading-snug">
            {d.examples.map((e) => (
              <li key={e.q} className="border-ink/15 border-l-2 pl-2">
                <strong>{e.q}</strong> <span className="text-ink-faint">Accepted: {e.gold}. {e.type === "knowledge-update" ? "Changed in a later chat." : "Said once."}</span>
                {ARMS.map((a) => (
                  <span key={a} className="block">
                    {MEM_NAMES[a]}: {e[a]} <span className="text-ink-faint">({e.ok[a] ? "right" : "wrong"})</span>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </Fold>

        <Fold title="How it works" note="The chats, the four prompts, luck.">
          <div className={P}>
            <p>
              <strong>1. The chats.</strong>{" "}Each question comes with the earlier chats that hold its answer (one for a fact said once, two for a fact that changed), each with its date, and the date of the question. In LongMemEval&rsquo;s harder files the same questions hide among about 50 or about 500 chats that do not matter; we used the easy file so that the whole history fits in a small model&rsquo;s prompt. We kept the {N} questions of the two kinds whose accepted answer is three words or fewer, so that a simple rule can mark them; {d.dropped} longer ones were left out.
            </p>
            <p>
              <strong>2. The prompts.</strong>{" "}Every prompt ends with the date, the question and &ldquo;Answer with a few words only.&rdquo; No memory adds nothing. The whole history adds every chat in date order. Notes: after each chat the model was asked to &ldquo;write short notes of the facts about the user in this conversation that would be worth remembering later&rdquo;, and only those notes, dated, go in. The search ranks the user&rsquo;s own messages by keywords (BM25, chapter 21) against the question and adds the best 4, dated; it leaves out the assistant&rsquo;s replies, which suits these questions, all about what the user said.
            </p>
            <p>
              <strong>3. Luck.</strong>{" "}The same questions in each arm, so we count those only one arm gets right: the exact McNemar test with Newcombe&rsquo;s interval, as in chapter 21. The plan was written before the runs, at the top of the script, but committed only after the no-memory and search runs had finished; we ran those two again from the committed script and got {d.rerun}. We corrected one line of it after the runs (some changed facts ask for the earlier value), and say so there.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Your own chats, four ways.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              With no file it shows what three of the four ways would put in the prompt for a made-up user (notes need a model to write them). With a file of your own dated chats and questions, and a server that speaks the usual chat format, it runs all four and counts right answers and prompt sizes; each question sees only the chats from on or before its date. Python 3.9 or newer, nothing else.{" "}
              <a href="/code/memory-test.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre tabIndex={0} role="region" aria-label="The script" className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">Your chats are sent to the address you give, so mind what is in them.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Your assistant&rsquo;s chats average 3,000 tokens, and a user has had 40 of them. How long is the prompt if you keep the whole history, and what would you do instead?
              <Answer>120,000 tokens before the new message: beyond many models&rsquo; window, slow and costly on every turn. Search the past messages (or notes) for what this question needs, and keep the last chat or two in full.</Answer>
            </li>
            <li>
              A user said &ldquo;I live in Leeds&rdquo; in March and &ldquo;we moved to York&rdquo; in May. A keyword search for &ldquo;where do I live&rdquo; finds both. What must the prompt carry so the model answers York?
              <Answer>The date of each message, and a line saying that the newer one is right unless the question asks about the past. In this chapter dates alone did not stop wrong old answers, so better still: when you store a fact that replaces another, mark the old one as replaced, and test it.</Answer>
            </li>
            <li>
              On your 30 test questions, notes get 20 right and the whole history 24. Is the whole history better?
              <Answer>Not yet shown. Count the questions only one of them got right: even 4 against 0 is not clear, and it takes 6 against 0 (chapter 21). And weigh the cost: if the whole history is ten times the tokens, a small gain may not be worth it.</Answer>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note="A benchmark and its paper.">
          <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
            <li>
              <Out href="https://huggingface.co/papers/2410.10813">Wu et al., LongMemEval</Out>: the harder settings, with the answer hidden among many chats, and the other kinds of memory question (time, many sessions, refusing when the answer was never said).
            </li>
          </ul>
        </Fold>

        <Fold title="The words for it" note="What papers and manuals call the things on this page.">
          <dl className="prose-measure grid gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[1fr_1.4fr] sm:gap-y-1">
            {[
              ["the past in the prompt", "conversation history, context"],
              ["notes kept between chats", "long-term memory, memory summaries"],
              ["a search over past messages", "retrieval-based memory"],
              ["a fact that changed later", "knowledge update"],
              ["one chat", "session"],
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
