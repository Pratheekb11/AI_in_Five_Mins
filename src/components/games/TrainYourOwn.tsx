"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { WORKING_LINES } from "@/lib/nimoReactions";
import { useGameLoop } from "@/lib/game/useGameLoop";
import {
  advance,
  frameAt,
  type GridData,
  type GridFrame,
  guessesAt,
  hint,
  type Knob,
  lastFrame,
  MISSIONS,
  missionOf,
  newScene,
  nextMission,
  playing,
  rateLabel,
  runAt,
  sizeLabel,
  turn,
  type TrainScene,
  verdict,
} from "@/lib/game/trainYourOwn";

/**
 * Train Your Own. Each mission hands over one knob; turning it replays the
 * real run at that setting at once. What it shows is what anyone can read:
 * how often it guesses the next letter right, on its own pages and on pages
 * it never saw, and what it writes.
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

/** Its writing, with words found in the book in teal and copied stretches in pink. */
function Writing({ frame }: { frame: GridFrame }) {
  const marks = [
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

/**
 * A picture of what step size means, not a measurement of the model: one knob
 * on a bowl-shaped hill, stepping downhill by the slider's amount. Small steps
 * creep, medium ones land, big ones bounce, huge ones fly out. Each position is
 * real gradient descent on y = x², x ← x − step × 2x, so the picture follows
 * its own arithmetic rather than being drawn by hand.
 */
const HILL_STEPS = [0.004, 0.03, 0.12, 0.3, 0.45, 0.7, 1.05, 1.25];
function StepHill({ stop }: { stop: number }) {
  const eta = HILL_STEPS[Math.min(stop, HILL_STEPS.length - 1)];
  const W = 132;
  const H = 54;
  const px = (x: number) => W / 2 + x * 38;
  /* A valley: lowest in the middle, so screen y is largest at x = 0. */
  const py = (x: number) => H - 4 - x * x * 15;
  const xs = [-1.3];
  for (let i = 0; i < 6; i++) xs.push(xs[i] - eta * 2 * xs[i]);
  const bowl = Array.from({ length: 41 }, (_, i) => -1.7 + (i * 3.4) / 40)
    .map((x, i) => `${i ? "L" : "M"}${px(x).toFixed(1)},${py(x).toFixed(1)}`)
    .join(" ");
  const hops = xs.slice(1).map((x, i) => {
    const a = xs[i];
    const mid = (px(a) + px(x)) / 2;
    const lift = Math.min(py(a), py(x)) - 4 - Math.abs(px(x) - px(a)) * 0.2;
    return `M${px(a).toFixed(1)},${py(a).toFixed(1)} Q${mid.toFixed(1)},${lift.toFixed(1)} ${px(x).toFixed(1)},${py(x).toFixed(1)}`;
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-12 w-28 shrink-0 overflow-hidden" aria-hidden="true">
      <path d={bowl} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1.5} />
      {hops.map((d, i) => (
        <path
          key={`${stop}-${i}`}
          d={d}
          fill="none"
          stroke="var(--blue)"
          strokeWidth={1.3}
          strokeDasharray="2 2"
          className="[animation:ink-pop_0.3s_ease-out_both]"
          style={{ animationDelay: `${i * 0.08}s` }}
        />
      ))}
      {xs.map((x, i) => (
        <circle
          key={`${stop}-c${i}`}
          cx={px(x)}
          cy={py(x)}
          r={i === xs.length - 1 ? 3.6 : 1.6}
          fill={i === xs.length - 1 ? "var(--pink)" : "var(--blue)"}
          className="[animation:ink-pop_0.3s_ease-out_both]"
          style={{ animationDelay: `${i * 0.08}s` }}
        />
      ))}
    </svg>
  );
}

function KnobControl({
  id,
  title,
  value,
  shown,
  explain,
  max,
  low,
  high,
  disabled,
  picture,
  onTurn,
}: {
  id: string;
  title: string;
  value: number;
  shown: string;
  explain: string;
  max: number;
  low: string;
  high: string;
  disabled: boolean;
  picture?: React.ReactNode;
  onTurn: (v: number) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 grow">
        <label htmlFor={id} className="block text-[0.9375rem] leading-tight font-semibold">
          {title}: <span className="text-blue-text">{shown}</span>
        </label>
        <p className="text-ink-soft mb-1 text-[0.8125rem] leading-snug">{explain}</p>
        <input
          id={id}
          type="range"
          min={0}
          max={max}
          step={1}
          value={value}
          disabled={disabled}
          onChange={(e) => onTurn(Number(e.target.value))}
          className="accent-blue h-2 w-full disabled:opacity-50"
        />
        <div className="text-ink-faint flex justify-between text-[0.75rem]">
          <span>{low}</span>
          <span>{high}</span>
        </div>
      </div>
      {picture}
    </div>
  );
}

function Bar({ label, value, ink }: { label: string; value: number; ink: "blue" | "pink" }) {
  return (
    <div className="grid grid-cols-[minmax(0,9.5rem)_1fr_2.75rem] items-center gap-2 text-[0.8125rem]">
      <span className={ink === "blue" ? "text-blue-text" : "text-pink-text"}>{label}</span>
      <span className="bg-paper-sunk border-ink/15 h-3 overflow-hidden rounded-[2px] border">
        <span
          className={`block h-full transition-[width] duration-150 ${ink === "blue" ? "bg-blue" : "bg-pink"}`}
          style={{ width: `${Math.round(value * 100)}%` }}
        />
      </span>
      <span className="data text-right font-bold tabular-nums">{Math.round(value * 100)}%</span>
    </div>
  );
}

export function TrainYourOwn({ initialData }: { initialData?: GridData } = {}) {
  const [data, setData] = useState<GridData | null>(initialData ?? null);
  const [failed, setFailed] = useState(false);
  const [scene, setScene] = useState<TrainScene | null>(() =>
    initialData ? newScene(initialData) : null,
  );
  const [started, setStarted] = useState(false);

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

  const turnKnob = useCallback(
    (knob: Knob, v: number) => setScene((s) => (s && data ? turn(data, s, knob, v) : s)),
    [data],
  );
  const onward = useCallback(() => setScene((s) => (s && data ? nextMission(data, s) : s)), [data]);

  const mission = scene ? missionOf(scene) : MISSIONS[0];
  const run = data && scene ? runAt(data, scene.rate, scene.size) : null;
  const t = scene?.t ?? 1;
  const settled = !!scene && !playing(scene);
  const frame = run ? frameAt(run, t) : null;
  const [own, unseen] = run ? guessesAt(run, t) : [0, 0];
  const touched = (scene?.tries ?? 0) > 0;

  const board =
    data && scene && run ? (
      <div className="space-y-3 p-3 sm:p-5 md:p-6">
        <div className="flex items-baseline gap-2">
          <span className="label text-ink-faint shrink-0">
            {scene.mission + 1} of {MISSIONS.length}
          </span>
          <motion.p
            key={mission.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="font-display text-[1.125rem] leading-tight font-bold sm:text-[1.375rem]"
          >
            {mission.goal}
          </motion.p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
          <div className="space-y-2.5">
            {mission.knobs.includes("rate") ? (
              <KnobControl
                id="step"
                title="Step size"
                value={scene.rate}
                shown={rateLabel(data, scene.rate)}
                explain="Each time it guesses a letter wrong, it adjusts itself. This is how big each adjustment is."
                max={data.rates.length - 1}
                low="tiny"
                high="giant"
                disabled={scene.passed}
                picture={<StepHill stop={scene.rate} />}
                onTurn={(v) => turnKnob("rate", v)}
              />
            ) : (
              <p className="text-ink-soft text-[0.8125rem]">
                Step size: <strong>{rateLabel(data, scene.rate)}</strong> (fixed for this one)
              </p>
            )}
            {mission.knobs.includes("size") ? (
              <KnobControl
                id="pages"
                title="Pages it learns from"
                value={scene.size}
                shown={sizeLabel(data, scene.size)}
                explain="The last pages of the book are kept back. It never learns from them; we test it there."
                max={data.sizes.length - 1}
                low="1 page"
                high="whole book"
                disabled={scene.passed}
                onTurn={(v) => turnKnob("size", v)}
              />
            ) : (
              <p className="text-ink-soft text-[0.8125rem]">
                Pages: <strong>{sizeLabel(data, scene.size)}</strong> (fixed for this one)
              </p>
            )}
          </div>

          <div className="min-w-0 space-y-2">
            <div className="space-y-1">
              <p className="label text-ink-faint">Guesses the next letter right</p>
              <Bar label="on its own pages" value={own} ink="blue" />
              <Bar label="on pages it never saw" value={unseen} ink="pink" />
            </div>
            <div className="bg-paper-raised border-ink/15 rounded-[2px] border px-2 py-1.5">
              <p className="label text-ink-faint mb-0.5">It writes</p>
              <p className="data line-clamp-2 min-h-[2.6em] text-[0.8125rem] leading-snug break-words">
                {frame ? <Writing frame={frame} /> : "…"}
              </p>
            </div>
          </div>
        </div>

        <div className="min-h-[4.5rem]" aria-live="polite">
          {!touched ? (
            <p className="text-ink-soft text-[0.9375rem]">
              Drag the {mission.knobs.includes("rate") ? "step size" : "pages"} slider.
            </p>
          ) : !settled ? null : scene.passed ? (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4"
            >
              <p className="text-teal-text text-[0.9375rem] leading-snug font-semibold">
                Done. {mission.rule}
              </p>
              <button
                type="button"
                onClick={onward}
                className="plate misreg btn-primary font-display shrink-0 self-start px-5 py-2 font-bold sm:self-auto"
              >
                {scene.mission + 1 >= MISSIONS.length ? "See what you made" : "Next mission"}
              </button>
            </motion.div>
          ) : (
            <motion.p
              key={run.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-[0.9375rem] leading-snug"
            >
              <strong>{verdict(run)}</strong> {hint(mission.id, run)}
            </motion.p>
          )}
        </div>
      </div>
    ) : (
      <p className="text-ink-soft p-4 text-[0.9375rem]">
        {failed ? "The game did not load. Try refreshing the page." : "Loading…"}
      </p>
    );

  const madeCount = scene ? Object.keys(scene.made).length : 0;

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="train-your-own"
      name="Train Your Own"
      instruction="A real model learning Alice in Wonderland. Turn one knob, watch what changes."
      howToPlay={{
        goal: "Make a real model learn, break, copy, and do its best.",
        steps: [
          "Each mission gives you one slider.",
          "Drag it. The model trained at that setting replays at once.",
          "Watch the two bars and what it writes.",
        ],
        controls: "Drag or tap the slider.",
        scoring: "100 points a mission.",
      }}
      startLabel={data ? "Play" : "Loading…"}
      phase={!started ? "ready" : scene?.done ? "over" : "playing"}
      onStart={begin}
      finalScore={madeCount * 100}
      mood={!touched || !settled ? "think" : scene?.passed ? "cheer" : "wince"}
      readouts={[
        {
          label: "Mission",
          value: `${Math.min((scene?.mission ?? 0) + 1, MISSIONS.length)}/${MISSIONS.length}`,
          accent: true,
        },
      ]}
      again={
        data && scene ? (
          <div className="max-w-md text-left">
            <p className="display-md mb-3">What you found</p>
            <ul className="space-y-2 text-[0.9375rem] leading-snug">
              {MISSIONS.map((m) => {
                const r = scene.made[m.id] ? data.runs.find((x) => x.id === scene.made[m.id]) : null;
                return (
                  <li key={m.id}>
                    {m.rule}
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
            site&rsquo;s own build on <em>{data.corpus.title}</em>. Guesses are
            counted on the same {data.model.evalPositions.toLocaleString("en-GB")} letters every time.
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
