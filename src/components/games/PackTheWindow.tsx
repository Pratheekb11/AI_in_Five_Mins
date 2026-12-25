"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { BillBars } from "@/components/machines/BillBars";
import { CountBars } from "@/components/machines/CountBars";
import { PlaceLines } from "@/components/machines/PlaceLines";
import {
  correctChoice,
  fmt,
  MISSIONS,
  newScene,
  nextMission,
  optionsOf,
  type PackScene,
  PASSAGES,
  pctOf,
  pick,
  pickedRight,
  pointsOf,
  type WindowView,
} from "@/lib/game/packTheWindow";
import { useStage } from "@/components/lesson/stage";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * Pack the Window. Four decisions an engineer makes about a prompt: in what
 * layout the facts go in, where the wanted one stands, whether to ask first as
 * well as last, and what a long chat sends. Each is committed first; then the
 * real counts and answers come up.
 */

const SMALL = "text-ink-soft text-[0.75rem] leading-snug";

function LayoutReveal({ v }: { v: WindowView }) {
  return (
    <div className="space-y-1">
      <CountBars
        title="tokens; upright line: 4 characters a token"
        rows={v.layouts.map((l) => ({ name: l.name, value: l.tokens, show: fmt(l.tokens), mark: l.guess }))}
        label={`Tokens for the same ${v.rows} penguins. ${v.layouts.map((l) => `${l.name}: ${fmt(l.tokens)}, where four characters a token would have said ${fmt(l.guess)}`).join("; ")}.`}
      />
      <p className={SMALL}>
        Counted with Qwen2.5&rsquo;s tokenizer, the part that cuts text into tokens. With Mistral 7B&rsquo;s it is {v.laid.mistral.toFixed(1)} times the CSV, with GPT-4o&rsquo;s {v.laid.o200k.toFixed(1)}. The usual guess, four characters a token, falls far short for this table.
      </p>
    </div>
  );
}

const say = (points: [number, number][]) => points.map(([, y]) => pctOf(y)).join(", ");

function PlaceReveal({ v }: { v: WindowView }) {
  const { after, both, n, big, bigN, range, tokens } = v.list;
  return (
    <div className="space-y-1">
      <PlaceLines
        title="values found"
        lines={[
          { name: "asked after", tone: "blue", points: after.points },
          { name: "and before", tone: "pink", points: both.points },
        ]}
        label={`Values found by the place of the key, first to last. Asked after the list: ${say(after.points)}. Asked before it as well: ${say(both.points)}.`}
      />
      <p className={SMALL}>
        Qwen2.5-0.5B, {n} lists of {fmt(tokens)} tokens. In other settings its middle ran from {pctOf(range[0])} to {pctOf(range[1])}, and stayed the lowest of the three. Qwen2.5-1.5B, {bigN} lists: {pctOf(big[0])}, {pctOf(big[1])}, {pctOf(big[2])}.
      </p>
    </div>
  );
}

function FirstReveal({ v }: { v: WindowView }) {
  const { after, both, n, tries } = v.docs;
  return (
    <div className="space-y-1">
      <PlaceLines
        title="right answers"
        lines={[
          { name: "asked after", tone: "blue", points: after.points },
          { name: "and before", tone: "pink", points: both.points },
        ]}
        label={`Right answers by the place of the passage that holds the answer, first to last. Asked after ${PASSAGES} passages: ${say(after.points)}. Asked before them as well: ${say(both.points)}.`}
      />
      <p className={SMALL}>
        Qwen2.5-0.5B, {n} questions. No gain in the middle in any of {tries.length} checks. But the fall is clear only at our settings: with another common one (a repetition penalty), or on Qwen2.5-1.5B, it could be luck.
      </p>
    </div>
  );
}

function BillReveal({ v }: { v: WindowView }) {
  const { bars, window, full, cut, asked } = v.chat;
  return (
    <div className="space-y-1">
      <BillBars
        title="tokens sent, call by call; pink: the new message"
        bars={bars}
        limit={{ at: window, name: `a window of ${fmt(window)}` }}
        label={`Tokens sent at each of ${bars.length} turns: ${bars.map((b) => fmt(b.sent)).join(", ")}.`}
      />
      <p className={SMALL}>
        Then {asked} questions on facts from turn 1. With the whole chat, {full} of {asked} answers were right. Cut to {fmt(window)} tokens, oldest messages first, {cut}.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ verdict -- */

function verdict(v: WindowView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  switch (MISSIONS[mission].id) {
    case "layout":
      return `${lead} ${v.laid.qwen.toFixed(1)} times. JSON writes every column’s name again in every row.`;
    case "place":
      return `${lead} in the middle it found ${pctOf(v.list.ends.middle)}, first ${pctOf(v.list.ends.first)}, last ${pctOf(v.list.ends.last)}.`;
    case "first":
      return `${lead} it did not help. Right answers fell from ${pctOf(v.docs.ends[0])} to ${pctOf(v.docs.ends[1])}.`;
    case "bill":
      return `${lead} ${fmt(v.chat.bill.sent)} tokens, ${(v.chat.bill.sent / v.chat.bill.said).toFixed(1)} times. The model keeps nothing between calls, so each one sends the whole chat.`;
  }
}

function Reveal({ v, mission, picked, live }: { v: WindowView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "layout" ? <LayoutReveal v={v} /> : id === "place" ? <PlaceReveal v={v} /> : id === "first" ? <FirstReveal v={v} /> : <BillReveal v={v} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function PackTheWindow({ view: v }: { view: WindowView }) {
  const [scene, setScene] = useState<PackScene>(() => newScene());
  const [started, setStarted] = useState(false);
  const revealRef = useRef<HTMLDivElement>(null);
  const goalRef = useRef<HTMLParagraphElement>(null);
  const overRef = useRef<HTMLParagraphElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();

  /* "Now you pack" goes away with the reel, and the keyboard would start again at the top of the page. So arriving here moves the focus to the game. The stage mounts a beat afresh at every step, so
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
  const options = optionsOf(mi);
  const last = mi + 1 >= MISSIONS.length;

  return (
    <div ref={rootRef} tabIndex={-1} aria-label="Pack the Window" role="group" className="outline-none">
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="pack-the-window"
      name="Pack the Window"
      instruction="All a model knows of your task must fit into one window, on every call. In what form do the facts go in, at which place, and what does it add up to? Four calls."
      howToPlay={{
        goal: "Make four calls about what goes into the prompt.",
        steps: [
          "Each mission is one decision. Commit, then see what real models did.",
          "A prompt is all the text you send. A token is a word or a piece of one.",
          "A passage is a short piece of an article. Only one of them holds the answer.",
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
          {pointsOf(scene) / 100} of {MISSIONS.length} right. A checklist for your own prompts is on the next screen.
        </p>
      }
      footer={<>Counted and answered by small models on one computer. The passages and questions are Liu and others’ own, from 2023.</>}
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
                {options.map((label, i) => (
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
