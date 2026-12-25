/**
 * Generates public/data/window.json
 *
 * AI engineer, chapter 19: the context window.
 *
 * The measuring is data/scripts/context-window.py; the plan, written before any
 * run that counts, is at its top. This gathers its files from
 * data/raw/cache/window/, counts tokens with GPT-4o's tokenizer as well, sorts
 * the misses, and checks that everything hangs together. It chooses nothing.
 *
 * Input: the cache, and node_modules/gpt-tokenizer (o200k_base)
 * Run: node data/scripts/build-window.mjs
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { encode as o200k } from "gpt-tokenizer/encoding/o200k_base";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CACHE = resolve(ROOT, "data/raw/cache/window");
const OUT = resolve(ROOT, "public/data/window.json");

const json = (...p) => JSON.parse(readFileSync(resolve(CACHE, ...p), "utf8"));
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/* ------------------------------------------------------------- tokens -- */

const { texts, count, rows, segments, python } = json("texts.json");
const tokens = Object.fromEntries(
  Object.entries(texts).map(([k, s]) => [k, { chars: [...s].length, qwen: count.qwen[k], mistral: count.mistral[k], o200k: o200k(s).length }]),
);

/* ---------------------------------------------------------- position -- */

const screen = json("screen.json");
const read = (dir, ids) =>
  ids.map((id) => {
    const r = json(dir, `${id}.json`);
    must(r.id === id, `${dir}/${id}: another item`);
    return r;
  });
const has = (dir) => new Set(readdirSync(resolve(CACHE, dir)).map((f) => Number(f.split(".")[0])));
/** The items of a run, in the plan's order, up to where its time ran out. */
const done = (dir, order) => {
  const there = has(dir);
  const n = order.findIndex((id) => !there.has(id));
  return read(dir, n < 0 ? order : order.slice(0, n));
};
/** One string an arm: a mark for each item, in the same order in every arm. */
const marks = (items, mark) => {
  const arms = Object.keys(items[0].runs);
  for (const r of items) must(Object.keys(r.runs).join() === arms.join(), `${r.id}: other arms`);
  return Object.fromEntries(arms.map((a) => [a, { marks: items.map((r) => mark(r, r.runs[a])).join(""), tokens: Math.round(mean(items.map((r) => r.runs[a].tokens))) }]));
};
const pad = (s) => ` ${s} `;
const tidy = (s) =>
  s
    .toLowerCase()
    .replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, "")
    .replace(/\b(a|an|the)\b/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");

/* Small words left out of the wider count. */
const SMALL = new Set("a an the from until to in of on at by and or over about approximately early late since between is was were for with who as".split(" "));
const words = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s_]/gu, "").split(/\s+/).filter((w) => w && !SMALL.has(w));
/* Documents: 1 a hit; w a hit only inside a longer word or number, which Liu's score counts too; 0 a miss; m a miss that does hold every word and figure of an accepted answer. */
const docMark = (r, run) => {
  if (!run.right) {
    const got = new Set(words(run.text.trim().split("\n")[0]));
    return r.answers.some((a) => words(a).length > 0 && words(a).every((w) => got.has(w))) ? "m" : "0";
  }
  const line = pad(tidy(run.text.trim().split("\n")[0]));
  return r.answers.some((a) => line.includes(pad(tidy(a)))) ? "1" : "w";
};
/* Lookup: 1 a hit; o another pair's value; n a value that is nowhere in the object; k only keys or nothing. */
const pairMark = (all) => (r, run) => {
  if (run.right) return "1";
  const seen = (run.text.match(/(?<![0-9a-f])[0-9a-f]{8}(?![0-9a-f])/g) ?? []).filter((h) => h !== r.key);
  if (seen.length === 0) return /[0-9a-f]{6,}/.test(run.text.replaceAll(r.key, "")) ? "n" : "k";
  return all.get(r.id).values.has(seen[0]) ? "o" : all.get(r.id).keys.has(seen[0]) ? "k" : "n";
};
const objects = new Map(json("objects.json").map((o) => [o.id, { keys: new Set(o.keys), values: new Set(o.values) }]));

