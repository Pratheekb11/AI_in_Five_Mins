"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { WORKING_LINES } from "@/lib/nimoReactions";
import { HoldRoom } from "@/components/game/HoldRoom";
import { BlameGraph, fmtNum } from "@/components/machines/BlameGraph";
import { forward } from "@/lib/game/blame";
import {
  answerOf,
  type BlameRound,
  type BlameScene,
  current,
  type GradData,
  type GraphRound,
  NORM_KINDS,
  type NormKind,
  type NormsRound,
  newScene,
  next,
  normsReading,
  nudgeEffects,
  pick,
  ROUND_SIZE,
  ruleLine,
  start as deal,
  turnLine,
  verdictLine,
} from "@/lib/game/whoToBlame";

/**
 * Who's to Blame? Four small real computations: pick the knob that moves the
 * output most, then see your pick's blame spelled out against the answer's,
 * which way to turn it, and the nudge check. Last, a real deep network's
 * measured blame, to diagnose the way an engineer reads a training log.
 */

const rolls = () => Array.from({ length: 80 }, () => Math.random());
const NUDGE = 0.01;

const KIND_LABEL: Record<NormKind, { label: string; detail: string }> = {
  vanishing: { label: "Vanishing", detail: "too little blame to learn" },
  healthy: { label: "Healthy", detail: "ready to train" },
  exploding: { label: "Exploding", detail: "blame swamps the weights" },
};

/** Round names for the recap. */
const ROUND_NAME = (r: BlameRound) =>
  r.kind === "norms"
    ? "Reading a real network"
    : { add: "Add", mul: "Multiply", reuse: "Used twice", tanh: "tanh" }[r.template.rule];

const pct = (p: number) => (p >= 100 ? `${Math.round(p).toLocaleString("en-GB")}%` : p >= 1 ? `${Math.round(p)}%` : `${p.toFixed(2)}%`);

/** One horizontal bar per layer, on a log scale from 0.01% to 10,000%. */
function NormBars({ round }: { round: NormsRound }) {
  const { percents } = normsReading(round.run);
  const LO = -2;
  const HI = 4;
  const at = (p: number) => Math.max(0, Math.min(1, (Math.log10(p) - LO) / (HI - LO)));
  return (
    <div>
      <p className="label text-ink-faint mb-1">Layer, first to last</p>
      <ul className="space-y-[3px]" aria-label="Blame on each layer's weights, as a percentage of the weights' size">
        {percents.map((p, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="data text-ink-faint w-5 shrink-0 text-right text-[0.6875rem]">{i + 1}</span>
            <span className="bg-ink/10 relative h-3 grow rounded-[1px]">
              <span
                className="bg-pink absolute inset-y-0 left-0 rounded-[1px]"
                style={{ width: `${at(p) * 100}%`, transition: "width 0.5s ease-out" }}
              />
            </span>
            <span className="data w-14 shrink-0 text-[0.75rem]">{pct(p)}</span>
          </li>
        ))}
      </ul>
      <div className="data text-ink-faint mt-1 flex justify-between pr-16 pl-7 text-[0.625rem]">
        <span>0.01%</span>
        <span>1%</span>
        <span>100%</span>
        <span>10,000%</span>
      </div>
    </div>
  );
}

