/**
 * Generates public/data/sampling.json
 *
 * AI engineer, chapter 13: sampling, temperature, top-p, and why outputs vary.
 *
 * One published chat model, Qwen2.5-0.5B-Instruct (fp32 ONNX, through
 * transformers.js), reads a few fixed requests with its own chat template.
 * At every step the model gives a score (a logit) to each of 151,936 slots
 * (151,665 real tokens; the rest are padding); this script turns the scores into chances and draws the next token
 * itself, with a seeded random number generator, so every run can be
 * repeated exactly. The model's own generate() only keeps the key-value
 * cache: our logits processor leaves one token standing and greedy decoding
 * takes it.
 *
 * Settings, applied in Hugging Face's order: temperature, then top-k, then
 * top-p. Temperature 0 means always the top choice (greedy). The Instruct
 * model's generation_config.json asks for temperature 0.7, top-k 20, top-p
 * 0.8 and a repetition penalty of 1.1; the penalty is off everywhere here
 * (1.0), as in chapter 12, so only the sampling settings change.
 *
 *   short   three one-line answers (a capital, a "random" number, a cat's
 *           name), RUNS draws at each setting; plus the model's real chances
 *           for the first token of each answer
 *   story   a short story, STORY_RUNS draws of up to STORY_MAX tokens at each
 *           setting, scored for long shots (tokens the model itself gave
 *           under 1 in 1,000 before any setting), for breaking into another
 *           script, and for ending in a loop (Holtzman et al.'s measure)
 *
 * Run r of every setting uses seed r, so a run's first roll is the same
 * number under every setting; after that the rolls fall on different text
 * and no longer line up. Each (request, setting) is cached under data/raw/cache/sampling/,
 * so an interrupted build resumes.
 *
 * Input: onnx-community/Qwen2.5-0.5B-Instruct, fetched by transformers.js
 * into data/raw/hf on first run (chapter 12's build already fetched it).
 * Run: NODE_USE_ENV_PROXY=1 node data/scripts/build-sampling.mjs   (about 50 minutes on 4 cores, about 5 GB)
 */

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AutoModelForCausalLM, AutoTokenizer, Tensor, env } from "@huggingface/transformers";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CACHE = resolve(ROOT, "data/raw/cache/sampling");
const OUT = resolve(ROOT, "public/data/sampling.json");
env.cacheDir = resolve(ROOT, "data/raw/hf");

const CHAT = "onnx-community/Qwen2.5-0.5B-Instruct";
const DTYPE = "fp32";
const RUNS = Number(process.env.RUNS ?? 400);
const STORY_RUNS = Number(process.env.STORY_RUNS ?? 40);
const STORY_MAX = Number(process.env.STORY_MAX ?? 200);
const SHORT_MAX = 24;
/* Rows drawn side by side in one generate() call. */
const BATCH = 25;
/* A long shot: a token the model itself gave less than this, before any setting. */
const LONG_SHOT = 0.001;
/* A loop, as Holtzman et al. (2020, figure 9) count it: a phrase of at least
   this many tokens repeated at least LOOP_TIMES times at the end of the text. */
const LOOP_MIN = 2;
const LOOP_TIMES = 3;

/* The model's own defaults, from its generation_config.json. */
const DEFAULTS = { temperature: 0.7, topK: 20, topP: 0.8, repetitionPenalty: 1.1 };

const SETTINGS = [
  { id: "t0", temperature: 0, topP: 1, topK: 0 },
  { id: "t07", temperature: 0.7, topP: 1, topK: 0 },
  { id: "t1", temperature: 1, topP: 1, topK: 0 },
  { id: "t15", temperature: 1.5, topP: 1, topK: 0 },
  { id: "t1p9", temperature: 1, topP: 0.9, topK: 0 },
  { id: "t15p9", temperature: 1.5, topP: 0.9, topK: 0 },
  { id: "defaults", temperature: DEFAULTS.temperature, topP: DEFAULTS.topP, topK: DEFAULTS.topK },
];

