"use client";

import { useReducedMotion } from "motion/react";
import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * One call's text as a stack of strips, and the four things an engineer can do
 * with it: let it grow, choose, order, shorten. The strips are the same ones
 * all the way through; they move, fade or close up. The words are from one of
 * this chapter's own chats. Which way of shortening keeps what, which clutter
 * hurts and which order works is the game's to ask, so nothing here may say.
 */

type Strip = { id: string; tone: string; name: string; text: string };
const H = 236;
/** Strips to show at each step, top to bottom, with their heights in per cent. */
const STEPS: { label: string; caption: string; strips: [string, number][] }[] = [
  { label: "One call", caption: "On every call, your program puts together all the text that the model sees. Every strip is there because you put it there.", strips: [["rules", 16], ["chat1", 22], ["ask", 16]] },
  { label: "It grows", caption: "The chat goes on, tools bring results, and each call carries all of it along. Soon most of the text is old.", strips: [["rules", 12], ["chat1", 15], ["tool1", 16], ["chat2", 15], ["tool2", 16], ["chat3", 14], ["ask", 12]] },
  { label: "Choose", caption: "So you choose what comes along this time. Instructions, chat, results, documents: each strip has to earn its place.", strips: [["rules", 16], ["chat1", 22], ["tool2", 22], ["chat3", 22], ["ask", 16]] },
  { label: "Order", caption: "Then the order. Instructions, documents and question can follow each other in several ways. To the model it is all one text.", strips: [["rules", 16], ["chat1", 22], ["chat3", 22], ["ask", 16], ["tool2", 22]] },
  { label: "Shorten", caption: "And when it is still too long, the old part is pressed into a few lines. This is where facts can go missing. Which ones?", strips: [["rules", 16], ["note", 22], ["chat3", 22], ["ask", 16]] },
];

export function ContextEngineeringReel({ words }: { words: { early: string; later: string; last: string; question: string } }) {
  const still = useReducedMotion();
  const steps: ReelStep[] = STEPS.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(6500, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 1500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS[at] ?? STEPS[0];
  const strips: Strip[] = [
    { id: "rules", tone: "var(--ink)", name: "Instructions", text: "You help people who open a cafe." },
    { id: "chat1", tone: "var(--teal)", name: "Chat, early", text: words.early },
    { id: "tool1", tone: "var(--blue)", name: "Tool result, old", text: "A long list of shops and prices" },
    { id: "chat2", tone: "var(--teal)", name: "Chat, later", text: words.later },
    { id: "tool2", tone: "var(--blue)", name: "Document", text: "The town’s page on permits" },
    { id: "note", tone: "var(--yellow)", name: "The old part, in a few lines", text: "?" },
    { id: "chat3", tone: "var(--teal)", name: "Chat, just now", text: words.last },
    { id: "ask", tone: "var(--pink)", name: "The question", text: words.question },
  ];
  const place = (id: string): { top: number; height: number; on: boolean } => {
    let top = 0;
    for (const [k, height] of now.strips) {
      if (k === id) return { top, height, on: true };
      top += height;
    }
    /* A strip that is not shown closes up at about the place it stood. */
    return { top: id === "tool1" ? 28 : id === "tool2" ? 46 : id === "ask" ? 80 : 30, height: 6, on: false };
  };
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="A drawing, not to scale. The words of the chat are from one of this chapter’s own.">
      <div className="space-y-1">
        <p className="text-ink-faint flex justify-between text-[0.75rem] leading-tight">
          <span>first word</span>
          <span>all the text of one call</span>
        </p>
        <div className="border-ink relative overflow-hidden rounded-[3px] border-2" style={{ height: H }} role="img" aria-label={`${now.label}. ${now.caption}`}>
          {strips.map((s) => {
            const { top, height, on } = place(s.id);
            return (
              <div key={s.id} className="absolute inset-x-0 px-1 py-[2px]" style={{ top: `${top}%`, height: `${height}%`, opacity: on ? 1 : 0, transition: still ? undefined : "top 700ms, height 700ms, opacity 400ms" }}>
                <div className="h-full overflow-hidden rounded-[2px] border-l-[6px] px-2 py-[2px]" style={{ borderColor: s.tone, background: `color-mix(in srgb, ${s.tone} 11%, transparent)` }}>
                  <p className="truncate text-[0.75rem] leading-[1.15rem]">
                    <strong>{s.name}</strong> <span className="text-ink-soft text-[0.6875rem]">{s.text}</span>
                  </p>
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-ink-faint text-[0.75rem] leading-tight">last word, and here the answer begins</p>
      </div>
    </Reel>
  );
}
