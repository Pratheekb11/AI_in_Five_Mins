/**
 * Generates public/data/disclosure.json
 *
 * AI engineer, chapter 26: skills, MCP and progressive disclosure.
 *
 * The measuring is data/scripts/disclosure.py; the plan, written and committed before any run
 * that counts, is at its top. This gathers its files from data/raw/cache/disclosure/ and checks
 * that everything hangs together. It chooses nothing apart from the one request shown in the reel.
 *
 * Run: node data/scripts/build-disclosure.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const CACHE = resolve(ROOT, "data/raw/cache/disclosure");
const OUT = resolve(ROOT, "public/data/disclosure.json");
const json = (name) => JSON.parse(readFileSync(resolve(CACHE, name), "utf8"));
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const bit = (x) => (x ? "1" : "0");
const mean = (rows, f, d = 0) => Math.round(10 ** d * (rows.reduce((a, r) => a + f(r), 0) / rows.length)) / 10 ** d;
const SAFE = (t) =>
  !/\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy|zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i.test(t) && !/(fuck|cunt|n[i1]gg|whore|retard|asshole)/i.test(t);

const arms = {};
const raw = {};
for (const a of ["all", "names", "names3"]) {
  raw[a] = json(`arm-${a}.json`);
  must(raw[a].length === 200, `${a}: 200 rows`);
  for (const r of raw[a]) if (r.right) must(r.called && r.json, "a right call parses (the leaderboard accepts some that break the schema, as in chapter 22)");
  arms[a] = {
    right: raw[a].map((r) => bit(r.right)).join(""),
    hit: raw[a].map((r) => bit(r.hit)).join(""),
    called: raw[a].map((r) => bit(r.called)).join(""),
    tokens: mean(raw[a], (r) => r.tokens),
    seconds: mean(raw[a], (r) => r.s, 1),
    /* the median too: the up-front arm overlapped other work on this computer for part of its run, so its mean is inflated */
    median: Math.round(5 * [...raw[a].map((r) => r.s)].sort((x, y) => x - y).slice(99, 101).reduce((x, y) => x + y, 0)) / 10,
    picked: a === "all" ? null : mean(raw[a], (r) => r.picked.length, 2),
    none: a === "all" ? null : raw[a].filter((r) => r.picked.length === 0).length,
  };
}

/* The reel: the first request whose step 1 named the right function and whose call was right, and whose text passes the lists. */
const reqs = json("requests.json");
must(reqs.length === 200, "200 requests");
const reelAt = raw.names.findIndex((r, i) => r.right && r.hit && raw.all[i].right && SAFE(reqs[i].q) && reqs[i].q.length < 160 && SAFE(r.step1) && SAFE(r.text) && reqs[i].menu.every(([n, t]) => SAFE(n) && SAFE(t)));
must(reelAt >= 0, "a request for the reel");
const reel = { q: reqs[reelAt].q, menu: reqs[reelAt].menu.filter(([n], j, all) => n === reqs[reelAt].want || all.slice(0, j).filter(([m]) => m !== reqs[reelAt].want).length < 4).map(([n, t]) => `${n}: ${t}`), more: reqs[reelAt].menu.length - 5, want: reqs[reelAt].want, step1: raw.names[reelAt].step1, call: raw.names[reelAt].text.replace(/<\/?tool_call>/g, "").trim(), tokensNames: raw.names[reelAt].tokens, tokensAll: raw.all[reelAt].tokens, at: reelAt };

/* Not planned: on the requests where both ways chose the right function, right calls each way (where the gain or loss came from). */
const both = raw.all.map((_, i) => i).filter((i) => raw.all[i].hit && raw.names[i].hit);
const bothHit = { n: both.length, all: both.filter((i) => raw.all[i].right).length, names: both.filter((i) => raw.names[i].right).length };

const out = { n: 200, model: "Qwen2.5-1.5B-Instruct", tools: 32, arms, reel, bothHit };
writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
