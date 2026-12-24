"use client";

import { useReducedMotion } from "motion/react";
import { useId } from "react";

/**
 * Loss against training steps, for the recipes, for Alice, or for both. Each line carries its name
 * and its last number at its own end, and its book by its stroke (recipes
 * solid, Alice dashed), so nothing depends on telling two colours apart.
 *
 * Steps are spread out near the start (a log scale), where most of it happens.
 */

export type BookLine = {
  id: string;
  book: "new" | "old";
  /** Printed at the line's end, before its number. */
  name: string;
  /** [step, loss] pairs. */
  points: [number, number][];
  /** The run being compared against, drawn thin. */
  faint?: boolean;
  /** Draws itself on mount; give the line a fresh id to replay it. */
  draw?: boolean;
};

const W = 306;
const PAD = { left: 34, right: 108, top: 16, bottom: 20 };
const INK = { new: "var(--blue)", old: "var(--pink)" } as const;
const TEXT = { new: "var(--blue-text)", old: "var(--pink-text)" } as const;

const short = (n: number) => n.toLocaleString("en-GB");

export function TwoBooksChart({
  lines,
  steps,
  range,
  label,
  height = 150,
  stop,
  title = "loss on held-back pages, lower is better",
}: {
  lines: BookLine[];
  /** The step the axis runs to. */
  steps: number;
  /** Lowest and highest loss on the axis. A line that goes higher leaves through the top. */
  range: [number, number];
  /** For screen readers: what the chart shows, numbers and all. */
  label: string;
  height?: number;
  /** A step marked with a rule and a word. */
  stop?: { step: number; text: string };
  /** Over the chart: what the lines measure. */
  title?: string;
}) {
  const still = useReducedMotion();
  const clip = `two-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const H = height;
  const [lo, hi] = range;
  /* Shifted by 10 so step 0 has a place and the first few steps are not a third of the chart. */
  const spread = (s: number) => Math.log10(s + 10) - 1;
  const x = (s: number) => PAD.left + (spread(s) / spread(steps)) * (W - PAD.left - PAD.right);
  const y = (l: number) => PAD.top + ((hi - l) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const ticks: number[] = [];
  for (let t = Math.ceil(lo * 2) / 2; t <= hi + 1e-9; t += 0.5) ticks.push(t);
  const xTicks = [0, 1000, 10000].filter((t) => t <= steps);

  /* End labels, pushed apart so two lines that finish close together can both be read. */
  const GAP = 13;
  const ends = lines
    .map((l) => ({ l, last: l.points[l.points.length - 1] }))
    .map(({ l, last }) => ({ l, last, at: Math.max(PAD.top + 4, y(last[1])) }))
    .sort((a, b) => a.at - b.at);
  for (let i = 1; i < ends.length; i++) ends[i].at = Math.max(ends[i].at, ends[i - 1].at + GAP);
  const over = ends.length ? ends[ends.length - 1].at - (H - PAD.bottom) : 0;
  if (over > 0) {
    ends[ends.length - 1].at -= over;
    for (let i = ends.length - 2; i >= 0; i--) ends[i].at = Math.min(ends[i].at, ends[i + 1].at - GAP);
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[27rem]">
      <defs>
        <clipPath id={clip}>
          <rect x={PAD.left} y={PAD.top - 2} width={W - PAD.left - PAD.right + 3} height={H - PAD.top - PAD.bottom + 4} />
        </clipPath>
      </defs>
      <text x={0} y={10} className="fill-ink-faint" fontSize="11.5" fontWeight={600}>
        {title}
      </text>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity={0.12} />
          <text x={PAD.left - 4} y={y(t) + 4} textAnchor="end" className="fill-ink-faint font-data" fontSize="11.5">
            {t.toFixed(1)}
          </text>
        </g>
      ))}
      {xTicks.map((t, i) => (
        <text key={t} x={x(t)} y={H - 5} textAnchor={i === 0 ? "start" : "middle"} className="fill-ink-faint font-data" fontSize="11.5">
          {i === 0 ? "step 0" : short(t)}
        </text>
      ))}

      {stop ? (
        <g>
          <line x1={x(stop.step)} x2={x(stop.step)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--teal)" strokeWidth={1.6} strokeDasharray="2 3" />
          <text
            x={x(stop.step) - 4}
            y={PAD.top + 10}
            textAnchor="end"
            fill="var(--teal-text)"
            fontSize="11.5"
            fontWeight={700}
            stroke="var(--paper)"
            strokeWidth={3}
            paintOrder="stroke"
          >
            {stop.text}
          </text>
        </g>
      ) : null}

      <g clipPath={`url(#${clip})`}>
        {lines.map((l) => {
          const d = l.points.map(([s, v], i) => `${i ? "L" : "M"}${x(s).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
          const moving = l.draw && !still;
          return (
            <g key={l.id}>
              {/* The dashes are cut from the paper, over a solid line, so the line can still draw itself in. */}
              <path
                d={d}
                pathLength={1}
                fill="none"
                stroke={INK[l.book]}
                strokeOpacity={l.faint ? 0.55 : 1}
                strokeWidth={l.faint ? 1.4 : 2.6}
                strokeLinejoin="round"
                strokeLinecap="round"
                className={moving ? "draw-line" : undefined}
              />
              {l.book === "old" ? (
                <path d={d} fill="none" stroke="var(--paper-raised)" strokeWidth={l.faint ? 2 : 3.2} strokeDasharray="2.5 6" />
              ) : null}
            </g>
          );
        })}
      </g>

      {ends.map(({ l, last, at }) => (
        <g key={l.id}>
          {last[1] <= hi ? <circle cx={x(last[0])} cy={y(last[1])} r={l.faint ? 2 : 3} fill={INK[l.book]} /> : null}
          <text x={W - PAD.right + 8} y={at + 4} fontSize="12" fontWeight={l.faint ? 500 : 700} fill={TEXT[l.book]}>
            {l.name} <tspan className="font-data">{last[1].toFixed(2)}</tspan>
          </text>
        </g>
      ))}
    </svg>
  );
}
