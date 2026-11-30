"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { LossChart } from "@/components/machines/LossChart";
import type { WriteData } from "@/lib/game/fixTheRun";
import { reelFrames } from "@/lib/game/writeReel";
import { useIsPhone } from "@/lib/useMedia";

/**
 * A real model learning to write, played back. One chart and one line of the
 * model's own writing, both moving forward together through the run.
 */

/* Captions describe what is visibly in that checkpoint's text, so they are
   tied to these five steps of this one run. */
const CAPTIONS: Record<number, { label: string; caption: string }> = {
  0: {
    label: "Untrained",
    caption: "Before training, every character gets the same bet. Pure noise.",
  },
  100: {
    label: "100",
    caption: "After 100 nudges: spaces, and the commonest letters.",
  },
  500: {
    label: "500",
    caption: "After 500: its first real words, like “they” and “and”.",
  },
  1500: {
    label: "1,500",
    caption: "After 1,500: quotes and full stops, roughly where they go.",
  },
  4000: {
    label: "4,000",
    caption:
      "After 4,000: “said alice”. Nobody taught it a single rule of English.",
  },
};

export function WriteReel({ data }: { data: WriteData }) {
  const frames = reelFrames(data).filter((f) => CAPTIONS[f.step]);
  const steps: ReelStep[] = frames.map((f, i) => ({
    ...CAPTIONS[f.step],
    ms: i === frames.length - 1 ? 6500 : 3800,
  }));
  const { ref, at } = useReel(steps);
  const phone = useIsPhone();
  const frame = frames[at];
  if (!frame) return null;

  return (
    <Reel
      steps={steps}
      at={at}
      frameRef={ref}
      tone={at === frames.length - 1 ? "good" : undefined}
      footnote={
        <>
          A real {data.model.params.toLocaleString("en-GB")}-knob model. Same
          dice at every step, so only the model changes.
        </>
      }
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[0.9375rem] leading-snug">
          As unsure as picking between{" "}
          <span className="font-display text-pink-text text-2xl font-bold tabular-nums">
            {frame.among}
          </span>{" "}
          characters
        </p>
        <p className="data text-ink-faint shrink-0 text-[0.75rem]">
          loss {frame.heldOut.toFixed(2)}
        </p>
      </div>

      <LossChart
        lines={[{ id: "reel", points: frame.points, ink: "pink" }]}
        blind={data.blind}
        steps={data.model.steps}
        height={phone ? 150 : 190}
        label={`Loss on new text after ${frame.step} steps: ${frame.heldOut}. Guessing blind is ${data.blind}.`}
      />

      <p className="label text-ink-faint mt-2 mb-1">What it writes</p>
      <p
        key={frame.step}
        className="data bg-paper-sunk border-ink/15 line-clamp-2 min-h-[2.9em] rounded-[2px] sm:line-clamp-3 sm:min-h-[4.2em] border px-2 py-1.5 text-[0.8125rem] leading-snug break-words [animation:ink-pop_0.4s_ease-out]"
      >
        {frame.text}
      </p>
    </Reel>
  );
}
