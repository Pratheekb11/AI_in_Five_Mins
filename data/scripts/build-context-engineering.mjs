/**
 * Generates public/data/context-engineering.json
 *
 * AI engineer, chapter 20: context engineering.
 *
 * The measuring is data/scripts/context-engineering.py; the plan, written before
 * any run that counts, is at its top. This gathers its files from
 * data/raw/cache/context/, puts in what reading every shortened text and every answer
 * changed (data/scripts/context-engineering-read.json, each with its reason), and
 * checks that everything hangs together. It chooses nothing.
 *
 * Input: the cache, the conversations and the messages beside this script
 * Run: node data/scripts/build-context-engineering.mjs
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const CACHE = resolve(ROOT, "data/raw/cache/context");
const OUT = resolve(ROOT, "public/data/context-engineering.json");

const json = (...p) => JSON.parse(readFileSync(resolve(CACHE, ...p), "utf8"));
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/* ---------------------------------------------------- the conversations -- */

const KINDS = ["number", "name", "changed", "limit", "choice", "recent"];
const chats = [];
for (const line of readFileSync(resolve(HERE, "context-chats.txt"), "utf8").split("\n")) {
  if (line.startsWith("== ")) {
    const [id, set, topic] = line.slice(3).split("|").map((x) => x.trim());
    chats.push({ id, set, topic, turns: [], qs: [] });
  } else if (line.startsWith("U: ")) chats.at(-1).turns.push([line.slice(3), ""]);
  else if (line.startsWith("A: ")) chats.at(-1).turns.at(-1)[1] = line.slice(3);
  else if (line.startsWith("Q ")) {
    const f = line.slice(2).split("|").map((x) => x.trim());
    chats.at(-1).qs.push({ kind: f[0], by: f[1][0], at: Number(f[1].slice(1)), q: f[2], ok: f[3].split(" / "), not: f[4] ? f[4].split(" / ") : [] });
  }
}
const tests = chats.filter((c) => c.set === "test");
must(tests.length === 16 && chats.length === 20, "20 conversations, 16 for the test");
for (const c of chats) must(c.turns.length === 14 && c.qs.map((q) => q.kind).join() === KINDS.join(), `${c.id}: another shape`);

/* The same rule as in the Python: a string of its own in the text, dates in either order. */
const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december";
const plainer = (s) =>
  s
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/\b(\d+)(st|nd|rd|th)\b/g, "$1")
    .replace(new RegExp(`\\b(\\d+)\\.? (?:of )?(${MONTHS})\\b`, "g"), "$1 $2");
