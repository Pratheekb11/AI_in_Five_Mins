"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { GameShell } from "@/components/game/GameShell";
import { WORKING_LINES } from "@/lib/nimoReactions";
import type { LabelsData } from "@/lib/game/labelBudget";
import {
  hint,
  type LabelScene,
  MISSIONS,
  newScene,
  nextMission,
  type Reading,
  readingOf,
  set,
  TARGET_MISTAKES,
} from "@/lib/game/spendLabels";

/**
 * Spend the Labels. One slider per mission; every stop is a real spam filter
 * scored on the same texts it never saw, or a real unlabelled grouping.
 */

const fmt = (n: number) => n.toLocaleString("en-GB");
const MAX_SHOWN = 160;

function FilterReadout({ r, test, spam }: { r: Reading; test: number; spam: number }) {
  const over = r.mistakes! >= TARGET_MISTAKES;
  return (
    <div className="space-y-2">
      <div>
        <p className="text-[0.875rem]">
          Mistakes on {fmt(test)} texts it never saw:{" "}
          <span className={`font-display text-2xl font-bold tabular-nums ${over ? "text-pink-text" : "text-teal-text"}`}>
            {r.mistakes}
          </span>
        </p>
        <div className="bg-paper-sunk border-ink/15 relative mt-1 h-3 rounded-[2px] border">
          <motion.span
            className={`block h-full ${over ? "bg-pink" : "bg-teal"}`}
            animate={{ width: `${Math.min(100, (r.mistakes! / MAX_SHOWN) * 100)}%` }}
            transition={{ type: "spring", stiffness: 300, damping: 32 }}
          />
          <span
            className="border-ink absolute top-[-4px] bottom-[-4px] border-l-2 border-dashed"
            style={{ left: `${(TARGET_MISTAKES / MAX_SHOWN) * 100}%` }}
          />
        </div>
        <p className="text-ink-faint mt-0.5 text-[0.75rem]" style={{ paddingLeft: `${(TARGET_MISTAKES / MAX_SHOWN) * 100 - 4}%` }}>
          target: under {TARGET_MISTAKES}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-[0.8125rem]">
        <div className="bg-paper-raised border-ink/15 rounded-[2px] border px-2 py-1">
          <dt className="text-ink-soft">Spam caught</dt>
          <dd className="data font-bold">
            {r.caught} of {spam}
          </dd>
        </div>
        <div className="bg-paper-raised border-ink/15 rounded-[2px] border px-2 py-1">
          <dt className="text-ink-soft">Real texts binned</dt>
          <dd className="data font-bold">{r.falseAlarms}</dd>
        </div>
      </dl>
    </div>
  );
}

function GroupsReadout({ r }: { r: Reading }) {
  const g = r.groups!;
  const total = g.sizes.reduce((a, b) => a + b, 0);
  return (
    <div>
      <p className="label text-ink-faint mb-1">
        {r.k} groups, found with no labels. Pink: the share that turned out to be spam
      </p>
      <div className="flex h-24 gap-1">
        {g.sizes.map((size, i) => (
          <motion.div
            key={`${r.k}-${i}`}
            layout
            className="border-ink/25 bg-paper-sunk relative flex flex-col justify-end overflow-hidden rounded-[2px] border"
            style={{ flexGrow: size / total, flexBasis: 0 }}
          >
            <motion.span
              className="bg-pink block w-full"
              initial={{ height: 0 }}
              animate={{ height: `${g.spamShare[i]}%` }}
              transition={{ type: "spring", stiffness: 260, damping: 30, delay: i * 0.04 }}
            />
            <span className="data absolute top-0.5 left-0 w-full text-center text-[0.6875rem] font-bold">
              {Math.round(g.spamShare[i])}%
            </span>
          </motion.div>
        ))}
      </div>
      <p className="text-ink-faint mt-1 text-[0.75rem]">Width: how many of the {fmt(total)} training texts landed in it.</p>
    </div>
  );
}

