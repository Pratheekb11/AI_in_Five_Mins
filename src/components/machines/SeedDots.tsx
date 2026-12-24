"use client";

/**
 * A count out of `of` for each seed, one row a layout: a ring for every seed on
 * a scale from none to all, and the total in figures. It shows at a glance when
 * one seed makes most of a total. Seeds with the same count sit on one another;
 * the label gives every number.
 */

const W = 306;
const LEFT = 112;
const RIGHT = 56;
const ROW = 19;

export type SeedRow = { name: string; each: number[] };

export function SeedDots({ rows, of, ends, label }: { rows: SeedRow[]; of: number; /** What the two ends of the scale mean. */ ends: [string, string]; label: string }) {
  const px = (v: number) => LEFT + (v / of) * (W - LEFT - RIGHT);
  const H = 20 + rows.length * ROW + 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[29rem]">
      <text x={px(0) - 5} y={10} className="fill-ink-soft" fontSize="11.5" fontWeight={600}>
        {ends[0]}
      </text>
      <text x={px(of) + 5} y={10} textAnchor="end" className="fill-ink-soft" fontSize="11.5" fontWeight={600}>
        {ends[1]}
      </text>
      <line x1={px(of / 2)} x2={px(of / 2)} y1={18} y2={H - 1} stroke="var(--ink)" strokeWidth={1} strokeOpacity={0.5} strokeDasharray="3 3" />
      {rows.map((r, i) => {
        const y = 20 + i * ROW + ROW / 2;
        return (
          <g key={r.name}>
            <text x={0} y={y + 4} className="fill-ink" fontSize="11.5" fontWeight={600}>
              {r.name}
            </text>
            <line x1={px(0)} x2={px(of)} y1={y} y2={y} stroke="var(--ink)" strokeWidth={1} strokeOpacity={0.35} />
            {r.each.map((n, k) => (
              <circle key={k} cx={px(n)} cy={y} r={4.4} fill="var(--blue)" fillOpacity={0.25} stroke="var(--blue)" strokeWidth={1.8} />
            ))}
            <text x={W} y={y + 4} textAnchor="end" className="fill-ink font-data" fontSize="11.5" fontWeight={700}>
              {r.each.reduce((a, b) => a + b, 0)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
