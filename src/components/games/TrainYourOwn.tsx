"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { LossChart, type LossLine } from "@/components/machines/LossChart";
import { WORKING_LINES } from "@/lib/nimoReactions";
import { useGameLoop } from "@/lib/game/useGameLoop";
import { useIsPhone } from "@/lib/useMedia";
import type { CurvePoint } from "@/lib/game/fixTheRun";
import {
  advance,
  endOf,
  frameAt,
  type GridData,
  type GridFrame,
  type GridRun,
  hint,
  lastFrame,
  MISSIONS,
  missionOf,
  newScene,
  nextMission,
  playing,
  setRate,
  setSize,
  settle,
  sizeLabel,
  train,
  type TrainScene,
  verdict,
} from "@/lib/game/trainYourOwn";

/**
 * Train Your Own. Two sliders and a Train button; every setting is a real run
 * trained in the build. Four missions: make it learn, break it, make it copy,
 * make it write. The curve and the model's own writing play out together.
 */

let cached: Promise<GridData> | null = null;

function loadGrid(): Promise<GridData> {
  if (!cached) {
    cached = fetch("/data/write-grid.json").then((r) => {
      if (!r.ok) throw new Error(`write-grid: ${r.status}`);
      return r.json() as Promise<GridData>;
    });
  }
  return cached;
}

/** The curve as far as playback has got. */
function upTo(curve: CurvePoint[], t: number): CurvePoint[] {
  if (t >= 1) return curve;
  const reached = t * curve[curve.length - 1][0];
  return curve.filter(([s]) => s <= reached);
}

/** Its writing, with words found in the book in teal and copied stretches in pink. */
function Writing({ frame }: { frame: GridFrame }) {
  const marks: { a: number; b: number; copy: boolean }[] = [
    ...frame.copied.spans.map(([a, b]) => ({ a, b, copy: true })),
    ...frame.words.spans
      .filter(([a, b]) => !frame.copied.spans.some(([c, d]) => a < d && b > c))
      .map(([a, b]) => ({ a, b, copy: false })),
  ].sort((x, y) => x.a - y.a);
  const parts: React.ReactNode[] = [];
  let at = 0;
  marks.forEach(({ a, b, copy }, i) => {
    if (a > at) parts.push(frame.text.slice(at, a));
    parts.push(
      <mark
        key={i}
        className={`rounded-[2px] font-bold ${copy ? "bg-pink-wash text-pink-text" : "bg-teal-wash text-teal-text"}`}
      >
        {frame.text.slice(a, b)}
      </mark>,
    );
    at = b;
  });
  if (at < frame.text.length) parts.push(frame.text.slice(at));
  return <>{parts}</>;
}

function Slider({
  id,
  label,
  value,
  max,
  low,
  high,
  shown,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  max: number;
  low: string;
  high: string;
  shown: string;
  disabled: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[0.875rem] font-semibold">
          {label}
        </label>
        <output htmlFor={id} className="data text-ink-soft text-[0.8125rem]">
          {shown}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        step={1}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-blue h-2 w-full disabled:opacity-50"
      />
      <div className="text-ink-faint flex justify-between text-[0.75rem]">
        <span>{low}</span>
        <span>{high}</span>
      </div>
    </div>
  );
}

function linesFor(run: GridRun, t: number): LossLine[] {
  const pts = upTo(run.curve, t);
  return [
    { id: `${run.id}-train`, points: pts.map(([s, tr]) => [s, tr]), ink: "blue" },
    { id: `${run.id}-new`, points: pts.map(([s, , h]) => [s, h]), ink: "pink" },
  ];
}

