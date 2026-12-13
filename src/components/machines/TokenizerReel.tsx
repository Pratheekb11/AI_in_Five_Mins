"use client";

import { LayoutGroup, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import type { TokenizerData } from "@/lib/game/trainTheTokenizer";

/**
 * One sentence from the book, tokenized by the real tokenizer this chapter
 * trains, played back merge by merge. Each chip is one token; when a merge
 * glues two chips, the left one grows over the right and the count drops.
 * The sentence never leaves the screen.
 */

const STAGES = ["bytes", "count", "merge", "words", "fallback"] as const;
type Stage = (typeof STAGES)[number];

const fmt = (n: number) => n.toLocaleString("en-GB");
/** How long each recorded frame holds while merging, in ms. */
const TICK = 1000;
/** The words the last step tokenizes, one it learned and two it did not. */
const FALLBACK = [" Alice", " ALICE", " Wonderland"];

const show = (t: string) => t.replace(/ /g, "␣");
/** Where each token starts in the sentence: a merged token keeps its left half's key. */
const startsOf = (tokens: string[]) => tokens.reduce<number[]>((acc, t, i) => [...acc, i === 0 ? 0 : acc[i - 1] + tokens[i - 1].length], []);
/** Whether token i is either half of an a-then-b pair. */
const pairAt = (t: string[], i: number, a: string, b: string) =>
  (t[i] === a && t[i + 1] === b) || (t[i] === b && t[i - 1] === a);

/** The sentence as chips, keyed by where each token starts so a merge animates. */
function Chips({ tokens, lit }: { tokens: string[]; lit?: (i: number) => boolean }) {
  const keyed = startsOf(tokens).map((k, i) => ({ k, t: tokens[i], i }));
  return (
    <LayoutGroup>
      <p className="flex flex-wrap gap-[3px]" aria-hidden>
        {keyed.map(({ k, t, i }) => (
          <motion.span
            key={k}
            layout
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className={`data rounded-[2px] border px-[3px] py-[1px] text-[0.8125rem] leading-tight whitespace-pre ${
              lit?.(i) ? "border-pink bg-pink-wash text-pink-text font-bold" : "border-ink/25 bg-paper-sunk"
            }`}
          >
            {show(t)}
          </motion.span>
        ))}
      </p>
    </LayoutGroup>
  );
}

/** Merges played back frame by frame. Mounted fresh each time its step comes round. */
function Merging({ data, to }: { data: TokenizerData; to: number }) {
  const frames = data.reel.frames.filter((f) => f.merges >= 1 && f.merges <= to);
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (at >= frames.length - 1) return;
    const id = setTimeout(() => setAt((n) => n + 1), TICK);
    return () => clearTimeout(id);
  }, [at, frames.length]);
  const f = frames[at];
  const before = at === 0 ? data.reel.frames[0].tokens : frames[at - 1].tokens;
  /* A token is new if nothing started at its place with the same text a frame ago. */
  const was = new Set(startsOf(before).map((k, i) => `${k}:${before[i]}`));
  const starts = startsOf(f.tokens);
  const m = data.firstMerges[f.merges - 1];
  return (
    <>
      <Frame merges={f.merges} tokens={f.tokens} lit={(i) => !was.has(`${starts[i]}:${f.tokens[i]}`)} />
      <p className="data text-ink-soft mt-1 text-[0.8125rem]" aria-hidden>
        {m ? (
          <>
            latest merge {show(m.a)} + {show(m.b)} → <span className="text-pink-text font-bold">{show(m.a + m.b)}</span>
            {m.a.startsWith("<") ? <span className="text-ink-faint"> (bytes of a curly quote, not in this sentence)</span> : null}
          </>
        ) : (
          "\u00a0"
        )}
      </p>
    </>
  );
}

function Frame({ merges, tokens, lit }: { merges: number; tokens: string[]; lit?: (i: number) => boolean }) {
  return (
    <>
      <Chips tokens={tokens} lit={lit} />
      <p className="data mt-2 text-[0.8125rem]">
        merges <strong className="tabular-nums">{fmt(merges)}</strong>
        <span className="text-ink-faint"> · </span>
        tokens <strong className="text-pink-text tabular-nums">{tokens.length}</strong>
      </p>
    </>
  );
}

export function TokenizerReel({ data }: { data: TokenizerData }) {
  const frames = data.reel.frames;
  const first = data.firstMerges[0];
  const last = frames.at(-1)!;
  const words = FALLBACK.map((w) => data.o200k.words.find((x) => x.word === w)!);
  const caption: Record<Stage, { label: string; caption: string }> = {
    bytes: {
      label: "Bytes",
      caption: `A computer stores text as bytes, 256 possible values. Start with one token per byte: ${frames[0].tokens.length} for this sentence.`,
    },
    count: {
      label: "Count",
      caption: `Count every pair of neighbours in the book. The commonest is a space then "t": ${fmt(first.n)} times.`,
    },
    merge: {
      label: "Merge",
      caption: "Glue the commonest pair into one new token, then count again. Each merge adds one token to the vocabulary.",
    },
    words: {
      label: "Words",
      caption: `After ${fmt(last.merges)} merges every word used twice is one token: ${last.tokens.length} here. Then no pair occurs twice, and training stops.`,
    },
    fallback: {
      label: "Unseen",
      caption: "A word it never learned still goes in, as smaller pieces, down to single bytes. No word is ever unknown, only expensive.",
    },
  };
  const steps: ReelStep[] = STAGES.map((s) => {
    const w = caption[s].caption.split(/\s+/).length;
    const base = Math.max(5000, Math.round((w / 2.5) * 1000) + 2000);
    const merging = frames.filter((f) => f.merges >= 1 && f.merges <= 50).length;
    return { ...caption[s], ms: s === "merge" ? Math.max(base, TICK * merging + 2500) : base };
  });
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const stage: Stage = STAGES[at] ?? STAGES[0];

  return (
    <Reel
      steps={steps}
      at={at}
      frameRef={ref}
      onPick={go}
      paused={paused}
      onTogglePause={togglePause}
      tone={stage === "words" ? "good" : undefined}
      footnote={
        <>
          A real byte-pair tokenizer, trained in this site&rsquo;s build on the first {fmt(data.corpus.train)}{" "}
          characters of Alice. Every frame is its own output; ␣ is a space.
        </>
      }
    >
      <div className="min-h-[9.5rem]">
        {stage === "bytes" ? (
          <Frame merges={0} tokens={frames[0].tokens} />
        ) : stage === "count" ? (
          <Frame merges={0} tokens={frames[0].tokens} lit={(i) => pairAt(frames[0].tokens, i, first.a, first.b)} />
        ) : stage === "merge" ? (
          <Merging key="merge" data={data} to={50} />
        ) : stage === "words" ? (
          <Frame merges={last.merges} tokens={last.tokens} />
        ) : (
          <>
            <Frame merges={last.merges} tokens={last.tokens} />
            <ul className="mt-3 space-y-1.5">
              {words.map((w) => (
                <li key={w.word} className="flex flex-wrap items-center gap-2">
                  <span className="data text-ink-soft w-24 shrink-0 text-[0.8125rem]">{show(w.word)}</span>
                  <Chips tokens={w.pieces} lit={() => w.pieces.length > 1} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Reel>
  );
}