const SHORT = [
  { id: "capital", question: "What is the capital of Australia? Reply with one word." },
  { id: "number", question: "Pick a random number between 1 and 10. Reply with the number only." },
  { id: "cat", question: "Suggest a name for a black cat. Reply with the name only." },
];
const STORY = { id: "story", question: "Write a short story about a lighthouse keeper." };

const r4 = (x) => Math.round(x * 10000) / 10000;

/* ------------------------------------------------------------- rolls -- */

/** mulberry32: a small seeded generator; the same seed gives the same rolls. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The chances at a temperature: scores divided by it, then softmax. */
function chances(logits, o, V, temperature) {
  let m = -Infinity;
  for (let k = o; k < o + V; k++) if (logits[k] > m) m = logits[k];
  const p = new Float64Array(V);
  let z = 0;
  for (let k = 0; k < V; k++) {
    p[k] = Math.exp((logits[o + k] - m) / temperature);
    z += p[k];
  }
  for (let k = 0; k < V; k++) p[k] /= z;
  return p;
}

/** Quarter-decade buckets of chance: bucket 0 holds chances from 1 down to 10^-0.25, and so on. */
const BUCKETS = 64;
const bucketOf = (x) => (x > 0 ? Math.min(BUCKETS - 1, Math.floor(-4 * Math.log10(x))) : BUCKETS);

/**
 * The most likely tokens, most likely first (ties by id), at least as many
 * as `enough` asks for. Chances are first counted into buckets; only the
 * tokens in the buckets needed are sorted, and every token left out is less
 * likely than every token kept, so the prefix is exact.
 */
function topOf(p, enough) {
  const count = new Float64Array(BUCKETS + 1);
  const mass = new Float64Array(BUCKETS + 1);
  const bk = new Uint8Array(p.length);
  for (let k = 0; k < p.length; k++) {
    const b = bucketOf(p[k]);
    bk[k] = b;
    count[b] += 1;
    mass[b] += p[k];
  }
  let n = 0;
  let m = 0;
  let last = BUCKETS;
  for (let b = 0; b <= BUCKETS; b++) {
    n += count[b];
    m += mass[b];
    if (enough(n, m)) {
      last = b;
      break;
    }
  }
  const ids = [];
  for (let k = 0; k < p.length; k++) if (bk[k] <= last) ids.push(k);
  return ids.sort((a, b) => p[b] - p[a] || a - b);
}

/**
 * The tokens a setting keeps, most likely first, or null for all of them.
 * Hugging Face's order: temperature, then top-k, then top-p (the smallest
 * set from the top whose chances reach topP of what top-k left).
 */
function cut(p, { topK, topP }) {
  if (!(topK > 0) && !(topP < 1)) return null;
  const sum = (ids) => ids.reduce((a, k) => a + p[k], 0);
  let ids = topK > 0 ? topOf(p, (n) => n >= topK).slice(0, topK) : null;
  if (topP < 1) {
    const mass = ids ? sum(ids) : 1;
    const pool = ids ?? topOf(p, (_n, m) => m >= topP);
    let c = 0;
    let n = 0;
    while (n < pool.length && c < topP * mass) c += p[pool[n++]];
    ids = pool.slice(0, Math.max(1, n));
  }
  return ids;
}

/**
 * One draw. The roll u in [0, 1) walks up the kept tokens in token-id
 * order until their chances, renormalised, pass it. Temperature 0 is the
 * top token, no roll used.
 */
