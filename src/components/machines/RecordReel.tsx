"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * What a run's record holds, how wrong runs are sorted into kinds, and what a fix is measured on. The
 * record shown is a right run, so it shows no kind of failure. How many runs fell in each kind, and
 * whether the fix helped, is the game's to ask, so nothing here may say.
 */

const STEPS: { label: string; caption: string; at: number }[] = [
  { label: "Question", caption: "One of chapter 23's questions, and the answer it should give.", at: 0 },
  { label: "Record", caption: "The stored record of the agent's run: the searches it chose to make, what came back, and its answer. This one went well.", at: 1 },
  { label: "Sort", caption: "Each wrong run goes into one kind, by reading its record: it answered without searching, it searched but never saw both facts, or it saw both and still got it wrong.", at: 2 },
  { label: "Fix", caption: "Count the kinds, change the part of the agent the biggest kind points at, and run the same questions again.", at: 3 },
];

export function RecordReel({ q, gold, answer, searches }: { q: string; gold: string; answer: string; searches: string[] }) {
  const steps: ReelStep[] = STEPS.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(7000, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 2500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS[at] ?? STEPS[0];
  const boxes = [
    { title: "The question", text: `${q}\nAccepted: ${gold}`, ink: "var(--pink)" },
    { title: "Its record", text: `search: ${searches.join(" | ")}\n(2 paragraphs came back)\nanswer: ${answer}`, ink: "var(--blue)" },
    { title: "The kinds", text: "right · answered without searching · searched, never saw both facts · saw both facts, still wrong", ink: "var(--blue)" },
    { title: "The fix", text: "count the kinds → change one part → the same questions again → compare", ink: "var(--teal)" },
  ];
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="One record, picked after the runs: the first right run that searched, after the question chapters 28 and 29 showed. Qwen2.5-1.5B.">
      <div className="space-y-1.5" role="img" aria-label={`${now.label}. ${now.caption} ${boxes[now.at].text}`}>
        {boxes.map((b, i) => (
          <div key={b.title} className="rounded-[2px] border-l-[6px] px-2 py-1" style={{ borderColor: b.ink, background: `color-mix(in srgb, ${b.ink} ${i === now.at ? 16 : 6}%, transparent)`, opacity: i <= now.at ? 1 : 0.3 }}>
            <p className="text-[0.75rem] leading-tight font-semibold">{b.title}</p>
            <p className="font-data text-ink-soft min-h-[2lh] text-[0.6875rem] leading-snug whitespace-pre-line [overflow-wrap:anywhere]">{i <= now.at ? b.text : "\u00a0"}</p>
          </div>
        ))}
      </div>
    </Reel>
  );
}
