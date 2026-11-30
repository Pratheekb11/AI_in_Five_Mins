"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { LossChart, type LossLine } from "@/components/machines/LossChart";
import { useIsPhone } from "@/lib/useMedia";
import {
  current,
  DIAGNOSIS,
  finalOf,
  type Fix,
  FIX_ORDER,
  FIXES,
  fixedRunFor,
  type FixScene,
  newScene,
  next,
  pick,
  RIGHT_FIX,
  ROUND_SIZE,
  type Run,
  start as deal,
  type WriteData,
} from "@/lib/game/fixTheRun";

/**
 * Fix the Run. A real training run draws itself; say what you would change;
 * the real run with exactly that change draws over it.
 */

let cached: Promise<WriteData> | null = null;

function loadWrite(): Promise<WriteData> {
  if (!cached) {
    cached = fetch("/data/write.json").then((r) => {
      if (!r.ok) throw new Error(`write: ${r.status}`);
      return r.json() as Promise<WriteData>;
    });
  }
  return cached;
}

const rolls = () => Array.from({ length: 12 }, () => Math.random());

/** The change that turned the run into its fixed twin, in plain numbers. */
function changeLine(run: Run, fixed: Run): string {
  if (run.kind === "memorise")
    return `Practice text ${run.trainChars.toLocaleString("en-GB")} → ${fixed.trainChars.toLocaleString("en-GB")} characters. Nothing else changed.`;
  return `Learning rate ${run.learningRate} → ${fixed.learningRate}. Nothing else changed.`;
}

function linesFor(run: Run, fixed: Run | undefined, revealed: boolean): LossLine[] {
  const lines: LossLine[] = [
    {
      id: `${run.id}-train`,
      points: run.curve.map(([s, t]) => [s, t]),
      ink: "blue",
      draw: true,
    },
    {
      id: `${run.id}-unseen`,
      points: run.curve.map(([s, , h]) => [s, h]),
      ink: "pink",
      draw: true,
      delay: 0.15,
    },
  ];
  if (revealed && fixed && fixed.id !== run.id)
    lines.push({
      id: `${run.id}-fixed`,
      points: fixed.curve.map(([s, , h]) => [s, h]),
      ink: "teal",
      draw: true,
    });
  return lines;
}

