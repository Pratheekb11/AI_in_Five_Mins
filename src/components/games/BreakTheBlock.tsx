"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  BIG_MODEL,
  type BlockData,
  type BlockScene,
  CLOSE,
  correctChoice,
  lock,
  lockedRight,
  MEMORY_OPTIONS,
  memoryGB,
  MISSIONS,
  newScene,
  nextMission,
  PART_NAMES,
  PART_OPTIONS,
  partCost,
  pick,
  pointsOf,
  set,
  targetWindow,
  windowHint,
} from "@/lib/game/breakTheBlock";

/**
 * Break the Block. One slider over a real small GPT trained on Alice (how
 * many letters it can see), then two predictions: which part of the block
 * matters most, and how much memory a real model's keys and values take.
 */

const fmt = (n: number) => n.toLocaleString("en-GB");
const show = (t: string) => t.replace(/ /g, "␣");
type Ink = "teal" | "pink" | "blue" | "ink";
const BG: Record<Ink, string> = {
  teal: "bg-teal",
  pink: "bg-pink",
  blue: "bg-blue",
  ink: "bg-ink/45",
};

function Bar({
  label,
  value,
  max,
  text,
  ink,
}: {
  label: string;
  value: number;
  max: number;
  text: string;
  ink: Ink;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[0.875rem]">
        <span className="min-w-0">{label}</span>
        <span className="data shrink-0 font-bold tabular-nums">{text}</span>
      </div>
      <div className="bg-paper-sunk border-ink/15 relative mt-0.5 h-3 rounded-[2px] border">
        <motion.span
          className={`block h-full ${BG[ink]}`}
          animate={{ width: `${Math.max(0, Math.min(100, (100 * value) / max))}%` }}
          transition={{ type: "spring", stiffness: 300, damping: 32 }}
        />
      </div>
    </div>
  );
}

function Hidden({ label }: { label: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[0.875rem]">
        <span className="text-ink-soft min-w-0">{label}</span>
        <span className="data text-ink-faint shrink-0 font-bold">?</span>
      </div>
      <div className="bg-paper-sunk border-ink/15 mt-0.5 h-3 rounded-[2px] border border-dashed" />
    </div>
  );
}

/** The passage, with the letters the model can see lit. */
function Window({ data, window }: { data: BlockData; window: number }) {
  const text = data.passage.text;
  const seen = Math.min(window, text.length);
  const more = window - seen;
  return (
    <div className="border-ink/20 space-y-1.5 rounded-[2px] border p-2 text-[0.8125rem] leading-snug">
      <p className="data flex flex-wrap gap-y-[2px]" aria-hidden>
        {[...text].map((c, i) => (
          <span
            key={i}
            className={`px-[1px] whitespace-pre ${i >= text.length - seen ? "bg-yellow-wash text-ink font-bold" : "text-ink-faint"}`}
          >
            {show(c)}
          </span>
        ))}
        <span className="border-pink text-pink-text ml-[2px] border px-[2px] font-bold">?</span>
      </p>
      <p className="text-ink-soft">
        It writes the <span className="text-pink-text font-bold">?</span> from the{" "}
        <strong className="data text-ink">{fmt(window)}</strong>{" "}
        {window === 1 ? "letter" : "letters"} before it
        {more > 0 ? `, ${fmt(more)} of them further back than shown` : ""}.
      </p>
    </div>
  );
}

