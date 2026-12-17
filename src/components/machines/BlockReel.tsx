"use client";

import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import type { BlockData } from "@/lib/game/breakTheBlock";

/**
 * One passage from the held-back pages, read by the real model this chapter
 * trains. The passage never leaves the screen: first chapter 9's fixed
 * window lights its last letters, then one attention head's weights light
 * the letters it looked at, then every head in turn, then the block that
 * wraps them, then what reading further back bought.
 */

const STAGES = ["window", "look", "heads", "block", "further"] as const;
type Stage = (typeof STAGES)[number];

const show = (t: string) => t.replace(/ /g, "␣");
const fmt = (n: number) => n.toLocaleString("en-GB");
/** How long each head holds in the "heads" step, in ms. */
const HEAD_MS = 1700;

type Habit = keyof BlockData["habits"][number][number];
const HABIT_WORDS: Record<Habit, string> = {
  self: "the letter it is on",
  previous: "the letter just before",
  wordStart: "the start of the word",
  sameChar: "earlier copies of the same letter",
  afterSame: "what came after earlier copies of this letter",
};

/** A head's strongest habit, in words. */
export function habitOf(h: BlockData["habits"][number][number]): { habit: Habit; share: number } {
  const [habit, share] = (Object.entries(h) as [Habit, number][]).sort((a, b) => b[1] - a[1])[0];
  return { habit, share };
}

/** The head the reel opens with: the one whose last-letter weights are most spread over earlier letters. */
export function showcase(data: BlockData): [number, number] {
  let best: [number, number] = [0, 0];
  let score = -1;
  data.passage.att.forEach((hs, l) =>
    hs.forEach((rows, h) => {
      const row = rows.at(-1)!;
      /* Weight on letters other than the last two: it reached back. */
      const back = row.slice(0, -2).reduce((a, b) => a + b, 0);
      if (back > score) {
        score = back;
        best = [l, h];
      }
    }),
  );
  return best;
}

/** The passage, each letter shaded by a weight, then the letter to write. */
function Passage({ data, weights, box }: { data: BlockData; weights?: number[]; box?: number }) {
  const text = data.passage.text;
  const max = weights ? Math.max(...weights) : 1;
  return (
    <p className="data flex flex-wrap gap-y-[3px] text-[0.9375rem] leading-tight" aria-hidden>
      {[...text].map((c, i) => {
        const w = weights ? weights[i] / max : 0;
        const boxed = box !== undefined && i >= text.length - box;
        return (
          <motion.span
            key={i}
            className={`px-[1px] whitespace-pre ${boxed ? "outline-blue outline-1 -outline-offset-1 outline" : ""}`}
            animate={{ backgroundColor: `color-mix(in oklab, var(--color-pink) ${Math.round(85 * w)}%, transparent)` }}
            transition={{ duration: 0.5 }}
          >
            {show(c)}
          </motion.span>
        );
      })}
      <span className="border-pink text-pink-text ml-[2px] border px-[2px] font-bold">?</span>
    </p>
  );
}

/** Every head in turn, mounted fresh each time its step comes round. */
function Heads({ data }: { data: BlockData }) {
  const all = data.passage.att.flatMap((hs, l) => hs.map((rows, h) => ({ l, h, row: rows.at(-1)! })));
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (at >= all.length - 1) return;
    const id = setTimeout(() => setAt((n) => n + 1), HEAD_MS);
    return () => clearTimeout(id);
  }, [at, all.length]);
  const { l, h, row } = all[at];
  const { habit, share } = habitOf(data.habits[l][h]);
  return (
    <>
      <Passage data={data} weights={row} />
      <p className="data text-ink-soft mt-2 text-[0.8125rem]">
        block {l + 1}, head {h + 1}
        <span className="text-ink-faint"> · </span>
        across new pages, {Math.round(100 * share)}% of its weight on{" "}
        <span className="text-pink-text font-bold">{HABIT_WORDS[habit]}</span>
      </p>
    </>
  );
}

function Block({ data }: { data: BlockData }) {
  const box = "border-ink/30 bg-paper-sunk rounded-[2px] border px-2 py-1 text-center text-[0.8125rem] font-semibold";
  const [top, ...rest] = data.passage.bets;
  return (
    <div className="space-y-2">
      <Passage data={data} />
      <div className="flex flex-wrap items-center gap-1.5 text-[0.8125rem]" aria-hidden>
        <span className="text-ink-soft">letters + positions →</span>
        {Array.from({ length: data.model.layers }, (_, i) => (
          <span key={i} className="border-blue flex items-center gap-1 rounded-[2px] border border-dashed p-1">
            <span className={box}>attention</span>
            <span className="text-blue-text font-bold">+</span>
            <span className={box}>small net</span>
            <span className="text-blue-text font-bold">+</span>
          </span>
        ))}
        <span className="text-ink-soft">→ bets</span>
      </div>
      <p className="data text-[0.8125rem]">
        next letter: <strong className="text-teal-text">{show(top[0])}</strong> {Math.round(100 * top[1])}%
        {rest.slice(0, 3).map(([c, p]) => (
          <span key={c} className="text-ink-soft">
            {" "}
            · {show(c)} {Math.round(100 * p)}%
          </span>
        ))}
        <span className="text-ink-faint"> · really: {show(data.passage.next)}</span>
      </p>
    </div>
  );
}

