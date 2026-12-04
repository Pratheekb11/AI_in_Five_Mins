"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  type BigramData,
  chanceOf,
  chanceOfLoss,
  CONTENDERS,
  contenderLoss,
  type CountScene,
  hint,
  MISSIONS,
  newScene,
  nextMission,
  pick,
  pointsOf,
  set,
  type Stop,
  stopsOf,
  winner,
} from "@/lib/game/countOrLearn";

/**
 * Count or Learn. Two sliders over real count tables built from Alice, then
 * one prediction against chapter 7's net, all scored on the same letters of
 * the last tenth of the book. The "h" of "childhood" rides along on the board.
 */

const fmt = (n: number) => n.toLocaleString("en-GB");
/** The bars' full width, in percent chance. The highest, on pages it counted, is about 32. */
const SCALE = 35;
type Ink = "teal" | "pink" | "blue" | "ink";
const BG: Record<Ink, string> = { teal: "bg-teal", pink: "bg-pink", blue: "bg-blue", ink: "bg-ink/45" };

/** A bet as a percentage that stays readable when it is tiny. */
function betText(p: number): string {
  if (p === 0) return "0%";
  const v = 100 * p;
  return v >= 1 ? `${v.toFixed(1)}%` : `${Number(v.toPrecision(2))}%`;
}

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

/** The word, with the letter being bet on and the letters it reads marked. */
function Word({ word, at, back }: { word: string; at: number; back: number }) {
  return (
    <span className="data">
      {Array.from(word).map((c, i) => (
        <span
          key={i}
          className={
            i === at
              ? "bg-pink-wash text-pink-text font-bold"
              : i >= at - back && i < at
                ? "bg-blue-wash text-blue-text font-bold"
                : "text-ink-soft"
          }
        >
          {c}
        </span>
      ))}
    </span>
  );
}

/** One real letter of the new pages, the "h" of "childhood", under this stop. */
function Specimen({ data, mission, value }: { data: BigramData; mission: string; value: number }) {
  const ex = data.example;
  const at = ex.word.indexOf("dh") + 1;
  if (mission === "zero")
    return (
      <p className="border-ink/20 rounded-[2px] border p-2 text-[0.8125rem] leading-snug">
        In <Word word={ex.word} at={at} back={1} />, its bet on &ldquo;{ex.truth}&rdquo; after &ldquo;d&rdquo;:{" "}
        <strong className="data text-pink-text">{betText(ex.byK[value])}</strong>
      </p>
    );
  const l = ex.leadIns[value];
  return (
    <p className="border-ink/20 rounded-[2px] border p-2 text-[0.8125rem] leading-snug">
      In <Word word={ex.word} at={at} back={l.back} />,{" "}
      {l.back === 0 ? (
        <>no lead-in</>
      ) : (
        <>
          &ldquo;<span className="data">{l.text}</span>&rdquo; counted {fmt(l.counted)} times,{" "}
          {l.followed === 0 ? "never" : `${fmt(l.followed)} times`} before &ldquo;{ex.truth}&rdquo;
        </>
      )}
      . Bet: <strong className="data text-pink-text">{betText(l.bet)}</strong>
    </p>
  );
}

