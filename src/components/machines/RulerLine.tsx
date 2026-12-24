"use client";

import { useReducedMotion } from "motion/react";

/**
 * A group of weights as dots on a line, and the ruler they are rounded to.
 * Unrounded, a dot sits at its own value; rounded, it slides to its nearest
 * mark and stacks there, so a mark's column is how many weights ended on it.
 */

const W = 306;
const PAD = 8;
const R = 2.3;

export function RulerLine({
  weights,
  marks,
  placed,
  end,
  height = 118,
  tall = 16,
  label,
  note,
}: {
  weights: number[];
  /** Where the marks stand; empty for no ruler yet. */
  marks: number[];
  /** For each weight, the mark it goes to, or null where it stays put. */
  placed: number[] | null;
  /** The line runs from -end to end. */
  end: number;
  height?: number;
  /** Dots in a column before a second starts beside it. */
  tall?: number;
  /** For screen readers: what the picture shows. */
  label: string;
  /** Small words under the line, left, middle and right. */
  note?: [string, string, string];
}) {
  const still = useReducedMotion();
  const base = height - (note ? 22 : 10);
  const x = (v: number) => W / 2 + (v / end) * (W / 2 - PAD);
  const order = weights.map((_, i) => i).sort((a, b) => weights[a] - weights[b]);
  const spot: [number, number][] = [];
  if (placed) {
    const seen = new Map<number, number>();
    for (const i of order) {
      const n = seen.get(placed[i]) ?? 0;
      seen.set(placed[i], n + 1);
      spot[i] = [placed[i], n];
    }
    for (const i of order) {
      /* More than a column can hold stand in several, side by side, centred on the mark. */
      const [m, n] = spot[i];
      const cols = Math.ceil(seen.get(m)! / tall);
      spot[i] = [x(marks[m]) + (Math.floor(n / tall) - (cols - 1) / 2) * 2 * R * 1.1, base - 5 - R - (n % tall) * 2 * R * 1.06];
    }
  } else {
    order.forEach((i, rank) => (spot[i] = [x(weights[i]), base - 5 - R - ((rank * 7) % tall) * 2 * R * 1.06]));
  }
  const dense = marks.length > 40;
  return (
    <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[30rem]">
      <line x1={0} x2={W} y1={base} y2={base} stroke="currentColor" strokeOpacity={0.45} />
      <g stroke="var(--pink)" strokeWidth={dense ? 0.5 : 1.6}>
        {marks.map((m, i) => (
          <line key={i} x1={+x(m).toFixed(2)} x2={+x(m).toFixed(2)} y1={base - 5} y2={base + 5} />
        ))}
      </g>
      <g fill="var(--blue)" className={still ? undefined : "[&>circle]:[transition:transform_900ms_ease]"}>
        {weights.map((_, i) => (
          <circle key={i} r={R} style={{ transform: `translate(${spot[i][0].toFixed(1)}px, ${spot[i][1].toFixed(1)}px)` }} />
        ))}
      </g>
      {note ? (
        <g className="fill-ink-faint" fontSize="11.5">
          <text x={0} y={height - 3}>
            {note[0]}
          </text>
          <text x={W / 2} y={height - 3} textAnchor="middle">
            {note[1]}
          </text>
          <text x={W} y={height - 3} textAnchor="end">
            {note[2]}
          </text>
        </g>
      ) : null}
    </svg>
  );
}