export function WhoToBlame({ grads }: { grads: GradData }) {
  const [scene, setScene] = useState<BlameScene>(() => newScene());
  const [playing, setPlaying] = useState(false);

  const begin = useCallback(() => {
    setScene(deal(rolls(), grads));
    setPlaying(true);
  }, [grads]);
  const choose = useCallback((k: string) => setScene((s) => pick(s, k)), []);
  const carryOn = useCallback(() => setScene((s) => next(s)), []);

  const round = current(scene);
  const revealed = scene.picked !== null;
  const answer = round ? answerOf(round) : null;
  const correct = revealed && scene.picked === answer;
  const last = scene.at + 1 >= scene.rounds.length;

  const nextButton = (
    <button type="button" onClick={carryOn} className="plate misreg btn-primary font-display mt-1 px-5 py-2 font-bold sm:py-2.5">
      {last ? "See the rules" : "Next"}
    </button>
  );

  const graphQuestion = (r: GraphRound) => {
    const values = forward(r.dealt.graph);
    return (
      <div className="grid grid-cols-3 gap-2">
        {r.dealt.order.map((k, i) => (
          <button key={k} type="button" onClick={() => choose(k)}
            className="tap plate hover:border-ink cursor-pointer px-2 py-2.5 text-center">
            <span className="label text-ink-faint block">{i + 1}</span>
            <span className="data block text-[1rem] font-bold">{r.dealt.names[k]}</span>
            <span className="text-ink-soft data block text-[0.8125rem]">= {fmtNum(values[k])}</span>
          </button>
        ))}
      </div>
    );
  };

  const graphReveal = (r: GraphRound, choice: string, live: boolean) => {
    const ok = choice === answerOf(r);
    const effects = nudgeEffects(r.template, r.dealt.graph, NUDGE);
    const right = answerOf(r);
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
        aria-live={live ? "polite" : undefined} className="flex flex-col sm:block">
        <div className="order-1 mb-1 text-[0.875rem] leading-snug sm:text-[0.9375rem]">
          <p className={`font-semibold ${ok ? "text-teal-text" : "text-pink-text"}`}>
            {ok ? "Right. " : "Not quite. "}
            {verdictLine(r, choice)}
          </p>
          <p className="mt-1">{ruleLine(r)}</p>
          <p className="text-ink-soft mt-1">{turnLine(r)}</p>
        </div>
        <div className="order-3 mt-2 sm:order-2 sm:mb-3">
          <p className="label text-ink-faint mb-1">Check: nudge each knob up by {NUDGE}, run it again</p>
          <ul className="grid grid-cols-3 gap-1.5">
            {r.dealt.order.map((k) => {
              const e = effects.find((x) => x.knob === k)!;
              return (
                <li key={k} className={`data rounded-[2px] border px-1.5 py-1 text-center text-[0.8125rem] ${
                  k === right ? "bg-teal-wash border-teal/40 text-teal-text font-bold" : "border-ink/15 text-ink-soft"}`}>
                  {r.dealt.names[k]}: {e.change >= 0 ? "+" : ""}{fmtNum(e.change)}
                </li>
              );
            })}
          </ul>
        </div>
        <div className="order-2 sm:order-3">{nextButton}</div>
      </motion.div>
    );
  };

  const normsQuestion = (
    <div className="grid grid-cols-3 gap-2">
      {NORM_KINDS.map((k, i) => (
        <button key={k} type="button" onClick={() => choose(k)}
          className="tap plate hover:border-ink cursor-pointer px-2 py-2 text-left leading-snug">
          <span className="label text-ink-faint block">{i + 1}</span>
          <span className="block text-[0.9375rem] font-semibold">{KIND_LABEL[k].label}</span>
          <span className="text-ink-soft block text-[0.75rem]">{KIND_LABEL[k].detail}</span>
        </button>
      ))}
    </div>
  );

  const normsReveal = (r: NormsRound, choice: string, live: boolean) => {
    const ok = choice === r.run.kind;
    const { low, high } = normsReading(r.run);
    const fix = normsReading(r.healthy);
    const said: Record<NormKind, string> = {
      vanishing: `Every layer's blame is under ${pct(high)} of its weights, so a training step barely moves anything. The loss sits at ${r.run.loss}, exactly guessing blind (${grads.blind}): the signal shrank to nothing on the way through. The fix is the starting scale. The same network started at the scale He et al. worked out gets ${pct(fix.low)} to ${pct(fix.high)}.`,
      healthy: `Blame between ${pct(low)} and ${pct(high)} of the weights at every layer, and a loss of ${r.run.loss}, a little above guessing blind (${grads.blind}). Steps will move the weights without wrecking them. Start the weights at half this scale and blame drops under 1%; at double, it passes 1,000%.`,
      exploding: `Blame is ${pct(low)} to ${pct(high)} of the weights: one step would throw every weight far past where it was. The loss is ${r.run.loss}, against ${grads.blind} for guessing blind. The fix is the starting scale; the same network started at the scale He et al. worked out gets ${pct(fix.low)} to ${pct(fix.high)}. Clipping the gradient is the guard rail during training.`,
    };
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
        aria-live={live ? "polite" : undefined} className="flex flex-col sm:block">
        <p className={`order-1 mb-1 text-[0.875rem] leading-snug font-semibold sm:text-[0.9375rem] ${ok ? "text-teal-text" : "text-pink-text"}`}>
          {ok ? "Right. " : `Not quite. It is ${KIND_LABEL[r.run.kind].label.toLowerCase()}. `}
          <span className="text-ink font-normal">{said[r.run.kind]}</span>
        </p>
        <div className="order-2 sm:order-3">{nextButton}</div>
      </motion.div>
    );
  };

  useEffect(() => {
    if (!playing || scene.done || !round) return;
    const choices: string[] = round.kind === "graph" ? round.dealt.order : NORM_KINDS;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= choices.length) choose(choices[n - 1]);
      else if (e.key === "Enter" || e.key === " ") carryOn();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, scene.done, round, choose, carryOn]);

  const board = () => {
    if (!round || !answer) return <p className="text-ink-soft text-[0.9375rem]">Press Play to start.</p>;
    if (round.kind === "norms") {
      const ghost = NORM_KINDS.find((k) => k !== round.run.kind)!;
      return (
        <>
          <p className="mb-1 text-[0.875rem] leading-snug sm:text-[0.9375rem]">
            A real network, 8 layers deep, before any training. Each bar is the
            blame on one layer&rsquo;s weights, as a share of the weights&rsquo; own size.
          </p>
          <p className="text-ink-soft mb-2 text-[0.8125rem] leading-snug">
            Loss on one batch: <strong className="data text-ink">{round.run.loss}</strong>. Guessing blind scores {grads.blind}.
          </p>
          <NormBars round={round} />
          <div className="mt-3">
            <HoldRoom
              shown={revealed ? normsReveal(round, scene.picked!, true) : normsQuestion}
              held={revealed ? normsQuestion : normsReveal(round, ghost, false)}
            />
          </div>
        </>
      );
    }
    return (
      <>
        <p className="text-ink-soft mb-2 text-[0.875rem] leading-snug sm:text-[0.9375rem]">
          {round.template.rule === "reuse"
            ? "One knob feeds two boxes. Which yellow knob, nudged a little, moves the output on the right the most?"
            : "Which yellow knob, nudged a little, moves the output on the right the most?"}
        </p>
        <BlameGraph
          key={`${scene.at}-${round.template.rule}`}
          graph={round.dealt.graph}
          layout={round.template.layout}
          labels={round.template.labels}
          knobs={round.template.knobs}
          names={round.dealt.names}
          shown={revealed ? new Set(round.dealt.graph.nodes.map((n) => n.id)) : new Set()}
          stagger
          mark={revealed ? answer : undefined}
        />
        <div className="mt-3">
          <HoldRoom
            shown={revealed ? graphReveal(round, scene.picked!, true) : graphQuestion(round)}
            held={revealed ? graphQuestion(round) : graphReveal(round, round.template.knobs.find((k) => k !== answer)!, false)}
          />
        </div>
      </>
    );
  };

  return (
    <GameShell
      voice={WORKING_LINES}
      gameId="who-to-blame"
      name="Who's to Blame?"
      instruction="Find the knob that moves the output most, then read a real network's blame."
      howToPlay={{
        goal: "Find the knob that moves the output the most.",
        steps: [
          "Read the graph. The output is on the right.",
          "Pick the knob you think carries the most blame.",
          "See its blame worked out, and checked by nudging.",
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
          <p className="display-md mb-2">
            {scene.right} of {scene.rounds.length} right
          </p>
          {scene.missed.length ? (
            <p className="text-ink-soft mb-3 text-[0.875rem] leading-snug">
              Missed: {scene.missed.map((i) => ROUND_NAME(scene.rounds[i])).join(", ")}. The rule for each is below.
            </p>
          ) : null}
          <ul className="space-y-1.5 text-[0.9375rem] leading-snug">
            <li><strong>Add:</strong> passes blame through as it is.</li>
            <li><strong>Multiply:</strong> each side gets the other side&rsquo;s value times the blame. A knob&rsquo;s own size does not set its blame.</li>
            <li><strong>Used twice:</strong> the blames add up.</li>
            <li><strong>tanh:</strong> multiplies by 1 − out². Flat near ±1, so almost nothing gets through.</li>
            <li><strong>Which way:</strong> knob − rate × blame lowers the loss.</li>
            <li><strong>Read a network:</strong> compare each layer&rsquo;s blame with its weights. Tiny everywhere is vanishing; bigger than the weights is exploding.</li>
          </ul>
        </div>
      }
      footer={<>The small graphs are computed live in your browser. The deep network&rsquo;s numbers were measured in this site&rsquo;s build, on one batch of Alice in Wonderland.</>}
    >
      <div className="p-3 sm:p-5 md:p-6">{board()}</div>
    </GameShell>
  );
}
