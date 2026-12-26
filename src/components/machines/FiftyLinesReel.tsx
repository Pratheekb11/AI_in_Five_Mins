"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * The agent of this chapter, part by part: the library, the search, the call to
 * the model, the loop, the stops. Each step shows the few lines that do it, and
 * what those lines did in the last real run. Which knob matters is the game's
 * to ask, so nothing here may say.
 */

const STEPS: { label: string; caption: string; code: string; run: (r: RunView) => string }[] = [
  {
    label: "Library",
    caption: "Read every text file in a folder and cut it into paragraphs at the blank lines. That is the whole knowledge the agent can look up.",
    code: 'paras += [head + p for p in re.split(r"\\n\\s*\\n", text) if p.strip()]',
    run: (r) => `${r.paras} paragraphs from 3 made-up files`,
  },
  {
    label: "Search",
    caption: "The one tool: score every paragraph against a few keywords (chapter 21's BM25) and hand back the best few.",
    code: "best = sorted(range(len(paras)), key=score, reverse=True)[:3]",
    run: (r) => r.found,
  },
  {
    label: "Model",
    caption: "One call to any server that speaks the usual chat format, with the messages so far and the tool's description.",
    code: "reply = model(messages, tools)",
    run: (r) => r.call,
  },
  {
    label: "Loop",
    caption: "If the reply calls the tool, check the call, run it, add the result as a message, and ask the model again. Every message is kept, so you can read the run afterwards.",
    code: 'add({"role": "tool", "content": result})',
    run: (r) => `${r.messages} messages in the record of the run`,
  },
  {
    label: "Stop",
    caption: "Two ways out: the model answers instead of calling, or your code takes the tool away after a set number of turns and asks for an answer.",
    code: "if not calls: break",
    run: (r) => `${r.answer} (Wrong in part: it never found how long the lease runs.)`,
  },
];

export type RunView = { paras: number; found: string; call: string; messages: number; answer: string };

export function FiftyLinesReel({ run }: { run: RunView }) {
  const steps: ReelStep[] = STEPS.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(7000, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 2500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = STEPS[at] ?? STEPS[0];
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="The lines are shortened from the script. What they did is from the last real run of this chapter, made with the script as it stands (apart from how it writes the record), on Qwen2.5-3B.">
      <div className="space-y-2" role="img" aria-label={`${now.label}. ${now.caption} The code: ${now.code}. In the run: ${now.run(run)}`}>
        <div className="border-blue rounded-[2px] border-l-[6px] px-2 py-1.5" style={{ background: "color-mix(in srgb, var(--blue) 8%, transparent)" }}>
          <p className="text-ink-faint text-[0.6875rem] leading-tight">the code</p>
          <p className="font-data text-[0.75rem] leading-snug [overflow-wrap:anywhere]">{now.code}</p>
        </div>
        <div className="border-pink rounded-[2px] border-l-[6px] px-2 py-1.5" style={{ background: "color-mix(in srgb, var(--pink) 8%, transparent)" }}>
          <p className="text-ink-faint text-[0.6875rem] leading-tight">in the last run</p>
          <p className="font-data text-ink-soft min-h-[4lh] text-[0.6875rem] leading-snug [overflow-wrap:anywhere]">{now.run(run)}</p>
        </div>
      </div>
    </Reel>
  );
}
