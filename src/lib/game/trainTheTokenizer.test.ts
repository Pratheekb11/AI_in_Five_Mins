import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type TokenizerData,
  CHOICES,
  MISSIONS,
  ROUND_MERGES,
  correctChoice,
  hint,
  lock,
  lockedRight,
  newScene,
  nextMission,
  passes,
  pick,
  pointsOf,
  perChar,
  rareShare,
  ratio,
  set,
} from "./trainTheTokenizer";

const data: TokenizerData = JSON.parse(readFileSync("public/data/tokenizer.json", "utf8"));
const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
const passing = data.stops.flatMap((_, i) => (passes(data, i) ? [i] : []));
const stop = (k: number) => data.stops.find((s) => s.merges === k)!;

describe("train the tokenizer: the rules", () => {
  it("every mission is answered once, then moves on; the slider only after a lock-in", () => {
    let s = newScene();
    for (let m = 0; m < MISSIONS.length; m++) {
      expect(s.passed).toBe(false);
      expect(nextMission(s)).toBe(s);
      if (MISSIONS[m].id === "merges") {
        expect(lock(data, s)).toBe(s);
        s = lock(data, set(data, s, passing[0]));
        expect(s.locked).not.toBeNull();
      } else s = pick(data, s, 0);
      s = nextMission(s);
    }
    expect(s.done).toBe(true);
  });

  it("clamps the slider and keeps it free after the lock-in", () => {
    const s = set(data, newScene(), 99);
    expect(s.value).toBe(data.stops.length - 1);
    const locked = lock(data, s);
    expect(set(data, locked, 0).value).toBe(0);
    expect(set(data, locked, 0).locked).toBe(locked.locked);
    expect(lock(data, set(data, locked, 0))).toEqual(set(data, locked, 0));
  });

  it("scores only first answers: 100 each", () => {
    let s = lock(data, set(data, newScene(), data.stops.length - 1));
    expect(lockedRight(data, s)).toBe(false);
    expect(pointsOf(s)).toBe(0);
    s = nextMission(s);
    const lang = missionOf("language");
    const right = correctChoice(data, lang);
    s = pick(data, s, right);
    expect(pick(data, s, (right + 1) % 3)).toBe(s);
    expect(pointsOf(s)).toBe(100);
    s = nextMission(s);
    s = pick(data, s, correctChoice(data, missionOf("format")));
    expect(pointsOf(s)).toBe(200);
  });

  it("no option names its own answer, and every option is a whole sensible answer", () => {
    for (const id of ["language", "format"] as const)
      for (const c of CHOICES[id]) {
        expect(c.label.length).toBeGreaterThan(5);
        expect(c.label).not.toMatch(/right|correct|answer/i);
      }
  });
});

describe("train the tokenizer: mission 1, how many merges", () => {
  it("only 1,000 merges passes: the most before most new tokens are rare", () => {
    expect(passing.map((i) => data.stops[i].merges)).toEqual([1000]);
    expect(rareShare(stop(1000))).toBeLessThan(0.5);
    expect(rareShare(stop(2000))).toBeGreaterThan(0.5);
  });

  it("every merge shortens new pages, and each step buys less than the last", () => {
    const f = data.stops.map((s) => s.fresh);
    for (let i = 1; i < f.length; i++) expect(f[i]).toBeLessThan(f[i - 1]);
    const perMerge = data.stops.slice(1).map((s, i) => (data.stops[i].fresh - s.fresh) / (s.merges - data.stops[i].merges));
    for (let i = 1; i < perMerge.length; i++) expect(perMerge[i]).toBeLessThan(perMerge[i - 1]);
  });

  it("the book runs out of pairs: past the last stop no pair occurs twice", () => {
    expect(data.stops.at(-1)!.merges).toBe(data.maxMerges);
    expect(rareShare(data.stops.at(-1)!)).toBeGreaterThan(0.8);
  });

  it("most rare tokens were common when merged: later merges swallowed them", () => {
    for (const k of [1000, 2000]) expect(stop(k).swallowed / stop(k).rare).toBeGreaterThan(0.25);
    expect(stop(1000).swallowed / stop(1000).rare).toBeGreaterThan(0.5);
    const lice = stop(1000).swallowedBy.find((x) => x.token === "lice")!;
    expect(lice.whenMerged).toBeGreaterThanOrEqual(data.rareBelow);
    expect(lice.now).toBeLessThan(data.rareBelow);
    expect(lice.inside).toBe(" Alice");
  });

  it("the pair glued last is seen less and less, and drops under the rare line by the answer", () => {
    const counts = data.stops.slice(1).map((s) => s.lastPair!);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeLessThanOrEqual(counts[i - 1]);
    expect(data.stops[0].lastPair).toBeNull();
    /* The live cue: by the passing stop, each new merge already adds a rare token. */
    expect(stop(ROUND_MERGES).lastPair!).toBeLessThan(data.rareBelow);
    expect(stop(500).lastPair!).toBeGreaterThanOrEqual(data.rareBelow);
  });

  it("hints point the right way without naming the answer", () => {
    const at = data.stops.findIndex((s) => s.merges === 2000);
    expect(hint(data, at)).toMatch(/rare/i);
    expect(hint(data, 0)).toMatch(/more/i);
    for (let i = 0; i < data.stops.length; i++) expect(hint(data, i)).not.toMatch(/1,000|1000/);
  });
});