/** Surprise on new pages against letters seen, both models, as a small chart. */
function Further({ data }: { data: BlockData }) {
  const W = 300;
  const H = 120;
  const xs = data.windows.map((w) => w.window);
  const all = [...data.windows.map((w) => w.heldOut), ...data.net.map((n) => n.heldOut)];
  const lo = Math.min(...all) - 0.05;
  const hi = Math.max(...all) + 0.05;
  const x = (v: number) => 24 + ((W - 34) * Math.log2(v)) / Math.log2(xs.at(-1)!);
  const y = (v: number) => 8 + ((H - 28) * (v - lo)) / (hi - lo);
  const path = (pts: [number, number][]) => pts.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Surprise on new pages against letters it can see">
      <path d={path(data.net.map((n) => [n.back, n.heldOut]))} className="stroke-blue fill-none" strokeWidth={2} strokeDasharray="4 3" />
      <path d={path(data.windows.map((w) => [w.window, w.heldOut]))} className="stroke-pink fill-none" strokeWidth={2.5} />
      {xs.map((v) => (
        <text key={v} x={x(v)} y={H - 4} textAnchor="middle" className="fill-ink-faint data text-[9px]">
          {v}
        </text>
      ))}
      <text x={x(data.net.at(-1)!.back) + 4} y={y(data.net.at(-1)!.heldOut)} className="fill-blue-text text-[9px] font-bold">
        chapter 9&rsquo;s net
      </text>
      <text x={x(xs.at(-1)!) - 2} y={y(data.windows.at(-1)!.heldOut) - 6} textAnchor="end" className="fill-pink-text text-[9px] font-bold">
        transformer
      </text>
    </svg>
  );
}

export function BlockReel({ data }: { data: BlockData }) {
  const [l, h] = showcase(data);
  const net16 = data.net.at(-1)!;
  const net3 = data.net.reduce((a, b) => (b.heldOut < a.heldOut ? b : a));
  const at = (k: number) => data.windows.find((w) => w.window === k)!;
  const longest = data.windows.at(-1)!;
  const bestW = data.windows.reduce((a, b) => (b.heldOut < a.heldOut ? b : a));
  const caption: Record<Stage, { label: string; caption: string }> = {
    window: {
      label: "Window",
      caption: `Chapter 9's net gave every letter back its own knobs. Reading ${net16.back} back, not ${net3.back}, it learned ${fmt(net16.params - net3.params)} more numbers and did worse on new pages.`,
    },
    look: {
      label: "Look",
      caption: "Attention: the newest letter asks a question, every earlier letter offers a label, and the best matches get the most weight. The same knobs at any distance.",
    },
    heads: {
      label: "Heads",
      caption: `It has ${data.model.heads} heads in each of ${data.model.layers} blocks, each asking its own question. Nobody told them what to look for.`,
    },
    block: {
      label: "Block",
      caption: "A block is attention, then a small net on each letter alone, each added back onto the running numbers. Stack blocks, then turn the numbers into bets.",
    },
    further: {
      label: "Further",
      caption: `Reading further no longer costs it more knobs, so it does not get worse: ${at(1).heldOut.toFixed(2)} at 1 letter, ${bestW.heldOut.toFixed(2)} at ${bestW.window}, ${longest.heldOut.toFixed(2)} at ${longest.window}.`,
    },
  };
  const steps: ReelStep[] = STAGES.map((s) => {
    const words = caption[s].caption.split(/\s+/).length;
    const base = Math.max(5000, Math.round((words / 2.5) * 1000) + 2000);
    const heads = data.model.heads * data.model.layers;
    return { ...caption[s], ms: s === "heads" ? Math.max(base, HEAD_MS * heads + 1500) : base };
  });
  const { ref, at: step, go, paused, togglePause } = useReel(steps);
  const stage: Stage = STAGES[step] ?? STAGES[0];

  return (
    <Reel
      steps={steps}
      at={step}
      frameRef={ref}
      onPick={go}
      paused={paused}
      onTogglePause={togglePause}
      tone={stage === "further" ? "good" : undefined}
      footnote={
        <>
          A real {data.model.layers}-block GPT, trained in this site&rsquo;s build on the first {fmt(data.corpus.train)} characters of
          Alice; the passage is from pages it never saw. Pink is attention weight; ␣ is a space.
        </>
      }
    >
      <div className="min-h-[9.5rem]">
        {stage === "window" ? (
          <>
            <Passage data={data} box={5} />
            <p className="data text-ink-soft mt-2 text-[0.8125rem]">chapter 9&rsquo;s net: the last 5 letters, 5 sets of knobs</p>
          </>
        ) : stage === "look" ? (
          <>
            <Passage data={data} weights={data.passage.att[l][h].at(-1)!} />
            <p className="data text-ink-soft mt-2 text-[0.8125rem]">
              block {l + 1}, head {h + 1}: where the last letter looked
            </p>
          </>
        ) : stage === "heads" ? (
          <Heads key="heads" data={data} />
        ) : stage === "block" ? (
          <Block data={data} />
        ) : (
          <Further data={data} />
        )}
      </div>
    </Reel>
  );
}
