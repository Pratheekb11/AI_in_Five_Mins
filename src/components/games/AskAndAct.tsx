"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import { type ActScene, type ActView, correctChoice, FORM_NAMES, fmt, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, type Versus } from "@/lib/game/askAndAct";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * Ask and Act. Four decisions an engineer makes when a model may call functions:
 * how to ask for the call, how many tools to list, what to say about requests no
 * tool fits, and what to do with a call that fails the check. Each is committed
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

function FormReveal({ v }: { v: ActView }) {
  const rows: Row[] = v.forms.map((f) => ({ name: FORM_NAMES[f.form], value: f.right, show: String(f.right), strong: f.form === "constrained" }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`right calls, of ${v.n}`} label={`Right calls of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        Qwen2.5-1.5B. Calls that parsed as JSON: {v.forms.map((f) => f.json).join(", ")}; that fitted the function&rsquo;s schema: {v.forms.map((f) => f.fits).join(", ")}, in the same order. Qwen2.5-0.5B, right calls: {v.forms2.map((f) => f.right).join(", ")}.
      </p>
    </div>
  );
}

function ToolsReveal({ v }: { v: ActView }) {
  const rows: Row[] = v.tools.map((t) => ({ name: t.size === "own" ? `Their own, ${t.mean} on average` : `${t.size} functions`, value: t.right, show: String(t.right), strong: t.size === "32" }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.nTools} title={`right calls, of ${v.nTools}`} label={`Right calls of ${v.nTools}. ${say(rows)}.`} />
      <p className={SMALL}>
        Qwen2.5-1.5B. The prompt grew from {fmt(v.tools[0].tokens)} tokens to {fmt(v.tools[2].tokens)}. The right function was named {v.tools.map((t) => t.picked).join(", ")} times.
      </p>
    </div>
  );
}

function LineReveal({ v }: { v: ActView }) {
  const c = v.calls;
  const rows: Row[] = [
    { name: "Called anyway, as asked", value: c.bare, show: String(c.bare) },
    { name: "Called anyway, with the line", value: c.line, show: String(c.line), strong: true },
  ];
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.nIrr} title={`requests none fits, of ${v.nIrr}: a call made anyway`} label={`Calls made when none fits, of ${v.nIrr}. ${say(rows)}.`} />
      <p className={SMALL}>
        Qwen2.5-1.5B. On {v.n} easy requests that do need a call, it skipped a needed call {c.missedBare} times as asked and {c.missedLine} with the line. Qwen2.5-0.5B: {c.second.bare} wrong calls without the line, {c.second.line} with it, skipped calls {c.second.missedBare} and {c.second.missedLine}. Our first try put the line in place of the model&rsquo;s default system sentence instead of after it: then the 0.5B made {c.second.swap}.
      </p>
    </div>
  );
}

function RetryReveal({ v }: { v: ActView }) {
  const r = v.retry;
  const rows: Row[] = [
    { name: "Fixed: the second call passes the check", value: r.fixed, show: String(r.fixed), strong: true },
    { name: "And right", value: r.right, show: String(r.right) },
    { name: "Answered in words instead, no call", value: r.words, show: String(r.words) },
  ];
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={r.n} title={`calls that failed the check, of ${r.n}`} label={`Of ${r.n} calls that failed the check: ${say(rows)}.`} />
      <p className={SMALL}>Qwen2.5-1.5B, its own tool format, every broken call from the first two parts. One more turn each, with the checker&rsquo;s message as the tool&rsquo;s reply.</p>
    </div>
  );
}

const smaller = (g: Versus) => (!g.real ? "On the smaller model it made no clear change." : g.mean < 0 ? "On the smaller model it helped too." : "On the smaller model it went the other way: more wrong calls.");

function verdict(v: ActView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  switch (MISSIONS[mission].id) {
    case "form":
      return `${lead} ${v.forms.map((f) => `${f.right} ${f.form === "prose" ? "in plain words" : f.form === "native" ? "in its own format" : "held to the schema"}`).join(", ")}.`;
    case "tools":
      return `${lead} ${v.tools[0].right} right with their own functions, ${v.tools[2].right} with 32.`;
    case "line":
      return `${lead} on the larger model, wrong calls went from ${v.calls.bare} to ${v.calls.line} of ${v.nIrr}; skipped calls from ${v.calls.missedBare} to ${v.calls.missedLine} of ${v.n}. ${smaller(v.lineGaps.wrongCalls[1])}`;
    case "retry":
      return `${lead} ${v.retry.fixed} of ${v.retry.n} passed the check on the second try; ${v.retry.words} answered in words instead.`;
  }
}

function Reveal({ v, mission, picked, live }: { v: ActView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "form" ? <FormReveal v={v} /> : id === "tools" ? <ToolsReveal v={v} /> : id === "line" ? <LineReveal v={v} /> : <RetryReveal v={v} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function AskAndAct({ view: v }: { view: ActView }) {
  const [scene, setScene] = useState<ActScene>(() => newScene());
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
    <div ref={rootRef} tabIndex={-1} aria-label="Ask and Act" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="ask-and-act"
        name="Ask and Act"
        instruction="A model cannot run anything: it writes a request, and your code acts on it. Four calls about how to make that work."
        howToPlay={{
          goal: "Make four calls about letting a model ask for functions.",
          steps: ["Each mission is one decision. Commit, then see what the real runs did.", "A call is the model’s request: a function’s name and its arguments, written as JSON.", "Right means: the function your code should run, with values that would give the right result."],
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
            {pointsOf(scene) / 100} of {MISSIONS.length} right. A checklist for your own tool calls is on the next screen.
          </p>
        }
        footer={<>Asked on one computer, of small Qwen2.5 models. The requests and their accepted calls are the Berkeley Function Calling Leaderboard&rsquo;s.</>}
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
