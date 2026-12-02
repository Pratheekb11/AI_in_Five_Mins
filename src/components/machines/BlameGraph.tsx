"use client";

import { useId } from "react";
import { backward, fmtBlame, forward, type Graph } from "@/lib/game/blame";

/**
 * A small computation graph, drawn left to right: knobs on the left, the
 * output on the right. Every box shows its value. Once blame is shown, each
 * box also shows its share in pink, arriving from the output backwards.
 */

/** Short enough for a box: "≈ 0" for a hair, never scientific notation. */
export const fmtNum = fmtBlame;

const W = 340;
const BOX_W = 56;
const BOX_H = 44;
const PAD = 8;
const GAP = 8;

export function BlameGraph({
  graph,
  layout,
  labels,
  knobs,
  names = {},
  shown,
  stagger = false,
  mark,
}: {
  graph: Graph;
  layout: Record<string, [number, number]>;
  labels: Record<string, string>;
  knobs: string[];
  /** The letter each leaf is drawn with, when it differs from its id. */
  names?: Record<string, string>;
  /** Node ids whose blame is on display. */
  shown: Set<string>;
  /** Let the blame arrive from the output backwards, on mount. */
  stagger?: boolean;
  /** A knob to ring: the right answer, once revealed. */
  mark?: string;
}) {
  const v = forward(graph);
  const g = backward(graph);
  const rows = graph.nodes.filter((n) => n.op === "leaf").length;
  /* Tall enough that no two boxes in the same column touch: the closest pair
     in a column sets the scale. */
  const ys = Object.values(layout);
  let closest = 1;
  for (const [ax, ay] of ys)
    for (const [bx, by] of ys)
      if (ax === bx && ay !== by) closest = Math.min(closest, Math.abs(ay - by));
  const H = Math.max(150, Math.ceil((BOX_H + GAP) / closest) + BOX_H + PAD * 2);
  const markerId = `blame-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  const pos = (id: string) => {
    const [lx, ly] = layout[id];
    return {
      x: PAD + lx * (W - BOX_W - PAD * 2),
      y: PAD + ly * (H - BOX_H - PAD * 2),
    };
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto max-h-80 w-full" role="img"
      aria-label={`A computation graph with ${rows} inputs and one output.`}>
      <defs>
        <marker id={markerId} viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0,0 L6,3 L0,6 z" fill="currentColor" fillOpacity={0.35} />
        </marker>
      </defs>

      {graph.nodes.flatMap((n) =>
        n.op === "leaf"
          ? []
          : n.inputs.map((input, k) => {
              const a = pos(input);
              const b = pos(n.id);
              const hot = shown.has(n.id);
              return (
                <line
                  key={`${input}-${n.id}-${k}`}
                  x1={a.x + BOX_W}
                  y1={a.y + BOX_H / 2}
                  x2={b.x}
                  y2={b.y + BOX_H / 2 + (n.inputs.length === 2 ? (k === 0 ? -6 : 6) : 0)}
                  stroke={hot ? "var(--pink)" : "currentColor"}
                  strokeOpacity={hot ? 0.7 : 0.3}
                  strokeWidth={hot ? 2 : 1.4}
                  markerEnd={`url(#${markerId})`}
                  style={{ transition: "stroke 0.3s, stroke-opacity 0.3s" }}
                />
              );
            }),
      )}

      {graph.nodes.map((n) => {
        const { x, y } = pos(n.id);
        const isKnob = knobs.includes(n.id);
        const name = n.op === "leaf" ? names[n.id] ?? n.id : labels[n.id] ?? n.op;
        const lx = layout[n.id][0];
        return (
          <g key={n.id}>
            <rect
              x={x}
              y={y}
              width={BOX_W}
              height={BOX_H}
              rx={2}
              fill={isKnob ? "var(--yellow-wash)" : "var(--paper-raised)"}
              stroke={mark === n.id ? "var(--teal)" : "currentColor"}
              strokeOpacity={mark === n.id ? 1 : isKnob ? 0.6 : 0.3}
              strokeWidth={mark === n.id ? 2.5 : 1}
            />
            <text x={x + BOX_W / 2} y={y + 13} textAnchor="middle" fontSize={n.op === "leaf" ? 11 : 13}
              fontWeight={isKnob || n.op !== "leaf" ? 700 : 400}
              fill={n.op === "tanh" ? "var(--blue-text)" : undefined}
              className={n.op === "tanh" ? undefined : isKnob || n.op !== "leaf" ? "fill-ink" : "fill-ink-faint"}>
              {name}
            </text>
            <text x={x + BOX_W / 2} y={y + 26} textAnchor="middle" fontSize="12" className="fill-ink font-data">
              {fmtNum(v[n.id])}
            </text>
            {shown.has(n.id) ? (
              <text
                x={x + BOX_W / 2}
                y={y + 39}
                textAnchor="middle"
                fontSize="11"
                fontWeight={700}
                fill="var(--pink-text)"
                className="font-data"
                style={{
                  animation: "ink-pop 0.35s ease-out both",
                  animationDelay: stagger ? `${(1 - lx) * 1.1}s` : "0s",
                }}
              >
                ← {fmtNum(g[n.id])}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
