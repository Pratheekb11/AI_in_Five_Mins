import { describe, expect, it } from "vitest";
import { comingNext, LESSONS, lessonsIn } from "./lessons";

describe("habits", () => {
  const chapters = LESSONS.filter((l) => l.track === "chapter");

  it("every chapter ends with something to do differently", () => {
    expect(chapters).toHaveLength(6);
    for (const lesson of chapters) {
      expect(lesson.habit, lesson.slug).toBeDefined();
    }
  });

  it("the suggested prompt is a different request from the one it replaces", () => {
    for (const lesson of chapters) {
      const habit = lesson.habit!;
      expect(habit.try.length, lesson.slug).toBeGreaterThan(
        habit.instead.length,
      );
      expect(habit.try).not.toBe(habit.instead);
    }
  });
});

describe("coming next", () => {
  it("points the last built engineer chapter at the chapter being built", () => {
    const soon = comingNext("learn-to-write");
    expect(soon?.number).toBe(2);
    expect(soon?.title).toMatch(/backprop/i);
  });

  it("says nothing for tracks without a chapter on the way", () => {
    expect(comingNext("what-an-llm-is")).toBeUndefined();
    expect(comingNext("more-data-or-better-model")).toBeUndefined();
  });

  it("says nothing for a lesson that is not the last built one in its track", () => {
    const built = lessonsIn("engineer").filter((l) => l.status === "ready");
    for (const lesson of built.slice(0, -1)) {
      expect(comingNext(lesson.slug)).toBeUndefined();
    }
  });
});