function drawOne(logits, o, V, setting, u) {
  if (setting.temperature === 0) {
    let top = o;
    for (let k = o; k < o + V; k++) if (logits[k] > logits[top]) top = k;
    return { pick: top - o, kept: 1, top: 1 };
  }
  const p = chances(logits, o, V, setting.temperature);
  const ids = cut(p, setting);
  if (!ids) {
    let top = 0;
    for (let k = 0; k < V; k++) if (p[k] > p[top]) top = k;
    let c = 0;
    for (let k = 0; k < V; k++) {
      c += p[k];
      if (u < c) return { pick: k, kept: V, top: p[top] };
    }
    return { pick: V - 1, kept: V, top: p[top] };
  }
  const s = ids.reduce((a, k) => a + p[k], 0);
  const asc = [...ids].sort((a, b) => a - b);
  let c = 0;
  for (const k of asc) {
    c += p[k] / s;
    if (u < c) return { pick: k, kept: ids.length, top: p[ids[0]] / s };
  }
  return { pick: asc.at(-1), kept: ids.length, top: p[ids[0]] / s };
}

/** For display: the top `n` tokens and chances at a setting, and how many the setting keeps. */
function shown(logits, o, V, setting, n) {
  const p = chances(logits, o, V, setting.temperature);
  const ids = cut(p, setting);
  const top = topOf(p, (k) => k >= n).slice(0, n);
  return { top: top.map((k) => [k, p[k]]), kept: ids ? ids.length : V };
}

/** The model's own chances at temperature 1, before any setting: the chance of one token, and of the top one. */
function raw(logits, o, V, token) {
  let m = -Infinity;
  for (let k = o; k < o + V; k++) if (logits[k] > m) m = logits[k];
  let z = 0;
  for (let k = o; k < o + V; k++) z += Math.exp(logits[k] - m);
  return { p: Math.exp(logits[o + token] - m) / z, top: 1 / z };
}

/** The share of the chance top-p keeps at a temperature. */
function nucleusMass(logits, o, V, temperature, topP) {
  const p = chances(logits, o, V, temperature);
  const ids = cut(p, { topK: 0, topP });
  return ids.reduce((a, k) => a + p[k], 0);
}

/* ------------------------------------------------------------- model -- */

const tok = await AutoTokenizer.from_pretrained(CHAT);
const model = await AutoModelForCausalLM.from_pretrained(CHAT, { dtype: DTYPE });
const END = tok.convert_tokens_to_ids("<|im_end|>");
const EOT = tok.convert_tokens_to_ids("<|endoftext|>");
const STOPS = new Set([END, EOT]);
/* Scores per step, read off the logits in firstToken(). */
let VOCAB = 0;
/* Real tokens: every id up to the last one the tokenizer can turn into text; the slots above are padding. */
let REAL = model.config.vocab_size;
while (REAL > 0 && tok.decode([REAL - 1]) === "") REAL--;

function promptIds(text) {
  const s = tok.apply_chat_template([{ role: "user", content: text }], { tokenize: false, add_generation_prompt: true });
  return { text: s, ids: Array.from(tok(s).input_ids.data, Number) };
}

/**
 * Draw `seeds.length` answers to one request at one setting. Each row has
 * its own generator, seeded with its seed, so a run does not depend on what
 * else was in the batch. Per token we record the model's own chance of the
 * token drawn, and how many tokens the setting left in play.
 */
