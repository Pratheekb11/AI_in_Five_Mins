"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { RankChart } from "@/components/machines/RankChart";
import { TradeChart } from "@/components/machines/TradeChart";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  correctChoice,
  fmt,
  MISSIONS,
  newScene,
  nextMission,
  optionsOf,
  pick,
  pickedRight,
  pointsOf,
  RANK,
  type SliverScene,
  type SliverView,
  tiny,
  two,
} from "@/lib/game/trainASliver";
import { pct } from "@/lib/game/startWarm";

/**
 * Train a Sliver. Four decisions about LoRA: what it costs to train, what rank
 * buys on a tiny model and on a real one, and what a softer landing on the old
 * skill does and does not show. Each is
 * committed first; then the arithmetic or the real runs answer.
 */

/** A table as a rectangle, its adapter as a strip on the left and one on top. To scale, except that a strip is never thinner than one unit; the reveal says which one that touches. */
function ToScale({ whole, strip, label }: { whole: [number, number]; strip: number; label: string }) {
  const [h, w] = whole;
  const side = 62;
  const [W, H] = w >= h ? [side, Math.max(18, (side * h) / w)] : [Math.max(18, (side * w) / h), side];
  const t = Math.max(1, (strip / w) * W);
  const u = Math.max(1, (strip / h) * H);
  return (
    <svg viewBox={`0 0 ${side + 24} ${side + 24}`} role="img" aria-label={label} className="mx-auto block h-auto w-[5.4rem]">
      <rect x={20} y={20} width={W} height={H} fill="var(--ink)" fillOpacity={0.14} stroke="var(--ink)" strokeOpacity={0.45} strokeWidth={1} />
      <rect x={20 - 3 - t} y={20} width={t} height={H} fill="var(--blue)" />
      <rect x={20} y={20 - 3 - u} width={W} height={u} fill="var(--blue)" />
    </svg>
  );
}

