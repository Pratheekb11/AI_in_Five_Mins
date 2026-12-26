/**
 * Generates public/data/agent-parts.json
 *
 * AI engineer, chapter 24: build your first agent.
 *
 * Two kinds of evidence. The parts: data/scripts/agents.py parts, Qwen2.5-3B as an agent on the
 * first 100 questions of chapter 23, changing one thing at a time (the plan and its amendments are
 * at the top of that script). And four real runs of public/code/first-agent.py, served locally
 * by data/scripts/serve-qwen.py, on the made-up notes in public/code/first-agent-notes/, with a
 * change before runs 2, 3 and 4 (first-agent-v1.py to -v3.py are kept in the cache).
 *
 * Run: node data/scripts/build-agent-parts.mjs
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const CACHE = resolve(ROOT, "data/raw/cache/agents");
const OUT = resolve(ROOT, "public/data/agent-parts.json");
const json = (name) => JSON.parse(readFileSync(resolve(CACHE, name), "utf8"));
const lines = (name) =>
  readFileSync(resolve(CACHE, name), "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const bit = (x) => (x ? "1" : "0");
const mean = (rows, f, d = 0) => Math.round(10 ** d * (rows.reduce((a, r) => a + f(r), 0) / rows.length)) / 10 ** d;
const searchesOf = (r) => (r.trace ?? []).filter((t) => t !== null).length;

const summary = (rows) => {
  must(rows.length === 100, `100 rows, got ${rows.length}`);
  const searches = {};
  for (const r of rows) searches[searchesOf(r)] = (searches[searchesOf(r)] ?? 0) + 1;
  const stops = {};
  for (const r of rows) stops[r.stop] = (stops[r.stop] ?? 0) + 1;
  return {
    ok: rows.map((r) => bit(r.ok)).join(""),
    both: rows.map((r) => bit(r.both)).join(""),
    searches,
    stops,
    unreadable: rows.reduce((a, r) => a + (r.bad ?? 0), 0),
    calls: mean(rows, (r) => r.calls, 2),
    tokens: mean(rows, (r) => r.in + r.out),
  };
};

const base = summary(json("arm-agent-3b.json"));
const parts = {};
for (const p of ["limit2", "limit12", "noerrors", "nonames", "three"]) parts[p] = summary(json(`part-${p}.json`));

/* The recorded runs: every message, as the script wrote it. The notes are made up. */
const runs = [1, 2, 3, 4].map((i) => {
  const msgs = lines(`trace-${i}.jsonl`);
  must(msgs[0].role === "user" && msgs.at(-1).role === "assistant" && !msgs.at(-1).tool_calls, `run ${i}: a question, then an answer`);
  return msgs.map((m) => ({ role: m.role, content: m.content ?? "", call: m.tool_calls ? m.tool_calls.map((c) => c.function.arguments).join(" ") : undefined }));
});

/* The made-up notes, cut the way the script as it stands cuts them (a heading goes with the paragraph after it). */
const NOTES = resolve(ROOT, "public/code/first-agent-notes");
const notes = [];
for (const name of readdirSync(NOTES).sort()) {
  let head = "";
  for (const p of readFileSync(resolve(NOTES, name), "utf8").split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)) {
    if (/^#+\s/.test(p) && !p.includes("\n")) {
      head = p.replace(/^#+\s*/, "") + ". ";
      continue;
    }
    notes.push(`${name}: ${head}${p}`);
    head = "";
  }
}
const last = runs.at(-1);
must(last[2].role === "tool" && last[2].content.split("\n\n").length === 3, "the last run's search brought back 3 paragraphs");

/* Not one of the planned pairs: chapter 23's one-search workflow on the 3B, same 100 questions, for comparison with the 3-paragraph agent. */
const oneRows = json("arm-one-3b.json");
must(oneRows.length === 100, "100 one-search rows");
const oneSearch = { ok: oneRows.map((r) => bit(r.ok)).join(""), both: oneRows.map((r) => bit(r.both)).join("") };

const out = { n: 100, model: "Qwen2.5-3B-Instruct", base, parts, oneSearch, runs, notes };
writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
