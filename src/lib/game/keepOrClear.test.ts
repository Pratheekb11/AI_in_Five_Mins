import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import { getLesson } from "@/lib/lessons";
import {
  against,
  type Check,
  chatGap,
  type ContextData,
  correctChoice,
  hits,
  keepView,
  KINDS,
  type Marks,
  mcnemar,
  MISSIONS,
  newScene,
  nextMission,
  ofKind,
  OLD,
  oldRight,
  oldThere,
  optionsOf,
  paired,
  pick,
  pickedRight,
  pointsOf,
  signFlip,
  versions,
  type Way,
  wayGap,
  whereLost,
  wide,
} from "./keepOrClear";

/* Only the shipped data is read here. What needs the raw runs is checked in the build script. */
const d: ContextData = JSON.parse(readFileSync("public/data/context-engineering.json", "utf8"));
const v = keepView(d);
const A = KINDS.length;
const a = d.main.answers;
const t = d.main.texts;
const gap = (x: Marks, y: Marks) => chatGap(x, y, A);

describe("keep or clear: rules", () => {
  it("has four missions, each with three options and one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["keep", "examples", "clear", "order"]);
    MISSIONS.forEach((_, i) => {
      expect(new Set(optionsOf(i)).size).toBe(3);
      expect([0, 1, 2]).toContain(correctChoice(v, i));
    });
  });

  it("scores a pick once, ignores a second, and lets a wrong pick go on", () => {
    const right = correctChoice(v, 0);
    let s = pick(v, newScene(), right);
    expect(pickedRight(v, s)).toBe(true);
    expect(pick(v, s, (right + 1) % 3)).toBe(s);
    s = nextMission(s);
    expect([s.mission, s.picked, pointsOf(s)]).toEqual([1, null, 100]);
    s = pick(v, s, (correctChoice(v, 1) + 1) % 3);
    expect(pickedRight(v, s)).toBe(false);
    expect(pointsOf(s)).toBe(100);
  });

  it("refuses out-of-range picks and moving on before a pick", () => {
    const s = newScene();
    expect(pick(v, s, 3)).toBe(s);
    expect(pick(v, s, -1)).toBe(s);
    expect(nextMission(s)).toBe(s);
  });

  it("finishes after the fourth mission with up to 400 points", () => {
    let s = newScene();
    for (let i = 0; i < MISSIONS.length; i++) s = nextMission(pick(v, s, correctChoice(v, i)));
    expect(s.done).toBe(true);
    expect(pointsOf(s)).toBe(400);
  });

  it("the right options follow the data, and where two settings part there is none", () => {
    const g = v.clear.gaps[0];
    expect(correctChoice({ ...v, ahead: { ...v.ahead, plain: [true, false] } }, 0)).toBe(-1);
    const up = { ...v.inbox.gaps[0], mean: 0.2, real: true };
    expect(correctChoice({ ...v, inbox: { ...v.inbox, gaps: [up, up] } }, 1)).toBe(0);
    expect(correctChoice({ ...v, inbox: { ...v.inbox, gaps: [up, { ...up, real: false }] } }, 1)).toBe(-1);
    const luck = { ...g, real: false };
    expect(correctChoice({ ...v, clear: { ...v.clear, gaps: [luck, luck] } }, 2)).toBe(1);
    expect(correctChoice({ ...v, clear: { ...v.clear, gaps: [g, luck] } }, 2)).toBe(-1);
    expect(correctChoice({ ...v, order: { ...v.order, below: [true, false] } }, 3)).toBe(-1);
  });

  it("the right option moves about: never twice running in one place, and every place is right once", () => {
    const at = MISSIONS.map((_, i) => correctChoice(v, i));
    expect(new Set(at).size).toBe(3);
    at.slice(1).forEach((x, i) => expect(x).not.toBe(at[i]));
  });

  it("the right option is never much longer than the others", () => {
    MISSIONS.forEach((_, i) => {
      const o = optionsOf(i);
      const right = correctChoice(v, i);
      const longest = Math.max(...o.filter((_, j) => j !== right).map((x) => x.length));
      expect(o[right].length).toBeLessThanOrEqual(longest * 1.25);
    });
  });
});

