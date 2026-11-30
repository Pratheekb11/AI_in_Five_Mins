import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { WriteData } from "./fixTheRun";
import { reelFrames } from "./writeReel";

const data: WriteData = JSON.parse(
  readFileSync("public/data/write.json", "utf8"),
);

describe("write reel frames", () => {
  const frames = reelFrames(data);
  const run = data.runs.find((r) => r.id === data.reel.run)!;

  it("has one frame per recorded checkpoint, in step order", () => {
    expect(frames.map((f) => f.step)).toEqual(
      data.reel.checkpoints.map((c) => c.step),
    );
  });

  it("draws the curve only as far as the frame's step", () => {
    for (const frame of frames) {
      expect(frame.points.length).toBeGreaterThan(0);
      expect(frame.points.at(-1)![0]).toBe(frame.step);
      expect(frame.points.every(([s]) => s <= frame.step)).toBe(true);
    }
  });

  it("draws the real new-text curve of the reel's run", () => {
    const last = frames.at(-1)!;
    expect(last.points).toEqual(run.curve.map(([s, , h]) => [s, h]));
  });

  it("states uncertainty as a count of characters, e to the loss", () => {
    for (const frame of frames) {
      expect(frame.among).toBe(Math.round(Math.exp(frame.heldOut)));
    }
    expect(frames[0].among).toBe(data.corpus.alphabet.length);
  });

  it("gets less unsure at every checkpoint", () => {
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i].heldOut).toBeLessThan(frames[i - 1].heldOut);
    }
  });

  it("carries the text the model really wrote at that step", () => {
    frames.forEach((frame, i) => {
      expect(frame.text).toBe(data.reel.checkpoints[i].text);
    });
  });
});
