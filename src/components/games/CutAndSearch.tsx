"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { useStage } from "@/components/lesson/stage";
import { correctChoice, fmt, MISSIONS, newScene, nextMission, optionsOf, pick, pickedRight, pointsOf, SEARCH_NAMES, type SearchScene, type SearchView } from "@/lib/game/cutAndSearch";
import { WORKING_LINES } from "@/lib/nimoReactions";

/**
 * Cut and Search. Four decisions an engineer makes about retrieval: how big the
 * pieces are, which search, whether to reorder, and where wrong answers come
 * from. Each is committed first; then the real runs on 1,000 questions answer.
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
const IN_BOLD = "in bold, the answer";

function SizeReveal({ v }: { v: SearchView }) {
  const win = v.sizeWin[0];
  const rows: Row[] = v.sizes.map((s) => ({ name: `${s.cut.slice(1)} words, ${s.keep} ${s.keep === 1 ? "piece" : "pieces"}`, value: s.a, show: fmt(s.a), strong: s.cut === win }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`answer in the prompt, of ${fmt(v.n)} questions; ${IN_BOLD}`} label={`Questions whose answer was in the prompt, of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        Searching by both keywords and meaning. On chapter 14&rsquo;s book, of {v.nB}: {v.sizes.map((s) => `${s.cut.slice(1)} words ${s.b}`).join(", ")}. There 128 words did best, so treat 64 to 128 as one good range, not one number.
      </p>
    </div>
  );
}

function SearchReveal({ v }: { v: SearchView }) {
  const rows: Row[] = v.searches.map((s) => ({ name: SEARCH_NAMES[s.name], value: s.a, show: fmt(s.a), strong: s.name === "keywords" }));
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`answer in the prompt, of ${fmt(v.n)}; pieces of 128 words`} label={`Answer in the prompt, of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        On chapter 14&rsquo;s book: keywords {v.searches[0].b}, meaning {v.searches[1].b}, both {v.searches[2].b}, of {v.nB}. But people wrote these questions with the passage in front of them, so they share its words.
        {v.reworded ? ` Written again in other words by a model, the first ${v.reworded.n}: keywords ${v.reworded.reworded[0]}, meaning ${v.reworded.reworded[1]} (as written: ${v.reworded.asWritten[0]} and ${v.reworded.asWritten[1]}).` : ""}
      </p>
    </div>
  );
}

function ReorderReveal({ v }: { v: SearchView }) {
  const r = v.reordered;
  const rows: Row[] = [
    { name: "Both, fused", value: r.both, show: fmt(r.both) },
    { name: "Both, then reordered", value: r.reorder, show: fmt(r.reorder), strong: true },
  ];
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={v.n} title={`answer in the four pieces of the prompt, of ${fmt(v.n)}`} label={`Answer in the prompt, of ${v.n}. ${say(rows)}.`} />
      <p className={SMALL}>
        On the book: {r.bothB} and {r.reorderB} of {v.nB}. Reordering took about {fmt(r.ms)} ms a question on four processor cores, where keyword search takes a few.
      </p>
    </div>
  );
}

function WrongReveal({ v }: { v: SearchView }) {
  const w = v.wrong;
  const rows: Row[] = [
    { name: "Right", value: w.right, show: String(w.right) },
    { name: "Wrong: the passage was not in the prompt", value: w.notFound, show: String(w.notFound), strong: w.notFound > w.missed },
    { name: "Wrong: it was there, and the model missed", value: w.missed, show: String(w.missed), strong: w.missed >= w.notFound },
  ];
  return (
    <div className="space-y-1">
      <Rows rows={rows} of={w.n} title={`${w.n} questions, Qwen2.5-0.5B, both searches fused`} label={`${w.n} questions. ${say(rows)}.`} />
      <p className={SMALL}>
        Handed the right paragraph alone, it got {w.gold} right; with no passage at all, {w.none}. With the search reordered: {w.again.notFound} not found, {w.again.missed} found and missed.
      </p>
    </div>
  );
}

function verdict(v: SearchView, mission: number, picked: number): string {
  const lead = picked === correctChoice(v, mission) ? "Right:" : "No:";
  switch (MISSIONS[mission].id) {
    case "size": {
      const s = (c: string) => v.sizes.find((x) => x.cut === c)!.a;
      return `${lead} ${fmt(s("w64"))} with pieces of 64 words, ${fmt(s("w32"))} with 32 and ${fmt(s("w512"))} with 512. 128 words came close, with ${fmt(s("w128"))}.`;
    }
    case "search":
      return `${lead} keywords found ${fmt(v.searches[0].a)}, meaning ${fmt(v.searches[1].a)}.`;
    case "reorder":
      return `${lead} ${fmt(v.reordered.reorder)} instead of ${fmt(v.reordered.both)}.`;
    case "wrong":
      return `${lead} ${v.wrong.missed} wrong with the passage in front of it, ${v.wrong.notFound} without.`;
  }
}

function Reveal({ v, mission, picked, live }: { v: SearchView; mission: number; picked: number; live: boolean }) {
  const id = MISSIONS[mission].id;
  const right = picked === correctChoice(v, mission);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mission)[picked]}</strong>
      </p>
      {id === "size" ? <SizeReveal v={v} /> : id === "search" ? <SearchReveal v={v} /> : id === "reorder" ? <ReorderReveal v={v} /> : <WrongReveal v={v} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mission, picked)} <span className="text-ink font-normal">{MISSIONS[mission].rule}</span>
      </p>
    </motion.div>
  );
}

export function CutAndSearch({ view: v }: { view: SearchView }) {
  const [scene, setScene] = useState<SearchScene>(() => newScene());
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
    <div ref={rootRef} tabIndex={-1} aria-label="Cut and Search" role="group" className="outline-none">
      <GameShell
        voice={WORKING_LINES}
        tapHint={false}
        gameId="cut-and-search"
        name="Cut and Search"
        instruction="Before a model can answer from your documents, a search has to find the right passage. Four calls about how."
        howToPlay={{
          goal: "Make four calls about finding the passage that answers a question.",
          steps: ["Each mission is one decision. Commit, then see what the real runs did.", "A piece is a stretch of a document, cut out so that it can be searched and sent on its own.", "Found means: the piece that holds the answer went into the prompt."],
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
            {pointsOf(scene) / 100} of {MISSIONS.length} right. A checklist for your own search is on the next screen.
          </p>
        }
        footer={<>Searched and answered on one computer. The articles and questions are SQuAD&rsquo;s (Rajpurkar and others, 2016); the book is chapter 14&rsquo;s.</>}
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
