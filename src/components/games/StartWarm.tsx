"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { TwoBooksChart } from "@/components/machines/TwoBooksChart";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  correctChoice,
  fmt,
  MISSIONS,
  newScene,
  nextMission,
  optionsOf,
  pct,
  pick,
  pickedRight,
  pointsOf,
  SMALL,
  two,
  type WarmScene,
  type WarmView,
} from "@/lib/game/startWarm";

/**
 * Start Warm. Four decisions in one fine-tune: is there enough text to start
 * from nothing, how long to run, what to check before shipping, and which
 * change keeps the old skill. Each is committed first; then the real runs,
 * averaged over the seeds, are drawn.
 */

type Dot = { v: number; hollow?: boolean };
/** Losses as dots on one line per row. Lower is better, so better is further left. */
function Dots({
  rows,
  range,
  mark,
  label,
}: {
  rows: { label: string; dots: Dot[]; text: string; strong?: boolean }[];
  range: [number, number];
  mark?: { v: number; text: string };
  label: string;
}) {
  const still = useReducedMotion();
  const [lo, hi] = range;
  const at = (v: number) => `${(100 * (v - lo)) / (hi - lo)}%`;
  return (
    <figure>
      <figcaption className="sr-only">
        {label} {rows.map((r) => `${r.label}: ${r.text}.`).join(" ")}
      </figcaption>
      <div aria-hidden="true" className="space-y-1">
        {mark ? (
          <div className="grid grid-cols-[5.25rem_1fr_6.5rem] gap-2 text-[0.75rem]">
            <span />
            <span className="relative h-4">
              <span className="text-ink-soft absolute -translate-x-1/2 whitespace-nowrap" style={{ left: at(mark.v) }}>
                {mark.text}
              </span>
            </span>
            <span />
          </div>
        ) : null}
        {rows.map((r) => (
          <div key={r.label} className="grid grid-cols-[5.25rem_1fr_6.5rem] items-center gap-2 text-[0.75rem]">
            <span className={`leading-tight ${r.strong ? "font-bold" : ""}`}>{r.label}</span>
            <span className="border-ink/20 relative h-5 border-x">
              <span className="border-ink/25 absolute inset-x-0 top-1/2 border-t" />
              {mark ? <span className="border-ink/60 absolute -top-0.5 -bottom-0.5 border-l border-dashed" style={{ left: at(mark.v) }} /> : null}
              {r.dots.map((x, i) => (
                <motion.span
                  key={i}
                  initial={still ? false : { left: "100%", opacity: 0 }}
                  animate={{ left: at(x.v), opacity: 1 }}
                  transition={{ type: "spring", stiffness: 160, damping: 24 }}
                  className={`absolute top-1/2 -mt-[5px] -ml-[5px] h-2.5 w-2.5 rounded-full border-2 ${x.hollow ? "border-pink bg-paper-raised" : "border-blue bg-blue"}`}
                />
              ))}
            </span>
            <span className="data text-right whitespace-nowrap">{r.text}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

const Key = ({ hollow, children }: { hollow?: boolean; children: string }) => (
  <span className="inline-flex items-center gap-1">
    <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 rounded-full border-2 ${hollow ? "border-pink bg-paper-raised" : "border-blue bg-blue"}`} />
    {children}
  </span>
);

function PagesReveal({ v }: { v: WarmView }) {
  return (
    <div className="space-y-1.5">
      <Dots
        label="Loss on recipes neither model trained on, lower is better: from nothing, then fine-tuned from Alice."
        range={[1.5, 2.65]}
        mark={{ v: v.untouched, text: "Alice model as it was" }}
        rows={v.race.map((r, i) => ({
          label: r.label,
          strong: i === correctChoice(v, 0),
          dots: [{ v: r.cold, hollow: true }, { v: r.warm }],
          text: `${two(r.cold)} · ${two(r.warm)}`,
        }))}
      />
      <p className="text-ink-soft flex flex-wrap gap-x-3 text-[0.75rem] leading-snug">
        <Key hollow>trained from nothing</Key>
        <Key>tuned from the Alice model</Key>
      </p>
      <p className="text-ink-soft text-[0.75rem] leading-snug">Left is better. Each at the rate and step (up to {fmt(v.steps)}) that did best on other unseen recipes. Average of {v.seeds} runs.</p>
    </div>
  );
}

function LongReveal({ v }: { v: WarmView }) {
  const s = v.small;
  const lo = Math.min(...s.stopSteps);
  const hi = Math.max(...s.stopSteps);
  const mid = [...s.stopSteps].sort((a, b) => a - b)[Math.floor(s.stopSteps.length / 2)];
  return (
    <div className="space-y-1">
      <TwoBooksChart
        label={`Training on ${SMALL} pages. At rate ${v.rate}, loss on unseen recipes is ${two(v.untouched)} at the start, about ${two(s.stopNew)} at its best and ${two(s.endNew)} at step ${fmt(v.steps)}, while loss on the pages it practises falls to ${two(s.practiceEnd)}. At rate ${v.slowRate}, unseen recipes end at ${two(s.gentleEnd)}.`}
        title="loss on recipes, lower is better"
        steps={v.steps}
        range={[0.25, 3.2]}
        height={122}
        stop={{ step: mid, text: "stop here" }}
        lines={[
          { id: "n", book: "new", name: "unseen", points: v.lines.small.new, draw: true },
          { id: "g", book: "new", name: `rate ${v.slowRate}`, points: v.lines.small.gentle, faint: true, draw: true },
          { id: "p", book: "new", name: "practised", points: v.lines.small.practice, faint: true, draw: true },
        ]}
      />
      <p className="text-ink-soft text-[0.75rem] leading-snug">
        Best step, chosen on a second set of unseen recipes: {lo === hi ? fmt(lo) : `${fmt(lo)} to ${fmt(hi)}, by run`}, scoring {two(s.stopNew)}. Mission 1&rsquo;s{" "}
        {two(v.race.find((r) => r.pages === SMALL)!.warm)} was the best at rate {v.race.find((r) => r.pages === SMALL)!.warmRate}.
      </p>
    </div>
  );
}

function ForgetReveal({ v }: { v: WarmView }) {
  return (
    <div className="space-y-1">
      <TwoBooksChart
        label={`Training on all the recipes. Loss on unseen recipes falls from ${two(v.untouched)} to ${two(v.lines.warm.new.at(-1)![1])}. Loss on unseen Alice rises from ${two(v.aliceStart)} to ${two(v.lines.warm.old.at(-1)![1])}. The same model trained only on the recipes ends at ${two(v.lost.never)}, which counts as 100% gone.`}
        steps={v.steps}
        range={[1.5, 3.6]}
        height={122}
        lines={[
          { id: "n", book: "new", name: "recipes", points: v.lines.warm.new, draw: true },
          { id: "o", book: "old", name: "Alice", points: v.lines.warm.old, draw: true },
          { id: "c", book: "old", name: "all gone", points: v.lines.cold.old, faint: true, draw: true },
        ]}
      />
      <p className="text-ink-soft text-[0.75rem] leading-snug">
        Thin line: the same model trained only on these recipes. From {two(v.aliceStart)} towards its {two(v.lost.never)}, the tuned one went {pct(v.lost.mean)} of the way.
        The share changes with the rate: the maths on the next screen has it.
      </p>
    </div>
  );
}

const wayName = (v: WarmView, id: "same" | "slow" | "mix") => ({ same: "no change", slow: `smaller rate, ${v.slowRate}`, mix: "¼ Alice" })[id];

function FixReveal({ v }: { v: WarmView }) {
  return (
    <div className="space-y-1.5">
      <p className="text-ink-faint text-[0.75rem] leading-tight">Alice loss when recipes reach {two(v.reach.level)} · steps it took</p>
      <Dots
        label={`Loss on unseen Alice at the moment recipes reach ${two(v.reach.level)}, and the steps that took.`}
        range={[1.6, 2.5]}
        mark={{ v: v.aliceStart, text: "at the start" }}
        rows={v.reach.ways.map((w) => ({
          label: wayName(v, w.id),
          strong: w.id === v.reach.best,
          dots: [{ v: w.old }],
          text: `${two(w.old)} · ${fmt(Math.round(w.steps / 100) * 100)}`,
        }))}
      />
      <p className="text-ink-soft text-[0.75rem] leading-snug">
        Left is better. Average of {v.seeds} runs, each stopped by the reported recipes, not the second set: fair for comparing, no way to pick one to ship.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ verdict -- */

function verdict(v: WarmView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  switch (MISSIONS[mission].id) {
    case "pages": {
      const i = correctChoice(v, mission);
      const r = v.race[i];
      return `${lead} ${r.label}. ${i > 0 ? `With ${v.race[i - 1].label} the new model gets to ${two(v.race[i - 1].cold)}, ${v.race[i - 1].beats.real ? "short of it" : "about a tie"}.` : ""}`;
    }
    case "long":
      return `${lead} it went from ${two(v.untouched)} to ${two(v.small.endNew)}, memorising the ${SMALL} pages. At rate ${v.slowRate}, the same ${v.small.passes} passes did no harm.`;
    case "forget":
      return `${lead} ${pct(v.lost.mean)} (${pct(v.lost.min)} to ${pct(v.lost.max)} across the ${v.seeds} runs).`;
    case "fix": {
      const w = Object.fromEntries(v.reach.ways.map((x) => [x.id, x.steps]));
      return `${lead} mixing in old text kept the most. The smaller rate came next, in ${(w.slow / w.mix).toFixed(1)} times the steps of the mixed run.`;
    }
  }
}

function Reveal({ v, mission, picked, live }: { v: WarmView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(v, mission)[picked]}</strong>
      </p>
      {id === "pages" ? <PagesReveal v={v} /> : id === "long" ? <LongReveal v={v} /> : id === "forget" ? <ForgetReveal v={v} /> : <FixReveal v={v} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule(v)}</span>
      </p>
    </motion.div>
  );
}

export function StartWarm({ view: v }: { view: WarmView }) {
  const [scene, setScene] = useState<WarmScene>(() => newScene());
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
  const options = optionsOf(v, mi);
  const last = mi + 1 >= MISSIONS.length;

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="start-warm"
      name="Start Warm"
      instruction="Take a model that writes like Alice in Wonderland and teach it recipes. Four decisions; the real runs answer each."
      howToPlay={{
        goal: "Make four calls in a real fine-tune.",
        steps: [
          "Each mission is one decision in a fine-tune. Commit, then see what the real runs did.",
          "Loss is how surprised the model is by the next letter. Lower is better. Every score is on pages it never trained on.",
          `Every number is the average of ${v.seeds} real training runs, each from its own random start (a seed).`,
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
          {pointsOf(scene) / 100} of {MISSIONS.length} right. The pre-flight checklist for a fine-tune of your own is on the next screen.
        </p>
      }
      footer={
        <>
          Chapter 1&rsquo;s model ({fmt(v.params)} weights), trained on {v.books.old}, then for {fmt(v.steps)} steps on {v.books.new} ({v.books.author}) at a
          learning rate of {v.rate}, unless it says otherwise. A page is {fmt(v.page)} characters.
        </>
      }
    >
      {/* One live region for the whole game, always there and never inside the inert board; only its text changes, so a screen reader announces each verdict and the result. */}
      <p role="status" aria-live="polite" className="sr-only">
        {scene.done ? `Finished: ${pointsOf(scene) / 100} of ${MISSIONS.length} right.` : scene.picked !== null ? `${verdict(v, mi, scene.picked)} ${m.rule(v)}` : ""}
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
              <div className={`grid gap-2 ${options.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "sm:grid-cols-3"}`}>
                {options.map((label, i) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => choose(i)}
                    className="plate tap border-ink/30 hover:bg-blue-wash px-3 py-2 text-left text-[0.9375rem] leading-snug font-semibold"
                  >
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
