"use client";

import { useId } from "react";

/**
 * A loss curve, the way every training dashboard draws one, with the one line
 * that makes it readable to a newcomer: where guessing blind sits.
 *
 * Values above the top of the chart are not clamped. The line leaves through
 * the top edge and the real peak is printed there, because a run that blew
 * up to 170 is the lesson, and squashing it to fit would hide it.
 */

export type LossLine = {
  id: string;
  /** [step, loss] pairs. */
  points: [number, number][];
  ink: "blue" | "pink" | "teal";
  /** Draws itself on mount; give the line a fresh id to replay it. */
  draw?: boolean;
  /** Delay before drawing, in seconds. */
  delay?: number;
};

const W = 340;
const PAD = { left: 30, right: 12, top: 16, bottom: 26 };
const INK: Record<LossLine["ink"], string> = {
  blue: "var(--blue)",
  pink: "var(--pink)",
  teal: "var(--teal)",
};

export function LossChart({
  lines,
  blind,
  steps,
  yMax = 4.5,
  label,
  height = 190,
}: {
  lines: LossLine[];
  blind: number;
  steps: number;
  yMax?: number;
  /** For screen readers: what the chart shows, in one sentence. */
  label: string;
  /** Drawing height in chart units; the width is fixed, so this sets the
   *  aspect. Phones take a shorter chart to keep the beat at readable size. */
  height?: number;
}) {
  const H = height;
  const clipId = `loss-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const peakLine = lines.find((l) => l.points.some(([, v]) => v > yMax));
  const peak = peakLine
    ? Math.max(...lines.flatMap((l) => l.points.map(([, v]) => v)))
    : 0;
  const x = (step: number) =>
    PAD.left + (step / steps) * (W - PAD.left - PAD.right);
  const y = (loss: number) =>
    PAD.top + (1 - loss / yMax) * (H - PAD.top - PAD.bottom);
  const path = (pts: [number, number][]) =>
    pts
      .map(([s, l], i) => `${i === 0 ? "M" : "L"}${x(s).toFixed(1)},${y(l).toFixed(1)}`)
      .join(" ");

  const yTicks = [0, 1, 2, 3, 4].filter((t) => t <= yMax);
  const xTicks = [0, steps / 2, steps];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      className="block h-auto max-h-60 w-full"
    >
      <defs>
        <clipPath id={clipId}>
          <rect
            x={PAD.left}
            y={PAD.top - 2}
            width={W - PAD.left - PAD.right}
            height={H - PAD.top - PAD.bottom + 2}
          />
        </clipPath>
      </defs>

      {yTicks.map((t) => (
        <g key={t}>
          <line
            x1={PAD.left}
            x2={W - PAD.right}
            y1={y(t)}
            y2={y(t)}
            stroke="currentColor"
            strokeOpacity={t === 0 ? 0.35 : 0.1}
          />
          <text
            x={PAD.left - 6}
            y={y(t) + 4}
            textAnchor="end"
            className="fill-ink-faint font-data"
            fontSize="11"
          >
            {t}
          </text>
        </g>
      ))}
      {xTicks.map((t, i) => (
        <text
          key={t}
          x={x(t)}
          y={H - 8}
          textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"}
          className="fill-ink-faint font-data"
          fontSize="11"
        >
          {t.toLocaleString("en-GB")}
          {i === xTicks.length - 1 ? " steps" : ""}
        </text>
      ))}

      <line
        x1={PAD.left}
        x2={W - PAD.right}
        y1={y(blind)}
        y2={y(blind)}
        stroke="currentColor"
        strokeOpacity={0.55}
        strokeDasharray="4 4"
      />
      <text
        x={W - PAD.right - 2}
        y={y(blind) - 5}
        textAnchor="end"
        className="fill-ink-soft"
        fontSize="11"
        fontWeight={600}
      >
        guessing blind
      </text>

      <g clipPath={`url(#${clipId})`}>
        {lines.map((line) => (
          <path
            key={line.id}
            d={path(line.points)}
            pathLength={1}
            fill="none"
            stroke={INK[line.ink]}
            strokeWidth={2.4}
            strokeLinejoin="round"
            strokeLinecap="round"
            className={line.draw ? "draw-line" : undefined}
            style={line.draw ? { animationDelay: `${line.delay ?? 0}s` } : undefined}
          />
        ))}
      </g>

      {peakLine ? (
        <text
          x={PAD.left + 6}
          y={PAD.top + 10}
          fill={INK[peakLine.ink]}
          fontSize="11"
          fontWeight={700}
        >
          ↑ off the chart, up to {peak < 100 ? peak.toFixed(1) : Math.round(peak)}
        </text>
      ) : null}
    </svg>
  );
}
