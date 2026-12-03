import type { Bet, WriteData, Words } from "./fixTheRun";

/**
 * The frames of the "watch it learn" reel: one long healthy run, stopped at
 * each checkpoint where the build recorded what the model wrote.
 */

export type ReelFrame = {
  step: number;
  heldOut: number;
  /** The new-text curve up to and including this step. */
  points: [number, number][];
  text: string;
  words: Words;
  /** Its bets on the reel's probe position at this step. */
  bet?: Bet;
};

export function reelFrames(data: WriteData): ReelFrame[] {
  const curve = data.reel.curve.map(([s, , h]) => [s, h] as [number, number]);
  return data.reel.checkpoints.map((c) => ({
    step: c.step,
    heldOut: c.heldOut,
    points: curve.filter(([s]) => s <= c.step),
    text: c.text,
    words: c.words,
    bet: c.probes?.[0],
  }));
}
