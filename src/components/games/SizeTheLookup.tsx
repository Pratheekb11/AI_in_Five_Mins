"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  alike,
  chanceOf,
  CONTENDERS,
  type ContenderId,
  type EmbedData,
  hint,
  lock,
  lockedRight,
  type LookupScene,
  passes,
  MISSIONS,
  newScene,
  nextMission,
  pick,
  pointsOf,
  set,
  type Stop,
  stopsOf,
  winner,
} from "@/lib/game/sizeTheLookup";

/**
 * Size the Lookup. Two sliders over real nets trained on Alice (how many
 * numbers each character gets, how many letters back it reads), then one
 * prediction about which characters it learned to treat alike.
 */

const fmt = (n: number) => n.toLocaleString("en-GB");
/** The bars' full width, in percent chance. The highest, on pages it trained on, is about 23. */
const SCALE = 25;
type Ink = "teal" | "pink" | "blue" | "ink";
const BG: Record<Ink, string> = { teal: "bg-teal", pink: "bg-pink", blue: "bg-blue", ink: "bg-ink/45" };

function Bar({ label, value, ink, blind }: { label: string; value: number; ink: Ink; blind: number }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[0.875rem]">
        <span className="min-w-0">{label}</span>
        <span className="data shrink-0 font-bold tabular-nums">{value.toFixed(1)}%</span>
      </div>
      <div className="bg-paper-sunk border-ink/15 relative mt-0.5 h-3 rounded-[2px] border">
        <motion.span
          className={`block h-full ${BG[ink]}`}
          animate={{ width: `${Math.min(100, (100 * value) / SCALE)}%` }}
          transition={{ type: "spring", stiffness: 300, damping: 32 }}
        />
        <span
          aria-hidden
          className="border-ink/60 absolute top-[-3px] bottom-[-3px] border-l border-dashed"
          style={{ left: `${(100 * blind) / SCALE}%` }}
        />
      </div>
    </div>
  );
}

/** A bar not yet measured: the new pages stay hidden until the choice is tested. */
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

/** What the slider changes, drawn: one character's row of numbers, or the numbers going in. */
function Specimen({ mission, stop, V, steps }: { mission: string; stop: Stop; V: number; steps: number }) {
  const cells = Number(stop.label);
  return (
    <div className="border-ink/20 space-y-1 rounded-[2px] border p-2 text-[0.8125rem] leading-snug">
      {mission === "size" ? (
        <>
          <p className="flex items-center gap-1.5">
            <span className="data text-pink-text w-3 shrink-0 font-bold">a</span>
            <span className="flex flex-wrap gap-[2px]" aria-hidden>
              {Array.from({ length: cells }, (_, i) => (
                <motion.span key={i} initial={{ scale: 0 }} animate={{ scale: 1 }} className="bg-blue block h-2.5 w-2.5 rounded-[1px]" />
              ))}
            </span>
          </p>
          <p className="text-ink-soft">
            {V} characters × {stop.label} = <strong className="data text-ink">{fmt(stop.numbers)}</strong> numbers in the lookup
          </p>
        </>
      ) : (
        <>
          <p className="flex items-center gap-1" aria-hidden>
            {Array.from({ length: cells }, (_, i) => (
              <motion.span key={i} initial={{ scale: 0 }} animate={{ scale: 1 }} className="bg-blue block h-2.5 min-w-0 flex-1 rounded-[1px]" style={{ maxWidth: "1rem" }} />
            ))}
          </p>
          <p className="text-ink-soft">
            {stop.label} letters × 10 numbers = <strong className="data text-ink">{fmt(stop.numbers)}</strong> numbers in, for the same {fmt(steps)} nudges
          </p>
        </>
      )}
    </div>
  );
}