describe("keep or clear: the sums", () => {
  it("intervals: zero for equal arms, the other way round with the arms, and clear only when interval and test agree", () => {
    expect(gap(a.words, a.words)).toMatchObject({ mean: 0, lo: 0, hi: 0, p: 1, real: false });
    expect(gap(a.words, a.named).lo).toBeCloseTo(-gap(a.named, a.words).hi, 10);
    /* Student's t by hand: sixteen differences with mean 1 and standard deviation 1.0328 (eight 0, eight 2). */
    const d16 = Array.from({ length: 16 }, (_, i) => (i % 2 ? 2 : 0));
    expect(paired(d16, 5).lo).toBeCloseTo((1 - (2.131 * Math.sqrt(16 / 15)) / 4) / 5, 10);
    /* Eight 2s: only all one way or all the other is as far out. */
    expect(signFlip(d16)).toBeCloseTo(2 / 256, 10);
    expect(signFlip([1, 1, 1, -1])).toBeCloseTo(10 / 16, 10);
    expect(mcnemar(11, 3)).toBeCloseTo(0.0574, 4);
    expect(mcnemar(0, 0)).toBe(1);
    expect(() => paired([1, 2], 5)).toThrow();
  });

  it("every method has the same chats, messages and questions", () => {
    for (const [c, ms] of [[d.main, 6], [d.penalty, 6]] as [Check, number][]) {
      expect(Object.keys(c.answers).length).toBe(ms);
      for (const x of Object.values(c.answers)) expect(x!.marks.length).toBe(c.n * A);
    }
    for (const x of Object.values(d.big.answers)) expect(x!.marks.length).toBe(d.big.n * A);
    for (const x of Object.values(d.again.answers)) expect(x!.marks.length).toBe(d.again.n * A);
    for (const x of Object.values(t)) expect(x.marks.length).toBe(d.main.n * OLD);
    for (const x of [d.inbox.main, d.inbox.penalty, d.inbox.big]) expect(Object.values(x.arms).map((y) => y.marks.length)).toEqual(Array(10).fill(80));
    for (const arms of [d.clutter.arms, d.second.clutter.arms, ...[d.order, d.second.order, d.second.noExample].flatMap((o) => [o.right, o.form])]) for (const x of Object.values(arms)) expect(x.marks.length).toBe(60);
  });
});

describe("keep or clear: what the page claims", () => {
  const ahead = (x: { mean: number; real: boolean }) => x.real && x.mean > 0;
  it("the user's words are clearly ahead of both summaries and the last exchanges in every setting, and of notes only without the penalty", () => {
    for (const m of ["last", "plain", "named", "notes"] as const) expect(ahead(gap(a.words, a[m])), m).toBe(true);
    for (const [c, rivals] of [[d.penalty.answers, ["last", "plain", "named"]], [d.big.answers, ["last", "named"]], [d.again.answers, ["named"]]] as const)
      for (const r of rivals) expect(ahead(gap(c.words!, (c as Record<string, Marks>)[r])), r).toBe(true);
    expect(gap(d.penalty.answers.words!, d.penalty.answers.notes!).real).toBe(false);
    expect(ahead(gap(a.named, a.last))).toBe(true);
  });

  it("the whole chat against the user's words could be luck, asked either way; most of its misses are 'not said'", () => {
    expect(gap(a.whole, a.words).real).toBe(false);
    expect(gap(d.again.answers.whole!, d.again.answers.words!).real).toBe(false);
    expect([...a.whole.marks].filter((m, i) => i % A < OLD && m === "n").length).toBeGreaterThan(0.8 * (d.main.n * OLD - oldRight(a.whole)));
  });

  it("naming what to keep points the same way three times, never beyond doubt; notes against it could be luck", () => {
    for (const x of [t, d.penalty.texts, d.big.texts]) {
      const g = chatGap(x.named!, x.plain!, OLD);
      expect(g.mean).toBeGreaterThan(0);
      expect(g.real).toBe(false);
    }
    for (const x of [a, d.penalty.answers]) expect(gap(x.named!, x.plain!).real).toBe(false);
    for (const x of [a, d.penalty.answers]) expect(gap(x.notes!, x.named!).real).toBe(false);
    expect(chatGap(t.notes!, t.named!, OLD).real).toBe(false);
    expect(ahead(chatGap(t.words, t.notes!, OLD))).toBe(true);
    expect(oldThere(t.named!) * 2).toBeLessThan(d.main.n * OLD);
  });

  it("the stricter marks after the review took nothing from the user's words", () => {
    for (const c of [a, d.penalty.answers, d.big.answers, d.again.answers]) expect(c.words!.marks).toBe(c.words!.ruled);
  });

  it("the user's words lose every choice and nothing else, and most losses of a summary are in the writing", () => {
    expect(ofKind(a.words, A, "choice")).toBe(0);
    expect(oldThere(t.words)).toBe(d.main.n * 4);
    for (const m of ["plain", "named", "notes"] as const) {
      const w = whereLost(t[m]!, a[m]);
      expect(d.main.n * OLD - oldThere(t[m]!), m).toBeGreaterThan(w.missed);
    }
  });

  it("rules and examples both help clearly, and between them nothing is clear, on either model", () => {
    for (const box of [d.inbox.main, d.inbox.big]) {
      for (const w of ["rules", "examples", "both"] as Way[]) expect(ahead(wayGap(box, w, "bare")), w).toBe(true);
      expect(wayGap(box, "examples", "rules").real).toBe(false);
    }
    const box = d.inbox.main;
    expect(d.inbox.penalty.arms).toEqual(box.arms);
    for (const i of [1, 2, 3]) expect(against(box.arms[`examples${i}`]!, box.arms[`rules${i}`]!).real, String(i)).toBe(false);
    expect(wayGap(box, "both", "rules").real).toBe(false);
    expect(ahead(wayGap(box, "both", "examples"))).toBe(true);
    const counts = versions(box, "both").map(hits);
    expect(Math.max(...counts) - Math.min(...counts)).toBeGreaterThan(Math.abs(hits(box.arms.rules1!) - hits(box.arms.examples1!)));
  });

  it("clutter that nearly fits costs answers at both settings; about something else it leans that way and could be luck", () => {
    for (const { arms, leak } of [d.clutter, d.second.clutter]) {
      expect(ahead(against(arms.cleared, arms.near))).toBe(true);
      expect(hits(arms.cleared)).toBeGreaterThan(hits(arms.else));
      expect(against(arms.cleared, arms.else).real).toBe(false);
      expect(against(arms.else, arms.near).real).toBe(false);
      expect(leak).toBe(0);
    }
    for (const x of [d.clutter.arms.else, d.clutter.arms.near]) expect(x.tokens).toBeGreaterThan(2 * d.clutter.arms.cleared.tokens);
  });

  it("order: only the question above the documents loses, at every setting; form and what stands first could be luck", () => {
    for (const { right, form } of [d.order, d.second.order, d.second.noExample]) {
      for (const x of [right.idq, right.diq]) expect(ahead(against(x, right.iqd))).toBe(true);
      expect(hits(right.iqd) * 2).toBeLessThan(hits(right.idq));
      expect(against(right.idq, right.diq).real).toBe(false);
      expect(against(form.idq, form.diq).real).toBe(false);
    }
    for (const x of [d.order.right.idq, d.order.right.diq]) expect(ahead(against(wide(x), wide(d.order.right.iqd)))).toBe(true);
  });

  it("the example of the form comes back as the answer, most with the question above the documents, and is not counted as form kept", () => {
    const copied = (x: { marks: string }) => [...x.marks].filter((m) => m === "c").length;
    for (const { form } of [d.order, d.second.order]) expect(copied(form.iqd)).toBeGreaterThan(copied(form.idq) + copied(form.diq));
    expect(Object.values(d.second.noExample.form).map(copied)).toEqual([0, 0, 0]);
    d.order.right.iqd.marks.split("").forEach((m, i) => expect(d.order.form.iqd.marks[i] === "c" && m === "1").toBe(false));
  });
});

