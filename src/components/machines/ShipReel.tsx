"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * The loop of this track, for one small agent of your own: a job, tests, the simplest version first,
 * one change at a time measured on the tests, and limits before it ships. Which choices won in the
 * earlier chapters is the game's to ask, so nothing here may say.
 */

const STEPS: { label: string; caption: string; at: number }[] = [
  { label: "Job", caption: "Pick one job you do often, with answers you can check: questions about your own documents, say.", at: 0 },
  { label: "Tests", caption: "Write fifty or more questions from real work, each with the answer you would accept, before you build anything.", at: 1 },
  { label: "Simple", caption: "Build the simplest thing first and run it on every test: the model alone, then one search and an answer.", at: 2 },
  { label: "Change", caption: "Change one thing at a time, keep a record of every run, and count the questions only one version got right.", at: 3 },
  { label: "Limits", caption: "Before it ships: check your marker, plant a harmless note in its reading, give it only the tools it needs, and count the cost.", at: 4 },
];

export function ShipReel({ lines }: { lines: string[] }) {
  const steps: ReelStep[] = STEPS.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(7000, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 2500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS[at] ?? STEPS[0];
  const titles = ["The job", "The tests", "The first version", "One change", "Before it ships"];
  const inks = ["var(--pink)", "var(--blue)", "var(--blue)", "var(--teal)", "var(--teal)"];
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="The steps after the first come from chapters of this track; the commands are from the download below.">
      <div className="space-y-1.5" role="img" aria-label={`${now.label}. ${now.caption} ${lines[now.at]}`}>
        {titles.map((t, i) => (
          <div key={t} className="rounded-[2px] border-l-[6px] px-2 py-1" style={{ borderColor: inks[i], background: `color-mix(in srgb, ${inks[i]} ${i === now.at ? 16 : 6}%, transparent)`, opacity: i <= now.at ? 1 : 0.3 }}>
            <p className="text-[0.75rem] leading-tight font-semibold">{t}</p>
            <p className="font-data text-ink-soft min-h-[1lh] text-[0.6875rem] leading-snug whitespace-pre-line [overflow-wrap:anywhere]">{i <= now.at ? lines[i] : "\u00a0"}</p>
          </div>
        ))}
      </div>
    </Reel>
  );
}
