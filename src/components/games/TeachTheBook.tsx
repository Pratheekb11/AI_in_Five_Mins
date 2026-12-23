"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { HoldRoom } from "@/components/game/HoldRoom";
import { WORKING_LINES } from "@/lib/nimoReactions";
import {
  type BookScene,
  type BookView,
  type Shown,
  correctChoice,
  fmt,
  MISSIONS,
  minutes,
  newScene,
  nextMission,
  optionsOf,
  pick,
  pickedRight,
  pointsOf,
  pWords,
  RECALL_KS,
  secs,
} from "@/lib/game/teachTheBook";

/**
 * Teach the Book. Four predictions about one small chat model asked
 * questions about a book it does not know: asked cold, with a better
 * prompt, with the book searched two ways and pasted in, and after training
 * on the book. Every answer was written by the model in this site's build;
 * the game gets counts and a few answers (bookView), not the raw data.
 */

const AT3 = RECALL_KS.indexOf(3);

/** A bar out of all the questions: right answers, then the ones it gave up on. */
function Bar({ label, right, idk = 0, n, strong, tone = "bg-teal" }: { label: string; right: number; idk?: number; n: number; strong?: boolean; tone?: string }) {
  const still = useReducedMotion();
  const grow = (w: number) =>
    still ? { initial: false as const, animate: { width: `${w}%` } } : { initial: { width: 0 }, animate: { width: `${w}%` }, transition: { type: "spring" as const, stiffness: 260, damping: 32 } };
  return (
    <li className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-1.5 text-[0.75rem]">
      <span className={`leading-tight ${strong ? "font-bold" : ""}`}>{label}</span>
      <span
        role="img"
        aria-label={`${label}: ${right} of ${n} right${idk ? `, ${idk} gave up` : ""}`}
        className="border-ink/15 bg-paper-sunk flex h-3.5 overflow-hidden rounded-[2px] border"
      >
        <motion.span className={`${tone} block h-full`} {...grow((100 * right) / n)} />
        {idk ? <motion.span className="bg-yellow block h-full" {...grow((100 * idk) / n)} /> : null}
      </span>
      <span className="data text-right whitespace-nowrap" aria-hidden="true">
        <span className="font-semibold">{right}</span>
        {idk > 0 ? <span className="text-ink-faint"> · {idk}</span> : null}
      </span>
    </li>
  );
}

function Legend({ n, idk = true }: { n: number; idk?: boolean }) {
  return (
    <p className="text-ink-faint flex flex-wrap items-center gap-x-2 text-[0.6875rem] leading-tight">
      <span>Of {n} questions:</span>
      <span className="inline-flex items-center gap-1">
        <span aria-hidden="true" className="bg-teal inline-block h-2 w-2.5 rounded-[1px]" /> right
      </span>
      {idk ? (
        <span className="inline-flex items-center gap-1">
          <span aria-hidden="true" className="bg-yellow inline-block h-2 w-2.5 rounded-[1px]" /> said it did not know
        </span>
      ) : null}
      <span>the rest wrong</span>
    </p>
  );
}

function Said({ items }: { items: Shown[] }) {
  return (
    <ul className="space-y-1">
      {items.map((s) => (
        <li key={s.q} className="bg-paper-sunk border-ink/15 rounded-[2px] border px-2 py-1 text-[0.75rem] leading-snug">
          <span className="text-ink-faint">{s.q}</span>
          <br />
          <span className="text-pink-text">It said:</span> {s.said} <span className="text-teal-text">The book:</span> {s.book}
        </li>
      ))}
    </ul>
  );
}

function AskReveal({ v }: { v: BookView }) {
  const c = v.cells.ask;
  return (
    <div className="space-y-2">
      <ul className="space-y-1">
        <Bar label="Asked cold" right={c.right} idk={c.dontKnow} n={v.n} strong />
      </ul>
      <Legend n={v.n} />
      <Said items={v.shownAsk} />
      <p className="text-ink-soft text-[0.75rem] leading-snug">
        A typical (median) answer ran to {c.medianOut} tokens, the most it was allowed, and took {secs(c.medianMs)}.
      </p>
    </div>
  );
}

