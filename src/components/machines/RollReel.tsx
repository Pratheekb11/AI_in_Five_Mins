"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import {
  fmt,
  percent,
  type SamplingData,
  showToken,
  tempOf,
} from "@/lib/game/callTheRoll";

/**
 * How a model picks its next token, on one real step: the first word of a
 * story Qwen2.5-0.5B-Instruct was asked to write. Scores become chances;
 * temperature reshapes them; top-p cuts the tail; a seeded roll picks.
 */

const STAGES = ["chances", "temperature", "topP", "seed"] as const;
type Stage = (typeof STAGES)[number];

/** How many of the top tokens the bars show. */
const SHOWN = 6;

function Bars({
  tokens,
  chances,
  scale,
}: {
  tokens: string[];
  chances: number[];
  scale: number;
}) {
  return (
    <ul className="space-y-0.5">
      {tokens.map((t, i) => (
        <li
          key={t}
          className="grid grid-cols-[4.5rem_1fr_2.75rem] items-center gap-1.5 text-[0.8125rem]"
        >
          <span className="font-data truncate">{showToken(t)}</span>
          <span className="bg-paper-sunk border-ink/15 h-3 rounded-[2px] border">
            <span
              className="bg-blue block h-full"
              style={{ width: `${Math.max(1, (100 * chances[i]) / scale)}%` }}
            />
          </span>
          <span className="data text-right">{percent(chances[i])}</span>
        </li>
      ))}
    </ul>
  );
}

