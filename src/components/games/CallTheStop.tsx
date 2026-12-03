"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  hint,
  MISSIONS,
  newScene,
  nextMission,
  type Part,
  type Reading,
  set,
  type StopData,
  type StopScene,
  stopsOf,
} from "@/lib/game/callTheStop";

/**
 * Call the Stop. One slider per mission: the training step of a real run, how
 * much text a real run had, or which real test texts a filter is scored on.
 */

const fmt = (n: number) => n.toLocaleString("en-GB");

function Bar({ label, value, ink }: { label: string; value: number; ink: "teal" | "pink" | "blue" }) {
  const bg = { teal: "bg-teal", pink: "bg-pink", blue: "bg-blue" }[ink];
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[0.875rem]">
        <span>{label}</span>
        <span className="data font-bold tabular-nums">{value.toFixed(1)}%</span>
      </div>
      <div className="bg-paper-sunk border-ink/15 mt-0.5 h-3 rounded-[2px] border">
        <motion.span
          className={`block h-full ${bg}`}
          animate={{ width: `${Math.min(100, value)}%` }}
          transition={{ type: "spring", stiffness: 300, damping: 32 }}
        />
      </div>
    </div>
  );
}

function RunReadout({ r, showBest }: { r: Extract<Reading, { kind: "run" }>; showBest: boolean }) {
  return (
    <div className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        Its typical bet on the real next letter, on:
      </p>
      <Bar label="Pages it practised on" value={r.practice} ink="blue" />
      <Bar label="Pages held back" value={r.heldOut} ink={showBest ? "teal" : "pink"} />
      {showBest ? (
        <p className="text-[0.8125rem] leading-snug">
          Its best on held-back pages: <span className="data font-bold">{r.best.heldOut.toFixed(1)}%</span>, at step{" "}
          {fmt(r.best.step)}.
        </p>
      ) : null}
    </div>
  );
}

const PART_LABEL = (d: StopData): Record<Part, string> => ({
  all: `All ${fmt(d.leak.test)}`,
  copies: `The ${d.leak.copies} also in training`,
  fresh: `The ${fmt(d.leak.test - d.leak.copies)} never seen`,
});

function TestReadout({ r }: { r: Extract<Reading, { kind: "test" }> }) {
  const s = r.score;
  return (
    <div className="space-y-2">
      <p className="text-[0.875rem]">
        Accuracy:{" "}
        <span className="font-display text-2xl font-bold tabular-nums">{s.accuracy}%</span>
      </p>
      <div>
        <div className="flex items-baseline justify-between gap-2 text-[0.875rem]">
          <span>Spam caught</span>
          <span className="data font-bold tabular-nums">
            {s.caught} of {s.spam}
          </span>
        </div>
        <div className="bg-paper-sunk border-ink/15 mt-0.5 h-3 rounded-[2px] border">
          <motion.span
            className="bg-teal block h-full"
            animate={{ width: `${s.spam ? (100 * s.caught) / s.spam : 0}%` }}
            transition={{ type: "spring", stiffness: 300, damping: 32 }}
          />
        </div>
      </div>
    </div>
  );
}

export function CallTheStop({ data }: { data: StopData }) {
  const [scene, setScene] = useState<StopScene>(() => newScene());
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
  const r = stops[scene.value];
  const touched = scene.tries > 0;
  const parts = PART_LABEL(data);
  const label = (x: Reading) =>
    x.kind === "test"
      ? parts[x.part]
      : m.id === "stop"
        ? `${fmt(x.step)} steps`
        : x.run.trainChars > 100000
          ? `all ${fmt(x.run.trainChars)}`
          : `${fmt(x.run.trainChars)} letters`;

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="call-the-stop"
      name="Call the Stop"
      instruction="Real training runs and a real spam test. Drag the slider and watch both numbers."
      howToPlay={{
        goal: "Three missions about telling learning from memorising.",
        steps: [
          "Each mission gives you one slider.",
          "Every stop is a real measurement from this site's build.",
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
          Missions 1 and 2: chapter 1&rsquo;s model trained on {data.corpus.title},
          checked every {data.model.every} steps on {fmt(data.model.evalPositions)} letters of its own
          pages and of a block it never trains on. Mission 3: the SMS spam test set.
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
              <label htmlFor="stop" className="text-[0.9375rem] font-semibold">
                {m.knob}
              </label>
              <output htmlFor="stop" className="text-blue-text shrink-0 font-bold">
                {label(r)}
              </output>
            </div>
            <input
              id="stop"
              type="range"
              min={0}
              max={stops.length - 1}
              step={1}
              value={scene.value}
              disabled={scene.passed}
              onChange={(e) => move(Number(e.target.value))}
              className="accent-blue h-2 w-full"
            />
            <div className="text-ink-faint flex justify-between gap-2 text-[0.75rem]">
              <span>{label(stops[0])}</span>
              <span className="text-right">{label(stops[stops.length - 1])}</span>
            </div>
            <p className="text-ink-soft mt-2 text-[0.8125rem] leading-snug">
              {m.id === "stop"
                ? `It trains on ${fmt(stops[0].kind === "run" ? stops[0].run.trainChars : 0)} letters of the book. Some pages are held back: it never trains on them.`
                : m.id === "more"
                  ? `Each stop is a real run trained to the end, ${fmt(data.model.steps)} steps.`
                  : "A new model: a spam filter for text messages. It only looks up texts it has stored, and calls any text it never stored not spam."}
            </p>
          </div>
          {r.kind === "run" ? <RunReadout r={r} showBest={m.id === "more" || scene.passed} /> : <TestReadout r={r} />}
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
