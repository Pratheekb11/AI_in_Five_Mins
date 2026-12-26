import { readFileSync } from "node:fs";
import path from "node:path";
import { WhereTheTimeGoes } from "@/components/games/WhereTheTimeGoes";
import { Check } from "@/components/lesson/checks/Check";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { TimeReel } from "@/components/machines/TimeReel";
import type { CheckBeat } from "@/lib/check";
import { type LatencyData, latencyView } from "@/lib/game/whereTheTimeGoes";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";

const lesson = getLesson("latency")!;

export const metadata = lessonMetadata(lesson);

const d = readGameData<LatencyData>("latency.json");
const v = latencyView(d);
const code = readFileSync(path.join(process.cwd(), "public", "code", "time-it.py"), "utf8");
const sec = (x: number) => (x < 1 ? `${Math.round(1000 * x)} ms` : `${x.toFixed(1)} seconds`);
const r = (n: number) => v.read.find((x) => x.tokens === n)!.seconds;
const w = (n: number) => v.write.find((x) => x.tokens === n)!.seconds;

const SOURCES: Source[] = [
  {
    title: "The Adventures of Old Man Coyote",
    publisher: "Thornton W. Burgess (1916), Project Gutenberg 46952",
    url: "https://www.gutenberg.org/ebooks/46952",
    used: "Chapter 14's book, cut to exact lengths for every prompt here.",
    licence: "Public domain",
  },
  {
    title: "Qwen2.5-1.5B-Instruct",
    publisher: "Qwen team, Alibaba (2024)",
    url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct",
    used: "The model timed in every part.",
    licence: "Apache 2.0",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Which part of the call does it shorten?",
    buckets: [
      { id: "read", label: "The reading" },
      { id: "write", label: "The writing" },
    ],
    items: [
      { id: "a", text: "Ask for a one-line answer", bucket: "write" },
      { id: "b", text: "Send only the three most relevant documents", bucket: "read" },
      { id: "c", text: "Put the fixed instructions first, so they can be reused", bucket: "read" },
      { id: "d", text: "Ask for the answer as a short list of names", bucket: "write" },
    ],
    because: "Reading time follows the prompt; writing time follows the answer, one token at a time. Cut the prompt, or reuse its start, to shorten the first; ask for less to shorten the second.",
  },
  {
    kind: "choice",
    prompt: "Every request to your agent starts with the same 3,000 tokens of instructions and tools, then a new question. Where does the question go?",
    options: ["At the top", "At the end", "Between the instructions and the tools"],
    answer: 1,
    because: "Work done on a prompt's start can only be reused while the start is the same. Put what never changes first and what changes last; providers call the reuse prompt caching.",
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

export default function LatencyLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you choose",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Cost and latency: <span className="text-pink-text">where the time goes</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">Every model call does two things: it reads the prompt, then it writes the answer. They cost differently.</p>
          <TimeReel question="What is said about the garden in this document?" />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <WhereTheTimeGoes view={v} />,
    },
  ];

  const lead = (
    <section aria-labelledby="latency-card" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="latency-card" className="display-md">
        What it means on Monday: short answers, a fixed start, only what is needed
      </h2>
      <p className="text-[0.9375rem] leading-snug">
        Qwen2.5-1.5B, timed on one computer&rsquo;s processor with no graphics card: five tries of each timing, and one try for each of 20 questions in the reuse part, medians shown. A graphics card or a provider&rsquo;s servers are far faster, and the ratios change with them; which way each one points is what carries over.
      </p>
      <ol className="space-y-2 text-[0.9375rem] leading-snug">
        <li className="border-pink border-l-4 pl-3">
          <strong>1. Reading grows with the prompt.</strong>{" "}250 tokens took {sec(r(250))}{" "}to read, 4,000 took {sec(r(4000))}: {v.readRatio.toFixed(0)}{" "}times as long for 16 times the text. Every document you add to the prompt, the user waits for.
        </li>
        <li className="border-pink border-l-4 pl-3">
          <strong>2. Writing is slow per token.</strong>{" "}Each written token cost about {sec(v.perWrite)}, against about {(1000 * v.perRead).toFixed(1)}{" "}ms for a token read. The whole call with 256 new tokens took {sec(w(256))}. Ask for the answer you need and no longer; many providers also price written tokens above read ones, so check yours.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>3. Reuse the start.</strong>{" "}With a {v.cache.start.toLocaleString("en-GB")}-token start kept from before, the first new token came in {sec(v.cache.warm)}{" "}instead of {sec(v.cache.cold)}. Put what never changes first, the instructions and any fixed documents, and what changes last, so the start can be reused.
        </li>
        <li className="border-blue border-l-4 pl-3">
          <strong>4. It changed a few answers, by a word.</strong>{" "}{v.cache.same}{" "}of {v.cache.n}{" "}answers were the same token for token both ways. Of the other {v.cache.n - v.cache.same}, three changed inside the answer (&ldquo;belly&rdquo; for &ldquo;stomach&rdquo;, a word added or dropped) and two in the made-up next question the model ran on into. The sums are the same in exact arithmetic; the likely reason is that the model&rsquo;s rounded 16-bit numbers, added in a different order, round differently, though we did not measure it. Check that your answers still pass your tests.
        </li>
        <li className="border-teal border-l-4 pl-3">
          <strong>5. Count before you cut.</strong>{" "}Time your own calls: how many tokens in, how many out, how long to the first token and to the last. The fix depends on which half is slow.
        </li>
      </ol>
      <p className="border-ink/20 border-t pt-3 text-[0.9375rem] leading-snug">
        <strong>Next: when an agent goes wrong, find out where.</strong> Keep a record of every run, sort the failures, and fix the biggest kind.
      </p>
    </section>
  );

  const tail = (
    <>
      <div className="space-y-3">
        <Fold title="How it works" note="The three timings, and their limits.">
          <div className={P}>
            <p>
              <strong>1. Reading.</strong>{" "}Prompts of 250, 500, 1,000, 2,000 and 4,000 tokens, cut from chapter 14&rsquo;s book. For each, the time of one pass through the model over the whole prompt. One warm-up, then five tries; the median is shown. Range of the tries: {d.read.map((x) => `${x.tokens.toLocaleString("en-GB")}: ${x.min} to ${x.max} s`).join("; ")}. That pass also scored every word the model knows at every position, which a real first token does not need, so it overstates reading a little (and is why writing one token, in part 2, took less than reading 500 here). Not planned: timed again scoring only the last position, as generating does, reading took {d.lean.read.map((x) => `${sec(x.median)} for ${x.tokens.toLocaleString("en-GB")}`).join(", ")}: {(d.lean.read[4].median / d.lean.read[0].median).toFixed(0)}{" "}times as long for 16 times the tokens.
            </p>
            <p>
              <strong>2. Writing.</strong>{" "}From a 500-token prompt, 1, 16, 64 and 256 new tokens, the likeliest each time, with no early stop; the whole call timed, reading included. Ranges: {d.write.map((x) => `${x.new}: ${x.min} to ${x.max} s`).join("; ")}. The time per written token is the difference between 64 and 256, divided by 192, so the reading drops out.
            </p>
            <p>
              <strong>3. Reuse.</strong>{" "}A start of {v.cache.start.toLocaleString("en-GB")}{" "}tokens (a one-line instruction and a passage of the book), then 20 short questions of about {v.cache.q}{" "}tokens. Each was timed reading everything, and reading only the question with the work on the start kept from one earlier pass (its key-value cache). Working out the start took {sec(v.cache.build)}{" "}once; for each question it was copied before the clock started, as a server would share it rather than copy it. Ranges: reading everything {Math.min(...d.cache.rows.map((r) => r.cold))} to {Math.max(...d.cache.rows.map((r) => r.cold))} s, reusing {Math.min(...d.cache.rows.map((r) => r.warm))} to {Math.max(...d.cache.rows.map((r) => r.warm))} s. Scoring only the last position (not planned), {sec(d.lean.cold)}{" "}against {sec(d.lean.warm)}. Then each question was answered both ways, 16 new tokens at most, and the answers compared token by token. Not planned: we ran the comparison again afterwards, untimed, keeping the text, to see where the {v.cache.n - v.cache.same}{" "}that differed part (at token {[...v.cache.parts].sort((x, y) => x - y).join(", ")}); it found the same {v.cache.same}{" "}identical. Why they part was not measured; rounding is our explanation.
            </p>
            <p>
              <strong>4. Limits.</strong>{" "}One small model on one processor, with no other model running (a few small scripts and file reads ran alongside; medians absorb such bumps); a graphics card or a provider&rsquo;s servers read far faster, and the share of reading against writing changes with them. Timings vary run to run, so these are medians. A provider&rsquo;s prompt caching rests on the same idea, but its rules (how long the start is kept, how much it must match, what it costs) are its own; read them.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Time your own model calls.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It sends prompts of growing length to a server that speaks the usual chat format and times the first token and the whole answer, streaming, then sends one long start three times with a new question after it, to see whether the later ones come back faster, and prints how many prompt tokens the server says it took from its cache, where it says so. With no address it prints the plan. Python 3.9 or newer, nothing else.{" "}
              <a href="/code/time-it.py" download className={link}>
                Download the script
              </a>
              .
            </p>
            <pre tabIndex={0} role="region" aria-label="The script" className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
            <p className="text-ink-faint text-[0.75rem]">Each run sends text to the address you give and may cost money there.</p>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Your agent sends 8,000 tokens a call and gets 60 back. Users say it is slow to start. Where do you look first?
              <Answer>The reading: 8,000 tokens in, before the first word out. Send fewer documents (chapter 21&rsquo;s search picks the few that matter), or put the fixed part first and reuse it.</Answer>
            </li>
            <li>
              Your agent starts quickly but takes long to finish, and its answers run to 600 tokens. What do you change?
              <Answer>The writing: ask for a shorter answer, a list or a single line. Every token is another pass through the model, and usually costs more than a token read.</Answer>
            </li>
            <li>
              You put the exact time of each request at the top of your system prompt. Your cache savings vanish. Why?
              <Answer>The start changes with every request. Reuse only works while the beginning is the same, so anything that changes, a time, a request number, a user&rsquo;s name, goes after the fixed part.</Answer>
            </li>
          </ol>
        </Fold>

        <Fold title="The words for it" note="What papers and manuals call the things on this page.">
          <dl className="prose-measure grid gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[1fr_1.4fr] sm:gap-y-1">
            {[
              ["reading the prompt", "prefill"],
              ["writing token by token", "decoding"],
              ["waiting for the first word", "time to first token (TTFT)"],
              ["the work kept for each token", "key-value (KV) cache"],
              ["reusing it across requests", "prompt caching, prefix caching"],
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