function Temps({ data }: { data: SamplingData }) {
  const f = data.story.first;
  const tokens = f.top.slice(0, SHOWN).map(([t]) => t);
  return (
    <div>
      <p className="label text-ink-faint">Temperature</p>
      <div className="mt-0.5 grid grid-cols-3 gap-2">
        {[0.7, 1, 1.5].map((t) => {
          const c = tempOf(f, t).chances.slice(0, SHOWN);
          return (
            <div key={t} className="min-w-0">
              <p className="data text-[0.875rem] font-bold">{t}</p>
              <div
                className="border-ink/15 bg-paper-sunk mt-0.5 flex h-24 items-end gap-[3px] rounded-[2px] border p-1"
                aria-hidden
              >
                {c.map((p, i) => (
                  <span
                    key={i}
                    className="bg-blue block flex-1"
                    style={{ height: `${Math.max(2, 100 * p)}%` }}
                  />
                ))}
              </div>
              <p className="text-ink-soft mt-0.5 text-[0.75rem] leading-tight">
                <span className="font-data">{showToken(tokens[0])}</span>:{" "}
                <strong className="data">{percent(c[0])}</strong>
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Seeds({ data }: { data: SamplingData }) {
  const cat = data.short.find((s) => s.id === "cat")!;
  const five = cat.results.find((r) => r.setting === "t1")!.firstFive;
  const again = data.again.cat;
  return (
    <div className="space-y-1">
      <p className="text-[0.875rem] font-semibold">{cat.question}</p>
      <ol className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[0.8125rem] sm:grid-cols-2">
        {five.map((a, i) => (
          <li key={i} className="flex gap-2">
            <span className="text-ink-faint data w-14 shrink-0 whitespace-nowrap">
              seed {i}
            </span>
            <span
              className={i === again.seed ? "bg-yellow-wash font-semibold" : ""}
            >
              {a}
            </span>
          </li>
        ))}
        <li className="flex gap-2">
          <span className="text-ink-faint data w-14 shrink-0 whitespace-nowrap">
            seed {again.seed}
          </span>
          <span className="bg-yellow-wash font-semibold">
            {again.second}{" "}
            <span className="text-ink-faint font-normal">
              (again: {again.same ? "the same" : "different"})
            </span>
          </span>
        </li>
      </ol>
    </div>
  );
}

export function RollReel({ data }: { data: SamplingData }) {
  const f = data.story.first;
  const t1 = tempOf(f, 1);
  const cold = tempOf(f, 0.7);
  const hot = tempOf(f, 1.5);
  const tokens = f.top.slice(0, SHOWN).map(([t]) => t);
  const caption: Record<Stage, { label: string; caption: string }> = {
    chances: {
      label: "Chances",
      caption: `At every step the model gives ${fmt(data.vocab)} scores, called logits: one for each of its ${fmt(data.realTokens)} real tokens, the rest padding. Softmax turns the scores into chances that add up to 1. These are its real chances for the first word of a story.`,
    },
    temperature: {
      label: "Temperature",
      caption: `Temperature divides every score before softmax. Below 1 the favourite pulls ahead (${percent(cold.top)} at 0.7); above 1 the chances even out (${percent(hot.top)} at 1.5). At 0 there is no roll at all: always the top token.`,
    },
    topP: {
      label: "Top-p",
      caption: `Top-p keeps the fewest top tokens whose chances add up to p, then rolls among those. At 0.9 here that is ${fmt(t1.nucleus)} tokens, holding ${percent(t1.nucleusMass)} of the chance; the other ${fmt(data.realTokens - t1.nucleus)} real tokens, the long tail, can never be drawn. Top-k keeps a fixed number instead.`,
    },
    seed: {
      label: "Seed",
      caption:
        "The roll is a number between 0 and 1 from a generator started by a seed. A new seed, a new roll, maybe a new answer; the same seed, the same answer, every time.",
    },
  };
  const steps: ReelStep[] = STAGES.map((s) => {
    const n = caption[s].caption.split(/\s+/).length;
    return {
      ...caption[s],
      ms: Math.max(5000, Math.round((n / 2.5) * 1000) + 2000),
    };
  });
  const { ref, at: step, go, paused, togglePause } = useReel(steps);
  const stage: Stage = STAGES[step] ?? STAGES[0];

  return (
    <Reel
      steps={steps}
      at={step}
      frameRef={ref}
      onPick={go}
      paused={paused}
      onTogglePause={togglePause}
      footnote={
        <>
          {data.model}, run in this site&rsquo;s build with its own chat
          template. Asked: &ldquo;{data.story.question}&rdquo; and, for the
          seeds, a cat&rsquo;s name at temperature 1.
        </>
      }
    >
      <div className="grid">
        {STAGES.map((st) => (
          <div
            key={st}
            aria-hidden={st === stage ? undefined : true}
            inert={st === stage ? undefined : true}
            className={`min-w-0 space-y-2 [grid-area:1/1] ${st === stage ? "" : "pointer-events-none invisible"}`}
          >
            {st === "chances" ? (
              <Bars
                tokens={tokens}
                chances={t1.chances.slice(0, SHOWN)}
                scale={t1.chances[0]}
              />
            ) : st === "temperature" ? (
              <Temps data={data} />
            ) : st === "topP" ? (
              <>
                <Bars
                  tokens={tokens}
                  chances={t1.chances.slice(0, SHOWN)}
                  scale={t1.chances[0]}
                />
                <div>
                  <div
                    className="border-ink/15 flex h-4 overflow-hidden rounded-[2px] border"
                    aria-hidden
                  >
                    <span
                      className="bg-blue block h-full"
                      style={{ width: `${(100 * t1.nucleusMass).toFixed(1)}%` }}
                    />
                    <span className="bg-ink/20 block h-full flex-1" />
                  </div>
                  <p className="mt-0.5 flex justify-between gap-2 text-[0.75rem] leading-tight">
                    <span>
                      <strong>kept:</strong> the top {fmt(t1.nucleus)} tokens,{" "}
                      {percent(t1.nucleusMass)} of the chance
                    </span>
                    <span className="text-ink-soft text-right">
                      cut: {fmt(data.realTokens - t1.nucleus)},{" "}
                      {percent(1 - t1.nucleusMass)}
                    </span>
                  </p>
                </div>
              </>
            ) : (
              <Seeds data={data} />
            )}
          </div>
        ))}
      </div>
    </Reel>
  );
}
