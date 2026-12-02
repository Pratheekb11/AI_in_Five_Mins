"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { lessonsIn, type Track, TRACKS } from "@/lib/lessons";

/**
 * A track's front door on the home page: always reachable, never locked
 * behind finishing another track. Counts and minutes come from lessons.ts,
 * so a newly released chapter shows up without touching this.
 */

const ICONS: Partial<Record<Track, ReactNode>> = {
  ml: <path d="M2 13 L2 3 M2 13 L14 13 M4.5 10 L7 6.5 L9.5 8.5 L13 3.5" />,
  engineer: <path d="M5 4 L1.5 8 L5 12 M11 4 L14.5 8 L11 12 M9.5 2.5 L6.5 13.5" />,
};

export function PathTeaser({ track, line }: { track: Track; line: string }) {
  const lessons = lessonsIn(track).filter((l) => l.status === "ready");
  const minutes = lessons.reduce((n, l) => n + l.minutes, 0);
  if (!lessons.length) return null;

  return (
    <Link href={`/lessons/${lessons[0].slug}`} className="plate misreg flex items-center gap-4 p-5">
      <span
        className="bg-teal-wash text-teal-text flex size-10 shrink-0 items-center justify-center rounded-full"
        aria-hidden="true"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {ICONS[track]}
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-display font-bold">{TRACKS[track].title}</p>
        <p className="text-ink-soft text-sm">
          {lessons.length} {track === "engineer" ? "chapters" : "modules"}, about {minutes} minutes. {line}
        </p>
      </div>
      <span className="label text-ink-faint shrink-0">Start →</span>
    </Link>
  );
}
