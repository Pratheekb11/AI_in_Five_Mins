"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  BLAME_GONE,
  blameOf,
  type BlameScene,
  deepRun,
  GAINS,
  hint,
  KNOB_RANGE,
  type KnobId,
  MISSIONS,
  missionOf,
  newScene,
  nextMission,
  outputOf,
  TARGET,
  turn,
  X,
} from "@/lib/game/followBlame";
import type { GradData } from "@/lib/game/whoToBlame";

/**
 * Follow the Blame. A two-knob network computed live: each knob carries an
 * arrow, its blame, pointing the way to turn it. Then a real nine-layer
 * network, measured in the build, at three starting sizes.
 */

const fmt2 = (v: number) => (Math.abs(v) < 0.005 ? "0" : v.toFixed(2));

/** The knob's blame as an arrow: the way to turn it to shrink the miss. */
function BlameArrow({ blame }: { blame: number }) {
  const gone = Math.abs(blame) < BLAME_GONE;
  /* Length grows with the size of the blame, on a log scale so a blame of 0.05
     is still visible next to one of 5. */
  const len = gone ? 0 : Math.min(1, Math.max(0.12, (Math.log10(Math.abs(blame)) + 2) / 3));
  const right = blame < 0;
  return (
    <div className="flex h-5 items-center gap-2">
      <div className="relative h-full grow">
        <div className="bg-ink/15 absolute top-1/2 left-1/2 h-px w-full -translate-x-1/2" />
        {gone ? null : (
          <motion.div
            className="bg-pink absolute top-1/2 h-1 -translate-y-1/2 rounded-full"
            style={{ [right ? "left" : "right"]: "50%" }}
            animate={{ width: `${len * 50}%` }}
            transition={{ type: "spring", stiffness: 400, damping: 34 }}
          >
            <span
              aria-hidden="true"
              className={`border-pink absolute top-1/2 -translate-y-1/2 border-y-[5px] border-y-transparent ${right ? "-right-1 border-l-[7px]" : "-left-1 border-r-[7px]"}`}
            />
          </motion.div>
        )}
      </div>
      <span className="data text-ink-soft w-24 shrink-0 text-right text-[0.75rem]">
        {gone ? "no blame" : `blame ${fmt2(blame)}`}
      </span>
    </div>
  );
}

function KnobSlider({
  id,
  title,
  value,
  blame,
  enabled,
  onTurn,
}: {
  id: string;
  title: string;
  value: number;
  blame: number;
  enabled: boolean;
  onTurn: (v: number) => void;
}) {
  return (
    <div className={enabled ? undefined : "opacity-60"}>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-[0.9375rem] font-semibold">
          {title}
          {enabled ? null : <span className="text-ink-faint font-normal"> (fixed)</span>}
        </label>
        <output htmlFor={id} className="data text-blue-text font-bold">
          {value.toFixed(2)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={KNOB_RANGE[0]}
        max={KNOB_RANGE[1]}
        step={0.01}
        value={value}
        disabled={!enabled}
        onChange={(e) => onTurn(Number(e.target.value))}
        className="accent-blue h-2 w-full"
      />
      <BlameArrow blame={blame} />
    </div>
  );
}

/** The squash, tanh, with where knob 1 has put it. Flat ends pass no blame. */
function Squash({ a }: { a: number }) {
  const W = 120;
  const H = 52;
  const px = (v: number) => W / 2 + (v / 5) * (W / 2 - 4);
  const py = (v: number) => H / 2 - v * (H / 2 - 6);
  const d = Array.from({ length: 61 }, (_, i) => -5 + i / 6)
    .map((v, i) => `${i ? "L" : "M"}${px(v).toFixed(1)},${py(Math.tanh(v)).toFixed(1)}`)
    .join(" ");
  const ca = Math.max(-5, Math.min(5, a));
  return (
    <figure className="shrink-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-12 w-28" aria-hidden="true">
        <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke="currentColor" strokeOpacity={0.15} />
        <path d={d} fill="none" stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.5} />
        <circle cx={px(ca)} cy={py(Math.tanh(ca))} r={4} fill="var(--pink)" />
      </svg>
      <figcaption className="text-ink-faint text-center text-[0.6875rem]">the squash</figcaption>
    </figure>
  );
}

