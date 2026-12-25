"use client";

/**
 * What each call of a chat sends: one bar a turn, the new message on top of
 * everything said before it. Heights are to scale from zero. A line can mark a
 * window that the bars grow past.
 */

const W = 306;
const PAD = { left: 48, right: 6, top: 18, bottom: 28 };

export type BillBar = { sent: number; asked: number };

export function BillBars({ bars, limit, title, label, height = 146 }: { bars: BillBar[]; limit?: { at: number; name: string }; title: string; label: string; height?: number }) {
  const floor = height - PAD.bottom;
  const top = Math.max(...bars.map((b) => b.sent), limit?.at ?? 0);
  const step = (W - PAD.left - PAD.right) / bars.length;
  const h = (v: number) => (v / top) * (floor - PAD.top - 4);
  return (
    <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[29rem]">
      <text x={0} y={10} className="fill-ink-soft" fontSize="11.5" fontWeight={600}>
        {title}
      </text>
      {bars.map((b, i) => (
        <g key={i}>
          <rect x={PAD.left + i * step + 1.5} width={step - 3} y={floor - h(b.sent)} height={h(b.sent)} fill="var(--blue)" fillOpacity={0.45} stroke="var(--blue)" strokeWidth={1} />
          <rect x={PAD.left + i * step + 1.5} width={step - 3} y={floor - h(b.sent)} height={Math.max(2.5, h(b.asked))} fill="var(--pink)" />
          {i === 0 || i === bars.length - 1 || (i + 1) % 5 === 0 ? (
            <text x={PAD.left + (i + 0.5) * step} y={floor + 12} textAnchor="middle" className="fill-ink font-data" fontSize="11">
              {i + 1}
            </text>
          ) : null}
        </g>
      ))}
      <line x1={PAD.left - 2} x2={W - PAD.right} y1={floor} y2={floor} stroke="var(--ink)" strokeOpacity={0.5} />
      <text x={PAD.left - 5} y={floor - h(top) + 4} textAnchor="end" className="fill-ink-soft font-data" fontSize="11">
        {top.toLocaleString("en-GB")}
      </text>
      <text x={PAD.left - 5} y={floor + 1} textAnchor="end" className="fill-ink-soft font-data" fontSize="11">
        0
      </text>
      {limit ? (
        <g>
          <line x1={PAD.left - 2} x2={W - PAD.right} y1={floor - h(limit.at)} y2={floor - h(limit.at)} stroke="var(--ink)" strokeWidth={1.5} strokeDasharray="5 3" />
          {/* Above the short bars of the first turns, clear of them and of the line. */}
          <text x={PAD.left + 2} y={floor - h(top) * 0.72} className="fill-ink" fontSize="11.5" fontWeight={700}>
            dashed: {limit.name}
          </text>
        </g>
      ) : null}
      <text x={(PAD.left + W - PAD.right) / 2} y={height - 3} textAnchor="middle" className="fill-ink-soft" fontSize="11.5">
        turn
      </text>
    </svg>
  );
}
