"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { LabelCurve } from "@/components/machines/LabelCurve";
import { WORKING_LINES } from "@/lib/nimoReactions";
import { useIsPhone } from "@/lib/useMedia";
import {
  answerId,
  answerOf,
  CALL,
  CALL_ORDER,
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
 * Label Budget. Two rounds give a real task and ask where its labels would
 * come from. Two name a number of labels you can pay for and ask which filter
 * makes fewer mistakes on 1,115 new texts, or whether it is too close to call.
 * Every reveal is a measurement.
 */

const rolls = () => Array.from({ length: 8 }, () => Math.random());
const fmt = (n: number) => n.toLocaleString("en-GB");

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
  const revealed = scene.picked !== null;
  const correct = revealed && r && scene.picked === answerId(r);
  const ids = (round: Round): Choice[] => (round.kind === "source" ? SOURCE_ORDER : CALL_ORDER);
  /* Only clear wins count: in between, the random tries split both ways. */
  const sure = (x: (typeof data.curve)[number]) =>
    (answerOf(x) === "pretrained" ? x.meaningsWins : x.wordsWins) >= Math.ceil(x.draws * 0.9);
  const crossLow = data.curve.filter((x) => sure(x) && answerOf(x) === "pretrained").at(-1)!.labelled;
  const crossHigh = fmt(data.curve.find((x) => sure(x) && answerOf(x) === "scratch")!.labelled);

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
    round.kind === "source" ? (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {SOURCE_ORDER.map((c, i) => (
          <button
            key={c}
            type="button"
            onClick={() => choose(c)}
            className="tap plate hover:border-ink cursor-pointer px-3 py-2 text-left leading-snug sm:px-4 sm:py-3"
          >
            <span className="label text-ink-faint block">{i + 1}</span>
            <span className="block text-[0.9375rem] font-semibold">{SOURCE[c].label}</span>
            <span className="text-ink-soft block text-[0.8125rem]">{SOURCE[c].detail}</span>
          </button>
        ))}
      </div>
    ) : (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {CALL_ORDER.map((c, i) => (
          <button
            key={c}
            type="button"
            onClick={() => choose(c)}
            className="tap plate hover:border-ink cursor-pointer px-3 py-2 text-left leading-snug sm:px-4 sm:py-3"
          >
            <span className="label text-ink-faint block">{i + 1}</span>
            <span className="block text-[0.9375rem] font-semibold">{CALL[c].label}</span>
            <span className="text-ink-soft block text-[0.8125rem]">{CALL[c].detail}</span>
          </button>
        ))}
      </div>
    );

  const reveal = (round: Round, choice: Choice, live: boolean) => {
    const ok = choice === answerId(round);
    const short = (c: Choice) => (round.kind === "source" ? SOURCE[c as keyof typeof SOURCE].short : CALL[c as keyof typeof CALL].short);
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} aria-live={live ? "polite" : undefined}>
        <p className="mb-2 text-[0.875rem] leading-snug sm:text-[0.9375rem]">
          <span className={`font-semibold ${ok ? "text-teal-text" : "text-pink-text"}`}>
            {ok ? `Right: ${short(round.answer)}. ` : `You picked ${short(choice)}; it was ${short(round.answer)}. `}
          </span>
          {verdict(data, round, choice)}
        </p>
        {round.kind === "budget" && (
          <>
            <LabelCurve
              curve={data.curve.filter((x) => x.labelled <= round.row.labelled)}
              domain={data.curve}
              flagNothing={data.testSpam}
              at={round.row.labelled}
              height={phone ? 130 : 170}
            />
            <p className="text-ink-faint mt-1 text-[0.75rem] leading-snug">
              <span className="text-blue-text font-semibold">Blue: your labels alone.</span>{" "}
              <span className="text-pink-text font-semibold">Pink: pretrained.</span> Yellow: this round. Each point
              averages 10 random tries of that many labels; all {fmt(data.split.train)} is one try.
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
        <p className="label text-ink-faint mb-0.5">Which makes fewer mistakes?</p>
        <p className="display-md mb-1">
          {fmt(round.row.labelled)} labels
        </p>
        <p className="mb-3 text-[0.9375rem] leading-snug">
          A label is a person marking one text spam or not, and you can pay for this many. Counting a missed spam and a
          binned real text the same, which filter makes fewer mistakes on {fmt(data.split.test)} new texts?
        </p>
      </>
    ) : (
      <>
        <p className="label text-ink-faint mb-0.5">Where do the labels come from?</p>
        <p className="display-md mb-1">{TASKS[round.task].title}</p>
        <p className="mb-3 text-[0.9375rem] leading-snug">{TASKS[round.task].prompt(data)}</p>
      </>
    );

  const wrong = (round: Round): Choice => ids(round).find((c) => c !== answerId(round))!;

  return (
    <GameShell
      voice={WORKING_LINES}
      gameId="label-budget"
      name="Label Budget"
      instruction="Four calls: where a task's labels come from, and what a budget of labels buys."
      howToPlay={{
        goal: "Make the calls an engineer makes before training anything.",
        steps: [
          "Two rounds give a real task. Do people give the labels, does the data label itself, or are there none and you look for groups?",
          "Two rounds name how many labels you can pay for. Which filter makes fewer mistakes: a pretrained model with your labels on top, your labels alone, or too close to call?",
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
            <li><strong>People label it (supervised):</strong> when only a person knows the answer. Look for labels you already collect, like a Report button.</li>
            <li><strong>The data labels itself (self-supervised):</strong> hide part, ask for it back. Free at any scale; it is how chatbots learn to write.</li>
            <li><strong>No labels (unsupervised):</strong> it finds groups, like summer. Whether a group is the one you wanted is still a person&rsquo;s call.</li>
            <li><strong>Few labels? Start pretrained.</strong> Here it won clearly up to {crossLow} labels; your own model only with all {crossHigh}. In between, measure both, and count what each kind of mistake costs: pretrained raised far more false alarms.</li>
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
