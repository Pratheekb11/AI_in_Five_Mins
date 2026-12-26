/**
 * Generates public/data/retrieval.json
 *
 * AI engineer, chapter 21: retrieval.
 *
 * The measuring is data/scripts/retrieval.py; the plan, written before any run
 * that counts, is at its top, with the two checks added later and their moments.
 * This gathers its files from data/raw/cache/retrieval/ and checks that
 * everything hangs together. It chooses nothing. (If hand marks are ever added,
 * they go in data/scripts/retrieval-read.json, each with its reason.)
 *
 * Input: the cache
 * Run: node data/scripts/build-retrieval.mjs
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const CACHE = resolve(ROOT, "data/raw/cache/retrieval");
const OUT = resolve(ROOT, "public/data/retrieval.json");

const json = (name) => JSON.parse(readFileSync(resolve(CACHE, name), "utf8"));
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};

const BUDGET = 512;
const CUTS = ["w32", "w64", "w128", "w256", "w512", "o128", "s128"];
const SEARCHES = ["keywords", "meaning", "both", "reorder", "meaning2"];
const SETTINGS = ["none", "gold", "keywords-w128", "meaning-w128", "both-w128", "reorder-w128", "both-w32", "both-w512", "crowd"];

const corpus = (c) => {
  const info = json(`info-${c}.json`);
  const ranks = json(`ranks-${c}.json`);
  const qs = json(`questions-${c}.json`);
  must(info.questions === qs.length, `${c}: questions`);
  for (const cut of CUTS) {
    must(info.cut[cut], `${c}: no ${cut}`);
    for (const s of ["keywords", "meaning", "both"]) must(ranks[cut][s]?.length === qs.length, `${c} ${cut} ${s}: one rank a question`);
    for (const s of Object.keys(ranks[cut])) {
      must(SEARCHES.includes(s), `${c} ${cut}: unknown search ${s}`);
      for (const r of ranks[cut][s]) must(Number.isInteger(r) && r >= 0 && r <= 100, `${c} ${cut} ${s}: rank ${r}`);
      /* a question whose evidence is cut by a border can be found by no search at that cutting */
      must(ranks[cut][s].filter((r) => r > 0).length <= qs.length - info.cut[cut].split, `${c} ${cut} ${s}: more found than can be`);
    }
  }
  return { info, ranks, qs };
};

const A = corpus("A");
const B = corpus("B");
must(A.qs.length === 1000 && B.qs.length === 43, "1,000 and 43 questions");
must(A.info.docs === 48, "48 articles");
must(A.ranks.w128.reorder.length === 1000 && B.ranks.w128.reorder.length === 43, "reordered at 128 words, all questions");
for (const cut of ["w64", "w256"]) must(A.ranks[cut].reorder.length === 300 && B.ranks[cut].reorder.length === 43, `reordered at ${cut}: 300 and 43`);

/* --------------------------------------------------------------- answers -- */

const answers = json("answers-A.json");
const read = existsSync(resolve(HERE, "retrieval-read.json")) ? JSON.parse(readFileSync(resolve(HERE, "retrieval-read.json"), "utf8")) : {};
const used = new Set();
/* SQuAD's own normalisation, as in the Python, and its token F1: the wider count. */
const norm = (t) =>
  t
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(a|an|the)\b/g, " ")
    .split(/\s+/)
    .filter(Boolean);
const f1 = (pred, gold) => {
  const [p, g] = [norm(pred), norm(gold)];
  const left = new Map();
  for (const w of g) left.set(w, (left.get(w) ?? 0) + 1);
  let same = 0;
  for (const w of p)
    if (left.get(w)) {
      same++;
      left.set(w, left.get(w) - 1);
    }
  return same === 0 ? 0 : (2 * same) / (p.length + g.length);
};
const ans = {};
for (const s of SETTINGS) {
  const rows = answers[s];
  must(rows?.length === 300, `answers ${s}: 300`);
  const marks = rows.map((r, i) => {
    const key = `${s}/${i}`;
    if (read[key]) {
      used.add(key);
      must(read[key][0] !== (r.ok ? "1" : "0"), `${key}: reading agrees with the rule`);
      return read[key][0];
    }
    return r.ok ? "1" : "0";
  });
  ans[s] = {
    marks: marks.join(""),
    ruled: rows.map((r) => (r.ok ? "1" : "0")).join(""),
    found: rows.map((r) => (r.found === null ? "-" : r.found ? "1" : "0")).join(""),
    /* Wider: also an answer whose token F1 against some accepted answer is at least 0.5. */
    wide: rows.map((r, i) => (marks[i] === "1" || Math.max(...A.qs[i].answers.map((g) => f1(r.a, g))) >= 0.5 ? "1" : "0")).join(""),
    tokens: Math.round(rows.reduce((a, r) => a + r.tokens, 0) / rows.length),
    words: Math.round(rows.reduce((a, r) => a + r.words, 0) / rows.length),
  };
  /* what was found must agree with the ranks of the same search */
  if (s === "crowd") ans[s].place = rows.map((r) => r.place).join("");
  if (s.includes("-w")) {
    const [m, cut] = s.split("-");
    const k = BUDGET / Number(cut.slice(1));
    rows.forEach((r, i) => must(r.found === (A.ranks[cut][m][i] > 0 && A.ranks[cut][m][i] <= k), `answers ${s} ${i}: found disagrees with the rank`));
  }
}
for (const k of Object.keys(read)) must(used.has(k), `retrieval-read.json: ${k} matches no answer`);

