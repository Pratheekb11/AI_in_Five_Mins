"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import { armOf, correctChoice, fmt, LIST_NAMES, type ListArm, type ListScene, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, type ShortListView, type Versus } from "@/lib/game/theShortList";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * The Short List. Four calls about showing a model many tools: what a menu of
 * names saves, whether it still picks the right one, how often the menu step
 * finds it, and whether a wider short list helps. Each is committed first; then
 * the real runs answer.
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

/** One pair in words: a clear gap in requests out of a hundred, or the counts when it is not clear. */
const pts = (g: Versus) =>
  g.onlyA + g.onlyB === 0
    ? "the same calls, request by request"
    : g.real
      ? `${g.mean > 0 ? "+" : "−"}${Math.abs(Math.round(100 * g.mean))} in a hundred, ${g.p < 0.01 ? "clear" : "just clear"}: ${g.onlyA} requests right only this way, ${g.onlyB} only the other`
      : `${g.onlyA} requests right only this way, ${g.onlyB} only the other: could be luck`;

function RightReveal({ v, show }: { v: ShortListView; show: ListArm[] }) {
  const rows: Row[] = show.map((a, i) => ({ name: LIST_NAMES[a], value: armOf(v, a).right, show: String(armOf(v, a).right), strong: i === show.length - 1 }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`right calls, of ${v.n}`} label={`Right calls of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>Qwen2.5-1.5B. Right means the right function, with arguments the leaderboard accepts.</p>
    </div>
  );
}

function TokensReveal({ v }: { v: ShortListView }) {
  const all: ListArm[] = ["all", "names", "names3"];
  const max = Math.max(...all.map((a) => armOf(v, a).tokens));
  const rows: Row[] = all.map((a) => ({ name: LIST_NAMES[a], value: armOf(v, a).tokens, show: fmt(armOf(v, a).tokens), strong: a === "names" }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={max} title="prompt tokens for each request, on average, both steps together" label={`Tokens read for each request. ${say(rows)}.`} />
      <p className={SMALL}>
        Typical seconds for each request on one computer (the median): {all.map((a) => `${LIST_NAMES[a].toLowerCase()} ${armOf(v, a).seconds}`).join("; ")}.
      </p>
    </div>
  );
}

function HitReveal({ v }: { v: ShortListView }) {
  const rows: Row[] = (["names", "names3"] as ListArm[]).map((a) => ({ name: a === "names" ? "Named the right one" : "Had it among up to three", value: armOf(v, a).hit, show: String(armOf(v, a).hit), strong: a === "names" }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`requests, of ${v.n}`} label={`From the menu, of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>A name that is not on the menu counts as a miss, and the request ends there.</p>
    </div>
  );
}

function verdict(v: ShortListView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  const r = (a: ListArm) => armOf(v, a).right;
  switch (MISSIONS[mission].id) {
    case "tokens":
      return `${lead} about ${fmt(armOf(v, "names").tokens)} tokens against ${fmt(armOf(v, "all").tokens)}.`;
    case "names":
      return `${lead} ${r("all")} with every tool in full, ${r("names")} the menu way (${pts(v.gaps.names)}).`;
    case "hit":
      return `${lead} ${armOf(v, "names").hit} of ${v.n}.`;
    case "three":
      return `${lead} ${r("names")} naming one, ${r("names3")} naming up to three (${pts(v.gaps.three)}).`;
  }
}

function Reveal({ v, mission, picked, live }: { v: ShortListView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "tokens" ? <TokensReveal v={v} /> : id === "names" ? <RightReveal v={v} show={["all", "names"]} /> : id === "hit" ? <HitReveal v={v} /> : <RightReveal v={v} show={["names", "names3"]} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function TheShortList({ view: v }: { view: ShortListView }) {
  const [scene, setScene] = useState<ListScene>(() => newScene());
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
    <div ref={rootRef} tabIndex={-1} aria-label="The Short List" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="the-short-list"
        name="The Short List"
        instruction="A model with many tools reads every one in full on every request. Four calls about showing it less."
        howToPlay={{
          goal: "Make four calls about showing a model its tools.",
          steps: ["Each mission is one decision. Commit, then see what the real runs did.", "Each request has one right function among 32.", "Right means: the right function, with arguments the leaderboard accepts."],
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
            {pointsOf(scene) / 100} of {MISSIONS.length} right. How to show your own agent its tools is on the next screen.
          </p>
        }
        footer={<>Asked on one computer, of Qwen2.5-1.5B. The requests and functions are the Berkeley Function Calling Leaderboard&rsquo;s.</>}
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