export function TrainYourOwn({ initialData }: { initialData?: GridData } = {}) {
  const [data, setData] = useState<GridData | null>(initialData ?? null);
  const [failed, setFailed] = useState(false);
  const [scene, setScene] = useState<TrainScene | null>(() =>
    initialData ? newScene(initialData) : null,
  );
  const [started, setStarted] = useState(false);
  const phone = useIsPhone();

  useEffect(() => {
    if (initialData) return;
    let alive = true;
    loadGrid()
      .then((d) => {
        if (!alive) return;
        setData(d);
        setScene(newScene(d));
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [initialData]);

  const running = !!scene && playing(scene);
  useGameLoop((dt) => setScene((s) => (s ? advance(s, dt) : s)), running);

  const begin = useCallback(() => {
    if (!data) return;
    setScene(newScene(data));
    setStarted(true);
  }, [data]);

  const press = useCallback(() => {
    if (!data) return;
    setScene((s) => (s ? (playing(s) ? settle(s) : train(data, s)) : s));
  }, [data]);
  const onward = useCallback(() => setScene((s) => (s ? nextMission(s) : s)), []);

  const run = data && scene?.shown ? data.runs.find((r) => r.id === scene.shown)! : null;
  const t = scene?.t ?? 1;
  const settled = !!scene && !playing(scene);
  const mission = scene ? missionOf(scene) : MISSIONS[0];
  const frame = run ? frameAt(run, t) : null;
  const locked = !scene || !settled || scene.passed;

  const board =
    data && scene ? (
      <div className="p-3 sm:p-5 md:p-6">
        <div className="mb-2 flex items-baseline gap-2">
          <span className="label text-ink-faint shrink-0">
            Mission {scene.mission + 1} of {MISSIONS.length}
          </span>
          <motion.p
            key={mission.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="font-display text-[1.0625rem] leading-tight font-bold sm:text-[1.25rem]"
          >
            {mission.goal}
          </motion.p>
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] sm:gap-5">
          <div className="min-w-0">
            <div className="mb-0.5 flex flex-wrap gap-x-3 text-[0.75rem] font-semibold">
              <span className="text-blue-text inline-flex items-center gap-1">
                <span aria-hidden="true" className="bg-blue inline-block h-0.5 w-3.5" />
                pages it practises on
              </span>
              <span className="text-pink-text inline-flex items-center gap-1">
                <span aria-hidden="true" className="bg-pink inline-block h-0.5 w-3.5" />
                pages it never sees
              </span>
            </div>
            <LossChart
              lines={run ? linesFor(run, t) : []}
              blind={data.blind}
              steps={data.model.steps}
              height={phone ? 120 : 170}
              label={
                run
                  ? `Training run ending at ${endOf(run)[1]} on its practice pages and ${endOf(run)[2]} on pages it never sees.`
                  : "No run yet."
              }
            />
            <div className="bg-paper-raised border-ink/15 mt-1.5 min-h-[4.25rem] rounded-[2px] border px-2 py-1.5">
              <p className="label text-ink-faint mb-0.5">
                {frame ? `It writes, after ${frame.step.toLocaleString("en-GB")} steps` : "It writes"}
              </p>
              <p className="data line-clamp-2 text-[0.8125rem] break-words">
                {frame ? <Writing frame={frame} /> : run ? "…" : "Nothing yet. Press Train."}
              </p>
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-2.5">
            <Slider
              id="nudge"
              label="Nudge size"
              value={scene.rate}
              max={data.rates.length - 1}
              low="tiny"
              high="huge"
              shown={`learning rate ${data.rates[scene.rate]}`}
              disabled={locked}
              onChange={(v) => setScene((s) => (s ? setRate(data, s, v) : s))}
            />
            <Slider
              id="text"
              label="Text to practise on"
              value={scene.size}
              max={data.sizes.length - 1}
              low="1 page"
              high="whole book"
              shown={sizeLabel(data, scene.size)}
              disabled={locked}
              onChange={(v) => setScene((s) => (s ? setSize(data, s, v) : s))}
            />

            <div className="min-h-[5.5rem]" aria-live="polite">
              {scene.passed && settled ? (
                <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
                  <p className="text-teal-text text-[0.9375rem] leading-snug font-semibold">
                    Done. {mission.rule}
                  </p>
                  <button
                    type="button"
                    onClick={onward}
                    className="plate misreg btn-primary font-display mt-2 px-5 py-2 font-bold"
                  >
                    {scene.mission + 1 >= MISSIONS.length ? "See what you made" : "Next mission"}
                  </button>
                </motion.div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={press}
                    className="plate misreg btn-primary font-display w-full px-5 py-2.5 font-bold"
                  >
                    {running ? "Training… tap to skip" : run ? "Train again" : "Train"}
                  </button>
                  {run && settled ? (
                    <motion.p
                      key={`${run.id}-${scene.tries}`}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="mt-1.5 text-[0.875rem] leading-snug"
                    >
                      <strong>{verdict(run)}</strong>{" "}
                      {hint(data, mission.id, run)}
                    </motion.p>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    ) : (
      <p className="text-ink-soft p-4 text-[0.9375rem]">
        {failed ? "The game did not load. Try refreshing the page." : "Loading…"}
      </p>
    );

  return (
    <GameShell
      voice={WORKING_LINES}
      gameId="train-your-own"
      name="Train Your Own"
      instruction="Two knobs, a real model, four missions. Every setting is a real training run."
      howToPlay={{
        goal: "Make a real model do four things: learn, break, copy, write.",
        steps: [
          "Set the two sliders.",
          "Press Train and watch it learn.",
          "Not there yet? Move a slider and train again.",
        ],
        controls: "Drag the sliders, then tap Train.",
        scoring: "100 points a mission first time, 25 less for each extra run.",
      }}
      startLabel={data ? "Play" : "Loading…"}
      phase={!started ? "ready" : scene?.done ? "over" : "playing"}
      onStart={begin}
      finalScore={scene?.score ?? 0}
      mood={!run || !settled ? "think" : scene?.passed ? "cheer" : "wince"}
      readouts={[
        { label: "Score", value: scene?.score ?? 0, accent: true },
        { label: "Runs", value: scene?.tries ?? 0 },
      ]}
      again={
        data && scene ? (
          <div className="max-w-md text-left">
            <p className="display-md mb-3">You trained four models</p>
            <ul className="space-y-1.5 text-[0.9375rem] leading-snug">
              {MISSIONS.map((m) => {
                const r = scene.made[m.id] ? data.runs.find((x) => x.id === scene.made[m.id]) : null;
                return (
                  <li key={m.id}>
                    <strong>{m.goal}</strong> {m.rule}
                    {r ? (
                      <span className="text-ink-faint data block truncate text-[0.75rem]">
                        “{lastFrame(r).text.trim().slice(0, 60)}”
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null
      }
      footer={
        data ? (
          <>
            Every setting is a real run of the same small model, trained in this
            site&rsquo;s own build on <em>{data.corpus.title}</em>, for{" "}
            {data.model.steps.toLocaleString("en-GB")} steps.
          </>
        ) : failed ? (
          <>The game did not load.</>
        ) : (
          <>Loading…</>
        )
      }
    >
      {board}
    </GameShell>
  );
}