/** Mission 1 once tested: every window's surprise on new pages, against chapter 9's net. */
function Sweep({ data, at }: { data: BlockData; at: number }) {
  const t = targetWindow(data);
  const all = [...data.windows.map((w) => w.heldOut), ...data.net.map((n) => n.heldOut)];
  const lo = Math.min(...all) - 0.1;
  const hi = Math.max(...all) + 0.02;
  const h = (v: number) => `${(100 * (v - lo)) / (hi - lo)}%`;
  return (
    <figure>
      <figcaption className="text-ink-soft text-[0.75rem] leading-snug">
        Surprise on new pages (lower is better). Bars: this model.{" "}
        <span className="text-blue-text font-bold">◆</span> chapter 9&rsquo;s net, same letters back.
      </figcaption>
      <ul className="sr-only">
        {data.windows.map((w) => {
          const n = data.net.find((x) => x.back === w.window);
          return (
            <li key={w.window}>
              {w.window} letters: {w.heldOut.toFixed(2)}
              {n ? `; chapter 9's net ${n.heldOut.toFixed(2)}` : ""}
            </li>
          );
        })}
      </ul>
      <div className="mt-0.5 flex gap-1" aria-hidden>
        {data.windows.map((w, i) => {
          const k = i === t ? "teal" : i === at ? "pink" : null;
          const n = data.net.find((x) => x.back === w.window);
          const text = k === "teal" ? "text-teal-text font-bold" : k === "pink" ? "text-pink-text font-bold" : "";
          return (
            <div key={w.window} className="flex flex-1 flex-col items-center">
              <span className={`data text-[0.6875rem] leading-tight tabular-nums ${text}`}>{w.heldOut.toFixed(2)}</span>
              <div className="relative h-16 w-full sm:h-20">
                <span
                  className={`absolute inset-x-0 bottom-0 rounded-t-[1px] ${k === "teal" ? "bg-teal" : k === "pink" ? "bg-pink" : "bg-ink/30"}`}
                  style={{ height: h(w.heldOut) }}
                />
                {n ? (
                  <span
                    className="text-blue-text absolute left-1/2 -translate-x-1/2 translate-y-1/2 text-[0.75rem] leading-none"
                    style={{ bottom: h(n.heldOut) }}
                  >
                    ◆
                  </span>
                ) : null}
              </div>
              <span className={`data text-[0.75rem] leading-tight ${text || "text-ink-faint"}`}>{w.window}</span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

/** Mission 2's evidence: the block with each part taken out. */
function Parts({ data, picked, answer }: { data: BlockData; picked: number; answer: number }) {
  const whole = data.parts.find((p) => p.off === null)!;
  const rows = [...data.parts].sort((a, b) => a.heldOut - b.heldOut);
  const max = Math.max(...rows.map((r) => r.heldOut));
  const pickedId = PART_OPTIONS[picked].id;
  const answerId = PART_OPTIONS[answer].id;
  return (
    <div className="space-y-1.5">
      {rows.map((r) => {
        const ink: Ink =
          r.off === null ? "ink" : r.off === answerId ? "teal" : r.off === pickedId ? "pink" : r.off === "attn" ? "blue" : "ink";
        const label = r.off === null ? "Whole block" : `Without the ${PART_NAMES[r.off]}`;
        const cost = r.off === null ? "" : ` · +${partCost(data, r.off).toFixed(2)}`;
        return <Bar key={r.off ?? "whole"} label={label} value={r.heldOut} max={max} text={`${r.heldOut.toFixed(2)}${cost}`} ink={ink} />;
      })}
      <p className="text-ink-faint text-[0.75rem] leading-snug">
        Surprise on new pages, each retrained from three seeds. Whole block: {whole.heldOut.toFixed(2)}; guessing blind:{" "}
        {data.blind.toFixed(2)}.
      </p>
    </div>
  );
}

/** Mission 3's evidence: the arithmetic for three real models. */
function Memory({ data, picked, answer }: { data: BlockData; picked: number; answer: number }) {
  const gb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${fmt(b / 1e3)} kB`);
  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {data.kv.map((k) => (
          <li
            key={k.model}
            className={`rounded-[2px] border p-2 text-[0.8125rem] leading-snug ${k.model === BIG_MODEL ? "border-teal bg-teal-wash" : "border-ink/20"}`}
          >
            <p className="font-semibold">{k.model}</p>
            <p className="data text-ink-soft">
              {k.layers} blocks × {k.kvHeads} heads × {k.headDim} numbers × 2 (key, value) × 2 bytes ={" "}
              <strong className="text-ink">{fmt(k.bytesPerToken)} bytes a token</strong>
            </p>
            <p className="data text-ink-soft">
              × {fmt(k.context)} tokens = <strong className="text-ink">{gb(k.bytesFull)}</strong>
            </p>
          </li>
        ))}
      </ul>
      <p className="text-ink-soft text-[0.8125rem]">
        You said <strong className={picked === answer ? "text-teal-text" : "text-pink-text"}>{MEMORY_OPTIONS[picked].label}</strong>.
      </p>
    </div>
  );
}

function verdict(data: BlockData, mission: number, picked: number): string {
  const right = picked === correctChoice(data, mission);
  const id = MISSIONS[mission].id;
  if (id === "parts") {
    const a = PART_OPTIONS[correctChoice(data, mission)].id;
    return `${right ? "Right" : "Not quite"}: without the ${PART_NAMES[a]} it lost ${partCost(data, a).toFixed(2)} nats. Without attention, ${partCost(data, "attn").toFixed(2)}: each letter predicted from itself alone.`;
  }
  const big = data.kv.find((k) => k.model === BIG_MODEL)!;
  return `${right ? "Right" : "Not quite"}: ${(memoryGB(data, BIG_MODEL)).toFixed(0)} GB for one full conversation, on top of ${((big.weights * 2) / 1e9).toFixed(0)} GB for its weights at 2 bytes each. Llama shares each key and value between ${big.queryHeads! / big.kvHeads} heads; without that it would be ${((memoryGB(data, BIG_MODEL) * big.queryHeads!) / big.kvHeads).toFixed(0)} GB.`;
}

function Pick({ data, scene, onPick }: { data: BlockData; scene: BlockScene; onPick: (i: number) => void }) {
  const mi = scene.mission;
  const id = MISSIONS[mi].id as "parts" | "memory";
  const answer = correctChoice(data, mi);
  const options = id === "parts" ? PART_OPTIONS : MEMORY_OPTIONS;
  const reveal = (picked: number, live: boolean) => (
    <motion.div initial={live ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-3">
      {id === "parts" ? (
        <>
          <p className="text-ink-soft text-[0.8125rem] leading-snug">
            You said: <strong className="text-ink">{options[picked].label}</strong>
          </p>
          <Parts data={data} picked={picked} answer={answer} />
        </>
      ) : (
        <Memory data={data} picked={picked} answer={answer} />
      )}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${picked === answer ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(data, mi, picked)} <span className="text-ink font-normal">{MISSIONS[mi].rule}</span>
      </p>
    </motion.div>
  );
  return (
    <div aria-live="polite">
      <HoldRoom
        shown={
          scene.picked === null ? (
            <div className="flex h-full flex-col gap-2">
              <div className="grid gap-2 sm:grid-cols-3">
                {options.map((c, i) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onPick(i)}
                    className="plate tap border-ink/30 hover:bg-blue-wash px-3 py-2 text-left text-[0.9375rem] leading-snug font-semibold"
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <div className="border-ink/20 text-ink-faint flex min-h-[3rem] flex-1 items-center justify-center rounded-[2px] border border-dashed p-3 text-center text-[0.8125rem]">
                {id === "parts" ? "Pick one to see the retrained runs." : "Pick one to see the arithmetic."}
              </div>
            </div>
          ) : (
            reveal(scene.picked, true)
          )
        }
        held={scene.picked === null ? reveal(answer, false) : undefined}
      />
    </div>
  );
}

export function BreakTheBlock({ data }: { data: BlockData }) {
  const [scene, setScene] = useState<BlockScene>(() => newScene());
  const [started, setStarted] = useState(false);

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const move = useCallback((v: number) => setScene((s) => set(data, s, v)), [data]);
  const commit = useCallback(() => setScene((s) => lock(data, s)), [data]);
  const choose = useCallback((i: number) => setScene((s) => pick(data, s, i)), [data]);
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const ws = data.windows;
  const w = ws[scene.value];
  const touched = scene.tries > 0;
  const tested = scene.locked !== null;
  const right = lockedRight(data, scene);
  const last = mi + 1 >= MISSIONS.length;
  const target = targetWindow(data);
  const maxScores = ws.at(-1)!.scores;
  const maxParams = ws.at(-1)!.params;

  const revealed = (at: number, isRight: boolean, live: boolean) => (
    <motion.div initial={live ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <p className={`text-[0.9375rem] leading-snug font-semibold ${isRight ? "text-teal-text" : "text-pink-text"}`}>
          {isRight ? "Right. " : `Not ${ws[at].window}. ${windowHint(data, at)} `}
          <span className="text-ink font-normal">{m.rule}</span>
        </p>
        <button
          type="button"
          onClick={onward}
          tabIndex={live ? undefined : -1}
          className="plate misreg btn-primary font-display shrink-0 self-start px-5 py-2 font-bold sm:self-auto"
        >
          Next mission
        </button>
      </div>
    </motion.div>
  );

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="break-the-block"
      name="Break the Block"
      instruction="A real small GPT trained on Alice. Choose how far back it reads, test it, then predict two things."
      howToPlay={{
        goal: "How far back is worth reading, which part of a transformer block matters most, and what does long context cost in memory?",
        steps: [
          "Mission 1: slide how many letters it can see while watching the cost, then test it on new pages.",
          "Missions 2 and 3: pick an answer, then see the real runs or the arithmetic.",
          `Every number is measured: ${ws.length * data.model.seeds + (data.parts.length - 1) * data.model.seeds} training runs in this site's build, and published model configs.`,
        ],
        controls: "Drag or tap the slider, then press Test; tap your pick.",
        scoring: "100 points for each answer right first time.",
      }}
      phase={!started ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={pointsOf(scene)}
      mood={!scene.passed ? "think" : right ? "cheer" : "wince"}
      readouts={[{ label: "Mission", value: `${mi + 1}/${MISSIONS.length}`, accent: true }]}
      again={
        <p className="max-w-md text-left text-[0.9375rem] leading-snug">
          {pointsOf(scene) / 100} of {MISSIONS.length} right. What it means for your context budget is on the next screen.
        </p>
      }
      footer={
        <>
          A {data.model.layers}-block GPT trained on the first {fmt(data.corpus.train)} characters of {data.corpus.title}, scored on{" "}
          {fmt(data.evalPositions)} letters of the last tenth; three seeds each. Memory from published configs.
        </>
      }
    >
      <div className="space-y-3 p-3 sm:p-5 md:p-6">
        <motion.p
          key={m.id}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="font-display text-[1.125rem] leading-tight font-bold sm:text-[1.375rem]"
        >
          {m.goal}
        </motion.p>

        {m.id !== "window" ? (
          <>
            <Pick data={data} scene={scene} onPick={choose} />
            <div className="min-h-[3rem]">
              {scene.passed ? (
                <button type="button" onClick={onward} className="plate misreg btn-primary font-display px-5 py-2 font-bold">
                  {last ? "Finish" : "Next mission"}
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-5">
              <div className="space-y-2">
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor="window" className="text-[0.9375rem] font-semibold">
                      Letters it can see
                    </label>
                    <output htmlFor="window" className="text-blue-text shrink-0 font-bold">
                      {w.window}
                    </output>
                  </div>
                  <input
                    id="window"
                    type="range"
                    min={0}
                    max={ws.length - 1}
                    step={1}
                    value={scene.value}
                    onChange={(e) => move(Number(e.target.value))}
                    aria-valuetext={`${w.window} letters`}
                    className="accent-blue relative h-2 w-full"
                    style={{ marginBlock: "calc((20px - 44px / var(--fit-zoom, 1)) / 2)" }}
                  />
                  <div
                    className="text-ink-faint pointer-events-none relative h-4 text-[0.75rem]"
                    aria-hidden
                    style={{ marginTop: "calc(-14px / var(--fit-zoom, 1))" }}
                  >
                    {ws.map((x, i) => (
                      <span
                        key={x.window}
                        className="absolute top-0 -translate-x-1/2"
                        style={{ left: `calc(8px + (100% - 16px) * ${i / (ws.length - 1)})` }}
                      >
                        {x.window}
                      </span>
                    ))}
                  </div>
                </div>
                {tested ? <Sweep data={data} at={scene.locked!} /> : <Window data={data} window={w.window} />}
              </div>
              <div className="space-y-2">
                <Bar
                  label="Attention scores for every letter it writes"
                  value={w.scores}
                  max={maxScores}
                  text={fmt(w.scores)}
                  ink="blue"
                />
                <Bar label="Numbers it learns" value={w.params} max={maxParams} text={fmt(w.params)} ink="ink" />
                {tested ? (
                  <Bar
                    label="Surprise on new pages (lower is better)"
                    value={w.heldOut - 1}
                    max={data.blind - 1}
                    text={w.heldOut.toFixed(2)}
                    ink={right ? "teal" : "pink"}
                  />
                ) : (
                  <Hidden label="Surprise on new pages (lower is better)" />
                )}
                <p className="text-ink-faint text-[0.75rem] leading-snug">
                  As good as the best means within {CLOSE} of it.
                </p>
              </div>
            </div>

            <div className="min-h-[3rem]" aria-live="polite">
              <HoldRoom
                shown={
                  tested ? (
                    revealed(scene.locked!, right, true)
                  ) : (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                      <button
                        type="button"
                        onClick={commit}
                        disabled={!touched}
                        className="plate misreg btn-primary font-display shrink-0 self-start px-5 py-2 font-bold disabled:opacity-50"
                      >
                        Test {w.window} {w.window === 1 ? "letter" : "letters"}
                      </button>
                      <p className="text-ink-soft text-[0.9375rem] leading-snug">
                        {touched ? "Your choice is final once tested." : "Drag the slider first."}
                      </p>
                    </div>
                  )
                }
                held={tested ? undefined : revealed(target === ws.length - 1 ? 0 : ws.length - 1, false, false)}
              />
            </div>
          </>
        )}
      </div>
    </GameShell>
  );
}
