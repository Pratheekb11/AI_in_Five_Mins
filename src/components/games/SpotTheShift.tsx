"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  type ChatData,
  afterStart,
  clip,
  correctChoice,
  inspect,
  kindOf,
  KIND_WORDS,
  MISSIONS,
  newScene,
  nextMission,
  optionsOf,
  percent,
  pick,
  showToken,
  pickedRight,
  pointsOf,
  type ShiftScene,
} from "@/lib/game/spotTheShift";

/**
 * Spot the Shift. Three predictions about a real base model and the same
 * model after chat training, each answered by measurements from this
 * site's build: how far its weights moved, how often its words were the
 * base model's own first choice, and whether the base model knows when to
 * stop.
 */

const fmt = (n: number) => n.toLocaleString("en-GB");
/** A token in the running answer: spaces kept, a line break shown and kept. */
const shown = (t: string) => t.replace(/\n/g, "↵\n");

const SHORT_KIND = { unshifted: "first choice", marginal: "2nd or 3rd", shifted: "further down" } as const;

const KIND_INK = {
  unshifted: "",
  marginal: "bg-blue-wash",
  shifted: "bg-pink-wash text-pink-text font-bold",
} as const;

/* ------------------------------------------------------------ weights -- */

function Weights({ data }: { data: ChatData }) {
  const w = data.weights;
  const top = Math.max(...w.byLayer.map((l) => l.relative));
  const embed = w.byKind.find((k) => k.kind === "embed_tokens");
  return (
    <div className="space-y-2">
      <p className="text-[0.9375rem] leading-snug">
        <span className="data text-blue-text text-[1.25rem] font-bold">{percent(w.relative)}</span> overall: the size of every
        change put together, against the size of the weights. {percent(1 - w.unchanged)} of its {fmt(Math.round(w.numbers / 1e6))}{" "}
        million numbers moved at least a little.
      </p>
      <div>
        <p className="text-ink-faint text-[0.75rem]">Change in each of its {w.byLayer.length} blocks, first to last</p>
        <div className="border-ink/15 bg-paper-sunk mt-0.5 flex h-16 items-end gap-[2px] rounded-[2px] border p-1" aria-hidden>
          {w.byLayer.map((l) => (
            <motion.span
              key={l.layer}
              className="bg-blue block flex-1"
              initial={{ height: 0 }}
              animate={{ height: `${(100 * l.relative) / top}%` }}
              transition={{ type: "spring", stiffness: 260, damping: 30, delay: l.layer * 0.015 }}
            />
          ))}
        </div>
        <p className="text-ink-faint mt-0.5 flex justify-between text-[0.75rem]">
          <span>block 1: {percent(w.byLayer[0].relative)}</span>
          <span>most: {percent(top)}</span>
        </p>
      </div>
      {embed ? (
        <p className="text-ink-soft text-[0.8125rem] leading-snug">
          Its table of token meanings, shared with its output, moved most: {percent(embed.relative)}.
        </p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------- shift -- */

function Shares({ data }: { data: ChatData }) {
  const s = data.shift;
  const parts = [
    { k: "unshifted" as const, v: s.unshifted, ink: "bg-ink/35" },
    { k: "marginal" as const, v: s.marginal, ink: "bg-blue" },
    { k: "shifted" as const, v: s.shifted, ink: "bg-pink" },
  ];
  return (
    <div>
      <div className="border-ink/15 flex h-4 overflow-hidden rounded-[2px] border" aria-hidden>
        {parts.map((p) => (
          <motion.span
            key={p.k}
            className={`block h-full ${p.ink}`}
            initial={{ width: 0 }}
            animate={{ width: `${100 * p.v}%` }}
            transition={{ type: "spring", stiffness: 260, damping: 32 }}
          />
        ))}
      </div>
      <ul className="mt-1 grid grid-cols-3 gap-x-2 text-[0.75rem] leading-tight">
        {parts.map((p) => (
          <li key={p.k}>
            <span className={`mr-1 inline-block h-2.5 w-2.5 align-middle ${p.ink}`} aria-hidden />
            <strong className="data">{percent(p.v)}</strong> {SHORT_KIND[p.k]}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tokens({ data, scene, onTap }: { data: ChatData; scene: ShiftScene; onTap: (i: number) => void }) {
  const ex = data.example;
  const at = scene.inspect;
  return (
    <div className="space-y-1">
      <p className="text-[0.8125rem] leading-snug">
        <span className="text-ink-faint">Asked: </span>
        <strong>{ex.instruction}</strong>
      </p>
      <p className="bg-paper-sunk border-ink/15 rounded-[2px] border p-2 text-[0.8125rem] leading-[1.45] whitespace-pre-wrap">
        {ex.pieces.map((t, i) => {
          const k = kindOf(ex.baseRank[i]);
          return (
            <button
              key={i}
              type="button"
              onClick={() => onTap(i)}
              aria-label={`${showToken(t)}: ${KIND_WORDS[k]}`}
              aria-pressed={at === i}
              className={`${KIND_INK[k]} ${at === i ? "outline-ink outline-2" : ""} cursor-pointer rounded-[1px]`}
            >
              {shown(t)}
            </button>
          );
        })}
      </p>
      <p className="text-ink-soft min-h-[2.5em] text-[0.8125rem] leading-snug" aria-live="polite">
        {at === null ? (
          "Tap a token to see what the base model would have written there."
        ) : (
          <>
            Chat model: <strong className="data">{showToken(ex.pieces[at])}</strong>. Base model&rsquo;s first choice:{" "}
            <strong className="data">{showToken(ex.baseTop[at])}</strong>
            {ex.baseRank[at] === 0 ? ", the same." : `; the chat model's pick was its number ${ex.baseRank[at] + 1}.`}
          </>
        )}
      </p>
    </div>
  );
}

/* --------------------------------------------------------------- stop -- */

function Stop({ data }: { data: ChatData }) {
  const e = data.ends;
  const ex = data.example;
  const cond = (c: string) => data.template.find((t) => t.condition === c)!;
  const count = (c: string) => `${Math.round(cond(c).stopped * cond(c).runs)} of ${cond(c).runs}`;
  return (
    <div className="space-y-2">
      <div className="space-y-1 text-[0.875rem]">
        {[
          { who: "Chat model: the marker", v: e.chat.median, ink: "bg-teal" },
          { who: "Base model: the marker", v: e.base.median, ink: "bg-pink" },
          { who: "Base model: marker or end of text", v: e.baseAny.median, ink: "bg-ink/45" },
        ].map((r) => (
          <div key={r.who}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0">{r.who}</span>
              <span className="data shrink-0 font-bold">{percent(r.v)}</span>
            </div>
            <div className="bg-paper-sunk border-ink/15 mt-0.5 h-3 rounded-[2px] border">
              <motion.span
                className={`block h-full ${r.ink}`}
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(0.5, 100 * r.v)}%` }}
                transition={{ type: "spring", stiffness: 260, damping: 32 }}
              />
            </div>
          </div>
        ))}
        <p className="text-ink-faint text-[0.75rem]">Chance of stopping right after a finished answer, middle of {e.answers}</p>
      </div>
      {!ex.baseTemplateStopped ? (
        <div className="bg-paper-sunk border-ink/15 rounded-[2px] border p-2">
          <p className="label text-ink-faint">The base model behind the template: {ex.instruction}</p>
          <p className="text-[0.8125rem] leading-snug">
            {clip(ex.baseTemplate.replace(/\s+/g, " "), 240)}{" "}
            <span className="text-ink-faint">and on, to the {fmt(data.requests.maxLong)}-token limit</span>
          </p>
        </div>
      ) : null}
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        Stopped by itself within {fmt(data.requests.maxLong)} tokens: the chat model in {count("chat-template")}; the base model
        given plain text in {count("base-raw")}, behind the template in {count("base-template")}.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ verdict -- */

function verdict(d: ChatData, mission: number, picked: number): string {
  const right = picked === correctChoice(d, mission);
  switch (MISSIONS[mission].id) {
    case "weights":
      return right ? `Right: ${percent(d.weights.relative)}.` : `Not that: ${percent(d.weights.relative)}.`;
    case "shift":
      return right ? `Right: ${percent(d.shift.unshifted)}.` : `It was ${percent(d.shift.unshifted)}.`;
    case "stop":
      return right
        ? `Right: ${percent(d.ends.base.median)}, against the chat model's ${percent(d.ends.chat.median)}.`
        : `It was ${percent(d.ends.base.median)}, against the chat model's ${percent(d.ends.chat.median)}.`;
  }
}

function Reveal({ data, scene, live, onTap }: { data: ChatData; scene: ShiftScene; live: boolean; onTap: (i: number) => void }) {
  const mi = scene.mission;
  const id = MISSIONS[mi].id;
  const picked = scene.picked ?? correctChoice(data, mi);
  const right = picked === correctChoice(data, mi);
  return (
    <motion.div initial={live ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mi)[picked].label}</strong>
      </p>
      {id === "weights" ? (
        <Weights data={data} />
      ) : id === "shift" ? (
        <div className="grid gap-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:gap-4">
          <Tokens data={data} scene={scene} onTap={onTap} />
          <div className="space-y-2">
            <p className="text-ink-faint text-[0.75rem]">
              All {fmt(data.shift.tokens)} tokens of its {data.shift.answers} answers
            </p>
            <Shares data={data} />
            <p className="text-ink-soft text-[0.8125rem] leading-snug">
              Further down: {percent(data.shift.byPos[0].shifted)}{" "}of each answer&rsquo;s first {data.shift.byPos[0].to} tokens,{" "}
              {percent(afterStart(data))}{" "}of the rest.
            </p>
          </div>
        </div>
      ) : (
        <Stop data={data} />
      )}
      <p
        role={live ? "status" : undefined}
        className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}
      >
        {verdict(data, mi, picked)} <span className="text-ink font-normal">{MISSIONS[mi].rule}</span>
      </p>
    </motion.div>
  );
}

export function SpotTheShift({ data }: { data: ChatData }) {
  const [scene, setScene] = useState<ShiftScene>(() => newScene());
  const [started, setStarted] = useState(false);

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const choose = useCallback((i: number) => setScene((s) => pick(data, s, i)), [data]);
  const tap = useCallback((i: number) => setScene((s) => inspect(data, s, i)), [data]);
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const last = mi + 1 >= MISSIONS.length;
  const right = pickedRight(data, scene);
  const options = optionsOf(mi);
  /* The held reveal is the right answer's, so the room is sized before any pick. */
  const held: ShiftScene = { ...scene, picked: correctChoice(data, mi), inspect: null };

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="spot-the-shift"
      name="Spot the Shift"
      instruction="A real base model and the same model after chat training. Predict three things, then see them measured."
      howToPlay={{
        goal: "What did chat training change: the weights, the words, or the ending?",
        steps: [
          "Each mission asks one question about the two models. Pick an answer.",
          "Then see the measurement from this site's build, and in mission 2 tap any token to compare the two models.",
          `Every number is measured: ${data.models.base} and ${data.models.chat}, ${data.shift.answers} real requests.`,
        ],
        controls: "Tap your pick; tap a token to inspect it.",
        scoring: "100 points for each answer right.",
      }}
      phase={!started ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={pointsOf(scene)}
      mood={!scene.passed ? "think" : right ? "cheer" : "wince"}
      readouts={[{ label: "Mission", value: `${mi + 1}/${MISSIONS.length}`, accent: true }]}
      again={
        <p className="max-w-md text-left text-[0.9375rem] leading-snug">
          {pointsOf(scene) / 100} of {MISSIONS.length} right. What it means when you pick a model is on the next screen.
        </p>
      }
      footer={
        <>
          {data.models.base} and {data.models.chat} from their published weights, each always taking its top choice, on {data.shift.answers} requests from{" "}
          databricks-dolly-15k. A token counts as the base model&rsquo;s choice if it ranked it first, given the same text before it
          (Lin et al. 2023).
        </>
      }
    >
      <div className="space-y-3 p-3 sm:p-5 md:p-6">
        <motion.p
          key={m.id}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="font-display text-[1.0625rem] leading-tight font-bold sm:text-[1.375rem]"
        >
          {m.goal(data)}
        </motion.p>
        <div>
          <HoldRoom
            shown={
              scene.picked === null ? (
                <div className="grid gap-2 sm:grid-cols-3">
                  {options.map((c, i) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => choose(i)}
                      className="plate tap border-ink/30 hover:bg-blue-wash px-3 py-2 text-left text-[0.9375rem] leading-snug font-semibold"
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              ) : (
                <Reveal data={data} scene={scene} live onTap={tap} />
              )
            }
            held={scene.picked === null ? <Reveal data={data} scene={held} live={false} onTap={() => {}} /> : undefined}
          />
        </div>
        <div className="min-h-[3rem]">
          {scene.passed ? (
            <button type="button" onClick={onward} className="plate misreg btn-primary font-display px-5 py-2 font-bold">
              {last ? "Finish" : "Next mission"}
            </button>
          ) : null}
        </div>
      </div>
    </GameShell>
  );
}
