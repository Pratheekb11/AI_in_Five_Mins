import { describe, expect, it } from "vitest";
import { NIMO_LINES, pickNimoLine, WORKING_LINES } from "./nimoReactions";

describe("pickNimoLine", () => {
  it("uses a game's own lines where it gives them", () => {
    for (const seed of [0, 0.5, 0.99]) expect(WORKING_LINES.fooled).toContain(pickNimoLine("fooled", seed, WORKING_LINES));
  });

  it("falls back to the default lines for anything the game leaves out", () => {
    expect(NIMO_LINES.streak).toContain(pickNimoLine("streak", 0.3, WORKING_LINES));
    expect(NIMO_LINES.fooled).toContain(pickNimoLine("fooled", 0.3));
  });

  it("never mentions a model in the working voice", () => {
    for (const lines of Object.values(WORKING_LINES)) for (const l of lines ?? []) expect(l).not.toMatch(/model|confident|fluent/i);
  });
});
