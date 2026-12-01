"use client";

import type { CurveRow } from "@/lib/game/labelBudget";

/**
 * Mistakes on 1,115 new messages against how many labelled messages each
 * approach had, on a log scale: learned from the labels alone (blue) and
 * started from pretrained word meanings (pink). The dashed line is flagging
 * nothing at all. A yellow rule marks the reader's own budget.
 */

const W = 340;
const PAD = { left: 34, right: 14, top: 20, bottom: 34 };
/* Room either side of the first and last budget, so a marker never sits on an axis. */
const INSET = 10;

export function LabelCurve({
  curve,
  domain = curve,
  flagNothing,
  at,
  target,
  height = 170,
}: {
  curve: CurveRow[];
  /** Rows that set the x axis, so a partial curve keeps the full scale. */
  domain?: CurveRow[];
  /** Mistakes made by calling every message ham. */
  flagNothing: number;
  /** The budget to mark, if any. */
  at?: number;
  /** A mistake target to draw across, if any. */
  target?: number;
  height?: number;
}) {
  const H = height;
  const xs = domain.map((r) => r.labelled);
  const [lx0, lx1] = [Math.log10(Math.min(...xs)), Math.log10(Math.max(...xs))];
  const yMax = Math.ceil((flagNothing * 1.08) / 20) * 20;
  const x = (n: number) =>
    PAD.left + INSET + ((Math.log10(n) - lx0) / (lx1 - lx0)) * (W - PAD.left - PAD.right - 2 * INSET);
  const y = (v: number) => PAD.top + (1 - v / yMax) * (H - PAD.top - PAD.bottom);
  const path = (key: "wordsMistakes" | "meaningsMistakes") =>
    curve.map((r, i) => `${i ? "L" : "M"}${x(r.labelled).toFixed(1)},${y(r[key]).toFixed(1)}`).join(" ");
  const row = at === undefined ? undefined : curve.find((r) => r.labelled === at);
  const ticks = [10, 100, 1000, Math.max(...xs)];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Mistakes on new messages as labels grow: learned from labels alone falls from ${curve[0].wordsMistakes} to ${curve.at(-1)!.wordsMistakes}; pretrained from ${curve[0].meaningsMistakes} to ${curve.at(-1)!.meaningsMistakes}.`}
      className="block h-auto max-h-60 w-full"
    >
      <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="currentColor" strokeOpacity={0.35} />
      <line x1={PAD.left} x2={PAD.left} y1={PAD.top} y2={H - PAD.bottom} stroke="currentColor" strokeOpacity={0.35} />
      {Array.from({ length: Math.floor(yMax / 50) + 1 }, (_, i) => i * 50).map((v) => (
        <text key={v} x={PAD.left - 4} y={y(v) + 4} textAnchor="end" fontSize="12" className="fill-ink-faint font-data">
          {v}
        </text>
      ))}
      <text x={PAD.left} y={PAD.top - 7} fontSize="12" className="fill-ink-faint">
        mistakes on 1,115 new texts
      </text>
      {ticks.map((t) => (
        <text
          key={t}
          x={x(t)}
          y={H - PAD.bottom + 12}
          textAnchor="middle"
          fontSize="12"
          className="fill-ink-faint font-data"
        >
          {t.toLocaleString("en-GB")}
        </text>
      ))}
      <text x={(PAD.left + W - PAD.right) / 2} y={H - 3} textAnchor="middle" fontSize="12" className="fill-ink-faint">
        labels (log scale)
      </text>

      <line
        x1={PAD.left}
        x2={W - PAD.right}
        y1={y(flagNothing)}
        y2={y(flagNothing)}
        stroke="currentColor"
        strokeOpacity={0.5}
        strokeDasharray="4 4"
      />
      <text x={x(300)} y={y(flagNothing) - 4} textAnchor="middle" fontSize="12" className="fill-ink-faint">
        flag nothing
      </text>

      {target !== undefined && (
        <>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(target)} y2={y(target)} stroke="var(--yellow)" strokeWidth={2} strokeDasharray="6 3" />
          <text x={PAD.left + 4} y={y(target) - 4} fontSize="12" className="fill-yellow-text">
            target {target}
          </text>
        </>
      )}
      {row && (
        <line x1={x(row.labelled)} x2={x(row.labelled)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--yellow)" strokeWidth={3} />
      )}
      <path d={path("wordsMistakes")} fill="none" stroke="var(--blue)" strokeWidth={2.6} strokeLinejoin="round" />
      <path d={path("meaningsMistakes")} fill="none" stroke="var(--pink)" strokeWidth={2.6} strokeLinejoin="round" />
      {curve.map((r) => (
        <g key={r.labelled}>
          <circle cx={x(r.labelled)} cy={y(r.wordsMistakes)} r={row === r ? 4.5 : 2.6} fill="var(--blue)" />
          <circle cx={x(r.labelled)} cy={y(r.meaningsMistakes)} r={row === r ? 4.5 : 2.6} fill="var(--pink)" />
        </g>
      ))}
    </svg>
  );
}