const docs = done("docs", screen.chosen.slice(0, 80));
const pairs = done("pairs", [...objects.keys()].slice(0, 60));
const follow = done("follow", screen.chosen.slice(0, docs.length));
/* The later checks: another layout of the list, the model's own repetition penalty, asking first on the second model. */
const objectIds = [...objects.keys()].slice(0, 60);
const layout = done("layout", objectIds);
const penalty = done("penalty", objectIds);
const layoutPenalty = done("layoutpenalty", objectIds);
const layoutFirst = done("layoutfirst", objectIds);
const layoutFirstPenalty = done("layoutfirstpenalty", objectIds);
const docsPenalty = done("docspenalty", docs.map((r) => r.id));
const bigDocs = done("bigdocs", screen.chosen.slice(0, 40));
const bigFirst = done("bigfirst", bigDocs.map((r) => r.id));
const bigPairs = done("bigpairs", [...objects.keys()].slice(0, 40));
/* One prompt at a time, where the runs above answered prompts of one length together; and the middle key in float32. */
const single = done("alone", objectIds);
const singleDocs = done("docsalone", docs.map((r) => r.id));
const float = done("float", objectIds);
const settings = json("settings.json");

/* Does the place matter at all? If it did not, the marks of one question could be dealt to its places at random.
   So deal them 100,000 times and count how often the places come out at least as uneven as they are: the sum of
   squares of right answers a place, which is Cochran's Q but for constants. */
const SEED = 19;
const DEALS = 100000;
const mulberry = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const uneven = (arms, hits) => {
  const random = mulberry(SEED);
  const rows = [...arms[0].marks].map((_, i) => arms.map((a) => (hits.includes(a.marks[i]) ? 1 : 0)));
  const sum = (rs) => {
    const c = arms.map(() => 0);
    for (const r of rs) for (let j = 0; j < c.length; j++) c[j] += r[j];
    return c.reduce((a, x) => a + x * x, 0);
  };
  const real = sum(rows);
  let as = 0;
  for (let k = 0; k < DEALS; k++) {
    for (const r of rows)
      for (let j = r.length - 1; j > 0; j--) {
        const m = Math.floor(random() * (j + 1));
        [r[j], r[m]] = [r[m], r[j]];
      }
    if (sum(rows) >= real) as++;
  }
  return Number(((as + 1) / (DEALS + 1)).toPrecision(3));
};

/* --------------------------------------------------------------- time -- */

const timed = json("time.json");
const config = (name) => JSON.parse(readFileSync(resolve(ROOT, "data/raw", name, "config.json"), "utf8"));
const shape = (c) => ({ layers: c.num_hidden_layers, kvHeads: c.num_key_value_heads, headDim: c.head_dim ?? c.hidden_size / c.num_attention_heads, window: c.max_position_embeddings });
const perToken = (s) => 2 * s.layers * s.kvHeads * s.headDim * 2;
const models = Object.fromEntries(
  Object.entries(timed.models).map(([name, m]) => {
    for (const [n, b] of Object.entries(m.cacheBytes)) must(b === Number(n) * perToken(m), `${name}: the cache of ${n} tokens is not what the formula says`);
    const lengths = [...new Set(m.rows.map((r) => r[0]))].sort((a, b) => a - b);
    return [
      name.split("/")[1],
      {
        layers: m.layers,
        kvHeads: m.kvHeads,
        headDim: m.headDim,
        cacheBytes: m.cacheBytes,
        rows: lengths.map((n) => ({ tokens: n, read: m.rows.filter((r) => r[0] === n).map((r) => r[1]).sort((a, b) => a - b), step: m.rows.filter((r) => r[0] === n).map((r) => r[2]).sort((a, b) => a - b) })),
      },
    ];
  }),
);

/* --------------------------------------------------------------- chat -- */

const chat = json("chat.json");
/* The same cut, with the facts of turn 1 in the system message. */
const pin = json("pin.json");
must(settings["Qwen/Qwen2.5-0.5B-Instruct"].window === settings["Qwen/Qwen2.5-1.5B-Instruct"].window, "two windows");
/* The most tokens an answer of the chat could have (chat() in the Python). An answer that reached it was cut off. */
const CAP = 700;
must(chat.turns.every((t) => (t.why === "end" ? t.wrote < CAP : t.why === "room" && t.wrote === CAP)), "an answer of the chat stopped for another reason");
must(chat.room.startsFull, "the short answer is not the start of the full one");
const full = chat.turns[chat.room.turn];

