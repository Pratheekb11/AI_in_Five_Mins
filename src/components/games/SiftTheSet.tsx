"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { DotGaps } from "@/components/machines/DotGaps";
import { PassLines } from "@/components/machines/PassLines";
import { SeedDots } from "@/components/machines/SeedDots";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  correctChoice,
  GOOD,
  GOOD_TOO,
  MISSIONS,
  newScene,
  nextMission,
  optionsOf,
  pick,
  pickedRight,
  pointsOf,
  type SiftScene,
  type SiftView,
  two,
} from "@/lib/game/siftTheSet";

/**
 * Sift the Set. Four decisions about the rows behind a fine-tune: what many
 * copies of a few rows do, what a chat model does behind a wrong prompt, what a
 * held-out set with copies in it says, and what relatives do to a score. Each is committed first;
 * then the real runs answer.
 */

const SMALL = "text-ink-soft text-[0.75rem] leading-snug";
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const plus = (x: number) => (Number(Math.abs(x).toFixed(2)) === 0 ? "0.00" : `${x < 0 ? "−" : "+"}${two(Math.abs(x))}`);
type Gap = { mean: number; lo: number; hi: number; real: boolean };
const say = (name: string, g: Gap) => `${name} ${plus(g.mean)} (95% interval ${plus(g.lo)} to ${plus(g.hi)}, ${g.real ? "clear" : "could be luck"})`;

function CopiesReveal({ v }: { v: SiftView }) {
  const rows = [
    ...v.doses.map((g) => ({ ...g, name: `${GOOD} rows, +${g.times}` })),
    { ...v.small, name: `${GOOD_TOO} rows, +10` },
    { ...v.qwen, name: "Qwen, 100, +10" },
  ];
  return (
    <div className="space-y-1">
      <DotGaps rows={rows} sides={["better", "worse"]} label={`Change in loss on unseen rows when a tenth of the good rows is saved more times. ${rows.map((r) => say(r.name, r)).join("; ")}.`} />
      <p className={SMALL}>
        Change in loss when a tenth of the good rows is saved 1, 3 or 10 more times. {v.seeds} seeds; Qwen2.5-0.5B, 3. Lines: 95% intervals. Hollow: could be luck.
      </p>
    </div>
  );
}

function ShapeReveal({ v }: { v: SiftView }) {
  const of = v.empty.asked / v.seeds;
  const e = v.empty.each;
  const rows = [
    { name: "as in training", each: e.same },
    { name: "last break lost", each: e.newline },
    { name: "User:, Assistant:", each: e.tight },
    { name: "· and a space", each: e.markers },
  ];
  return (
    <div className="space-y-1">
      <SeedDots rows={rows} of={of} ends={["none empty", `all ${of}`]} label={`DistilGPT-2 tuned on 400 rows: empty answers, of ${of}, for each of ${v.seeds} seeds. ${rows.map((r) => `${r.name}: ${r.each.join(", ")}`).join("; ")}. The last ends in a space.`} />
      <p className={SMALL}>
        DistilGPT-2, tuned by us, forgives less. Empty answers, of {of} per seed (a ring); the total at the right. With its last break lost, {Math.max(...e.newline)} of the {sum(e.newline)} came from one seed. With other markers, a space at the end made nearly all the difference.
      </p>
    </div>
  );
}

function StopReveal({ v }: { v: SiftView }) {
  const { honest, mixed, stop, lie, last, moved, runs } = v.leak;
  const at = (l: [number, number][], p: number) => l.find((x) => x[0] === p)![1];
  return (
    <div className="space-y-1">
      <PassLines
        title="loss (lower is better); ring: lowest"
        height={140}
        lines={[
          { name: "unseen rows", tone: "blue", points: honest },
          { name: "half copies", tone: "pink", points: mixed },
        ]}
        label={`Loss after each number of passes. Unseen rows: ${honest.map(([p, l]) => `${p}: ${two(l)}`).join(", ")}. A held-out set half of which are copies: ${mixed.map(([p, l]) => `${p}: ${two(l)}`).join(", ")}.`}
      />
      <p className={SMALL}>
        Mean of {v.seeds} seeds; pass {last} was the last we scored. There the set reports {two(at(mixed, lie))}, but unseen rows score {two(at(honest, lie))}, against {two(at(honest, stop))} at pass {stop}. With only 5 to 15% copies the stop moved in {moved} runs of {runs}, at no cost.
      </p>
    </div>
  );
}

function SplitReveal({ v }: { v: SiftView }) {
  const flip = (g: Gap) => ({ mean: -g.mean + 0, lo: -g.hi, hi: -g.lo, real: g.real });
  const rows = [
    { name: "had a relative", ...flip(v.split.related) },
    { name: "· one puzzle", ...flip(v.split.puzzle) },
    { name: "· the others", ...flip(v.split.unpuzzled) },
    { name: "had none", ...flip(v.split.rest) },
    { name: `all ${v.split.held}`, ...flip(v.split.all) },
  ];
  return (
    <div className="space-y-1">
      <DotGaps rows={rows} sides={["lower", "higher"]} label={`Change in loss on the held-out rows once relatives are kept out of training. ${rows.map((r) => say(r.name, r)).join("; ")}.`} />
      <p className={SMALL}>
        Change in loss, {v.seeds} splits. One puzzle, there {v.split.again} times in other words, moved most. The average over all {v.split.held} hardly shows it.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ verdict -- */

function verdict(v: SiftView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  switch (MISSIONS[mission].id) {
    case "copies":
      return `${lead} it is higher by ${two(v.doses.find((g) => g.times === 10)!.mean)}. A row that is there eleven times pulls eleven times as hard.`;
    case "shape":
      return `${lead} ${v.chat.broke} of ${v.chat.asked} wrote the break first, then answered. You would hardly see that the prompt is wrong.`;
    case "stop":
      return `${lead} it says pass ${v.leak.lie}, not ${v.leak.stop}.`;
    case "split":
      return `${lead} it rises by ${two(-v.split.related.mean)}. The relatives had shown the model how such answers go.`;
  }
}

function Reveal({ v, mission, picked, live }: { v: SiftView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "copies" ? <CopiesReveal v={v} /> : id === "stop" ? <StopReveal v={v} /> : id === "shape" ? <ShapeReveal v={v} /> : <SplitReveal v={v} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function SiftTheSet({ view: v }: { view: SiftView }) {
  const [scene, setScene] = useState<SiftScene>(() => newScene());
  const [started, setStarted] = useState(false);
  const revealRef = useRef<HTMLDivElement>(null);
  const goalRef = useRef<HTMLParagraphElement>(null);
  const overRef = useRef<HTMLParagraphElement>(null);
  const still = useReducedMotion();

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
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="sift-the-set"
      name="Sift the Set"
      instruction="You have rows to tune a model on: to train it a little further. Which do you keep, which do you hold back, and in what shape do you feed them? Four calls."
      howToPlay={{
        goal: "Make four calls about the data for a fine-tune.",
        steps: [
          "Each mission is one decision. Commit, then see what real training runs did.",
          "A row is a question and an answer. A pass is once through all the training rows.",
          "Loss is how surprised a model is by the next piece of real text. Lower is better.",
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
          {pointsOf(scene) / 100} of {MISSIONS.length} right. A checklist for your own data is on the next screen.
        </p>
      }
      footer={<>DistilGPT-2, a small model, tuned on short question-and-answer rows from Dolly 15k. Loss is how surprised it is by the right answers.</>}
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
  );
}
