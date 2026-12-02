"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { WORKING_LINES } from "@/lib/nimoReactions";
import { HoldRoom } from "@/components/game/HoldRoom";
import { LossChart, type LossLine } from "@/components/machines/LossChart";
import { useIsPhone } from "@/lib/useMedia";
import {
  amongText,
  CHEAT_SHEET,
  consequence,
  current,
  diagnosis,
  finalOf,
  type Fix,
  FIX_ORDER,
  FIXES,
  type FixScene,
  newScene,
  next,
  pick,
  RIGHT_FIX,
  ROUND_SIZE,
  type Run,
  start as deal,
  stopStep,
  type WriteData,
} from "@/lib/game/fixTheRun";

/**
 * Fix the Run. A real training run draws itself; say what you would change;
 * the real run with exactly your change draws over it, right or wrong.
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

const rolls = () => Array.from({ length: 24 }, () => Math.random());
const fmt = (n: number) => n.toLocaleString("en-GB");

/** The one setting that differs, in plain numbers. */
function changeText(run: Run, after: Run): string {
  if (after.trainChars !== run.trainChars)
    return `practice text ${fmt(run.trainChars)} → ${fmt(after.trainChars)} characters`;
  return `learning rate ${run.learningRate} → ${after.learningRate}`;
}

