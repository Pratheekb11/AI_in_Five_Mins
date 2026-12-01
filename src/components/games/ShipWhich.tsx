"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { RunCurves } from "@/components/machines/RunCurves";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  type Choice,
  current,
  JOBS,
  type LossData,
  type Model,
  newScene,
  next,
  pick,
  READING_ORDER,
  READINGS,
  type Round,
  ROUND_SIZE,
  type ShipScene,
  type Side,
  start as deal,
  verdict,
} from "@/lib/game/shipWhich";

/**
 * Ship Which. Two rounds show two checkpoints of one training run and ask what
 * happened between them; two give a job and two spam filters and ask which to
 * ship. Every number is measured on the same 1,115 held-back texts.
 */

const rolls = () => Array.from({ length: 10 }, () => Math.random());
const fmt = (n: number) => n.toLocaleString("en-GB");
const SIDES: Side[] = ["a", "b"];

function Card({ m, side, d, glow }: { m: Model; side: Side; d: LossData; glow?: "good" | "bad" }) {
  const ring = glow === "good" ? "border-teal" : glow === "bad" ? "border-pink" : "border-ink/20";
  return (
    <div className={`rounded-[2px] border-2 p-2 text-left ${ring}`}>
      <p className="label text-ink-faint">Filter {side.toUpperCase()}</p>
      <dl className="data mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-[0.8125rem] leading-snug">
        <dt className="text-ink-faint">accuracy</dt>
        <dd className="font-bold">{m.accuracy.toFixed(2)}%</dd>
        <dt className="text-ink-faint">spam caught</dt>
        <dd>
          {m.caught} of {d.split.testSpam}
        </dd>
        <dt className="text-ink-faint">real flagged</dt>
        <dd>{m.falseAlarms}</dd>
        <dt className="text-ink-faint">loss</dt>
        <dd>{m.loss.toFixed(4)}</dd>
      </dl>
    </div>
  );
}

