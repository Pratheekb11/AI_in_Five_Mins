"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import { ARM_NAMES, correctChoice, fmt, type LoopScene, type LoopView, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, type Versus } from "@/lib/game/loopOrLine";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * Loop or Line. Four calls about workflows and agents on questions that need two
 * facts: does searching help, does a fixed second search help, does an agent
 * that decides for itself do better, and how often does it search at all. Each is
 * committed first; then the real runs answer.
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

const luck = (g: Versus) => (g.real ? "" : ", could be luck");
const pts = (g: Versus) => `${Math.round(100 * g.mean) === 0 ? "0" : `${g.mean > 0 ? "+" : "−"}${Math.abs(Math.round(100 * g.mean))}`} points${luck(g)}`;

function ArmsReveal({ v, show, note }: { v: LoopView; show: ("closed" | "one" | "two" | "agent")[]; note: React.ReactNode }) {
  const rows: Row[] = v.arms.filter((a) => show.includes(a.arm)).map((a, i, all) => ({ name: ARM_NAMES[a.arm], value: a.right, show: String(a.right), strong: i === all.length - 1 }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`right answers, of ${v.n}`} label={`Right answers of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>{note}</p>
    </div>
  );
}

function UsedReveal({ v }: { v: LoopView }) {
  const once = v.searches["1"] ?? 0;
  const more = v.searched - once;
  const rows: Row[] = [
    { name: "Answered without searching", value: v.n - v.searched, show: String(v.n - v.searched), strong: true },
    { name: "Searched once", value: once, show: String(once) },
    { name: "Searched twice or more", value: more, show: String(more) },
  ];
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`agent runs, of ${v.n}`} label={`Agent runs of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        Right when it searched: {v.okSearched} of {v.searched}; when it did not: {v.okNot} of {v.n - v.searched}. Qwen2.5-3B, on the first {v.check.n}: searched in {v.check.searched} runs (the 1.5B in {v.check.main.searched}).
      </p>
    </div>
  );
}

function verdict(v: LoopView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  const r = Object.fromEntries(v.arms.map((a) => [a.arm, a.right]));
  switch (MISSIONS[mission].id) {
    case "search":
      return `${lead} ${r.closed} from memory, ${r.one} after one search (${pts(v.gaps.search)}).`;
    case "second":
      return `${lead} ${r.one} after one search, ${r.two} after two (${pts(v.gaps.second)}).`;
    case "agent":
      return `${lead} ${r.two} with the two-search workflow, ${r.agent} as an agent (${pts(v.gaps.agent)}).`;
    case "used":
      return `${lead} it searched in ${v.searched} of ${v.n} runs.`;
  }
}

function Reveal({ v, mission, picked, live }: { v: LoopView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "search" ? (
        <ArmsReveal v={v} show={["closed", "one"]} note={<>Qwen2.5-1.5B. The library: every paragraph that comes with the {v.n} questions, pooled. Searched by keywords (chapter 21).</>} />
      ) : id === "second" ? (
        <ArmsReveal v={v} show={["one", "two"]} note={<>Both needed paragraphs reached the model in {v.arms[1].both} runs with one search, {v.arms[2].both} with two. Two cost {v.arms[2].calls} model calls a question and about {fmt(v.arms[2].tokens)} tokens, against 1 and {fmt(v.arms[1].tokens)}.</>} />
      ) : id === "agent" ? (
        <ArmsReveal v={v} show={["one", "two", "agent"]} note={<>Qwen2.5-3B, on the first {v.check.n}: {v.check.one} after one search, {v.check.agent} as an agent (the 1.5B on the same: {v.check.main.one} and {v.check.main.agent}).</>} />
      ) : (
        <UsedReveal v={v} />
      )}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function LoopOrLine({ view: v }: { view: LoopView }) {
  const [scene, setScene] = useState<LoopScene>(() => newScene());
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
    <div ref={rootRef} tabIndex={-1} aria-label="Loop or Line" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="loop-or-line"
        name="Loop or Line"
        instruction="A workflow runs the steps your code lays down. An agent lets the model choose its steps in a loop. Four calls about which does better."
        howToPlay={{
          goal: "Make four calls about workflows and agents.",
          steps: ["Each mission is one decision. Commit, then see what the real runs did.", "A search is your code finding the 2 or 3 best paragraphs in a library by keywords.", "Right means: the answer contains the accepted one."],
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
            {pointsOf(scene) / 100} of {MISSIONS.length} right. When to build an agent, and how to check one, is on the next screen.
          </p>
        }
        footer={<>Asked on one computer, of small Qwen2.5 models. The questions, their answers and their paragraphs are HotpotQA&rsquo;s.</>}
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