const docArms = marks(docs, docMark);
const placeTest = Object.fromEntries(
  Object.entries({ 5: [1, 2, 3, 4, 5], 15: [1, 3, 8, 13, 15] }).map(([n, ps]) => {
    const arms = ps.map((p) => docArms[`${n}/${p}`]);
    return [n, { score: uneven(arms, "1w"), wide: uneven(arms, "1wm") }];
  }),
);

const out = {
  tokens: { rows, segments, python, texts: tokens },
  screen: { seen: screen.seen.length, alone: screen.seen.filter((s) => s.aloneRight).length, none: screen.seen.filter((s) => s.noneRight).length, chosen: screen.chosen.length, used: docs.length },
  docs: { arms: docArms, placeTest: { seed: SEED, deals: DEALS, p: placeTest }, ranks: docs.map((r) => r.rank) },
  follow: { arms: marks(follow, docMark) },
  pairs: { arms: marks(pairs, pairMark(objects)) },
  bigDocs: { arms: marks(bigDocs, docMark) },
  bigPairs: { arms: marks(bigPairs, pairMark(objects)) },
  checks: {
    layout: marks(layout, pairMark(objects)),
    penalty: marks(penalty, pairMark(objects)),
    layoutPenalty: marks(layoutPenalty, pairMark(objects)),
    layoutFirst: marks(layoutFirst, pairMark(objects)),
    layoutFirstPenalty: marks(layoutFirstPenalty, pairMark(objects)),
    docsPenalty: marks(docsPenalty, docMark),
    bigFirst: marks(bigFirst, docMark),
    alone: marks(single, pairMark(objects)),
    docsAlone: marks(singleDocs, docMark),
    float: marks(float, pairMark(objects)),
  },
  time: { cpu: timed.cpu, threads: timed.threads, models },
  /* The window both models are published with. */
  modelWindow: settings["Qwen/Qwen2.5-0.5B-Instruct"].window,
  memory: { "Qwen2.5-7B": shape(config("qwen7b")), "Mistral 7B v0.3": shape(config("window/mistral")) },
  chat: {
    window: chat.window,
    system: chat.system,
    first: chat.turns.slice(0, 2).map((t) => ({ q: t.q, a: t.a.split(/(?<=[.!?:])\s/)[0].slice(0, 160) })),
    cap: CAP,
    third: chat.turns[2].q,
    turns: chat.turns.map((t) => ({ sent: t.sent, asked: t.asked, wrote: t.wrote, ended: t.why === "end" })),
    recall: chat.recall.map((r, i) => {
      must(pin.recall[i].q === r.q, "another question");
      return { ...r, pinned: pin.recall[i].pinned, pinnedRight: pin.recall[i].pinnedRight };
    }),
    blunt: { side: chat.blunt.side, kept: chat.blunt.kept, of: chat.blunt.of, holdsQuestion: chat.blunt.holdsQuestion },
    /* Two turns again with the model's own repetition penalty. */
    penalty: json("chatpenalty.json").map((t) => ({ turn: t.turn, wrote: t.wrote, ended: t.why === "end" })),
    room: { turn: chat.room.turn + 1, tokens: chat.room.tokens, asked: chat.turns[chat.room.turn].q, text: chat.room.text.trim(), full: { tokens: full.wrote } },
  },
};
writeFileSync(OUT, JSON.stringify(out) + "\n");
const rate = (s) => `${[...s].filter((c) => c === "1" || c === "w").length}/${s.length}`;
for (const [k, v] of Object.entries({ docs: out.docs, follow: out.follow, pairs: out.pairs, bigDocs: out.bigDocs, bigPairs: out.bigPairs })) console.log(k, Object.entries(v.arms).map(([a, x]) => `${a} ${rate(x.marks)}`).join("  "));
console.log(tokens, `${JSON.stringify(out).length} bytes`);
