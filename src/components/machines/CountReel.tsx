"use client";

import { useEffect, useState } from "react";
import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { type BigramData, chanceOf, type ReelBet, reelBets } from "@/lib/game/countOrLearn";

/**
 * The simplest language model, played back. One row of bars, the bets on the
 * letter after "t", stays on screen throughout: counted, turned into bets,
 * used to write, scored, and then learned again by a net from even bets.
 */

const STAGES = ["count", "bet", "write", "score", "knobs"] as const;
type Stage = (typeof STAGES)[number];

const fmt = (n: number) => n.toLocaleString("en-GB");
const glyph = (c: string) => (c === " " ? "space" : c);
/** The bars' full height, as a bet. The tallest bet is about a third. */
const TOP = 0.35;
/** How long each recorded training step of the net holds, in ms. */
const TICK = 520;

function Bars({ bets, counts }: { bets: ReelBet[]; counts?: number[] }) {
  return (
    <div className="flex h-24 items-end gap-1.5 sm:h-28" aria-hidden>
      {bets.map((b, i) => (
        <div key={b.letter} className="flex h-full flex-1 flex-col items-center justify-end gap-0.5">
          <span className="data text-[0.6875rem] leading-none tabular-nums">
            {counts ? fmt(counts[i]) : `${(100 * b.p).toFixed(1)}%`}
          </span>
          <span
            className={`block w-full rounded-t-[2px] transition-[height] duration-500 ${i === 0 ? "bg-blue" : "bg-ink/30"}`}
            style={{ height: `${Math.max(2, (100 * b.p) / TOP)}%` }}
          />
          <span className="data text-ink-soft text-[0.6875rem] leading-none">{glyph(b.letter)}</span>
        </div>
      ))}
    </div>
  );
}

/** The one-layer net learning the row from even bets. Mounted fresh each time
 *  its step comes round, so it always starts from zero knobs. */
function Learning({ data }: { data: BigramData }) {
  const [at, setAt] = useState(0);
  const last = data.net.curve.length - 1;
  useEffect(() => {
    if (at >= last) return;
    const id = setTimeout(() => setAt((n) => n + 1), TICK);
    return () => clearTimeout(id);
  }, [at, last]);
  const point = data.net.curve[at];
  return (
    <>
      <Bars bets={reelBets(data, "net", at)} />
      <p className="data mt-2 flex justify-between text-[0.8125rem]">
        <span>
          nudges <strong className="tabular-nums">{fmt(point.step)}</strong>
        </span>
        <span>
          typical bet on new pages <strong className="tabular-nums">{chanceOf(point.heldOut).toFixed(1)}%</strong>
        </span>
      </p>
    </>
  );
}

