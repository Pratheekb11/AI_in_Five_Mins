import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { WriteData } from "./fixTheRun";
import { reelFrames } from "./writeReel";

const data: WriteData = JSON.parse(
  readFileSync("public/data/write.json", "utf8"),
);

describe("write reel frames", () => {
  const frames = reelFrames(data);

  it("has one frame per recorded checkpoint, in step order", () => {
    expect(frames.map((f) => f.step)).toEqual(
      data.reel.checkpoints.map((c) => c.step),
    );
  });

  it("draws the curve only as far as the frame's step", () => {
    for (const frame of frames) {
      expect(frame.points.at(-1)![0]).toBe(frame.step);
      expect(frame.points.every(([s]) => s <= frame.step)).toBe(true);
    }
  });

  it("draws the reel run's real new-text curve", () => {
    expect(frames.at(-1)!.points).toEqual(
      data.reel.curve.map(([s, , h]) => [s, h]),
    );
  });

  it("headlines real words: none untrained, more at every checkpoint, most at the end", () => {
    const share = frames.map((f) => f.words.real / f.words.total);
    expect(frames[0].words.real).toBe(0);
    for (let i = 1; i < share.length; i++) expect(share[i]).toBeGreaterThan(share[i - 1]);
    expect(share.at(-1)!).toBeGreaterThan(0.5);
  });

  it("gets less unsure at every checkpoint", () => {
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i].heldOut).toBeLessThan(frames[i - 1].heldOut);
    }
  });

  it("carries the text and the real-word count the build measured", () => {
    frames.forEach((frame, i) => {
      expect(frame.text).toBe(data.reel.checkpoints[i].text);
      expect(frame.words).toEqual(data.reel.checkpoints[i].words);
    });
  });

  it("shows its real bets on one next letter: even before training, big on the truth after", () => {
    const probe = data.reel.probe!;
    expect(probe.seen).toHaveLength(data.model.context);
    expect(probe.next).toBe("e");
    const first = frames[0].bet!;
    const last = frames.at(-1)!.bet!;
    /* Untrained, every character gets about the same bet: one in the alphabet. */
    expect(first.truth).toBeCloseTo(1 / data.corpus.alphabet.length, 2);
    expect(last.truth).toBeGreaterThan(0.5);
    expect(last.top[0][0]).toBe(probe.next);
    for (const f of frames) expect(f.bet!.top.length).toBe(5);
  });
});
