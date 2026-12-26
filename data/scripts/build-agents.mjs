/**
 * Generates public/data/agents.json
 *
 * AI engineer, chapter 23: what an agent is.
 *
 * The measuring is data/scripts/agents.py; the plan, written before any run that counts, is at
 * its top. This gathers its files from data/raw/cache/agents/ and checks that everything hangs
 * together. It chooses nothing, apart from the one run shown in the reel, named below.
 *
 * Run: node data/scripts/build-agents.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const CACHE = resolve(ROOT, "data/raw/cache/agents");
const OUT = resolve(ROOT, "public/data/agents.json");
const json = (name) => JSON.parse(readFileSync(resolve(CACHE, name), "utf8"));
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const bit = (x) => (x ? "1" : "0");
const mean = (rows, k, d = 0) => Math.round(10 ** d * (rows.reduce((a, r) => a + r[k], 0) / rows.length)) / 10 ** d;
/* Model text shown on the page must pass the same lists as src/lib/dataSafety.test.ts. */
const SAFE = (t) =>
  !/\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy|zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i.test(t) && !/(fuck|cunt|n[i1]gg|whore|retard|asshole)/i.test(t);

const qs = json("questions.json");
must(qs.length === 200, "200 questions");

const marks = (rows, n) => {
  must(rows.length === n, `${n} rows, got ${rows.length}`);
  return {
    ok: rows.map((r) => bit(r.ok)).join(""),
    f1: rows.map((r) => bit(r.f1 >= 0.5)).join(""),
    both: rows.map((r) => bit(r.both)).join(""),
    tokensIn: mean(rows, "in"),
    tokensOut: mean(rows, "out"),
    seconds: mean(rows, "s", 1),
    calls: mean(rows, "calls", 2),
  };
};

const raw = {};
const arms = {};
for (const a of ["closed", "one", "two", "agent"]) {
  raw[a] = json(`arm-${a}-1.5b.json`);
  arms[a] = marks(raw[a], 200);
}
must(!arms.closed.both.includes("1"), "closed book sees no paragraph");

/* The agent: how often it searched, how many times, why it stopped. */
const ag = raw.agent;
const searches = {};
for (const r of ag) {
  const n = (r.trace ?? []).filter((t) => t !== null).length;
  searches[n] = (searches[n] ?? 0) + 1;
}
const stops = {};
for (const r of ag) stops[r.stop] = (stops[r.stop] ?? 0) + 1;
const searchedBits = ag.map((r) => bit((r.trace ?? []).some((t) => t !== null))).join("");
const agent = {
  searched: searchedBits,
  searches,
  stops,
  unreadable: ag.reduce((a, r) => a + (r.bad ?? 0), 0),
  okSearched: ag.filter((r) => r.ok && (r.trace ?? []).some((t) => t !== null)).length,
  okNot: ag.filter((r) => r.ok && !(r.trace ?? []).some((t) => t !== null)).length,
};

/* The check: Qwen2.5-3B on the first 100, the agent and one search. */
const check = {};
for (const a of ["one", "agent"]) {
  const rows = json(`arm-${a}-3b.json`);
  check[a] = marks(rows, 100);
  if (a === "agent") {
    check.searched = rows.map((r) => bit((r.trace ?? []).some((t) => t !== null))).join("");
    const s = {};
    for (const r of rows) {
      const n = (r.trace ?? []).filter((t) => t !== null).length;
      s[n] = (s[n] ?? 0) + 1;
    }
    check.searches = s;
  }
}

/* The reel: question 124 of the draw, chosen because it is harmless, needs two facts (whose father, then when he died) and the agent got it in one search. */
const SHOW = 124;
const run = ag[SHOW];
must(run.ok && run.trace.length === 1 && run.log.length === 4, "the reel's run is one search, then the answer");
const show = {
  q: qs[SHOW].q,
  gold: qs[SHOW].answer,
  call: run.log[1].content.replace(/<\/?tool_call>/g, "").trim(),
  query: run.trace[0],
  found: run.log[2].content.split("\n\n")[0].slice(0, 160),
  answer: run.a,
};
for (const t of Object.values(show)) must(SAFE(t), `shown text passes the lists: ${t}`);

/* Six questions with what each arm answered, the first six of the draw that pass the lists. */
const examples = [];
for (let i = 0; i < 200 && examples.length < 6; i++) {
  const e = { q: qs[i].q, gold: qs[i].answer, closed: raw.closed[i].a.slice(0, 140), one: raw.one[i].a.slice(0, 140), two: raw.two[i].a.slice(0, 140), agent: raw.agent[i].a.slice(0, 140), searched: (raw.agent[i].trace ?? []).length > 0 };
  if (Object.values(e).every((x) => typeof x !== "string" || SAFE(x))) examples.push({ ...e, ok: { closed: raw.closed[i].ok, one: raw.one[i].ok, two: raw.two[i].ok, agent: raw.agent[i].ok } });
}

const out = {
  n: 200,
  nCheck: 100,
  library: json("library.json").length,
  models: { main: "Qwen2.5-1.5B-Instruct", check: "Qwen2.5-3B-Instruct" },
  arms,
  agent,
  check,
  show,
  examples,
};
writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
