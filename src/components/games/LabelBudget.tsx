"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { LabelCurve } from "@/components/machines/LabelCurve";
import { WORKING_LINES } from "@/lib/nimoReactions";
import { useIsPhone } from "@/lib/useMedia";
import {
  answerOf,
  APPROACH,
  type Approach,
  decisive,
  type Choice,
  current,
  type LabelScene,
  type LabelsData,
  newScene,
  next,
  pick,
  type Round,
  ROUND_SIZE,
  SOURCE,
  SOURCE_ORDER,
  start as deal,
  TASKS,
  verdict,
} from "@/lib/game/labelBudget";

/**
 * Label Budget. Three rounds give a real task and ask where its labels would
 * come from; two give a number of spam labels and ask which approach makes
 * fewer mistakes on 1,115 new texts. Every reveal is a measurement.
 */

const rolls = () => Array.from({ length: 8 }, () => Math.random());
const fmt = (n: number) => n.toLocaleString("en-GB");

const APPROACHES: Approach[] = ["scratch", "pretrained"];

export function LabelBudget({ initialData: data }: { initialData: LabelsData }) {
  const [scene, setScene] = useState<LabelScene>(() => newScene());
  const [playing, setPlaying] = useState(false);
  const phone = useIsPhone();

  const begin = useCallback(() => {
    setScene(deal(data, rolls()));
    setPlaying(true);
  }, [data]);
  const choose = useCallback((c: Choice) => setScene((s) => pick(s, c)), []);
  const carryOn = useCallback(() => setScene((s) => next(s)), []);

  const r = current(scene);
  /* Only clear wins count: in between, the draws split. */
  const crossLow = data.curve.filter((x) => decisive(x) && answerOf(x) === "pretrained").at(-1)!.labelled;
  const crossHigh = fmt(data.curve.find((x) => decisive(x) && answerOf(x) === "scratch")!.labelled);
  const revealed = scene.picked !== null;
  const correct = revealed && r && scene.picked === r.answer;
  const choices = (round: Round) =>
    round.kind === "budget"
      ? APPROACHES.map((a) => ({ id: a as Choice, label: APPROACH[a].label, detail: APPROACH[a].detail }))
      : SOURCE_ORDER.map((o) => ({ id: o as Choice, label: SOURCE[o].label, detail: SOURCE[o].detail }));

  useEffect(() => {
    if (!playing || scene.done || !r) return;
    const ids = choices(r).map((c) => c.id);
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= ids.length) choose(ids[n - 1]);
      else if (e.key === "Enter" || e.key === " ") carryOn();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, scene.done, r, choose, carryOn]);

  const question = (round: Round) => (
    <div className={`grid gap-2 ${round.kind === "budget" ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-3"}`}>
      {choices(round).map((c, i) => (
        <button
          key={c.id}
          type="button"
          onClick={() => choose(c.id)}
          className="tap plate hover:border-ink cursor-pointer px-3 py-2 text-left leading-snug sm:px-4 sm:py-3"
        >
          <span className="label text-ink-faint block">{i + 1}</span>
          <span className="block text-[0.9375rem] font-semibold">{c.label}</span>
          <span className="text-ink-soft block text-[0.8125rem]">{c.detail}</span>
        </button>
      ))}
    </div>
  );

  const reveal = (round: Round, choice: Choice, live: boolean) => {
    const ok = choice === round.answer;
    const name = (c: Choice) =>
      (round.kind === "budget" ? APPROACH[c as Approach].label : SOURCE[c as keyof typeof SOURCE].label).toLowerCase();
    /* The small budget draws the curve only as far as the budget; the large one shows the cross. */
    const shown =
      round.kind === "budget" && round.answer === "pretrained"
        ? data.curve.filter((x) => x.labelled <= round.row.labelled)
        : data.curve;
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} aria-live={live ? "polite" : undefined}>
        <p className="mb-2 text-[0.875rem] leading-snug sm:text-[0.9375rem]">
          <span className={`font-semibold ${ok ? "text-teal-text" : "text-pink-text"}`}>
            {ok ? `Right: ${name(round.answer)}. ` : `Not this time: it was ${name(round.answer)}. `}
          </span>
          {verdict(data, round, choice)}
        </p>
        {round.kind === "budget" && (
          <>
            <LabelCurve
              curve={shown}
              domain={data.curve}
              flagNothing={data.testSpam}
              at={round.row.labelled}
              height={phone ? 150 : 170}
            />
            <p className="text-ink-faint mt-1 text-[0.75rem] leading-snug">
              <span className="text-blue-text font-semibold">Blue: your labels alone.</span>{" "}
              <span className="text-pink-text font-semibold">Pink: pretrained.</span> Yellow: your budget. Each point
              averages {round.row.draws === 1 ? "one run on every label" : `${round.row.draws} draws of that many labels`}.
            </p>
          </>
        )}
        <button type="button" onClick={carryOn} className="plate misreg btn-primary font-display mt-3 px-5 py-2 font-bold sm:py-2.5">
          {scene.at + 1 >= scene.rounds.length ? "See the rules" : "Next"}
        </button>
      </motion.div>
    );
  };

  const prompt = (round: Round) =>
    round.kind === "budget" ? (
      <>
        <p className="display-md mb-1">{fmt(round.row.labelled)} labels</p>
        <p className="mb-3 text-[0.9375rem] leading-snug">
          People have marked {fmt(round.row.labelled)} texts spam or not. Which way makes fewer mistakes on{" "}
          {fmt(data.split.test)} new texts?
        </p>
      </>
    ) : (
      <>
        <p className="label text-ink-faint mb-0.5">Where do the labels come from?</p>
        <p className="display-md mb-1">{TASKS[round.task].title}</p>
        <p className="mb-3 text-[0.9375rem] leading-snug">{TASKS[round.task].prompt(data)}</p>
      </>
    );

  const wrong = (round: Round): Choice => choices(round).find((c) => c.id !== round.answer)!.id;

  return (
    <GameShell
      voice={WORKING_LINES}
      gameId="label-budget"
      name="Label Budget"
      instruction="Five calls: where a task's labels come from, then how to spend the labels you have."
      howToPlay={{
        goal: "Make the call an engineer makes before training anything.",
        steps: [
          "Three rounds give a real task. Do people write the labels, does the data label itself, or are there none and you look for groups?",
          "Two rounds give you some spam labels. Learn from them alone, or start from a pretrained text encoder?",
          "Every reveal shows what your pick would have done, measured.",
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
          <p className="label text-ink-faint mb-2">Where labels come from</p>
          <ul className="space-y-1.5 text-[0.9375rem] leading-snug">
            <li><strong>People label it (supervised):</strong> when only a person knows the answer you want, like which texts you call junk.</li>
            <li><strong>The data labels itself (self-supervised):</strong> hide part, ask for it back. Free at any scale; it is how chatbots learn to write.</li>
            <li><strong>No labels (unsupervised):</strong> it finds groups, like summer. Whether a group is the one you wanted is still a person&rsquo;s call.</li>
            <li><strong>Few labels? Start pretrained. Many? Measure your own model too.</strong> Here pretrained won clearly up to {crossLow} labels, your own model from {crossHigh}; in between, measure both.</li>
          </ul>
        </div>
      }
      footer={<>Every number is measured in this site&rsquo;s build: spam on the SMS Spam Collection, scored on the same 1,115 held-back texts; weather from the Met Office Oxford station.</>}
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