/** Every stop of the slider at once, once the mission is passed: the far side is the lesson. */
function Sweep({ stops, at, practice }: { stops: Stop[]; at: number; practice: boolean }) {
  const top = Math.max(...stops.map((s) => Math.max(chanceOfLoss(s.judged), practice ? chanceOfLoss(s.practice ?? null) : 0)));
  const h = (v: number) => `${(100 * v) / top}%`;
  return (
    <figure>
      <figcaption className="text-ink-soft text-[0.75rem] leading-snug">
        Every stop on new pages{practice ? <>; <span className="text-blue-text font-semibold">line</span>: pages it counted</> : null}
      </figcaption>
      <div className="mt-0.5 flex gap-1" aria-hidden>
        {stops.map((s, i) => {
          const v = chanceOfLoss(s.judged);
          return (
            <div key={s.id} className="flex flex-1 flex-col items-center">
              <span className={`data text-[0.625rem] leading-tight tabular-nums ${i === at ? "text-teal-text font-bold" : ""}`}>
                {v.toFixed(1)}
              </span>
              <div className="relative h-10 w-full">
                <span className={`absolute inset-x-0 bottom-0 rounded-t-[1px] ${i === at ? "bg-teal" : "bg-ink/30"}`} style={{ height: h(v) }} />
                {practice ? (
                  <span className="bg-blue absolute inset-x-0 h-[2px]" style={{ bottom: h(chanceOfLoss(s.practice ?? null)) }} />
                ) : null}
              </div>
              <span className={`data text-[0.625rem] leading-tight ${i === at ? "text-teal-text font-bold" : "text-ink-faint"}`}>
                {s.label}
              </span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

function Predict({ data, scene, onPick }: { data: BigramData; scene: CountScene; onPick: (i: number) => void }) {
  const never = data.seen.find((s) => s.id === "never")!;
  const blind = chanceOf(data.blind);
  const best = winner(data);
  const chosen = scene.picked === null ? null : CONTENDERS[scene.picked];
  const inks: Record<string, Ink> = { five: "ink", net: "pink", three: "blue" };
  return (
    <div className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        {fmt(never.letters)} of the {fmt(data.evalPositions)} new-page letters, like the &ldquo;{data.neverExamples[0].truth}&rdquo; after &ldquo;
        <span className="data">{data.neverExamples[0].leadIn}</span>&rdquo;, follow 5 letters the table never once counted.
        {chosen === null ? " Pick one." : null}
      </p>
      {chosen === null ? (
        <div className="grid gap-2 sm:grid-cols-3">
          {CONTENDERS.map((c, i) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onPick(i)}
              className="plate tap border-ink/30 hover:bg-blue-wash px-3 py-2 text-left"
            >
              <span className="font-display block text-[0.9375rem] font-bold">{c.label}</span>
              <span className="text-ink-soft block text-[0.75rem] leading-snug">{c.note}</span>
            </button>
          ))}
        </div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-2">
          <p className="text-[0.8125rem] leading-snug">Typical bet on the real next letter, on those {fmt(never.letters)}:</p>
          {CONTENDERS.map((c) => (
            <Bar
              key={c.id}
              label={`${c.label}${c.id === chosen.id ? " (your pick)" : ""}`}
              value={chanceOf(contenderLoss(data, c.id))}
              ink={inks[c.id]}
              blind={blind}
            />
          ))}
          <p className="text-ink-faint text-[0.75rem] leading-snug">
            Dashed line: betting evenly on every character, {blind.toFixed(1)}%.
          </p>
          <p className={`text-[0.9375rem] leading-snug font-semibold ${chosen.id === best ? "text-teal-text" : "text-pink-text"}`}>
            {chosen.id === best ? "Right." : `Not this time: ${CONTENDERS.find((c) => c.id === best)!.label.toLowerCase()} bet best.`}{" "}
            {MISSIONS.find((m) => m.id === "predict")!.rule}
          </p>
        </motion.div>
      )}
    </div>
  );
}

export function CountOrLearn({ data }: { data: BigramData }) {
  const [scene, setScene] = useState<CountScene>(() => newScene());
  const [started, setStarted] = useState(false);

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const move = useCallback((v: number) => setScene((s) => set(data, s, v)), [data]);
  const choose = useCallback((i: number) => setScene((s) => pick(data, s, i)), [data]);
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const stops = stopsOf(data, mi);
  const s = stops[scene.value];
  const touched = scene.tries > 0;
  const blind = chanceOf(data.blind);
  const ok = scene.passed;
  const net = data.nets[0];
  const last = mi + 1 >= MISSIONS.length;
  const right = scene.picked !== null && CONTENDERS[scene.picked].id === winner(data);

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="count-or-learn"
      name="Count or Learn"
      instruction="Real count tables built from Alice, and a real net. Slide, then predict, and watch the bet on the real next letter."
      howToPlay={{
        goal: "When is counting enough, and when does a net do better?",
        steps: [
          "Missions 1 and 2 give you one slider each. Every stop is a real table.",
          "Mission 3 asks you to predict which of three models bets best, then shows you.",
          "Every number is measured in this site's build.",
        ],
        controls: "Drag or tap the slider; tap your pick.",
        scoring: "100 points for each slider mission, 100 for a right prediction.",
      }}
      phase={!started ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={pointsOf(data, scene)}
      mood={!touched ? "think" : m.id === "predict" ? (right ? "cheer" : "wince") : ok ? "cheer" : "think"}
      readouts={[{ label: "Mission", value: `${mi + 1}/${MISSIONS.length}`, accent: true }]}
      again={
        <div className="max-w-md text-left">
          <p className="display-md mb-3">What you found</p>
          <ul className="space-y-2 text-[0.9375rem] leading-snug">
            {MISSIONS.map((x) => (
              <li key={x.id}>{x.rule}</li>
            ))}
          </ul>
        </div>
      }
      footer={
        <>
          Counted on the first {fmt(data.corpus.train)} characters of {data.corpus.title}; scored on{" "}
          {fmt(data.evalPositions)}{" "}letters of the last tenth, which nothing here was built from. The net
          is chapter 7&rsquo;s (Adam, rate falling to a tenth), averaged over {net.perSeed.length} runs.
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
          <Predict data={data} scene={scene} onPick={choose} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-5">
            <div className="space-y-2">
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="count" className="text-[0.9375rem] font-semibold">
                    {m.knob}
                  </label>
                  <output htmlFor="count" className="text-blue-text shrink-0 font-bold">
                    {s.label}
                  </output>
                </div>
                <input
                  id="count"
                  type="range"
                  min={0}
                  max={stops.length - 1}
                  step={1}
                  value={scene.value}
                  onChange={(e) => move(Number(e.target.value))}
                  className="accent-blue h-2 w-full"
                />
                <div className="text-ink-faint flex justify-between gap-1 text-[0.6875rem]" aria-hidden>
                  {stops.map((x) => (
                    <span key={x.id} className="w-0 flex-1 text-center first:text-left last:text-right">
                      {x.label}
                    </span>
                  ))}
                </div>
              </div>
              <p className={`text-ink-soft text-[0.8125rem] leading-snug ${ok ? "hidden sm:block" : ""}`}>
                {m.id === "zero"
                  ? `A fake count is a pretend sighting added to every cell before counts become bets; 0.1 is a tenth of one. ${fmt(data.pairs.zeroCells)} of its ${fmt(data.pairs.cells)} pairs were never counted.`
                  : `The lead-in is the last few letters it looks up. Each table gets ${data.pinch} fake counts, as in mission 1. 1 back is the pair table.`}
              </p>
              <Specimen data={data} mission={m.id} value={scene.value} />
            </div>
            <div className="space-y-2">
              <p className="text-ink-soft text-[0.8125rem] leading-snug">Its typical bet on the real next letter:</p>
              {m.id === "back" ? (
                <Bar label="On pages it counted" value={chanceOfLoss(s.practice ?? null)} ink="blue" blind={blind} />
              ) : null}
              <Bar label="On new pages" value={chanceOfLoss(s.judged)} ink={touched && ok ? "teal" : "pink"} blind={blind} />
              {m.id === "back" ? (
                <Bar label="Chapter 7's net, 5 letters back" value={chanceOf(net.heldOut)} ink="ink" blind={blind} />
              ) : null}
              <p className={`text-ink-faint text-[0.75rem] leading-snug ${ok ? "hidden sm:block" : ""}`}>
                Dashed line: betting evenly on every character, {blind.toFixed(1)}%.
              </p>
            </div>
          </div>
        )}

        <div className="min-h-[3rem]" aria-live="polite">
          {m.id === "predict" ? (
            ok ? (
              <button type="button" onClick={onward} className="plate misreg btn-primary font-display px-5 py-2 font-bold">
                See what you found
              </button>
            ) : null
          ) : !touched ? (
            <p className="text-ink-soft text-[0.9375rem] leading-snug">
              {m.id === "zero" ? hint(data, mi, scene.value) : "Drag the slider."}
            </p>
          ) : ok ? (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                <p className="text-teal-text text-[0.9375rem] leading-snug font-semibold">Done. {m.rule}</p>
                <button
                  type="button"
                  onClick={onward}
                  className="plate misreg btn-primary font-display shrink-0 self-start px-5 py-2 font-bold sm:self-auto"
                >
                  {last ? "See what you found" : "Next mission"}
                </button>
              </div>
              <Sweep stops={stops} at={scene.value} practice={m.id === "back"} />
            </motion.div>
          ) : (
            <p className="text-[0.9375rem] leading-snug">{hint(data, mi, scene.value)}</p>
          )}
        </div>
      </div>
    </GameShell>
  );
}
