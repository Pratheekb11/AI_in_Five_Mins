"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * One request of the Berkeley Function Calling Leaderboard, shown the menu way:
 * a menu of names and one-line descriptions first, the model's pick, then that one function in full and
 * the call it wrote. What this saves, and whether it costs right calls, is the
 * game's to ask, so nothing here may say.
 */

const STEPS: { label: string; caption: string; at: number }[] = [
  { label: "Request", caption: "A request comes in. The agent has 32 functions it could call, each defined by a one-line description and a list of parameters, every parameter with its own type and description.", at: 0 },
  { label: "Menu", caption: "Instead of all 32 in full, the model first gets a menu: each function's name and its one-line description, without the parameters.", at: 1 },
  { label: "Pick", caption: "It answers with the name of the one it would use. These are its own words.", at: 2 },
  { label: "Call", caption: "Only now does it get that one function in full, parameters and all, with the request again, and write the call.", at: 3 },
];

export function ShortListReel({ q, menu, more, step1, call }: { q: string; menu: string[]; more: number; step1: string; call: string }) {
  const steps: ReelStep[] = STEPS.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(7000, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 2500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS[at] ?? STEPS[0];
  const boxes = [
    { title: "The request", text: q, ink: "var(--pink)" },
    { title: "The menu", text: `${menu.join("\n")}\n… and ${more} more`, ink: "var(--blue)" },
    { title: "The model names one", text: step1, ink: "var(--blue)" },
    { title: "With that one in full, the call", text: call, ink: "var(--teal)" },
  ];
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="One request of the Berkeley Function Calling Leaderboard, and what Qwen2.5-1.5B wrote for it: the first in the file that both ways got right.">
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
