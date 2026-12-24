"use client";

/**
 * Differences between two choices, one row each: a dot for the mean and a line
 * for its 95% interval, on one scale with a rule at zero. A filled dot is a
 * difference whose interval leaves out zero; a hollow one could be luck.
 */

const W = 306;
const LEFT = 104;
const RIGHT = 50;
const ROW = 19;

export type DotGap = { name: string; mean: number; lo: number; hi: number; real: boolean };

export function DotGaps({ rows, sides, label, places = 2 }: { rows: DotGap[]; /** What a dot left of zero means, and one right of it. */ sides: [string, string]; label: string; places?: number }) {
  const ends = [0, ...rows.flatMap((r) => [r.lo, r.hi])];
  const [lo, hi] = [Math.min(...ends), Math.max(...ends)];
  const px = (v: number) => LEFT + ((v - lo) / (hi - lo)) * (W - LEFT - RIGHT);
  const H = 20 + rows.length * ROW + 2;
  const show = (v: number) => (Number(Math.abs(v).toFixed(places)) === 0 ? (0).toFixed(places) : `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(places)}`);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[29rem]">
      <text x={px(0) - 6} y={10} textAnchor="end" className="fill-ink-soft" fontSize="11.5" fontWeight={600}>
        ← {sides[0]}
      </text>
      <text x={px(0) + 6} y={10} className="fill-ink-soft" fontSize="11.5" fontWeight={600}>
        {sides[1]} →
      </text>
      {rows.map((r, i) => {
        const y = 20 + i * ROW + ROW / 2;
        return (
          <g key={r.name}>
            <text x={0} y={y + 4} className="fill-ink" fontSize="11.5" fontWeight={600}>
              {r.name}
            </text>
            <line x1={px(r.lo)} x2={px(r.hi)} y1={y} y2={y} stroke="var(--ink)" strokeWidth={1.6} strokeOpacity={0.7} />
            <circle cx={px(r.mean)} cy={y} r={4.6} fill={r.real ? "var(--blue)" : "var(--paper-raised)"} stroke="var(--blue)" strokeWidth={2} />
            <text x={W} y={y + 4} textAnchor="end" className="fill-ink font-data" fontSize="11.5" fontWeight={r.real ? 800 : 500}>
              {show(r.mean)}
            </text>
          </g>
        );
      })}
      <line x1={px(0)} x2={px(0)} y1={3} y2={H - 1} stroke="var(--ink)" strokeWidth={1.2} strokeDasharray="3 3" />
    </svg>
  );
}