describe("keep or clear: nothing is given away early", () => {
  const reel = readFileSync("src/components/machines/ContextEngineeringReel.tsx", "utf8");
  it("the reel does not say what to keep, what hurts, or which order works", () => {
    const captions = [...reel.matchAll(/caption: "([^"]+)"/g)].map((m) => m[1]).join(" ");
    expect(captions.length).toBeGreaterThan(200);
    expect(captions).not.toMatch(/worse|better|user.s (own )?words|last in|at the end|hurts|costs answers|only needed once|clear|\d/i);
  });
  it("the standfirst does not say that old results should go", () => {
    expect(getLesson("context-engineering")!.standfirst).not.toMatch(/old results|clear|go\b/i);
  });
  it("no rule names the right option of a later mission", () => {
    MISSIONS.forEach((m, i) => {
      MISSIONS.slice(i + 1).forEach((later, j) => expect(m.rule).not.toContain(later.options[correctChoice(v, i + 1 + j)]));
    });
  });
});

describe("keep or clear: the check, the script, the page", () => {
  const page = readFileSync("src/app/lessons/context-engineering/page.tsx", "utf8");
  it("the choice question is not answered first, as written or as shown", () => {
    const from = page.slice(page.indexOf('kind: "choice"'));
    const prompt = from.match(/prompt: "([^"]+)"/)![1];
    const answer = Number(from.match(/answer: (\d)/)![1]);
    expect(answer).not.toBe(0);
    expect(dealBy([0, 1, 2], prompt).indexOf(answer)).not.toBe(0);
  });

  it("the script to download holds the same marks and the same requests as the data", () => {
    const script = readFileSync("public/code/context-engineering.py", "utf8");
    for (const m of Object.values(a)) expect(script).toContain(JSON.stringify(m.marks));
    for (const m of Object.values(t)) expect(script).toContain(JSON.stringify(m.marks));
    for (const m of [...Object.values(d.clutter.arms), ...Object.values(d.order.right), ...Object.values(d.inbox.main.arms)]) expect(script).toContain(JSON.stringify(m!.marks));
    for (const [u, b] of d.show.turns) expect(script).toContain(`User: ${u}\nAssistant: ${b}`);
    for (const w of Object.values(d.wording)) expect(script.replace(/"\s*\n\s*"/g, "")).toContain(w.split("{n}")[1].slice(0, 60));
  });

  it("the client gets a small view", () => {
    expect(JSON.stringify(v).length).toBeLessThan(5000);
  });
});
