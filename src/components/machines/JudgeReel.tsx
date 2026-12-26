"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * What a model used as a judge is asked: to mark one answer against the accepted one, and to pick
 * the better of two answers, then the same two the other way round. Its verdicts are the game's to
 * reveal, so nothing here shows them.
 */

const STEPS: { label: string; caption: string; at: number }[] = [
  { label: "Answer", caption: "One of chapter 23's answers, and the answer the dataset accepts. A rule marks it right if the accepted words appear in it.", at: 0 },
  { label: "Mark", caption: "A bigger model gets the same three things and a question: does this answer give the accepted one? Other wording is fine. Reply yes or no.", at: 1 },
  { label: "Compare", caption: "Next, two answers to one question, labelled A and B, with the accepted answer. Which is better?", at: 2 },
  { label: "Swap", caption: "Then the same two again, with the labels swapped. A fair judge picks the same answer both times.", at: 3 },
];

type Props = { grade: { q: string; gold: string; a: string }; pair: { q: string; gold: string; one: string; two: string } };

export function JudgeReel({ grade, pair }: Props) {
  const steps: ReelStep[] = STEPS.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(7000, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 2500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS[at] ?? STEPS[0];
  const boxes = [
    { title: "Question, accepted answer, answer to mark", text: `${grade.q}\nAccepted: ${grade.gold}\nAnswer: ${grade.a}`, ink: "var(--pink)" },
    { title: "To the judge", text: "Does the answer to check give the accepted answer (other wording is fine)? Reply yes or no.", ink: "var(--blue)" },
    { title: "A pair", text: `${pair.q}\nAccepted: ${pair.gold}\nA: ${pair.one}\nB: ${pair.two}`, ink: "var(--blue)" },
    { title: "The same pair, swapped", text: `A: ${pair.two}\nB: ${pair.one}`, ink: "var(--teal)" },
  ];
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="Two of chapter 23's questions and Qwen2.5-1.5B's answers; the judge's verdicts come in the game.">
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