export function ShipWhich({ initialData: data }: { initialData: LossData }) {
  const [scene, setScene] = useState<ShipScene>(() => newScene());
  const [playing, setPlaying] = useState(false);

  const begin = useCallback(() => {
    setScene(deal(data, rolls()));
    setPlaying(true);
  }, [data]);
  const choose = useCallback((c: Choice) => setScene((s) => pick(s, c)), []);
  const carryOn = useCallback(() => setScene((s) => next(s)), []);

  const r = current(scene);
  const revealed = scene.picked !== null;
  const correct = revealed && r && scene.picked === r.answer;
  const ids = (round: Round): Choice[] => (round.kind === "run" ? READING_ORDER : SIDES);

  useEffect(() => {
    if (!playing || scene.done || !r) return;
    const list = ids(r);
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= list.length) choose(list[n - 1]);
      else if (e.key === "Enter" || e.key === " ") carryOn();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, scene.done, r, choose, carryOn]);

  const question = (round: Round) =>
    round.kind === "run" ? (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {READING_ORDER.map((c, i) => (
          <button
            key={c}
            type="button"
            onClick={() => choose(c)}
            className="tap plate hover:border-ink cursor-pointer px-3 py-2 text-left leading-snug sm:px-4 sm:py-3"
          >
            <span className="label text-ink-faint block">{i + 1}</span>
            <span className="block text-[0.9375rem] font-semibold">{READINGS[c].label}</span>
            <span className="text-ink-soft block text-[0.8125rem]">{READINGS[c].detail}</span>
          </button>
        ))}
      </div>
    ) : (
      <div className="grid grid-cols-2 gap-2">
        {SIDES.map((s, i) => (
          <button
            key={s}
            type="button"
            onClick={() => choose(s)}
            className="tap plate hover:border-ink cursor-pointer px-3 py-2 text-left font-semibold leading-snug sm:py-2.5"
          >
            <span className="label text-ink-faint mr-1">{i + 1}</span> Ship {s.toUpperCase()}
          </button>
        ))}
      </div>
    );

  const reveal = (round: Round, choice: Choice, live: boolean) => {
    const ok = choice === round.answer;
    const name =
      round.kind === "run" ? READINGS[round.answer].label.toLowerCase() : `ship ${round.answer.toUpperCase()}`;
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} aria-live={live ? "polite" : undefined}>
        <p className="mb-2 text-[0.875rem] leading-snug sm:text-[0.9375rem]">
          <span className={`font-semibold ${ok ? "text-teal-text" : "text-pink-text"}`}>
            {ok ? `Right: ${name}. ` : `Not this time: ${name}. `}
          </span>
          {verdict(data, round, choice)}
        </p>
        {round.kind === "run" && <RunCurves run={data.runs[round.run]} marks={[round.from.passes, round.to.passes]} />}
        <button type="button" onClick={carryOn} className="plate misreg btn-primary font-display mt-3 px-5 py-2 font-bold sm:py-2.5">
          {scene.at + 1 >= scene.rounds.length ? "See the rules" : "Next"}
        </button>
      </motion.div>
    );
  };

  const prompt = (round: Round) =>
    round.kind === "run" ? (
      <>
        <p className="label text-ink-faint mb-0.5">Read the run</p>
        <p className="display-md mb-1">
          {fmt(round.from.passes)} to {fmt(round.to.passes)} passes
        </p>
        <p className="mb-2 text-[0.9375rem] leading-snug">One spam filter, still training. On the 1,115 held-back texts:</p>
        <table className="data mb-3 w-full max-w-sm text-[0.875rem]">
          <thead>
            <tr className="text-ink-faint text-left text-[0.75rem]">
              <th className="font-normal">passes</th>
              <th className="font-normal">accuracy</th>
              <th className="font-normal">loss</th>
            </tr>
          </thead>
          <tbody>
            {[round.from, round.to].map((p) => (
              <tr key={p.passes}>
                <td>{fmt(p.passes)}</td>
                <td>{p.test.accuracy.toFixed(2)}%</td>
                <td>{p.test.loss.toFixed(4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    ) : (
      <>
        <p className="label text-ink-faint mb-0.5">Which do you ship?</p>
        <p className="display-md mb-1">{JOBS[round.job].title}</p>
        <p className="mb-2 text-[0.9375rem] leading-snug">{JOBS[round.job].prompt}</p>
        <div className="mb-3 grid grid-cols-2 gap-2">
          {SIDES.map((s) => (
            <Card
              key={s}
              m={round[s]}
              side={s}
              d={data}
              glow={revealed ? (s === round.answer ? "good" : "bad") : undefined}
            />
          ))}
        </div>
      </>
    );

  const wrong = (round: Round): Choice => ids(round).find((c) => c !== round.answer)!;

  return (
    <GameShell
      voice={WORKING_LINES}
      gameId="ship-which"
      name="Ship Which"
      instruction="Read a training run, then pick the filter the job needs. Accuracy alone will not tell you."
      howToPlay={{
        goal: "Make the calls an engineer makes from accuracy and loss.",
        steps: [
          "Two rounds show one filter at two points in training. Is it still learning, or getting overconfident?",
          "Two rounds give you a job and two filters. Which one do you ship?",
          "Every reveal shows what happened, measured on the same 1,115 held-back texts.",
        ],
        controls: "Tap or click, or press 1 to 3.",
        scoring: "100 points for each right call.",
      }}
      phase={!playing ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={scene.score}
      streak={scene.streak}
      mood={!revealed ? "think" : correct ? "cheer" : "wince"}
      readouts={[
        { label: "Score", value: scene.score, accent: true },
        { label: "Round", value: `${Math.min(scene.at + 1, Math.max(scene.rounds.length, 1))}/${scene.rounds.length || ROUND_SIZE}` },
      ]}
      again={
        <div className="max-w-md text-left">
          <p className="display-md mb-3">
            {scene.right} of {scene.rounds.length} right
          </p>
          <p className="label text-ink-faint mb-2">Which number, when</p>
          <ul className="space-y-1.5 text-[0.9375rem] leading-snug">
            <li><strong>Training: watch held-out loss.</strong> Accuracy only sees which side of 50% a text lands on.</li>
            <li><strong>Loss falling, accuracy flat:</strong> still learning. <strong>Accuracy up, loss up:</strong> getting overconfident.</li>
            <li><strong>Shipping: count the mistake the job pays for.</strong> False alarms when it deletes, misses when a person checks, loss when the score itself is shown.</li>
            <li><strong>Never report accuracy alone.</strong> Flagging nothing scores {data.flagNothing.accuracy.toFixed(1)}% here.</li>
          </ul>
        </div>
      }
      footer={<>Every number is measured in this site&rsquo;s build on the SMS Spam Collection, scored on the same 1,115 held-back texts.</>}
    >
      <div className="p-3 sm:p-5 md:p-6">
        {r ? (
          <>
            {prompt(r)}
            <HoldRoom
              shown={revealed ? reveal(r, scene.picked!, true) : question(r)}
              held={revealed ? question(r) : reveal(r, wrong(r), false)}
            />
          </>
        ) : (
          <p className="text-ink-soft text-[0.9375rem]">Press Play to start.</p>
        )}
      </div>
    </GameShell>
  );
}
