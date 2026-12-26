"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * One user, two chats and a question weeks later, from LongMemEval: what the
 * model has to work with on the day of the question is only what your code puts
 * in front of it. Which way of remembering does best is the game's to ask, so
 * nothing here may say.
 */

const STEPS = (later: string, after: string): { label: string; caption: string; at: number }[] => [
  { label: "Chat 1", caption: "In one chat the user mentions a friend's move, in passing, while asking about something else.", at: 0 },
  { label: "Chat 2", caption: `${later} later, in another chat about something else again, the same fact changes.`, at: 1 },
  { label: "Today", caption: `${after} on, a new chat. The model starts it knowing nothing of the two before.`, at: 2 },
  { label: "Carry", caption: "Your code decides what goes into the prompt from the past: everything said, notes made after each chat, or the past messages a search finds for this question.", at: 3 },
];
/** Days between two LongMemEval dates such as "2023/05/21 (Sun) 09:14", in words for a caption. */
const dayOf = (d: string) => {
  const [y, m, day] = d.split(" ")[0].split("/").map(Number);
  return Date.UTC(y, m - 1, day) / 86_400_000;
};
const WORDS = ["", "A", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen"];
const span = (a: string, b: string) => {
  const n = Math.round(dayOf(b) - dayOf(a));
  if (n < 1) return "Hours";
  if (n < 14) return `${WORDS[n]} day${n === 1 ? "" : "s"}`;
  if (n < 50) return `${WORDS[Math.round(n / 7)]} weeks`;
  return "Months";
};

export function MemoryReel({ said, question, date }: { said: { date: string; text: string }[]; question: string; date: string }) {
  const STEPS_NOW = STEPS(span(said[0].date, said[1].date), span(said[1].date, date));
  const steps: ReelStep[] = STEPS_NOW.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(7000, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 2500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS_NOW[at] ?? STEPS_NOW[0];
  const day = (d: string) => d.split(" ")[0];
  const boxes = [
    { title: `Chat on ${day(said[0].date)}`, text: said[0].text, ink: "var(--blue)" },
    { title: `Chat on ${day(said[1].date)}`, text: said[1].text, ink: "var(--blue)" },
    { title: `New chat on ${day(date)}`, text: question, ink: "var(--pink)" },
    { title: "What your code carries over", text: "the whole history · notes · a search", ink: "var(--teal)" },
  ];
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="One user of LongMemEval: the messages from the user that the dataset marks as holding the answer, whole; the rest of each chat is left out here.">
      <div className="space-y-1.5" role="img" aria-label={`${now.label}. ${now.caption} ${boxes[now.at].text}`}>
        {boxes.map((b, i) => (
          <div key={b.title} className="rounded-[2px] border-l-[6px] px-2 py-1" style={{ borderColor: b.ink, background: `color-mix(in srgb, ${b.ink} ${i === now.at ? 16 : 6}%, transparent)`, opacity: i <= now.at ? 1 : 0.3 }}>
            <p className="text-[0.75rem] leading-tight font-semibold">{b.title}</p>
            <p className="font-data text-ink-soft min-h-[2lh] text-[0.6875rem] leading-snug [overflow-wrap:anywhere]">{i <= now.at ? b.text : "\u00a0"}</p>
          </div>
        ))}
      </div>
    </Reel>
  );
}
