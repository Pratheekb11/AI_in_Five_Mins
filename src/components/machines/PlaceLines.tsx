"use client";

/**
 * Share of facts found against the place of the fact in the prompt, one line a
 * test. Places stand at their true distance along the text, so a line can be
 * read as "how far down". Lines differ in dash and in the shape of their dots
 * as well as in colour. Heights run from `from` to 100%, both written at the
 * side.
 */

const W = 306;
const PAD = { left: 42, right: 78, top: 18, bottom: 30 };

export type PlaceLine = { name: string; tone: "blue" | "pink" | "teal"; /** [how far along, 0 to 1; share found] */ points: [number, number][] };
const DASH = { blue: undefined, pink: "5 3", teal: "1.5 3" };

/** Labels at the right, moved apart when two lines end close together. */
function apart(ys: number[], least = 13) {
  const order = ys.map((y, i) => [y, i] as const).sort((a, b) => a[0] - b[0]);
  const out = [...ys];
  for (let k = 1; k < order.length; k++) out[order[k][1]] = Math.max(out[order[k][1]], out[order[k - 1][1]] + least);
  return out;
}

export function PlaceLines({ lines, title, label, from = 0, height = 146 }: { lines: PlaceLine[]; title: string; label: string; from?: number; height?: number }) {
  const floor = height - PAD.bottom;
  const px = (v: number) => PAD.left + v * (W - PAD.left - PAD.right);
  const py = (v: number) => floor - 4 - ((v - from) / (1 - from)) * (floor - PAD.top - 8);
  const names = apart(lines.map((l) => py(l.points[l.points.length - 1][1])));
  return (
    <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[29rem]">
      <text x={0} y={10} className="fill-ink-soft" fontSize="11.5" fontWeight={600}>
        {title}
      </text>
      {[1, (1 + from) / 2, from].map((v) => (
        <g key={v}>
          <line x1={PAD.left - 4} x2={W - PAD.right + 6} y1={py(v)} y2={py(v)} stroke="var(--ink)" strokeOpacity={0.18} />
          <text x={PAD.left - 7} y={py(v) + 4} textAnchor="end" className="fill-ink-soft font-data" fontSize="11">
            {Math.round(100 * v)}%
          </text>
        </g>
      ))}
      {lines.map((l, i) => {
        const colour = `var(--${l.tone})`;
        const end = l.points[l.points.length - 1];
        return (
          <g key={l.name}>
            <path d={l.points.map(([a, b], k) => `${k ? "L" : "M"}${px(a).toFixed(1)},${py(b).toFixed(1)}`).join(" ")} fill="none" stroke={colour} strokeWidth={2.4} strokeLinejoin="round" strokeDasharray={DASH[l.tone]} />
            {l.points.map(([a, b]) =>
              l.tone === "blue" ? (
                <circle key={a} cx={px(a)} cy={py(b)} r={3.4} fill={colour} />
              ) : l.tone === "pink" ? (
                <rect key={a} x={px(a) - 3.1} y={py(b) - 3.1} width={6.2} height={6.2} fill={colour} />
              ) : (
                <path key={a} d={`M${px(a)},${py(b) - 4.2}l4,7.4h-8z`} fill={colour} />
              ),
            )}
            <text x={px(end[0]) + 9} y={names[i] + 4} fontSize="11.5" fontWeight={700} fill={`var(--${l.tone}-text)`}>
              {l.name}
            </text>
          </g>
        );
      })}
      {(["first", "middle", "last"] as const).map((s, i) => (
        <text key={s} x={px(i / 2)} y={floor + 12} textAnchor="middle" className="fill-ink" fontSize="11.5">
          {s}
        </text>
      ))}
      <text x={px(0.5)} y={height - 3} textAnchor="middle" className="fill-ink-soft" fontSize="11.5">
        place in the prompt
      </text>
    </svg>
  );
}
