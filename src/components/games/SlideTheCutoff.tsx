"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { WORKING_LINES } from "@/lib/nimoReactions";
import type { LossData } from "@/lib/game/costOfSure";
import {
  type CutScene,
  hint,
  MISSIONS,
  newScene,
  nextMission,
  type Reading,
  readingOf,
  set,
} from "@/lib/game/slideCutoff";

/**
 * Slide the Cut-off. One slider per mission; every stop is a real spam filter
 * measured on the same 1,115 texts it never saw.
 */

const pct = (cut: number) => `${Math.round(cut * 1000) / 10}% sure`;

function Bar({ label, value, max, text, ink }: { label: string; value: number; max: number; text: string; ink: "teal" | "pink" | "blue" }) {
  const bg = { teal: "bg-teal", pink: "bg-pink", blue: "bg-blue" }[ink];
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[0.875rem]">
        <span>{label}</span>
        <span className="data font-bold tabular-nums">{text}</span>
      </div>
      <div className="bg-paper-sunk border-ink/15 mt-0.5 h-3 rounded-[2px] border">
        <motion.span
          className={`block h-full ${bg}`}
          animate={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }}
          transition={{ type: "spring", stiffness: 300, damping: 32 }}
        />
      </div>
    </div>
  );
}

function CutReadout({ r, spam }: { r: Reading; spam: number }) {
  return (
    <div className="space-y-2">
      <Bar label="Spam caught" value={r.caught} max={spam} text={`${r.caught} of ${spam}`} ink="teal" />
      <Bar
        label="Real texts binned"
        value={r.falseAlarms}
        max={10}
        text={String(r.falseAlarms)}
        ink={r.falseAlarms > 0 ? "pink" : "teal"}
      />
      <p className="text-[0.875rem]">
        Accuracy score: <span className="data font-bold">{r.accuracy}%</span>
      </p>
    </div>
  );
}

function FilterReadout({ r, worstLoss, showLoss }: { r: Reading; worstLoss: number; showLoss: boolean }) {
  return (
    <div className="space-y-2">
      <p className="text-[0.875rem]">
        Right answers:{" "}
        <span className="font-display text-2xl font-bold tabular-nums">{r.accuracy}%</span>
      </p>
      {showLoss ? (
        <>
          <Bar label="Loss (lower is better)" value={r.loss!} max={worstLoss} text={String(r.loss)} ink="pink" />
          <p className="text-[0.875rem]">
            Wrong while over 99% sure: <span className="data font-bold">{r.sureWrong}</span>
          </p>
        </>
      ) : null}
    </div>
  );
}

export function SlideTheCutoff({ data }: { data: LossData }) {
  const [scene, setScene] = useState<CutScene>(() => newScene());
  const [started, setStarted] = useState(false);

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const move = useCallback((v: number) => setScene((s) => set(data, s, v)), [data]);
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const stops = m.stops(data);
  const r = readingOf(data, mi, scene.value);
  const touched = scene.tries > 0;
  const isCut = r.cut !== undefined;
  const label = (x: Reading) => (x.cut !== undefined ? pct(x.cut) : x.label);
  const worstLoss = Math.max(...data.models.map((x) => x.loss));

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="slide-the-cutoff"
      name="Slide the Cut-off"
      instruction="Real spam filters on texts they never saw. Drag the slider and watch what changes."
      howToPlay={{
        goal: "Four missions about what a score can hide.",
        steps: [
          "Each mission gives you one slider.",
          "Every stop is a real filter, tested on texts it never saw.",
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
          Four real SMS spam filters trained in this site&rsquo;s build, each tested
          on the same {data.split.test.toLocaleString("en-GB")} held-back texts, {data.split.testSpam} of
          them spam. Loss is the average log loss over all of them.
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
              <label htmlFor="cutoff" className="text-[0.9375rem] font-semibold">
                {m.knob}
              </label>
              <output htmlFor="cutoff" className="text-blue-text shrink-0 font-bold">
                {label(r)}
              </output>
            </div>
            <input
              id="cutoff"
              type="range"
              min={0}
              max={stops.length - 1}
              step={1}
              value={scene.value}
              disabled={scene.passed}
              onChange={(e) => move(Number(e.target.value))}
              className="accent-blue h-2 w-full"
            />
            <div className="text-ink-faint flex justify-between text-[0.75rem]">
              <span>{label(stops[0])}</span>
              <span>{label(stops[stops.length - 1])}</span>
            </div>
            {isCut ? (
              <p className="text-ink-soft mt-2 text-[0.8125rem] leading-snug">
                The filter gives every text a chance of being spam. You choose how sure
                it must be before the text goes in the bin.
              </p>
            ) : m.id === "loss" ? (
              <p className="text-ink-soft mt-2 text-[0.8125rem] leading-snug">
                Loss is a charge on every text: tiny when the filter is sure and right,
                huge when it is sure and wrong.
              </p>
            ) : null}
          </div>
          {isCut ? (
            <CutReadout r={r} spam={data.split.testSpam} />
          ) : (
            <FilterReadout r={r} worstLoss={worstLoss} showLoss={m.id === "loss"} />
          )}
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
