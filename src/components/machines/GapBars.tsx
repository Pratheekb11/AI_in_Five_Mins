"use client";

import { useReducedMotion } from "motion/react";

/**
 * How far behind the unrounded model a rounded one is, before tuning and
 * after. One pair of bars a base, hollow before and solid after, each with its
 * number; the thin line on a bar is a 95% interval. To scale from zero.
 */

const W = 306;
const LEFT = 74;
const RIGHT = 50;
const BAR = 15;

export type GapPair = { name: string; before: number; after: { mean: number; lo: number; hi: number } };

export function GapBars({ pairs, title, label }: { pairs: GapPair[]; title: string; label: string }) {
  const still = useReducedMotion();
  const all = pairs.flatMap((p) => [p.before, p.after.hi, p.after.lo, 0]);
  const [lo, hi] = [Math.min(...all), Math.max(...all)];
  const px = (v: number) => LEFT + ((v - lo) / (hi - lo)) * (W - LEFT - RIGHT);
  const H = 20 + pairs.length * 46;
  const show = (v: number) => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(2)}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[27rem]">
      <text x={0} y={10} className="fill-ink-faint" fontSize="11.5" fontWeight={600}>
        {title}
      </text>
      {pairs.map((p, i) => {
        const y = 20 + i * 46;
        const after = Math.abs(px(p.after.mean) - px(0));
        return (
          <g key={p.name}>
            <text x={0} y={y + 21} className="fill-ink" fontSize="12" fontWeight={700}>
              {p.name}
            </text>
            <rect x={px(0)} y={y} width={px(p.before) - px(0)} height={BAR} fill="var(--paper-raised)" stroke="var(--blue)" strokeWidth={1.6} strokeDasharray="4 2" />
            <text x={px(p.before) + 6} y={y + 12} fontSize="11.5" fontWeight={600} className="fill-ink font-data">
              {show(p.before)}
            </text>
            <rect x={Math.min(px(0), px(p.after.mean))} y={y + BAR + 4} width={after} height={BAR} fill="var(--blue)" className={still ? undefined : "origin-left"} />
            <line x1={px(p.after.lo)} x2={px(p.after.hi)} y1={y + BAR * 1.5 + 4} y2={y + BAR * 1.5 + 4} stroke="var(--ink)" strokeWidth={1.4} />
            {[p.after.lo, p.after.hi].map((v) => (
              <line key={v} x1={px(v)} x2={px(v)} y1={y + BAR + 8} y2={y + 2 * BAR} stroke="var(--ink)" strokeWidth={1.4} />
            ))}
            <text x={px(Math.max(p.after.hi, p.after.mean)) + 6} y={y + BAR + 16} fontSize="11.5" fontWeight={800} fill="var(--blue-text)" className="font-data">
              {show(p.after.mean)}
            </text>
          </g>
        );
      })}
      <line x1={px(0)} x2={px(0)} y1={16} y2={H - 4} stroke="currentColor" strokeOpacity={0.6} />
    </svg>
  );
}