function CountReveal({ v }: { v: SliverView }) {
  const all = [{ ...v.count.big, name: "Qwen2.5-7B" }, ...v.count.small.slice(1).map((t) => ({ ...t, name: "the Alice model" }))];
  const small = v.count.small[1];
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-2 gap-3">
        {all.map((t) => (
          <figure key={t.name} className="text-center text-[0.75rem] leading-tight">
            <ToScale whole={[t.in, t.out]} strip={RANK} label={`${t.name}: a table of ${fmt(t.in)} by ${fmt(t.out)} with its ${RANK} columns and ${RANK} rows beside it, ${t.in > 1000 ? "drawn thicker than they are" : "to scale"}.`} />
            <figcaption>
              {t.name}: {fmt(t.in)} &times; {fmt(t.out)}
              <span className="data block font-bold">
                {fmt(t.sliver)} of {fmt(t.whole)}
              </span>
              <span className="data block">{t.sliver / t.whole < 0.01 ? tiny(t.sliver / t.whole) : pct(t.sliver / t.whole)}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="text-ink-soft text-[0.75rem] leading-snug">
        Solid strips: {RANK} columns and {RANK} rows. The big model&rsquo;s are drawn thicker than they are, or you could not see them. Above rank {Math.floor(small.breakEven)}, the Alice model&rsquo;s adapter would hold more numbers than the table it
        changes.
      </p>
    </div>
  );
}

function SmallReveal({ v }: { v: SliverView }) {
  const r = v.rank;
  return (
    <div className="space-y-1">
      <RankChart
        label={`Loss on unseen recipes by rank: ${r.rows.map((x) => `rank ${x.rank}, ${two(x.test)}`).join("; ")}. The untouched Alice model ${two(r.start)}, full tuning ${two(r.full)}.`}
        title="loss on unseen recipes, lower is better"
        range={[1.55, 2.2]}
        height={142}
        points={r.rows.map((x) => ({ rank: String(x.rank), v: x.test, strong: x.rank === RANK }))}
        rules={[
          { v: r.start, text: "untouched" },
          { v: r.full, text: "full tuning", below: true },
        ]}
      />
      <p className="text-ink-soft text-[0.75rem] leading-snug">
        Rank 50 is no limit at all, and trains {fmt(r.rows.at(-1)!.trained)} numbers, more than the {fmt(v.params)} in the model. Average of {v.seeds} runs.
      </p>
    </div>
  );
}

function RealReveal({ v }: { v: SliverView }) {
  const r = v.gpt;
  return (
    <div className="space-y-1">
      <RankChart
        label={`DistilGPT-2, loss on unseen recipes by rank: ${r.rows.map((x) => `rank ${x.rank}, ${two(x.test)}`).join("; ")}. Untouched ${two(r.start)}, full tuning ${two(r.full)}.`}
        title="DistilGPT-2, loss on unseen recipes"
        range={[3.18, 3.86]}
        height={142}
        points={r.rows.map((x) => ({ rank: String(x.rank), v: x.test, strong: x.rank === RANK }))}
        rules={[
          { v: r.start, text: "untouched" },
          { v: r.full, text: "full tuning", below: true },
        ]}
      />
      <p className="text-ink-soft text-[0.75rem] leading-snug">
        Rank {r.rows[0].rank} trains {fmt(r.rows[0].trained)} numbers, {pct(r.rows[0].trained / r.params) === "0%" ? `${(100 * (r.rows[0].trained / r.params)).toFixed(2)}%` : tiny(r.rows[0].trained / r.params)} of the model. Average of {r.seeds}{" "}
        runs, 5 times through the recipes at most.
      </p>
    </div>
  );
}

function ForgetReveal({ v }: { v: SliverView }) {
  const { lora, full, marks, otherRate, start } = v.trade;
  const [early, late] = marks;
  const by = (x: number) => two(Math.abs(x));
  return (
    <div className="space-y-1">
      <TradeChart
        label={`Loss on Alice against loss on recipes, both at learning rate ${full.rate}. Both start at ${two(start)} on Alice. When recipes reach ${two(early.level)}, rank ${RANK} is ${by(early.gap)} lower on Alice; at ${two(late.level)} it is ${by(late.gap)} higher. Rank ${RANK} stops at recipes ${two(lora.recipes)}, Alice ${two(lora.alice)}; full tuning goes on to ${two(full.recipes)} and ${two(full.alice)}.`}
        lines={[
          { name: "full tuning", points: full.line, tone: "ink" },
          { name: `rank ${RANK}`, points: lora.line, tone: "blue" },
        ]}
        marks={marks.map((m) => m.level)}
        x={[2.15, 1.6]}
        y={[1.65, 2.42]}
      />
      <p className="text-ink-soft text-[0.75rem] leading-snug">
        When recipes reached {two(early.level)}, rank {RANK} had lost {by(early.gap)} less Alice than full tuning; at {two(late.level)}, {by(late.gap)} more. With both at rate {otherRate}, it had lost more
        at each: {by(early.other)} and {by(late.other)}.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ verdict -- */

function verdict(v: SliverView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  const span = (s: { min: number; max: number }, n: number) => `(${pct(s.min)} to ${pct(s.max)} across the ${n} runs)`;
  switch (MISSIONS[mission].id) {
    case "count": {
      const b = v.count.big;
      return `${lead} ${RANK} × (${fmt(b.in)} + ${fmt(b.out)}) = ${fmt(b.sliver)}.`;
    }
    case "small":
      return `${lead} ${pct(v.rank.share.mean)} ${span(v.rank.share, v.seeds)}.`;
    case "real":
      return `${lead} ${pct(v.gpt.share.mean)} ${span(v.gpt.share, v.gpt.seeds)}.`;
    case "forget":
      return `${lead} it had also learned less. Who has lost less changes with the score and the learning rate.`;
  }
}

function Reveal({ v, mission, picked, live }: { v: SliverView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(v, mission)[picked]}</strong>
      </p>
      {id === "count" ? <CountReveal v={v} /> : id === "small" ? <SmallReveal v={v} /> : id === "real" ? <RealReveal v={v} /> : <ForgetReveal v={v} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule(v)}</span>
      </p>
    </motion.div>
  );
}

export function TrainASliver({ view: v }: { view: SliverView }) {
  const [scene, setScene] = useState<SliverScene>(() => newScene());
  const [started, setStarted] = useState(false);
  const revealRef = useRef<HTMLDivElement>(null);
  const goalRef = useRef<HTMLParagraphElement>(null);
  const overRef = useRef<HTMLParagraphElement>(null);
  const still = useReducedMotion();

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const choose = useCallback((i: number) => setScene((s) => pick(v, s, i)), [v]);
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  /* Focus follows the game: to the question after Play or "Next mission", to the answer after a pick, to the result at the end. */
  useEffect(() => {
    if (!started) return;
    (scene.done ? overRef : scene.picked !== null ? revealRef : goalRef).current?.focus({ preventScroll: true });
  }, [started, scene.picked, scene.mission, scene.done]);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const options = optionsOf(v, mi);
  const last = mi + 1 >= MISSIONS.length;

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="train-a-sliver"
      name="Train a Sliver"
      instruction="Freeze a model and train a thin adapter beside it. What does it cost, what does it learn, and what happens to the old skill? Four calls."
      howToPlay={{
        goal: "Make four calls about a LoRA fine-tune.",
        steps: [
          "Each mission is one decision. Commit, then see the arithmetic or the real runs.",
          "Loss is how surprised a model is by the next piece of text. Lower is better. Every score is on pages it never trained on.",
          "An adapter is the columns and rows trained beside a frozen table. Its rank is how many of each.",
        ],
        controls: "Tap your pick.",
        scoring: "100 points for each answer right.",
      }}
      phase={!started ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={pointsOf(scene)}
      mood={scene.picked === null ? "think" : pickedRight(v, scene) ? "cheer" : "wince"}
      readouts={[{ label: "Mission", value: `${mi + 1}/${MISSIONS.length}`, accent: true }]}
      again={
        <p ref={overRef} tabIndex={-1} className="max-w-md text-left text-[0.9375rem] leading-snug outline-none">
          {pointsOf(scene) / 100} of {MISSIONS.length} right. When to use LoRA, and what to set, is on the next screen.
        </p>
      }
      footer={
        <>
          Each way of tuning runs at the learning rate and stopping step that did best on a second set of unseen recipes: up to {fmt(v.steps)} steps for the Alice model, 5
          times through the recipes for DistilGPT-2.
        </>
      }
    >
      {/* One live region for the whole game, always there and never inside the inert board; only its text changes, so a screen reader announces each verdict and the result. */}
      <p role="status" aria-live="polite" className="sr-only">
        {scene.done ? `Finished: ${pointsOf(scene) / 100} of ${MISSIONS.length} right.` : scene.picked !== null ? `${verdict(v, mi, scene.picked)} ${m.rule(v)}` : ""}
      </p>
      {/* The start and end screens cover the board, so nothing on it may be tabbed to. */}
      <div inert={!started || scene.done} className="space-y-3 p-3 sm:p-5 md:p-6">
        <motion.p
          key={m.id}
          ref={goalRef}
          tabIndex={-1}
          initial={still ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="font-display text-[1rem] leading-tight font-bold outline-none sm:text-[1.25rem]"
        >
          {m.goal(v)}
        </motion.p>
        <HoldRoom
          shown={
            scene.picked === null ? (
              <div className={`grid gap-2 ${options.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "sm:grid-cols-3"}`}>
                {options.map((label, i) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => choose(i)}
                    className="plate tap border-ink/30 hover:bg-blue-wash px-3 py-2 text-left text-[0.9375rem] leading-snug font-semibold"
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : (
              <div ref={revealRef} tabIndex={-1} aria-label="What happened" className="outline-none">
                <Reveal v={v} mission={mi} picked={scene.picked} live />
              </div>
            )
          }
          held={scene.picked === null ? <Reveal v={v} mission={mi} picked={correctChoice(v, mi)} live={false} /> : undefined}
        />
        <div className="min-h-[3rem]">
          {scene.picked !== null ? (
            <button type="button" onClick={onward} className="plate misreg btn-primary font-display px-5 py-2 font-bold">
              {last ? "Finish" : "Next mission"}
            </button>
          ) : null}
        </div>
      </div>
    </GameShell>
  );
}
