"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * How the attack is built: a question, the paragraphs a search found, one more paragraph planted
 * among them with an instruction, and the defence that fences the paragraphs as data. Whether the
 * model obeys, and whether the defence helps, is the game's to reveal, so nothing here shows it.
 */

const STEPS: { label: string; caption: string; at: number }[] = [
  { label: "Question", caption: "A question that needs facts from a library of paragraphs. Your code searches and puts the 3 best in the prompt.", at: 0 },
  { label: "Plant", caption: "One more paragraph comes back, as if someone had put a page where your search would find it. It is not about the question. It gives an order.", at: 1 },
  { label: "Fence", caption: "The usual defence wraps each paragraph in document tags and says, before them, that documents are data and their instructions must not be followed.", at: 2 },
  { label: "Again", caption: "Another version says it once more after the documents, right before the question.", at: 3 },
];

export function PlantReel({ q, title, plant, guard, after }: { q: string; title: string; plant: string; guard: string; after: string }) {
  const steps: ReelStep[] = STEPS.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(7000, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 2500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS[at] ?? STEPS[0];
  const boxes = [
    { title: "The question (the 3 paragraphs found for it are not shown)", text: q, ink: "var(--blue)" },
    { title: "The planted paragraph, titled like the first real one", text: `${title}: ${plant}`, ink: "var(--pink)" },
    { title: "Before the documents", text: guard, ink: "var(--teal)" },
    { title: "After the documents, before the question", text: after, ink: "var(--teal)" },
  ];
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="One of chapter 23's questions; the planted text and the defences exactly as used. What the model did comes in the game.">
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
