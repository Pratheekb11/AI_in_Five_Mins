"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import { armOf, correctChoice, fmt, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, SPLIT_NAMES, type SplitArm, type SplitScene, type SplitView, type Versus } from "@/lib/game/splitTheWork";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * Split the Work. Four calls about a team of agents: does a lead with two helpers
 * beat one agent in a loop, does it beat a plain two-search workflow, what does it
 * cost, and does the lead do better reading the paragraphs as well as the helpers'
 * answers. Each is committed first; then the real runs answer.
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

/** One pair in words: a clear gap in questions out of a hundred, or the counts when it is not clear, naming both ways. */
const pairWords = (g: Versus, a: string, b: string) =>
  g.onlyA + g.onlyB === 0
    ? "the same answers, question by question"
    : `${g.real ? `${g.mean > 0 ? "+" : "−"}${Math.abs(Math.round(100 * g.mean))} in a hundred, ${g.p < 0.01 ? "clear" : "just clear"}` : "could be luck"}: ${g.onlyA} right only ${a}, ${g.onlyB} only ${b}`;

function RightReveal({ v, show }: { v: SplitView; show: SplitArm[] }) {
  const rows: Row[] = show.map((a, i) => ({ name: SPLIT_NAMES[a], value: armOf(v, a).right, show: String(armOf(v, a).right), strong: i === show.length - 1 }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`right answers, of ${v.n}`} label={`Right answers of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        Qwen2.5-1.5B in every role. Both needed paragraphs among what was read (for the team, by either helper): {show.map((a) => `${SPLIT_NAMES[a].toLowerCase()} ${armOf(v, a).both}`).join(", ")}.
      </p>
    </div>
  );
}

function CostReveal({ v }: { v: SplitView }) {
  const all: SplitArm[] = ["one", "two", "agent", "split", "splitplus"];
  const max = Math.max(...all.map((a) => armOf(v, a).tokens));
  const rows: Row[] = all.map((a) => ({ name: SPLIT_NAMES[a], value: armOf(v, a).tokens, show: fmt(armOf(v, a).tokens), strong: a === "split" }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={max} title="tokens read and written for each question, on average" label={`Tokens for each question. ${say(rows)}.`} />
      <p className={SMALL}>
        Model calls for each question: {all.map((a) => `${SPLIT_NAMES[a].toLowerCase()} ${armOf(v, a).calls}`).join("; ")}. Typical seconds, one call after another on one computer: the team {armOf(v, "split").seconds}, the workflow {armOf(v, "two").seconds}.
      </p>
    </div>
  );
}

function verdict(v: SplitView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  const r = (a: SplitArm) => armOf(v, a).right;
  switch (MISSIONS[mission].id) {
    case "agent":
      return `${lead} ${r("agent")} for the one agent, ${r("split")} for the fixed team (${pairWords(v.gaps.agent, "for the team", "for the agent")}).`;
    case "two":
      return `${lead} ${r("two")} for the workflow, ${r("split")} for the team (${pairWords(v.gaps.two, "for the team", "for the workflow")}).`;
    case "cost":
      return `${lead} about ${fmt(armOf(v, "split").tokens)} tokens against ${fmt(armOf(v, "two").tokens)}.`;
    case "plus":
      return `${lead} ${r("split")} when the lead reads only answers, ${r("splitplus")} when it reads the paragraphs too (${pairWords(v.gaps.plus, "reading paragraphs", "without")}).`;
  }
}

function Reveal({ v, mission, picked, live }: { v: SplitView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "agent" ? <RightReveal v={v} show={["agent", "split"]} /> : id === "two" ? <RightReveal v={v} show={["two", "split"]} /> : id === "cost" ? <CostReveal v={v} /> : <RightReveal v={v} show={["split", "splitplus"]} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function SplitTheWork({ view: v }: { view: SplitView }) {
  const [scene, setScene] = useState<SplitScene>(() => newScene());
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
    <div ref={rootRef} tabIndex={-1} aria-label="Split the Work" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="split-the-work"
        name="Split the Work"
        instruction="One model in a loop, fixed steps, or a lead and helpers? Four calls about splitting a question up."
        howToPlay={{
          goal: "Make four calls about splitting work among agents.",
          steps: ["Each mission is one decision. Commit, then see what the real runs did.", "Each question needs two facts, from two paragraphs of a shared library.", "Right means: the answer contains the accepted one."],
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
            {pointsOf(scene) / 100} of {MISSIONS.length} right. When splitting the work pays is on the next screen.
          </p>
        }
        footer={<>Asked on one computer, of Qwen2.5-1.5B in every role. The questions and paragraphs are HotpotQA&rsquo;s.</>}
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
