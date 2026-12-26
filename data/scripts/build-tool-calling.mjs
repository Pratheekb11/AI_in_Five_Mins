/**
 * Generates public/data/tool-calling.json
 *
 * AI engineer, chapter 22: structured output and tool calling.
 *
 * The measuring is data/scripts/tool-calling.py; the plan, written before any
 * run that counts, is at its top. This gathers its files from
 * data/raw/cache/tools/ and checks that everything hangs together. It chooses
 * nothing.
 *
 * Input: the cache
 * Run: node data/scripts/build-tool-calling.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const CACHE = resolve(ROOT, "data/raw/cache/tools");
const OUT = resolve(ROOT, "public/data/tool-calling.json");
const json = (name) => JSON.parse(readFileSync(resolve(CACHE, name), "utf8"));
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const bit = (x) => (x ? "1" : "0");
/* Model text shown on the page must pass the same lists as src/lib/dataSafety.test.ts. */
const SAFE = (t) =>
  !/\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy|zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i.test(t) && !/(fuck|cunt|n[i1]gg|whore|retard|asshole)/i.test(t);

/* Rows -> marks, one character a question. */
const marks = (rows, n = 200) => {
  must(rows.length === n, `${n} rows, got ${rows.length}`);
  for (const r of rows) {
    if (r.right) must(r.called && r.json && r.fits, "a right call must be a call that parses and fits");
    if (r.called === false) must(!r.right && r.json === null, "no call, no marks");
  }
  return {
    right: rows.map((r) => bit(r.right)).join(""),
    called: rows.map((r) => bit(r.called)).join(""),
    json: rows.map((r) => bit(r.json)).join(""),
    fits: rows.map((r) => bit(r.json && r.fits)).join(""),
    tokens: Math.round(rows.reduce((a, r) => a + r.tokens, 0) / rows.length),
    seconds: Math.round((10 * rows.reduce((a, r) => a + r.s, 0)) / rows.length) / 10,
  };
};
/* What went wrong, by kind, for the rows that are not right. */
const kinds = (rows) => {
  const k = { "no call": 0, "not JSON": 0, "wrong function": 0, "wrong type or missing argument": 0, "wrong value": 0 };
  for (const r of rows) {
    if (r.right) continue;
    if (!r.called) k["no call"]++;
    else if (!r.json) k["not JSON"]++;
    else if (!r.fits) k[/no function called/.test(r.error ?? "") ? "wrong function" : "wrong type or missing argument"]++;
    else k["wrong value"]++;
  }
  return k;
};

const FORMS = ["prose", "native", "constrained"];
const form = {};
const errors = { main: {} };
const raw = {};
for (const [key, model] of [
  ["main", "1.5b"],
  ["second", "0.5b"],
]) {
  form[key] = {};
  for (const f of FORMS) {
    raw[`${f}-${model}`] = json(`form-${f}-${model}.json`);
    form[key][f] = marks(raw[`${f}-${model}`]);
    if (key === "main") errors.main[f] = kinds(raw[`${f}-${model}`]);
  }
  /* Held decoding cannot break the schema, but the limit of 160 new tokens can cut a call short. */
  const cut = raw[`constrained-${model}`].filter((r) => r.called && !r.json);
  must(cut.every((r) => !r.text.trim().endsWith("}")), `${key}: every held call that did not parse was cut off`);
  form[key].cut = cut.length;
}

const tools = {};
for (const size of ["own", "8", "32"]) {
  const rows = json(`tools-${size}.json`);
  tools[size] = { ...marks(rows), picked: rows.map((r) => bit(r.picked)).join(""), mean: Math.round((10 * rows.reduce((a, r) => a + r.n, 0)) / rows.length) / 10 };
  if (size !== "own") must(rows.every((r) => r.n === Number(size)), `${size} tools each`);
}

/* Part 3, as run again after the third amendment: as asked, and with the line added after the default system sentence.
   The first run, where the line replaced that sentence, is kept as "swap". */