/** Output against the target on one track. */
function Gauge({ out }: { out: number }) {
  const pos = (v: number) => `${((Math.max(-3, Math.min(3, v)) + 3) / 6) * 100}%`;
  return (
    <div>
      <div className="flex items-baseline justify-between text-[0.8125rem]">
        <span className="font-semibold">Output</span>
        <span className="data">
          <span className="text-blue-text font-bold">{out.toFixed(2)}</span>
          <span className="text-ink-faint"> / target {TARGET}</span>
        </span>
      </div>
      <div className="bg-paper-sunk border-ink/15 relative mt-1 h-4 rounded-[2px] border">
        <span className="bg-teal absolute top-[-3px] bottom-[-3px] w-1 -translate-x-1/2" style={{ left: pos(TARGET) }} />
        <motion.span
          className="bg-blue absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full"
          animate={{ left: pos(out) }}
          transition={{ type: "spring", stiffness: 500, damping: 40 }}
        />
      </div>
    </div>
  );
}

const SIZES = ["small", "medium", "large"];

/** The nine layers' measured blame, on a log scale from 0.001 to 10,000. */
function Layers({ grads, gain }: { grads: GradData; gain: number }) {
  const run = deepRun(grads, gain);
  const width = (n: number) => `${Math.max(2, Math.min(100, ((Math.log10(n) + 3) / 7) * 100))}%`;
  const crashed = run.curve.findIndex(([, l]) => l === null);
  const end = run.curve.filter(([, l]) => l !== null).at(-1)!;
  const outcome =
    run.kind === "healthy"
      ? `Trained for ${grads.training.steps} steps: it learned (miss fell from ${run.loss.toFixed(1)} to ${end[1]!.toFixed(1)}).`
      : run.kind === "vanishing"
        ? `Trained for ${grads.training.steps} steps: it learned nothing (stuck at ${end[1]!.toFixed(2)}, guessing blind).`
        : `Trained: it fell apart by step ${run.curve[crashed]?.[0] ?? end[0]}, the numbers ran off to infinity.`;
  return (
    <div className="space-y-1">
      <p className="label text-ink-faint">Size of the blame reaching each layer</p>
      {run.norms.map((n, i) => (
        <div key={i} className="grid grid-cols-[4.5rem_1fr_4rem] items-center gap-2 text-[0.75rem]">
          <span className="text-ink-soft">layer {i + 1}</span>
          <span className="bg-paper-sunk border-ink/15 h-2.5 overflow-hidden rounded-[2px] border">
            <motion.span
              className={`block h-full ${run.kind === "healthy" ? "bg-teal" : "bg-pink"}`}
              animate={{ width: width(n) }}
              transition={{ type: "spring", stiffness: 300, damping: 32, delay: (run.norms.length - i) * 0.03 }}
            />
          </span>
          <span className="data text-right tabular-nums">{n >= 100 ? Math.round(n).toLocaleString("en-GB") : n.toPrecision(2)}</span>
        </div>
      ))}
      <p className="text-ink-faint flex justify-between pl-[5rem] text-[0.6875rem]">
        <span>0.001</span>
        <span>1</span>
        <span>10,000</span>
      </p>
      <p className="text-[0.875rem] leading-snug font-semibold">{outcome}</p>
    </div>
  );
}

