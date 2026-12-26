import { describe, expect, it } from "vitest";
import { comingNext, getLesson, LESSONS, lessonsIn } from "./lessons";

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
  it("lets chapter 5 hand over to chapter 6 like any other lesson", () => {
    expect(comingNext("loss-vs-accuracy")).toBeUndefined();
  });

  it("lets chapter 6 hand over to chapter 7 like any other lesson", () => {
    expect(comingNext("validation")).toBeUndefined();
  });

  it("lets chapter 7 hand over to chapter 8 like any other lesson", () => {
    expect(comingNext("learning-rate")).toBeUndefined();
  });

  it("lets chapter 8 hand over to chapter 9 like any other lesson", () => {
    expect(comingNext("counting-to-neural-net")).toBeUndefined();
  });

  it("lets chapter 9 hand over to chapter 10 like any other lesson", () => {
    expect(comingNext("embeddings-and-context")).toBeUndefined();
  });

  it("lets chapter 10 hand over to chapter 11 like any other lesson", () => {
    expect(comingNext("build-a-tokenizer")).toBeUndefined();
  });

  it("lets chapter 11 hand over to chapter 12 like any other lesson", () => {
    expect(comingNext("attention-and-the-block")).toBeUndefined();
  });

  it("lets chapter 12 hand over to chapter 13 like any other lesson", () => {
    expect(comingNext("how-a-chat-model-is-made")).toBeUndefined();
  });

  it("lets chapter 13 hand over to chapter 14 like any other lesson", () => {
    expect(comingNext("temperature-and-top-p")).toBeUndefined();
  });

  it("lets chapter 14 hand over to chapter 15 like any other lesson", () => {
    expect(comingNext("prompt-retrieve-or-fine-tune")).toBeUndefined();
  });

  it("lets chapter 15 hand over to chapter 16 like any other lesson", () => {
    expect(comingNext("fine-tuning")).toBeUndefined();
  });

  it("announces nothing after chapter 32, the last of the engineer track", () => {
    expect(comingNext("ship-it")).toBeUndefined();
    expect(getLesson("ship-it")?.number).toBe(32);
    expect(getLesson("ship-it")?.track).toBe("engineer");
  });

  it("announces nothing after chapter 31 either, now that chapter 32 is built", () => {
    expect(comingNext("traces")).toBeUndefined();
    expect(getLesson("traces")?.number).toBe(31);
    expect(getLesson("traces")?.track).toBe("engineer");
  });

  it("announces nothing after chapter 30 either, now that chapter 31 is built", () => {
    expect(comingNext("latency")).toBeUndefined();
    expect(getLesson("latency")?.number).toBe(30);
    expect(getLesson("latency")?.track).toBe("engineer");
  });

  it("announces nothing after chapter 29 either, now that chapter 30 is built", () => {
    expect(comingNext("prompt-injection")).toBeUndefined();
    expect(getLesson("prompt-injection")?.number).toBe(29);
    expect(getLesson("prompt-injection")?.track).toBe("engineer");
  });

  it("announces nothing after chapter 28 either, now that chapter 29 is built", () => {
    expect(comingNext("evals")).toBeUndefined();
    expect(getLesson("evals")?.number).toBe(28);
    expect(getLesson("evals")?.track).toBe("engineer");
  });

  it("announces nothing after chapter 27 either, now that chapter 28 is built", () => {
    expect(comingNext("multi-agent")).toBeUndefined();
    expect(getLesson("multi-agent")?.number).toBe(27);
    expect(getLesson("multi-agent")?.track).toBe("engineer");
  });

  it("announces nothing after chapter 26 either, now that chapter 27 is built", () => {
    expect(comingNext("disclosure")).toBeUndefined();
    expect(getLesson("disclosure")?.number).toBe(26);
  });

  it("announces nothing after chapter 25 either, now that chapter 26 is built", () => {
    expect(comingNext("memory")).toBeUndefined();
  });

  it("announces nothing after chapter 24 either, now that chapter 25 is built", () => {
    expect(comingNext("first-agent")).toBeUndefined();
  });

  it("announces nothing after chapter 23 either, now that chapter 24 is built", () => {
    expect(comingNext("agents")).toBeUndefined();
  });

  it("lets chapter 22 hand over to chapter 23 like any other lesson", () => {
    expect(comingNext("tool-calling")).toBeUndefined();
  });

  it("lets chapter 21 hand over to chapter 22 like any other lesson", () => {
    expect(comingNext("retrieval")).toBeUndefined();
  });

  it("lets chapter 20 hand over to chapter 21 like any other lesson", () => {
    expect(comingNext("context-engineering")).toBeUndefined();
  });

  it("lets chapter 19 hand over to chapter 20 like any other lesson", () => {
    expect(comingNext("context-window")).toBeUndefined();
  });

  it("lets chapter 18 hand over to chapter 19 like any other lesson", () => {
    expect(comingNext("fine-tuning-data")).toBeUndefined();
  });

  it("lets chapter 17 hand over to chapter 18 like any other lesson", () => {
    expect(comingNext("quantisation-and-qlora")).toBeUndefined();
  });

  it("lets chapter 16 hand over to chapter 17 like any other lesson", () => {
    expect(comingNext("lora")).toBeUndefined();
  });

  it("lets chapter 4 hand over to chapter 5 like any other lesson", () => {
    expect(comingNext("where-labels-come-from")).toBeUndefined();
  });

  it("lets chapter 3 hand over to chapter 4 like any other lesson", () => {
    expect(comingNext("neurons-and-bends")).toBeUndefined();
  });

  it("lets chapter 2 hand over to chapter 3 like any other lesson", () => {
    expect(comingNext("backpropagation")).toBeUndefined();
  });

  it("lets chapter 1 hand over to chapter 2 like any other lesson", () => {
    expect(comingNext("learn-to-write")).toBeUndefined();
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
