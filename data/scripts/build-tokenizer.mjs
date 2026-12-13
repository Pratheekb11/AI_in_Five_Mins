/**
 * Generates public/data/tokenizer.json for chapter 10, Tokenizers, built.
 *
 * A byte-level byte-pair-encoding tokenizer, the same kind GPT-2 and GPT-4o
 * use, trained from scratch on the first nine tenths of Alice in Wonderland
 * and measured on text it never saw:
 *
 *   - the last tenth of the English book (new pages),
 *   - chapter XII in English, French and German: the same story, so the only
 *     thing that changes is the language.
 *
 * Training is deterministic with no seed at all: the most frequent adjacent
 * pair wins, ties go to the smaller pair of token ids. Rerun it and every
 * merge comes out in the same order.
 *
 * The same chapters are also counted with o200k_base (GPT-4o / GPT-5), a
 * tokenizer trained on far more languages, for comparison. And a few numbers
 * are encoded with o200k_base to show how a real model sees digits.
 *
 * Sources (all public domain, Project Gutenberg, verified with curl):
 *   data/raw/alice.txt     #11    https://www.gutenberg.org/ebooks/11
 *   data/raw/alice-fr.txt  #55456 https://www.gutenberg.org/cache/epub/55456/pg55456.txt
 *   data/raw/alice-de.txt  #19778 https://www.gutenberg.org/cache/epub/19778/pg19778.txt
 *
 * Run: node data/scripts/build-tokenizer.mjs
 */

import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { encode as o200k, decode as o200kDecode } from "gpt-tokenizer/encoding/o200k_base";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const RAW = (f) => resolve(ROOT, "data/raw", f);
const OUT = resolve(ROOT, "public/data/tokenizer.json");

/** GPT-2's pre-tokenizer: merges never cross these boundaries. */
const PRE = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;
/** Where the slider stops: merges learned. */
const STOPS = [0, 50, 200, 500, 1000, 2000];
/** A token seen fewer times than this in training barely gets trained. */
const RARE = 10;
/** The sentence the reel merges, from the opening page of the book. */
const SENTENCE = "Alice was beginning to get very tired of sitting by her sister on the bank";
/** Reel frames: merges applied to the sentence. */
const REEL = [0, 1, 2, 3, 4, 5, 6, 8, 10, 20, 50, 200, 500, 1000, 2000];
/** Numbers shown in o200k_base. */
const NUMBERS = ["7", "42", "365", "1999", "2000", "2024", "12345", "1234567", "3.14159"];
/** Three ways to write one number: only commas split it from the right. */
const FORMATS = ["1234567", "1234567.0", "1,234,567"];

const r4 = (x) => Math.round(x * 10000) / 10000;

