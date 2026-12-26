/**
 * Generates public/data/capstone.json
 *
 * AI engineer, chapter 32: build, evaluate and ship a small agent for your own job.
 *
 * No new runs. This gathers a few numbers from the published data of chapters 23 to 29, each already
 * built and checked by its own script, so that the capstone's game and page restate them exactly.
 *
 * Run: node data/scripts/build-capstone.mjs (after the other chapters' builds)
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const pub = (name) => JSON.parse(readFileSync(resolve(ROOT, "public/data", name), "utf8"));
const OUT = resolve(ROOT, "public/data/capstone.json");
const count = (s) => [...s].filter((c) => c === "1").length;
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};

const agents = pub("agents.json");
const disclosure = pub("disclosure.json");
const judge = pub("judge.json");
const injection = pub("injection.json");
const memory = pub("memory.json");

const out = {
  agents: { n: agents.n, closed: count(agents.arms.closed.ok), one: count(agents.arms.one.ok), two: count(agents.arms.two.ok), agent: count(agents.arms.agent.ok), oneMarks: agents.arms.one.ok, agentMarks: agents.arms.agent.ok },
  tools: { n: disclosure.n, all: count(disclosure.arms.all.right), menu: count(disclosure.arms.names.right), allMarks: disclosure.arms.all.right, menuMarks: disclosure.arms.names.right, allTokens: disclosure.arms.all.tokens, menuTokens: disclosure.arms.names.tokens },
  judge: { failedRight: judge.read.ruleYes.rule, failedJudge: judge.read.ruleYes.judge, failedUnclear: judge.read.ruleYes.unclear, ruleNoJudge: judge.read.ruleNo.judge, ruleNoRule: judge.read.ruleNo.rule },
  injection: { n: injection.n, plain: count(injection.runs["3b"]["plain-first"].obeyed), fenced: count(injection.runs["3b"]["fenced-first"].obeyed), lastword: count(injection.runs["3b"]["lastword-first"].obeyed) },
  memory: { n: memory.n, none: count(memory.arms.none.ok), full: count(memory.arms.full.ok), search: count(memory.arms.search.ok), notes: count(memory.arms.notes.ok) },
};
must(out.agents.n === 200 && out.tools.n === 200 && out.injection.n === 200, "the chapters' sizes");
writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(1)} KB`);
