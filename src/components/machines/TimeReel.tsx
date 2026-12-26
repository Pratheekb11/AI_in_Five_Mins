"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * The two halves of one model call, and the trick that saves the first: reading the whole prompt in
 * one pass, writing one token at a time, and keeping the work done on a prompt's unchanged start. How
 * long each takes is the game's to reveal, so nothing here may say.
 */

const STEPS: { label: string; caption: string; at: number }[] = [
  { label: "Read", caption: "First the model reads the whole prompt, every token at once, in one pass through all its layers. Nothing is written until that is done.", at: 0 },
  { label: "Write", caption: "Then it writes one token, and passes just that token through the model, using the work kept on everything before it, to get the next. A long answer means many passes.", at: 1 },
  { label: "Share", caption: "Many requests start the same way: the same instructions, the same document. Only the question at the end changes.", at: 2 },
  { label: "Reuse", caption: "So keep the work done on that shared start, and for each new request read only the part after it.", at: 3 },
];

export function TimeReel({ question }: { question: string }) {
  const steps: ReelStep[] = STEPS.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(7000, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 2500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS[at] ?? STEPS[0];
  const boxes = [
    { title: "Reading", text: "the prompt → one pass → ready to write", ink: "var(--blue)" },
    { title: "Writing", text: "token → pass → token → pass → token …", ink: "var(--pink)" },
    { title: "A shared start", text: `instructions and a document  +  ${question}`, ink: "var(--teal)" },
    { title: "Reused", text: "start: worked out once, kept  +  only the question read again", ink: "var(--teal)" },
  ];
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="Qwen2.5-1.5B on one computer's processor; the document is from chapter 14's public-domain book.">
      <div className="space-y-1.5" role="img" aria-label={`${now.label}. ${now.caption} ${boxes[now.at].text}`}>
        {boxes.map((b, i) => (
          <div key={b.title} className="rounded-[2px] border-l-[6px] px-2 py-1" style={{ borderColor: b.ink, background: `color-mix(in srgb, ${b.ink} ${i === now.at ? 16 : 6}%, transparent)`, opacity: i <= now.at ? 1 : 0.3 }}>
            <p className="text-[0.75rem] leading-tight font-semibold">{b.title}</p>
            <p className="font-data text-ink-soft min-h-[1lh] text-[0.6875rem] leading-snug [overflow-wrap:anywhere]">{i <= now.at ? b.text : "\u00a0"}</p>
          </div>
        ))}
      </div>
    </Reel>
  );
}