export function SpendTheLabels({ data }: { data: LabelsData }) {
  const [scene, setScene] = useState<LabelScene>(() => newScene());
  const [started, setStarted] = useState(false);

  const begin = useCallback(() => {
    setScene(newScene());
    setStarted(true);
  }, []);
  const move = useCallback((v: number) => setScene((s) => set(data, s, v)), [data]);
  const onward = useCallback(() => setScene((s) => nextMission(s)), []);

  const mi = Math.min(scene.mission, MISSIONS.length - 1);
  const m = MISSIONS[mi];
  const stops = m.stops(data);
  const r = readingOf(data, mi, scene.value);
  const touched = scene.tries > 0;
  const label = (x: Reading) =>
    x.k ? `${x.k}` : m.id === "plenty" ? (x.approach === "scratch" ? "from scratch" : "pretrained") : fmt(x.labelled!);

  return (
    <GameShell
      voice={WORKING_LINES}
      tapHint={false}
      gameId="spend-the-labels"
      name="Spend the Labels"
      instruction="A real spam filter. Labels cost money. Drag the slider and watch the mistakes."
      howToPlay={{
        goal: "Four missions about where a model's answers come from.",
        steps: [
          "Each mission gives you one slider.",
          "Every stop is a real filter, tested on texts it never saw.",
          "Do what the mission asks.",
        ],
        controls: "Drag or tap the slider.",
        scoring: "100 points a mission.",
      }}
      phase={!started ? "ready" : scene.done ? "over" : "playing"}
      onStart={begin}
      finalScore={scene.done ? MISSIONS.length * 100 : scene.mission * 100}
      mood={!touched ? "think" : scene.passed ? "cheer" : "think"}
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
          Real SMS spam filters trained in this site&rsquo;s build, each tested on
          the same {fmt(data.split.test)} held-back texts. Below the full set, every
          number is the average of ten random choices of which texts get labelled.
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

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-5">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="labels" className="text-[0.9375rem] font-semibold">
                {m.knob}
              </label>
              <output htmlFor="labels" className="text-blue-text font-bold">
                {label(r)}
              </output>
            </div>
            <input
              id="labels"
              type="range"
              min={0}
              max={stops.length - 1}
              step={1}
              value={scene.value}
              disabled={scene.passed}
              onChange={(e) => move(Number(e.target.value))}
              className="accent-blue h-2 w-full"
            />
            <div className="text-ink-faint flex justify-between text-[0.75rem]">
              <span>{label(stops[0])}</span>
              <span>{label(stops[stops.length - 1])}</span>
            </div>
            {m.id === "pretrained" ? (
              <p className="text-ink-soft mt-2 text-[0.8125rem] leading-snug">
                It starts from a published model (all-MiniLM-L6-v2) already trained
                to tell what a sentence means. Your labels go on top.
              </p>
            ) : m.id === "groups" ? (
              <p className="text-ink-soft mt-2 text-[0.8125rem] leading-snug">
                Nobody labels anything. It sorts texts by how alike they are in
                meaning, read by that same pretrained model.
              </p>
            ) : null}
          </div>
          {r.groups ? <GroupsReadout r={r} /> : <FilterReadout r={r} test={data.split.test} spam={data.testSpam} />}
        </div>

        <div className="min-h-[4.5rem]" aria-live="polite">
          {!touched ? (
            <p className="text-ink-soft text-[0.9375rem]">Drag the slider.</p>
          ) : scene.passed ? (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4"
            >
              <p className="text-teal-text text-[0.9375rem] leading-snug font-semibold">Done. {m.rule}</p>
              <button
                type="button"
                onClick={onward}
                className="plate misreg btn-primary font-display shrink-0 self-start px-5 py-2 font-bold sm:self-auto"
              >
                {mi + 1 >= MISSIONS.length ? "See what you found" : "Next mission"}
              </button>
            </motion.div>
          ) : (
            <p className="text-[0.9375rem] leading-snug">{hint(data, mi, scene.value)}</p>
          )}
        </div>
      </div>
    </GameShell>
  );
}
