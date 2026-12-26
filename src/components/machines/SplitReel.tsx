"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * One HotpotQA question worked by a lead and two helpers, all the same small model: the lead
 * writes the first smaller question, a helper searches and answers it, the lead writes the second,
 * another helper answers that, and the lead answers the whole. Whether this beats one agent or a
 * fixed workflow is the game's to ask, so nothing here may say.
 */

const STEPS: { label: string; caption: string; at: number }[] = [
  { label: "Question", caption: "A question that needs two facts, each in a different paragraph of a library of about two thousand.", at: 0 },
  { label: "Split", caption: "The lead does not search. It writes the first thing to find out, as a smaller question, and hands it to a helper.", at: 1 },
  { label: "Helpers", caption: "Our code searches with that question, and the helper answers from what comes back. The lead reads the answer, writes the next question, and a second helper does the same.", at: 2 },
  { label: "Answer", caption: "The lead answers the whole question from the two smaller questions and their answers, without seeing a paragraph.", at: 3 },
];

export function SplitReel({ q, q1, a1, q2, a2, answer }: { q: string; q1: string; a1: string; q2: string; a2: string; answer: string }) {
  const steps: ReelStep[] = STEPS.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(7000, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 2500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS[at] ?? STEPS[0];
  const boxes = [
    { title: "The question", text: q, ink: "var(--pink)" },
    { title: "The lead asks helper 1", text: q1, ink: "var(--blue)" },
    { title: "Helper 1 found; the lead asks helper 2; helper 2 found", text: `${a1}\n${q2}\n${a2}`, ink: "var(--blue)" },
    { title: "The lead answers", text: answer, ink: "var(--teal)" },
  ];
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="One HotpotQA question and what Qwen2.5-1.5B wrote in each role, picked after the runs because the split worked as meant; many did not split so cleanly.">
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
