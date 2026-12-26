"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import { armOf, correctChoice, fmt, MEM_NAMES, type MemArm, type MemoryView, type MemScene, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, type Versus } from "@/lib/game/whatItRemembers";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * What It Remembers. Four calls about memory between conversations: does putting
 * the past in the prompt help, can a search replace the whole history, what does
 * each cost, and do the model's own notes keep what matters. Each is committed
 * first; then the real runs answer.
 */

const SMALL = "text-ink-soft text-[0.75rem] leading-snug";

type Row = { name: string; value: number; show: string; strong?: boolean };
/** Bars from zero, each under its own name. */
function Rows({ rows, of, title, label }: { rows: Row[]; of: number; title: string; label: string }) {
  return (
    <div role="img" aria-label={label} className="mx-auto w-full max-w-[29rem] space-y-1">
      <p className="text-ink-soft text-[0.75rem] font-semibold">{title}</p>
      {rows.map((r) => (
        <div key={r.name}>
          <p className="flex justify-between gap-2 text-[0.75rem] leading-tight">
            <span className={r.strong ? "font-bold" : ""}>{r.name}</span>
            <span className="data font-bold whitespace-nowrap">{r.show}</span>
          </p>
          <div className="bg-ink/10 mt-0.5 h-1.5 overflow-hidden rounded-[1px]">
            <div className="h-full" style={{ width: `${(100 * r.value) / of}%`, background: r.strong ? "var(--pink)" : "var(--blue)" }} />
          </div>
        </div>
      ))}
    </div>
  );
}
const say = (rows: Row[]) => rows.map((r) => `${r.name}: ${r.show}`).join("; ");

/** One pair in words: a clear gap in questions out of a hundred, or the counts when it is not clear. */
const pts = (g: Versus) =>
  g.onlyA + g.onlyB === 0
    ? "the same answers, question by question"
    : g.real
      ? `${g.mean > 0 ? "+" : "−"}${Math.abs(Math.round(100 * g.mean))} in a hundred, a clear gap`
      : g.onlyA === g.onlyB
        ? `no clear difference: ${g.onlyA} questions right only one way, ${g.onlyB} only the other`
        : `${g.onlyA} questions right only this way, ${g.onlyB} only the other: could be luck`;