function RulesReveal({ v }: { v: BookView }) {
  const a = v.cells.ask;
  const e = v.cells.examples;
  return (
    <div className="space-y-2">
      <ul className="space-y-1">
        <Bar label="Asked cold" right={a.right} idk={a.dontKnow} n={v.n} />
        <Bar label="Rules + examples" right={e.right} idk={e.dontKnow} n={v.n} strong />
      </ul>
      <Legend n={v.n} />
      <p className="text-[0.8125rem] leading-snug">
        A typical answer shrank from {a.medianOut} tokens to {e.medianOut}; the prompt grew from {a.medianIn} to {e.medianIn}. The {e.madeUp} it still
        answered were made up:
      </p>
      <ul className="text-ink-soft space-y-0.5 text-[0.75rem] leading-snug">
        {v.shownMadeUp.map((s) => (
          <li key={s.q}>
            &ldquo;{s.said}&rdquo; <span className="text-teal-text">(the book: {s.book})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RetrieveReveal({ v }: { v: BookView }) {
  const t = v.tests.bm25VsEmbed;
  return (
    <div className="space-y-2">
      <div>
        <p className="text-ink-faint text-[0.6875rem] leading-tight">The right passage among the {v.k} pasted in</p>
        <ul className="mt-0.5 space-y-1">
          <Bar label="Meaning search" right={v.recall.embed[AT3]} n={v.n} tone="bg-blue" />
          <Bar label="Keyword search" right={v.recall.bm25[AT3]} n={v.n} tone="bg-blue" strong />
        </ul>
      </div>
      <div>
        <p className="text-ink-faint text-[0.6875rem] leading-tight">Right answers</p>
        <ul className="mt-0.5 space-y-1">
          <Bar label="Meaning search" right={v.cells.retrievePlain.right} n={v.n} />
          <Bar label="Keyword search" right={v.cells.bm25Plain.right} n={v.n} strong />
          <Bar label="The right passage" right={v.cells.goldPlain.right} n={v.n} />
        </ul>
      </div>
      <p className="text-[0.8125rem] leading-snug">
        Found {v.foundTest.b} against {v.foundTest.a} is too lopsided to be luck (paired test, p {pWords(v.foundTest.p)}); {t.b} right against {t.a} could
        still be (p {pWords(t.p)}). Our questions were written looking at the book&rsquo;s sentences, which helps a search that matches words.
      </p>
      <p className="text-ink-soft text-[0.75rem] leading-snug">
        Cost: a typical prompt of {v.cells.bm25Plain.medianIn} tokens against {v.cells.ask.medianIn} asked cold; {secs(v.cells.bm25Plain.medianMs)} a question.
      </p>
    </div>
  );
}

function FinetuneReveal({ v }: { v: BookView }) {
  const f = v.ft;
  const last = f.asked.at(-1)!;
  const before = f.asked[0];
  return (
    <div className="space-y-2">
      <div>
        <p className="text-ink-faint text-[0.6875rem] leading-tight">Right of {v.n}, asked without the book, after each number of passes</p>
        <ul className="mt-0.5 space-y-0.5">
          {f.asked.map((p) => (
            <Bar key={p.epoch} label={p.epoch === 0 ? "untrained" : `${p.epoch} pass${p.epoch > 1 ? "es" : ""}`} right={p.hand} n={v.n} tone="bg-blue" />
          ))}
          <Bar label="Keyword search" right={v.cells.bm25Plain.right} n={v.n} />
        </ul>
        <p className="text-ink-faint text-[0.6875rem] leading-tight">
          Bars show the hand check. By the scoring rule: {f.asked.map((p) => p.rule).join(", ")}.
        </p>
      </div>
      <p className="text-[0.8125rem] leading-snug">
        After {last.epoch} passes it said it did not know {last.dontKnowHand} times, against {before.dontKnowHand} before. General questions right: {f.general.before} of{" "}
        {f.general.n} before, {f.general.after}{" "}after. {f.passes} passes took {minutes(f.trainSeconds)}, against {secs(v.indexMs)} to index the book.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ verdict -- */

function verdict(v: BookView, mission: number, picked: number): string {
  const right = picked === correctChoice(v, mission);
  const lead = right ? "Right:" : "No:";
  const n = v.n;
  switch (MISSIONS[mission].id) {
    case "ask": {
      const c = v.cells.ask;
      return `${lead} ${c.right} of ${n} right. It hedged on ${c.dontKnow} (“the book does not explicitly state…”) and made up the other ${c.madeUp}.`;
    }
    case "rules": {
      const c = v.cells.examples;
      return `${lead} ${c.right} of ${n} right, and ${c.dontKnow} times “I don't know”; the other ${c.madeUp} were made up.`;
    }
    case "retrieve":
      return `${lead} ${v.recall.bm25[AT3]} of ${n} against ${v.recall.embed[AT3]}.`;
    case "finetune": {
      const p = v.ft.asked.at(-1)!;
      return `${lead} after ${p.epoch} passes, ${p.hand} of ${n} on a hand check (${p.rule} by the scoring rule), against ${v.cells.bm25Plain.right} with keyword search.`;
    }
  }
}

function Reveal({ v, scene, live }: { v: BookView; scene: BookScene; live: boolean }) {
  const mi = scene.mission;
  const id = MISSIONS[mi].id;
  const picked = scene.picked ?? correctChoice(v, mi);
  const right = picked === correctChoice(v, mi);
  const still = useReducedMotion();
  return (
    <motion.div initial={live && !still ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <p className="text-ink-soft text-[0.8125rem] leading-snug">
        You said: <strong className="text-ink">{optionsOf(mi)[picked]}</strong>
      </p>
      {id === "ask" ? <AskReveal v={v} /> : id === "rules" ? <RulesReveal v={v} /> : id === "retrieve" ? <RetrieveReveal v={v} /> : <FinetuneReveal v={v} />}
      <p className={`text-[0.9375rem] leading-snug font-semibold ${right ? "text-teal-text" : "text-pink-text"}`}>
        {verdict(v, mi, picked)} <span className="text-ink font-normal">{MISSIONS[mi].rule(v)}</span>
      </p>
    </motion.div>
  );
}

export function TeachTheBook({ view: v }: { view: BookView }) {
  const [scene, setScene] = useState<BookScene>(() => newScene());
  const [started, setStarted] = useState(false);
  const revealRef = useRef<HTMLDivElement>(null);
  const goalRef = useRef<HTMLParagraphElement>(null);
  const moved = useRef(false);
  const still = useReducedMotion();

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const choose = useCallback((i: number) => setScene((s) => pick(v, s, i)), [v]);
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  /* Focus follows the game: to the answer after a pick, to the next question after "Next mission". */
  useEffect(() => {
    if (!started || scene.done) return;
    if (scene.picked !== null) revealRef.current?.focus();
    else if (moved.current) goalRef.current?.focus();
    moved.current = true;
  }, [started, scene.picked, scene.mission, scene.done]);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const last = mi + 1 >= MISSIONS.length;
  const right = pickedRight(v, scene);
  /* The held reveal is the right answer's, so the room is sized before any pick. */
  const held: BookScene = { ...scene, picked: correctChoice(v, mi) };

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="teach-the-book"
      name="Teach the Book"
      instruction={`One small chat model and a children's book from ${v.book.year}. Four ways to get answers out of it: predict each, then see what it really said.`}
      howToPlay={{
        goal: "Which way of giving a model knowledge it lacks actually works, and what does each cost?",
        steps: [
          `Each mission tries one way on the same ${v.n} questions. Pick what you think happened.`,
          "Then see the score, the cost, and real answers.",
          `Every answer is real: ${v.model}, temperature 0, in this site's build.`,
        ],
        controls: "Tap your pick.",
        scoring: "100 points for each answer right.",
      }}
      phase={!started ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={pointsOf(scene)}
      mood={!scene.passed ? "think" : right ? "cheer" : "wince"}
      readouts={[{ label: "Mission", value: `${mi + 1}/${MISSIONS.length}`, accent: true }]}
      again={
        <p className="max-w-md text-left text-[0.9375rem] leading-snug">
          {pointsOf(scene) / 100} of {MISSIONS.length} right. The decision chart for your own use case is on the next screen.
        </p>
      }
      footer={
        <>
          {v.model}, greedy. An answer counts as right if it contains one of the accepted answers written from the book (&ldquo;Redtail&rdquo;
          for the hawk); every right answer was also read by hand. {fmt(v.book.words)}{" "}words of {v.book.title}, {v.book.author}, {v.book.year}.
        </>
      }
    >
      <div className="space-y-3 p-3 sm:p-5 md:p-6">
        <motion.p
          key={m.id}
          ref={goalRef}
          tabIndex={-1}
          initial={still ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="font-display text-[1.0625rem] leading-tight font-bold outline-none sm:text-[1.375rem]"
        >
          {m.goal(v)}
        </motion.p>
        <div>
          <HoldRoom
            shown={
              scene.picked === null ? (
                <div className="grid gap-2 sm:grid-cols-3">
                  {optionsOf(mi).map((label, i) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => choose(i)}
                      className="plate tap border-ink/30 hover:bg-blue-wash px-3 py-2 text-left text-[0.9375rem] leading-snug font-semibold"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <div ref={revealRef} tabIndex={-1} aria-label="What happened" className="outline-none">
                  <Reveal v={v} scene={scene} live />
                </div>
              )
            }
            held={scene.picked === null ? <Reveal v={v} scene={held} live={false} /> : undefined}
          />
        </div>
        {/* One live region for the whole game, always there; only its text changes, so a screen reader announces each verdict. */}
        <p role="status" aria-live="polite" className="sr-only">
          {scene.picked !== null ? `${verdict(v, mi, scene.picked)} ${MISSIONS[mi].rule(v)}` : ""}
        </p>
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
