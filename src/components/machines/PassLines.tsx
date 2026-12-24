"use client";

import { useReducedMotion } from "motion/react";

/**
 * Loss against passes over the training rows, one line a held-out set, or
 * against the number of rows. Lines differ in dash and in the shape of their
 * dots as well as in colour. With `ring`, a ring marks the lowest point of
 * each: where that set says to stop. Heights are to scale between the two
 * losses written at the side, not from zero.
 */

const W = 306;
const PAD = { left: 30, right: 92, top: 18, bottom: 30 };

export type PassLine = { name: string; tone: "blue" | "pink"; /** [passes or rows, loss] */ points: [number, number][] };

export function PassLines({
  lines,
  title,
  label,
  height = 142,
  axis = "passes over the training rows",
  doubling,
  ring = true,
  places = 1,
}: {
  lines: PassLine[];
  title: string;
  label: string;
  height?: number;
  axis?: string;
  /** Each doubling takes the same width, for sizes. */
  doubling?: boolean;
  ring?: boolean;
  places?: number;
}) {
  const still = useReducedMotion();
  const H = height;
  const all = lines.flatMap((l) => l.points);
  const xs = [...new Set(all.map((p) => p[0]))].sort((a, b) => a - b);
  const ys = all.map((p) => p[1]);
  const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
  const on = (v: number) => (doubling ? Math.log2(v / xs[0]) : v);
  const right = lines.some((l) => l.name) ? PAD.right : 16;
  const left = PAD.left + (doubling ? 14 : 0);
  const px = (v: number) => left + (on(v) / on(xs[xs.length - 1])) * (W - left - right);
  const py = (v: number) => PAD.top + ((hi - v) / (hi - lo)) * (H - PAD.top - PAD.bottom - 13) + 4;
  const floor = H - PAD.bottom;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[29rem]">
      <text x={0} y={10} className="fill-ink-soft" fontSize="11.5" fontWeight={600}>
        {title}
      </text>
      {[hi, lo].map((v) => (
        <text key={v} x={0} y={py(v) + 4} className="fill-ink-soft font-data" fontSize="11.5">
          {v.toFixed(places)}
        </text>
      ))}
      <line x1={PAD.left} x2={W - right + 6} y1={floor} y2={floor} stroke="currentColor" strokeOpacity={0.4} />
      {lines.map((l) => {
        const low = l.points.reduce((a, b) => (b[1] < a[1] ? b : a));
        const end = l.points[l.points.length - 1];
        const colour = `var(--${l.tone})`;
        return (
          <g key={l.name}>
            <path d={l.points.map(([a, b], i) => `${i ? "L" : "M"}${px(a).toFixed(1)},${py(b).toFixed(1)}`).join(" ")} fill="none" stroke={colour} strokeWidth={2.4} strokeLinejoin="round" strokeDasharray={l.tone === "blue" ? undefined : "5 3"} pathLength={l.tone === "blue" ? 1 : undefined} className={l.tone === "blue" && !still ? "draw-line" : undefined} />
            {l.points.map(([a, b]) => (l.tone === "blue" ? <circle key={a} cx={px(a)} cy={py(b)} r={2.8} fill={colour} /> : <rect key={a} x={px(a) - 2.7} y={py(b) - 2.7} width={5.4} height={5.4} fill={colour} />))}
            {ring ? <circle cx={px(low[0])} cy={py(low[1])} r={6.6} fill="none" stroke="var(--ink)" strokeWidth={1.6} /> : null}
            <text x={px(end[0]) + 8} y={py(end[1]) + 4} fontSize="11.5" fontWeight={700} fill={l.tone === "blue" ? "var(--blue-text)" : "var(--pink-text)"}>
              {l.name}
            </text>
          </g>
        );
      })}
      {xs.map((x) => (
        <text key={x} x={px(x)} y={floor + 13} textAnchor="middle" className="fill-ink font-data" fontSize="11.5">
          {x}
        </text>
      ))}
      <text x={(left + W - right) / 2} y={H - 3} textAnchor="middle" className="fill-ink-soft" fontSize="11.5">
        {axis}
      </text>
    </svg>
  );
}