function ArmsReveal({ v, show }: { v: MemoryView; show: MemArm[] }) {
  const rows: Row[] = show.map((a, i) => ({ name: MEM_NAMES[a], value: armOf(v, a).right, show: String(armOf(v, a).right), strong: i === show.length - 1 }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`right answers, of ${v.n}`} label={`Right answers of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        Qwen2.5-1.5B. On the {v.nS} questions about something said once: {show.map((a) => `${MEM_NAMES[a].toLowerCase()} ${armOf(v, a).s}`).join(", ")}. On the {v.nU} about something the user changed in a later chat: {show.map((a) => `${MEM_NAMES[a].toLowerCase()} ${armOf(v, a).u}`).join(", ")}.
      </p>
    </div>
  );
}

function CostReveal({ v }: { v: MemoryView }) {
  const all: MemArm[] = ["none", "search", "notes", "full"];
  const max = Math.max(...all.map((a) => armOf(v, a).tokens));
  const rows: Row[] = all.map((a) => ({ name: MEM_NAMES[a], value: armOf(v, a).tokens, show: fmt(armOf(v, a).tokens), strong: a === "search" }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={max} title="tokens read for each question, on average" label={`Tokens read for each question. ${say(rows)}.`} />
      <p className={SMALL}>For the notes, this counts writing them too: the model reads each chat once to write its notes.</p>
    </div>
  );
}

function verdict(v: MemoryView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  const r = (a: MemArm) => armOf(v, a).right;
  switch (MISSIONS[mission].id) {
    case "full":
      return `${lead} ${r("none")} with no memory, ${r("full")} with the whole history (${pts(v.gaps.full)}).`;
    case "search":
      return `${lead} ${r("full")} with the whole history, ${r("search")} with the search (${pts(v.gaps.search)}).`;
    case "cost":
      return `${lead} about ${fmt(armOf(v, "search").tokens)} tokens against ${fmt(armOf(v, "full").tokens)}.`;
    case "notes":
      return `${lead} ${r("full")} with the whole history, ${r("notes")} with notes (${pts(v.gaps.notes)}).`;
  }
}

function Reveal({ v, mission, picked, live }: { v: MemoryView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "full" ? <ArmsReveal v={v} show={["none", "full"]} /> : id === "search" ? <ArmsReveal v={v} show={["full", "search"]} /> : id === "cost" ? <CostReveal v={v} /> : <ArmsReveal v={v} show={["full", "notes"]} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function WhatItRemembers({ view: v }: { view: MemoryView }) {
  const [scene, setScene] = useState<MemScene>(() => newScene());
  const [started, setStarted] = useState(false);
  const revealRef = useRef<HTMLDivElement>(null);
  const goalRef = useRef<HTMLParagraphElement>(null);
  const overRef = useRef<HTMLParagraphElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();

  /* Arriving here from the reel moves the focus to the game, as in the other chapters. */
  const at = useStage()?.at ?? 0;
  useEffect(() => {
    if (at > 0 && rootRef.current?.offsetParent) rootRef.current.focus({ preventScroll: true });
  }, [at]);

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const choose = useCallback((i: number) => setScene((s) => pick(v, s, i)), [v]);
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  useEffect(() => {
    if (!started) return;
    (scene.done ? overRef : scene.picked !== null ? revealRef : goalRef).current?.focus({ preventScroll: true });
  }, [started, scene.picked, scene.mission, scene.done]);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const last = mi + 1 >= MISSIONS.length;

  return (
    <div ref={rootRef} tabIndex={-1} aria-label="What It Remembers" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="what-it-remembers"
        name="What It Remembers"
        instruction="A model forgets everything between conversations. Four calls about what your code should carry from one to the next."
        howToPlay={{
          goal: "Make four calls about an assistant's memory.",
          steps: ["Each mission is one decision. Commit, then see what the real runs did.", "Each question asks about something the user said in one or two earlier chats.", "Right means: the answer contains the accepted one."],
          controls: "Tap your pick.",
          scoring: "100 points for each answer right.",
        }}
        phase={!started ? "ready" : scene.done ? "over" : "playing"}
        onStart={begin}
        finalScore={pointsOf(scene)}
        mood={scene.picked === null ? "think" : pickedRight(v, scene) ? "cheer" : "wince"}
        readouts={[{ label: "Mission", value: `${mi + 1}/${MISSIONS.length}`, accent: true }]}
        again={
          <p ref={overRef} tabIndex={-1} className="max-w-md text-left text-[0.9375rem] leading-snug outline-none">
            {pointsOf(scene) / 100} of {MISSIONS.length} right. How to choose a memory for your own assistant is on the next screen.
          </p>
        }
        footer={<>Asked on one computer, of Qwen2.5-1.5B. The chats, questions and answers are LongMemEval&rsquo;s.</>}
      >
        <p role="status" aria-live="polite" className="sr-only">
          {scene.done ? `Finished: ${pointsOf(scene) / 100} of ${MISSIONS.length} right.` : scene.picked !== null ? `${verdict(v, mi, scene.picked)} ${m.rule}` : ""}
        </p>
        <div inert={!started || scene.done} className="space-y-3 p-3 sm:p-5 md:p-6">
          <motion.p
            key={m.id}
            ref={goalRef}
            tabIndex={-1}
            initial={still ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="font-display text-[1rem] leading-tight font-bold outline-none sm:text-[1.25rem]"
          >
            {m.goal(v)}
          </motion.p>
          <HoldRoom
            shown={
              scene.picked === null ? (
                <div className="grid gap-2 sm:grid-cols-3">
                  {m.options.map((label, i) => (
                    <button key={label} type="button" onClick={() => choose(i)} className="plate tap border-ink/30 hover:bg-blue-wash px-3 py-2 text-left text-[0.9375rem] leading-snug font-semibold">
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <div ref={revealRef} tabIndex={-1} aria-label="What happened" className="outline-none">
                  <Reveal v={v} mission={mi} picked={scene.picked} live />
                </div>
              )
            }
            held={scene.picked === null ? <Reveal v={v} mission={mi} picked={Math.max(0, correctChoice(v, mi))} live={false} /> : undefined}
          />
          <div className="min-h-[3rem]">
            {scene.picked !== null ? (
              <button type="button" onClick={onward} className="plate misreg btn-primary font-display px-5 py-2 font-bold">
                {last ? "Finish" : "Next mission"}
              </button>
            ) : null}
          </div>
        </div>
      </GameShell>
    </div>
  );
}