async function draw(ids, setting, seeds, max) {
  const B = seeds.length;
  const rolls = seeds.map((s) => rng(s));
  const rows = seeds.map(() => ({ tokens: [], own: [], kept: [], topAfter: [], done: false }));
  const proc = (_inp, logits) => {
    const V = logits.dims.at(-1);
    const L = logits.data;
    for (let b = 0; b < B; b++) {
      const o = b * V;
      const row = rows[b];
      let pick;
      if (row.done) pick = END;
      else {
        const d = drawOne(L, o, V, setting, rolls[b]());
        pick = d.pick;
        const r = raw(L, o, V, pick);
        row.tokens.push(pick);
        row.own.push(r.p);
        row.kept.push(d.kept);
        row.topAfter.push(d.top);
        if (STOPS.has(pick)) row.done = true;
      }
      for (let k = 0; k < V; k++) L[o + k] = k === pick ? 0 : -Infinity;
    }
    return logits;
  };
  const flat = [];
  for (let b = 0; b < B; b++) flat.push(...ids);
  const input_ids = new Tensor("int64", BigInt64Array.from(flat.map(BigInt)), [B, ids.length]);
  const attention_mask = new Tensor("int64", new BigInt64Array(flat.length).fill(1n), [B, ids.length]);
  await model.generate({ input_ids, attention_mask, max_new_tokens: max, do_sample: false, repetition_penalty: 1.0, logits_processor: [proc] });
  return rows.map((row) => {
    const stopAt = row.tokens.findIndex((t) => STOPS.has(t));
    const n = stopAt < 0 ? row.tokens.length : stopAt;
    return {
      ids: row.tokens.slice(0, n),
      stopped: stopAt >= 0,
      own: row.own.slice(0, n),
      kept: row.kept.slice(0, n),
      topAfter: row.topAfter.slice(0, n),
    };
  });
}

