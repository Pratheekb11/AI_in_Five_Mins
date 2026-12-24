"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { GapBars } from "@/components/machines/GapBars";
import { MemoryBars } from "@/components/machines/MemoryBars";
import { RulerLine } from "@/components/machines/RulerLine";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  CARD_GB,
  correctChoice,
  evenMarks,
  fmt,
  furthest,
  GROUP,
  MISSIONS,
  nearestMark,
  newScene,
  nextMission,
  optionsOf,
  pick,
  pickedRight,
  pointsOf,
  restOf,
  timesOf,
  type RulerScene,
  type RulerView,
  total,
  two,
} from "@/lib/game/pickTheRuler";

/**
 * Pick the Ruler. Four decisions about rounding a model: the width that fits
 * a graphics card, how many weights share a ruler, what one bit fewer costs,
 * and how much of the damage tuning on a rounded base makes up. Each is committed first; then the arithmetic or
 * the real runs answer.
 */

const GB = (x: number) => x.toFixed(1);
const plus = (x: number) => (Math.abs(x) < 0.005 ? "0.00" : `${x < 0 ? "−" : "+"}${two(Math.abs(x))}`);
const SMALL = "text-ink-soft text-[0.75rem] leading-snug";

function FitReveal({ v }: { v: RulerView }) {
  const b = v.big.bars;
  return (
    <div className="space-y-1">
      <MemoryBars
        bars={([16, 8, 4] as const).map((w) => ({ name: `${w} bits`, ...b[w] }))}
        limit={CARD_GB}
        limitName={`${CARD_GB} GB`}
        label={`${v.big.name}, GB to hold the weights: ${([16, 8, 4] as const).map((w) => `${w} bits ${GB(total(b[w]))}, of which rounded tables ${GB(b[w].tables)}, rulers ${GB(b[w].rulers)}, left at 16 bits ${GB(b[w].rest)}`).join("; ")}. The card holds ${CARD_GB}.`}
      />
      <p className={SMALL}>
        A ruler is one 32-bit number, for every {GROUP} weights at 4 bits and every row at 8. 4 bits leave {GB(CARD_GB - total(b[4]))} GB free: room for the model’s notes on about {fmt(1000 * Math.floor((CARD_GB - total(b[4])) / v.big.cache))} tokens of text.
      </p>
    </div>
  );
}

function RulerReveal({ v }: { v: RulerView }) {
  const w = v.look.first;
  const own = furthest(w);
  const marks = evenMarks(4, own);
  const wide = evenMarks(4, v.look.end);
  const end = Math.abs(own);
  return (
    <div className="space-y-1.5">
      <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
        <figure>
          <figcaption className="text-[0.75rem] leading-tight font-semibold">64 weights on their own ruler</figcaption>
          <RulerLine weights={w} marks={marks} placed={w.map((x) => nearestMark(x, marks))} end={end} height={50} tall={7} label={`${GROUP} weights of one table on their own 16-mark ruler: spread over ${new Set(w.map((x) => nearestMark(x, marks))).size} marks.`} />
        </figure>
        <figure>
          <figcaption className="text-[0.75rem] leading-tight font-semibold">On the whole table’s ruler: all 64 on one mark</figcaption>
          <RulerLine
            weights={w}
            marks={wide.filter((m) => Math.abs(m) <= end)}
            placed={w.map(() => 0)}
            end={end}
            height={50} tall={7}
            label={`The same ${GROUP} weights on the whole table's ruler: all on zero, because the next mark is ${two(Math.abs(v.look.end) / 8)} away.`}
          />
        </figure>
      </div>
      <p className={SMALL}>
        Their table&rsquo;s furthest weight is {Math.round(Math.abs(v.look.end) / v.look.sd)}{" "}times the typical size. Qwen2.5-0.5B did the same: {two(v.qwen.base)}, {two(v.qwen.table4)}, then {two(v.qwen.group4)}.
      </p>
    </div>
  );
}