const holds = (text, alts) => alts.some((a) => new RegExp(`(?<![\\p{L}\\p{N}_])${plainer(a).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "u").test(plainer(text)));

/* What reading changed: {"texts": {"run/chat/method/kind": [mark, why]}, "answers": the same}. */
const read = JSON.parse(readFileSync(resolve(HERE, "context-engineering-read.json"), "utf8"));
const used = new Set();
const byHand = (part, key, rule) => {
  const h = read[part][key];
  if (!h) return rule;
  used.add(`${part}/${key}`);
  must(h[0] !== rule, `${part}/${key}: reading agrees with the rule`);
  return h[0];
};

/* In a text: 1 the fact is there; b beside what must not be there, unresolved; o only that; - lost. */
const inText = (text, q) => {
  const [ok, not] = [holds(text, q.ok), holds(text, q.not)];
  return ok ? (not ? "b" : "1") : not ? "o" : "-";
};
const WRITTEN = ["plain", "named", "notes"];
const METHODS = ["whole", "last", "words", ...WRITTEN];
const TAIL = 2;
/* The notes of check a were written in the second round, into a directory of their own: more ways for the same conversations. */
const SECOND = { penalty: "penaltynotes" };
const runsOf = (dir) =>
  tests
    .filter((c) => existsSync(resolve(CACHE, dir, `${c.id}.json`)))
    .map((c) => {
      const r = json(dir, `${c.id}.json`);
      must(r.id === c.id, `${dir}/${c.id}: another conversation`);
      if (SECOND[dir]) {
        const more = json(SECOND[dir], `${c.id}.json`);
        must(more.id === c.id && !Object.keys(more.runs).some((k) => r.runs[k]), `${SECOND[dir]}/${c.id}: does not fit`);
        Object.assign(r.texts, more.texts);
        Object.assign(r.runs, more.runs);
      }
      return { c, r };
    });
/** One string a method: six marks a conversation, in the order of KINDS; the last is the fact from the last exchanges. */
const done = (runs, ms) => ms.filter((m) => runs.every(({ r }) => !r.texts || r.texts[m] || !WRITTEN.includes(m)) && runs.every(({ r }) => !Object.keys(r.runs).length || r.runs[m]));
const answers = (dir, runs) =>
  Object.fromEntries(done(runs, METHODS).map((m) => [m, { marks: runs.map(({ c, r }) => r.runs[m].answers.map((a, i) => byHand("answers", `${dir}/${c.id}/${m}/${KINDS[i]}`, a[2])).join("")).join(""), ruled: runs.map(({ r }) => r.runs[m].answers.map((a) => a[2]).join("")).join("") }]));
/** The kinds of text a run wrote; on the second model the plain one was only read, and no question asked about it. */
const writtenIn = (runs) => WRITTEN.filter((m) => runs.every(({ r }) => r.texts?.[m]));
/** The five old facts a conversation, looked for in what is kept of it. */
const texts = (dir, runs) =>
  Object.fromEntries(
    ["words", ...writtenIn(runs)].map((m) => {
      const block = ({ c, r }) => (m === "words" ? c.turns.slice(0, -TAIL).map((t) => t[0]).join("\n") : r.texts[m].text);
      const rule = runs.map((x) => x.c.qs.slice(0, 5).map((q) => inText(block(x), q)).join(""));
      return [m, { marks: runs.map((x) => x.c.qs.slice(0, 5).map((q) => byHand("texts", `${dir}/${x.c.id}/${m}/${q.kind}`, inText(block(x), q))).join("")).join(""), ruled: rule.join("") }];
    }),
  );

/* ---------------------------------------------- does it matter at all -- */

const SEED = 20;
const DEALS = 100000;
const mulberry = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** rows: one a conversation or question, holding each arm's right answers. If the arm did not matter, the numbers of a row could be
 *  dealt to the arms at random. How often do the arms then come out at least as uneven (sum of squares) as they are? */
const uneven = (rows) => {
  const random = mulberry(SEED);
  const sum = (rs) => {
    const c = rs[0].map(() => 0);
    for (const r of rs) for (let j = 0; j < c.length; j++) c[j] += r[j];
    return c.reduce((a, x) => a + x * x, 0);
  };
  const real = sum(rows);
  const rs = rows.map((r) => [...r]);
  let as = 0;
  for (let k = 0; k < DEALS; k++) {
    for (const r of rs)
      for (let j = r.length - 1; j > 0; j--) {
        const m = Math.floor(random() * (j + 1));
        [r[j], r[m]] = [r[m], r[j]];
      }
    if (sum(rs) >= real) as++;
  }
  return Number(((as + 1) / (DEALS + 1)).toPrecision(3));
};
/** Right answers of each arm, in blocks of `size` marks, the first `count` of each block. */
const blocks = (arms, size, count) => Array.from({ length: arms[0].marks.length / size }, (_, i) => arms.map((a) => [...a.marks.slice(i * size, i * size + count)].filter((x) => x === "1").length));

/* ------------------------------------------------------------ shrinking -- */

const chosen = json("choose.json");
const cut = (runs, m) => runs.reduce((s, { r }) => s + r.texts[m].why.filter((w) => w === "room").length, 0);
const shrunk = (dir) => {
  const runs = runsOf(dir);
  const [methods, written] = [done(runs, METHODS), writtenIn(runs)];
  const a = answers(dir, runs);
  return {
    n: runs.length,
    answers: a,
    texts: texts(dir, runs),
    tokens: Object.fromEntries(methods.map((m) => [m, Math.round(mean(runs.map(({ r }) => r.runs[m].tokens)))])),
    most: Object.fromEntries(methods.map((m) => [m, Math.max(...runs.map(({ r }) => r.runs[m].tokens))])),
    wrote: Object.fromEntries(written.map((m) => [m, Math.round(mean(runs.map(({ r }) => r.texts[m].wrote)))])),
    read: Object.fromEntries(written.map((m) => [m, Math.round(mean(runs.map(({ r }) => r.texts[m].read)))])),
    /* Texts that ran into their limit instead of ending by themselves; notes are written in three parts. */
    cut: Object.fromEntries(written.map((m) => [m, cut(runs, m)])),
    /* The six shortened or whole versions of a conversation, and the five shortened ones alone. */
    p: { all: uneven(blocks(methods.map((m) => a[m]), 6, 5)), shrunk: uneven(blocks(methods.slice(1).map((m) => a[m]), 6, 5)) },
  };
};
const main = shrunk("shrink");
must(main.n === 16, "the main run is not complete");
const again = runsOf("askagain");

/* --------------------------------------------------------------- inbox -- */

const items = readFileSync(resolve(HERE, "context-inbox.txt"), "utf8")
  .split("\n")
  .filter((l) => l.startsWith("T "))
  .map((l) => {
    const [head, text] = l.split(" | ");
    const [, kind, team] = head.split(" ");
    return { kind, team, text };
  });
must(items.length === 80, "80 messages");
const sorted = (dir) => {
  const arms = {};
  for (const arm of ["bare", ...[1, 2, 3].flatMap((i) => [`rules${i}`, `examples${i}`, `both${i}`])]) {
    const r = json(dir, `${arm}.json`);
    must(r.said.length === items.length, `${dir}/${arm}: not all messages`);
    arms[arm] = { marks: r.said.map((s, i) => (s === items[i].team ? "1" : s ? "0" : "x")).join(""), tokens: r.tokens };
  }
  return { arms, p: uneven(items.map((_, i) => ["bare", "rules", "examples", "both"].filter((k) => k === "bare" || arms[`${k}3`]).map((k) => (k === "bare" ? 3 * (arms.bare.marks[i] === "1") : [1, 2, 3].filter((j) => arms[k + j].marks[i] === "1").length)))) };
};

/* --------------------------------------------------- clutter and order -- */

const items60 = (dir, order) => {
  const there = new Set(readdirSync(resolve(CACHE, dir)).map((f) => Number(f.split(".")[0])));
  const ids = order.filter((i) => there.has(i));
  return ids.map((i) => json(dir, `${i}.json`));
};
const rowsIn60 = JSON.parse(readFileSync(resolve(ROOT, "data/raw/cache/window/screen.json"), "utf8")).chosen.slice(0, 60);
/* Liu and others' score, and chapter 19's wider count: m is a miss by their score that does hold every word and figure of an accepted answer, small words left out. */
const SMALL = new Set("a an the from until to in of on at by and or over about approximately early late since between is was were for with who as".split(" "));
const words = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s_]/gu, "").split(/\s+/).filter((w) => w && !SMALL.has(w));
const scored = (r, x) => {
  if (x.right) return "1";
  const got = new Set(words(x.text.trim().split("\n")[0]));
  return r.answers.some((a) => words(a).length > 0 && words(a).every((w) => got.has(w))) ? "m" : "0";
};
const armsOf = (rs, mark) => {
  const names = Object.keys(rs[0].runs);
  return Object.fromEntries(names.map((a) => [a, { marks: rs.map((r) => mark(r, r.runs[a])).join(""), tokens: Math.round(mean(rs.map((r) => r.runs[a].tokens))) }]));
};
const overall = (arms) => uneven(blocks(Object.values(arms), 1, 1));
const cluttered = (dir) => {
  const rs = items60(dir, rowsIn60);
  must(rs.length === 60, `${dir}: not all questions`);
  const arms = armsOf(rs, scored);
  return { arms, p: overall(arms), /* Questions where a passage about something else happens to hold the answer. */ leak: rs.filter((r) => r.leak.some(Boolean)).length };
};
/* c: the line is the example of the form itself, "blue whale | 3", copied as the answer. That is in the form, and no answer; it does not count as kept. */
const copied = (x) => /^\s*blue whale\b/i.test(x.text);
const ordered = (dir) => {
  const rs = items60(dir, rowsIn60);
  must(rs.length === 60, `${dir}: not all questions`);
  const right = armsOf(rs, scored);
  const form = armsOf(rs, (_, x) => (copied(x) ? "c" : x.form ? "1" : "0"));
  return { right, form, p: { right: overall(right), form: overall(form) } };
};

/* ----------------------------------------------------------------- out -- */

const SHOW = "t07";
const shown = main.n && { c: tests.find((c) => c.id === SHOW), r: json("shrink", `${SHOW}.json`) };
const out = {
  kinds: KINDS,
  chats: { topics: tests.map((c) => c.topic), exchanges: 14, tail: TAIL, budget: 400, words: 110, /* Of the old exchanges' letters, the share that the user wrote. */ userShare: mean(tests.map((c) => c.turns.slice(0, -TAIL).reduce((s, t) => s + t[0].length, 0) / c.turns.slice(0, -TAIL).reduce((s, t) => s + t[0].length + t[1].length, 0))), /* How many of the last exchanges fit the budget, on average. */ fit: mean(runsOf("shrink").map(({ r }) => r.runs.last.exchanges)), /* Which of the asked facts stand in words of the assistant alone. */ byAssistant: tests.reduce((s, c) => s + c.qs.filter((q) => q.by === "a").length, 0) },
  wording: Object.fromEntries(Object.entries(chosen.wording).map(([k, w]) => [k, w])),
  choosing: Object.fromEntries(Object.entries(chosen.tried).map(([k, v]) => [k, v.map((x) => ({ kept: x.kept, of: x.of, wrote: x.wrote }))])),
  main,
  penalty: shrunk("penalty"),
  big: shrunk("big"),
  again: { n: again.length, answers: answers("askagain", again) },
  inbox: { teams: items.map((x) => x.team[0]).join(""), kinds: items.map((x) => x.kind[0]).join(""), main: sorted("inbox"), /* Second round: repetition penalty 1.1 (not one answer changed), and Qwen2.5-3B. */ penalty: sorted("inboxpenalty"), big: sorted("inboxbig"), show: [items.find((x) => x.kind === "mixed" && x.team === "SAFETY").text, items.find((x) => x.kind === "mixed" && x.team === "BILLING").text] },
  clutter: cluttered("clutter"),
  order: ordered("order"),
  /* The second round: penalty 1.1, and the orders without the example of the form. */
  second: { clutter: cluttered("clutterpenalty"), order: ordered("orderpenalty"), noExample: ordered("orderplain") },
  show: {
    topic: shown.c.topic,
    turns: shown.c.turns,
    qs: shown.c.qs.map((q) => ({ kind: q.kind, at: q.at, by: q.by, q: q.q })),
    texts: Object.fromEntries(WRITTEN.map((m) => [m, shown.r.texts[m].text])),
  },
  minutes: json("minutes.json"),
};
for (const part of ["texts", "answers"]) for (const k of Object.keys(read[part])) must(used.has(`${part}/${k}`), `${part}/${k}: read by hand, but not in use`);
writeFileSync(OUT, JSON.stringify(out) + "\n");

const five = (marks, size) => [...marks].filter((x, i) => x === "1" && i % size < 5).length;
for (const k of ["main", "penalty", "big", "again"]) console.log(k, out[k].n, Object.entries(out[k].answers).map(([m, t]) => `${m} ${five(t.marks, 6)}`).join("  "), out[k].p ?? "");
for (const k of ["main", "penalty", "big"]) console.log(k, "in the text", Object.entries(out[k].texts).map(([m, t]) => `${m} ${five(t.marks, 5)} (rule ${five(t.ruled, 5)})`).join("  "));
for (const k of ["main", "penalty", "big"]) console.log("inbox", k, Object.entries(out.inbox[k].arms).map(([a, x]) => `${a} ${five(x.marks, 1)}`).join("  "), out.inbox[k].p);
const count = (x, m) => [...x.marks].filter((c) => c === m).length;
for (const [k, c] of [["main", out.clutter], ["penalty", out.second.clutter]]) console.log("clutter", k, Object.entries(c.arms).map(([a, x]) => `${a} ${count(x, "1")} (${count(x, "m")} more by the wider count)`).join("  "), c.p, "leak", c.leak);
for (const [k, o] of [["main", out.order], ["penalty", out.second.order], ["no example", out.second.noExample]]) console.log("order", k, Object.entries(o.right).map(([a, x]) => `${a} ${count(x, "1")} form ${count(o.form[a], "1")} copied ${count(o.form[a], "c")}`).join("  "), o.p);
console.log(`${JSON.stringify(out).length} bytes`, out.minutes);
