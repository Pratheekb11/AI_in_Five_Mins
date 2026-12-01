"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  type CostScene,
  costOf,
  costRule,
  current,
  cutLabel,
  JOBS,
  type LossData,
  newScene,
  next,
  pct,
  pick,
  type Round,
  ROUND_SIZE,
  start as deal,
  truthP,
  verdict,
} from "@/lib/game/costOfSure";

/**
 * Cost of Sure. Two rounds show three held-out texts and ask which costs the
 * most loss; two show one filter at four cut-offs and a job that prices its
 * mistakes, and ask which cut-off to ship. Every number is measured on the
 * same 1,115 texts.
 */

const rolls = () => Array.from({ length: 16 }, () => Math.random());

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
              {/* Held in place but unseen until the pick: reading the bar against the label is the round. */}
              <span className={`data mt-1 flex justify-between text-[0.8125rem] ${revealed ? "" : "invisible"}`} aria-hidden={!revealed}>
                <span className={ok ? "text-teal-text" : "text-pink-text"}>{ok ? "right side" : "wrong side"}</span>
                <span className="font-bold">loss {x.loss.toFixed(2)}</span>
              </span>
            </button>
          );
        })}
      </div>
    ) : (
      <div className="space-y-1.5">
        <div className="data text-ink-faint grid grid-cols-[3.5rem_1fr_1fr_1fr_2.75rem] gap-x-2 px-2 text-[0.875rem] leading-tight sm:grid-cols-[4.5rem_1fr_1fr_1fr_3.5rem]">
          <span>flag over</span>
          <span>spam through</span>
          <span>real flagged</span>
          <span>accuracy</span>
          <span className="text-right">cost</span>
        </div>
        {round.options.map((o, i) => (
          <button
            key={o.cut}
            type="button"
            disabled={revealed}
            onClick={() => choose(i)}
            className={`tap plate data grid w-full cursor-pointer grid-cols-[3.5rem_1fr_1fr_1fr_2.75rem] gap-x-2 px-2 py-2 text-left text-[0.9375rem] disabled:cursor-default sm:grid-cols-[4.5rem_1fr_1fr_1fr_3.5rem] ${ring(round, i)}`}
          >
            <span className="font-bold">{cutLabel(o.cut)}</span>
            <span>{data.split.testSpam - o.caught}</span>
            <span>{o.falseAlarms}</span>
            <span>{o.accuracy.toFixed(1)}%</span>
            <span className={`text-right font-bold ${revealed && i === round.answer ? "text-teal-text" : ""}`}>
              {revealed ? costOf(o, round.job, data.split.testSpam) : "?"}
            </span>
          </button>
        ))}
      </div>
    );

  const reveal = (round: Round, choice: number, live: boolean) => {
    const ok = choice === round.answer;
    const v = verdict(data, round, choice);
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        aria-live={live ? "polite" : undefined}
        className="flex flex-col sm:block"
      >
        <p className="order-1 mt-3 text-[1rem] leading-snug font-semibold">
          <span className={ok ? "text-teal-text" : "text-pink-text"}>{ok ? "Right. " : "Not quite. "}</span>
          {v.line}
        </p>
        <details className="text-ink-soft order-3 mt-2 text-[0.9375rem] leading-snug sm:hidden">
          <summary className="label cursor-pointer">The numbers</summary>
          <p className="mt-1">{v.detail}</p>
        </details>
        <p className="text-ink-soft order-3 mt-1.5 hidden text-[0.9375rem] leading-snug sm:block">{v.detail}</p>
        <button
          type="button"
          onClick={carryOn}
          className="plate misreg btn-primary font-display order-2 mt-3 self-start px-5 py-2 font-bold sm:py-2.5"
        >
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
          Three texts the {model(round.model).label.toLowerCase()} never saw: what each really is, and how sure it
          is that each is spam. Which adds most to its loss?
        </p>
      </>
    ) : (
      <>
        <p className="label text-ink-faint mb-0.5">Pick the cut-off · {model(round.model).label.toLowerCase()}</p>
        <p className="display-md mb-1">{JOBS[round.job].title}</p>
        <p className="mb-1 text-[0.9375rem] leading-snug">
          It flags a text when it is more than so sure it is spam. {JOBS[round.job].prompt}
        </p>
        <p className="data mb-3 text-[0.9375rem]">{costRule(round.job)}. Lowest wins.</p>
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
          "Two rounds give a job, what each kind of mistake costs it, and one filter at four cut-offs. Which costs least?",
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
            <li><strong>Loss charges the bet on the truth.</strong> 90% on the truth costs 0.11, 10% costs 2.3, 1% costs 4.6. Sure and wrong costs most; accuracy cannot tell sure from unsure.</li>
            <li><strong>When loss jumps, read the costliest examples first.</strong> Here five texts carried {Math.round(data.costliestShare * 100)}% of it, and {data.costliest.filter((x) => x.joke).length} are jokes labelled spam: a wrong label, or a joke service? Only reading tells you.</li>
            <li><strong>Price the two mistakes, then pick the cheapest cut-off.</strong> Accuracy prices them the same. Loss grades the scores at every cut-off; accuracy grades one.</li>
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