export function FixTheRun({
  initialData,
  initialScene,
}: {
  initialData?: WriteData;
  initialScene?: FixScene;
} = {}) {
  const [data, setData] = useState<WriteData | null>(initialData ?? null);
  const [failed, setFailed] = useState(false);
  const [scene, setScene] = useState<FixScene>(() => initialScene ?? newScene());
  const [playing, setPlaying] = useState(!!initialScene);
  const phone = useIsPhone();

  useEffect(() => {
    if (initialScene) return;
    let alive = true;
    (async () => {
      const d = initialData ?? (await loadWrite().catch(() => null));
      if (!alive) return;
      if (!d) {
        setFailed(true);
        return;
      }
      if (!initialData) setData(d);
      setScene(deal(d, rolls()));
      setPlaying(true);
    })();
    return () => {
      alive = false;
    };
  }, [initialData, initialScene]);

  const begin = useCallback(() => {
    if (!data) return;
    setScene(deal(data, rolls()));
    setPlaying(true);
  }, [data]);

  const choose = useCallback((f: Fix) => setScene((s) => pick(s, f)), []);
  const carryOn = useCallback(() => setScene((s) => next(s)), []);

  const run = current(scene);
  const fixed = data && run ? fixedRunFor(data, run) : undefined;
  const revealed = scene.picked !== null;
  const answer = run ? RIGHT_FIX[run.kind] : null;
  const correct = revealed && scene.picked === answer;

  const question = (
    <div className="grid grid-cols-2 gap-2">
      {FIX_ORDER.map((f, i) => (
        <button
          key={f}
          type="button"
          onClick={() => choose(f)}
          className="tap plate hover:border-ink cursor-pointer px-3 py-2.5 text-left leading-snug sm:px-4 sm:py-3"
        >
          <span className="label text-ink-faint block">{i + 1}</span>
          <span className="block text-[0.9375rem] font-semibold">
            {FIXES[f].label}
          </span>
          <span className="text-ink-soft block text-[0.8125rem]">
            {FIXES[f].term}
          </span>
        </button>
      ))}
    </div>
  );

  const reveal = (choice: Fix, live: boolean) => {
    if (!run || !answer || !fixed) return null;
    const ok = choice === answer;
    const changed = fixed.id !== run.id;
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        aria-live={live ? "polite" : undefined}
        className="flex flex-col sm:block"
      >
        <p
          className={`order-1 mb-1 text-[0.9375rem] font-semibold ${
            ok ? "text-teal-text" : "text-pink-text"
          }`}
        >
          {ok ? "Right. " : "Not quite. "}
          {DIAGNOSIS[run.kind]}
        </p>

        <div className="order-3 mt-2 space-y-1.5 sm:order-2 sm:mb-3">
          <p className="data bg-pink-wash/60 border-pink/30 line-clamp-1 rounded-[2px] border px-2 py-1 text-[0.8125rem] leading-snug break-words sm:line-clamp-2">
            <span className="label text-pink-text mr-1.5">It wrote</span>
            {run.text}
          </p>
          {changed ? (
            <>
              <p className="data bg-teal-wash border-teal/40 line-clamp-1 rounded-[2px] border px-2 py-1 text-[0.8125rem] leading-snug break-words sm:line-clamp-2">
                <span className="label text-teal-text mr-1.5">Fixed</span>
                {fixed.text}
              </p>
              <p className="text-ink-faint text-[0.75rem] leading-snug">
                {changeLine(run, fixed)}
              </p>
            </>
          ) : null}
        </div>

        <div className="order-2 sm:order-3">
          <button
            type="button"
            onClick={carryOn}
            className="plate misreg btn-primary font-display mt-1 px-5 py-2 font-bold sm:py-2.5"
          >
            {scene.at + 1 >= scene.rounds.length ? "See your cheat sheet" : "Next run"}
          </button>
        </div>
      </motion.div>
    );
  };

  useEffect(() => {
    if (!playing || scene.done) return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= 4) choose(FIX_ORDER[n - 1]);
      else if (e.key === "Enter" || e.key === " ") carryOn();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, scene.done, choose, carryOn]);

  const end = run ? finalOf(run) : null;

  return (
    <GameShell
      gameId="fix-the-run"
      name="Fix the Run"
      instruction="A real model is learning to write. Read its curve and say what you would change."
      howToPlay={{
        goal: "Say what each training run needs.",
        steps: [
          "Watch the curve draw itself. Lower is better.",
          "Pick what you would change.",
          "Watch the real run with that change.",
        ],
        controls: "Tap or click, or press 1 to 4.",
        scoring: "100 points for each right call.",
      }}
      startLabel={data ? "Play" : "Loading…"}
      phase={!playing ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={scene.score}
      streak={scene.streak}
      mood={!revealed ? "think" : correct ? "cheer" : "wince"}
      readouts={[
        { label: "Score", value: scene.score, accent: true },
        {
          label: "Run",
          value: `${Math.min(scene.at + 1, Math.max(scene.rounds.length, 1))}/${
            scene.rounds.length || ROUND_SIZE
          }`,
        },
      ]}
      again={
        <div className="max-w-md text-left">
          <p className="display-md mb-3">
            {scene.right} of {scene.rounds.length} fixed
          </p>
          <p className="label text-ink-faint mb-2">Your cheat sheet</p>
          <ul className="space-y-1.5 text-[0.9375rem] leading-snug">
            <li>
              <strong>Shoots above the dashed line:</strong> steps too big.
              Lower the learning rate.
            </li>
            <li>
              <strong>Falls, but still sloping at the end:</strong> steps too
              small. Raise it, or train longer.
            </li>
            <li>
              <strong>Practice falls, new text rises:</strong> memorising. More
              data, or stop where new text was lowest.
            </li>
            <li>
              <strong>Both fall fast, together:</strong> healthy. Leave it.
            </li>
          </ul>
        </div>
      }
      footer={
        data ? (
          <>
            Every curve is a real run of a {data.model.params.toLocaleString("en-GB")}
            -knob model trained in this site&rsquo;s own build on{" "}
            {data.corpus.title}. Loss is measured on{" "}
            {data.model.evalPositions.toLocaleString("en-GB")} positions every{" "}
            {data.model.every} steps.
          </>
        ) : failed ? (
          <>The game did not load.</>
        ) : (
          <>Loading…</>
        )
      }
    >
      <div className="p-3 sm:p-5 md:p-6">
        {run && data ? (
          <>
            <p className="text-ink-soft mb-2 text-[0.875rem] leading-snug sm:text-[0.9375rem]">
              A real model learning to write <em>Alice in Wonderland</em>, one
              letter at a time. Lower means less surprised.
            </p>
            <div className="mb-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[0.75rem] font-semibold">
              <span className="text-blue-text inline-flex items-center gap-1"><span aria-hidden="true" className="bg-blue inline-block h-0.5 w-3.5" />practice text</span>
              <span className="text-pink-text inline-flex items-center gap-1"><span aria-hidden="true" className="bg-pink inline-block h-0.5 w-3.5" />new text</span>
              {revealed && fixed && fixed.id !== run.id ? (
                <span className="text-teal-text inline-flex items-center gap-1"><span aria-hidden="true" className="bg-teal inline-block h-0.5 w-3.5" />after the fix</span>
              ) : null}
            </div>
            <LossChart
              key={run.id}
              lines={linesFor(run, fixed, revealed)}
              blind={data.blind}
              steps={data.model.steps}
              height={phone ? 150 : 190}
              label={`Training run ending at ${end?.[1]} on practice text and ${end?.[2]} on new text; guessing blind is ${data.blind}.`}
            />
            <div className="mt-3">
              <HoldRoom
                shown={revealed ? reveal(scene.picked!, true) : question}
                held={revealed ? question : answer ? reveal(answer, false) : null}
              />
            </div>
          </>
        ) : (
          <p className="text-ink-soft text-[0.9375rem]">
            {failed ? "The game did not load. Try refreshing the page." : "Loading…"}
          </p>
        )}
      </div>
    </GameShell>
  );
}
