/**
 * Generates public/data/multi.json
 *
 * AI engineer, chapter 27: multi-agent systems.
 *
 * The measuring is data/scripts/multi-agent.py; the plan, written and committed before any run
 * that counts, is at its top. This gathers its files from data/raw/cache/multi/, and chapter 23's
 * runs of the same model on the same 100 questions from data/raw/cache/agents/, and checks that
 * everything hangs together. It chooses nothing apart from the one question shown in the reel.
 *
 * Run: node data/scripts/build-multi.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const json = (dir, name) => JSON.parse(readFileSync(resolve(ROOT, "data/raw/cache", dir, name), "utf8"));
const OUT = resolve(ROOT, "public/data/multi.json");
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const N = 100;
const bit = (x) => (x ? "1" : "0");
const mean = (rows, f, d = 0) => Math.round(10 ** d * (rows.reduce((a, r) => a + f(r), 0) / rows.length)) / 10 ** d;
const median = (rows, f) => {
  const v = rows.map(f).sort((a, b) => a - b);
  return Math.round(5 * (v[N / 2 - 1] + v[N / 2])) / 10;
};
const SAFE = (t) =>
  !/\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy|zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian|war\b|killed|army|military)\w*/i.test(t);

const qs = json("agents", "questions.json").slice(0, N);
const raw = {
  one: json("agents", "arm-one-1.5b.json").slice(0, N),
  two: json("agents", "arm-two-1.5b.json").slice(0, N),
  agent: json("agents", "arm-agent-1.5b.json").slice(0, N),
  split: json("multi", "arm-split.json"),
  splitplus: json("multi", "arm-splitplus.json"),
};
const arms = {};
for (const [a, rows] of Object.entries(raw)) {
  must(rows.length === N, `${a}: ${N} rows`);
  arms[a] = { ok: rows.map((r) => bit(r.ok)).join(""), both: rows.map((r) => bit(r.both)).join(""), calls: mean(rows, (r) => r.calls, 1), tokensIn: mean(rows, (r) => r.in), tokensOut: mean(rows, (r) => r.out), seconds: median(rows, (r) => r.s) };
}

/* Not planned, model-free, after the runs (multi-agent.py seen): what the helpers read, and how much each smaller question repeats the question. */
const seenRows = json("multi", "seen.json");
must(seenRows.length === N && seenRows.every((x, i) => x.id === qs[i].id && x.both === raw.split[i].both), "seen.json lines up with the questions and the runs");
const seen = {
  distinct: mean(seenRows, (x) => x.distinct, 1),
  oneHelperBoth: seenRows.filter((x) => x.oneHelperBoth).length,
  q2Same: seenRows.filter((x) => x.q2Same).length,
  q1Most: seenRows.filter((x) => x.q1Repeats >= 0.8).length,
  q2Most: seenRows.filter((x) => x.q2Repeats >= 0.8).length,
};

/* The reel, picked after the runs to show a real split: the first question the team got right whose first smaller question repeats
   under half of the question's words, whose second repeats under four in five, and whose second carries helper 1's answer (the
   fact found first, handed on), with text that passes the lists. */
const at = qs.findIndex((q, i) => {
  const [q1, a1, q2] = raw.split[i].trace;
  return raw.split[i].ok && seenRows[i].q1Repeats < 0.5 && seenRows[i].q2Repeats < 0.8 && q2.toLowerCase().includes(a1.replace(/[.!]$/, "").toLowerCase()) && q1 !== q2 && [q.q, ...raw.split[i].trace, raw.split[i].a].every(SAFE) && raw.split[i].trace.every((t) => t.length < 180);
});
must(at >= 0, "a question for the reel");
const [q1, a1, q2, a2] = raw.split[at].trace;
const reel = { q: qs[at].q, gold: qs[at].answer, q1, a1, q2, a2, answer: raw.split[at].a, at };

/* Not planned: how many questions chapter 23's agent searched for at all (more than one model call). */
const agentSearched = raw.agent.filter((r) => r.calls > 1).length;

const out = { n: N, model: "Qwen2.5-1.5B-Instruct", arms, reel, agentSearched, seen };
writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
