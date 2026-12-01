"use client";

import type { RunPoint } from "@/lib/game/shipWhich";

/**
 * One training run, two readings side by side on the same passes axis (log):
 * held-out accuracy, and loss (held out solid, training dashed). Yellow rules
 * mark the two checkpoints a round asked about. Passes before 50 are left
 * off: everything improves at once there, and it would flatten the rest.
 */

const W = 170;
const H = 130;
const PAD = { left: 38, right: 8, top: 16, bottom: 22 };
const FROM = 50;

function Panel({
  points,
  marks,
  title,
  lines,
  fmt,
}: {
  points: RunPoint[];
  marks: number[];
  title: string;
  lines: { get: (p: RunPoint) => number; color: string; dash?: string }[];
  fmt: (v: number) => string;
}) {
  const xs = points.map((p) => p.passes);
  const [lx0, lx1] = [Math.log10(xs[0]), Math.log10(xs.at(-1)!)];
  const vals = lines.flatMap((l) => points.map(l.get));
  const [lo, hi] = [Math.min(...vals), Math.max(...vals)];
  const pad = (hi - lo) * 0.08;
  const [y0, y1] = [lo - pad, hi + pad];
  const x = (n: number) => PAD.left + 4 + ((Math.log10(n) - lx0) / (lx1 - lx0)) * (W - PAD.left - PAD.right - 8);
  const y = (v: number) => PAD.top + (1 - (v - y0) / (y1 - y0)) * (H - PAD.top - PAD.bottom);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} className="block h-auto w-full">
      <text x={PAD.left} y={PAD.top - 6} fontSize="10" className="fill-ink-faint">
        {title}
      </text>
      <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="currentColor" strokeOpacity={0.35} />
      <line x1={PAD.left} x2={PAD.left} y1={PAD.top} y2={H - PAD.bottom} stroke="currentColor" strokeOpacity={0.35} />
      {[lo, hi].map((v) => (
        <text key={v} x={PAD.left - 3} y={y(v) + 3} textAnchor="end" fontSize="9" className="fill-ink-faint font-data">
          {fmt(v)}
        </text>
      ))}
      {[xs[0], 1000].map((t) => (
        <text key={t} x={x(t)} y={H - PAD.bottom + 11} textAnchor="middle" fontSize="9" className="fill-ink-faint font-data">
          {t.toLocaleString("en-GB")}
        </text>
      ))}
      <text x={(PAD.left + W - PAD.right) / 2} y={H - 1} textAnchor="middle" fontSize="9" className="fill-ink-faint">
        passes (log scale)
      </text>
      {marks.map((m) => (
        <line key={m} x1={x(m)} x2={x(m)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--yellow)" strokeWidth={2.5} />
      ))}
      {lines.map((l, i) => (
        <g key={i}>
          <path
            d={points.map((p, k) => `${k ? "L" : "M"}${x(p.passes).toFixed(1)},${y(l.get(p)).toFixed(1)}`).join(" ")}
            fill="none"
            stroke={l.color}
            strokeWidth={2}
            strokeDasharray={l.dash}
          />
          {points
            .filter((p) => marks.includes(p.passes))
            .map((p) => (
              <circle key={p.passes} cx={x(p.passes)} cy={y(l.get(p))} r={3.5} fill={l.color} />
            ))}
        </g>
      ))}
    </svg>
  );
}

export function RunCurves({ run, marks }: { run: RunPoint[]; marks: number[] }) {
  const points = run.filter((p) => p.passes >= FROM);
  return (
    <div className="max-w-lg">
      <div className="grid grid-cols-2 gap-2">
        <Panel
          points={points}
          marks={marks}
          title="held-out accuracy"
          lines={[{ get: (p) => p.test.accuracy, color: "var(--blue)" }]}
          fmt={(v) => `${v.toFixed(1)}%`}
        />
        <Panel
          points={points}
          marks={marks}
          title="loss"
          lines={[
            { get: (p) => p.test.loss, color: "var(--pink)" },
            { get: (p) => p.train.loss, color: "var(--pink)", dash: "3 3" },
          ]}
          fmt={(v) => v.toFixed(3)}
        />
      </div>
      <p className="text-ink-faint mt-1 text-[0.75rem] leading-snug">
        Solid: the 1,115 held-back texts. Dashed: training loss, which keeps falling either way. Yellow: the two
        checkpoints you read.
      </p>
    </div>
  );
}
