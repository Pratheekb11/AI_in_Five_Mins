"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { LabelCurve } from "@/components/machines/LabelCurve";
import { WORKING_LINES } from "@/lib/nimoReactions";
import { useIsPhone } from "@/lib/useMedia";
import {
  APPROACH,
  type Approach,
  type Choice,
  current,
  type LabelScene,
  type LabelsData,
  newScene,
  next,
  pick,
  type Round,
  ROUND_SIZE,
  start as deal,
  verdict,
  type YesNo,
} from "@/lib/game/labelBudget";

/**
 * Label Budget. Each round hands you some labelled messages and asks which
 * approach makes fewer mistakes on 1,115 new ones; one round has no labels at
 * all. The reveal draws the real learning curves with your budget marked.
 */

const rolls = () => Array.from({ length: 8 }, () => Math.random());
const fmt = (n: number) => n.toLocaleString("en-GB");

const APPROACHES: Approach[] = ["scratch", "pretrained"];
const YES_NO: { id: YesNo; label: string; detail: string }[] = [
  { id: "yes", label: "Yes", detail: "spam reads differently, so it gets a group of its own" },
  { id: "no", label: "No", detail: "the groups split on something else" },
];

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
  const correct = revealed && r && scene.picked === r.answer;
  const choices = (round: Round) =>
    round.kind === "budget"
      ? APPROACHES.map((a) => ({ id: a as Choice, label: APPROACH[a].label, detail: APPROACH[a].detail }))
      : YES_NO.map((o) => ({ id: o.id as Choice, label: o.label, detail: o.detail }));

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
    <div className="grid grid-cols-2 gap-2">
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
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} aria-live={live ? "polite" : undefined}>
        <p className="mb-2 text-[0.875rem] leading-snug sm:text-[0.9375rem]">
          <span className={`font-semibold ${ok ? "text-teal-text" : "text-pink-text"}`}>{ok ? "Right. " : "Not this time. "}</span>
          {verdict(data, round, choice).replace(/^(Right\.|Not this time\.) /, "")}
        </p>
        {round.kind === "budget" ? (
          <>
            <LabelCurve curve={data.curve} flagNothing={data.testSpam} at={round.row.labelled} height={phone ? 150 : 170} />
            <p className="text-ink-faint mt-1 text-[0.75rem] leading-snug">
              <span className="text-blue-text font-semibold">Blue: from your labels.</span>{" "}
              <span className="text-pink-text font-semibold">Pink: pretrained.</span> Yellow: your budget. Each point is
              the average of {round.row.draws === 1 ? "one run on every label" : `${round.row.draws} different draws of that many labels`}.
            </p>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {data.groups["2"].sizes.map((size, i) => (
              <div key={i} className="border-ink/20 rounded-[2px] border p-2">
                <p className="label text-ink-faint">Group {i + 1}</p>
                <p className="data text-[0.8125rem]">{fmt(size)} messages</p>
                <div className="bg-paper-sunk mt-1 h-2 w-full">
                  <div className="bg-pink h-2" style={{ width: `${data.groups["2"].spamShare[i]}%` }} />
                </div>
                <p className="data text-pink-text mt-0.5 text-[0.75rem]">{Math.round(data.groups["2"].spamShare[i])}% spam</p>
              </div>
            ))}
          </div>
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
          You have {fmt(round.row.labelled)} text messages a person has labelled spam or not. Which way makes fewer
          mistakes on {fmt(data.split.test)} new messages?
        </p>
      </>
    ) : (
      <>
        <p className="display-md mb-1">No labels</p>
        <p className="mb-3 text-[0.9375rem] leading-snug">
          Nobody has labelled anything. A program sorts {fmt(data.split.train)} messages into two groups by what their
          words mean. Will one of the groups be the spam?
        </p>
      </>
    );

  const wrong = (round: Round): Choice => choices(round).find((c) => c.id !== round.answer)!.id;

  return (
    <GameShell
      voice={WORKING_LINES}
      gameId="label-budget"
      name="Label Budget"
      instruction="How many labels do you have? Pick the way that makes fewer mistakes."
      howToPlay={{
        goal: "Pick the approach that makes fewer mistakes on new messages.",
        steps: [
          "Each round gives you some messages a person has labelled spam or not.",
          "Learn from those labels alone, or start from word meanings learned first from text nobody labelled?",
          "One round has no labels at all.",
        ],
        controls: "Tap or click, or press 1 or 2.",
        scoring: "100 points for each right call. Every answer is a real measurement.",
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
            <li><strong>Supervised:</strong> people supply the answers. Good, and slow to get.</li>
            <li><strong>Unsupervised:</strong> no answers. It finds groups, not your question; a person still names them.</li>
            <li><strong>Self-supervised:</strong> the answer is hidden in the data itself, like the next word. Free, so it scales to billions of examples. It is how chatbots learn to write.</li>
            <li><strong>Few labels? Start pretrained.</strong> Many labels? Measure your own model too. Here the lines crossed between 200 and 500 labels.</li>
          </ul>
        </div>
      }
      footer={<>Every number is measured in this site&rsquo;s build on the SMS Spam Collection, scored on the same 1,115 held-back messages.</>}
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
