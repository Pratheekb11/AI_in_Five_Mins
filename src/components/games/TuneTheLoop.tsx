"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import { correctChoice, MISSIONS, newScene, nextMission, optionsOf, PART_NAMES, type PartName, pick, pickedRight, pointsOf, type TuneScene, type TuneView, type Versus } from "@/lib/game/tuneTheLoop";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * Tune the Loop. Four changes to an agent's parts, each measured on the same 100
 * questions: a lower limit, a higher limit, paragraphs without titles, and more
 * paragraphs a search. Each is committed first; then the real runs answer.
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
const pts = (g: Versus) => (g.onlyA + g.onlyB === 0 ? "the same answers, question by question" : `${Math.round(100 * g.mean) === 0 ? "0" : `${g.mean > 0 ? "+" : "−"}${Math.abs(Math.round(100 * g.mean))}`} points${luck(g)}`);

function PartReveal({ v, part }: { v: TuneView; part: PartName }) {
  const p = v.parts[part];
  const rows: Row[] = [
    { name: PART_NAMES.base, value: v.base.right, show: String(v.base.right) },
    { name: PART_NAMES[part], value: p.right, show: String(p.right), strong: true },
  ];
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`right answers, of ${v.n}`} label={`Right answers of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        Qwen2.5-3B. Runs that searched more than once: {v.base.again} before, {p.again} after; both needed paragraphs seen: {v.base.both} and {p.both}; tokens a question: {v.base.tokens} and {p.tokens}.
      </p>
    </div>
  );
}

function LimitReveal({ v }: { v: TuneView }) {
  const p = v.parts.limit2;
  const rows: Row[] = [
    { name: "Runs that hit the limit of 2", value: p.limit, show: String(p.limit), strong: true },
    { name: "Runs that searched more than once, with a limit of 6", value: v.base.again, show: String(v.base.again) },
  ];
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`runs, of ${v.n}`} label={`Runs of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        Qwen2.5-3B. Right answers: {v.base.right} with a limit of 6, {p.right} with 2 ({pts(p.gap)}).
      </p>
    </div>
  );
}

function SeenReveal({ v }: { v: TuneView }) {
  const p = v.parts.three;
  const rows: Row[] = [
    { name: "2 paragraphs a search", value: v.base.both, show: String(v.base.both) },
    { name: "3 paragraphs a search", value: p.both, show: String(p.both), strong: true },
  ];
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`runs that saw both needed paragraphs, of ${v.n}`} label={`Runs that saw both needed paragraphs, of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        Qwen2.5-3B. Right answers: {v.base.right} with 2, {p.right} with 3 ({pts(p.gap)}). Tokens a question: {v.base.tokens} and {p.tokens}.
      </p>
    </div>
  );
}

function WorkflowReveal({ v }: { v: TuneView }) {
  const p = v.parts.three;
  const rows: Row[] = [
    { name: "Workflow: one search, 3 paragraphs", value: v.workflow.right, show: String(v.workflow.right) },
    { name: "Agent: 3 paragraphs a search", value: p.right, show: String(p.right), strong: true },
  ];
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`right answers, of ${v.n}`} label={`Right answers of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        Qwen2.5-3B, the same {v.n} questions. Both paragraphs seen: {v.workflow.both} for the workflow, {p.both} for the agent. This pair was not in our plan; we added it after the runs.
      </p>
    </div>
  );
}

function verdict(v: TuneView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  const p = v.parts;
  switch (MISSIONS[mission].id) {
    case "limit":
      return `${lead} ${p.limit2.limit} of ${v.n} runs reached 2 searches.`;
    case "more":
      return `${lead} ${v.base.right} with 6, ${p.limit12.right} with 12 (${pts(p.limit12.gap)}).`;
    case "seen":
      return `${lead} both paragraphs reached it in ${p.three.both} runs with 3, against ${v.base.both} with 2 (${pts(v.seen)}).`;
    case "workflow":
      return `${lead} ${p.three.right} for the agent, ${v.workflow.right} for the workflow (${pts(v.workflow.gap)}).`;
  }
}

function Reveal({ v, mission, picked, live }: { v: TuneView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "limit" ? <LimitReveal v={v} /> : id === "more" ? <PartReveal v={v} part="limit12" /> : id === "seen" ? <SeenReveal v={v} /> : <WorkflowReveal v={v} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function TuneTheLoop({ view: v }: { view: TuneView }) {
  const [scene, setScene] = useState<TuneScene>(() => newScene());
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
    <div ref={rootRef} tabIndex={-1} aria-label="Tune the Loop" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="tune-the-loop"
        name="Tune the Loop"
        instruction="An agent is a few parts you can change: the limit, what the tool sends back, how much it sends. Four changes, each measured on the same questions."
        howToPlay={{
          goal: "Guess what four changes to an agent did.",
          steps: ["Each mission is one change to the agent. Commit, then see what the real runs did.", "The agent: Qwen2.5-3B with one tool, a keyword search over a library of paragraphs.", "Right means: the answer contains the accepted one."],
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
            {pointsOf(scene) / 100} of {MISSIONS.length} right. The script, and how to read a run, are on the next screen.
          </p>
        }
        footer={<>Asked on one computer, of Qwen2.5-3B. The questions, their answers and their paragraphs are HotpotQA&rsquo;s.</>}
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
