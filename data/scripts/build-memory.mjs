/**
 * Generates public/data/memory.json
 *
 * AI engineer, chapter 25: memory.
 *
 * The measuring is data/scripts/memory.py; the plan, written before any run that counts, is at
 * its top. This gathers its files from data/raw/cache/memory/ and checks that everything hangs
 * together. It chooses nothing apart from the one question shown in the reel, named below.
 *
 * Run: node data/scripts/build-memory.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const CACHE = resolve(ROOT, "data/raw/cache/memory");
const OUT = resolve(ROOT, "public/data/memory.json");
const json = (name) => JSON.parse(readFileSync(resolve(CACHE, name), "utf8"));
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const bit = (x) => (x ? "1" : "0");
const mean = (rows, f, d = 0) => Math.round(10 ** d * (rows.reduce((a, r) => a + f(r), 0) / rows.length)) / 10 ** d;
const SAFE = (t) =>
  !/\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy|zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i.test(t) && !/(fuck|cunt|n[i1]gg|whore|retard|asshole)/i.test(t);

const qs = json("questions.json");
must(qs.length === 111, "111 questions");
const types = qs.map((q) => (q.type === "knowledge-update" ? "u" : "s")).join("");

const arms = {};
const raw = {};
for (const a of ["none", "full", "notes", "search"]) {
  raw[a] = json(`arm-${a}.json`);
  must(raw[a].length === 111 && raw[a].every((r, i) => r.id === qs[i].id), `${a}: one row a question, in order`);
  arms[a] = { ok: raw[a].map((r) => bit(r.ok)).join(""), tokens: mean(raw[a], (r) => r.in), seconds: mean(raw[a], (r) => r.s, 1) };
}
arms.notes.noteTokens = mean(raw.notes, (r) => r.noteTokens);
arms.search.found = raw.search.map((r) => bit(r.found)).join("");

/* Six questions with what each arm answered: the first three of each type that pass the lists. */
const cut = (t) => (t.length > 120 ? `${t.slice(0, 117).replace(/\s+\S*$/, "")}…` : t);
const examples = [];
for (const t of ["single-session-user", "knowledge-update"]) {
  let k = 0;
  for (let i = 0; i < qs.length && k < 3; i++) {
    if (qs[i].type !== t) continue;
    const e = { q: qs[i].q, gold: qs[i].answer, type: t, none: cut(raw.none[i].a), full: cut(raw.full[i].a), notes: cut(raw.notes[i].a), search: cut(raw.search[i].a), ok: { none: raw.none[i].ok, full: raw.full[i].ok, notes: raw.notes[i].ok, search: raw.search[i].ok } };
    if ([e.q, e.gold, e.none, e.full, e.notes, e.search].every(SAFE)) {
      examples.push(e);
      k++;
    }
  }
}

/* The same normalising as memory.py's norm(), to ask whether the accepted answer is anywhere in the notes. */
const NUM = Object.fromEntries("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ").map((w, i) => [w, String(i)]));
const norm = (t) =>
  String(t)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(a|an|the)\b/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => NUM[w] ?? w)
    .join(" ");
/* List numbering ("1. ", "2) ") is taken out first, so that a small number in the answer is not found in it. */
const kept = (i) => ` ${norm(raw.notes[i].notes.map((n) => n.replace(/^\s*\d+[.)]\s+/gm, "")).join(" "))} `.includes(` ${norm(qs[i].answer)} `);
/* Questions the whole history got right and the notes wrong, and of those, how many had the accepted answer nowhere in the notes. */
const lost = qs.map((_, i) => i).filter((i) => raw.full[i].ok && !raw.notes[i].ok);
const notesLost = { n: lost.length, missing: lost.filter((i) => !kept(i)).length };

/* The notes the model wrote, for one question: picked after the runs as an example of the commonest way the notes lost, the first
   question about something said once that the whole history got right and the notes wrong, with the answer nowhere in the notes. */
const ni = qs.findIndex((q, i) => q.type === "single-session-user" && raw.full[i].ok && !raw.notes[i].ok && !kept(i) && raw.notes[i].notes.every(SAFE) && SAFE(q.q) && SAFE(raw.notes[i].a));
must(ni >= 0, "a notes example");
const notesShow = { q: qs[ni].q, gold: qs[ni].answer, notes: raw.notes[ni].notes.map((n) => n.slice(0, 600)), answer: raw.notes[ni].a, full: raw.full[ni].a };

/* The reel: one knowledge-update question, picked after the runs as an example (memory.py reel). */
const reelRaw = json("reel.json");
const ri = qs.findIndex((q) => q.id === reelRaw.id);
must(ri >= 0 && [reelRaw.q, ...reelRaw.said.map((x) => x.text)].every(SAFE), "the reel's question and lines");
/* The user's messages marked as holding the answer, one box for each chat. */
const chats = [];
for (const x of reelRaw.said) {
  if (chats.at(-1)?.date === x.date) chats.at(-1).text += ` ${x.text}`;
  else chats.push({ ...x });
}
must(chats.length === 2, "the reel's lines come from two chats");
const reel = { ...reelRaw, said: chats, answers: { none: raw.none[ri].a, full: raw.full[ri].a, notes: raw.notes[ri].a, search: raw.search[ri].a } };

const out = {
  n: 111,
  reel,
  types,
  words: Math.round(qs.reduce((a, q) => a + q.words, 0) / qs.length),
  /** the user's own messages a question, on average: what the search chose its 4 from */
  /** questions of the two kinds left out for a longer accepted answer */
  dropped: json("meta.json").dropped,
  /** what running none and search again from the committed script gave: "the same marks" or the differences */
  rerun: json("rerun.json").says,
  said: Math.round(qs.reduce((a, q) => a + q.said, 0) / qs.length),
  /** questions whose search held a message marked as holding the answer from the last chat, by type */
  foundLast: { s: qs.filter((q) => q.type === "single-session-user" && q.foundLast).length, u: qs.filter((q) => q.type === "knowledge-update" && q.foundLast).length },
  /** the user's own messages a question, on average, for facts said once */
  saidS: Math.round(qs.filter((q) => q.type === "single-session-user").reduce((a, q) => a + q.said, 0) / qs.filter((q) => q.type === "single-session-user").length),
  model: "Qwen2.5-1.5B-Instruct",
  arms,
  examples,
  notesShow,
  notesLost,
};
writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