export function FollowTheBlame({ grads }: { grads: GradData }) {
  const [scene, setScene] = useState<BlameScene>(() => newScene());
  const [started, setStarted] = useState(false);

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const turnKnob = useCallback(
    (k: KnobId, v: number) => setScene((s) => turn(grads, s, k, v)),
    [grads],
  );
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  const mission = missionOf(scene);
  const deep = mission.id === "deep";
  const b = blameOf(scene);
  const { out } = outputOf(scene);
  const touched = scene.tries > 0;

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="follow-the-blame"
      name="Follow the Blame"
      instruction="Turn the knobs. Each pink arrow is that knob's blame: which way to turn it to get closer to the target."
      howToPlay={{
        goal: "Four missions about how a network decides which knob to turn.",
        steps: [
          "Drag a knob. Everything updates at once.",
          "The pink arrow under each knob is its blame: which way to turn, and how hard it matters.",
          "Do what the mission asks.",
        ],
        controls: "Drag or tap the sliders.",
        scoring: "100 points a mission.",
      }}
      phase={!started ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={scene.done ? MISSIONS.length * 100 : scene.mission * 100}
      mood={!touched ? "think" : scene.passed ? "cheer" : "think"}
      readouts={[
        { label: "Mission", value: `${Math.min(scene.mission + 1, MISSIONS.length)}/${MISSIONS.length}`, accent: true },
      ]}
      again={
        <div className="max-w-md text-left">
          <p className="display-md mb-3">What you found</p>
          <ul className="space-y-2 text-[0.9375rem] leading-snug">
            {MISSIONS.map((m) => (
              <li key={m.id}>{m.rule}</li>
            ))}
          </ul>
        </div>
      }
      footer={
        <>
          Missions 1 to 3: a two-knob network, out = knob 2 × squash(knob 1 × {X}),
          computed exactly as you drag. Mission 4: a real {grads.network.hiddenLayers + 1}-layer
          network measured in this site&rsquo;s build.
        </>
      }
    >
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

        {deep ? (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] sm:gap-5">
            <div>
              <div className="flex items-baseline justify-between">
                <label htmlFor="gain" className="text-[0.9375rem] font-semibold">
                  Starting size of every knob
                </label>
                <output htmlFor="gain" className="text-blue-text font-bold">
                  {SIZES[scene.gain]}
                </output>
              </div>
              <p className="text-ink-soft mb-1 text-[0.8125rem] leading-snug">
                Nine layers (rows of neurons), each feeding the next, so blame
                travels back through all nine. Before training every knob gets a
                random value; this sets how big (× {GAINS[scene.gain]} the usual).
              </p>
              <input
                id="gain"
                type="range"
                min={0}
                max={GAINS.length - 1}
                step={1}
                value={scene.gain}
                disabled={scene.passed}
                onChange={(e) => turnKnob("gain", Number(e.target.value))}
                className="accent-blue h-2 w-full"
              />
              <div className="text-ink-faint flex justify-between text-[0.75rem]">
                <span>small</span>
                <span>large</span>
              </div>
            </div>
            <Layers grads={grads} gain={scene.gain} />
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] sm:gap-5">
            <div className="space-y-2">
              <KnobSlider
                id="w1"
                title="Knob 1"
                value={scene.w1}
                blame={b.w1}
                enabled={mission.knobs.includes("w1")}
                onTurn={(v) => turnKnob("w1", v)}
              />
              <KnobSlider
                id="w2"
                title="Knob 2"
                value={scene.w2}
                blame={b.w2}
                enabled={mission.knobs.includes("w2")}
                onTurn={(v) => turnKnob("w2", v)}
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <Squash a={scene.w1 * X} />
                <p className="text-ink-soft text-[0.8125rem] leading-snug">
                  Knob 1 sets where the dot sits on the squash. Knob 2 multiplies
                  what comes out.
                </p>
              </div>
              <Gauge out={out} />
            </div>
          </div>
        )}

        <div className="min-h-[4.5rem]" aria-live="polite">
          {!touched ? (
            <p className="text-ink-soft text-[0.9375rem]">
              {deep ? "Drag the slider." : "Drag a knob that is not fixed."}
            </p>
          ) : scene.passed ? (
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
                {scene.mission + 1 >= MISSIONS.length ? "See what you found" : "Next mission"}
              </button>
            </motion.div>
          ) : (
            <p className="text-[0.9375rem] leading-snug">{hint(grads, scene)}</p>
          )}
        </div>
      </div>
    </GameShell>
  );
}
