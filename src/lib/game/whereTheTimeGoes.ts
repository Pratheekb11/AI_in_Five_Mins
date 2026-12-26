/**
 * Where the Time Goes: chapter 30's game and its numbers. One model on one computer's processor:
 * time to read prompts of 250 to 4,000 tokens, time to write 1 to 256 tokens, and time to the first
 * new token with and without reusing the work on a 2,000-token start (data/scripts/latency.py,
 * gathered by data/scripts/build-latency.mjs). Medians of 5 tries (one try per question for reuse); the direction, not the ratios, carries over.
 */

type Timing = { median: number; min: number; max: number };
export type LatencyData = {
  model: string;
  read: (Timing & { tokens: number })[];
  /** not planned: reading timed again scoring only the last position, as generate does */
  lean: { read: { tokens: number; median: number }[]; cold: number; warm: number };
  write: (Timing & { new: number })[];
  cache: { start: number; build: number; cold: number; warm: number; same: number; n: number; q: number; rows: { cold: number; warm: number }[]; parts: number[] };
};

export type LatencyView = {
  read: { tokens: number; seconds: number }[];
  write: { tokens: number; seconds: number }[];
  /** reading 4,000 tokens against reading 250 */
  readRatio: number;
  /** seconds per written token (from 64 to 256 new tokens) against seconds per read token (at 500) */
  perWrite: number;
  perRead: number;
  cache: LatencyData["cache"];
};

export function latencyView(d: LatencyData): LatencyView {
  const r = (n: number) => d.read.find((x) => x.tokens === n)!.median;
  const w = (n: number) => d.write.find((x) => x.new === n)!.median;
  return {
    read: d.read.map((x) => ({ tokens: x.tokens, seconds: x.median })),
    write: d.write.map((x) => ({ tokens: x.new, seconds: x.median })),
    readRatio: r(4000) / r(250),
    perWrite: (w(256) - w(64)) / 192,
    perRead: r(500) / 500,
    cache: d.cache,
  };
}

export type Mission = { id: "read" | "write" | "cache" | "same"; goal: (v: LatencyView) => string; options: string[]; rule: string };
export const MISSIONS: Mission[] = [
  {
    id: "read",
    goal: () => "Before it writes a word, a model reads the whole prompt. On this computer, how much longer did reading 4,000 tokens take than reading 250 (16 times as many)?",
    options: ["Under 8 times as long", "8 to 24 times as long", "Over 24 times as long"],
    rule: "Reading time grows with the prompt. Long prompts are paid for in waiting as well as money.",
  },
  {
    id: "write",
    goal: () => "Then it writes, one token at a time, each needing a pass through the whole model. One written token, against one token of the prompt read: how much longer?",
    options: ["Tens of times longer", "About the same", "Hundreds of times longer or more"],
    rule: "Reading is done in one big batch; writing is one token at a time. Short answers are fast answers.",
  },
  {
    id: "cache",
    goal: (v) => `Many requests share the same start: instructions and a ${v.cache.start.toLocaleString("en-GB")}-token document, then a short question. Keep the work done on that start and reuse it. Time to the first new token, reusing it, against reading everything again?`,
    options: ["Half or more", "About a fifth", "Under a tenth"],
    rule: "Put what does not change first and what does last, so the start can be reused. Providers sell this as prompt caching.",
  },
  {
    id: "same",
    goal: (v) => `Last: are the answers the same both ways, token for token? Of ${v.cache.n} questions, each answered with 16 new tokens with and without the reused start:`,
    options: ["Few or none", "Most of them", "All of them"],
    rule: "In exact arithmetic the two ways do the same sums. The model runs on rounded 16-bit numbers, and the same sums in a different order can round differently, which is the likely reason a word changed. Check that your answers still pass your tests.",
  },
];
export const optionsOf = (i: number) => MISSIONS[i].options;

/** Which option the measurements make right. */
export function correctChoice(v: LatencyView, i: number): number {
  const opts = optionsOf(i);
  switch (MISSIONS[i].id) {
    case "read":
      return opts.indexOf(v.readRatio < 8 ? "Under 8 times as long" : v.readRatio <= 24 ? "8 to 24 times as long" : "Over 24 times as long");
    case "write": {
      const r = v.perWrite / v.perRead;
      return opts.indexOf(r < 5 ? "About the same" : r < 100 ? "Tens of times longer" : "Hundreds of times longer or more");
    }
    case "cache": {
      const r = v.cache.warm / v.cache.cold;
      return opts.indexOf(r < 0.1 ? "Under a tenth" : r < 0.35 ? "About a fifth" : "Half or more");
    }
    case "same": {
      const r = v.cache.same / v.cache.n;
      return opts.indexOf(r === 1 ? "All of them" : r >= 0.5 ? "Most of them" : "Few or none");
    }
  }
}

export type TimeScene = { mission: number; picked: number | null; right: number; done: boolean };
export const newScene = (): TimeScene => ({ mission: 0, picked: null, right: 0, done: false });
export function pick(v: LatencyView, s: TimeScene, i: number): TimeScene {
  if (s.done || s.picked !== null || i < 0 || i >= optionsOf(s.mission).length) return s;
  return { ...s, picked: i, right: s.right + (i === correctChoice(v, s.mission) ? 1 : 0) };
}
export const pickedRight = (v: LatencyView, s: TimeScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);
export function nextMission(s: TimeScene): TimeScene {
  if (s.picked === null || s.done) return s;
  return s.mission + 1 >= MISSIONS.length ? { ...s, done: true } : { ...s, mission: s.mission + 1, picked: null };
}
export const pointsOf = (s: TimeScene) => 100 * s.right;
