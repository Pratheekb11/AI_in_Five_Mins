import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type AdaptData,
  type CondId,
  around,
  askedPasses,
  bandOf,
  bookView,
  clip,
  correctChoice,
  crossTab,
  dontKnowOf,
  foundAt,
  ftHand,
  ftRight,
  gist,
  lastPass,
  luckUpTo,
  madeUp,
  mcnemar,
  millions,
  minutes,
  MISSIONS,
  N,
  newScene,
  nextMission,
  optionsOf,
  paired,
  passOf,
  percent,
  pick,
  pickedRight,
  pointsOf,
  questionOf,
  REEL_Q,
  rightOf,
  runOf,
  secs,
  sentences,
  SHOW_ASK,
  trainedBy,
  wilson,
} from "./teachTheBook";

const data: AdaptData = JSON.parse(readFileSync("public/data/adapt.json", "utf8"));
const v = bookView(data);
const book = readFileSync("data/raw/coyote.txt", "utf8").replace(/\s+/g, " ");
const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
const CONDS = Object.keys(data.runs) as CondId[];
const norm = (t: string) => ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

describe("teach the book: rules", () => {
  it("has four pick missions, each with three options and a right one", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["ask", "rules", "retrieve", "finetune"]);
    MISSIONS.forEach((_, i) => {
      expect(optionsOf(i)).toHaveLength(3);
      expect(new Set(optionsOf(i)).size).toBe(3);
      const c = correctChoice(v, i);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThan(3);
    });
  });

  it("scores a pick once and ignores a second", () => {
    const s = pick(v, newScene(), correctChoice(v, 0));
    expect(pointsOf(s)).toBe(100);
    expect(pickedRight(v, s)).toBe(true);
    expect(pick(v, s, (correctChoice(v, 0) + 1) % 3)).toBe(s);
  });

  it("gives nothing for a wrong pick and still lets the player go on", () => {
    const s = pick(v, newScene(), (correctChoice(v, 0) + 1) % 3);
    expect(pointsOf(s)).toBe(0);
    expect(pickedRight(v, s)).toBe(false);
    expect(nextMission(s).mission).toBe(1);
  });

  it("refuses out-of-range picks and moving on before a pick", () => {
    expect(pick(v, newScene(), 3)).toEqual(newScene());
    expect(pick(v, newScene(), -1)).toEqual(newScene());
    expect(pick(v, newScene(), 1.5)).toEqual(newScene());
    expect(nextMission(newScene())).toEqual(newScene());
  });

  it("finishes after the fourth mission with up to 400 points", () => {
    let s = newScene();
    for (let i = 0; i < 4; i++) s = nextMission(pick(v, s, correctChoice(v, s.mission)));
    expect(s.done).toBe(true);
    expect(pointsOf(s)).toBe(400);
    expect(nextMission(s)).toBe(s);
  });

  it("wording helpers", () => {
    expect(percent(0.488)).toBe("49%");
    expect(percent(0.047)).toBe("4.7%");
    expect(percent(0)).toBe("0%");
    expect(percent(Number.NaN)).toBe("–");
    expect(minutes(2.281)).toBe("2.3 seconds");
    expect(minutes(45)).toBe("45 seconds");
    expect(minutes(2400)).toBe("40 minutes");
    expect(millions(494032768)).toBe("494 million");
    expect(secs(2281)).toBe("2.3 s");
    expect(secs(3.2)).toBe("3 ms");
    expect(clip("one two three four five six", 12)).toBe("one two …");
  });

  it("splits sentences without breaking at an initial or Mr.", () => {
    expect(sentences("In Old Man Coyote by Thornton W. Burgess, he hid. Then he ran!")).toEqual([
      "In Old Man Coyote by Thornton W. Burgess, he hid.",
      "Then he ran!",
    ]);
    expect(sentences("Mr. Brown came. He left.")).toEqual(["Mr. Brown came.", "He left."]);
    expect(gist("In the children's book \"Old Man Coyote\" by Thornton W. Burgess (1916), the hawk was Redtail. More.")).toBe("The hawk was Redtail.");
    expect(gist("A: A dead fish")).toBe("A dead fish");
    expect(gist("It ate bark. More.")).toBe("It ate bark.");
  });

  it("picks the answering sentence out of a passage", () => {
    const a = around("One two three. The hawk was Redtail. Four five.", "The hawk was Redtail.");
    expect(a.quote).toBe("The hawk was Redtail.");
    expect(`${a.pre}${a.quote}${a.post}`).toBe("One two three. The hawk was Redtail. Four five.");
  });

  it("the paired test and the interval", () => {
    expect(mcnemar(0, 0)).toBe(1);
    expect(mcnemar(5, 0)).toBeCloseTo(0.0625);
    expect(mcnemar(6, 0)).toBeCloseTo(0.03125);
    expect(mcnemar(3, 3)).toBe(1);
    expect(luckUpTo()).toBe(5);
    expect(paired([true, true, false], [false, true, true])).toMatchObject({ a: 2, b: 2, onlyA: 1, onlyB: 1, p: 1 });
    const [lo, hi] = wilson(21, 43);
    expect(lo).toBeLessThan(21);
    expect(hi).toBeGreaterThan(21);
  });

  it("each mission's right option follows the data, not a fixed answer", () => {
    const fake = structuredClone(data);
    fake.runs.ask = fake.runs.ask.map((r) => ({ ...r, right: true }));
    expect(correctChoice(bookView(fake), missionOf("ask"))).toBe(0);
    const fake2 = structuredClone(data);
    fake2.runs.ask = fake2.runs.ask.map((r) => ({ ...r, right: false, dontKnow: true }));
    expect(correctChoice(bookView(fake2), missionOf("ask"))).toBe(1);
    const fake3 = structuredClone(data);
    fake3.search = fake3.search.map((s) => ({ ...s, bm25Rank: s.rank ?? 99 }));
    expect(correctChoice(bookView(fake3), missionOf("retrieve"))).toBe(1);
    const fake4 = structuredClone(data);
    fake4.search = fake4.search.map((s) => ({ ...s, bm25Rank: 99 }));
    expect(correctChoice(bookView(fake4), missionOf("retrieve"))).toBe(0);
  });

  it("mission 4's bands are numeric, do not overlap, and cover every count", () => {
    for (let x = 0; x <= 43; x++) expect(bandOf(x)).toBeGreaterThanOrEqual(0);
    expect(optionsOf(missionOf("finetune"))).toEqual(["5 or fewer", "6 to 20", "21 or more"]);
    /* the rule count and the hand count fall in the same band */
    const p = lastPass(data);
    expect(bandOf(ftRight(p, "ask"))).toBe(bandOf(ftHand(p, "ask")));
  });

  it("mission goals do not give their answer away", () => {
    expect(MISSIONS[missionOf("ask")].goal(v)).not.toMatch(/cannot know|does not know/);
    expect(MISSIONS[missionOf("rules")].goal(v)).not.toMatch(/I don.t know/);
  });
});