export function CountReel({ data }: { data: BigramData }) {
  const t = data.pairs.rows.find((r) => r.after === "t")!;
  const q = data.pairs.rows.find((r) => r.after === "q")!;
  const blind = chanceOf(data.blind).toFixed(1);
  const V = data.corpus.alphabet.length;
  const share = (n: number) => Math.round((100 * n) / t.total);
  const word = data.pairs.unseen[0].word;
  const caption: Record<Stage, { label: string; caption: string }> = {
    count: {
      label: "Count",
      caption: `The simplest language model just counts which letter follows which. Here, in the first 90% of Alice.`,
    },
    bet: {
      label: "Bet",
      caption: `Divide by the total and counts become bets: ${share(t.top[0][1])}% on "h" after "t". One row per character, ${fmt(data.pairs.cells)} pairs in all.`,
    },
    write: {
      label: "Write",
      caption: `To write, it rolls a die weighted by the row's bets, then moves to that letter's row.`,
    },
    score: {
      label: "Score",
      caption: `On pages it never counted, it scores 0%: "${word}" has a pair it never saw, so it bet nothing on it.`,
    },
    knobs: {
      label: "As a net",
      caption: `The same job as a net: ${fmt(data.net.knobs)} knobs, all at zero, nudged as in chapter 1. They learn the counts, and never bet exactly 0%.`,
    },
  };
  const steps: ReelStep[] = STAGES.map((s) => {
    const w = caption[s].caption.split(/\s+/).length;
    /* Slow enough for a first-time reader: 2.5 words a second, plus a beat. */
    const base = Math.max(5000, Math.round((w / 2.5) * 1000) + 2000);
    /* The net's step waits for its whole training to play, then a beat. */
    return { ...caption[s], ms: s === "knobs" ? Math.max(base, TICK * data.net.curve.length + 4000) : base + (s === "write" ? 2000 : 0) };
  });
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const stage: Stage = STAGES[at] ?? STAGES[0];
  const counted = reelBets(data, "count");

  return (
    <Reel
      steps={steps}
      at={at}
      frameRef={ref}
      onPick={go}
      paused={paused}
      onTogglePause={togglePause}
      tone={stage === "score" ? "bad" : stage === "knobs" ? "good" : undefined}
      footnote={
        <>
          Real counts from the first {fmt(data.corpus.train)} characters of Alice; scores on{" "}
          {fmt(data.evalPositions)}{" "}letters of the last tenth. The net is trained in this site&rsquo;s build.
        </>
      }
    >
      <p className="text-ink-soft mb-2 text-[0.8125rem] leading-snug">
        After <span className="data bg-paper-sunk rounded-[2px] px-1">t</span>,{" "}
        {stage === "count" ? "what came next, counted" : stage === "knobs" ? "the net's bets on what comes next" : "its bets on what comes next"}
        {stage === "bet" ? (
          <>
            {" "}
            <span className="text-ink-faint">(after &ldquo;q&rdquo;: {(100 * q.top[0][1] / q.total).toFixed(1)}% on &ldquo;u&rdquo;)</span>
          </>
        ) : null}
      </p>
      {stage === "knobs" ? (
        <Learning key="knobs" data={data} />
      ) : (
        <Bars bets={counted} counts={stage === "count" ? t.top.map(([, n]) => n) : undefined} />
      )}
      {stage === "count" ? (
        <p className="data mt-2 text-[0.8125rem] leading-relaxed break-words">
          {Array.from(data.samples.snippet).map((c, i, all) => (
            <span
              key={i}
              className={c === "t" ? "bg-blue-wash text-blue-text font-bold" : all[i - 1] === "t" ? "bg-pink-wash text-pink-text font-bold" : undefined}
            >
              {c}
            </span>
          ))}
        </p>
      ) : stage === "write" ? (
        <p className="data bg-paper-sunk mt-2 rounded-[2px] p-2 text-[0.8125rem] leading-snug break-words">
          <span className="text-ink-faint">{data.samples.prompt}</span>
          {data.samples.pairs}
        </p>
      ) : stage === "score" ? (
        <div className="data mt-2 grid grid-cols-2 gap-2 text-[0.8125rem]">
          <p className="border-pink/60 rounded-[2px] border p-2">
            pair table <strong className="text-pink-text text-base">0%</strong>
            <span className="text-ink-soft block text-[0.75rem]">bet on &ldquo;h&rdquo; after &ldquo;d&rdquo;: 0</span>
          </p>
          <p className="border-ink/20 rounded-[2px] border p-2">
            even guessing <strong className="text-base">{blind}%</strong>
            <span className="text-ink-soft block text-[0.75rem]">1 in {V} on every letter</span>
          </p>
        </div>
      ) : stage === "knobs" ? (
        <p className="text-ink-soft mt-1 text-[0.75rem] leading-snug">
          Its bet on &ldquo;h&rdquo; after &ldquo;d&rdquo;: <strong className="data">{Number((100 * data.net.dh).toPrecision(2))}%</strong>, not 0.
          Reading one letter, a net can only copy the table. Mission 3 pits one that reads 5 letters against the tables.
        </p>
      ) : null}
    </Reel>
  );
}
