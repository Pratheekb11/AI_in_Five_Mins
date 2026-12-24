"use client";

import { useReducedMotion } from "motion/react";

/**
 * Loss against rank: one dot a rank, joined, between two dashed rules (the
 * model as it was, and full fine-tuning). Ranks double from dot to dot, so
 * they stand evenly apart, and each dot carries its own number.
 */

const W = 306;
const PAD = { left: 8, right: 8, top: 26, bottom: 42 };

export function RankChart({
  points,
  rules,
  range,
  title,
  label,
  height = 140,
  unit = "rank",
}: {
  points: { rank: string; v: number; strong?: boolean }[];
  /** A dashed rule across the chart and the words on it: above it on the right, or with `below`, under it on the left, clear of a line that falls. */
  rules: { v: number; text: string; below?: boolean }[];
  range: [number, number];
  title: string;
  /** For screen readers: what the chart shows, numbers and all. */
  label: string;
  height?: number;
  unit?: string;
}) {
  const still = useReducedMotion();
  const H = height;
  const [lo, hi] = range;
  const step = (W - PAD.left - PAD.right) / points.length;
  const x = (i: number) => PAD.left + step * (i + 0.5);
  const y = (l: number) => PAD.top + ((hi - l) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  /* A dot's number goes above it, unless a rule runs through that spot. */
  const crossed = (l: number) => rules.some((r) => y(l) - y(r.v) > 6 && y(l) - y(r.v) < 22);
  const halo = { stroke: "var(--paper-raised)", strokeWidth: 3, paintOrder: "stroke" as const };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[27rem]">
      <text x={0} y={10} className="fill-ink-faint" fontSize="11.5" fontWeight={600}>
        {title}
      </text>
      {rules.map((r) => (
        <g key={r.text}>
          <line x1={0} x2={W} y1={y(r.v)} y2={y(r.v)} stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.2} strokeDasharray="4 4" />
          <text x={r.below ? 0 : W} y={y(r.v) + (r.below ? 12 : -4)} textAnchor={r.below ? "start" : "end"} className="fill-ink" fontSize="11.5" fontWeight={600} {...halo}>
            {r.text} <tspan className="font-data">{r.v.toFixed(2)}</tspan>
          </text>
        </g>
      ))}
      <path d={d} pathLength={1} fill="none" stroke="var(--blue)" strokeWidth={2.4} strokeLinejoin="round" className={still ? undefined : "draw-line"} />
      {points.map((p, i) => (
        <g key={p.rank}>
          <circle cx={x(i)} cy={y(p.v)} r={p.strong ? 5 : 3.6} fill="var(--blue)" stroke="var(--paper-raised)" strokeWidth={1.2} />
          <text x={x(i)} y={y(p.v) + (crossed(p.v) ? 17 : -8)} textAnchor="middle" fontSize="12" fontWeight={p.strong ? 800 : 600} fill="var(--blue-text)" className="font-data" {...halo}>
            {p.v.toFixed(2)}
          </text>
          <text x={x(i)} y={H - 17} textAnchor="middle" className="fill-ink font-data" fontSize="12" fontWeight={p.strong ? 800 : 500}>
            {p.rank}
          </text>
        </g>
      ))}
      <text x={W / 2} y={H - 3} textAnchor="middle" className="fill-ink-faint" fontSize="11.5">
        {unit}
      </text>
    </svg>
  );
}
