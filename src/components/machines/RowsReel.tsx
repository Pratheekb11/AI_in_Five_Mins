"use client";

import { useReducedMotion } from "motion/react";
import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";

/**
 * What a fine-tune is fed, on eight real rows of Dolly: question and answer,
 * then the copy among them, the ones that only look alike, the text a model
 * really sees, and two moved below a line to be held back. What bad rows,
 * copies or a careless split do to a model are the game's questions, so
 * nothing here may say.
 */

export type ReelRow = { id: number; q: string; a: string };

/* Which rows go together. Same question and answer: a copy. Same question or one word changed, another answer: a relative. */
const COPIES: Record<number, string> = { 12077: "A", 13478: "A" };
const RELATED: Record<number, string> = { 2181: "1", 2548: "1", 1113: "2", 11972: "2" };
/* A stranger, and one with a relative left above the line: whether that matters is the game's to say. */
const HELD = [1665, 11972];
const SHAPED = 2036;
const TONE: Record<string, string> = { A: "var(--pink)", "1": "var(--blue)", "2": "var(--teal)" };

const COLS = 2;
const CARD_H = 54;
const GAP = 5;
const LINE = 18;

export function RowsReel({ rows }: { rows: ReelRow[] }) {
  const still = useReducedMotion();
  const stages: { label: string; caption: string; head: string }[] = [
    { label: "Rows", head: "eight rows of Dolly 15k", caption: "A fine-tune is fed rows, each a question and an answer. These are real, written by staff at Databricks." },
    { label: "Copies", head: "a copy: the two marked A", caption: "Some rows come twice: the same question and the same answer, word for word, give or take a capital letter." },
    { label: "Relatives", head: "relatives: the 1s, and the 2s", caption: "Some only look alike: the same question with a new answer, or a question with one word changed." },
    { label: "Shape", head: "one row, as the model sees it", caption: "A model sees one run of text, laid out in a template: markers, question, answer, a stop token." },
    { label: "Hold back", head: "two rows held back to test on", caption: "And some rows are held back, to test on. Which rows, how clean, in what shape? You decide." },
  ];
  const steps: ReelStep[] = stages.map((s) => ({ label: s.label, caption: s.caption, ms: Math.max(6500, Math.round((s.caption.split(/\s+/).length / 3) * 1000) + 1500) }));
  const { ref, at, go, paused, togglePause } = useReel(steps);
  const now = stages[at] ?? stages[0];
  const name = now.label;
  const holding = name === "Hold back";
  const shape = name === "Shape";

  /* Every card keeps its place until some are held back; then those gather under the line. */
  const order = holding ? [...rows.filter((r) => !HELD.includes(r.id)), ...rows.filter((r) => HELD.includes(r.id))] : rows;
  const spot = (id: number) => {
    const i = order.findIndex((r) => r.id === id);
    const line = Math.floor(i / COLS);
    return { left: ((i % COLS) * 100) / COLS, top: line * (CARD_H + GAP) + (holding && i >= rows.length - HELD.length ? LINE : 0) };
  };
  const one = rows.find((r) => r.id === SHAPED)!;
  return (
    <Reel steps={steps} at={at} frameRef={ref} onPick={go} paused={paused} onTogglePause={togglePause} footnote="Rows from Databricks’ Dolly 15k, CC BY-SA 3.0, picked by us to show each kind. Long answers are cut short here.">
      <div className="space-y-1">
        <p className="text-ink-faint text-[0.75rem] leading-tight">{now.head}</p>
        <div className="relative" style={{ height: 4 * (CARD_H + GAP) + LINE }} role="img" aria-label={`${name}. ${now.caption}`}>
          {rows.map((r) => {
            const s = spot(r.id);
            const tag = name === "Copies" ? COPIES[r.id] : name === "Relatives" ? RELATED[r.id] : undefined;
            const dim = (name === "Copies" || name === "Relatives") && !tag;
            return (
              <div key={r.id} className="absolute pr-1.5" style={{ left: `${s.left}%`, width: `${100 / COLS}%`, top: s.top, height: CARD_H, opacity: shape ? 0 : dim ? 0.35 : 1, transition: still ? undefined : "left 700ms, top 700ms, opacity 400ms" }}>
                <div className="bg-paper-raised relative h-full overflow-hidden rounded-[3px] border px-1.5 py-1" style={{ borderColor: tag ? TONE[tag] : "color-mix(in srgb, var(--ink) 35%, transparent)", boxShadow: tag ? `inset 0 0 0 1px ${TONE[tag]}` : undefined }}>
                  <p className={`line-clamp-2 text-[0.71875rem] leading-[1.15] font-semibold ${tag ? "pr-4" : ""}`}>{r.q}</p>
                  <p className="text-ink-soft mt-0.5 truncate text-[0.6875rem] leading-tight">{r.a}</p>
                  {tag ? (
                    <span className="absolute top-0 right-0 px-1.5 text-[0.75rem] leading-[1.15rem] font-extrabold" style={{ background: TONE[tag], color: "var(--paper-raised)" }}>
                      {tag}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
          <div className="absolute inset-x-0 flex items-center gap-2" style={{ top: 3 * (CARD_H + GAP), height: LINE - 4, opacity: holding ? 1 : 0, transition: still ? undefined : "opacity 400ms" }}>
            <span className="border-ink flex-1 border-t-2 border-dashed" />
            <span className="text-[0.75rem] font-semibold">held back</span>
          </div>
          <div className="absolute inset-0 flex items-center justify-center" style={{ opacity: shape ? 1 : 0, transition: still ? undefined : "opacity 400ms" }}>
            <p className="bg-paper-raised border-ink/40 rounded-[3px] border p-3 font-mono text-[0.8125rem] leading-relaxed">
              <Mark>### Question:</Mark>
              <br />
              {one.q}
              <br />
              <br />
              <Mark>### Answer:</Mark>
              <br />
              {one.a}
              <Mark>&lt;|endoftext|&gt;</Mark>
            </p>
          </div>
        </div>
      </div>
    </Reel>
  );
}

const Mark = ({ children }: { children: React.ReactNode }) => <span className="bg-blue-wash text-blue-text rounded-[2px] px-1 font-bold">{children}</span>;
