"use client";

import { useId } from "react";

/**
 * Real data as dots, with fitted curves drawn over them and each ReLU bend
 * marked on the floor of the chart. Held-out dots are hollow: the model
 * never saw them, and they are what its error is measured on.
 */

export type FitLine = {
  id: string;
  points: [number, number][];
  ink: "teal" | "ink" | "pink" | "blue";
  dashed?: boolean;
  kinks?: number[];
};

const W = 340;
const PAD = { left: 34, right: 10, top: 10, bottom: 24 };
const INK: Record<FitLine["ink"], string> = {
  teal: "var(--teal)",
  ink: "var(--ink)",
  pink: "var(--pink)",
  blue: "var(--blue)",
};

const short = (n: number) => {
  const a = Math.abs(n);
  if (a >= 10000) return `${Math.round(n / 1000)}k`;
  /* Below that, whole numbers stay whole: 1853 is a year, not "1.9k". */
  if (a >= 100) return String(Math.round(n));
  return String(Number(n.toFixed(a < 10 ? 1 : 0)));
};

export function ScatterFit({
  points,
  heldOut,
  lines,
  height = 190,
  xLabel,
  yLabel,
  label,
}: {
  points: [number, number][];
  heldOut: Set<number>;
  lines: FitLine[];
  height?: number;
  xLabel: string;
  yLabel: string;
  label: string;
}) {
  const H = height;
  const clip = `fit-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const padY = (hi - lo) * 0.08 || 1;
  const [y0, y1] = [lo - padY, hi + padY];
  const x = (v: number) => PAD.left + ((v - x0) / (x1 - x0 || 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - y0) / (y1 - y0)) * (H - PAD.top - PAD.bottom);
  const path = (pts: [number, number][]) =>
    pts.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join(" ");
  const r = points.length > 200 ? 1.8 : 2.4;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="block h-auto max-h-64 w-full">
      <defs>
        <clipPath id={clip}>
          <rect x={PAD.left} y={PAD.top} width={W - PAD.left - PAD.right} height={H - PAD.top - PAD.bottom} />
        </clipPath>
      </defs>
      <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="currentColor" strokeOpacity={0.35} />
      <line x1={PAD.left} x2={PAD.left} y1={PAD.top} y2={H - PAD.bottom} stroke="currentColor" strokeOpacity={0.35} />
      {[lo, hi].map((v) => (
        <text key={`y${v}`} x={PAD.left - 4} y={y(v) + 4} textAnchor="end" fontSize="10" className="fill-ink-faint font-data">
          {short(v)}
        </text>
      ))}
      {[x0, x1].map((v, i) => (
        <text key={`x${v}`} x={x(v)} y={H - 9} textAnchor={i ? "end" : "start"} fontSize="10" className="fill-ink-faint font-data">
          {short(v)}
        </text>
      ))}
      <text x={(PAD.left + W - PAD.right) / 2} y={H - 9} textAnchor="middle" fontSize="10" className="fill-ink-faint">
        {xLabel}
      </text>
      <text x={PAD.left + 4} y={PAD.top + 9} fontSize="10" className="fill-ink-faint">
        {yLabel}
      </text>

      {points.map(([a, b], i) =>
        heldOut.has(i) ? (
          <circle key={i} cx={x(a)} cy={y(b)} r={r} fill="none" stroke="var(--blue)" strokeOpacity={0.8} strokeWidth={1} />
        ) : (
          <circle key={i} cx={x(a)} cy={y(b)} r={r} fill="var(--blue)" fillOpacity={0.45} />
        ),
      )}

      <g clipPath={`url(#${clip})`}>
        {lines.map((l) => (
          <path
            key={l.id}
            d={path(l.points)}
            fill="none"
            stroke={INK[l.ink]}
            strokeWidth={2.6}
            strokeLinejoin="round"
            strokeDasharray={l.dashed ? "5 4" : undefined}
            style={{ animation: "ink-pop 0.4s ease-out both" }}
          />
        ))}
      </g>
      {lines.flatMap((l) =>
        (l.kinks ?? []).map((k, i) => (
          <path
            key={`${l.id}-k${i}`}
            d={`M${x(k)},${H - PAD.bottom} l-4,6 h8 z`}
            fill={INK[l.ink]}
            style={{ animation: "ink-pop 0.4s ease-out both" }}
          />
        )),
      )}
    </svg>
  );
}
