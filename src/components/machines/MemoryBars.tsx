"use client";

/**
 * What a model's weights take at each width, one bar a width, against a limit.
 * Each bar is three pieces: the rounded tables, their rulers, and what is left
 * at 16 bits. The pieces differ in fill as well as in colour. To scale.
 */

const W = 306;
const LEFT = 46;
const ROW = 25;

export type MemoryBar = { name: string; tables: number; rulers: number; rest: number };

export function MemoryBars({ bars, limit, limitName, label }: { bars: MemoryBar[]; /** In GB, like the bars. */ limit: number; limitName: string; label: string }) {
  const most = Math.max(limit, ...bars.map((b) => b.tables + b.rulers + b.rest));
  const px = (gb: number) => (gb / most) * (W - LEFT - 52);
  const H = 18 + bars.length * ROW + 20;
  const limitX = LEFT + px(limit);
  /* A number that would sit on the limit line goes just past it. */
  const clear = (x: number) => (x < limitX + 4 && x + 32 > limitX ? limitX + 5 : x);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[30rem]">
      <defs>
        <pattern id="mb-rest" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="4" height="4" fill="var(--paper-raised)" />
          <line x1="0" y1="0" x2="0" y2="4" stroke="var(--ink)" strokeWidth="1.8" strokeOpacity="0.75" />
        </pattern>
      </defs>
      {bars.map((b, i) => {
        const y = 18 + i * ROW;
        const [t, r, s] = [px(b.tables), px(b.rulers), px(b.rest)];
        const all = b.tables + b.rulers + b.rest;
        return (
          <g key={b.name}>
            <text x={0} y={y + 13} className="fill-ink" fontSize="12" fontWeight={700}>
              {b.name}
            </text>
            <rect x={LEFT} y={y} width={t} height={17} fill="var(--blue)" />
            <rect x={LEFT + t} y={y} width={r} height={17} fill="var(--pink)" />
            <rect x={LEFT + t + r} y={y} width={s} height={17} fill="url(#mb-rest)" stroke="var(--ink)" strokeOpacity={0.5} strokeWidth={0.6} />
            <text x={clear(LEFT + t + r + s + 5)} y={y + 13} className="fill-ink font-data" fontSize="12" fontWeight={700}>
              {all.toFixed(1)}
            </text>
          </g>
        );
      })}
      <line x1={limitX} x2={limitX} y1={13} y2={18 + bars.length * ROW} stroke="var(--ink)" strokeWidth={1.6} strokeDasharray="4 3" />
      <text x={limitX} y={9} textAnchor="middle" className="fill-ink" fontSize="11.5" fontWeight={700}>
        {limitName}
      </text>
      <g fontSize="11.5" className="fill-ink-soft">
        <rect x={0} y={H - 12} width={9} height={9} fill="var(--blue)" />
        <text x={13} y={H - 4}>
          rounded tables
        </text>
        <rect x={106} y={H - 12} width={9} height={9} fill="var(--pink)" />
        <text x={119} y={H - 4}>
          rulers
        </text>
        <rect x={166} y={H - 12} width={9} height={9} fill="url(#mb-rest)" stroke="var(--ink)" strokeOpacity={0.5} strokeWidth={0.6} />
        <text x={179} y={H - 4}>
          left at 16 bits (GB)
        </text>
      </g>
    </svg>
  );
}
