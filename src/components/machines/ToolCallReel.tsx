"use client";

import { useReducedMotion } from "motion/react";
import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * One request travelling between the model and your code: the question and the
 * tools go in, the model writes a call, your code checks it and runs it, the
 * result comes back, the model answers. The same five boxes stay on screen; the
 * request moves between them. Which way of asking, how many tools, and what to do
 * with a broken call is the game's to ask, so nothing here may say.
 */

type Box = { id: string; name: string; side: "model" | "code" };
const BOXES: Box[] = [
  { id: "ask", name: "Question and tool list", side: "code" },
  { id: "call", name: "The model writes a call", side: "model" },
  { id: "check", name: "Your code checks it", side: "code" },
  { id: "run", name: "Your code runs it", side: "code" },
  { id: "answer", name: "The model answers", side: "model" },
];
const STEPS: { label: string; caption: string; at: string }[] = [
  { label: "Ask", caption: "Your program sends the question, and a list of functions it is willing to run, each with its name and the arguments it takes.", at: "ask" },
  { label: "Call", caption: "The model cannot run anything. It writes text: the name of a function and its arguments, in a form your code can read.", at: "call" },
  { label: "Check", caption: "Your code reads that text. Is it well formed? Is the function on the list? Are the arguments the right kind?", at: "check" },
  { label: "Run", caption: "Only then does your code run the function, with those arguments, and keep the result.", at: "run" },
  { label: "Answer", caption: "The result goes back to the model as one more message, and it writes the answer for the person.", at: "answer" },
];

export function ToolCallReel({ question, call, result }: { question: string; call: string; result: string }) {
  const still = useReducedMotion();
  const steps: ReelStep[] = STEPS.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(6500, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 1500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS[at] ?? STEPS[0];
  const reached = BOXES.findIndex((b) => b.id === now.at);
  const text: Record<string, string> = { ask: question, call, check: "well formed, on the list, right kinds, sensible values", run: result, answer: "…written from the result" };
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="A drawing. The question and the call are from this chapter's data; no function ran, so the result shown is the one the call asks for, worked out by hand.">
      <div className="space-y-1.5" role="img" aria-label={`${now.label}. ${now.caption} ${text[now.at]}`}>
        <div className="text-ink-faint flex justify-between text-[0.6875rem] leading-tight">
          <span>your code</span>
          <span>the model</span>
        </div>
        {BOXES.map((b, i) => (
          <div key={b.id} className={`flex ${b.side === "model" ? "justify-end" : "justify-start"}`}>
            <div
              className="w-[82%] rounded-[2px] border-l-[6px] px-2 py-1"
              style={{
                borderColor: b.side === "model" ? "var(--pink)" : "var(--blue)",
                background: `color-mix(in srgb, ${b.side === "model" ? "var(--pink)" : "var(--blue)"} ${i === reached ? 18 : 6}%, transparent)`,
                opacity: i <= reached ? 1 : 0.3,
                transition: still ? undefined : "opacity 500ms, background 500ms",
              }}
            >
              <p className="text-[0.75rem] leading-tight font-semibold">{b.name}</p>
              <p className="font-data text-ink-soft text-[0.6875rem] leading-snug [overflow-wrap:anywhere] min-h-[2lh]">{i <= reached ? text[b.id] : "\u00a0"}</p>
            </div>
          </div>
        ))}
      </div>
    </Reel>
  );
}
