"use client";

/**
 * Amounts side by side, one bar a row, from zero and to scale, with the figure
 * at the end. `mark` puts a short line on a row: what a rule of thumb said.
 */

const W = 306;
const LEFT = 113;
const RIGHT = 62;
const ROW = 21;

export type CountBar = { name: string; value: number; show: string; mark?: number; strong?: boolean };

export function CountBars({ rows, title, label }: { rows: CountBar[]; title: string; label: string }) {
  const top = Math.max(...rows.flatMap((r) => [r.value, r.mark ?? 0]));
  const px = (v: number) => (v / top) * (W - LEFT - RIGHT);
  return (
    <svg viewBox={`0 0 ${W} ${18 + rows.length * ROW}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[29rem]">
      <text x={0} y={10} className="fill-ink-soft" fontSize="11.5" fontWeight={600}>
        {title}
      </text>
      {rows.map((r, i) => {
        const y = 18 + i * ROW;
        return (
          <g key={r.name}>
            <text x={0} y={y + 13} className="fill-ink" fontSize="11.5" fontWeight={600}>
              {r.name}
            </text>
            <rect x={LEFT} y={y + 3} width={px(r.value)} height={ROW - 7} fill={r.strong ? "var(--pink)" : "var(--blue)"} fillOpacity={0.75} />
            {r.mark !== undefined ? <line x1={LEFT + px(r.mark)} x2={LEFT + px(r.mark)} y1={y} y2={y + ROW - 2} stroke="var(--ink)" strokeWidth={2.2} /> : null}
            <text x={LEFT + Math.max(px(r.value), px(r.mark ?? 0)) + 6} y={y + 13} className="fill-ink font-data" fontSize="11.5" fontWeight={700}>
              {r.show}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
