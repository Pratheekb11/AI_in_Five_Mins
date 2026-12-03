"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  chanceOf,
  chanceOfSetting,
  hint,
  MISSIONS,
  newScene,
  nextMission,
  type PaceScene,
  type ScheduleData,
  set,
  type Setting,
  settingOf,
  stopLabel,
  stopsOf,
} from "@/lib/game/setThePace";

/**
 * Set the Pace. One slider per mission; every stop is a real setting of
 * chapter 1's model, trained three times, scored on pages it never trained on.
 */

const fmt = (n: number) => n.toLocaleString("en-GB");
/** The bars' full width, in percent chance. The best run reaches about 18. */
const SCALE = 25;

function Bar({ label, value, ink, blind }: { label: string; value: number; ink: "teal" | "pink" | "blue"; blind: number }) {
  const bg = { teal: "bg-teal", pink: "bg-pink", blue: "bg-blue" }[ink];
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[0.875rem]">
        <span className="min-w-0">{label}</span>
        <span className="data shrink-0 font-bold tabular-nums">{value.toFixed(1)}%</span>
      </div>
      <div className="bg-paper-sunk border-ink/15 relative mt-0.5 h-3 rounded-[2px] border">
        <motion.span
          className={`block h-full ${bg}`}
          animate={{ width: `${Math.min(100, (100 * value) / SCALE)}%` }}
          transition={{ type: "spring", stiffness: 300, damping: 32 }}
        />
        <span
          aria-hidden
          className="border-ink/60 absolute top-[-3px] bottom-[-3px] border-l border-dashed"
          style={{ left: `${(100 * blind) / SCALE}%` }}
        />
      </div>
    </div>
  );
}

/** The nudge size across the run, start to finish: the thing the decay slider sets. */
function ScheduleLine({ s }: { s: Setting }) {
  const W = 200;
  const H = 44;
  const floor = s.floor ?? 1;
  const pts = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    const share = s.floor === null ? 1 : floor + ((1 - floor) * (1 + Math.cos(Math.PI * t))) / 2;
    return `${i ? "L" : "M"}${(t * W).toFixed(1)},${(4 + (1 - share) * (H - 8)).toFixed(1)}`;
  }).join(" ");
  return (
    <figure className="mt-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-11 w-full" preserveAspectRatio="none" aria-hidden>
        <line x1={0} y1={H - 4} x2={W} y2={H - 4} className="stroke-ink/25" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <motion.path
          animate={{ d: pts }}
          transition={{ type: "spring", stiffness: 200, damping: 28 }}
          fill="none"
          className="stroke-blue"
          strokeWidth={2.5}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <figcaption className="text-ink-faint flex justify-between text-[0.75rem]">
        <span>nudge size at step 1</span>
        <span>last step</span>
      </figcaption>
    </figure>
  );
}

