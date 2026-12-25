"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import {
  correctChoice,
  fmt,
  KEEP_NAMES,
  type KeepScene,
  type KeepView,
  MISSIONS,
  newScene,
  nextMission,
  optionsOf,
  ORDERS,
  pick,
  pickedRight,
  pointsOf,
} from "@/lib/game/keepOrClear";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * Keep or Clear. Four decisions an engineer makes about what the model gets to
 * see: what stays of a long chat, rules or examples, whether old results go,
 * and in what order it all stands. Each is committed first; then what a small
 * model did with it comes up.
 */

const SMALL = "text-ink-soft text-[0.75rem] leading-snug";

type Row = { name: string; value: number; show: string; strong?: boolean };
/** Bars from zero, each under its own name, so that a name can be as long as it needs. */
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

/** In every mission the heavy pink bar is the answer to the question asked; where no way wins, there is none. */
const IN_BOLD = "in bold, the answer";

function KeepReveal({ v }: { v: KeepView }) {
  const rows: Row[] = (["words", "notes", "named", "plain", "last"] as const).map((k) => ({ name: KEEP_NAMES[k], value: v.kept[k], show: String(v.kept[k]), strong: k === "words" }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.old} title={`right answers out of ${v.old}; ${IN_BOLD}`} label={`Right answers of ${v.old}. ${say(rows)}.`} />
      <p className={SMALL}>
        Qwen2.5-1.5B, {v.chats} chats, {v.old / v.chats} facts each. One stood only in an answer: the user&rsquo;s words kept {v.choice || "none"} of those. With a repetition penalty, notes came near them: {v.again.notes} and {v.again.words} of {v.again.n}.
      </p>
    </div>
  );
}

const WAY_NAMES = { bare: "One line only", rules: "With the rules", examples: "With five examples", both: "With both" };
function ExamplesReveal({ v }: { v: KeepView }) {
  const rows: Row[] = v.inbox.ways.map((w) => ({ name: `${WAY_NAMES[w.way]}, ${w.tokens} tokens`, value: w.mean, show: w.lo === w.hi ? String(w.lo) : `${Math.round(w.mean)} (${w.lo} to ${w.hi})` }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.inbox.n} title={`sorted right out of ${v.inbox.n}: mean of three versions`} label={`Messages sorted right of ${v.inbox.n}. ${say(rows)}.`} />
      <p className={SMALL}>Qwen2.5-1.5B. In brackets, the worst and the best of three wordings of the rules, or of three sets of examples.</p>
    </div>
  );
}

function ClearReveal({ v }: { v: KeepView }) {
  const c = v.clear;
  const rows: Row[] = [
    { name: "Old results cleared", value: c.cleared, show: String(c.cleared), strong: true },
    { name: "Kept, nearly fitting", value: c.near, show: String(c.near) },
    { name: "Kept, about something else", value: c.other, show: String(c.other) },
  ];
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={c.n} title={`right answers out of ${c.n}; ${IN_BOLD}`} label={`Right answers of ${c.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        Qwen2.5-1.5B. Cleared, a prompt has {fmt(c.tokens[0])} tokens, and {fmt(c.tokens[1])} with the old results. Results about something else leaned the same way, which could be luck.
      </p>
    </div>
  );
}

function OrderReveal({ v }: { v: KeepView }) {
  const o = v.order;
  const rows: Row[] = (["idq", "diq", "iqd"] as const).map((k) => ({ name: ORDERS[k], value: o.right[k], show: String(o.right[k]), strong: k === "iqd" }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={o.n} title={`right answers out of ${o.n}; ${IN_BOLD}`} label={`Right answers of ${o.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        Qwen2.5-1.5B. With a repetition penalty: {o.again.idq}, {o.again.diq} and {o.again.iqd}.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ verdict -- */

function verdict(v: KeepView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  const { kept, inbox, clear, order } = v;
  switch (MISSIONS[mission].id) {
    case "keep":
      return `${lead} the user’s own words led to ${kept.words} right answers, the two summaries to ${kept.plain} and ${kept.named}.`;
    case "examples":
      return `${lead} both help a lot, but ${inbox.n} messages cannot tell them apart. Another wording moves the count as much.`;
    case "clear":
      return `${lead} ${clear.cleared} of ${clear.n} with the old results cleared, ${clear.near} with them. At another setting it was ${clear.again.cleared} and ${clear.again.near}.`;
    case "order":
      return `${lead} with the question before the documents it got ${order.right.iqd} right, and ${order.right.idq} and ${order.right.diq} with the question last.`;
  }
}

function Reveal({ v, mission, picked, live }: { v: KeepView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "keep" ? <KeepReveal v={v} /> : id === "examples" ? <ExamplesReveal v={v} /> : id === "clear" ? <ClearReveal v={v} /> : <OrderReveal v={v} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function KeepOrClear({ view: v }: { view: KeepView }) {
  const [scene, setScene] = useState<KeepScene>(() => newScene());
  const [started, setStarted] = useState(false);
  const revealRef = useRef<HTMLDivElement>(null);
  const goalRef = useRef<HTMLParagraphElement>(null);
  const overRef = useRef<HTMLParagraphElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();

  /* "Now you choose" goes away with the reel, and the keyboard would start again at the top of the page. So arriving here moves the focus to the game. The stage mounts a beat afresh at every step, so
     mounted and in view, past the first beat, means that somebody has just arrived. */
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

  /* Focus follows the game: to the question after Play or "Next mission", to the answer after a pick, to the result at the end. */
  useEffect(() => {
    if (!started) return;
    (scene.done ? overRef : scene.picked !== null ? revealRef : goalRef).current?.focus({ preventScroll: true });
  }, [started, scene.picked, scene.mission, scene.done]);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const last = mi + 1 >= MISSIONS.length;

  return (
    <div ref={rootRef} tabIndex={-1} aria-label="Keep or Clear" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="keep-or-clear"
        name="Keep or Clear"
        instruction="On every call you decide what the model gets to see. What stays, what goes, and in what order? Four calls."
        howToPlay={{
          goal: "Make four calls about what the model gets to see.",
          steps: [
            "Each mission is one decision. Commit, then see what a small model did.",
            "An exchange is one message of the user and the answer to it.",
            "An agent is a program in which the model may use tools, here a search.",
          ],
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
            {pointsOf(scene) / 100} of {MISSIONS.length} right. A checklist, and a request for a summary to copy, are on the next screen.
          </p>
        }
        footer={<>Answered by small models on one computer. We wrote the chats and the messages; the passages and their questions are Liu and others&rsquo;, from 2023.</>}
      >
        {/* One live region for the whole game, always there and never inside the inert board; only its text changes, so a screen reader announces each verdict and the result. */}
        <p role="status" aria-live="polite" className="sr-only">
          {scene.done ? `Finished: ${pointsOf(scene) / 100} of ${MISSIONS.length} right.` : scene.picked !== null ? `${verdict(v, mi, scene.picked)} ${m.rule}` : ""}
        </p>
        {/* The start and end screens cover the board, so nothing on it may be tabbed to. */}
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
            held={scene.picked === null ? <Reveal v={v} mission={mi} picked={correctChoice(v, mi)} live={false} /> : undefined}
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
