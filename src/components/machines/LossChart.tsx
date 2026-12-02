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
  ink: "blue" | "pink" | "teal" | "ink";
  /** Dashed, for a line that is a "what if" rather than the run itself. */
  dashed?: boolean;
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
  ink: "var(--ink)",
};

export function LossChart({
  lines,
  blind,
  steps,
  yMax = 5,
  label,
  height = 190,
  marker,
  logX = false,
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
  /** A step to mark with a dotted rule and a word, e.g. where to have stopped. */
  marker?: { step: number; text: string };
  /** Spread the early steps out: a long run does most of its learning early. */
  logX?: boolean;
}) {
  const H = height;
  const clipId = `loss-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const peakLine = lines.find((l) => l.points.some(([, v]) => v > yMax));
  const peak = peakLine
    ? Math.max(...lines.flatMap((l) => l.points.map(([, v]) => v)))
    : 0;
  const frac = (step: number) =>
    logX ? Math.log10(step + 1) / Math.log10(steps + 1) : step / steps;
  const x = (step: number) => PAD.left + frac(step) * (W - PAD.left - PAD.right);
  const y = (loss: number) =>
    PAD.top + (1 - loss / yMax) * (H - PAD.top - PAD.bottom);
  const path = (pts: [number, number][]) =>
    pts
      .map(([s, l], i) => `${i === 0 ? "M" : "L"}${x(s).toFixed(1)},${y(l).toFixed(1)}`)
      .join(" ");

  const yTicks = [0, 1, 2, 3, 4, 5].filter((t) => t <= yMax);
  const xTicks = logX ? [0, 100, steps] : [0, steps / 2, steps];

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

      <text x={4} y={10} className="fill-ink-faint" fontSize="10" fontWeight={600}>
        surprise (loss), lower is better
      </text>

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
        stroke="var(--paper)"
        strokeWidth={3}
        paintOrder="stroke"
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
            strokeDasharray={line.dashed ? "0.012 0.012" : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
            className={line.draw ? "draw-line" : undefined}
            style={line.draw ? { animationDelay: `${line.delay ?? 0}s` } : undefined}
          />
        ))}
      </g>

      {marker ? (
        <g>
          <line
            x1={x(marker.step)}
            x2={x(marker.step)}
            y1={PAD.top}
            y2={H - PAD.bottom}
            stroke="var(--teal)"
            strokeWidth={1.5}
            strokeDasharray="2 3"
          />
          <text
            x={x(marker.step) + 4}
            y={H - PAD.bottom - 5}
            fill="var(--teal-text)"
            fontSize="11"
            fontWeight={700}
            stroke="var(--paper)"
            strokeWidth={3}
            paintOrder="stroke"
          >
            {marker.text}
          </text>
        </g>
      ) : null}

      {peakLine ? (
        <text
          x={W - PAD.right - 4}
          y={PAD.top + 10}
          textAnchor="end"
          stroke="var(--paper)"
          strokeWidth={3}
          paintOrder="stroke"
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
