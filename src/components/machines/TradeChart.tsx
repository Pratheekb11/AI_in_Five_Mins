"use client";

import { useReducedMotion } from "motion/react";

/**
 * What was lost of the old book against what was learned of the new one: one
 * line a way of tuning, left to right as it learns. Two dotted rules mark
 * scores at which the lines can be compared. The lines differ in dash and in
 * the shape at their end as well as in colour.
 */

const W = 306;
const PAD = { left: 6, right: 14, top: 28, bottom: 30 };

export type TradeLine = { name: string; /** [recipe loss, Alice loss], in the order it was trained. */ points: number[][]; tone: "ink" | "blue" };

export function TradeChart({ lines, marks, x: [from, to], y: [lo, hi], label, height = 140 }: {
  lines: TradeLine[];
  marks: number[];
  /** Recipe loss at the left edge and at the right. */
  x: [number, number];
  y: [number, number];
  /** For screen readers: what the chart shows, numbers and all. */
  label: string;
  height?: number;
}) {
  const still = useReducedMotion();
  const H = height;
  const px = (l: number) => PAD.left + ((from - l) / (from - to)) * (W - PAD.left - PAD.right);
  const py = (l: number) => PAD.top + ((hi - l) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const halo = { stroke: "var(--paper-raised)", strokeWidth: 3, paintOrder: "stroke" as const };
  const floor = H - PAD.bottom + 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[27rem]">
      <text x={0} y={10} className="fill-ink-faint" fontSize="11.5" fontWeight={600}>
        loss on Alice: higher, more forgotten
      </text>
      <line x1={0} x2={W} y1={floor} y2={floor} stroke="currentColor" strokeOpacity={0.4} />
      {marks.map((m) => (
        <g key={m}>
          <line x1={px(m)} x2={px(m)} y1={PAD.top - 6} y2={floor} stroke="currentColor" strokeOpacity={0.6} strokeWidth={1.2} strokeDasharray="1.5 3" />
          <text x={px(m)} y={floor + 12} textAnchor="middle" className="fill-ink font-data" fontSize="11.5" fontWeight={700}>
            {m.toFixed(2)}
          </text>
        </g>
      ))}
      {lines.map((l) => {
        const colour = `var(--${l.tone})`;
        const [ex, ey] = l.points[l.points.length - 1];
        const blue = l.tone === "blue";
        return (
          <g key={l.name}>
            <path
              d={l.points.map(([a, b], i) => `${i ? "L" : "M"}${px(a).toFixed(1)},${py(b).toFixed(1)}`).join(" ")}
              fill="none"
              stroke={colour}
              strokeWidth={blue ? 2.6 : 2}
              strokeLinejoin="round"
              strokeDasharray={blue ? undefined : "5 3"}
              pathLength={blue ? 1 : undefined}
              className={blue && !still ? "draw-line" : undefined}
            />
            {blue ? <rect x={px(ex) - 4} y={py(ey) - 4} width={8} height={8} fill={colour} /> : <circle cx={px(ex)} cy={py(ey)} r={4.4} fill={colour} />}
            <text x={px(ex) + (blue ? -10 : 5)} y={py(ey) - 9} textAnchor={blue ? "start" : "end"} fontSize="12" fontWeight={700} fill={blue ? "var(--blue-text)" : "var(--ink)"} {...halo}>
              {l.name}: <tspan className="font-data">{ey.toFixed(2)}</tspan>
            </text>
          </g>
        );
      })}
      <text x={W / 2} y={H - 3} textAnchor="middle" className="fill-ink-faint" fontSize="11.5">
        loss on recipes: further right, more learned
      </text>
    </svg>
  );
}