function BitsReveal({ v }: { v: RulerView }) {
  return (
    <div className="space-y-1.5">
      <table className="w-full text-left text-[0.8125rem] leading-snug">
        <thead>
          <tr className="border-ink/20 border-b">
            <th className="py-0.5 pr-1 align-bottom font-semibold">Bits (marks)</th>
            <th className="py-0.5 pr-1 align-bottom font-semibold">Rounding error</th>
            <th className="py-0.5 pr-1 align-bottom font-semibold">DistilGPT-2, change in loss</th>
            <th className="py-0.5 align-bottom font-semibold">Qwen2.5-0.5B, change in loss</th>
          </tr>
        </thead>
        <tbody>
          {v.distil.widths.map((w, i) => (
            <tr key={w.bits} className={`border-ink/10 border-b last:border-0 ${w.bits === 3 ? "bg-blue-wash font-bold" : ""}`}>
              <td className="data py-0.5 pr-2 whitespace-nowrap">
                {w.bits} ({2 ** w.bits})
              </td>
              <td className="data py-0.5">{(100 * w.err).toFixed(1)}%</td>
              <td className="data py-0.5">{plus(w.cost)}</td>
              <td className="data py-0.5">{plus(v.qwen.widths[i].cost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={SMALL}>
        Rounding error: the typical move, as a share of the typical size of DistilGPT-2&rsquo;s weights. It doubles with each bit taken away; the change in loss grows faster.
      </p>
    </div>
  );
}

function TuneReveal({ v }: { v: RulerView }) {
  const rows = v.tune.rows.filter((r) => r.base !== "none").reverse();
  const plain = v.tune.rows.find((r) => r.base === "none")!;
  const name = (b: string) => (b === "nf4" ? "4 bits" : "3 bits");
  return (
    <div className="space-y-1">
      <GapBars
        title="behind the unrounded model on unseen recipes"
        label={rows.map((r) => `${name(r.base)}: ${two(r.before)} behind before tuning, ${two(r.after.mean)} after (95% interval ${two(r.after.lo)} to ${two(r.after.hi)}).`).join(" ")}
        pairs={rows.map((r) => ({ name: name(r.base), before: r.before, after: r.after }))}
      />
      <p className={SMALL}>
        Dashed: before tuning. Solid: after, with a 95% interval ({rows.map((r) => r.seeds).join(" and ")} seeds; NF4 marks at 4 bits). The unrounded model went from {two(plain.start)}{" "}to {two(plain.end)}. Its adapter, run beside the 3-bit model, stays {two(v.tune.elsewhere)}{" "}behind.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ verdict -- */

function verdict(v: RulerView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  switch (MISSIONS[mission].id) {
    case "fit":
      return `${lead} ${GB(total(v.big.bars[4]))} GB at 4 bits, ${GB(total(v.big.bars[8]))} at 8.`;
    case "ruler":
      return `${lead} ${two(v.distil.table4)} falls to ${two(v.distil.group4)}: ${(100 * restOf(v.distil)).toFixed(1)}% of the rise is left.`;
    case "bits":
      return `${lead} ${two(v.distil.group4 - v.distil.base)} becomes ${two(v.distil.group3 - v.distil.base)}, ${timesOf(v.distil).toFixed(1)} times as much.`;
    case "tune": {
      const r = v.tune.rows.find((x) => x.base === "even3")!;
      return `${lead} ${two(r.before)} shrinks to ${two(r.after.mean)}: ${Math.round((100 * r.after.mean) / r.before)}% of it is left.`;
    }
  }
}

function Reveal({ v, mission, picked, live }: { v: RulerView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "fit" ? <FitReveal v={v} /> : id === "ruler" ? <RulerReveal v={v} /> : id === "bits" ? <BitsReveal v={v} /> : <TuneReveal v={v} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function PickTheRuler({ view: v }: { view: RulerView }) {
  const [scene, setScene] = useState<RulerScene>(() => newScene());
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
  const options = optionsOf(mi);
  const last = mi + 1 >= MISSIONS.length;

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="pick-the-ruler"
      name="Pick the Ruler"
      instruction="Store a model in fewer bits. How many bits fit your graphics card, who shares a ruler, how low can you go, and can you still tune it? Four calls."
      howToPlay={{
        goal: "Make four calls about rounding a real model.",
        steps: [
          "Each mission is one decision. Commit, then see the arithmetic or the real runs.",
          "Loss is how surprised a model is by the next piece of real text. Lower is better.",
          "A ruler is the set of marks a group of weights is rounded to. 8 bits give it 256 marks, 4 bits 16.",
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
          {pointsOf(scene) / 100} of {MISSIONS.length} right. What to round, and what to check, is on the next screen.
        </p>
      }
      footer={<>Rounding is simulated: each weight moves to its nearest mark, then the sums run in 16 or 32 bits. Loss is per token on 96 passages from four texts; after tuning, on recipes held back.</>}
    >
      {/* One live region for the whole game, always there and never inside the inert board; only its text changes, so a screen reader announces each verdict and the result. */}
      <p role="status" aria-live="polite" className="sr-only">
        {scene.done ? `Finished: ${pointsOf(scene) / 100} of ${MISSIONS.length} right.` : scene.picked !== null ? `${verdict(v, mi, scene.picked)} ${m.rule}` : ""}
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
                  <button key={label} type="button" onClick={() => choose(i)} className="plate tap border-ink/30 hover:bg-blue-wash px-3 py-2 text-left text-[0.9375rem] leading-snug font-semibold">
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
