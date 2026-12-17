"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  aroundBreak,
  brokeScript,
  type RollScene,
  scriptRuns,
  type SamplingData,
  type SettingId,
  correctChoice,
  fmt,
  MISSIONS,
  newScene,
  nextMission,
  numbersSeen,
  optionsOf,
  percent,
  pick,
  pickedRight,
  pointsOf,
  resultOf,
  settingOf,
  settingShort,
  settingWords,
  shortOf,
  showToken,
  storyOf,
  withheld,
} from "@/lib/game/callTheRoll";

/**
 * Call the Roll. Three predictions about one real chat model asked the same
 * questions again and again, each answered by draws made in this site's
 * build: what temperature 0 says, which numbers a "random" pick can land on
 * at the model's defaults, and whether top-p rescues a story run too hot.
 */

/* ------------------------------------------------------------ capital -- */

const CAPITAL_ROWS: SettingId[] = ["t0", "t07", "t1", "defaults"];

function Capital({ data }: { data: SamplingData }) {
  const cap = shortOf(data, "capital");
  const top = cap.first.top.slice(0, 5);
  const scale = top[0][1];
  const inkOf = (t: string) =>
    /^\s*Can/.test(t) ? "bg-teal" : /^\s*Sy/.test(t) ? "bg-pink" : "bg-ink/30";
  return (
    <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
      <div>
        <p className="text-ink-faint text-[0.75rem]">
          Its chances for the first token of the answer
        </p>
        <ul className="mt-0.5 space-y-0.5">
          {top.map(([t, p]) => (
            <li
              key={t}
              className="grid grid-cols-[6.25rem_1fr_2.5rem] items-center gap-1.5 text-[0.8125rem]"
            >
              <span className="font-data truncate">{showToken(t)}</span>
              <span className="bg-paper-sunk border-ink/15 h-3 rounded-[2px] border">
                <motion.span
                  className={`block h-full ${inkOf(t)}`}
                  initial={{ width: 0 }}
                  animate={{ width: `${(100 * p) / scale}%` }}
                  transition={{ type: "spring", stiffness: 260, damping: 32 }}
                />
              </span>
              <span className="data text-right">{percent(p)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="text-ink-faint text-[0.75rem]">
          {data.runs} answers at each setting:{" "}
          <span className="text-teal-text font-semibold">Canberra</span>,{" "}
          <span className="text-pink-text font-semibold">Sydney</span>, other
        </p>
        <ul className="mt-0.5 space-y-1">
          {CAPITAL_ROWS.map((id) => {
            const r = resultOf(data, "capital", id);
            const c = r.tally.Canberra ?? 0;
            const s = r.tally.Sydney ?? 0;
            return (
              <li
                key={id}
                className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-1.5 text-[0.75rem]"
              >
                <span className="leading-tight">
                  {settingShort(settingOf(data, id))}
                </span>
                <span className="border-ink/15 flex h-4 overflow-hidden rounded-[2px] border">
                  <span
                    className="bg-teal block h-full"
                    style={{ width: `${(100 * c) / r.runs}%` }}
                  />
                  <span
                    className="bg-pink block h-full"
                    style={{ width: `${(100 * s) / r.runs}%` }}
                  />
                  <span className="bg-ink/20 block h-full flex-1" />
                </span>
                <span className="data text-right whitespace-nowrap">
                  <span className="text-teal-text">{c}</span> ·{" "}
                  <span className="text-pink-text">{s}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- number -- */

function Histogram({
  data,
  setting,
}: {
  data: SamplingData;
  setting: SettingId;
}) {
  const r = resultOf(data, "number", setting);
  const n = numbersSeen(data, setting).length;
  const counts = Array.from(
    { length: 10 },
    (_, i) => r.tally[String(i + 1)] ?? 0,
  );
  const top = Math.max(...counts);
  const fav = counts.indexOf(top);
  return (
    <div className="min-w-0">
      <p className="sr-only">
        {settingWords(settingOf(data, setting))}, {r.runs} runs:{" "}
        {counts.map((c, i) => `${i + 1}: ${c}`).join(", ")}
        {r.tally.other ? `; something else: ${r.tally.other}` : ""}.
      </p>
      <p className="text-ink-faint text-[0.75rem] leading-tight">
        {settingShort(settingOf(data, setting))}:{" "}
        <strong className="text-ink">{n}</strong> different
      </p>
      <div
        className="border-ink/15 bg-paper-sunk mt-0.5 flex h-16 items-end gap-[3px] rounded-[2px] border p-1"
        aria-hidden
      >
        {Array.from({ length: 10 }, (_, i) => {
          const c = r.tally[String(i + 1)] ?? 0;
          return (
            <motion.span
              key={i}
              className={`block flex-1 ${i === fav ? "bg-pink" : "bg-blue"}`}
              initial={{ height: 0 }}
              animate={{ height: `${c ? Math.max(3, (100 * c) / top) : 0}%` }}
              transition={{
                type: "spring",
                stiffness: 260,
                damping: 30,
                delay: i * 0.02,
              }}
            />
          );
        })}
      </div>
      <p className="text-ink-faint font-data mt-0.5 flex justify-between px-1 text-[0.6875rem]">
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className="flex-1 text-center">
            {i + 1}
          </span>
        ))}
      </p>
    </div>
  );
}

function NumberReveal({ data }: { data: SamplingData }) {
  const num = shortOf(data, "number");
  const keep = num.first.defaultsKeep;
  const kept = num.first.top.slice(0, keep).map(([t]) => t.trim());
  const [fav, favN] = numbersSeen(data, "t1")[0];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <Histogram data={data} setting="t1" />
        <Histogram data={data} setting="defaults" />
      </div>
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        At the first token its defaults keep only {keep}: {kept.join(", ")}.
        Every other number is cut before the roll. Even at temperature 1, with
        nothing cut, {fav} came up {favN} times in {data.runs}.
      </p>
    </div>
  );
}

/* -------------------------------------------------------------- story -- */

const STORY_ROWS: SettingId[] = [
  "t07",
  "t1",
  "t1p9",
  "defaults",
  "t15",
  "t15p9",
];

function StoryReveal({ data }: { data: SamplingData }) {
  const hot = storyOf(data, "t15p9");
  const cool = storyOf(data, "t1p9");
  const broken =
    hot.texts.find((t) => brokeScript(t.text) && !withheld(t.text)) ??
    hot.texts[0];
  return (
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-4">
      <div>
        <p className="text-ink-faint text-[0.75rem] leading-snug">
          A long shot: a token the model itself gave under{" "}
          {percent(data.longShot)}, before any setting.
        </p>
        <ul className="mt-0.5 space-y-0.5">
          <li
            className="text-ink-faint grid grid-cols-[6.5rem_1fr_2rem_2.25rem] items-end gap-1.5 text-[0.6875rem] leading-tight"
            aria-hidden
          >
            <span />
            <span>broke into another alphabet, of {hot.runs}</span>
            <span className="col-span-2 text-right">
              broke · long shots /100
            </span>
          </li>
          {STORY_ROWS.map((id) => {
            const r = storyOf(data, id);
            return (
              <li
                key={id}
                className="grid grid-cols-[6.5rem_1fr_2rem_2.25rem] items-center gap-1.5 text-[0.75rem]"
              >
                <span
                  className={`leading-tight ${id === "t15p9" ? "font-bold" : ""}`}
                >
                  {settingShort(settingOf(data, id))}
                </span>
                <span className="bg-paper-sunk border-ink/15 h-3 rounded-[2px] border">
                  <motion.span
                    className="bg-pink block h-full"
                    initial={{ width: 0 }}
                    animate={{ width: `${(100 * r.otherScript) / r.runs}%` }}
                    transition={{ type: "spring", stiffness: 260, damping: 32 }}
                  />
                </span>
                <span className="data text-right">{r.otherScript}</span>
                <span className="data text-ink-soft text-right">
                  {r.longShotsPer100.toFixed(1)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="bg-paper-sunk border-ink/15 rounded-[2px] border p-2">
        <p className="label text-ink-faint">
          {settingWords(settingOf(data, "t15p9"))}, seed {broken.seed}: the
          soonest of the {hot.otherScript} to break
        </p>
        <p className="text-[0.8125rem] leading-snug break-words">
          {scriptRuns(aroundBreak(broken.text, 90, 170)).map((r, i) =>
            r.other ? (
              <mark key={i} className="bg-pink-wash text-pink-text font-bold">
                {r.text}
              </mark>
            ) : (
              <span key={i}>{r.text}</span>
            ),
          )}
        </p>
        <p className="text-ink-faint mt-1 text-[0.75rem] leading-snug">
          Tokens top-p kept, middle case: {fmt(Math.round(hot.keptFirst10))}{" "}
          over each story&rsquo;s first 10 (the first step is the same for all),{" "}
          {fmt(Math.round(hot.keptAfter50))} after its 50th. At temperature 1
          with top-p 0.9: {fmt(Math.round(cool.keptFirst10))} and{" "}
          {fmt(Math.round(cool.keptAfter50))}.
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ verdict -- */

function verdict(d: SamplingData, mission: number, picked: number): string {
  const right = picked === correctChoice(d, mission);
  const lead = right ? "Right:" : "No:";
  switch (MISSIONS[mission].id) {
    case "capital": {
      const r = resultOf(d, "capital", "t0");
      const [a, n] = r.answers[0];
      return `${lead} ${a}, ${n} times in ${r.runs}.`;
    }
    case "number": {
      const seen = numbersSeen(d, "defaults");
      const list = seen.map(([k]) => k);
      return `${lead} only ${seen.length}: ${list.slice(0, -1).join(", ")}${list.length > 1 ? " and " : ""}${list.at(-1)}.`;
    }
    case "story": {
      const r = storyOf(d, "t15p9");
      return `${lead} ${r.otherScript} of ${r.runs}, against ${storyOf(d, "t15").otherScript} without top-p.`;
    }
  }
}

function Reveal({
  data,
  scene,
  live,
}: {
  data: SamplingData;
  scene: RollScene;
  live: boolean;
}) {
  const mi = scene.mission;
  const id = MISSIONS[mi].id;
  const picked = scene.picked ?? correctChoice(data, mi);
  const right = picked === correctChoice(data, mi);
  return (
    <motion.div
      initial={live ? { opacity: 0, y: 6 } : false}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-2"
    >
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said:{" "}
        <strong className="text-ink">{optionsOf(mi)[picked].label}</strong>
      </p>
      {id === "capital" ? (
        <Capital data={data} />
      ) : id === "number" ? (
        <NumberReveal data={data} />
      ) : (
        <StoryReveal data={data} />
      )}
      <p
        className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}
      >
        {verdict(data, mi, picked)}{" "}
        <span className="text-ink font-normal">{MISSIONS[mi].rule(data)}</span>
      </p>
    </motion.div>
  );
}

export function CallTheRoll({ data }: { data: SamplingData }) {
  const [scene, setScene] = useState<RollScene>(() => newScene());
  const [started, setStarted] = useState(false);

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const choose = useCallback(
    (i: number) => setScene((s) => pick(data, s, i)),
    [data],
  );
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const last = mi + 1 >= MISSIONS.length;
  const right = pickedRight(data, scene);
  const options = optionsOf(mi);
  /* The held reveal is the right answer's, so the room is sized before any pick. */
  const held: RollScene = { ...scene, picked: correctChoice(data, mi) };

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="call-the-roll"
      name="Call the Roll"
      instruction="One real chat model, the same questions asked again and again. Predict three things, then see the draws."
      howToPlay={{
        goal: "What do temperature, top-p and the model's defaults really do to its answers?",
        steps: [
          "Each mission asks one question about many runs of the same prompt. Pick an answer.",
          `Then see what ${data.runs} seeded runs at each setting actually gave (${data.storyRuns} for the stories).`,
          `Every draw is real: ${data.model}, each run with its own seed, in this site's build.`,
        ],
        controls: "Tap your pick.",
        scoring: "100 points for each answer right.",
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
          the settings you ship is on the next screen.
        </p>
      }
      footer={
        <>
          {data.model}, fp32, with its chat template and no repetition penalty.
          Each run draws its tokens with its own seeded generator; settings are
          applied temperature, then top-k, then top-p.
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
                <Reveal data={data} scene={scene} live />
              )
            }
            held={
              scene.picked === null ? (
                <Reveal data={data} scene={held} live={false} />
              ) : undefined
            }
          />
        </div>
        {/* One live region for the whole game, always there; only its text changes, so a screen reader announces each verdict. */}
        <p role="status" aria-live="polite" className="sr-only">
          {scene.picked !== null
            ? `${verdict(data, mi, scene.picked)} ${MISSIONS[mi].rule(data)}`
            : ""}
        </p>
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
      </div>
    </GameShell>
  );
}
