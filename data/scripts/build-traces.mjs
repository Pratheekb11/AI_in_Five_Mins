/**
 * Generates public/data/traces.json
 *
 * AI engineer, chapter 31: observability and the feedback loop.
 *
 * The measuring is data/scripts/traces.py; the plan, written and committed before the fix was run, is
 * at its top. This gathers its files from data/raw/cache/traces/, with chapter 23's runs from
 * data/raw/cache/agents/, and checks that everything hangs together.
 *
 * Run: node data/scripts/build-traces.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const json = (p) => JSON.parse(readFileSync(resolve(ROOT, p), "utf8"));
const OUT = resolve(ROOT, "public/data/traces.json");
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const SAFE = (t) =>
  !/\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy|zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|killer|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian|war\b|killed|army|military)\w*/i.test(t);

const KINDS = ["right", "no search", "not found", "found, missed"];
const kind = (r) => (r.ok ? "right" : !(r.trace || []).some((t) => t !== null) ? "no search" : !r.both ? "not found" : "found, missed");
const qs = json("data/raw/cache/agents/questions.json");
const agent15 = json("data/raw/cache/agents/arm-agent-1.5b.json");
const agent3 = json("data/raw/cache/agents/arm-agent-3b.json").slice(0, 100);
const one15 = json("data/raw/cache/agents/arm-one-1.5b.json");
const two15 = json("data/raw/cache/agents/arm-two-1.5b.json");
const sort = json("data/raw/cache/traces/sort.json");
const fix = json("data/raw/cache/traces/fix.json");
must(sort["1.5b"].length === 200 && sort["3b"].length === 100 && fix.length === 200, "row counts");
must(sort["1.5b"].every((k, i) => k === kind(agent15[i])) && sort["3b"].every((k, i) => k === kind(agent3[i])), "the sort matches the stored runs");
const tally = (ks) => Object.fromEntries(KINDS.map((k) => [k, ks.filter((x) => x === k).length]));
const cut = (t) => (t.length > 160 ? `${t.slice(0, Math.max(t.lastIndexOf(" ", 158), 120))} …` : t);
const bits = (rows) => rows.map((r) => (r.ok ? "1" : "0")).join("");

/* More checks: the rows line up with the questions, the fix was made as planned in every run, and right is chapter 23's rule. */
must(one15.length === 200 && two15.length === 200, "200 rows for one and two searches");
must(fix.every((r, i) => r.log?.[0]?.content?.startsWith(qs[i].q) && agent15[i].log?.[0]?.content?.startsWith(qs[i].q)), "rows line up with the questions");
must(fix.every((r, i) => r.trace?.[0] === qs[i].q), "the first search, with the question, was made in every fixed run");
const big = ["no search", "not found", "found, missed"].reduce((a, b) => (tally(sort["1.5b"])[b] > tally(sort["1.5b"])[a] ? b : a));
must(fix.every((r) => r.fix === big), "every fixed run used the plan's fix for the biggest kind");

/* The record shown in the reel, picked after the runs: the first 1.5B run after question 0 (chapters 28 and 29 showed it) that
   searched and was right, whose text passes the lists. A right run, so the reel shows no kind of failure. */
const at = qs.findIndex((q, i) => i > 0 && agent15[i].ok && (agent15[i].trace || []).some((t) => t) && SAFE(q.q) && SAFE(agent15[i].a) && agent15[i].trace.every((t) => !t || SAFE(t)));
must(at >= 0, "a question for the reel");
const reel = { q: qs[at].q, gold: qs[at].answer, answer: cut(agent15[at].a), searches: agent15[at].trace.filter((t) => t).slice(0, 3), at };

const out = {
  n: 200,
  fix: big,
  kinds: { "1.5b": tally(sort["1.5b"]), "3b": tally(sort["3b"]) },
  after: tally(fix.map(kind)),
  ok: { agent: bits(agent15), fix: bits(fix), one: bits(one15), two: bits(two15) },
  reel,
};
writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
