"use client";

import { useReducedMotion } from "motion/react";
import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * One window, and what has to share it: instructions, the talk so far,
 * documents, the question, and room for the answer. Then the next call, where
 * the talk has grown and the window has not. The words in the boxes are from
 * this chapter's own chat. What a layout costs, which place loses a fact and
 * what a chat sends in all is the game's to ask, so nothing here may say.
 */

type Part = "system" | "history" | "docs" | "question" | "room";
const H = 236;
const TONE: Record<Part, string> = { system: "var(--ink)", history: "var(--teal)", docs: "var(--blue)", question: "var(--pink)", room: "var(--ink)" };
/** Share of the window each part takes on the first call and the next: a drawing, not to scale. */
const FIRST: Record<Part, number> = { system: 13, history: 24, docs: 28, question: 13, room: 22 };
const NEXT: Record<Part, number> = { system: 13, history: 36, docs: 24, question: 13, room: 14 };
const ORDER: Part[] = ["system", "history", "docs", "question", "room"];

export type WindowWords = { system: string; asked: string; answered: string; question: string; next: string; reply: string };

export function WindowReel({ words }: { words: WindowWords }) {
  const still = useReducedMotion();
  const stages: { label: string; caption: string; show: Part[]; next?: boolean }[] = [
    { label: "Window", caption: "A model reads one block of text, its window. The size is fixed, and counted in tokens: words and pieces of words.", show: [] },
    { label: "Fill", caption: "All it knows of your task must be in there: your instructions, the talk so far, documents, the question.", show: ["system", "history", "docs", "question"] },
    { label: "Room", caption: "The answer is written into the same window, right after the question. So it needs room as well, or it stops half-way.", show: ORDER },
    { label: "Next", caption: "The window of the next call is no bigger. The talk has grown, so there is less room left for everything else.", show: ORDER, next: true },
    { label: "Choose", caption: "So what goes in, in what form, at which place, and what stays out? That is for you to decide, on every call.", show: ORDER, next: true },
  ];
  const steps: ReelStep[] = stages.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(6500, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 1500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = stages[at] ?? stages[0];
  const size = now.next ? NEXT : FIRST;
  const text: Record<Part, [string, string]> = {
    system: ["Instructions", words.system],
    history: ["The talk so far", now.next ? `${words.asked} ${words.answered} ${words.question} ${words.reply}` : `${words.asked} ${words.answered}`],
    docs: ["Documents", "Pages, tables, search results"],
    question: ["The question", now.next ? words.next : words.question],
    room: ["Room for the answer", ""],
  };
  const tops = ORDER.map((_, i) => ORDER.slice(0, i).reduce((a, p) => a + size[p], 0));
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="A drawing, not to scale. The talk is from this chapter’s own chat with Qwen2.5-1.5B.">
      <div className="space-y-1">
        <p className="text-ink-faint flex justify-between text-[0.75rem] leading-tight">
          <span>{now.next ? "the next call" : "one call"}</span>
          <span>the frame is the window</span>
        </p>
        <div className="border-ink relative overflow-hidden rounded-[3px] border-2" style={{ height: H }} role="img" aria-label={`${now.label}. ${now.caption}`}>
          {ORDER.map((p, i) => {
            const on = now.show.includes(p);
            const room = p === "room";
            /* The two thin boxes hold one line. */
            const thin = p === "system" || p === "question";
            return (
              <div
                key={p}
                className="absolute inset-x-0 px-1 py-[2px]"
                style={{ top: `${tops[i]}%`, height: `${size[p]}%`, opacity: on ? 1 : 0, transition: still ? undefined : "top 700ms, height 700ms, opacity 500ms" }}
              >
                <div
                  className={`h-full overflow-hidden rounded-[2px] px-2 py-[2px] ${room ? "border-2 border-dashed pl-[6px]" : "border-l-[6px]"}`}
                  style={{ borderColor: TONE[p], background: room ? undefined : `color-mix(in srgb, ${TONE[p]} 10%, transparent)` }}
                >
                  <p className="truncate text-[0.75rem] leading-[1.15rem] font-bold">
                    {text[p][0]}
                    {thin ? <span className="text-ink-soft text-[0.6875rem] font-normal"> {text[p][1]}</span> : null}
                  </p>
                  {text[p][1] && !thin ? <p className={`text-ink-soft text-[0.6875rem] leading-tight ${p === "history" ? (now.next ? "line-clamp-4" : "line-clamp-2") : "truncate"}`}>{text[p][1]}</p> : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Reel>
  );
}