/** A sample with the stretches it copied from its practice text marked. */
function Marked({ text, spans }: { text: string; spans: [number, number][] }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  spans.forEach(([a, b], i) => {
    if (a > at) parts.push(text.slice(at, a));
    parts.push(
      <mark key={i} className="bg-pink-wash text-pink-text rounded-[2px] font-bold">
        {text.slice(a, b)}
      </mark>,
    );
    at = b;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

function linesFor(
  run: Run,
  mine: Run | null,
  right: Run | null,
  revealed: boolean,
): LossLine[] {
  const lines: LossLine[] = [
    { id: `${run.id}-train`, points: run.curve.map(([s, t]) => [s, t]), ink: "blue", draw: true },
    {
      id: `${run.id}-unseen`,
      points: run.curve.map(([s, , h]) => [s, h]),
      ink: "pink",
      draw: true,
      delay: 0.15,
    },
  ];
  if (!revealed) return lines;
  if (mine && mine.id !== run.id && mine.id !== right?.id)
    lines.push({
      id: `${mine.id}-mine`,
      points: mine.curve.map(([s, , h]) => [s, h]),
      ink: "ink",
      dashed: true,
    });
  if (right && right.id !== run.id)
    lines.push({
      id: `${right.id}-right`,
      points: right.curve.map(([s, , h]) => [s, h]),
      ink: "teal",
      draw: true,
      delay: 0.3,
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
  const revealed = scene.picked !== null;
  const answer = run?.kind ? RIGHT_FIX[run.kind] : null;
  const correct = revealed && scene.picked === answer;
  const right = data && run && answer ? consequence(data, run, answer).run : null;
  const mine = data && run && scene.picked ? consequence(data, run, scene.picked).run : null;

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
          <span className="block text-[0.9375rem] font-semibold">{FIXES[f].label}</span>
          <span className="text-ink-soft block text-[0.8125rem]">{FIXES[f].term}</span>
        </button>
      ))}
    </div>
  );

  const reveal = (choice: Fix, live: boolean) => {
    if (!run || !answer || !data) return null;
    const ok = choice === answer;
    const c = consequence(data, run, choice);
    const fixRun = consequence(data, run, answer).run;
    const before = finalOf(run)[2];
    const outcome = (after: Run) => `new text ended ${amongText(finalOf(after)[2], data.blind)}.`;
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        aria-live={live ? "polite" : undefined}
      >
        <p className={`mb-1.5 text-[0.9375rem] leading-snug font-semibold ${ok ? "text-teal-text" : "text-pink-text"}`}>
          {ok ? "Right. " : "Not quite. "}
          {diagnosis(run)}
        </p>

        <div className="mb-2 space-y-1 text-[0.8125rem] leading-snug sm:text-[0.875rem]">
          {choice !== "nothing" ? (
            <p>
              <strong className={ok ? "text-teal-text" : undefined}>Your change</strong>
              {c.run ? (
                <>
                  , {changeText(run, c.run)}: {outcome(c.run)}
                </>
              ) : (
                <>: {c.note}</>
              )}
            </p>
          ) : !ok ? (
            <p>
              <strong>Your call</strong>: keep it. It would have stayed{" "}
              {amongText(before, data.blind)}.
            </p>
          ) : null}
          {!ok && fixRun && fixRun.id !== run.id ? (
            <p>
              <strong className="text-teal-text">The fix</strong>, {changeText(run, fixRun)}:{" "}
              {outcome(fixRun)}
            </p>
          ) : null}
          {run.kind === "memorise" ? (
            <div className="bg-paper-raised border-ink/15 rounded-[2px] border px-2 py-1">
              <p className="data line-clamp-2 break-words sm:line-clamp-3">
                <span className="label text-pink-text mr-1.5">It recited</span>
                <Marked text={run.text} spans={run.copied.spans} />
              </p>
            </div>
          ) : run.kind === "big" ? (
            <div className="bg-paper-raised border-ink/15 rounded-[2px] border px-2 py-1">
              <p className="data line-clamp-2 break-words">
                <span className="label text-pink-text mr-1.5">It wrote</span>
                {run.text}
              </p>
            </div>
          ) : null}
          {run.kind === "memorise" ? (
            <p className="text-ink-faint text-[0.75rem]">
              Pink: {run.copied.chars} of {run.text.length} characters copied
              word for word from its practice text.
            </p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={carryOn}
          className="plate misreg btn-primary font-display px-5 py-2 font-bold sm:py-2.5"
        >
          {scene.at + 1 >= scene.rounds.length ? "See your cheat sheet" : "Next run"}
        </button>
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
  const showMine = revealed && mine && mine.id !== run?.id && mine.id !== right?.id;
  const showRight = revealed && right && right.id !== run?.id;

  return (
    <GameShell
      voice={WORKING_LINES}
      gameId="fix-the-run"
      name="Fix the Run"
      instruction="A real model is learning to write. Read its curve and say what you would change."
      howToPlay={{
        goal: "Say what each training run needs.",
        steps: [
          "Watch the curve draw itself. Lower is better.",
          "Pick what you would change.",
          "See the real run with your change.",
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
            {CHEAT_SHEET.map((c) => (
              <li key={c.kind}>
                <strong>{c.shape}:</strong> {c.fix}
              </li>
            ))}
          </ul>
        </div>
      }
      footer={
        data ? (
          <>
            Every curve is a real run of a {fmt(data.model.params)}-knob model
            trained in this site&rsquo;s own build on {data.corpus.title}. Each
            point is measured on the same {fmt(data.model.evalPositions)} positions.
          </>
        ) : failed ? (
          <>The game did not load.</>
        ) : (
          <>Loading…</>
        )
      }
    >
      <div className="p-3 sm:p-5 md:p-6">
        {run && data && end ? (
          <>
            <p className="text-ink-soft mb-1.5 text-[0.875rem] leading-snug sm:text-[0.9375rem]">
              A real model learning <em>Alice in Wonderland</em>, one letter at
              a time. Blue: tested on its practice text. Pink: tested on text
              it never sees.
            </p>
            <div className="mb-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[0.75rem] font-semibold">
              <span className="text-blue-text inline-flex items-center gap-1"><span aria-hidden="true" className="bg-blue inline-block h-0.5 w-3.5" />practice text</span>
              <span className="text-pink-text inline-flex items-center gap-1"><span aria-hidden="true" className="bg-pink inline-block h-0.5 w-3.5" />new text</span>
              {showMine ? (
                <span className="text-ink inline-flex items-center gap-1"><span aria-hidden="true" className="border-ink inline-block w-3.5 border-t-2 border-dashed" />your change</span>
              ) : null}
              {showRight ? (
                <span className="text-teal-text inline-flex items-center gap-1"><span aria-hidden="true" className="bg-teal inline-block h-0.5 w-3.5" />the fix</span>
              ) : null}
            </div>
            <LossChart
              key={run.id}
              lines={linesFor(run, mine, right, revealed)}
              blind={data.blind}
              steps={data.model.steps}
              height={phone ? 135 : 190}
              marker={
                revealed && run.kind === "memorise"
                  ? { step: stopStep(run), text: "stop here" }
                  : undefined
              }
              label={`Training run ending at ${end[1]} on practice text and ${end[2]} on new text; guessing blind is ${data.blind}.`}
            />
            {!revealed ? (
              <p className="text-ink-soft mt-1 mb-2 text-[0.8125rem] leading-snug">
                At the end, as unsure as: <span className="text-blue-text font-semibold">practice,{" "}
                {amongText(end[1], data.blind)}</span>;{" "}
                <span className="text-pink-text font-semibold">new text,{" "}
                {amongText(end[2], data.blind)}</span>. Blind is 1 of{" "}
                {data.corpus.alphabet.length}.
              </p>
            ) : null}
            <div className="mt-2">
              <HoldRoom
                shown={revealed ? reveal(scene.picked!, true) : question}
                held={revealed ? question : answer ? reveal(FIX_ORDER.find((f) => f !== answer)!, false) : null}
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
