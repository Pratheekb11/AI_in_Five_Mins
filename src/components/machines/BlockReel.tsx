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

/** Where a head's last-letter weights peak, in words: the letter and the word it sits in. */
export function lookedAt(data: BlockData, l: number, h: number): string {
  const row = data.passage.att[l][h].at(-1)!;
  const j = row.indexOf(Math.max(...row));
  const text = data.passage.text;
  const a = text.lastIndexOf(" ", j - 1) + 1;
  const b = text.indexOf(" ", j);
  const word = text.slice(a, b < 0 ? text.length : b);
  const pct = Math.round(100 * row[j]);
  if (j === text.length - 1) return `itself (${pct}%)`;
  if (text[j] === " ") return `a space (${pct}%)`;
  return `the "${text[j]}" in "${word}" (${pct}%)`;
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
  const all = data.passage.att[0].map((rows, h) => ({ l: 0, h, row: rows.at(-1)! }));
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
        over 300 passages, {Math.round(100 * share)}% of its weight on{" "}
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
        <span className="text-ink-soft">letter rows + position rows →</span>
        {Array.from({ length: data.model.layers }, (_, i) => (
          <span key={i} className="border-blue flex items-center gap-1 rounded-[2px] border border-dashed p-1">
            <span className={box}>attention</span>
            <span className="text-blue-text font-bold">+skip</span>
            <span className={box}>small net</span>
            <span className="text-blue-text font-bold">+skip</span>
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
        <span className="text-ink-faint">
          {" "}
          · really: {show(data.passage.next)}
          {data.passage.next === top[0] ? "" : ", wrong this time"}
        </span>
      </p>
    </div>
  );
}

/** Surprise on new pages against letters seen, both models. Up is worse, as in the game. */
function Further({ data }: { data: BlockData }) {
  const W = 300;
  const H = 130;
  const xs = data.windows.map((w) => w.window);
  const all = [...data.windows.map((w) => w.heldOut), ...data.net.map((n) => n.heldOut)];
  const lo = Math.min(...all) - 0.05;
  const hi = Math.max(...all) + 0.05;
  const x = (v: number) => 30 + ((W - 60) * Math.log2(v)) / Math.log2(xs.at(-1)!);
  const y = (v: number) => H - 22 - ((H - 34) * (v - lo)) / (hi - lo);
  const path = (pts: [number, number][]) => pts.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join("");
  const bestW = data.windows.reduce((a, b) => (b.heldOut < a.heldOut ? b : a));
  const lastNet = data.net.at(-1)!;
  const longest = data.windows.at(-1)!;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Surprise on new pages against letters it can see; higher is worse">
      <text x={2} y={10} className="fill-ink-faint data text-[8px]">
        surprise ↑ worse
      </text>
      <path d={path(data.net.map((n) => [n.back, n.heldOut]))} className="stroke-blue fill-none" strokeWidth={2} strokeDasharray="4 3" />
      <path d={path(data.windows.map((w) => [w.window, w.heldOut]))} className="stroke-pink fill-none" strokeWidth={2.5} />
      {xs.map((v) => (
        <text key={v} x={x(v)} y={H - 10} textAnchor="middle" className="fill-ink-faint data text-[9px]">
          {v}
        </text>
      ))}
      <text x={W / 2} y={H - 1} textAnchor="middle" className="fill-ink-faint data text-[8px]">
        letters it can see
      </text>
      <text x={x(lastNet.back) + 4} y={y(lastNet.heldOut) + 3} className="fill-blue-text text-[9px] font-bold">
        chapter 9&rsquo;s net {lastNet.heldOut.toFixed(2)}
      </text>
      <circle cx={x(bestW.window)} cy={y(bestW.heldOut)} r={3} className="fill-pink" />
      <text x={x(bestW.window)} y={y(bestW.heldOut) + 13} textAnchor="middle" className="fill-pink-text text-[9px] font-bold">
        best {bestW.heldOut.toFixed(2)}
      </text>
      <text x={x(longest.window) + 3} y={y(longest.heldOut) - 5} textAnchor="end" className="fill-pink-text text-[9px] font-bold">
        transformer {longest.heldOut.toFixed(2)}
      </text>
    </svg>
  );
}

export function BlockReel({ data }: { data: BlockData }) {
  const [l, h] = showcase(data);
  const net16 = data.net.at(-1)!;
  const net3 = data.net.reduce((a, b) => (b.heldOut < a.heldOut ? b : a));
  const bestW = data.windows.reduce((a, b) => (b.heldOut < a.heldOut ? b : a));
  /* The last window before it started getting worse. */
  const past = data.windows[data.windows.findLastIndex((w) => w.heldOut <= bestW.heldOut + 0.01)];
  const caption: Record<Stage, { label: string; caption: string }> = {
    window: {
      label: "Window",
      caption: `Chapter 9's net gave every letter back its own knobs. Reading ${net16.back} back, not ${net3.back}, it learned ${fmt(net16.params - net3.params)} more numbers and did worse on new pages.`,
    },
    look: {
      label: "Look",
      caption: "Attention: the newest letter asks a question (a query). Every earlier letter offers a label (a key) and a message (a value). The best-matching labels get the most weight, and their messages are blended in. The same knobs at any distance.",
    },
    heads: {
      label: "Heads",
      caption: `Each of its ${data.model.heads} heads per block asks its own question; nobody told them what to ask. All ${data.model.heads} heads in the first block learned the same habit: the letter just before. The second block's heads spread their weight more widely.`,
    },
    block: {
      label: "Block",
      caption: "Each letter starts as its row of numbers plus a row for its position, so order is known. A block is attention, then a small net on each letter alone; before each, a layernorm rescales the numbers to a steady size, and each result is added back through a skip. Stack blocks, then turn the numbers into bets.",
    },
    further: {
      label: "Further",
      caption: `With the same knobs at any distance, it kept improving out to ${bestW.window} letters and beat the net's best: ${bestW.heldOut.toFixed(2)} against ${net3.heldOut.toFixed(2)} (lower is better). Past ${past.window} letters, on this small training budget, it got worse too.`,
    },
  };
  const steps: ReelStep[] = STAGES.map((s) => {
    const words = caption[s].caption.split(/\s+/).length;
    const base = Math.max(5000, Math.round((words / 2.5) * 1000) + 2000);
    const heads = data.model.heads;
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
      tone={undefined}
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
            <Passage data={data} box={net3.back} />
            <p className="data text-ink-soft mt-2 text-[0.8125rem]">
              chapter 9&rsquo;s net at its best: the last {net3.back} letters, {net3.back} sets of knobs
            </p>
          </>
        ) : stage === "look" ? (
          <>
            <Passage data={data} weights={data.passage.att[l][h].at(-1)!} />
            <p className="data text-ink-soft mt-2 text-[0.8125rem]">
              block {l + 1}, head {h + 1}: from the last letter, &ldquo;{show(data.passage.text.at(-1)!)}&rdquo;, most weight on{" "}
              <span className="text-pink-text font-bold">{lookedAt(data, l, h)}</span>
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
