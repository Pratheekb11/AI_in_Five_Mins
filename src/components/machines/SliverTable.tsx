"use client";

/**
 * One table of weights and the change laid over it, drawn as a grid of marks:
 * how far a number is from zero is the mark's size, above zero is filled,
 * below zero is hollow, so nothing rests on colour. The change is not stored
 * cell by cell: its columns stand on the left and its rows along the top, and
 * a cell is its column number times its row number, summed over the pairs.
 */

export type Layer = "frozen" | "change" | "sum";

const CELL = 6.9;
const GAP = 0.9;
const LEFT = 34;
const TOP = 30;

const near = (x: number, biggest: number) => Math.min(1, Math.sqrt(Math.abs(x) / biggest));

type Tone = "ink" | "blue" | "pink";
/* There are close to a thousand marks, so what they share sits on the group around them and each carries only its place and size. */
const MARKS = "[&>rect]:[transform-box:fill-box] [&>rect]:[transform-origin:center] [&>rect]:[transition:scale_700ms_ease]";
const HOLLOW = "fill-paper-raised [stroke-width:1.5]";
const tint = (tone: Tone) => ({ fill: `var(--${tone})`, stroke: `var(--${tone})`, strokeWidth: 0.4, className: MARKS });

function Mark({ x, y, v, big }: { x: number; y: number; v: number; big: number }) {
  return <rect x={+x.toFixed(1)} y={+y.toFixed(1)} width={CELL - GAP} height={CELL - GAP} style={{ scale: near(v, big).toFixed(2) }} className={v < 0 ? HOLLOW : undefined} />;
}

export function SliverTable({
  frozen,
  cols,
  rows,
  pairs,
  layer,
  locked,
  label,
}: {
  /** The model's own weights: [neuron][letter]. */
  frozen: number[][];
  /** Each pair's column (one number a neuron) and row (one number a letter). */
  cols: number[][];
  rows: number[][];
  /** How many pairs are switched on. */
  pairs: number;
  layer: Layer;
  locked: boolean;
  label: string;
}) {
  const n = frozen.length;
  const m = frozen[0].length;
  const W = LEFT + m * CELL + 2;
  const H = TOP + n * CELL + 2;
  const change = frozen.map((r, i) => r.map((_, j) => cols.slice(0, pairs).reduce((s, c, q) => s + c[i] * rows[q][j], 0)));
  const most = (t: number[][]) => Math.max(...t.flat().map(Math.abs));
  /* The change is drawn on its own scale, or it would hardly show beside the weights. */
  const bigChange = most(frozen.map((r, i) => r.map((_, j) => cols.reduce((s, c, q) => s + c[i] * rows[q][j], 0))));
  const bigFrozen = most(frozen);
  const pairTone = (q: number): Tone => (q === 0 ? "blue" : "pink");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[30rem]">
      <rect x={LEFT - 2} y={TOP - 2} width={m * CELL + 3} height={n * CELL + 3} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeDasharray={locked && layer === "change" ? "3 3" : undefined} />
      {/* the frozen weights: always there, faint once they are locked */}
      <g {...tint("ink")} opacity={layer === "frozen" ? (locked ? 0.35 : 1) : layer === "sum" ? 0.9 : 0.08} style={{ transition: "opacity 600ms" }}>
        {frozen.map((r, i) =>
          r.map((v, j) => <Mark key={`${i}-${j}`} x={LEFT + j * CELL} y={TOP + i * CELL} v={layer === "sum" ? v + change[i][j] : v} big={bigFrozen} />),
        )}
      </g>
      {/* the change, worked out from its columns and rows */}
      <g {...tint("blue")} opacity={layer === "change" ? 1 : 0} style={{ transition: "opacity 600ms" }}>
        {change.map((r, i) => r.map((v, j) => <Mark key={`${i}-${j}`} x={LEFT + j * CELL} y={TOP + i * CELL} v={v} big={bigChange} />))}
      </g>
      {[0, 1].map((q) => (
        <g key={q} {...tint(pairTone(q))} opacity={q < pairs ? 1 : 0} style={{ transition: "opacity 600ms" }}>
          {cols[q].map((v, i) => (
            <Mark key={`c${i}`} x={LEFT - 14 - q * 10} y={TOP + i * CELL} v={v} big={most([cols[q]])} />
          ))}
          {rows[q].map((v, j) => (
            <Mark key={`r${j}`} x={LEFT + j * CELL} y={TOP - 13 - q * 10} v={v} big={most([rows[q]])} />
          ))}
        </g>
      ))}
    </svg>
  );
}
