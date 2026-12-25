import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealBy } from "@/lib/check";
import {
  against,
  type Arm,
  billOf,
  cacheBytes,
  correctChoice,
  DOC_PLACES,
  endsOf,
  hitsOf,
  median,
  MISSIONS,
  newScene,
  nextMission,
  optionsOf,
  PAIR_PLACES,
  pairedShares,
  pick,
  pickedRight,
  pointsOf,
  ruleError,
  sentBy,
  shapeOf,
  share,
  times,
  TOKENIZERS,
  type Tokenizer,
  wide,
  wilson,
  type WindowData,
  windowView,
} from "./packTheWindow";

/* Only the shipped data is read here. What needs the raw runs is checked in the build script. */
const d: WindowData = JSON.parse(readFileSync("public/data/window.json", "utf8"));
const v = windowView(d);
const docs = d.docs.arms;
const lists = d.pairs.arms;
const KEYS = Object.keys(TOKENIZERS) as Tokenizer[];
const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
/** Both ways of scoring an answer from passages. */
const bothScores = (a: Arm, b: Arm) => [against(a, b), against(wide(a), wide(b))];

describe("pack the window: rules", () => {
  it("has four missions, each with different options and exactly one the data makes right", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["layout", "place", "first", "bill"]);
    MISSIONS.forEach((_, i) => {
      const o = optionsOf(i);
      expect(new Set(o).size).toBe(3);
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
    expect(nextMission(s).mission).toBe(2);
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

  it("the right options follow the data, not a fixed answer", () => {
    expect(correctChoice({ ...v, laid: { ...v.laid, qwen: 1.4 } }, 0)).toBe(0);
    expect(correctChoice({ ...v, list: { ...v.list, ends: { ...v.list.ends, first: 0.1 } } }, 1)).toBe(0);
    const tried = (mean: number) => ({ ...v, docs: { ...v.docs, tries: [...v.docs.tries.slice(1), { ...v.docs.tries[0], mean }] } });
    expect([tried(-0.01), tried(0.1), tried(0.4)].map((x) => correctChoice(x, 2))).toEqual([0, 1, 2]);
    expect(correctChoice({ ...v, chat: { ...v.chat, bill: { ...v.chat.bill, sent: v.chat.bill.said } } }, 3)).toBe(0);
  });

  it("the right option moves about: never twice running in one place, and every place is right once", () => {
    const at = MISSIONS.map((_, i) => correctChoice(v, i));
    at.slice(1).forEach((a, i) => expect(a).not.toBe(at[i]));
    expect(new Set(at).size).toBe(3);
  });

  it("the right option is never much longer than the others", () => {
    MISSIONS.forEach((_, i) => {
      const o = optionsOf(i).map((x) => x.length);
      const right = correctChoice(v, i);
      expect(o[right]).toBeLessThanOrEqual(1.25 * Math.max(...o.filter((_, j) => j !== right)));
    });
  });
});

describe("pack the window: the sums", () => {
  it("intervals: symmetrical, inside -1 to 1, zero for equal arms, and as the script works them out", () => {
    const g = pairedShares(36, 12, 2, 0);
    expect([g.mean, g.lo, g.hi].map((x) => Number(x.toFixed(4)))).toEqual([0.2, 0.0569, 0.3404]);
    const h = pairedShares(36, 2, 12, 0);
    expect(h.lo).toBeCloseTo(-g.hi, 10);
    expect(h.hi).toBeCloseTo(-g.lo, 10);
    expect(pairedShares(10, 0, 0, 10)).toMatchObject({ mean: 0, real: false });
    const all = pairedShares(0, 20, 0, 0);
    expect(all.lo).toBeGreaterThan(0);
    expect(all.hi).toBeLessThanOrEqual(1);
    const [lo, hi] = wilson(0, 20);
    expect([lo, Number(hi.toFixed(3))]).toEqual([0, 0.161]);
  });

  it("every arm has the same questions", () => {
    for (const [arms, n] of [[docs, docs["15/1"]], [lists, lists["60/1"]], [d.bigDocs.arms, d.bigDocs.arms["15/1"]], [d.bigPairs.arms, d.bigPairs.arms["60/1"]]] as const)
      for (const a of Object.values(arms)) expect(a.marks).toHaveLength(n.marks.length);
    expect(d.docs.ranks).toHaveLength(docs["15/1"].marks.length);
    expect(d.follow.arms["first best first 15"].marks).toHaveLength(docs["15/1"].marks.length);
  });

  it("the memory formula gives the bytes of the real tensors, at every length", () => {
    for (const m of Object.values(d.time.models)) for (const [n, b] of Object.entries(m.cacheBytes)) expect(b).toBe(Number(n) * cacheBytes(m));
    expect(cacheBytes(d.memory["Qwen2.5-7B"])).toBe(57344);
    expect(cacheBytes(d.memory["Mistral 7B v0.3"])).toBe(131072);
  });

  it("a chat's bill: each call sends the last one, its answer and the new message; the exercise's sums hold", () => {
    const t = d.chat.turns;
    const extra = t.slice(1).map((x, i) => x.sent - t[i].sent - t[i].wrote - x.asked);
    expect(Math.max(...extra) - Math.min(...extra)).toBeLessThanOrEqual(1);
    const b = billOf(t);
    expect(b.said).toBe(t[t.length - 1].sent + t[t.length - 1].wrote);
    expect(sentBy(10, 200, 50, 250)).toBe(16000);
    expect(sentBy(20, 200, 50, 250)).toBe(62000);
    expect((8192 - 400 - 100 - 800) / 150).toBeGreaterThan(45);
  });
});

describe("pack the window: what the page claims", () => {
  it("layout: JSON with indents is nearly three times the CSV or more, with every tokenizer; one line is not enough to cure it", () => {
    const t = d.tokens.texts;
    for (const k of KEYS) {
      expect(times(t.laid, t.csv, k)).toBeGreaterThan(2.5);
      expect(times(t.json, t.csv, k)).toBeGreaterThan(1.5);
      /* The rule of thumb guesses too few for figures, and too many for English news. */
      expect(ruleError(t.csv, k)).toBeLessThan(-0.5);
      expect(ruleError(t.English, k)).toBeGreaterThan(0.05);
    }
    /* It is the repeated names that cost: written once, JSON is about as short as the CSV. */
    for (const k of KEYS) expect(times(t.once, t.csv, k)).toBeLessThan(1.15);
    /* Random ids are among the worst: Hindi is lower on Qwen's, and Chinese and Japanese too on the other two. */
    const lower = (k: Tokenizer) => Object.keys(t).filter((x) => t[x].chars / t[x][k] < t.ids.chars / t.ids[k]).sort();
    expect(lower("qwen")).toEqual(["Hindi"]);
    for (const k of ["mistral", "o200k"] as const) expect(lower(k)).toEqual(expect.arrayContaining(["Chinese", "Japanese"]));
  });

  it("place: with 60 pairs both ends clearly beat the middle, by one word a U; with 20, the start does", () => {
    expect(shapeOf(endsOf(lists, 60, PAIR_PLACES[60]))).toBe("U");
    expect(shapeOf(endsOf(lists, 20, PAIR_PLACES[20]))).toBe("start");
    const [first, , , , last] = PAIR_PLACES[60].map((p) => share(lists[`60/${p}`]));
    /* Either inner place next to the middle one is also below both ends. */
    for (const p of [15, 30, 45]) expect(share(lists[`60/${p}`])).toBeLessThan(Math.min(first, last));
  });

  it("place: with 15 passages it matters by one test of all five places, lowest at the 13th; with 5 nothing shows", () => {
    const p = d.docs.placeTest.p;
    expect(Math.max(p[15].score, p[15].wide)).toBeLessThan(0.01);
    expect(Math.min(p[5].score, p[5].wide)).toBeGreaterThan(0.5);
    const at = DOC_PLACES[15].map((x) => hitsOf(docs[`15/${x}`]));
    expect(DOC_PLACES[15][at.indexOf(Math.min(...at))]).toBe(13);
    expect(at.filter((x) => x === Math.min(...at))).toHaveLength(1);
    for (const x of [1, 15]) expect(against(docs["15/13"], docs[`15/${x}`]).hi).toBeLessThan(0);
  });

  it("place: first or last against the exact middle of the passages is not clear on the small model; the larger one is better at the start by their score only", () => {
    expect(shapeOf(endsOf(docs, 5, DOC_PLACES[5]))).toBe("flat");
    expect(shapeOf(endsOf(docs, 15, DOC_PLACES[15]))).toBe("flat");
    const big = d.bigDocs.arms;
    expect(bothScores(big["15/1"], big["15/8"]).map((g) => g.real)).toEqual([true, false]);
    expect(against(big["15/15"], big["15/8"]).real).toBe(false);
    const list = d.bigPairs.arms;
    expect(against(list["60/1"], list["60/30"]).lo).toBeGreaterThan(0);
    expect(against(list["60/60"], list["60/30"]).real).toBe(false);
  });

  it("more passages clearly hurt wherever the right one stands, by both scores", () => {
    for (const [a, b] of [["5/3", "15/3"], ["5/3", "15/8"], ["5/3", "15/13"], ["5/1", "15/1"]]) for (const g of bothScores(docs[a], docs[b])) expect(g.lo, `${a} ${b}`).toBeGreaterThan(0);
    expect(against(docs["5/5"], docs["15/15"]).lo).toBeGreaterThan(0);
  });

  it("asking first as well: finds nearly all of a list; with passages it helps at the first place and hurts at the others, by both scores", () => {
    for (const n of [20, 60] as const) for (const i of [0, 2, 4]) expect(share(lists[`first ${n}/${PAIR_PLACES[n][i]}`])).toBeGreaterThan(0.9);
    /* The cure of the list on the other layout, without and with the repetition penalty. */
    for (const arms of [d.checks.layoutFirst, d.checks.layoutFirstPenalty]) for (const a of Object.values(arms)) expect(share(a)).toBeGreaterThan(0.9);
    for (const g of bothScores(docs["first 15/1"], docs["15/1"])) expect(g.lo).toBeGreaterThan(0);
    for (const p of [8, 15]) for (const g of bothScores(docs[`first 15/${p}`], docs[`15/${p}`])) expect(g.hi).toBeLessThan(0);
  });

  it("place: the middle of a list of 60 is lowest in all five settings and on both models; only the start beats it clearly in every one", () => {
    const c = d.checks;
    for (const arms of [lists, c.layout, c.penalty, c.layoutPenalty, c.alone, d.bigPairs.arms]) {
      const e = endsOf(arms, 60, PAIR_PLACES[60]);
      expect(share(e.middle)).toBeLessThan(Math.min(share(e.first), share(e.last)));
      expect(against(e.first, e.middle).lo).toBeGreaterThan(0);
    }
    expect(against(c.layout["60/30"], lists["60/30"]).real).toBe(false);
    expect(against(c.penalty["60/30"], lists["60/30"]).lo).toBeGreaterThan(0);
    expect([c.penalty, c.layoutPenalty].map((a) => against(a["60/60"], a["60/30"]).real)).toEqual([false, false]);
  });

  it("asking first as well, right passage in the middle: no gain in any check, and could be luck with the penalty and on the larger model; 5 passages against 15 clear in both settings", () => {
    const c = d.checks;
    const larger = against(c.bigFirst["first 15/8"], d.bigDocs.arms["15/8"]);
    const penalty = against(c.docsPenalty["first 15/8"], c.docsPenalty["15/8"]);
    for (const g of [larger, penalty]) {
      expect(g.mean).toBeLessThan(0);
      expect(g.real).toBe(false);
    }
    for (const g of v.docs.tries) expect(g.mean).toBeLessThanOrEqual(0);
    for (const p of [1, 15]) expect(against(c.bigFirst[`first 15/${p}`], d.bigDocs.arms[`15/${p}`]).real).toBe(false);
    for (const g of bothScores(c.docsPenalty["5/3"], c.docsPenalty["15/3"])) expect(g.lo).toBeGreaterThan(0);
  });

  it("orders of a real search: none of the comparisons the page calls luck is clear", () => {
    const f = d.follow.arms;
    for (const [a, b] of [
      [docs["best first 15"], docs["best last 15"]],
      [docs["best first 5"], docs["best last 5"]],
      [docs["best first 5"], docs["best first 15"]],
      [docs["best last 5"], docs["best last 15"]],
      [f["first best first 15"], docs["best first 15"]],
      [f["first best first 5"], docs["best first 5"]],
    ])
      expect(against(a, b).real).toBe(false);
    /* The one the page prints as picked out afterwards: clear by their score, luck by the wider count. */
    expect(bothScores(docs["best last 5"], docs["best first 15"]).map((g) => g.real)).toEqual([true, false]);
  });

  it("the wider count adds little", () => {
    for (const a of Object.values(docs)) expect(hitsOf(wide(a)) - hitsOf(a)).toBeLessThanOrEqual(3);
  });

  it("chat: about seven times its length is sent; all facts are there with the whole chat and none after the cut", () => {
    expect(v.chat.bill.sent / v.chat.bill.said).toBeGreaterThan(6.5);
    expect(v.chat.bill.sent / v.chat.bill.said).toBeLessThan(7.5);
    expect([v.chat.full, v.chat.cut, v.chat.asked]).toEqual([5, 0, 5]);
    for (const r of d.chat.recall) expect(r.sentCut).toBeLessThanOrEqual(d.chat.window);
    expect(d.chat.recall[1].cut).toContain("$500");
    expect(d.chat.recall[3].cut).toContain("New York");
    expect(d.chat.recall.every((r) => r.pinnedRight)).toBe(true);
    expect(d.chat.blunt).toMatchObject({ side: "right", holdsQuestion: false });
  });

  it("time: twice the tokens take about twice as long to read, and a token after more text is no faster", () => {
    for (const m of Object.values(d.time.models)) {
      const at = (n: number) => m.rows.find((r) => r.tokens === n)!;
      expect(median(at(8192).read) / median(at(1024).read)).toBeGreaterThan(7.5);
      m.rows.slice(1).forEach((r, i) => {
        const by = median(r.read) / median(m.rows[i].read);
        expect(by).toBeGreaterThan(1.8);
        expect(by).toBeLessThan(2.5);
      });
      expect(median(at(8192).step)).toBeGreaterThan(median(at(256).step));
      for (const r of m.rows) expect(r.read).toHaveLength(5);
    }
  });
});

describe("pack the window: nothing is given away early", () => {
  const reel = readFileSync("src/components/machines/WindowReel.tsx", "utf8");
  it("the reel says nothing of layouts, places that lose facts, or what a chat adds up to", () => {
    const captions = [...reel.matchAll(/caption: "([^"]+)"/g)].map((m) => m[1]).join(" ");
    expect(captions.length).toBeGreaterThan(200);
    expect(captions).not.toMatch(/json|csv|middle|lost|times as|first and last|worse|better/i);
  });
  it("no rule names the right option of a later mission", () => {
    MISSIONS.forEach((m, i) => {
      for (const later of MISSIONS.slice(i + 1)) expect(m.rule).not.toContain(later.options[correctChoice(v, missionOf(later.id))]);
    });
  });
});

describe("pack the window: the check", () => {
  it("the choice question is not answered first, as written or as shown", () => {
    const page = readFileSync("src/app/lessons/context-window/page.tsx", "utf8");
    const from = page.slice(page.indexOf('kind: "choice"'));
    const prompt = from.match(/prompt: "([^"]+)"/)![1];
    const answer = Number(from.match(/answer: (\d)/)![1]);
    expect(answer).not.toBe(0);
    expect(dealBy([0, 1, 2], prompt).indexOf(answer)).not.toBe(0);
  });

  it("the client gets a small view", () => {
    expect(JSON.stringify(v).length).toBeLessThan(5000);
  });
});