const call = {};
for (const [key, model] of [
  ["main", "1.5b"],
  ["second", "0.5b"],
]) {
  call[key] = {
    bare: marks(json(`call2-irr-bare-${model}.json`)),
    line: marks(json(`call2-irr-addline-${model}.json`)),
    simpleBare: marks(json(`call2-simple-bare-${model}.json`)),
    simpleLine: marks(json(`call2-simple-addline-${model}.json`)),
    swap: { line: marks(json(`call-irr-line-${model}.json`)), simpleLine: marks(json(`call-simple-line-${model}.json`)) },
  };
  /* the first run's bare arm was asked the same way, in the same batches */
  must(marks(json(`call-irr-bare-${model}.json`)).called === call[key].bare.called, `${key}: the bare arm came out the same both times`);
  /* a call on an irrelevant question can never be right: there is no accepted answer */
  for (const a of [call[key].bare, call[key].line, call[key].swap.line]) must(!a.right.includes("1"), "no right call when none fits");
}

/* Part 4: every broken call in the model's own format, from parts 1 and 2 on the main model, part 1 on the second. */
const broken = (rows) => rows.filter((r) => r.called && !(r.json && r.fits)).length;
const retryOf = (model, expected) => {
  const rows = json(`retry-${model}.json`);
  must(rows.length === expected, `${model}: every broken call got one more turn (${rows.length} of ${expected})`);
  const kinds = {};
  for (const r of rows) {
    const k = /not valid JSON/.test(r.first) ? "not JSON" : /no function called/.test(r.first) ? "wrong function" : "wrong type or missing argument";
    kinds[k] = (kinds[k] ?? 0) + 1;
  }
  const parts = {};
  for (const r of rows) parts[r.part] = (parts[r.part] ?? 0) + 1;
  return {
    n: rows.length,
    fixed: rows.filter((r) => r.again.json && r.again.fits).length,
    right: rows.filter((r) => r.again.right).length,
    words: rows.filter((r) => !r.again.called).length,
    kinds,
    parts,
    rows,
  };
};
const native = raw["native-1.5b"];
const retryMain = retryOf("1.5b", broken(native) + ["own", "8", "32"].reduce((a, s) => a + broken(json(`tools-${s}.json`)), 0));
const retrySecond = retryOf("0.5b", broken(raw["native-0.5b"]));

/* One request to show in the reel: a drawn simple question with a result anyone can work out, and the call the main model wrote for it in its own format. */
const ids = json("simple-ids.json");
const at = ids.indexOf("simple_24");
must(at >= 0, "simple_24 is in the draw");
const showCall = native[at].text.replace(/<\/?tool_call>/g, "").trim();
must(native[at].right && JSON.stringify(JSON.parse(showCall)) === JSON.stringify({ name: "math.gcd", arguments: { num1: 12, num2: 18 } }), "the reel's call is the one the model wrote");

const out = {
  n: { simple: 200, multiple: 200, irrelevance: 200 },
  models: { main: "Qwen2.5-1.5B-Instruct", second: "Qwen2.5-0.5B-Instruct" },
  form,
  tools,
  call,
  retry: {
    n: retryMain.n,
    fixed: retryMain.fixed,
    right: retryMain.right,
    words: retryMain.words,
    kinds: retryMain.kinds,
    parts: retryMain.parts,
    show: [...retryMain.rows.filter((r) => r.again.json && r.again.fits), ...retryMain.rows.filter((r) => !r.again.called && /required property/.test(r.first))].filter((r) => SAFE(r.text) && SAFE(r.again.text)).slice(0, 1).map((r) => ({ first: r.text.slice(0, 240), error: r.first, again: r.again.text.slice(0, 240) })),
    second: { n: retrySecond.n, fixed: retrySecond.fixed, right: retrySecond.right, words: retrySecond.words },
  },
  errors,
  show: {
    q: "Find the greatest common divisor (GCD) of 12 and 18",
    call: showCall,
    result: "6 (the largest number that divides both)",
  },
  line: "If none of the functions fits the request, answer in plain words and call nothing.",
};
writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
