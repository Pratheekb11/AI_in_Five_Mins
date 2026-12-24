"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { type Layer, SliverTable } from "@/components/machines/SliverTable";
import { fmt } from "@/lib/game/startWarm";
import type { SliverView } from "@/lib/game/trainASliver";

/**
 * What low rank means, on one real table: the weights stay put, and the table
 * of changes is a column times a row, then two of each. How many a new style
 * needs, what happens to the old one, and what that saves in a big model are the game's
 * questions, so nothing here may say.
 */
export function SliverReel({ view: v }: { view: SliverView }) {
  const t = v.table;
  const pair = t.in + t.out;
  const stages: { label: string; caption: string; pairs: number; layer: Layer; locked: boolean }[] = [
    {
      label: "Table",
      caption: `A model is tables of weights. This one, from the Alice model, has ${t.in} rows and ${t.out} columns: ${fmt(t.in * t.out)} numbers. Chapter 15’s fine-tune moved every one.`,
      pairs: 0,
      layer: "frozen",
      locked: false,
    },
    {
      label: "Freeze",
      caption: `LoRA freezes the table. What it learns goes in a second table of changes, added on top. Written out in full, that is ${fmt(t.in * t.out)} numbers again.`,
      pairs: 0,
      layer: "frozen",
      locked: true,
    },
    {
      label: "Rank 1",
      caption: `So store one column and one row. Every change is its column number times its row number, like a times table: ${t.in} + ${t.out} = ${pair} numbers.`,
      pairs: 1,
      layer: "change",
      locked: true,
    },
    {
      label: "Rank 2",
      caption: `A second column and row give a richer pattern: ${2 * pair} numbers. The rank is how many of these pairs you allow. This is rank 2.`,
      pairs: 2,
      layer: "change",
      locked: true,
    },
    {
      label: "Add",
      caption: "The model runs on the two added up. Only the columns and rows were trained: together they are called an adapter. How many pairs are enough?",
      pairs: 2,
      layer: "sum",
      locked: true,
    },
  ];
  const steps: ReelStep[] = stages.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(6000, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 1500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = stages[at] ?? stages[0];

  return (
    <Reel
      steps={steps}
      at={at}
      frameRef={ref}
      onPick={go}
      paused={paused}
      onTogglePause={togglePause}
      footnote={
        <>
          Real numbers from one run at rank 2. Drawn: {v.reel.frozen.length} of the {t.in} rows. Bigger mark, further from zero; hollow, below zero.
        </>
      }
    >
      <div className="space-y-1">
        <p className="text-ink-faint text-[0.75rem] leading-tight">
          {now.layer === "sum" ? "the frozen weights plus the changes" : now.layer === "change" ? (now.pairs === 1 ? "the changes: one column times one row" : "the changes: two pairs, added up") : now.locked ? "the weights, frozen" : "the weights"}
        </p>
        <SliverTable frozen={v.reel.frozen} cols={v.reel.cols} rows={v.reel.rows} pairs={now.pairs} layer={now.layer} locked={now.locked} label={`${now.label}. ${now.caption}`} />
      </div>
    </Reel>
  );
}
