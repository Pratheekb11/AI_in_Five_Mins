"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { type BookLine, TwoBooksChart } from "@/components/machines/TwoBooksChart";
import { fmt, type Marked, pct, two, type WarmView } from "@/lib/game/startWarm";

/**
 * One model, one line, one piece of its writing, as the training goes on.
 * Chapter 1's Alice model is put back into the same loop with a cookery book:
 * its loss on recipes falls and its words change. What that did to Alice, and
 * what a model from nothing would have managed, are the game's questions, so
 * the reel must not show them.
 */

/** Its writing, with the words only one of the two books uses marked. */
function Writing({ s }: { s: Marked }) {
  const parts: { text: string; kind: number | null }[] = [];
  let at = 0;
  for (const [from, to, kind] of s.marks) {
    if (from > at) parts.push({ text: s.text.slice(at, from), kind: null });
    parts.push({ text: s.text.slice(from, to), kind });
    at = to;
  }
  parts.push({ text: s.text.slice(at), kind: null });
  return (
    <p className="font-data text-[0.8125rem] leading-snug break-words">
      {parts.map((p, i) =>
        p.kind === null ? (
          <span key={i}>{p.text}</span>
        ) : (
          <span
            key={i}
            className={p.kind === 1 ? "bg-blue-wash text-blue-text font-bold underline decoration-2 underline-offset-2" : "bg-pink-wash text-pink-text italic underline decoration-dotted decoration-2 underline-offset-2"}
          >
            {p.text}
          </span>
        ),
      )}
    </p>
  );
}

export function WarmReel({ view: v }: { view: WarmView }) {
  const L = v.lines;
  const r = v.reel;
  const end = (l: [number, number][]) => l[l.length - 1][1];
  const upTo = (l: [number, number][], step: number) => l.filter(([s]) => s <= step);
  const atStep = (step: number) => r.warm.find((s) => s.step === step)!;
  const shareAt = (step: number) => r.share[r.warm.findIndex((s) => s.step === step)];

  const stages: { label: string; caption: string; sample: Marked; lines: BookLine[] }[] = [
    { step: 0, label: "Start", caption: `Chapter 1’s model, after ${fmt(v.preSteps)} steps on Alice. Loss: how surprised it is by the next letter, here on recipes it never saw.` },
    { step: 100, label: "100", caption: `Fine-tuning: the same loop, started from trained weights, on ${v.allPages} pages of recipes. After 100 steps the loss is already falling.` },
    { step: 2000, label: "2,000", caption: `In ${fmt(r.chars)} letters from each run, of the words only one of the books uses, ${pct(shareAt(2000))} are now the recipes’. At the start, ${pct(shareAt(0))}.` },
    { step: v.steps, label: fmt(v.steps), caption: `Loss on recipes: ${two(v.untouched)} down to ${two(end(L.warm.new))}, and ${pct(shareAt(v.steps))} of those words are theirs. So what became of its Alice? The game asks.` },
  ].map((s) => ({
    label: s.label,
    caption: s.caption,
    sample: atStep(s.step),
    lines: [{ id: "new", book: "new" as const, name: "recipes", points: upTo(L.warm.new, s.step) }],
  }));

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
          Average of {v.seeds} runs from {v.seeds} random starts (seeds), learning rate {v.rate}. Writing: the first letters one run wrote, not picked.
        </>
      }
    >
      <div className="space-y-2">
        <TwoBooksChart
          label={`${now.label}: ${now.lines.map((l) => `${l.name} loss ${two(end(l.points))}`).join(", ")}.`}
          steps={v.steps}
          range={[1.5, 2.25]}
          height={112}
          title="loss on held-back recipes, lower is better"
          lines={now.lines}
        />
        <div>
          <p className="text-ink-faint text-[0.75rem] leading-tight">
            It writes this. Marked: words only{" "}
            <span className="text-blue-text font-bold underline decoration-2 underline-offset-2">recipes</span> or{" "}
            <span className="text-pink-text italic underline decoration-dotted decoration-2 underline-offset-2">Alice</span> use.
          </p>
          <div className="mt-0.5 grid">
            {stages.map((s, i) => (
              <div key={s.label} aria-hidden={i === at ? undefined : true} inert={i === at ? undefined : true} className={`[grid-area:1/1] ${i === at ? "" : "pointer-events-none invisible"}`}>
                <Writing s={s.sample} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Reel>
  );
}
