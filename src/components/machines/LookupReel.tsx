"use client";

import { useEffect, useState } from "react";
import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { chanceOf, type EmbedData } from "@/lib/game/sizeTheLookup";

/**
 * Every character as a dot on one map, played back. The net here gives each
 * character two numbers, so its lookup table IS a map, with no projection.
 * The same map stays on screen throughout: scattered at random, read, nudged
 * into place by real training, then coloured by what each character does.
 * "Alike" is drawn as the game measures it: the same direction from the
 * centre, not just nearness.
 */

const STAGES = ["lookup", "read", "nudge", "groups", "why"] as const;
type Stage = (typeof STAGES)[number];

const fmt = (n: number) => n.toLocaleString("en-GB");
/** A character's two numbers at the random start, as the Read step prints them. */
const fmtXY = (data: EmbedData, c: string) => {
  const [, x, y] = data.map.frames[0].points.find(([p]) => p === c)!;
  return `${x.toFixed(2)}, ${y.toFixed(2)}`;
};
const glyph = (c: string) => (c === " " ? "␣" : c);
/* The punctuation is what measurably pulls together on this map (the tests
   check it against the random start). The space and its neighbour are left
   uncoloured: they are the game's last question. */
const PUNCT = ".,;:!?";
/** The pair whose shared direction the Groups step draws. */
const RAYS = ["?", "!"];
/** The lead-in the Read step lights up. */
const LEAD = "alice";
/** How long each recorded frame of training holds, in ms. */
const TICK = 1100;
const W = 320;
const H = 200;
const PAD = 14;

function colour(c: string, show: boolean, lit: boolean): string {
  if (lit) return "fill-pink-text font-bold";
  if (!show) return "fill-ink";
  if (PUNCT.includes(c)) return "fill-teal-text font-bold";
  return "fill-ink-faint";
}

function MapOf({ data, frame, show, lit }: { data: EmbedData; frame: number; show: boolean; lit: string }) {
  const points = data.map.frames[frame].points;
  const all = data.map.frames.flatMap((f) => f.points);
  const xs = all.map(([, x]) => x);
  const ys = all.map(([, , y]) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const sx = (x: number) => PAD + ((x - x0) / (x1 - x0)) * (W - 2 * PAD);
  const sy = (y: number) => H - PAD - ((y - y0) / (y1 - y0)) * (H - 2 * PAD);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="bg-paper-sunk border-ink/15 block h-auto w-full rounded-[2px] border" aria-hidden>
      {show ? (
        <g className="stroke-teal" strokeWidth={1}>
          <path d={`M${sx(0) - 5} ${sy(0)}h10M${sx(0)} ${sy(0) - 5}v10`} className="stroke-ink" />
          {points
            .filter(([c]) => RAYS.includes(c))
            .map(([c, x, y]) => (
              <line key={c} x1={sx(0)} y1={sy(0)} x2={sx(x)} y2={sy(y)} strokeDasharray="3 2" />
            ))}
        </g>
      ) : null}
      {points.map(([c, x, y]) => (
        <text
          key={c}
          x={0}
          y={0}
          textAnchor="middle"
          dominantBaseline="central"
          className={`data text-[11px] transition-[transform,fill] duration-1000 ease-in-out ${colour(c, show, lit.includes(c))}`}
          style={{ transform: `translate(${sx(x)}px, ${sy(y)}px)` }}
        >
          {glyph(c)}
        </text>
      ))}
    </svg>
  );
}

/** Training played back frame by frame. Mounted fresh each time its step
 *  comes round, so it always starts from the random numbers. */
function Nudging({ data }: { data: EmbedData }) {
  const [at, setAt] = useState(0);
  const last = data.map.frames.length - 1;
  useEffect(() => {
    if (at >= last) return;
    const id = setTimeout(() => setAt((n) => n + 1), TICK);
    return () => clearTimeout(id);
  }, [at, last]);
  return (
    <>
      <MapOf data={data} frame={at} show={false} lit="" />
      <p className="data mt-1.5 text-[0.8125rem]">
        nudges <strong className="tabular-nums">{fmt(data.map.frames[at].step)}</strong>
      </p>
    </>
  );
}

export function LookupReel({ data, never }: { data: EmbedData; never: { net: number; table: number } }) {
  const last = data.map.frames.length - 1;
  const caption: Record<Stage, { label: string; caption: string }> = {
    lookup: {
      label: "Look up",
      caption: "A net cannot read letters. It gives every character a short list of numbers. Here 2 each, so each one is a dot on a map, placed at random.",
    },
    read: {
      label: "Read",
      caption: `To bet on the next letter it looks up the last 5, here "${LEAD}", and feeds their 10 numbers to its neurons, as in chapter 1.`,
    },
    nudge: {
      label: "Nudge",
      caption: "Training nudges these numbers too, like every other knob. Watch them move, on real training.",
    },
    groups: {
      label: "Groups",
      caption: "Nobody told it what punctuation is, yet . , ; : ! ? pulled together: used alike, so alike numbers. Alike means the same direction from the centre (+), like ? and !.",
    },
    why: {
      label: "Why",
      caption: `So a lead-in it never saw, made of characters it knows, still gets a sensible bet. In chapter 8 a 10-number net bet ${chanceOf(never.net).toFixed(1)}% on such letters; a 5-letter count table, with nothing to go on, ${chanceOf(never.table).toFixed(1)}%.`,
    },
  };
  const steps: ReelStep[] = STAGES.map((s) => {
    const w = caption[s].caption.split(/\s+/).length;
    const base = Math.max(5000, Math.round((w / 2.5) * 1000) + 2000);
    return { ...caption[s], ms: s === "nudge" ? Math.max(base, TICK * data.map.frames.length + 3000) : base };
  });
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const stage: Stage = STAGES[at] ?? STAGES[0];
  const settled = stage === "groups" || stage === "why";

  return (
    <Reel
      steps={steps}
      at={at}
      frameRef={ref}
      onPick={go}
      paused={paused}
      onTogglePause={togglePause}
      tone={settled ? "good" : undefined}
      footnote={
        <>
          A real net with 2 numbers per character, trained {fmt(data.steps)} nudges on the first{" "}
          {fmt(data.corpus.train)}{" "}characters of Alice in this site&rsquo;s build. The last step&rsquo;s bets are chapter
          8&rsquo;s, by a 10-number net, on new-page letters whose 5-letter lead-in was never in the training text.
        </>
      }
    >
      {stage === "nudge" ? (
        <Nudging key="nudge" data={data} />
      ) : (
        <>
          <MapOf data={data} frame={settled ? last : 0} show={settled} lit={stage === "read" ? LEAD : ""} />
          <p className="data mt-1.5 text-[0.8125rem]">
            {stage === "read" ? (
              <>
                {Array.from(LEAD).map((c) => (
                  <span key={c} className="text-pink-text mr-1 font-bold">
                    {c}
                  </span>
                ))}
                <span className="text-ink-soft">
                  {" "}= 5 × 2 = 10 numbers in · a is ({fmtXY(data, "a")})
                </span>
              </>
            ) : settled ? (
              <>
                <span className="text-teal-text font-bold">. , ; : ! ?</span>
                <span className="text-ink-faint"> · + is the centre · ␣ is a space</span>
              </>
            ) : (
              <span className="text-ink-faint">nudges 0 · ␣ is a space</span>
            )}
          </p>
        </>
      )}
    </Reel>
  );
}
