"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { LossChart } from "@/components/machines/LossChart";
import type { WriteData } from "@/lib/game/fixTheRun";
import { type ReelFrame, reelFrames } from "@/lib/game/writeReel";
import { useIsPhone } from "@/lib/useMedia";

/**
 * A real model learning to write, played back. One chart and one line of the
 * model's own writing, both moving forward together through the run. Words
 * the build found in the book are marked, and counted.
 */

const fmt = (n: number) => n.toLocaleString("en-GB");

/* Captions describe what is visibly in that checkpoint's text, so they are
   tied to these five steps of this one run. Counts come from the data. */
function caption(f: ReelFrame, params: number): { label: string; caption: string } {
  const words = `${f.words.real} of ${f.words.total} words are real`;
  switch (f.step) {
    case 0:
      return {
        label: "Untrained",
        caption:
          "Before training: every character gets the same bet. The line measures it on the last tenth of the book, which it never trains on.",
      };
    case 100:
      return {
        label: "100",
        caption: `After 100 training steps (each one nudges all ${fmt(params)} knobs a little): spaces, and the commonest letters.`,
      };
    case 500:
      return { label: "500", caption: `After 500: its first short words. ${words}.` };
    case 2000:
      return { label: "2,000", caption: `After 2,000: ${words}.` };
    default:
      return {
        label: fmt(f.step),
        caption: `After ${fmt(f.step)}: ${words}. Nobody taught it a single rule of English.`,
      };
  }
}

function Words({ f }: { f: ReelFrame }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  f.words.spans.forEach(([a, b], i) => {
    if (a > at) parts.push(f.text.slice(at, a));
    parts.push(
      <mark key={i} className="bg-teal-wash text-teal-text rounded-[2px] font-bold">
        {f.text.slice(a, b)}
      </mark>,
    );
    at = b;
  });
  if (at < f.text.length) parts.push(f.text.slice(at));
  return <>{parts}</>;
}

export function WriteReel({ data }: { data: WriteData }) {
  const frames = reelFrames(data);
  const steps: ReelStep[] = frames.map((f, i) => ({
    ...caption(f, data.model.params),
    ms: i === frames.length - 1 ? 7000 : 4200,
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
          A real {fmt(data.model.params)}-knob model, trained in this
          site&rsquo;s build. Its writing is drawn with the same random numbers
          at every checkpoint, so only the model changes.
        </>
      }
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[0.9375rem] leading-snug">
          As unsure as picking 1 of{" "}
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
        steps={data.reel.steps}
        logX
        height={phone ? 130 : 180}
        label={`Loss on new text after ${frame.step} steps: ${frame.heldOut}. Guessing blind is ${data.blind}.`}
      />

      <p className="label text-ink-faint mt-2 mb-1">
        What it writes{frame.words.real > 0 ? ", real words marked" : ""}
      </p>
      {/* Padding on the box, clamp on the text: a clamped element that carries
          its own padding shows a sliver of the next line inside it. */}
      <div className="bg-paper-sunk border-ink/15 rounded-[2px] border px-2 py-1.5">
        <p
          key={frame.step}
          className="data line-clamp-3 min-h-[4.125em] text-[0.8125rem] leading-snug break-words [animation:ink-pop_0.4s_ease-out]"
        >
          <Words f={frame} />
        </p>
      </div>
    </Reel>
  );
}