/** One request at one setting, `runs` draws (seeds 0 to runs − 1), cached. */
async function runsOf(req, setting, runs, max) {
  const file = resolve(CACHE, `${req.id}-${setting.id}-${runs}-${max}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const t0 = Date.now();
  const { ids } = promptIds(req.question);
  const out = [];
  for (let s = 0; s < runs; s += BATCH) {
    const seeds = Array.from({ length: Math.min(BATCH, runs - s) }, (_, i) => s + i);
    out.push(...(await draw(ids, setting, seeds, max)));
  }
  const res = out.map((r, seed) => ({ seed, ...r, text: tok.decode(r.ids) }));
  await writeFile(file, JSON.stringify(res));
  process.stderr.write(`${req.id} ${setting.id}: ${runs} runs in ${Math.round((Date.now() - t0) / 1000)}s\n`);
  return res;
}

/** The model's real chances for the first token of an answer, raw, and what each setting keeps. */
async function firstToken(req) {
  const { ids } = promptIds(req.question);
  const input_ids = new Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]);
  const attention_mask = new Tensor("int64", new BigInt64Array(ids.length).fill(1n), [1, ids.length]);
  const { logits } = await model({ input_ids, attention_mask });
  const V = logits.dims[2];
  VOCAB = V;
  const o = (ids.length - 1) * V;
  const L = logits.data;
  const one = shown(L, o, V, { temperature: 1, topK: 0, topP: 1 }, 12);
  const top = one.top.map(([k, p]) => [tok.decode([k]), r4(p)]);
  const temps = [0.7, 1, 1.5].map((t) => {
    const all = shown(L, o, V, { temperature: t, topK: 0, topP: 1 }, 8);
    return {
      temperature: t,
      top: r4(all.top[0][1]),
      /* how many tokens top-p 0.9 keeps; and how many it takes to cover 99% */
      nucleus: shown(L, o, V, { temperature: t, topK: 0, topP: 0.9 }, 1).kept,
      /* the share of the chance those tokens hold (at least 0.9) */
      nucleusMass: r4(nucleusMass(L, o, V, t, 0.9)),
      cover99: shown(L, o, V, { temperature: t, topK: 0, topP: 0.99 }, 1).kept,
      chances: all.top.map(([, p]) => r4(p)),
    };
  });
  /* the model's own defaults: how many tokens they keep here */
  const defaultsKeep = shown(L, o, V, { temperature: DEFAULTS.temperature, topK: DEFAULTS.topK, topP: DEFAULTS.topP }, 1).kept;
  return { templateText: promptIds(req.question).text, top, temps, defaultsKeep };
}

/* ----------------------------------------------------------- scoring -- */

/*
 * A small model run hot writes anything. Text with a word on the site's
 * blocked list (the same list as src/lib/dataSafety.test.ts) is counted like
 * any other run but not written to the file: it is replaced by WITHHELD.
 * Word salad that names a religion, a people, a country's leader, sex, drugs,
 * self-harm or an atrocity is withheld the same way: a reader cannot tell it
 * is noise.
 */
const BLOCKED =
  /\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy)\w*/i;
const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
/* Hot runs glue words together ("Chartreusefuckista"), so the worst words are also caught inside a word. */
const INFIX = /(fuck|cunt|n[i1]gg|whore|retard|asshole)/i;
const WITHHELD = "(withheld: offensive words)";
const safe = (t) => (BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t) ? WITHHELD : t);

/** An answer as a reader would group it: trimmed, without a final full stop. */
const norm = (t) => t.trim().replace(/[.!]+$/, "");

function groups(runs) {
  const m = new Map();
  for (const r of runs) m.set(safe(norm(r.text)), (m.get(safe(norm(r.text))) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

/**
 * Answers sorted into what they say. The capital: Canberra or Sydney,
 * whichever the answer names first, or neither. The number: each
 * whole number from 1 to 10 on its own, the rest.
 */
function tally(id, runs) {
  const t = {};
  const add = (k) => (t[k] = (t[k] ?? 0) + 1);
  for (const r of runs) {
    const a = norm(r.text);
    if (id === "capital") {
      const c = a.search(/Canberra/i);
      const s = a.search(/Sydney/i);
      add(c >= 0 && (s < 0 || c < s) ? "Canberra" : s >= 0 ? "Sydney" : "other");
    } else if (id === "number") add(/^(10|[1-9])$/.test(a) ? a : "other");
  }
  return t;
}

/** Letters outside the Latin alphabet, as in an English story that breaks into Chinese. */
const OTHER_SCRIPT = /[\u0370-\u03ff\u0400-\u04ff\u0590-\u06ff\u0900-\u0dff\u0e00-\u0eff\u1100-\u11ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u;

/** Ends in a loop: some phrase of LOOP_MIN or more tokens fills the last LOOP_TIMES slots of its own length. */
function loops(ids) {
  for (let L = LOOP_MIN; L * LOOP_TIMES <= ids.length; L++) {
    const tail = ids.slice(ids.length - L);
    let ok = true;
    for (let r = 2; r <= LOOP_TIMES && ok; r++) {
      const at = ids.length - r * L;
      for (let j = 0; j < L; j++) if (ids[at + j] !== tail[j]) ok = false;
    }
    if (ok) return true;
  }
  return false;
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/* -------------------------------------------------------------- runs -- */

await mkdir(CACHE, { recursive: true });

const short = [];
for (const req of SHORT) {
  const first = await firstToken(req);
  const results = [];
  for (const st of SETTINGS) {
    const rs = await runsOf(req, st, RUNS, SHORT_MAX);
    results.push({
      setting: st.id,
      runs: rs.length,
      stopped: rs.filter((r) => r.stopped).length,
      answers: groups(rs),
      /* different answers, word for word, counted before any text is withheld */
      distinct: new Set(rs.map((r) => norm(r.text))).size,
      tally: tally(req.id, rs),
      /* seeds 0 to 4, in order, for the reel */
      firstFive: rs.slice(0, 5).map((r) => safe(norm(r.text))),
    });
  }
  short.push({ id: req.id, question: req.question, maxTokens: SHORT_MAX, first, results });
}

/* The same seed twice gives the same answer: seed 3 again, drawn on its own. */
const again = {};
for (const req of SHORT) {
  const st = SETTINGS.find((s) => s.id === "t1");
  const [r] = await draw(promptIds(req.question).ids, st, [3], SHORT_MAX);
  const before = JSON.parse(readFileSync(resolve(CACHE, `${req.id}-t1-${RUNS}-${SHORT_MAX}.json`), "utf8"))[3];
  again[req.id] = { seed: 3, first: safe(norm(before.text)), second: safe(norm(tok.decode(r.ids))), same: before.ids.join() === r.ids.join() };
}

const story = [];
const storyFirst = await firstToken(STORY);
for (const st of SETTINGS) {
  const rs = await runsOf(STORY, st, STORY_RUNS, STORY_MAX);
  const longShots = rs.map((r) => r.own.filter((p) => p < LONG_SHOT).length);
  const allOwn = rs.flatMap((r) => r.own);
  const allKept = rs.flatMap((r) => r.kept);
  const other = rs.map((r) => OTHER_SCRIPT.test(r.text));
  const firstLong = rs.map((r) => r.own.findIndex((p) => p < LONG_SHOT));
  story.push({
    setting: st.id,
    runs: rs.length,
    tokens: allOwn.length,
    stopped: rs.filter((r) => r.stopped).length,
    /* runs with at least one long shot, and long shots per 100 tokens */
    withLongShot: longShots.filter((n) => n > 0).length,
    longShotsPer100: r4((100 * longShots.reduce((a, b) => a + b, 0)) / allOwn.length),
    otherScript: other.filter(Boolean).length,
    loops: rs.filter((r) => loops(r.ids)).length,
    distinct: new Set(rs.map((r) => r.ids.join())).size,
    /* how many tokens the setting left in play, per token drawn */
    keptMedian: median(allKept),
    keptOne: r4(allKept.filter((k) => k === 1).length / allKept.length),
    /* the same, over each story's first 10 tokens and after its 50th */
    keptFirst10: median(rs.flatMap((r) => r.kept.slice(0, 10))),
    keptAfter50: median(rs.flatMap((r) => r.kept.slice(50))),
    /* the model's own chance for the tokens drawn */
    ownMedian: r4(median(allOwn)),
    texts: rs.map((r) => ({ seed: r.seed, stopped: r.stopped, text: safe(r.text), longShots: r.own.filter((p) => p < LONG_SHOT).length, firstLongShot: firstLong[r.seed] })),
  });
}

/* The greedy story, for its length. */
const greedy = JSON.parse(readFileSync(resolve(CACHE, `story-t0-${STORY_RUNS}-${STORY_MAX}.json`), "utf8"))[0];

/* Holtzman et al. 2020 (ICLR; arXiv 1904.09751), Table 1: GPT-2 Large
   (762M parameters) continuing 5,000 passages, up to 200 tokens each; the
   share of passages that ended in a repeating loop, in percent. Copied, not
   measured. */
const HOLTZMAN = {
  source: "https://arxiv.org/abs/1904.09751",
  model: "GPT-2 Large",
  passages: 5000,
  maxTokens: 200,
  repetition: { human: 0.28, greedy: 73.66, beam16: 28.94, pure: 0.22, nucleus95: 0.36 },
};

const out = {
  holtzman: HOLTZMAN,
  model: "Qwen2.5-0.5B-Instruct",
  onnx: CHAT,
  dtype: DTYPE,
  vocab: VOCAB,
  realTokens: REAL,
  defaults: DEFAULTS,
  settings: SETTINGS,
  order: "temperature, then top-k, then top-p, as in Hugging Face transformers",
  rng: "mulberry32, one generator per run, seeded with the run's number",
  runs: RUNS,
  storyRuns: STORY_RUNS,
  storyMax: STORY_MAX,
  longShot: LONG_SHOT,
  loop: { min: LOOP_MIN, times: LOOP_TIMES },
  short,
  again,
  story: { question: STORY.question, first: storyFirst, results: story, greedyTokens: greedy.ids.length, greedyStopped: greedy.stopped },
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out));
console.log(
  JSON.stringify(
    {
      short: short.map((s) => ({ id: s.id, first: s.first.top.slice(0, 6), temps: s.first.temps.map((t) => ({ ...t, chances: undefined })), results: s.results.map((r) => ({ s: r.setting, n: r.answers.length, top: r.answers.slice(0, 5), stopped: r.stopped })) })),
      again,
      story: story.map((s) => ({ ...s, texts: undefined })),
    },
    null,
    1,
  ),
);
