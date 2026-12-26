"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import { correctChoice, type JudgeScene, type JudgeView, type Mission, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf } from "@/lib/game/judgeTheJudge";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * Judge the Judge. Four calls about a model marking answers: how often it agrees with a careful
 * rule, who is right when they disagree, whether it follows the label when two answers swap places,
 * and whether it rewards padding. Each is committed first; then the real runs answer.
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

function MissionReveal({ v, id }: { v: JudgeView; id: Mission["id"] }) {
  switch (id) {
    case "agree":
      return (
        <CountReveal
          title={`answers, of ${v.answers}`}
          of={v.answers}
          rows={[
            { name: "Judge and rule agree", value: v.agree, show: String(v.agree), strong: true },
            { name: "Rule right, judge says wrong", value: v.ruleYesJudgeNo, show: String(v.ruleYesJudgeNo) },
            { name: "Rule wrong, judge says right", value: v.ruleNoJudgeYes, show: String(v.ruleNoJudgeYes) },
          ]}
          note="Qwen2.5-3B as the judge, Qwen2.5-1.5B's answers from chapter 23."
        />
      );
    case "who":
      return (
        <CountReveal
          title={`rule said right, judge said wrong: ${v.ruleYesJudgeNo}, read again`}
          of={v.ruleYesJudgeNo}
          rows={[
            { name: "The rule was right", value: v.read.ruleYes.rule, show: String(v.read.ruleYes.rule), strong: true },
            { name: "The judge was right", value: v.read.ruleYes.judge, show: String(v.read.ruleYes.judge) },
            { name: "Unclear", value: v.read.ruleYes.unclear, show: String(v.read.ruleYes.unclear) },
          ]}
          note={`The other way, rule wrong and judge right (${v.ruleNoJudgeYes}): the judge was right ${v.read.ruleNo.judge}, the rule ${v.read.ruleNo.rule}, unclear ${v.read.ruleNo.unclear}. The reading was done by an AI model, Claude, with both verdicts in view.`}
        />
      );
    case "slot":
      return (
        <CountReveal
          title={`questions whose two answers differ, of ${v.differ}`}
          of={v.differ}
          rows={[
            { name: "The same label both times", value: v.sameSlot, show: String(v.sameSlot), strong: true },
            { name: "The same answer both times", value: v.kept, show: String(v.kept) },
          ]}
          note={`The two answers were Qwen2.5-1.5B's with one search and with two, from chapter 23. For the other ${v.identical} questions they were the same text, so any pick had to follow a label.`}
        />
      );
    case "long":
      return (
        <CountReveal
          title={`picks, of ${v.len.picks}`}
          of={v.len.picks}
          rows={[
            { name: "The padded answer", value: v.len.long, show: String(v.len.long), strong: true },
            { name: "The short answer", value: v.len.picks - v.len.long, show: String(v.len.picks - v.len.long) },
          ]}
          note="Two picks a question, one in each order. Both answers say the same thing."
        />
      );
  }
}

function verdict(v: JudgeView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  switch (MISSIONS[mission].id) {
    case "agree":
      return `${lead} ${v.agree} of ${v.answers}.`;
    case "who":
      return `${lead} the rule ${v.read.ruleYes.rule}, the judge ${v.read.ruleYes.judge}, unclear ${v.read.ruleYes.unclear}.`;
    case "slot":
      return `${lead} ${v.sameSlot} of ${v.differ} followed the label; ${v.kept} kept to the same answer.`;
    case "long":
      return `${lead} the padded one ${v.len.long} times of ${v.len.picks}.`;
  }
}

function Reveal({ v, mission, picked, live }: { v: JudgeView; mission: number; picked: number; live: boolean }) {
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

export function JudgeTheJudge({ view: v }: { view: JudgeView }) {
  const [scene, setScene] = useState<JudgeScene>(() => newScene());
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
    <div ref={rootRef} tabIndex={-1} aria-label="Judge the Judge" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="judge-the-judge"
        name="Judge the Judge"
        instruction="A model can mark answers for you. Four calls about how far to trust it."
        howToPlay={{
          goal: "Make four calls about a model used as a judge.",
          steps: ["Each mission is one decision. Commit, then see what the real runs did.", "The answers are chapter 23's, to two-fact questions.", "The judge is a bigger model than the one that answered."],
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
            {pointsOf(scene) / 100} of {MISSIONS.length} right. How to build evals you can trust is on the next screen.
          </p>
        }
        footer={<>Asked on one computer, of Qwen2.5-3B as the judge. The questions are HotpotQA&rsquo;s.</>}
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
