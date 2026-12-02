"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { ScatterFit } from "@/components/machines/ScatterFit";
import { WORKING_LINES } from "@/lib/nimoReactions";
import { useIsPhone } from "@/lib/useMedia";
import type { BendsData } from "@/lib/game/enoughBends";
import {
  type BendScene,
  datasetOf,
  fitOf,
  hint,
  MISSIONS,
  newScene,
  nextMission,
  pick,
  stopLabel,
} from "@/lib/game/bendTheLine";

/**
 * Bend the Line. One slider per mission; every stop is a network really
 * trained on real data, and its fitted curve is drawn over the dots the
 * moment the slider lands there.
 */

/** "average daily high (°C)" → "°C"; "tokens" → "tokens". */
function unitOf(y: string): { pre: string; post: string } {
  const m = y.match(/\(([^)]+)\)/);
  const unit = m ? m[1] : y.split(" ").at(-1)!;
  return unit === "£" ? { pre: "£", post: "" } : { pre: "", post: ` ${unit}` };
}

function fmtMiss(v: number, y: string): string {
  const { pre, post } = unitOf(y);
  const n = v >= 100 ? Math.round(v).toLocaleString("en-GB") : v.toFixed(v >= 10 ? 1 : 2);
  return `${pre}${n}${post}`;
}

export function BendTheLine({ data }: { data: BendsData }) {
  const [scene, setScene] = useState<BendScene>(() => newScene());
  const [started, setStarted] = useState(false);
  const phone = useIsPhone();

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const choose = useCallback((i: number) => setScene((s) => pick(data, s, i)), [data]);
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  const m = MISSIONS[Math.min(scene.mission, MISSIONS.length - 1)];
  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const ds = datasetOf(data, mi);
  const fit = fitOf(data, mi, scene.choice);
  const knobs = data.models[fit.id].params;
  const touched = scene.tries > 0;

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="bend-the-line"
      name="Bend the Line"
      instruction="Real data, real trained networks. Drag the slider and watch the line bend."
      howToPlay={{
        goal: "Four missions about what lets a network curve.",
        steps: [
          "Each mission gives you one slider.",
          "Every stop is a network really trained on these dots.",
          "Hollow dots were hidden from training. The miss is measured on them.",
        ],
        controls: "Drag or tap the slider.",
        scoring: "100 points a mission.",
      }}
      phase={!started ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={scene.done ? MISSIONS.length * 100 : scene.mission * 100}
      mood={!touched ? "think" : scene.passed ? "cheer" : "think"}
      readouts={[
        { label: "Mission", value: `${mi + 1}/${MISSIONS.length}`, accent: true },
      ]}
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
          Every curve is a real network trained in this site&rsquo;s build
          ({data.training.optimiser}, {data.training.steps.toLocaleString("en-GB")} steps). Each
          miss is averaged over {data.training.folds} different sets of hidden points.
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

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] sm:gap-5">
          <div className="min-w-0">
            <p className="text-ink-soft mb-1 text-[0.8125rem] leading-snug">
              <strong className="text-ink">{ds.title}.</strong> {ds.source}.
            </p>
            <ScatterFit
              key={ds.id}
              points={ds.points}
              heldOut={new Set(ds.heldOut)}
              lines={[{ id: fit.id, points: fit.curve, ink: scene.passed ? "teal" : "pink", kinks: fit.kinks }]}
              height={phone ? 150 : 200}
              xLabel={ds.x}
              yLabel={ds.y}
              label={`${ds.title}: ${ds.points.length} real data points, with the ${stopLabel(data, mi, scene.choice)} fit.`}
            />
          </div>

          <div className="min-w-0 space-y-3">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor="bends" className="text-[0.9375rem] font-semibold">
                  {m.knob}
                </label>
                <output htmlFor="bends" className="text-blue-text font-bold">
                  {stopLabel(data, mi, scene.choice)}
                </output>
              </div>
              <input
                id="bends"
                type="range"
                min={0}
                max={m.stops.length - 1}
                step={1}
                value={scene.choice}
                disabled={scene.passed}
                onChange={(e) => choose(Number(e.target.value))}
                className="accent-blue h-2 w-full"
              />
              <div className="text-ink-faint flex justify-between text-[0.75rem]">
                <span>{stopLabel(data, mi, 0)}</span>
                <span>{stopLabel(data, mi, m.stops.length - 1)}</span>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-2">
              <div className="bg-paper-raised border-ink/15 rounded-[2px] border px-2 py-1.5">
                <dt className="label text-ink-faint">Typical miss, hidden dots</dt>
                <dd className="data text-[1.125rem] font-bold">{fmtMiss(fit.heldOutError, ds.y)}</dd>
              </div>
              <div className="bg-paper-raised border-ink/15 rounded-[2px] border px-2 py-1.5">
                <dt className="label text-ink-faint">Knobs</dt>
                <dd className="data text-[1.125rem] font-bold">{knobs}</dd>
              </div>
            </dl>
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
            <p className="text-[0.9375rem] leading-snug">{hint(data, mi, scene.choice)}</p>
          )}
        </div>
      </div>
    </GameShell>
  );
}
