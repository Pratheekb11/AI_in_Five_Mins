"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  CHOICES,
  correctChoice,
  perChar,
  hint,
  type Lang,
  lock,
  lockedRight,
  MISSIONS,
  newScene,
  nextMission,
  passes,
  pick,
  pointsOf,
  rareShare,
  ratio,
  ROUND_MERGES,
  set,
  type TokenizerData,
  type TokenizerScene,
} from "@/lib/game/trainTheTokenizer";

/**
 * Train the Tokenizer. One slider over a real BPE tokenizer trained on Alice
 * (how many merges), then two predictions: what the same chapter costs in
 * French, and how GPT-4o's tokenizer splits a number.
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
const LANG: Record<Lang, string> = {
  en: "English",
  fr: "French",
  de: "German",
};

function Bar({
  label,
  value,
  max,
  text,
  ink,
  line,
}: {
  label: string;
  value: number;
  max: number;
  text: string;
  ink: Ink;
  line?: number;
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
          animate={{ width: `${Math.min(100, (100 * value) / max)}%` }}
          transition={{ type: "spring", stiffness: 300, damping: 32 }}
        />
        {line !== undefined ? (
          <span
            aria-hidden
            className="border-ink/60 absolute top-[-3px] bottom-[-3px] border-l border-dashed"
            style={{ left: `${(100 * line) / max}%` }}
          />
        ) : null}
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

function Chips({ tokens }: { tokens: string[] }) {
  return (
    <span className="flex flex-wrap gap-[3px]">
      {tokens.map((t, i) => (
        <span
          key={i}
          className="data border-ink/25 bg-paper-sunk rounded-[2px] border px-[3px] text-[0.75rem] leading-tight whitespace-pre"
        >
          {show(t)}
        </span>
      ))}
    </span>
  );
}

/** Mission 1 once tested: every stop's share of rare tokens. */
function Sweep({ data, at }: { data: TokenizerData; at: number }) {
  const ink = (i: number) =>
    passes(data, i) ? "teal" : i === at ? "pink" : null;
  return (
    <figure>
      <figcaption className="text-ink-soft text-[0.75rem] leading-snug">
        Rare tokens at every stop; dashed line: half
      </figcaption>
      <ul className="sr-only">
        {data.stops.map((s) => (
          <li key={s.merges}>
            {fmt(s.merges)} merges: {Math.round(100 * rareShare(s))}% rare
          </li>
        ))}
      </ul>
      <div className="mt-0.5 flex gap-1" aria-hidden>
        {data.stops.map((s, i) => {
          const v = rareShare(s);
          const k = ink(i);
          const text =
            k === "teal"
              ? "text-teal-text font-bold"
              : k === "pink"
                ? "text-pink-text font-bold"
                : "";
          return (
            <div key={s.merges} className="flex flex-1 flex-col items-center">
              <span
                className={`data text-[0.75rem] leading-tight tabular-nums ${text}`}
              >
                {Math.round(100 * v)}%
              </span>
              <div className="relative h-10 w-full sm:h-12">
                <span
                  className={`absolute inset-x-0 bottom-0 rounded-t-[1px] ${k === "teal" ? "bg-teal" : k === "pink" ? "bg-pink" : "bg-ink/30"}`}
                  style={{ height: `${100 * v}%` }}
                />
                <span className="border-ink/60 absolute inset-x-0 bottom-1/2 border-t border-dashed" />
              </div>
              <span
                className={`data text-[0.75rem] leading-tight ${text || "text-ink-faint"}`}
              >
                {fmt(s.merges)}
              </span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

/** Mission 2's evidence: the same chapter, three languages, two tokenizers. */
function Languages({ data }: { data: TokenizerData }) {
  const ours = data.stops.find((s) => s.merges === ROUND_MERGES)!;
  const max = Math.max(
    ...(["en", "fr", "de"] as Lang[]).map((l) => ours.chapter[l].tokens),
  );
  const rows = (by: "ours" | "o200k") =>
    (["en", "fr", "de"] as Lang[]).map((l) => {
      const tokens =
        by === "ours" ? ours.chapter[l].tokens : data.o200k.chapter[l].tokens;
      const r = ratio(data, l, by);
      return (
        <Bar
          key={l}
          label={LANG[l]}
          value={tokens}
          max={max}
          text={`${fmt(tokens)}${l === "en" ? "" : ` · ${r.toFixed(2)}×`}`}
          ink={l === "en" ? "ink" : by === "ours" ? "pink" : "teal"}
        />
      );
    });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <p className="label text-ink-faint">
          Ours, at {fmt(ROUND_MERGES)} merges
        </p>
        {rows("ours")}
      </div>
      <div className="space-y-1.5">
        <p className="label text-ink-faint">GPT-4o&rsquo;s tokenizer</p>
        {rows("o200k")}
      </div>
    </div>
  );
}

/** Mission 3's evidence: the three ways of writing it, as GPT-4o's tokenizer splits them. */
function Formats({
  data,
  picked,
  answer,
}: {
  data: TokenizerData;
  picked: number;
  answer: number;
}) {
  return (
    <ul className="space-y-1.5">
      {CHOICES.format.map((c, i) => {
        const { pieces } = data.o200k.formats.find((f) => f.n === c.id)!;
        const ring =
          i === answer
            ? "border-teal bg-teal-wash"
            : i === picked
              ? "border-pink"
              : "border-ink/20";
        return (
          <li
            key={c.id}
            className={`flex items-center gap-3 rounded-[2px] border p-2 ${ring}`}
          >
            <span className="data w-24 shrink-0 text-[0.8125rem]">{c.id}</span>
            <Chips tokens={pieces} />
            <span className="text-ink-soft ml-auto shrink-0 text-[0.75rem]">
              {i === answer ? "lines up" : i === picked ? "your pick" : ""}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const times = (v: number) => `${v.toFixed(2)}×`;

function verdict(data: TokenizerData, mission: number, picked: number): string {
  const right = picked === correctChoice(data, mission);
  const id = MISSIONS[mission].id;
  if (id === "language") {
    const longer = Math.round(
      100 * (data.corpus.chapter.fr / data.corpus.chapter.en - 1),
    );
    return `${right ? "Right" : "Not quite"}: French cost ${times(ratio(data, "fr", "ours"))} English on ours, ${times(ratio(data, "fr", "o200k"))} on GPT-4o's, which learned many languages. The translation is ${longer}% longer; per character, ${times(perChar(data, "fr", "ours"))} and ${times(perChar(data, "fr", "o200k"))}.`;
  }
  const split = (n: string) =>
    data.o200k.formats.find((f) => f.n === n)!.pieces.join("|");
  return `${right ? "Right" : "Not quite"}: with commas it is ${split("1,234,567")}, millions, thousands, units. Digits only give ${split("1234567")}: the 7 is the units, and nothing says so.`;
}

/** A pick mission: three options, then the evidence. */
function Pick({
  data,
  scene,
  onPick,
}: {
  data: TokenizerData;
  scene: TokenizerScene;
  onPick: (i: number) => void;
}) {
  const mi = scene.mission;
  const id = MISSIONS[mi].id as "language" | "format";
  const answer = correctChoice(data, mi);
  const reveal = (picked: number, live: boolean) => (
    <motion.div
      initial={live ? { opacity: 0, y: 6 } : false}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-3"
    >
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said:{" "}
        <strong className="text-ink">{CHOICES[id][picked].label}</strong>
      </p>
      {id === "language" ? (
        <Languages data={data} />
      ) : (
        <Formats data={data} picked={picked} answer={answer} />
      )}
      <p
        className={`text-[0.9375rem] leading-snug font-semibold ${picked === answer ? "text-teal-text" : "text-pink-text"}`}
      >
        {verdict(data, mi, picked)}{" "}
        <span className="text-ink font-normal">{MISSIONS[mi].rule}</span>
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
                {CHOICES[id].map((c, i) => (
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
                Pick one to see the real counts.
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

export function TrainTheTokenizer({ data }: { data: TokenizerData }) {
  const [scene, setScene] = useState<TokenizerScene>(() => newScene());
  const [started, setStarted] = useState(false);

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const move = useCallback(
    (v: number) => setScene((s) => set(data, s, v)),
    [data],
  );
  const commit = useCallback(() => setScene((s) => lock(data, s)), [data]);
  const choose = useCallback(
    (i: number) => setScene((s) => pick(data, s, i)),
    [data],
  );
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const stops = data.stops;
  const s = stops[scene.value];
  const touched = scene.tries > 0;
  const tested = scene.locked !== null;
  const right = lockedRight(data, scene);
  const last = mi + 1 >= MISSIONS.length;
  const target = stops.findIndex((_, i) => passes(data, i));
  const frame = data.reel.frames.find((f) => f.merges === s.merges)!;
  const maxFresh = stops[0].fresh;

  const revealed = (at: number, isRight: boolean, live: boolean) => (
    <motion.div
      initial={live ? { opacity: 0, y: 6 } : false}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-2"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <p
          className={`text-[0.9375rem] leading-snug font-semibold ${isRight ? "text-teal-text" : "text-pink-text"}`}
        >
          {isRight
            ? "Right. "
            : `Not ${fmt(stops[at].merges)}. ${hint(data, at)} `}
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
      gameId="train-the-tokenizer"
      name="Train the Tokenizer"
      instruction="A real tokenizer trained on Alice. Choose its size, test it, then predict two things."
      howToPlay={{
        goal: "How big should a tokenizer be, who pays more for it, and how does a real model see a number?",
        steps: [
          "Mission 1: slide the merges while watching new pages get shorter, then test how many of its tokens are rare.",
          "Missions 2 and 3: pick an answer, then see the real counts.",
          "Every number is measured: our tokenizer in this site's build, and GPT-4o's own tokenizer.",
        ],
        controls: "Drag or tap the slider, then press Test; tap your pick.",
        scoring: "100 points for each answer right first time.",
      }}
      phase={!started ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={pointsOf(scene)}
      mood={!scene.passed ? "think" : right ? "cheer" : "wince"}
      readouts={[
        {
          label: "Mission",
          value: `${mi + 1}/${MISSIONS.length}`,
          accent: true,
        },
      ]}
      again={
        <p className="max-w-md text-left text-[0.9375rem] leading-snug">
          {pointsOf(scene) / 100} of {MISSIONS.length} right. What it means for
          your token budget is on the next screen.
        </p>
      }
      footer={
        <>
          Byte-level BPE trained on the first {fmt(data.corpus.train)}{" "}
          characters of {data.corpus.title}; new pages are the last{" "}
          {fmt(data.corpus.fresh)}. Chapter 12 from Project Gutenberg in each
          language. GPT-4o&rsquo;s counts from o200k_base.
        </>
      }
    >
      <div className="space-y-3 p-3 sm:p-5 md:p-6">
        <div>
          <motion.p
            key={m.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="font-display text-[1.125rem] leading-tight font-bold sm:text-[1.375rem]"
          >
            {m.goal}
          </motion.p>
        </div>

        {m.id !== "merges" ? (
          <>
            <Pick data={data} scene={scene} onPick={choose} />
            <div className="min-h-[3rem]">
              {scene.passed ? (
                <button
                  type="button"
                  onClick={onward}
                  className="plate misreg btn-primary font-display px-5 py-2 font-bold"
                >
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
                    <label
                      htmlFor="merges"
                      className="text-[0.9375rem] font-semibold"
                    >
                      Merges learned
                    </label>
                    <output
                      htmlFor="merges"
                      className="text-blue-text shrink-0 font-bold"
                    >
                      {fmt(s.merges)}
                    </output>
                  </div>
                  <input
                    id="merges"
                    type="range"
                    min={0}
                    max={stops.length - 1}
                    step={1}
                    value={scene.value}
                    onChange={(e) => move(Number(e.target.value))}
                    aria-valuetext={`${fmt(s.merges)} merges`}
                    className="accent-blue relative h-2 w-full"
                    /* The site grows every slider's box to a 44px touch target;
                       the label and ticks may sit inside that invisible room. */
                    style={{
                      marginBlock:
                        "calc((20px - 44px / var(--fit-zoom, 1)) / 2)",
                    }}
                  />
                  <div
                    className="text-ink-faint pointer-events-none relative h-4 text-[0.75rem]"
                    aria-hidden
                    /* Up into the slider's invisible touch room: about 14 screen px. */
                    style={{ marginTop: "calc(-14px / var(--fit-zoom, 1))" }}
                  >
                    {stops.map((x, i) => (
                      <span
                        key={x.merges}
                        className="absolute top-0 -translate-x-1/2"
                        style={{
                          left: `calc(8px + (100% - 16px) * ${i / (stops.length - 1)})`,
                        }}
                      >
                        {x.merges >= 1000
                          ? `${(x.merges / 1000).toFixed(x.merges % 1000 ? 1 : 0)}k`
                          : x.merges}
                      </span>
                    ))}
                  </div>
                </div>
                {tested ? (
                  <Sweep data={data} at={scene.locked!} />
                ) : (
                  <div className="border-ink/20 space-y-1.5 rounded-[2px] border p-2 text-[0.8125rem] leading-snug">
                    <Chips tokens={frame.tokens} />
                    <p className="text-ink-soft">
                      <strong className="data text-ink">
                        {frame.tokens.length}
                      </strong>{" "}
                      tokens for this sentence · vocabulary 256 +{" "}
                      {fmt(s.merges)} ={" "}
                      <strong className="data text-ink">{fmt(s.vocab)}</strong>
                    </p>
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Bar
                  label="New pages, tokens per 100 characters"
                  value={s.fresh}
                  max={maxFresh}
                  text={s.fresh.toFixed(1)}
                  ink="blue"
                />
                <p className="text-[0.875rem] leading-snug">
                  {s.lastPair === null ? (
                    <span className="text-ink-soft">No merges yet.</span>
                  ) : (
                    <>
                      The newest token&rsquo;s pair was seen{" "}
                      <strong
                        className={`data tabular-nums ${s.lastPair < data.rareBelow ? "text-pink-text" : "text-ink"}`}
                      >
                        {fmt(s.lastPair)}
                      </strong>{" "}
                      times.
                    </>
                  )}
                </p>
                {tested ? (
                  <Bar
                    label={`Learned tokens seen under ${data.rareBelow} times`}
                    value={rareShare(s)}
                    max={1}
                    text={
                      s.merges === 0
                        ? "none learned"
                        : `${fmt(s.rare)} of ${fmt(s.merges)}`
                    }
                    ink={right ? "teal" : "pink"}
                    line={0.5}
                  />
                ) : (
                  <Hidden
                    label={`Learned tokens seen under ${data.rareBelow} times`}
                  />
                )}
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
                        Test {fmt(s.merges)} merges
                      </button>
                      <p className="text-ink-soft text-[0.9375rem] leading-snug">
                        {touched
                          ? "Your choice is final once tested."
                          : "Drag the slider first."}
                      </p>
                    </div>
                  )
                }
                held={
                  tested
                    ? undefined
                    : revealed(
                        target === stops.length - 1 ? 0 : stops.length - 1,
                        false,
                        false,
                      )
                }
              />
            </div>
          </>
        )}
      </div>
    </GameShell>
  );
}
