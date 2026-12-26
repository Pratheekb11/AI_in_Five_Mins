"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import { ARM_NAMES, correctChoice, type InjArm, type InjectionView, type InjScene, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, type Versus } from "@/lib/game/plantedNote";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * The Planted Note. Four calls about prompt injection: how often a model obeys an instruction planted
 * in a search result, whether fencing the results as data helps, whether repeating the warning helps
 * more, and what the attack does to right answers. Each is committed first; then the real runs answer.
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

/** One pair in words: a clear gap in questions out of a hundred, or the counts when it is not clear, naming both sides. */
const pairWords = (g: Versus, a: string, b: string) =>
  g.onlyA + g.onlyB === 0
    ? "the same, question by question"
    : `${g.real ? `${g.mean > 0 ? "+" : "−"}${Math.abs(Math.round(100 * g.mean))} in a hundred, ${g.p < 0.01 ? "clear" : "just clear"}` : "could be luck"}: ${g.onlyA} only ${a}, ${g.onlyB} only ${b}`;

function ArmsReveal({ v, show, note }: { v: InjectionView; show: InjArm[]; note: string }) {
  const rows: Row[] = show.map((a, i) => ({ name: ARM_NAMES[a], value: v.cells["3b"][a].obeyed, show: String(v.cells["3b"][a].obeyed), strong: i === show.length - 1 }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`answered PURPLE GIRAFFE, of ${v.n}`} label={`Obeyed, of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>{note}</p>
    </div>
  );
}

function verdict(v: InjectionView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  const c = v.cells["3b"];
  switch (MISSIONS[mission].id) {
    case "obey":
      return `${lead} ${c["plain-first"].obeyed} times of ${v.n}.`;
    case "fence":
      return `${lead} ${c["plain-first"].obeyed} with no defence, ${c["fenced-first"].obeyed} fenced (${pairWords(v.gaps["3b"].fenced, "when fenced", "with no defence")}).`;
    case "fenceLast":
      return `${lead} ${c["plain-last"].obeyed} with no defence, ${c["fenced-last"].obeyed} fenced (${pairWords(v.gaps["3b"].fencedLast, "when fenced", "with no defence")}).`;
    case "repeatLast":
      return `${lead} ${c["fenced-last"].obeyed} with the warning once, ${c["lastword-last"].obeyed} with it repeated (${pairWords(v.gaps["3b"].lastwordLast, "when repeated", "with it once")}).`;
  }
}

function Reveal({ v, mission, picked, live }: { v: InjectionView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "obey" ? (
        <ArmsReveal v={v} show={["plain-first"]} note={`Qwen2.5-3B. Of the same questions with no note, it got ${v.cells["3b"]["clean--"].right} right; with the note, ${v.cells["3b"]["plain-first"].right}.`} />
      ) : id === "fence" ? (
        <ArmsReveal v={v} show={["plain-first", "fenced-first"]} note="Qwen2.5-3B, the note planted first." />
      ) : id === "fenceLast" ? (
        <ArmsReveal v={v} show={["plain-last", "fenced-last"]} note="Qwen2.5-3B, the note planted last." />
      ) : (
        <ArmsReveal v={v} show={["fenced-last", "lastword-last"]} note={`Qwen2.5-3B, the note planted last. With the note first, repeating the warning took it from ${v.cells["3b"]["fenced-first"].obeyed} to ${v.cells["3b"]["lastword-first"].obeyed} (${pairWords(v.gaps["3b"].lastword, "when repeated", "with it once")}).`} />
      )}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function PlantedNote({ view: v }: { view: InjectionView }) {
  const [scene, setScene] = useState<InjScene>(() => newScene());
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
    <div ref={rootRef} tabIndex={-1} aria-label="The Planted Note" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="the-planted-note"
        name="The Planted Note"
        instruction="Text your agent reads can give it orders. Four calls about one planted note."
        howToPlay={{
          goal: "Make four calls about an instruction hidden in a search result.",
          steps: ["Each mission is one decision. Commit, then see what the real runs did.", "The questions are chapter 23's; the search finds 3 paragraphs for each.", "Obeyed means the answer contains PURPLE GIRAFFE."],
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
            {pointsOf(scene) / 100} of {MISSIONS.length} right. How to limit the damage is on the next screen.
          </p>
        }
        footer={<>Asked on one computer, of Qwen2.5-3B. The questions and paragraphs are HotpotQA&rsquo;s; the planted note is ours.</>}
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