export function SetThePace({ data }: { data: ScheduleData }) {
  const [scene, setScene] = useState<PaceScene>(() => newScene());
  const [started, setStarted] = useState(false);

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const move = useCallback((v: number) => setScene((s) => set(data, s, v)), [data]);
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const stops = stopsOf(data, mi);
  const s = stops[scene.value];
  const ref = settingOf(data, m.reference);
  const touched = scene.tries > 0;
  const blind = chanceOf(data.blind);
  const { batch, big, steps } = data.model;

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="set-the-pace"
      name="Set the Pace"
      instruction="Real training runs. Only the size of the nudges changes. Drag the slider and watch the score."
      howToPlay={{
        goal: "Three missions about how big each training nudge should be.",
        steps: [
          "Each mission gives you one slider.",
          "Every stop is a real setting, trained three times in this site's build.",
          "Do what the mission asks.",
        ],
        controls: "Drag or tap the slider.",
        scoring: "100 points a mission.",
      }}
      phase={!started ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={scene.done ? MISSIONS.length * 100 : scene.mission * 100}
      mood={!touched ? "think" : scene.passed ? "cheer" : "think"}
      readouts={[{ label: "Mission", value: `${mi + 1}/${MISSIONS.length}`, accent: true }]}
      again={
        <div className="max-w-md text-left">
          <p className="display-md mb-3">What you found</p>
          <ul className="space-y-2 text-[0.9375rem] leading-snug">
            {MISSIONS.map((x) => (
              <li key={x.id}>{x.rule}</li>
            ))}
          </ul>
        </div>
      }
      footer={
        <>
          Chapter 1&rsquo;s model on {data.corpus.title}. Every setting trained from {data.model.seeds} seeds;
          the score is their average at the last step, on {fmt(data.model.evalPositions)} letters of a
          block it never trains on.
        </>
      }
    >
      <div className="space-y-3 p-3 sm:p-5 md:p-6">
        <div className="flex items-baseline gap-2">
          <span className="label text-ink-faint shrink-0">
            {mi + 1} of {MISSIONS.length}
          </span>
          <motion.p
            key={m.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="font-display text-[1.125rem] leading-tight font-bold sm:text-[1.375rem]"
          >
            {m.goal}
          </motion.p>
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-5">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="pace" className="text-[0.9375rem] font-semibold">
                {m.knob}
              </label>
              <output htmlFor="pace" className="text-blue-text shrink-0 font-bold">
                {stopLabel(mi, s)}
              </output>
            </div>
            <input
              id="pace"
              type="range"
              min={0}
              max={stops.length - 1}
              step={1}
              value={scene.value}
              onChange={(e) => move(Number(e.target.value))}
              className="accent-blue h-2 w-full"
            />
            <div className="text-ink-faint flex justify-between gap-2 text-[0.75rem]">
              <span>{stopLabel(mi, stops[0])}</span>
              <span className="text-right">{stopLabel(mi, stops[stops.length - 1])}</span>
            </div>
            {m.id === "decay" ? <ScheduleLine s={s} /> : null}
            <p className="text-ink-soft mt-2 text-[0.8125rem] leading-snug">
              {m.id === "batch"
                ? `The batch is how many letters it reads before each nudge; their blames are averaged into one. ${big} a step for ${fmt(s.steps)} steps reads as many letters as ${batch} a step for ${fmt(steps)}. 0.1 was chapter 1's "medium+".`
                : m.id === "adam"
                  ? "Adam, the optimiser most teams start with, divides each knob's push by how big its pushes have recently been, so every knob moves about one learning rate a step. Each stop is about three times the one before."
                  : "Adam again. The nudge size starts at 0.01 and falls along a smooth curve to the share you pick."}
            </p>
          </div>
          <div className="space-y-2">
            <p className="text-ink-soft text-[0.8125rem] leading-snug">
              Its typical bet on the real next letter, on pages it never trained on:
            </p>
            <Bar label="Your run" value={chanceOfSetting(s)} ink={scene.passed ? "teal" : "pink"} blind={blind} />
            <Bar label={m.referenceLabel} value={chanceOfSetting(ref)} ink="blue" blind={blind} />
            <p className="text-ink-faint text-[0.75rem] leading-snug">
              Dashed line: guessing every letter blind, {blind.toFixed(1)}%.
            </p>
          </div>
        </div>

        <div className="min-h-[4.5rem]" aria-live="polite">
          {!touched ? (
            <p className="text-ink-soft text-[0.9375rem]">Drag the slider.</p>
          ) : scene.passed ? (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4"
            >
              <p className="text-teal-text text-[0.9375rem] leading-snug font-semibold">Done. {m.rule}</p>
              <button
                type="button"
                onClick={onward}
                className="plate misreg btn-primary font-display shrink-0 self-start px-5 py-2 font-bold sm:self-auto"
              >
                {mi + 1 >= MISSIONS.length ? "See what you found" : "Next mission"}
              </button>
            </motion.div>
          ) : (
            <p className="text-[0.9375rem] leading-snug">{hint(data, mi, scene.value)}</p>
          )}
        </div>
      </div>
    </GameShell>
  );
}
