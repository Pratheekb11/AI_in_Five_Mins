"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { RulerLine } from "@/components/machines/RulerLine";
import { evenMarks, fmt, furthest, nearestMark, type RulerView } from "@/lib/game/pickTheRuler";

/**
 * What rounding to fewer bits is, on 64 real weights: a ruler with 16 marks,
 * every weight to its nearest one, then finer and coarser rulers. How few
 * marks a model bears, and where a ruler should end, are the game's
 * questions, so nothing here may say.
 */
export function RulerReel({ view: v }: { view: RulerView }) {
  const w = v.look.first;
  const end = furthest(w);
  const four = evenMarks(4, end);
  const eight = evenMarks(8, end);
  const two = evenMarks(2, end);
  const stages: { label: string; caption: string; marks: number[]; round: boolean; head: string }[] = [
    {
      label: "Weights",
      caption: `Each dot is one weight: 64 of them, from a table of ${fmt(v.look.in * v.look.out)} in DistilGPT-2. The further right, the larger. The file spends 32 bits on each.`,
      marks: [],
      round: false,
      head: "64 weights, as published",
    },
    {
      label: "Marks",
      caption: "A bit is a 0 or a 1, so four bits can say only 2 × 2 × 2 × 2 = 16 different things. Here they are as a ruler with 16 marks.",
      marks: four,
      round: false,
      head: "4 bits: a ruler with 16 marks",
    },
    {
      label: "Round",
      caption: "Move every weight to its nearest mark. That is quantisation. Now store only each weight’s mark, 0 to 15, and how far apart the marks are.",
      marks: four,
      round: true,
      head: "each weight on its nearest mark",
    },
    {
      label: "8 bits",
      caption: "Eight bits give 256 marks. They stand so close together that no weight has to move far.",
      marks: eight,
      round: true,
      head: "8 bits: 256 marks",
    },
    {
      label: "2 bits",
      caption: "Two bits give 4 marks, and most weights move a long way. How few marks can a model live with, and where should the ruler end?",
      marks: two,
      round: true,
      head: "2 bits: 4 marks",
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
      footnote="Real weights, drawn to scale: the first 64 of their table, not picked. Dots on one mark are stacked. Heights mean nothing in the first two steps."
    >
      <div className="space-y-1">
        <p className="text-ink-faint text-[0.75rem] leading-tight">{now.head}</p>
        <RulerLine
          weights={w}
          marks={now.marks}
          placed={now.round ? w.map((x) => nearestMark(x, now.marks)) : null}
          end={Math.abs(end)}
          height={124}
          note={["−" + Math.abs(end).toFixed(2), "0", Math.abs(end).toFixed(2)]}
          label={`${now.label}. ${now.caption}`}
        />
      </div>
    </Reel>
  );
}
