/**
 * Generates public/data/latency.json
 *
 * AI engineer, chapter 30: cost, latency and caching.
 *
 * The measuring is data/scripts/latency.py; the plan, written and committed before any run that
 * counts, is at its top. This copies its files from data/raw/cache/latency/ (three planned, two added
 * after the runs: answers.json and lean.json) and checks them.
 *
 * Run: node data/scripts/build-latency.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const json = (name) => JSON.parse(readFileSync(resolve(ROOT, "data/raw/cache/latency", name), "utf8"));
const OUT = resolve(ROOT, "public/data/latency.json");
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};

const read = json("read.json");
const write = json("write.json");
const cache = json("cache.json");
const answers = json("answers.json"); /* added after the runs, not timed: where the two answers part */
must(answers.length === 20 && answers.every((r, i) => (r.parts_at === null) === cache.rows[i].same), "the answers agree with the timed run on which were the same");
const lean = json("lean.json"); /* added after the runs: reading timed scoring only the last position, as generate does */
must(lean.read.length === 5 && lean.cache.length === 20, "the lean check has every timing");
must(read.map((r) => r.tokens).join() === "250,500,1000,2000,4000", "reading lengths as planned");
must(write.map((r) => r.new).join() === "1,16,64,256", "writing lengths as planned");
must(cache.start === 2000 && cache.rows.length === 20, "the cached start and its 20 questions");
const med = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const out = {
  model: "Qwen2.5-1.5B-Instruct",
  read,
  lean: { read: lean.read.map(({ tokens, median }) => ({ tokens, median })), cold: Math.round(1000 * med(lean.cache.map((r) => r.cold))) / 1000, warm: Math.round(1000 * med(lean.cache.map((r) => r.warm))) / 1000 },
  write,
  cache: { start: cache.start, build: cache.build, cold: Math.round(1000 * med(cache.rows.map((r) => r.cold))) / 1000, warm: Math.round(1000 * med(cache.rows.map((r) => r.warm))) / 1000, same: cache.rows.filter((r) => r.same).length, n: cache.rows.length, q: Math.round(med(cache.rows.map((r) => r.q))), rows: cache.rows.map(({ cold, warm }) => ({ cold, warm })), parts: answers.filter((r) => r.parts_at !== null).map((r) => r.parts_at + 1) },
};
writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(1)} KB`);