describe("teach the book: the data says what the copy says", () => {
  it("every question's answering sentence is in the book, and its accepted answer is in the passage that holds it", () => {
    expect(N(data)).toBe(43);
    for (const q of data.questions) {
      expect(book.includes(q.quote.replace(/\s+/g, " ")), q.id).toBe(true);
      const passage = data.passageText[String(data.gold[q.id])];
      expect(passage.replace(/\s+/g, " ").includes(q.quote.replace(/\s+/g, " ")), q.id).toBe(true);
      expect(q.keys.some((k) => norm(passage).includes(norm(k))), q.id).toBe(true);
    }
  });

  it("no accepted answer can be scored by echoing the question or the book's title", () => {
    const title = `${data.book.title} ${data.book.author}`;
    for (const q of data.questions) for (const k of q.keys) expect(norm(`${title} ${q.q}`).includes(norm(k)), `${q.id}: ${k}`).toBe(false);
  });

  it("every way was asked every question, and the scores are recomputed from the first answers", () => {
    const dk = new RegExp(data.dontKnow, "i");
    expect(CONDS).toEqual(["ask", "examples", "retrieve", "retrievePlain", "goldPlain", "retrieveRules", "retrievePlainIdk", "bm25Plain", "whole"]);
    for (const c of CONDS) {
      expect(data.runs[c].map((r) => r.id)).toEqual(data.questions.map((q) => q.id));
      for (const r of data.runs[c]) {
        expect(r.text, `${c} ${r.id}`).not.toMatch(/\n\s*Q:/);
        expect(r.right, `${c} ${r.id}`).toBe(questionOf(data, r.id).keys.some((k) => norm(r.text).includes(norm(k))));
        expect(r.dontKnow, `${c} ${r.id}`).toBe(dk.test(r.text));
        /* the hand check only ever moves an answer named in the audit */
        if (r.hand !== r.right) {
          const list = r.right ? data.audit.scoredRightButWrong : data.audit.scoredWrongButRight;
          expect(list.some((w) => w.way === c && w.id === r.id), `${c} ${r.id}`).toBe(true);
        }
      }
      expect(data.summary[c].right).toBe(rightOf(data, c));
      expect(data.summary[c].dontKnow).toBe(dontKnowOf(data, c));
    }
  });

  it("the hedge regex catches the cold ask's 'does not explicitly state'", () => {
    const dk = new RegExp(data.dontKnow, "i");
    expect(dk.test("The book does not explicitly state what he ate.")).toBe(true);
    expect(dk.test("It is not explicitly mentioned.")).toBe(true);
    expect(dk.test("Redtail the Hawk")).toBe(false);
  });

  it("asked cold: none right, a few hedged, the rest made up", () => {
    expect(rightOf(data, "ask")).toBe(0);
    expect(dontKnowOf(data, "ask")).toBe(4);
    expect(madeUp(data, "ask").length).toBe(39);
    expect(correctChoice(v, missionOf("ask"))).toBe(2);
    expect(data.summary.ask.medianOut).toBe(data.maxNew);
    /* the cold answers shown are wrong, and say something specific */
    for (const id of SHOW_ASK) expect(runOf(data, "ask", id).right, id).toBe(false);
    for (const s of v.shownAsk) expect(s.said.length).toBeGreaterThan(20);
  });

  it("the rules prompt changed the answers' shape, not their facts", () => {
    expect(rightOf(data, "examples")).toBe(0);
    expect(dontKnowOf(data, "examples")).toBe(36);
    expect(data.summary.examples.medianOut).toBeLessThan(data.summary.ask.medianOut / 4);
    expect(madeUp(data, "examples").length).toBe(N(data) - dontKnowOf(data, "examples"));
    expect(correctChoice(v, missionOf("rules"))).toBe(1);
    for (const s of v.shownMadeUp) expect(s.said).not.toMatch(/know/i);
  });

  it("retrieval: the keyword search found clearly more; the right passage gets most right", () => {
    const n = N(data);
    expect(v.recall.embed).toEqual([9, 17, 21, 22, 28]);
    expect(v.recall.bm25).toEqual([25, 30, 34, 40, 42]);
    expect(foundAt(data, data.k)).toBe(21);
    expect(v.foundTest.p).toBeLessThan(0.05);
    expect(correctChoice(v, missionOf("retrieve"))).toBe(2);
    expect(rightOf(data, "retrievePlain")).toBe(21);
    expect(rightOf(data, "bm25Plain")).toBe(28);
    /* the difference in right answers could still be luck */
    expect(v.tests.bm25VsEmbed.p).toBeGreaterThan(0.05);
    expect(rightOf(data, "goldPlain")).toBe(37);
    expect(rightOf(data, "goldPlain")).toBeGreaterThan(rightOf(data, "retrievePlain") + n / 4);
    for (const by of ["embed", "bm25"] as const) {
      const t = crossTab(data, by === "embed" ? "retrievePlain" : "bm25Plain", by);
      expect(t.foundRight + t.foundWrong).toBe(foundAt(data, data.k, by));
      expect(t.foundRight + t.missedRight).toBe(rightOf(data, by === "embed" ? "retrievePlain" : "bm25Plain"));
    }
    for (const r of [v.recall.embed, v.recall.bm25]) expect([...r].sort((a, b) => a - b)).toEqual(r);
  });

  it("rules and examples on retrieval: the examples did the damage", () => {
    expect(rightOf(data, "retrieve")).toBe(8);
    expect(dontKnowOf(data, "retrieve")).toBe(29);
    expect(rightOf(data, "retrieveRules")).toBe(20);
    expect(rightOf(data, "retrievePlainIdk")).toBe(15);
    expect(dontKnowOf(data, "retrievePlainIdk")).toBe(13);
    expect(v.tests.rulesExVsPlain.p).toBeLessThan(0.05);
    expect(v.tests.rulesVsPlain.p).toBeGreaterThan(0.05);
    /* the retrieval prompts share the passages */
    expect(Math.abs(data.summary.retrieveRules.medianIn - data.summary.retrievePlain.medianIn)).toBeLessThan(100);
  });

  it("the whole book fits, was read once and reused, and the reuse gave the same answer", () => {
    expect(data.book.tokens).toBeLessThan(data.contextLimit);
    expect(data.summary.whole.medianIn).toBeGreaterThan(data.book.tokens);
    expect(data.whole.prefixTokens).toBeLessThan(data.summary.whole.medianIn);
    expect(data.whole.recheck.same).toBe(true);
    expect(data.whole.prefillMs).toBeGreaterThan(10 * data.summary.whole.medianMs);
    expect(rightOf(data, "whole")).toBe(15);
    expect(v.tests.wholeVsBm25.p).toBeLessThan(0.05);
  });

  it("the reel's question: the passage it shades holds the answer, and each answer shown is the model's", () => {
    expect(REEL_Q).toBe("hawk");
    expect(v.reel.passage.quote).toBe(questionOf(data, REEL_Q).quote);
    expect(v.reel.right.retrieve).toBe(true);
    expect(v.reel.right.ask).toBe(false);
    expect(runOf(data, "retrievePlain", REEL_Q).text).toContain(v.reel.said.retrieve.replace(" …", ""));
  });

  it("retrieval cost: a longer prompt, a short answer, the index in seconds", () => {
    expect(data.summary.retrievePlain.medianIn).toBeGreaterThan(5 * data.summary.ask.medianIn);
    expect(data.indexMs).toBeLessThan(10_000);
  });

  it("fine-tuning: asked before tuning and after each pass in evalAt, every weight trained", () => {
    const f = data.finetune;
    expect(f.epochs.map((e) => e.epoch)).toEqual(Array.from({ length: f.passes + 1 }, (_, i) => i));
    expect(askedPasses(data).map((p) => p.epoch)).toEqual(f.evalAt);
    for (const p of askedPasses(data)) {
      expect(p.ask!.map((a) => a.id)).toEqual(data.questions.map((q) => q.id));
      expect(p.examples!.map((a) => a.id)).toEqual(data.questions.map((q) => q.id));
    }
    expect(f.params).toBeGreaterThan(4e8);
    expect(passOf(data, 0).trainSeconds).toBe(0);
    expect(trainedBy(data, lastPass(data).epoch)).toBeGreaterThan((60 * data.indexMs) / 1000);
    const losses = f.epochs.filter((e) => e.loss !== null).map((e) => e.loss!);
    expect(losses.at(-1)!).toBeLessThan(losses[0]);
  });

  it("untuned, the PyTorch model scores like the ONNX build on the same prompts", () => {
    const p0 = passOf(data, 0);
    expect(ftRight(p0, "ask")).toBe(rightOf(data, "ask"));
    expect(ftRight(p0, "examples")).toBe(rightOf(data, "examples"));
  });

  it("fine-tuning stayed far below retrieval, and it said 'I don't know' more after training", () => {
    for (const p of v.ft.asked) expect(p.rule).toBeLessThan(rightOf(data, "retrievePlain") - luckUpTo());
    expect(v.ft.asked.at(-1)!.dontKnow).toBeGreaterThan(v.ft.asked[0].dontKnow);
    expect(correctChoice(v, missionOf("finetune"))).toBe(0);
  });

  it("the hand count of 'did not know' only drops matches the audit names", () => {
    for (const p of askedPasses(data))
      for (const prompt of ["ask", "examples"] as const)
        for (const a of p[prompt]!) {
          if (a.dontKnowHand) expect(a.dontKnow).toBe(true);
          if (a.dontKnow && !a.dontKnowHand)
            expect(data.audit.dontKnowFalseMatch.some((w) => w.way === `finetune-${prompt}` && w.pass === p.epoch && w.id === a.id)).toBe(true);
        }
    expect(v.ft.asked.at(-1)!.dontKnowHand).toBe(14);
    expect(v.ft.asked[0].dontKnowHand).toBe(4);
  });

  it("the view the client gets is small", () => {
    expect(JSON.stringify(v).length).toBeLessThan(12_000);
  });
});
