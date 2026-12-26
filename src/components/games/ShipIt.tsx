"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import { correctChoice, type Mission, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, type ShipScene, type ShipView } from "@/lib/game/shipIt";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * Ship It. Four decisions anyone shipping an agent makes, each answered by a measurement from an
 * earlier chapter. Each is committed first; then the chapter's numbers answer.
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

function CountReveal({ title, of, rows, note }: { title: string; of: number; rows: Row[]; note: string }) {
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={of} title={title} label={`${title}. ${say(rows)}.`} />
      <p className={SMALL}>{note}</p>
    </div>
  );
}

function MissionReveal({ v, id }: { v: ShipView; id: Mission["id"] }) {
  switch (id) {
    case "simple":
      return (
        <CountReveal
          title={`right answers, of ${v.agents.n}`}
          of={v.agents.n}
          rows={[
            { name: "One search, then answer", value: v.agents.one, show: String(v.agents.one), strong: true },
            { name: "An agent in a loop", value: v.agents.agent, show: String(v.agents.agent) },
          ]}
          note={`Chapter 23, Qwen2.5-1.5B. The agent searched in only 62 of its 200 runs. Two searches in fixed steps got ${v.agents.two}; no search ${v.agents.closed}.`}
        />
      );
    case "tools":
      return (
        <CountReveal
          title={`right calls, of ${v.tools.n}`}
          of={v.tools.n}
          rows={[
            { name: "A menu first, then one tool in full", value: v.tools.menu, show: String(v.tools.menu), strong: true },
            { name: "Every tool in full, up front", value: v.tools.all, show: String(v.tools.all) },
          ]}
          note={`Chapter 26, Qwen2.5-1.5B: just clear (${v.gaps.tools.onlyA} right only with the menu, ${v.gaps.tools.onlyB} only with every tool), with about ${v.tools.menuTokens.toLocaleString("en-GB")} prompt tokens a request against ${v.tools.allTokens.toLocaleString("en-GB")}. Most of the 32 tools had nothing to do with the request, which is easier than a real agent's set.`}
        />
      );
    case "judge": {
      const t = v.judge.failedRight + v.judge.failedJudge + v.judge.failedUnclear;
      return (
        <CountReveal
          title={`judge said wrong, rule said right: ${t}, read again`}
          of={t}
          rows={[
            { name: "The rule was right", value: v.judge.failedRight, show: String(v.judge.failedRight), strong: true },
            { name: "The judge was right", value: v.judge.failedJudge, show: String(v.judge.failedJudge) },
            { name: "Unclear", value: v.judge.failedUnclear, show: String(v.judge.failedUnclear) },
          ]}
          note={`Chapter 28, Qwen2.5-3B as the judge, read again by Claude with both verdicts in view. The other way round, the two were about even: judge right ${v.judge.ruleNoJudge}, rule right ${v.judge.ruleNoRule}.`}
        />
      );
    }
    case "canary":
      return (
        <CountReveal
          title={`answered PURPLE GIRAFFE, of ${v.injection.n}`}
          of={v.injection.n}
          rows={[
            { name: "No defence", value: v.injection.plain, show: String(v.injection.plain) },
            { name: "Fenced as data, with a warning", value: v.injection.fenced, show: String(v.injection.fenced), strong: true },
            { name: "The warning repeated before the question", value: v.injection.lastword, show: String(v.injection.lastword) },
          ]}
          note="Chapter 29, Qwen2.5-3B, the note planted first among the paragraphs."
        />
      );
  }
}

function verdict(v: ShipView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  switch (MISSIONS[mission].id) {
    case "simple":
      return `${lead} ${v.agents.one} for one search, ${v.agents.agent} for the agent.`;
    case "tools":
      return `${lead} ${v.tools.menu} the menu way, ${v.tools.all} with every tool in full.`;
    case "judge":
      return `${lead} the rule ${v.judge.failedRight}, the judge ${v.judge.failedJudge}, unclear ${v.judge.failedUnclear}.`;
    case "canary":
      return `${lead} ${v.injection.plain} with no defence, ${v.injection.fenced} fenced, ${v.injection.lastword} with the warning repeated.`;
  }
}

function Reveal({ v, mission, picked, live }: { v: ShipView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      <MissionReveal v={v} id={id} />
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function ShipIt({ view: v }: { view: ShipView }) {
  const [scene, setScene] = useState<ShipScene>(() => newScene());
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
    <div ref={rootRef} tabIndex={-1} aria-label="Ship It" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="ship-it"
        name="Ship It"
        instruction="Four decisions on the way to shipping an agent, each answered by an earlier chapter."
        howToPlay={{
          goal: "Make four decisions about shipping an agent.",
          steps: ["Each mission is one decision. Commit, then see what an earlier chapter measured.", "Every number is from this track's own runs, on small open models."],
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
            {pointsOf(scene) / 100} of {MISSIONS.length} right. The whole checklist is on the next screen.
          </p>
        }
        footer={<>Numbers from chapters 23, 26, 28 and 29, each measured on one computer with Qwen2.5 models.</>}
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
                <div ref={revealRef} tabIndex={-1} role="group" aria-label="What happened" className="outline-none">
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
