"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  type CostScene,
  current,
  cutLabel,
  JOBS,
  type LossData,
  newScene,
  next,
  pick,
  type Round,
  ROUND_SIZE,
  start as deal,
  truthP,
  verdict,
} from "@/lib/game/costOfSure";

/**
 * Cost of Sure. Two rounds show three held-out texts and ask which costs the
 * most loss; two show one filter at four cut-offs and a job, and ask which
 * cut-off to ship. Every number is measured on the same 1,115 texts.
 */

const rolls = () => Array.from({ length: 16 }, () => Math.random());
const pct = (p: number) => {
  const v = p * 100;
  return v >= 99.95 || v < 0.05 ? `${v.toFixed(2)}%` : `${v.toFixed(1)}%`;
};

export function CostOfSure({ initialData: data }: { initialData: LossData }) {
  const [scene, setScene] = useState<CostScene>(() => newScene());
  const [playing, setPlaying] = useState(false);

  const begin = useCallback(() => {
    setScene(deal(data, rolls()));
    setPlaying(true);
  }, [data]);
  const choose = useCallback((i: number) => setScene((s) => pick(s, i)), []);
  const carryOn = useCallback(() => setScene((s) => next(s)), []);

  const r = current(scene);
  const revealed = scene.picked !== null;
  const correct = revealed && r && scene.picked === r.answer;
  const count = (round: Round) => (round.kind === "texts" ? 3 : 4);
  const model = (id: string) => data.models.find((m) => m.id === id)!;

  useEffect(() => {
    if (!playing || scene.done || !r) return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= count(r)) choose(n - 1);
      else if (e.key === "Enter" || e.key === " ") carryOn();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, scene.done, r, choose, carryOn]);

  const ring = (round: Round, i: number) =>
    !revealed ? "hover:border-ink" : i === round.answer ? "border-teal" : i === scene.picked ? "border-pink" : "opacity-60";

  const board = (round: Round) =>
    round.kind === "texts" ? (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {round.texts.map((x, i) => {
          const ok = truthP(x) > 0.5;
          return (
            <button
              key={x.body}
              type="button"
              disabled={revealed}
              onClick={() => choose(i)}
              className={`tap plate cursor-pointer p-2 text-left leading-snug disabled:cursor-default ${ring(round, i)}`}
            >
              <span className="label text-ink-faint block">{i + 1}</span>
              <span className="line-clamp-2 block text-[0.875rem] sm:line-clamp-3">{x.body}</span>
              <span className="mt-1.5 flex items-center gap-2">
                <span className={`label w-9 shrink-0 ${x.spam ? "text-pink-text" : "text-teal-text"}`}>{x.spam ? "spam" : "real"}</span>
                <span className="bg-paper-sunk relative block h-3 grow">
                  <span className="bg-pink absolute inset-y-0 left-0 block" style={{ width: `${x.p * 100}%` }} />
                  <span className="bg-ink absolute inset-y-[-3px] left-1/2 block w-px" aria-hidden />
                </span>
                <span className="data w-14 shrink-0 text-right text-[0.8125rem]">{pct(x.p)}</span>
              </span>
              <span className="data mt-1 flex justify-between text-[0.8125rem]">
                <span className={ok ? "text-teal-text" : "text-pink-text"}>{ok ? "right side" : "wrong side"}</span>
                {revealed && <span className="font-bold">loss {x.loss.toFixed(2)}</span>}
              </span>
            </button>
          );
        })}
      </div>
    ) : (
      <div className="space-y-1.5">
        <div className="data text-ink-faint grid grid-cols-[4.5rem_1fr_1fr_1fr] gap-x-2 px-2 text-[0.75rem]">
          <span>flag over</span>
          <span>spam caught</span>
          <span>real flagged</span>
          <span>accuracy</span>
        </div>
        {round.options.map((o, i) => (
          <button
            key={o.cut}
            type="button"
            disabled={revealed}
            onClick={() => choose(i)}
            className={`tap plate data grid w-full cursor-pointer grid-cols-[4.5rem_1fr_1fr_1fr] gap-x-2 px-2 py-2 text-left text-[0.875rem] disabled:cursor-default ${ring(round, i)}`}
          >
            <span className="font-bold">{cutLabel(o.cut)}</span>
            <span>
              {o.caught} of {data.split.testSpam}
            </span>
            <span className={revealed && o.falseAlarms > JOBS[round.job].limit ? "text-pink-text font-bold" : ""}>{o.falseAlarms}</span>
            <span>{o.accuracy.toFixed(2)}%</span>
          </button>
        ))}
      </div>
    );

  const reveal = (round: Round, choice: number, live: boolean) => {
    const ok = choice === round.answer;
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} aria-live={live ? "polite" : undefined}>
        <p className="mt-3 text-[0.875rem] leading-snug sm:text-[0.9375rem]">
          <span className={`font-semibold ${ok ? "text-teal-text" : "text-pink-text"}`}>
            {ok ? "Right. " : `You picked ${choice + 1}; it was ${round.answer + 1}. `}
          </span>
          {verdict(data, round, choice)}
        </p>
        <button type="button" onClick={carryOn} className="plate misreg btn-primary font-display mt-3 px-5 py-2 font-bold sm:py-2.5">
          {scene.at + 1 >= scene.rounds.length ? "See the rules" : "Next"}
        </button>
      </motion.div>
    );
  };

  const prompt = (round: Round) =>
    round.kind === "texts" ? (
      <>
        <p className="label text-ink-faint mb-0.5">Which costs the most loss?</p>
        <p className="mb-3 text-[0.9375rem] leading-snug">
          Three texts the filter never saw: what each really is, and how sure the filter is that it is spam. Which adds
          most to the loss?
        </p>
      </>
    ) : (
      <>
        <p className="label text-ink-faint mb-0.5">Pick the cut-off · {model(round.model).label.toLowerCase()}</p>
        <p className="display-md mb-1">{JOBS[round.job].title}</p>
        <p className="mb-3 text-[0.9375rem] leading-snug">
          The filter flags a text when it is more than so sure it is spam. {JOBS[round.job].prompt}
        </p>
      </>
    );

  const hint = <p className="text-ink-faint mt-3 text-[0.8125rem]">Tap one, or press 1 to {r ? count(r) : 3}.</p>;
  const wrong = (round: Round) => (round.answer + 1) % count(round);

  return (
    <GameShell
      voice={WORKING_LINES}
      gameId="cost-of-sure"
      name="Cost of Sure"
      instruction="Find the text that costs most, then set the cut-off the job needs."
      howToPlay={{
        goal: "Read loss the way training reads it, and pick a cut-off the way a job needs it.",
        steps: [
          "Two rounds show three texts with the filter's spam probability. Which one adds the most to the loss?",
          "Two rounds give a job and one filter at four cut-offs. Which cut-off do you ship?",
          "Every reveal shows what your pick measured on the same 1,115 held-back texts.",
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
        { label: "Round", value: `${Math.min(scene.at + 1, Math.max(scene.rounds.length, 1))}/${scene.rounds.length || ROUND_SIZE}` },
      ]}
      again={
        <div className="max-w-md text-left">
          <p className="display-md mb-3">
            {scene.right} of {scene.rounds.length} right
          </p>
          <p className="label text-ink-faint mb-2">Which number, when</p>
          <ul className="space-y-1.5 text-[0.9375rem] leading-snug">
            <li><strong>Loss charges minus the log of the bet on the truth.</strong> Sure and wrong costs most; accuracy cannot tell sure from unsure.</li>
            <li><strong>When loss jumps, read the costliest examples first.</strong> Here five texts carried {Math.round(data.costliestShare * 100)}% of it, and some were mislabelled jokes.</li>
            <li><strong>Pick the cut-off for the job.</strong> The loosest one that keeps the job&rsquo;s rule; the most accurate one is often not it.</li>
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
            {board(r)}
            <HoldRoom shown={revealed ? reveal(r, scene.picked!, true) : hint} held={revealed ? hint : reveal(r, wrong(r), false)} />
          </>
        ) : (
          <p className="text-ink-soft text-[0.9375rem]">Press Play to start.</p>
        )}
      </div>
    </GameShell>
  );
}
