"use client";

import { useReducedMotion } from "motion/react";
import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * One stretch of a real article as a row of sixteen cells of 32 words, and what a
 * retrieval program does to it: cut it, score the pieces against the question,
 * reorder the best, and hand a few to the model. The cells are the same all the
 * way through; gaps open and close between them. Which size, which search and
 * whether reordering pays is the game's to ask, so nothing here may say.
 */

const CELLS = 16;
type Step = { label: string; caption: string; group: number; lit: "none" | "all" | "top" | "prompt" };
const STEPS: Step[] = [
  { label: "Docs", caption: "Your documents are far too long to send with every question. Here is one stretch of one article, 512 words.", group: 1, lit: "none" },
  { label: "Cut", caption: "So they are cut into pieces first. How big? Here, for the drawing, sixteen pieces of 32 words; it could be any size.", group: 16, lit: "none" },
  { label: "Search", caption: "A search scores every piece against the question: by the words they share, by what they mean, or both.", group: 16, lit: "all" },
  { label: "Reorder", caption: "A second, slower model can read the question and each of the first pieces together, and put them in a new order.", group: 16, lit: "top" },
  { label: "Send", caption: "The first few go into the prompt, as many as the budget allows. The model only sees what the search found.", group: 16, lit: "prompt" },
];

export function RetrievalReel({ title, question, evidence, at32 }: { title: string; question: string; evidence: string; /** Where the evidence starts, counted in cells of 32 words from the left of the 512 shown. */ at32: number }) {
  const still = useReducedMotion();
  const steps: ReelStep[] = STEPS.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(6500, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 1500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS[at] ?? STEPS[0];
  const size = CELLS / now.group;
  const piece = (i: number) => Math.floor(i / size);
  const evPiece = piece(at32);
  /* The search's light: the piece with the evidence and its neighbours glow, without any score. */
  const glow = (i: number) => {
    if (now.lit === "none") return 0;
    /* searching and reordering look the same here: whether reordering helps is the game's to ask */
    if (now.lit === "all" || now.lit === "top") return piece(i) === evPiece ? 0.9 : 0.35;
    return piece(i) === evPiece ? 1 : 0.15;
  };
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote={`A drawing, not a measurement. The words are from SQuAD’s article “${title}”.`}>
      <div className="space-y-2" role="img" aria-label={`${now.label}. ${now.caption}`}>
        <p className="text-[0.8125rem] leading-snug">
          <span className="label text-ink-faint">The question </span>
          <strong>{question}</strong>
        </p>
        <div className="flex items-stretch" style={{ height: 52 }}>
          {Array.from({ length: CELLS }, (_, i) => {
            const gap = i > 0 && piece(i) !== piece(i - 1);
            const ev = i === at32;
            return (
              <div
                key={i}
                className="relative flex-1 rounded-[2px] border"
                style={{
                  marginLeft: gap ? 6 : 1,
                  borderColor: ev ? "var(--pink)" : "color-mix(in srgb, var(--ink) 30%, transparent)",
                  background: `color-mix(in srgb, var(--blue) ${Math.round(8 + 50 * glow(i))}%, transparent)`,
                  transition: still ? undefined : "margin 600ms, background 600ms",
                }}
              >
                {ev ? <span className="bg-pink absolute inset-x-0 bottom-0 h-1.5" /> : null}
              </div>
            );
          })}
        </div>
        <p className="text-ink-faint flex justify-between text-[0.6875rem] leading-tight">
          <span>each cell, 32 words</span>
          <span>{now.group === 1 ? "one stretch" : `${now.group} pieces of ${32 * size} words`}</span>
        </p>
        <div className="border-ink/25 rounded-[2px] border p-2 text-[0.75rem] leading-snug" style={{ opacity: now.lit === "prompt" ? 1 : 0.35, transition: still ? undefined : "opacity 500ms" }}>
          <p className="label text-ink-faint">The prompt</p>
          <p>
            {now.lit === "prompt" ? (
              <>
                Passages: &hellip; <mark className="bg-pink-wash">{evidence}</mark> &hellip; Question: {question}
              </>
            ) : (
              "Passages, then the question"
            )}
          </p>
        </div>
        <p className="text-ink-faint text-[0.6875rem] leading-tight">The pink mark is where the answer stands.</p>
      </div>
    </Reel>
  );
}
