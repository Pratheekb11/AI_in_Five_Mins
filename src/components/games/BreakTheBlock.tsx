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
  asGood,
  chance,
  CLOSE,
  correctChoice,
  lock,
  MAX_TESTS,
  measure,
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
  const all = [...data.windows.map((w) => w.heldOut), ...data.net.map((n) => n.heldOut)];
  const lo = Math.min(...all) - 0.1;
  const hi = Math.max(...all) + 0.02;
  const h = (v: number) => `${(100 * (v - lo)) / (hi - lo)}%`;
  return (
    <figure>
      <figcaption className="text-ink-soft text-[0.75rem] leading-snug">
        Every window, measured (lower is better). Teal: as good as the best. Bars: this model.{" "}
        <span className="text-blue-text font-bold">◆</span>{" "}chapter 9&rsquo;s net, same letters back.
      </figcaption>
      <ul className="sr-only">
        {data.windows.map((w) => {
          const n = data.net.find((x) => x.back === w.window);
          return (
            <li key={w.window}>
              {w.window} {w.window === 1 ? "letter" : "letters"}: {w.heldOut.toFixed(2)}{asGood(data, data.windows.indexOf(w)) ? ", as good as the best" : ""}
              {n ? `; chapter 9's net ${n.heldOut.toFixed(2)}` : ""}
            </li>
          );
        })}
      </ul>
      <div className="mt-0.5 flex gap-1" aria-hidden>
        {data.windows.map((w, i) => {
          const k = asGood(data, i) ? "teal" : i === at ? "pink" : null;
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
        const c = r.off === null ? 0 : partCost(data, r.off);
        const cost = r.off === null ? "" : ` · ${c < 0 ? "−" : "+"}${Math.abs(c).toFixed(2)}`;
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
  const gb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${(b / 1e3).toFixed(1)} kB`);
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
              {k.layers} blocks × {k.kvHeads} key-value heads × {k.headDim} numbers × 2 (key, value) × 2 bytes ={" "}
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

/** Mission 3's givens, shown before the pick so it can be worked out. */
function Config({ data }: { data: BlockData }) {
  const big = data.kv.find((k) => k.model === BIG_MODEL)!;
  return (
    <div className="border-ink/20 space-y-1 rounded-[2px] border p-2 text-[0.8125rem] leading-snug">
      <p className="font-semibold">{BIG_MODEL}, from its published config</p>
      <ul className="data text-ink-soft space-y-0.5">
        <li>{big.layers} blocks</li>
        <li>
          {big.kvHeads} key-value heads (shared by {big.queryHeads} query heads), {big.headDim} numbers each
        </li>
        <li>a key and a value per key-value head, per block, per token</li>
        <li>2 bytes a number; a window of {fmt(big.context)} tokens</li>
      </ul>
      <p className="text-ink-faint text-[0.75rem]">Multiply it out, or go with your gut.</p>
    </div>
  );
}

function verdict(data: BlockData, mission: number, picked: number): string {
  const right = picked === correctChoice(data, mission);
  const id = MISSIONS[mission].id;
  if (id === "parts") {
    const a = PART_OPTIONS[correctChoice(data, mission)].id;
    return `${right ? "Right" : "Not quite"}: without the ${PART_NAMES[a]} it lost ${partCost(data, a).toFixed(2)} nats, more than without attention itself (${partCost(data, "attn").toFixed(2)}, each letter predicted from itself alone).`;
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
              {id === "memory" ? (
                <Config data={data} />
              ) : (
                <div className="border-ink/20 text-ink-faint flex min-h-[3rem] flex-1 items-center justify-center rounded-[2px] border border-dashed p-3 text-center text-[0.8125rem]">
                  Pick one to see the retrained runs.
                </div>
              )}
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

/** One measured window: its mean, as a chance, and its three seeds on a strip. */
function Reading({
  data,
  i,
  onKeep,
  kept,
  answer,
  live,
}: {
  data: BlockData;
  i: number;
  onKeep?: () => void;
  kept: number | null;
  answer: boolean;
  live: boolean;
}) {
  const w = data.windows[i];
  const all = data.windows.flatMap((x) => x.perSeed);
  const lo = Math.min(...all) - 0.02;
  const hi = Math.max(...all) + 0.02;
  const at = (v: number) => `${(100 * (v - lo)) / (hi - lo)}%`;
  const ring = kept === null ? "border-ink/20" : kept === i ? (answer ? "border-teal bg-teal-wash" : "border-pink") : "border-ink/20";
  return (
    <li className={`flex items-center gap-2 rounded-[2px] border p-1.5 text-[0.8125rem] leading-tight ${ring}`}>
      <span className="data w-14 shrink-0 font-bold">
        {w.window} {w.window === 1 ? "letter" : "letters"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="data font-bold tabular-nums">{w.heldOut.toFixed(2)}</span>
        <span className="text-ink-soft"> · {Math.round(1000 * chance(w.heldOut)) / 10}% on the real letter</span>
        <span className="bg-paper-sunk border-ink/15 relative mt-1 block h-2 rounded-[2px] border" aria-hidden>
          {w.perSeed.map((v, k) => (
            <span key={k} className="bg-ink absolute top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: at(v) }} />
          ))}
        </span>
      </span>
      {onKeep ? (
        <button
          type="button"
          onClick={onKeep}
          tabIndex={live ? undefined : -1}
          className="plate tap border-ink/30 hover:bg-blue-wash shrink-0 px-2 py-1 text-[0.8125rem] font-bold"
        >
          Keep
        </button>
      ) : null}
    </li>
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
  const test = useCallback(() => setScene((s) => measure(s)), []);
  const keep = useCallback((i: number) => setScene((s) => lock(data, s, i)), [data]);
  const choose = useCallback((i: number) => setScene((s) => pick(data, s, i)), [data]);
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const ws = data.windows;
  const w = ws[scene.value];
  const kept = scene.locked;
  const right = lockedRight(data, scene);
  const last = mi + 1 >= MISSIONS.length;
  const maxScores = ws.at(-1)!.scores;
  const maxParams = ws.at(-1)!.params;
  const left = MAX_TESTS - scene.tested.length;
  const already = scene.tested.includes(scene.value);
  const letters = (n: number) => `${n} ${n === 1 ? "letter" : "letters"}`;

  const revealed = (at: number, isRight: boolean, tested: number[], live: boolean) => (
    <motion.div initial={live ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <p className={`text-[0.9375rem] leading-snug font-semibold ${isRight ? "text-teal-text" : "text-pink-text"}`}>
          {isRight ? `Right: ${letters(ws[at].window)} is as good as any. ` : `Not ${letters(ws[at].window)}. ${windowHint(data, at, tested)} `}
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
  /* What the reveal would say for the longest window, to hold its room. */
  const worst = ws.length - 1;

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="break-the-block"
      name="Break the Block"
      instruction="A real small GPT trained on Alice. Measure how far back it should read, then predict two things."
      howToPlay={{
        goal: "How far back is worth reading, which part of a transformer block matters most, and what does long context cost in memory?",
        steps: [
          `Mission 1: slide to a window, measure it on new pages; up to ${MAX_TESTS} windows. Then keep one.`,
          "Missions 2 and 3: pick an answer, then see the real runs or the arithmetic.",
          `Every number is measured: ${ws.length * data.model.seeds + (data.parts.length - 1) * data.model.seeds} training runs in this site's build, and published model configs.`,
        ],
        controls: "Drag or tap the slider, press Measure, then Keep; tap your pick.",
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
          {fmt(data.evalPositions)} letters of the last tenth; three seeds each. Surprise is in nats; the chance on the real letter is
          e to the minus surprise. Memory from published configs.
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
                    disabled={kept !== null}
                    onChange={(e) => move(Number(e.target.value))}
                    aria-valuetext={letters(w.window)}
                    className="accent-blue relative h-2 w-full"
                    style={{ marginBlock: "calc((20px - 44px / var(--fit-zoom, 1)) / 2)" }}
                  />
                  <div
                    className="text-ink-faint pointer-events-none relative h-4 text-[0.75rem]"
                    aria-hidden
                    style={{ marginTop: "calc(-6px / var(--fit-zoom, 1))" }}
                  >
                    {ws.map((x, i) => (
                      <span
                        key={x.window}
                        className={`absolute top-0 -translate-x-1/2 ${scene.tested.includes(i) ? "text-ink font-bold" : ""}`}
                        style={{ left: `calc(8px + (100% - 16px) * ${i / (ws.length - 1)})` }}
                      >
                        {x.window}
                      </span>
                    ))}
                  </div>
                </div>
                {kept !== null ? <Sweep data={data} at={kept} /> : <Window data={data} window={w.window} />}
              </div>
              <div className="space-y-2">
                <Bar label="Attention scores for every letter it writes" value={w.scores} max={maxScores} text={fmt(w.scores)} ink="blue" />
                <Bar label="Numbers it learns" value={w.params} max={maxParams} text={fmt(w.params)} ink="ink" />
                <div>
                  <p className="text-[0.875rem]">
                    Measured on new pages <span className="text-ink-faint">(surprise, lower is better; dots are the three seeds)</span>
                  </p>
                  {scene.tested.length ? (
                    <ul className="mt-1 space-y-1" aria-live="polite">
                      {scene.tested.map((i) => (
                        <Reading
                          key={i}
                          data={data}
                          i={i}
                          kept={kept}
                          answer={right}
                          live
                          onKeep={kept === null ? () => keep(i) : undefined}
                        />
                      ))}
                    </ul>
                  ) : (
                    <p className="border-ink/20 text-ink-faint mt-1 rounded-[2px] border border-dashed p-2 text-[0.8125rem]">
                      Nothing measured yet.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="min-h-[3rem]">
              <HoldRoom
                shown={
                  kept !== null ? (
                    revealed(kept, right, scene.tested, true)
                  ) : (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                      <button
                        type="button"
                        onClick={test}
                        disabled={already || left === 0}
                        className="plate misreg btn-primary font-display shrink-0 self-start px-5 py-2 font-bold disabled:opacity-50"
                      >
                        Measure {letters(w.window)}
                      </button>
                      <p className="text-ink-soft text-[0.9375rem] leading-snug">
                        {left === 0
                          ? "No measurements left: keep one of yours."
                          : `${left} of ${MAX_TESTS} measurements left. Then keep one; the choice is final.`}{" "}
                        <span className="text-ink-faint">As good as the best means within {CLOSE} of it, about the seeds&rsquo; own spread.</span>
                      </p>
                    </div>
                  )
                }
                held={kept !== null ? undefined : revealed(worst, false, [], false)}
              />
            </div>
          </>
        )}
      </div>
    </GameShell>
  );
}
