"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import { correctChoice, type Kind, KIND_NAMES, KINDS, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, type RecordScene, type RecordView, type Versus } from "@/lib/game/readTheRecord";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * Read the Record. Four calls about what an agent's recorded runs show: where the small model's runs
 * went wrong, where the bigger model's did, whether a fix for the biggest kind helped, and whether the
 * fixed agent beats one plain search. Each is committed first; then the real runs answer.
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

/** One pair in words, naming both sides. */
const pairWords = (g: Versus, a: string, b: string) =>
  g.onlyA + g.onlyB === 0
    ? "the same answers, question by question"
    : `${g.real ? `${g.mean > 0 ? "+" : "−"}${Math.abs(Math.round(100 * g.mean))} in a hundred, ${g.p < 0.01 ? "clear" : "just clear"}` : "could be luck"}: ${g.onlyA} right only ${a}, ${g.onlyB} only ${b}`;

function KindsReveal({ k, of, title, note }: { k: Record<Kind, number>; of: number; title: string; note: string }) {
  const rows: Row[] = KINDS.map((x) => ({ name: KIND_NAMES[x], value: k[x], show: String(k[x]), strong: x !== "right" && k[x] === Math.max(k["no search"], k["not found"], k["found, missed"]) }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={of} title={title} label={`${title}. ${say(rows)}.`} />
      <p className={SMALL}>{note}</p>
    </div>
  );
}

function RightReveal({ v, show }: { v: RecordView; show: ("agent" | "fix" | "one")[] }) {
  const NAMES = { agent: "The agent as it was", fix: "The agent, first search made by our code", one: "One search, then answer" };
  const rows: Row[] = show.map((a, i) => ({ name: NAMES[a], value: v.right[a], show: String(v.right[a]), strong: i === show.length - 1 }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`right answers, of ${v.n}`} label={`Right answers of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>Qwen2.5-1.5B, chapter 23&rsquo;s questions. After the fix: {KINDS.filter((x) => x !== "right").map((x) => `${KIND_NAMES[x].toLowerCase()}: ${v.after[x]}`).join("; ")}.</p>
    </div>
  );
}

function verdict(v: RecordView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  switch (MISSIONS[mission].id) {
    case "small":
      return `${lead} ${KINDS.filter((x) => x !== "right").map((x) => `${KIND_NAMES[x].toLowerCase()}: ${v.kinds["1.5b"][x]}`).join("; ")}.`;
    case "big":
      return `${lead} ${KINDS.filter((x) => x !== "right").map((x) => `${KIND_NAMES[x].toLowerCase()}: ${v.kinds["3b"][x]}`).join("; ")}.`;
    case "fix":
      return `${lead} ${v.right.agent} before, ${v.right.fix} after (${pairWords(v.gaps.fix, "after", "before")}).`;
    case "one":
      return `${lead} ${v.right.one} for one search, ${v.right.fix} for the fixed agent (${pairWords(v.gaps.one, "for the agent", "for one search")}).`;
  }
}

function Reveal({ v, mission, picked, live }: { v: RecordView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "small" ? <KindsReveal k={v.kinds["1.5b"]} of={v.n} title={`runs, of ${v.n}`} note="Qwen2.5-1.5B, chapter 23's agent, sorted by the first kind that applies." /> : id === "big" ? <KindsReveal k={v.kinds["3b"]} of={100} title="runs, of 100" note="Qwen2.5-3B, the same agent, the first 100 questions." /> : id === "fix" ? <RightReveal v={v} show={["agent", "fix"]} /> : <RightReveal v={v} show={["one", "fix"]} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function ReadTheRecord({ view: v }: { view: RecordView }) {
  const [scene, setScene] = useState<RecordScene>(() => newScene());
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
    <div ref={rootRef} tabIndex={-1} aria-label="Read the Record" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="read-the-record"
        name="Read the Record"
        instruction="When an agent keeps a record of every run, you can see where it goes wrong. Four calls about reading it."
        howToPlay={{
          goal: "Make four calls about an agent's recorded runs.",
          steps: ["Each mission is one decision. Commit, then see what the real runs did.", "The runs are chapter 23's agent on two-fact questions.", "Right means: the answer contains the accepted one."],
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
            {pointsOf(scene) / 100} of {MISSIONS.length}{" "}right. How to read your own agent&rsquo;s records is on the next screen.
          </p>
        }
        footer={<>Runs on one computer, of Qwen2.5-1.5B and -3B. The questions are HotpotQA&rsquo;s.</>}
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