describe("train the tokenizer: mission 2, the same chapter in French", () => {
  it("the round uses the tokenizer mission 1 settles on", () => {
    expect(ROUND_MERGES).toBe(data.stops[passing[0]].merges);
  });

  it("French and German cost about twice the tokens of English on our tokenizer", () => {
    for (const l of ["fr", "de"] as const) {
      expect(ratio(data, l, "ours")).toBeGreaterThan(1.8);
      expect(ratio(data, l, "ours")).toBeLessThan(2.3);
    }
    /* Most of it is the tokenizer, not the translation being longer. */
    for (const l of ["fr", "de"] as const) expect(perChar(data, l, "ours")).toBeGreaterThan(1.7);
    expect(CHOICES.language[correctChoice(data, missionOf("language"))].id).toBe("twice");
  });

  it("o200k narrows the gap: about a fifth per chapter, under a tenth per character", () => {
    for (const l of ["fr", "de"] as const) {
      expect(ratio(data, l, "o200k")).toBeGreaterThan(1.1);
      expect(ratio(data, l, "o200k")).toBeLessThan(1.3);
      expect(perChar(data, l, "o200k")).toBeLessThan(1.1);
    }
  });

  it("the translations are longer, so per character is the fairer ratio", () => {
    for (const l of ["fr", "de"] as const) expect(data.corpus.chapter[l]).toBeGreaterThan(data.corpus.chapter.en);
  });

  it("English chapter XII is new pages: none of it was trained on", () => {
    expect(data.corpus.train + data.corpus.fresh).toBe(data.corpus.characters);
    expect(data.corpus.chapter.en).toBeLessThan(data.corpus.fresh);
  });
});

describe("train the tokenizer: mission 3, writing a number", () => {
  const pieces = (n: string) => data.o200k.numbers.find((x) => x.n === n)!.pieces;
  const format = (n: string) => data.o200k.formats.find((x) => x.n === n)!.pieces;

  it("splits digits in chunks of up to three, from the left", () => {
    expect(pieces("1234567")).toEqual(["123", "456", "7"]);
    expect(pieces("2024")).toEqual(["202", "4"]);
    for (const { pieces: p } of data.o200k.numbers) for (const x of p) expect(x.replace(/\D/g, "").length).toBeLessThanOrEqual(3);
  });

  it("only commas chunk it by thousands, and that is the answer", () => {
    expect(format("1,234,567")).toEqual(["1", ",", "234", ",", "567"]);
    expect(format("1234567.0").slice(0, 3)).toEqual(["123", "456", "7"]);
    expect(CHOICES.format[correctChoice(data, missionOf("format"))].id).toBe("1,234,567");
  });

  it("the right answer is not in the same place in every mission", () => {
    expect(correctChoice(data, missionOf("format"))).not.toBe(correctChoice(data, missionOf("language")));
  });

  it("adding 1 to 1999 changes both chunks: the carry crosses a boundary", () => {
    expect(pieces("1999")).toEqual(["199", "9"]);
    expect(pieces("2000")).toEqual(["200", "0"]);
  });

  it("the split is the same inside a sentence", () => {
    for (const { n, pieces: p } of data.o200k.inSentence) {
      const own = pieces(n).join("|");
      expect(p.join("|")).toContain(own);
    }
  });
});

describe("train the tokenizer: the reel", () => {
  it("the sentence shrinks with every recorded frame and ends one token per word", () => {
    const f = data.reel.frames;
    for (let i = 1; i < f.length; i++) expect(f[i].tokens.length).toBeLessThanOrEqual(f[i - 1].tokens.length);
    expect(f[0].tokens.length).toBe(data.reel.sentence.length);
    expect(f.at(-1)!.tokens.length).toBe(data.reel.sentence.split(" ").length);
    for (const fr of f) expect(fr.tokens.join("")).toBe(data.reel.sentence);
  });

  it("the first merge is a space and a t, the commonest pair in the book", () => {
    expect([data.firstMerges[0].a, data.firstMerges[0].b]).toEqual([" ", "t"]);
    expect(data.firstMerges[0].n).toBeGreaterThan(data.firstMerges[1].n);
  });

  it("a word it never learned still encodes, in smaller pieces", () => {
    const w = data.o200k.words.find((x) => x.word === " ALICE")!;
    expect(w.pieces.length).toBeGreaterThan(1);
    expect(w.pieces.join("")).toBe(" ALICE");
  });
});