/* ------------------------------------------------------------ reworded -- */

const reworded = existsSync(resolve(CACHE, "reworded-ranks-A.json")) ? json("reworded-ranks-A.json") : null;
const rewordedText = existsSync(resolve(CACHE, "reworded-A.json")) ? json("reworded-A.json") : null;
if (reworded) for (const s of ["keywords", "meaning", "both", "reorder"]) must(reworded.ranks[s].length === 300, `reworded ${s}: 300`);

/* ------------------------------------------------- one question to show -- */

/* What the page shows of Wikipedia and of the model must pass the same lists as src/lib/dataSafety.test.ts. */
const BLOCKED = /\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy)\w*/i;
const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian|war\b|death|plague|church|religio|protestant|luther|khan|empire|imperial)\w*/i;
const clean = (...t) => t.every((x) => !BLOCKED.test(x) && !SENSITIVE.test(x));

const docs = json("docs-A.json");
const words = (q) => docs[q.doc].words;
const around = (q, size) => {
  const s = Math.floor(q.ev[0] / size) * size;
  return { start: s - q.ev[0], text: words(q).slice(s, s + size).join(" ") };
};
/* The first question of the draw, in a harmless article, whose short answer every search at 128 words put first. */
const showAt = A.qs.findIndex((q, i) => ["keywords", "meaning", "both", "reorder"].every((m) => A.ranks.w128[m][i] === 1) && q.ev[1] - q.ev[0] < 4 && clean(docs[q.doc].title, q.q, around(q, 512).text));
must(showAt >= 0, "a question to show");
const sq = A.qs[showAt];

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
const out = {
  budget: BUDGET,
  depth: 100,
  rerankDepth: 30,
  answered: 300,
  models: { meaning: "all-MiniLM-L6-v2", meaning2: "bge-small-en-v1.5", reorder: "ms-marco-MiniLM-L6-v2", answers: "Qwen2.5-0.5B-Instruct", reword: "Qwen2.5-1.5B-Instruct" },
  corpora: {
    A: { docs: A.info.docs, words: A.info.words, questions: A.qs.length },
    B: { docs: 1, words: B.info.words, questions: B.qs.length, title: B.info.titles[0] },
  },
  cuts: { A: A.info.cut, B: B.info.cut },
  ranks: { A: A.ranks, B: B.ranks },
  spans: { A: A.qs.map((q) => q.ev[1] - q.ev[0] + 1), B: B.qs.map((q) => q.ev[1] - q.ev[0] + 1) },
  /* Where the answer starts in its piece of 512 words, in quarters: 0 is the first 128 words. Windows start at 0 in each article, so this is the word's place modulo 512. */
  quarter: { A: A.qs.map((q) => Math.floor((q.ev[0] % 512) / 128)).join("") },
  /* Words a piece holds on average, by cutting: whole sentences fall short of 128. */
  meanWords: Object.fromEntries(CUTS.map((c) => [c, Math.round(A.info.words / A.info.cut[c].pieces)])),
  answers: ans,
  /* The first six of the 300 whose question, accepted answers and every answer pass the lists. */
  examples: A.qs
    .slice(0, 300)
    .map((q, i) => ({ q: q.q, accepted: q.answers, i, ...Object.fromEntries(SETTINGS.map((s) => [s, answers[s][i].a])) }))
    .filter((e) => clean(e.q, ...e.accepted, ...SETTINGS.map((s) => e[s])))
    .slice(0, 6),
  /* The first answer, in any setting, that the rule marks wrong and the wider count right, to show what the wider count is for. */
  nearMiss: (() => {
    for (let i = 0; i < 300; i++)
      for (const s of SETTINGS) {
        const a = ans[s];
        /* right in other forms: every word of an accepted answer has a word in the answer with the same first five letters, and little else is said */
        const [said, acc] = [norm(answers[s][i].a), norm(A.qs[i].answers[0])];
        const close = acc.every((w) => said.some((x) => x.slice(0, 5) === w.slice(0, 5))) && said.length <= acc.length + 2;
        if (a.marks[i] === "0" && a.wide[i] === "1" && close && clean(answers[s][i].a, ...A.qs[i].answers)) return { said: answers[s][i].a, accepted: A.qs[i].answers[0] };
      }
    throw new Error("no near miss");
  })(),
  reworded: reworded && rewordedText ? { ranks: reworded.ranks, overlap: reworded.overlap, kept: reworded.kept, show: rewordedText
          .map((r, i) => ({ was: A.qs[i].q, now: r.q, gives: r.gives }))
          .filter((r) => clean(r.was, r.now))
          .slice(0, 6) } : null,
  show: {
    title: docs[sq.doc].title,
    q: sq.q,
    answer: sq.answers[0],
    evidence: words(sq).slice(sq.ev[0], sq.ev[1] + 1).join(" "),
    pieces: Object.fromEntries([32, 128, 512].map((n) => [n, around(sq, n)])),
    ranks: pick(Object.fromEntries(["keywords", "meaning", "both", "reorder"].map((m) => [m, A.ranks.w128[m][showAt]])), ["keywords", "meaning", "both", "reorder"]),
  },
};

writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
