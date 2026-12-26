"use client";

import { useReducedMotion } from "motion/react";
import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * One agent run, as a loop: the question and a tool go in, the model decides
 * whether to search, your code searches and hands back what it found, the model
 * decides again, and the loop ends when it answers or hits the limit. Whether an
 * agent beats fixed steps, and how often it searches, is the game's to ask, so
 * nothing here may say.
 */

type Box = { id: string; name: string; side: "model" | "code" };
const BOXES: Box[] = [
  { id: "ask", name: "Question, and a search tool", side: "code" },
  { id: "decide", name: "The model decides: search", side: "model" },
  { id: "search", name: "Your code searches", side: "code" },
  { id: "again", name: "The model decides again", side: "model" },
  { id: "stop", name: "The loop stops", side: "code" },
];
const STEPS: { label: string; caption: string; at: string }[] = [
  { label: "Ask", caption: "Your program sends the question and one tool the model may call: search, which finds the 2 best paragraphs in a library.", at: "ask" },
  { label: "Decide", caption: "The prompt invites it to search as much as it needs, but the choice is the model's. It may answer at once, or write a call to search with words of its choosing.", at: "decide" },
  { label: "Search", caption: "Your code checks the call, runs the search, and sends back what it found as one more message.", at: "search" },
  { label: "Again", caption: "The model reads that and decides again: search for the next fact, or answer. Each turn of the loop is another full call to the model.", at: "again" },
  { label: "Stop", caption: "The loop ends when the model answers, or when your code says enough: here, after 6 searches it must answer from what it has.", at: "stop" },
];

export function AgentLoopReel({ question, call, found, answer }: { question: string; call: string; found: string; answer: string }) {
  const still = useReducedMotion();
  const steps: ReelStep[] = STEPS.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(6500, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 1500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS[at] ?? STEPS[0];
  const reached = BOXES.findIndex((b) => b.id === now.at);
  const text: Record<string, string> = { ask: question, decide: call, search: found, again: "(no second call: it answers)", stop: answer };
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="One real run of the 1.5B from this chapter's data, picked as an example of a run that searched and got it right; the paragraph is cut short.">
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
                borderColor: b.side === "model" ? "var(--pink)" : "var(--teal)",
                background: `color-mix(in srgb, ${b.side === "model" ? "var(--pink)" : "var(--teal)"} ${i === reached ? 18 : 6}%, transparent)`,
                opacity: i <= reached ? 1 : 0.3,
                transition: still ? undefined : "opacity 500ms, background 500ms",
              }}
            >
              <p className="text-[0.75rem] leading-tight font-semibold">
                {b.name}
                {b.id === "again" ? <span className="text-ink-faint font-normal"> (back to search, or on)</span> : null}
              </p>
              <p className="font-data text-ink-soft line-clamp-2 min-h-[2lh] text-[0.6875rem] leading-snug [overflow-wrap:anywhere]">{i <= reached ? text[b.id] : "\u00a0"}</p>
            </div>
          </div>
        ))}
      </div>
    </Reel>
  );
}
