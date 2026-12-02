"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { WORKING_LINES } from "@/lib/nimoReactions";
import { HoldRoom } from "@/components/game/HoldRoom";
import { type FitLine, ScatterFit } from "@/components/machines/ScatterFit";
import { useIsPhone } from "@/lib/useMedia";
import {
  type BendsData,
  type BendsScene,
  current,
  fitOf,
  fmtMiss,
  MODEL_ORDER,
  type ModelId,
  MODELS,
  newScene,
  next,
  note,
  PARAMS,
  pick,
  pickLine,
  ROUND_SIZE,
  start as deal,
} from "@/lib/game/enoughBends";

/**
 * Enough Bends? Real data; three real trained networks; say which is the
 * smallest that fits. The reveal draws your pick and the answer over the
 * data, and prints every network's measured miss and size.
 */

const rolls = () => Array.from({ length: 24 }, () => Math.random());

const SHORT: Record<ModelId, string> = { line: "Line", bends4: "4 neurons", bends32: "32 neurons", stacked: "3 layers" };

export function EnoughBends({ initialData }: { initialData: BendsData }) {
  const [scene, setScene] = useState<BendsScene>(() => newScene());
  const [playing, setPlaying] = useState(false);
  const phone = useIsPhone();

  const begin = useCallback(() => {
    setScene(deal(initialData, rolls()));
    setPlaying(true);
  }, [initialData]);
  const choose = useCallback((m: ModelId) => setScene((s) => pick(s, m)), []);
  const carryOn = useCallback(() => setScene((s) => next(s)), []);

  const ds = current(scene);
  const revealed = scene.picked !== null;
  const correct = revealed && ds && scene.picked === ds.answer;

  const question = (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 sm:gap-2">
      {MODEL_ORDER.map((m, i) => (
        <button
          key={m}
          type="button"
          onClick={() => choose(m)}
          className="tap plate hover:border-ink cursor-pointer px-2 py-2 text-left leading-snug sm:px-4 sm:py-3"
        >
          <span className="label text-ink-faint block">{i + 1}</span>
          <span className="block text-[0.875rem] font-semibold sm:text-[0.9375rem]">{MODELS[m].label}</span>
          <span className="text-ink-soft block text-[0.8125rem]">
            {MODELS[m].detail} · <span className="data whitespace-nowrap">{PARAMS[m]} numbers</span>
          </span>
        </button>
      ))}
    </div>
  );

  const reveal = (choice: ModelId, live: boolean) => {
    if (!ds) return null;
    const ok = choice === ds.answer;
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} aria-live={live ? "polite" : undefined}>
        <div className="mb-1.5 text-[0.875rem] leading-snug sm:text-[0.9375rem]">
          <p className={`font-semibold ${ok ? "text-teal-text" : "text-pink-text"}`}>
            {ok ? "Right. " : `Not quite: ${MODELS[ds.answer].label.toLowerCase()}. `}
            {pickLine(ds, choice)}
          </p>
          <p className="text-ink-soft mt-1">{note(ds)}</p>
        </div>
        <p className="label text-ink-faint mb-1">Typical miss on hidden dots</p>
        <ul className="mb-2 grid grid-cols-4 gap-1">
          {MODEL_ORDER.map((m) => (
            <li
              key={m}
              className={`rounded-[2px] border px-1 py-1 text-center text-[0.75rem] leading-tight ${
                m === ds.answer
                  ? "bg-teal-wash border-teal/40 text-teal-text font-bold"
                  : m === choice
                    ? "border-ink text-ink"
                    : "border-ink/15 text-ink-soft"
              }`}
            >
              <span className="block">{SHORT[m]}</span>
              <span className="data block">{fmtMiss(ds, fitOf(ds, m).heldOutError)}</span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={carryOn} className="plate misreg btn-primary font-display px-5 py-2 font-bold sm:py-2.5">
          {scene.at + 1 >= scene.rounds.length ? "See the rule" : "Next data"}
        </button>
      </motion.div>
    );
  };

  useEffect(() => {
    if (!playing || scene.done) return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= MODEL_ORDER.length) choose(MODEL_ORDER[n - 1]);
      else if (e.key === "Enter" || e.key === " ") carryOn();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, scene.done, choose, carryOn]);

  const lines: FitLine[] = [];
  if (ds && revealed && scene.picked) {
    const mine = fitOf(ds, scene.picked);
    const right = fitOf(ds, ds.answer);
    if (scene.picked !== ds.answer)
      lines.push({ id: `mine-${mine.id}`, points: mine.curve, ink: "ink", dashed: true, kinks: mine.kinks });
    lines.push({ id: `right-${right.id}`, points: right.curve, ink: "teal", kinks: right.kinks });
  }

  return (
    <GameShell
      voice={WORKING_LINES}
      gameId="enough-bends"
      name="Enough Bends?"
      instruction="Real data. Pick the smallest network that fits it."
      howToPlay={{
        goal: "Pick the smallest network that fits the data.",
        steps: [
          "Look for humps and kinks in the dots. No shape, just scatter? A line.",
          "Each bending neuron can add one kink; a hump takes two. Layers with no bend between them add nothing.",
          "Each network is scored on dots hidden from its training, five times over. The smallest within 5% of the best wins: same fit, fewer numbers.",
        ],
        controls: "Tap or click, or press 1 to 4.",
        scoring: "100 points for each right call.",
      }}
      phase={!playing ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={scene.score}
      streak={scene.streak}
      mood={!revealed ? "think" : correct ? "cheer" : "wince"}
      readouts={[
        { label: "Score", value: scene.score, accent: true },
        { label: "Data", value: `${Math.min(scene.at + 1, Math.max(scene.rounds.length, 1))}/${scene.rounds.length || ROUND_SIZE}` },
      ]}
      again={
        <div className="max-w-md text-left">
          <p className="display-md mb-3">
            {scene.right} of {scene.rounds.length} right
          </p>
          <p className="label text-ink-faint mb-2">The rule</p>
          <ul className="space-y-1.5 text-[0.9375rem] leading-snug">
            <li><strong>No activation, no bend.</strong> Stacked layers without one are a single straight line, however many numbers they learn.</li>
            <li><strong>Each bending neuron adds at most one kink.</strong> A hump takes two neurons, one to climb and one to turn down; scatter with no shape takes none.</li>
            <li><strong>Extra neurons chase scatter.</strong> They win on the practice dots and buy nothing on hidden ones.</li>
            <li><strong>Decide by measuring:</strong> train a few sizes and keep the smallest that does as well on hidden data.</li>
          </ul>
        </div>
      }
      footer={<>Every curve is a real network trained in this site&rsquo;s build. Each network was trained five times, each time with a different fifth of the dots hidden; the miss is the average on the hidden ones. Hollow dots are the first fifth.</>}
    >
      <div className="p-3 sm:p-5 md:p-6">
        {ds ? (
          <>
            <p className="mb-0.5 text-[0.9375rem] font-semibold leading-snug">{ds.title}</p>
            <p className="text-ink-soft mb-1.5 text-[0.8125rem] leading-snug">
              {ds.source}. Which is the smallest network that fits? Judged on hidden dots like the hollow ones: the smallest within 5% of the best wins.
            </p>
            <ScatterFit
              key={ds.id}
              points={ds.points}
              heldOut={new Set(ds.heldOut)}
              lines={lines}
              height={phone ? 160 : 200}
              xLabel={ds.x}
              yLabel={ds.y}
              label={`${ds.title}: ${ds.points.length} real data points.`}
            />
            <div className="mt-2">
              <HoldRoom
                shown={revealed ? reveal(scene.picked!, true) : question}
                held={revealed ? question : reveal(MODEL_ORDER.find((m) => m !== ds.answer)!, false)}
              />
            </div>
          </>
        ) : (
          <p className="text-ink-soft text-[0.9375rem]">Press Play to start.</p>
        )}
      </div>
    </GameShell>
  );
}