/** Every stop at once, once tested: the right stops in teal, a wrong pick in pink. */
function Sweep({ stops, at, good, table }: { stops: Stop[]; at: number; good: number[]; table: boolean }) {
  const top = Math.max(...stops.map((s) => Math.max(chanceOf(s.judged), table && s.table ? chanceOf(s.table) : 0)));
  const h = (v: number) => `${(100 * v) / top}%`;
  const ink = (i: number) => (good.includes(i) ? "teal" : i === at ? "pink" : null);
  return (
    <figure>
      <figcaption className="text-ink-soft text-[0.75rem] leading-snug">
        Every stop on new pages
        {table ? (
          <>
            ; <span className="text-pink-text font-semibold">line</span>: the count table, same letters back
          </>
        ) : null}
      </figcaption>
      <ul className="sr-only">
        {stops.map((s) => (
          <li key={s.id}>
            {s.label}: {chanceOf(s.judged).toFixed(1)}% on new pages
            {table && s.table !== undefined ? `, count table ${chanceOf(s.table).toFixed(1)}%` : ""}
          </li>
        ))}
      </ul>
      <div className="mt-0.5 flex gap-1" aria-hidden>
        {stops.map((s, i) => {
          const v = chanceOf(s.judged);
          const k = ink(i);
          const text = k === "teal" ? "text-teal-text font-bold" : k === "pink" ? "text-pink-text font-bold" : "";
          return (
            <div key={s.id} className="flex flex-1 flex-col items-center">
              <span className={`data text-[0.75rem] leading-tight tabular-nums ${text}`}>{v.toFixed(1)}</span>
              <div className="relative h-7 w-full sm:h-10">
                <span
                  className={`absolute inset-x-0 bottom-0 rounded-t-[1px] ${k === "teal" ? "bg-teal" : k === "pink" ? "bg-pink" : "bg-ink/30"}`}
                  style={{ height: h(v) }}
                />
                {table && s.table !== undefined ? (
                  <span className="bg-pink absolute inset-x-0 h-[2px]" style={{ bottom: h(chanceOf(s.table)) }} />
                ) : null}
              </div>
              <span className={`data text-[0.75rem] leading-tight ${text || "text-ink-faint"}`}>{s.label}</span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

/** How alike, on a line from -1 (opposite) through 0 to 1 (the same). */
function Alike({ label, value, ink }: { label: string; value: number; ink: Ink }) {
  const left = value < 0 ? 50 + 50 * value : 50;
  const width = 50 * Math.abs(value);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[0.875rem]">
        <span className="min-w-0">{label}</span>
        <span className="data shrink-0 font-bold tabular-nums">{value.toFixed(2)}</span>
      </div>
      <div className="bg-paper-sunk border-ink/15 relative mt-0.5 h-3 rounded-[2px] border">
        <motion.span
          className={`absolute top-0 bottom-0 ${BG[ink]}`}
          initial={{ left: "50%", width: "0%" }}
          animate={{ left: `${left}%`, width: `${width}%` }}
          transition={{ type: "spring", stiffness: 300, damping: 32 }}
        />
        <span aria-hidden className="border-ink/60 absolute top-[-3px] bottom-[-3px] left-1/2 border-l border-dashed" />
      </div>
    </div>
  );
}

const share = (n: number, of: number) => `${Math.round((100 * n) / of)}%`;

function verdict(data: EmbedData, id: ContenderId): string {
  const best = winner(data);
  const runs = data.seeds;
  const f = (c: string) => data.follows.find((x) => x.ch === c)!;
  const why = `After a space, a letter comes next ${share(f(" ").letter, f(" ").total)} of the time; after a hyphen, ${share(f("-").letter, f("-").total)}; after a full stop, ${share(f(".").letter, f(".").total)}.`;
  if (id === best) return `Right: the hyphen was the space's nearest neighbour in all ${runs} runs. ${why}`;
  const label = CONTENDERS.find((x) => x.id === id)!.label;
  return `Not ${label}: the hyphen was nearest in all ${runs} runs. ${why}`;
}

/** The reveal of the prediction, for a pick. */
function Reveal({ data, picked }: { data: EmbedData; picked: number }) {
  const chosen = CONTENDERS[picked];
  const inks: Record<ContenderId, Ink> = { e: "ink", stop: "blue", hyphen: "teal" };
  return (
    <div className="space-y-2">
      <p className="text-[0.8125rem] leading-snug">How alike to the space, averaged over {data.seeds} runs:</p>
      {CONTENDERS.map((c) => (
        <Alike key={c.id} label={`${c.label}${c.id === chosen.id ? " (your pick)" : ""}`} value={alike(data, c.id)} ink={inks[c.id]} />
      ))}
      <p className="text-ink-faint text-[0.75rem] leading-snug">Dashed line: 0, unrelated. Left of it: pointing apart.</p>
      <p className={`text-[0.9375rem] leading-snug font-semibold ${chosen.id === winner(data) ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(data, chosen.id)}
      </p>
    </div>
  );
}

function Predict({ data, scene, onPick }: { data: EmbedData; scene: LookupScene; onPick: (i: number) => void }) {
  const right = CONTENDERS.findIndex((c) => c.id === winner(data));
  return (
    <div className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        Each character has 10 numbers. Alike means they point the same way: 1 is the same, 0 is unrelated.
        {scene.picked === null ? " Pick one." : null}
      </p>
      <HoldRoom
        shown={
          scene.picked === null ? (
            <div className="grid gap-2 sm:grid-cols-3">
              {CONTENDERS.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onPick(i)}
                  className="plate tap border-ink/30 hover:bg-blue-wash px-3 py-2 text-left"
                >
                  <span className="font-display block text-[1.125rem] font-bold">{c.label}</span>
                  <span className="text-ink-soft block text-[0.75rem] leading-snug">{c.note}</span>
                </button>
              ))}
            </div>
          ) : (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
              <Reveal data={data} picked={scene.picked} />
            </motion.div>
          )
        }
        held={scene.picked === null ? <Reveal data={data} picked={right} /> : undefined}
      />
    </div>
  );
}

export function SizeTheLookup({ data }: { data: EmbedData }) {
  const [scene, setScene] = useState<LookupScene>(() => newScene());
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
  const stops = stopsOf(data, mi);
  const s = stops[scene.value];
  const touched = scene.tries > 0;
  const blind = chanceOf(data.blind);
  const tested = scene.locked !== null;
  const last = mi + 1 >= MISSIONS.length;
  const right = lockedRight(data, scene);
  const V = data.corpus.alphabet.length;
  const good = stops.flatMap((_, i) => (passes(data, mi, i) ? [i] : []));
  const target = good[0] ?? -1;

  /** A slider mission once tested: the verdict, the rule, the way on, and every stop. */
  const revealed = (at: number, isRight: boolean, live: boolean) => (
    <motion.div initial={live ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <p className={`text-[0.9375rem] leading-snug font-semibold ${isRight ? "text-teal-text" : "text-pink-text"}`}>
          {isRight ? "Right. " : `Not ${stops[at].label}. ${hint(data, mi, at)} `}
          <span className="text-ink font-normal">{m.rule}</span>
        </p>
        <button
          type="button"
          onClick={onward}
          tabIndex={live ? undefined : -1}
          className="plate misreg btn-primary font-display shrink-0 self-start px-5 py-2 font-bold sm:self-auto"
        >
          {last ? "Finish" : "Next mission"}
        </button>
      </div>
      <Sweep stops={stops} at={at} good={good} table={m.id === "back"} />
    </motion.div>
  );

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="size-the-lookup"
      name="Size the Lookup"
      instruction="Real nets trained on Alice. Choose a setting, test it on new pages, then predict."
      howToPlay={{
        goal: "How many numbers does each character need, how far back should the net read, and what does alike mean?",
        steps: [
          "Missions 1 and 2: slide while watching the score on the pages it trained on, then test your choice on new pages.",
          "Mission 3 asks which character the net learned to treat like the space, then shows you.",
          "Every stop is a real net, trained three times in this site's build.",
        ],
        controls: "Drag or tap the slider, then press Test; tap your pick.",
        scoring: "100 points for each answer right first time.",
      }}
      phase={!started ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={pointsOf(scene)}
      mood={!touched && scene.picked === null ? "think" : scene.passed ? (right ? "cheer" : "wince") : "think"}
      readouts={[{ label: "Mission", value: `${mi + 1}/${MISSIONS.length}`, accent: true }]}
      again={
        <p className="max-w-md text-left text-[0.9375rem] leading-snug">
          Judge on new pages, never on the pages it trained on. What alike means for embedding search is on the next screen.
        </p>
      }
      footer={
        <>
          Chapter 1&rsquo;s net, trained {fmt(data.steps)} nudges (Adam, rate falling to a tenth) on the first{" "}
          {fmt(data.corpus.train)}{" "}characters of {data.corpus.title}, from {data.seeds} seeds; scored on{" "}
          {fmt(data.evalPositions)}{" "}letters of the last tenth.
        </>
      }
    >
      <div className="space-y-3 p-3 sm:p-5 md:p-6">
        <div className="flex items-baseline gap-2">
          <span className="label text-ink-faint shrink-0">
            {mi + 1} of {MISSIONS.length}
          </span>
          <motion.p
            key={m.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="font-display text-[1.125rem] leading-tight font-bold sm:text-[1.375rem]"
          >
            {m.goal}
          </motion.p>
        </div>

        {m.id === "predict" ? (
          <>
            <Predict data={data} scene={scene} onPick={choose} />
            <div className="min-h-[3rem]">
              {scene.passed ? (
                <button type="button" onClick={onward} className="plate misreg btn-primary font-display px-5 py-2 font-bold">
                  Finish
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-5">
              <div className="space-y-2">
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor="lookup" className="text-[0.9375rem] font-semibold">
                      {m.knob}
                    </label>
                    <output htmlFor="lookup" className="text-blue-text shrink-0 font-bold">
                      {s.label}
                    </output>
                  </div>
                  <input
                    id="lookup"
                    type="range"
                    min={0}
                    max={stops.length - 1}
                    step={1}
                    value={scene.value}
                    onChange={(e) => move(Number(e.target.value))}
                    aria-valuetext={m.id === "size" ? `${s.label} numbers per character` : `${s.label} letters back`}
                    className="accent-blue relative h-2 w-full"
                    /* The site grows every slider's box to a 44px touch target,
                       and more as the beat is zoomed out. That room is invisible,
                       so the label above and the ticks below may sit inside it. */
                    style={{ marginBlock: "calc((20px - 44px / var(--fit-zoom, 1)) / 2)" }}
                  />
                  {/* Each label under its stop: the thumb's centre runs from half a
                      thumb in from one end to half a thumb in from the other. */}
                  <div className="text-ink-faint pointer-events-none relative h-4 text-[0.75rem]" aria-hidden>
                    {stops.map((x, i) => (
                      <span
                        key={x.id}
                        className="absolute top-0 -translate-x-1/2"
                        style={{ left: `calc(8px + (100% - 16px) * ${i / (stops.length - 1)})` }}
                      >
                        {x.label}
                      </span>
                    ))}
                  </div>
                </div>
                <p className="text-ink-soft hidden text-[0.8125rem] leading-snug sm:block">
                  {m.id === "size"
                    ? "Each character's numbers are its row in a lookup table, and they are knobs too: training nudges them. It reads 5 letters back."
                    : "The lead-in is the letters it reads before betting, as in chapter 8. Each still gets 10 numbers."}
                </p>
                <Specimen mission={m.id} stop={s} V={V} steps={data.steps} />
              </div>
              <div className="space-y-2">
                <p className="text-ink-soft text-[0.8125rem] leading-snug">
                  Its typical bet on the real next letter{" "}
                  <span className="text-ink-faint">(dashed: even bets on every character, {blind.toFixed(1)}%)</span>
                </p>
                <Bar label="On pages it trained on" value={chanceOf(s.practice)} ink="blue" blind={blind} />
                {tested ? (
                  <Bar label="On new pages" value={chanceOf(s.judged)} ink={right ? "teal" : "pink"} blind={blind} />
                ) : (
                  <Hidden label="On new pages" />
                )}
                {m.id === "back" ? (
                  tested && s.table !== undefined ? (
                    <Bar label="Count table, same letters back, new pages" value={chanceOf(s.table)} ink="ink" blind={blind} />
                  ) : (
                    <Hidden label="Count table, same letters back, new pages" />
                  )
                ) : null}
              </div>
            </div>

            <div className="min-h-[3rem]" aria-live="polite">
              {/* The tested state, with its verdict and sweep, is the tallest this
                  region gets: hold its room from the start so nothing moves. */}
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
                        Test {s.label} on new pages
                      </button>
                      <p className="text-ink-soft text-[0.9375rem] leading-snug">
                        {touched ? "Your choice is final once tested." : "Drag the slider first."}
                      </p>
                    </div>
                  )
                }
                held={tested ? undefined : revealed(stops.length - 1 === target ? 0 : stops.length - 1, false, false)}
              />
            </div>
          </>
        )}
      </div>
    </GameShell>
  );
}
