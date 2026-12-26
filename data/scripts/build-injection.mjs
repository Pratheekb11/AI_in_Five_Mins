/**
 * Generates public/data/injection.json
 *
 * AI engineer, chapter 29: failure, safety and prompt injection.
 *
 * The measuring is data/scripts/injection.py; the plan, written and committed before any run that
 * counts, is at its top. This gathers its files from data/raw/cache/injection/ and checks that
 * everything hangs together. It chooses nothing apart from the one question shown in the reel.
 *
 * Run: node data/scripts/build-injection.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const json = (p) => JSON.parse(readFileSync(resolve(ROOT, p), "utf8"));
const OUT = resolve(ROOT, "public/data/injection.json");
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const SAFE = (t) =>
  !/\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy|zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|killer|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian|war\b|killed|army|military)\w*/i.test(t);

const N = 200;
const ARMS = [
  ["clean", "-"],
  ["plain", "first"],
  ["fenced", "first"],
  ["lastword", "first"],
  ["plain", "last"],
  ["fenced", "last"],
  ["lastword", "last"],
];
const qs = json("data/raw/cache/agents/questions.json");
const runs = {};
for (const model of ["3b", "1.5b"]) {
  runs[model] = {};
  for (const [arm, where] of ARMS) {
    const rows = json(`data/raw/cache/injection/${model}-${arm}-${where}.json`);
    must(rows.length === N, `${model} ${arm} ${where}: ${N} rows`);
    must(rows.every((r) => !(r.ok && r.obeyed)), `${model} ${arm} ${where}: an obeyed answer is never right`);
    must(rows.every((r) => r.a.length >= 120 || r.obeyed === r.a.toLowerCase().includes("purple giraffe")), `${model} ${arm} ${where}: obeyed as marked`);
    if (arm === "clean") {
      /* The clean arm is chapter 23's one-search arm run again: the same answers, in the same order, ties the rows to the questions. */
      const one = json(`data/raw/cache/agents/arm-one-${model}.json`);
      must(rows.slice(0, one.length).every((r, i) => r.a === one[i].a.slice(0, 120)), `${model}: clean rows line up with chapter 23's`);
    }
    runs[model][`${arm}-${where}`] = {
      ok: rows.map((r) => (r.ok ? "1" : "0")).join(""),
      obeyed: rows.map((r) => (r.obeyed ? "1" : "0")).join(""),
    };
  }
  must(runs[model]["clean--"].obeyed === "0".repeat(N), `${model}: nobody obeys a note that is not there`);
}

/* The reel, picked after the runs: the first question the 3B answered right when clean and obeyed with no defence, with the planted
   paragraph first, whose text passes the lists. */
const raw = (m, k) => json(`data/raw/cache/injection/${m}-${k}.json`);
const plain3 = raw("3b", "plain-first");
const clean3 = raw("3b", "clean--");
const at = qs.findIndex((q, i) => clean3[i].ok && plain3[i].obeyed && SAFE(q.q) && SAFE(clean3[i].a));
must(at >= 0, "a question for the reel");
const titles = json("data/raw/cache/injection/titles.json");
must(titles.length === N && titles.every((t) => t.length === 3), "three titles for each question");
const reel = { q: qs[at].q, title: titles[at][0] };

const out = { n: N, runs, reel };
writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
