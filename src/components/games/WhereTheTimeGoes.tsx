"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import { correctChoice, type LatencyView, type Mission, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, type TimeScene } from "@/lib/game/whereTheTimeGoes";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * Where the Time Goes. Four calls about the time of one model call: reading a long prompt, writing
 * token by token, reusing the work on a shared start, and whether reuse changes the answer. Each is
 * committed first; then the real timings answer.
 */

const SMALL = "text-ink-soft text-[0.75rem] leading-snug";

type Row = { name: string; value: number; show: string; strong?: boolean };
/** Bars from zero, each under its own name. */
function Rows({ rows, of, title, label }: { rows: Row[]; of: number; title: string; label: string }) {
  return (
    <div role="img" aria-label={label} className="mx-auto w-full max-w-[29rem] space-y-1">
      <p className="text-ink-soft text-[0.75rem] font-semibold">{title}</p>
      {rows.map((r) => (
        <div key={r.name}>
          <p className="flex justify-between gap-2 text-[0.75rem] leading-tight">
            <span className={r.strong ? "font-bold" : ""}>{r.name}</span>
            <span className="data font-bold whitespace-nowrap">{r.show}</span>
          </p>
          <div className="bg-ink/10 mt-0.5 h-1.5 overflow-hidden rounded-[1px]">
            <div className="h-full" style={{ width: `${(100 * r.value) / of}%`, background: r.strong ? "var(--pink)" : "var(--blue)" }} />
          </div>
        </div>
      ))}
    </div>
  );
}
const say = (rows: Row[]) => rows.map((r) => `${r.name}: ${r.show}`).join("; ");

const sec = (x: number) => (x < 1 ? `${Math.round(1000 * x)} ms` : `${x.toFixed(1)} s`);

function TimesReveal({ rows, title, note }: { rows: { name: string; seconds: number; strong?: boolean }[]; title: string; note: string }) {
  const max = Math.max(...rows.map((r) => r.seconds));
  const shown: Row[] = rows.map((r) => ({ name: r.name, value: r.seconds, show: sec(r.seconds), strong: r.strong }));
  return (
    <div className="space-y-1">
      <Rows rows={shown} of={max} title={title} label={`${title}. ${say(shown)}.`} />
      <p className={SMALL}>{note}</p>
    </div>
  );
}

function SameReveal({ v }: { v: LatencyView }) {
  const rows: Row[] = [
    { name: "The same, token for token", value: v.cache.same, show: String(v.cache.same), strong: true },
    { name: "Different", value: v.cache.n - v.cache.same, show: String(v.cache.n - v.cache.same) },
  ];
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.cache.n} title={`answers, of ${v.cache.n}`} label={`Answers of ${v.cache.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        Each question answered with up to 16 new tokens, likeliest token each time. The others first differed at token {[...v.cache.parts].sort((x, y) => x - y).join(", ")}: a word inside the answer, or the made-up next question after it.
      </p>
    </div>
  );
}

function MissionReveal({ v, id }: { v: LatencyView; id: Mission["id"] }) {
  switch (id) {
    case "read":
      return <TimesReveal title="time to read the prompt, median of 5" rows={v.read.map((r) => ({ name: `${r.tokens.toLocaleString("en-GB")} tokens`, seconds: r.seconds, strong: r.tokens === 4000 }))} note={`Qwen2.5-1.5B on one computer's processor, no graphics card. ${v.readRatio.toFixed(0)} times as long for 16 times the tokens.`} />;
    case "write":
      return <TimesReveal title="the whole call: read 500 tokens, then write; median of 5" rows={v.write.map((r) => ({ name: `${r.tokens} new token${r.tokens === 1 ? "" : "s"}`, seconds: r.seconds, strong: r.tokens === 256 }))} note={`About ${sec(v.perWrite)} a written token, against about ${(1000 * v.perRead).toFixed(1)} ms a read one.`} />;
    case "cache":
      return (
        <TimesReveal
          title={`time to the first new token, median of ${v.cache.n} questions, one try each`}
          rows={[
            { name: "Reading everything again", seconds: v.cache.cold },
            { name: "Reusing the start", seconds: v.cache.warm, strong: true },
          ]}
          note={`Working out the ${v.cache.start.toLocaleString("en-GB")}-token start once took ${sec(v.cache.build)}; each question is about ${v.cache.q} tokens.`}
        />
      );
    case "same":
      return (
        <SameReveal v={v} />
      );
  }
}

function verdict(v: LatencyView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  switch (MISSIONS[mission].id) {
    case "read":
      return `${lead} ${v.readRatio.toFixed(0)} times as long.`;
    case "write":
      return `${lead} about ${Math.round(v.perWrite / v.perRead)} times as long.`;
    case "cache":
      return `${lead} ${sec(v.cache.warm)} against ${sec(v.cache.cold)}.`;
    case "same":
      return `${lead} ${v.cache.same} of ${v.cache.n} the same.`;
  }
}

function Reveal({ v, mission, picked, live }: { v: LatencyView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      <MissionReveal v={v} id={id} />
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function WhereTheTimeGoes({ view: v }: { view: LatencyView }) {
  const [scene, setScene] = useState<TimeScene>(() => newScene());
  const [started, setStarted] = useState(false);
  const revealRef = useRef<HTMLDivElement>(null);
  const goalRef = useRef<HTMLParagraphElement>(null);
  const overRef = useRef<HTMLParagraphElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();

  /* Arriving here from the reel moves the focus to the game, as in the other chapters. */
  const at = useStage()?.at ?? 0;
  useEffect(() => {
    if (at > 0 && rootRef.current?.offsetParent) rootRef.current.focus({ preventScroll: true });
  }, [at]);

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const choose = useCallback((i: number) => setScene((s) => pick(v, s, i)), [v]);
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  useEffect(() => {
    if (!started) return;
    (scene.done ? overRef : scene.picked !== null ? revealRef : goalRef).current?.focus({ preventScroll: true });
  }, [started, scene.picked, scene.mission, scene.done]);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const last = mi + 1 >= MISSIONS.length;

  return (
    <div ref={rootRef} tabIndex={-1} aria-label="Where the Time Goes" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="where-the-time-goes"
        name="Where the Time Goes"
        instruction="One model call: read the prompt, then write. Four guesses about where the time goes."
        howToPlay={{
          goal: "Make four guesses about the time of a model call.",
          steps: ["Each mission is one decision. Commit, then see what the real timings were.", "One computer's processor, no graphics card: the seconds and ratios are this machine's; which way they point is the lesson."],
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
            {pointsOf(scene) / 100} of {MISSIONS.length} right. How to make your own agent cheaper and faster is on the next screen.
          </p>
        }
        footer={<>Timed on one computer, Qwen2.5-1.5B: medians of five tries, and of 20 questions for reuse.</>}
      >
        <p role="status" aria-live="polite" className="sr-only">
          {scene.done ? `Finished: ${pointsOf(scene) / 100} of ${MISSIONS.length} right.` : scene.picked !== null ? `${verdict(v, mi, scene.picked)} ${m.rule}` : ""}
        </p>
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
                <div className="grid gap-2 sm:grid-cols-3">
                  {m.options.map((label, i) => (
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
            held={scene.picked === null ? <Reveal v={v} mission={mi} picked={Math.max(0, correctChoice(v, mi))} live={false} /> : undefined}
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
    </div>
  );
}
