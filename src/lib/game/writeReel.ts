import type { WriteData } from "./fixTheRun";

/**
 * The frames of the "watch it learn" reel: one healthy run, stopped at each
 * checkpoint where the build recorded what the model wrote.
 */

export type ReelFrame = {
  step: number;
  heldOut: number;
  /** As unsure as choosing between this many characters: e to the loss. */
  among: number;
  /** The new-text curve up to and including this step. */
  points: [number, number][];
  text: string;
};

export function reelFrames(data: WriteData): ReelFrame[] {
  const run = data.runs.find((r) => r.id === data.reel.run);
  if (!run) return [];
  const curve = run.curve.map(([s, , h]) => [s, h] as [number, number]);
  return data.reel.checkpoints.map((c) => ({
    step: c.step,
    heldOut: c.heldOut,
    among: Math.round(Math.exp(c.heldOut)),
    points: curve.filter(([s]) => s <= c.step),
    text: c.text,
  }));
}