/** The book's text between the Gutenberg markers, whitespace collapsed. */
function body(raw, { from, to }) {
  const a = raw.indexOf(from);
  const b = raw.indexOf(to, a + from.length);
  if (a < 0 || b < 0) throw new Error(`markers not found: ${from} / ${to}`);
  return raw
    .slice(a, b)
    .replace(/\r/g, "")
    .replace(/\[Illustration[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const en = await readFile(RAW("alice.txt"), "utf8");
const fr = await readFile(RAW("alice-fr.txt"), "utf8");
const de = await readFile(RAW("alice-de.txt"), "utf8");

/* The whole English book from chapter I, and chapter XII in each language. */
const BOOK = body(en, { from: "CHAPTER I.\n", to: "*** END OF THE PROJECT GUTENBERG EBOOK" });
const SPLIT = Math.floor(BOOK.length * 0.9);
const TRAIN = BOOK.slice(0, SPLIT);
const NEW = BOOK.slice(SPLIT);
const CH12 = {
  en: body(en, { from: "CHAPTER XII.\nAlice", to: "THE END" }),
  fr: body(fr, { from: "CHAPITRE XII.", to: "FIN." }),
  de: body(de, { from: "Zwölftes Kapitel.", to: "End of Project Gutenberg" }),
};
/* Chapter XII in English must be entirely in the held-out tenth. */
if (BOOK.indexOf(CH12.en.slice(0, 200)) < SPLIT) throw new Error("English chapter XII overlaps training text");
for (const [k, v] of Object.entries(CH12)) {
  if (v.length < 8000) throw new Error(`chapter XII too short: ${k} ${v.length}`);
  if (/gutenberg/i.test(v)) throw new Error(`chapter XII carries Gutenberg boilerplate: ${k}`);
}

const enc = new TextEncoder();
const pre = (text) => text.match(PRE) ?? [];

/* ------------------------------------------------------------ training -- */

/** Distinct pre-tokens of the training text, as byte arrays, with counts. */
const words = new Map();
for (const w of pre(TRAIN)) words.set(w, (words.get(w) ?? 0) + 1);
let pieces = [...words.entries()].map(([w, n]) => ({ ids: Array.from(enc.encode(w)), n }));

/** Byte strings of every token id. */
const bytes = Array.from({ length: 256 }, (_, i) => Uint8Array.of(i));
const merges = []; // [a, b, count]

for (;;) {
  const counts = new Map();
  for (const { ids, n } of pieces)
    for (let i = 0; i + 1 < ids.length; i++) {
      const k = ids[i] * 65536 + ids[i + 1];
      counts.set(k, (counts.get(k) ?? 0) + n);
    }
  let best = -1;
  let bestN = 1;
  for (const [k, c] of counts) if (c > bestN || (c === bestN && c > 1 && k < best)) [best, bestN] = [k, c];
  if (best < 0 || bestN < 2) break;
  const a = Math.floor(best / 65536);
  const b = best % 65536;
  const id = 256 + merges.length;
  merges.push([a, b, bestN]);
  const joined = new Uint8Array(bytes[a].length + bytes[b].length);
  joined.set(bytes[a]);
  joined.set(bytes[b], bytes[a].length);
  bytes.push(joined);
  pieces = pieces.map(({ ids, n }) => {
    if (ids.length < 2) return { ids, n };
    const out = [];
    for (let i = 0; i < ids.length; i++) {
      if (i + 1 < ids.length && ids[i] === a && ids[i + 1] === b) {
        out.push(id);
        i++;
      } else out.push(ids[i]);
    }
    return { ids: out, n };
  });
}
if (merges.length <= STOPS.at(-1)) throw new Error(`only ${merges.length} merges possible`);
/* The last stop is every merge the book allows: past it no pair occurs twice. */
STOPS.push(merges.length);
REEL.push(merges.length);

/* ------------------------------------------------------------ encoding -- */

/** Encodes text with the first `k` merges, lowest rank first, as GPT-2 does. */
function encoder(k) {
  const rank = new Map();
  for (let i = 0; i < k; i++) rank.set(merges[i][0] * 65536 + merges[i][1], i);
  const cache = new Map();
  const word = (w) => {
    const hit = cache.get(w);
    if (hit) return hit;
    let ids = Array.from(enc.encode(w));
    for (;;) {
      let at = -1;
      let low = Infinity;
      for (let i = 0; i + 1 < ids.length; i++) {
        const r = rank.get(ids[i] * 65536 + ids[i + 1]);
        if (r !== undefined && r < low) [low, at] = [r, i];
      }
      if (at < 0) break;
      ids = [...ids.slice(0, at), 256 + low, ...ids.slice(at + 2)];
    }
    cache.set(w, ids);
    return ids;
  };
  return (text) => pre(text).flatMap(word);
}

const per100 = (tokens, text) => r4((100 * tokens) / text.length);
const strict = new TextDecoder("utf-8", { fatal: true });
/** A token as text, or as its bytes in hex when it is part of a character. */
const label = (id) => {
  try {
    return strict.decode(bytes[id]);
  } catch {
    return Array.from(bytes[id], (b) => `<${b.toString(16)}>`).join("");
  }
};

const stops = STOPS.map((k) => {
  const code = encoder(k);
  const train = code(TRAIN);
  const seen = new Map();
  for (const t of train) seen.set(t, (seen.get(t) ?? 0) + 1);
  const vocab = 256 + k;
  /* Only the tokens the merges made can be rare by design: raw bytes are the
     fallback alphabet and many (control bytes) never occur in any text. */
  let rare = 0;
  let swallowed = 0;
  let unused = 0;
  for (let id = 256; id < vocab; id++) {
    const n = seen.get(id) ?? 0;
    if (n < RARE) rare++;
    /* Common when it was merged, rare now: later merges swallowed it. */
    if (n < RARE && merges[id - 256][2] >= RARE) swallowed++;
    if (n === 0) unused++;
  }
  /* The swallowed tokens that were commonest when merged, and what they now hide inside. */
  const examples = [];
  for (let id = 256; id < vocab; id++)
    if ((seen.get(id) ?? 0) < RARE && merges[id - 256][2] >= RARE) examples.push([merges[id - 256][2], id]);
  examples.sort((x, y) => y[0] - x[0] || x[1] - y[1]);
  const swallowedBy = examples.slice(0, 4).map(([n, id]) => {
    const inside = [...seen.entries()]
      .filter(([t]) => t >= 256 && t < vocab && t !== id && label(t).includes(label(id)))
      .sort((x, y) => y[1] - x[1])[0];
    return { token: label(id), whenMerged: n, now: seen.get(id) ?? 0, inside: inside ? label(inside[0]) : null };
  });
  const newIds = code(NEW);
  const ch = Object.fromEntries(Object.entries(CH12).map(([l, t]) => [l, { per100: per100(code(t).length, t), tokens: code(t).length }]));
  return {
    merges: k,
    vocab,
    trained: per100(train.length, TRAIN),
    fresh: per100(newIds.length, NEW),
    rare,
    swallowed,
    unused,
    /* How often the pair glued by this stop's last merge occurred. */
    lastPair: k === 0 ? null : merges[k - 1][2],
    swallowedBy,
    chapter: ch,
    /* Characters in a token, on new pages. */
    charsPerToken: r4(NEW.length / newIds.length),
  };
});

/* -------------------------------------------------------------- reel ---- */

const reel = REEL.map((k) => ({
  merges: k,
  tokens: encoder(k)(SENTENCE).map(label),
}));
const firstMerges = merges.slice(0, 50).map(([a, b, n]) => ({ a: label(a), b: label(b), n }));
const longest = [...bytes.keys()]
  .slice(256)
  .sort((x, y) => bytes[y].length - bytes[x].length || x - y)
  .slice(0, 12)
  .map((id) => ({ id: id - 256, token: label(id) }));

/* --------------------------------------------------------- o200k_base --- */

const o200 = Object.fromEntries(
  Object.entries(CH12).map(([l, t]) => [
    l,
    { chars: t.length, words: t.split(" ").length, tokens: o200k(t).length, per100: per100(o200k(t).length, t) },
  ]),
);
/* The learned tokens of o200k_base: one line per rank in the file the package ships. */
const ranks = (await readFile(resolve(ROOT, "node_modules/gpt-tokenizer/data/o200k_base.tiktoken"), "utf8")).trim().split("\n").length;
const numbers = NUMBERS.map((n) => ({ n, pieces: o200k(n).map((id) => o200kDecode([id])) }));
/* Each number is encoded on its own and inside a sentence: the split changes. */
const inSentence = NUMBERS.map((n) => {
  const ids = o200k(`The total was ${n} pounds.`);
  return { n, pieces: ids.map((id) => o200kDecode([id])) };
});

const formats = FORMATS.map((n) => ({ n, pieces: o200k(n).map((id) => o200kDecode([id])) }));

const ours = encoder(merges.length);
const words8000 = ["Alice", " Alice", "Wonderland", " alice", " ALICE", " Wonderland", " wonderland", " Hatter", " hatter"].map((w) => ({
  word: w,
  pieces: ours(w).map(label),
  o200k: o200k(w).map((id) => o200kDecode([id])),
}));

const out = {
  generatedBy: "data/scripts/build-tokenizer.mjs",
  corpus: {
    title: "Alice's Adventures in Wonderland",
    characters: BOOK.length,
    train: TRAIN.length,
    fresh: NEW.length,
    chapter: Object.fromEntries(Object.entries(CH12).map(([l, t]) => [l, t.length])),
  },
  preTokens: words.size,
  rareBelow: RARE,
  stops,
  maxMerges: merges.length,
  firstMerges,
  longest,
  reel: { sentence: SENTENCE, frames: reel },
  o200k: { vocab: ranks, chapter: o200, numbers, formats, inSentence, words: words8000 },
};

await writeFile(OUT, JSON.stringify(out) + "\n");
console.log(JSON.stringify(stops, null, 0));
console.log(JSON.stringify(out.o200k.chapter), JSON.stringify(numbers), JSON.stringify(inSentence));
console.log(JSON.stringify(firstMerges.slice(0, 12)), JSON.stringify(longest));
console.log(JSON.stringify(reel.map((f) => [f.merges, f.tokens.length, f.tokens.join("|")])));
console.log(JSON.stringify(words8000));
