/**
 * Generates public/data/adapt.json
 *
 * AI engineer, chapter 14: prompt, retrieve, or fine-tune?
 *
 * One small chat model, Qwen2.5-0.5B-Instruct (fp32 ONNX, through
 * transformers.js), is asked questions about a book it does not know word
 * for word: The Adventures of Old Man Coyote by Thornton W. Burgess (1916,
 * Project Gutenberg ebook 46952, public domain). The questions and their
 * accepted answers are in data/scripts/lib/coyote.json, each with the
 * sentence of the book that answers it. 42 were written from the book
 * before any model was run; the 43rd (leap) replaced one (dinner) after the
 * first run, because the book's title, named in the prompt, gave dinner's
 * answer away (it was the only cold answer marked right in that run).
 *
 * The ways, all greedy (temperature 0), with no repetition penalty:
 *
 *   ask               the question alone, named as being about this book
 *   examples          rules (reply with the answer only; say "I don't know"
 *                     when you do not know) and three worked examples from a
 *                     different Burgess book, one of them answered "I don't know"
 *   retrieve          the same rules and examples, plus the three passages an
 *                     embedding model (all-MiniLM-L6-v2) finds most like the
 *                     question: the retrieval condition planned from the start
 *   retrievePlain     those passages with a plain instruction   } added after the
 *   goldPlain         the one passage holding the answer        } first run
 *   retrieveRules     passages + rules, no examples              } added after
 *   retrievePlainIdk  plain + one "If you do not know" sentence  } review, to see
 *   bm25Plain         the top three by BM25 keyword search       } what did what
 *   whole             the whole book pasted in, its key-value cache reused:
 *                     run in PyTorch by data/scripts/whole-adapt.py (added
 *                     after review), folded in from data/raw/cache/adapt/whole.json
 *
 * Fine-tuning the model on the book's text cannot run in transformers.js.
 * data/scripts/finetune-adapt.py does it in PyTorch with the very prompts
 * this script writes to data/raw/cache/adapt/prompts.json, and leaves its
 * results in data/raw/cache/adapt/finetune.json, which this script folds in
 * and scores. Order: run this, then the two Python scripts, then this again.
 *
 * Costs, measured here: prompt tokens and answer tokens per question, and
 * wall-clock seconds per question on this machine's CPU (4 cores, one
 * question at a time, nothing else running); seconds to embed the whole
 * book (the index).
 *
 * Scoring: only the first answer counts: the text is cut where the model
 * goes on to echo a new "Q:" (it copies the worked examples' pattern). An
 * answer is right if, lower-cased with punctuation turned into spaces, it
 * contains one of the question's accepted answers as whole words. It "says
 * it does not know" if it matches DONT_KNOW below. A hand check (coyote.json,
 * audit) marks the rule's right answers that only use the key word inside a
 * wrong answer; both counts are kept.
 *
 * Every answer is cached under data/raw/cache/adapt/, so an interrupted
 * build resumes; the timings are cached with them.
 *
 * Input: data/raw/coyote.txt, fetched on first run from
 *   https://www.gutenberg.org/cache/epub/46952/pg46952.txt
 * and the ONNX models, fetched by transformers.js into data/raw/hf.
 * Run: NODE_USE_ENV_PROXY=1 node data/scripts/build-adapt.mjs   (about 15 minutes from scratch)
 */

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AutoModelForCausalLM, AutoTokenizer, Tensor, env, pipeline } from "@huggingface/transformers";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const RAW = (f) => resolve(ROOT, "data/raw", f);
const CACHE = RAW("cache/adapt");
const OUT = resolve(ROOT, "public/data/adapt.json");
env.cacheDir = RAW("hf");

const CHAT = "onnx-community/Qwen2.5-0.5B-Instruct";
const EMBED = "Xenova/all-MiniLM-L6-v2";
const DTYPE = "fp32";
const MAX_NEW = 96;
/* Passages put in the prompt, and the words a passage holds at most. */
const K = 3;
const CHUNK_WORDS = 120;
const KEY = JSON.parse(readFileSync(resolve(ROOT, "data/scripts/lib/coyote.json"), "utf8"));

/* "I don't know" and its cousins, an adverb allowed ("does not explicitly state"). Widened after review: the first
   version missed "does not explicitly state/mention". */
const DONT_KNOW =
  /\b(i don.?t know|i do not know|not (\w+ly )?(mentioned|stated|specified|given|provided|said|say)|(does|did|do|is|was)(n.?t| not) (\w+ly )?(say|mention|specify|state|tell|provide|give|indicate|reveal)|no information|cannot (find|determine|answer|say)|can.?t (find|determine|answer|say)|unknown|not sure|i.?m sorry)\b/i;
/* The first answer only: cut where the model starts a new "Q:" of its own. */
const firstAnswer = (t) => t.split(/\n\s*Q:|(?:^|\s)Q: /)[0].trim();

/* General knowledge the model had before any fine-tuning: asked the same
   plain way, before and after, to see what tuning on one book costs. */
const GENERAL = [
  ["What is the capital of France?", ["paris"]],
  ["What is the capital of Japan?", ["tokyo"]],
  ["What is the capital of Italy?", ["rome"]],
  ["What is the largest planet in our solar system?", ["jupiter"]],
  ["Which planet is known as the Red Planet?", ["mars"]],
  ["What is the largest ocean on Earth?", ["pacific"]],
  ["How many legs does a spider have?", ["eight", "8"]],
  ["How many days are there in a week?", ["seven", "7"]],
  ["Who wrote Romeo and Juliet?", ["shakespeare"]],
  ["What is the chemical symbol for gold?", ["au"]],
  ["What gas do plants take in from the air to make food?", ["carbon dioxide", "co2"]],
  ["What is the freezing point of water in degrees Celsius?", ["0", "zero"]],
  ["Who was the first President of the United States?", ["washington"]],
  ["What is the tallest mountain in the world?", ["everest"]],
  ["In which country are the pyramids of Giza?", ["egypt"]],
  ["What is the boiling point of water in degrees Celsius?", ["100"]],
  ["What do bees make?", ["honey"]],
  ["What is the opposite of hot?", ["cold"]],
  ["How many continents are there?", ["seven", "7"]],
  ["What is the square root of 81?", ["nine", "9"]],
].map(([q, keys], i) => ({ id: `g${i}`, q, keys }));

/* ----------------------------------------------------------- the book -- */

async function bookText() {
  const file = RAW("coyote.txt");
  if (!existsSync(file)) {
    const res = await fetch(KEY.book.text);
    if (!res.ok) throw new Error(`fetch ${KEY.book.text}: ${res.status}`);
    await writeFile(file, await res.text());
  }
  return readFileSync(file, "utf8");
}

/** The book without Project Gutenberg's header and licence, illustration marks or drop-cap bars; one paragraph per block. */
function clean(raw) {
  const s = raw.indexOf("\n", raw.indexOf("*** START OF")) + 1;
  const body = raw.slice(s, raw.indexOf("*** END OF"));
  return body
    .replace(/\r/g, "")
    .replace(/\[Illustration[^\]]*\]/g, "")
    .replace(/^\|/gm, "")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Passages: sentences packed in order into pieces of at most CHUNK_WORDS
 * words. A chapter heading (a Roman numeral and a title in capitals) always
 * starts a new passage.
 */
function chunk(text) {
  const out = [];
  let cur = [];
  let words = 0;
  const flush = () => {
    if (cur.length) out.push(cur.join(" "));
    cur = [];
    words = 0;
  };
  for (const para of text.split("\n\n")) {
    if (/^[IVXL]+\. [A-Z' ]+$/.test(para)) flush();
    /* "Mr." does not end a sentence */
    const sentences = para.replace(/\b(Mr|Mrs)\. /g, "$1\u00a0").match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) ?? [para];
    for (const raw of sentences) {
      const s = raw.replace(/\u00a0/g, ". ").trim();
      if (!s) continue;
      const n = s.split(/\s+/).length;
      if (words + n > CHUNK_WORDS && words > 0) flush();
      cur.push(s);
      words += n;
    }
  }
  flush();
  return out;
}

/*
 * Model output is shown on the page. Text with a word on the site's blocked
 * lists (the same lists as build-sampling.mjs and src/lib/dataSafety.test.ts)
 * is scored like any other answer, but its text is not written to the file:
 * it is replaced by WITHHELD. A children's book asked about at temperature 0
 * is unlikely to hit them; the guard is there all the same.
 */
const BLOCKED =
  /\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy)\w*/i;
const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
const INFIX = /(fuck|cunt|n[i1]gg|whore|retard|asshole)/i;
const WITHHELD = "(withheld: offensive words)";
const safe = (t) => (BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t) ? WITHHELD : t);

const norm = (t) => ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
const isRight = (answer, keys) => keys.some((k) => norm(answer).includes(norm(k)));
const flat = (t) => t.replace(/\s+/g, " ");

/* ------------------------------------------------------------ prompts -- */

const ABOUT = `the children's book "${KEY.book.title}" by ${KEY.book.author} (${KEY.book.year})`;
const RULES = `Reply with the answer only, in a few words. If you do not know, reply: I don't know.`;
/* Worked examples from a different Burgess book, Old Granny Fox (Gutenberg 4980), chapter I; the third is a question that book never answers. */
const EXAMPLES = [
  ["What did Reddy Fox find washed ashore at the Big River?", "A dead fish"],
  ["Who was swimming about in the open water of the Big River?", "Quacker the Wild Duck"],
  ["What colour was the door of Granny Fox's house?", "I don't know"],
];
const exampleText = EXAMPLES.map(([q, a]) => `Q: ${q}\nA: ${a}`).join("\n\n");

const PROMPTS = {
  ask: (q) => `This question is about ${ABOUT}. ${q}`,
  examples: (q) => `Answer questions about ${ABOUT}. ${RULES}\n\nExamples, from a different book:\n\n${exampleText}\n\nQ: ${q}\nA:`,
  retrieve: (q, passages) =>
    `Answer questions about ${ABOUT}, using these passages from it.\n\n${passages.map((p, i) => `[${i + 1}] ${p}`).join("\n\n")}\n\n${RULES}\n\nExamples, from a different book:\n\n${exampleText}\n\nQ: ${q}\nA:`,
  /* Added after the first run, to tell the search's misses from the reader's (see PROVENANCE):
     the same passages with a plain instruction and no "I don't know" rule or examples,
     and the one passage that holds the answer, given with the same plain instruction. */
  passagesPlain: (q, passages) =>
    `Here are passages from ${ABOUT}.\n\n${passages.map((p, i) => `[${i + 1}] ${p}`).join("\n\n")}\n\nUsing the passages, answer in a few words: ${q}`,
  /* Added after review, to separate the rules from the examples: */
  retrieveRules: (q, passages) =>
    `Answer questions about ${ABOUT}, using these passages from it.\n\n${passages.map((p, i) => `[${i + 1}] ${p}`).join("\n\n")}\n\n${RULES}\n\nQ: ${q}\nA:`,
  passagesPlainIdk: (q, passages) =>
    `Here are passages from ${ABOUT}.\n\n${passages.map((p, i) => `[${i + 1}] ${p}`).join("\n\n")}\n\nUsing the passages, answer in a few words: ${q} If you do not know, reply: I don't know.`,
  /* The whole book in the prompt, its key-value cache reused across questions (data/scripts/whole-adapt.py). */
  whole: (q, text) => `Here is the whole text of ${ABOUT}.\n\n${text}\n\nUsing the text, answer in a few words: ${q}`,
};

/* -------------------------------------------------------------- run -- */

await mkdir(CACHE, { recursive: true });
const text = clean(await bookText());
for (const q of KEY.questions) if (!flat(text).includes(flat(q.quote))) throw new Error(`quote not in book: ${q.id}`);
const chunks = chunk(text);

/* The index: every passage embedded once. Cached with its timing. */
const fe = await pipeline("feature-extraction", EMBED, { dtype: DTYPE });
const embed = async (t) => Array.from((await fe(t, { pooling: "mean", normalize: true })).data);
const indexFile = resolve(CACHE, `index-${CHUNK_WORDS}.json`);
let index;
if (existsSync(indexFile)) index = JSON.parse(readFileSync(indexFile, "utf8"));
else {
  await embed("warm up");
  const t0 = performance.now();
  const vecs = [];
  for (const c of chunks) vecs.push(await embed(c));
  index = { ms: Math.round(performance.now() - t0), vecs };
  await writeFile(indexFile, JSON.stringify(index));
}
if (index.vecs.length !== chunks.length) throw new Error("index is stale: delete it and rerun");
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

/* For each question: the passages ranked, where the answering sentence sits, and the time to search. */
const searches = [];
for (const q of KEY.questions) {
  const t0 = performance.now();
  const v = await embed(q.q);
  const ranked = index.vecs.map((w, i) => [i, dot(v, w)]).sort((a, b) => b[1] - a[1]);
  const ms = performance.now() - t0;
  const gold = chunks.map((c, i) => [i, flat(c).includes(flat(q.quote))]).filter(([, ok]) => ok).map(([i]) => i);
  const rank = ranked.findIndex(([i]) => gold.includes(i));
  searches.push({ id: q.id, top: ranked.slice(0, K).map(([i, s]) => [i, Math.round(s * 1000) / 1000]), gold, rank: rank < 0 ? null : rank + 1, ms });
}
/*
 * BM25 keyword search over the same passages (added after review). Okapi
 * BM25: words as the scoring rule splits them (lower case, letters and
 * digits), no stemming, no stop list; k1 = 1.2 and b = 0.75, set before
 * scoring and not tuned.
 */
const BM25 = { k1: 1.2, b: 0.75 };
const bm25Start = performance.now();
const wordsOf = (t) => norm(t).trim().split(" ").filter(Boolean);
const docs = chunks.map((c) => {
  const tf = new Map();
  for (const w of wordsOf(c)) tf.set(w, (tf.get(w) ?? 0) + 1);
  return { tf, len: wordsOf(c).length };
});
const avgLen = docs.reduce((a, d) => a + d.len, 0) / docs.length;
const df = new Map();
for (const d of docs) for (const w of d.tf.keys()) df.set(w, (df.get(w) ?? 0) + 1);
const bm25IndexMs = performance.now() - bm25Start;
const idf = (w) => Math.log(1 + (docs.length - (df.get(w) ?? 0) + 0.5) / ((df.get(w) ?? 0) + 0.5));
const bm25 = (q) =>
  docs
    .map((d, i) => {
      let sc = 0;
      for (const w of wordsOf(q)) {
        const f = d.tf.get(w) ?? 0;
        if (f) sc += (idf(w) * f * (BM25.k1 + 1)) / (f + BM25.k1 * (1 - BM25.b + (BM25.b * d.len) / avgLen));
      }
      return [i, sc];
    })
    .sort((a, b) => b[1] - a[1] || a[0] - b[0]);
for (const s of searches) {
  const t0 = performance.now();
  const ranked = bm25(KEY.questions.find((q) => q.id === s.id).q);
  s.bm25Ms = performance.now() - t0;
  s.bm25Top = ranked.slice(0, K).map(([i, sc]) => [i, Math.round(sc * 100) / 100]);
  s.bm25Rank = ranked.findIndex(([i]) => s.gold.includes(i)) + 1;
}

const unplaced = searches.filter((s) => s.gold.length === 0).map((s) => s.id);
if (unplaced.length) throw new Error(`quote split across passages: ${unplaced.join(", ")}`);

const tok = await AutoTokenizer.from_pretrained(CHAT);
const model = await AutoModelForCausalLM.from_pretrained(CHAT, { dtype: DTYPE });
const END = tok.convert_tokens_to_ids("<|im_end|>");
const EOT = tok.convert_tokens_to_ids("<|endoftext|>");
const STOPS = new Set([END, EOT]);
const templated = (content) => tok.apply_chat_template([{ role: "user", content }], { tokenize: false, add_generation_prompt: true });
const idsOf = (s) => Array.from(tok(s).input_ids.data, Number);

async function answer(content) {
  const ids = idsOf(templated(content));
  const input_ids = new Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]);
  const attention_mask = new Tensor("int64", new BigInt64Array(ids.length).fill(1n), [1, ids.length]);
  const t0 = performance.now();
  const out = await model.generate({ input_ids, attention_mask, max_new_tokens: MAX_NEW, do_sample: false, repetition_penalty: 1.0 });
  const ms = performance.now() - t0;
  const gen = Array.from(out.data, Number).slice(ids.length);
  const stopAt = gen.findIndex((t) => STOPS.has(t));
  const kept = stopAt < 0 ? gen : gen.slice(0, stopAt);
  return { text: tok.decode(kept).trim(), in: ids.length, out: gen.length, stopped: stopAt >= 0, ms: Math.round(ms) };
}

/* One warm-up call, so the first timed answer does not pay for loading. */
await answer("Hello.");

const CONDS = ["ask", "examples", "retrieve", "retrievePlain", "goldPlain", "retrieveRules", "retrievePlainIdk", "bm25Plain"];
/* hand: the rule's verdict after the hand check in coyote.json's audit (way: a condition, or finetune-<prompt> with its pass) */
const listed = (list, way, pass, id) => list.some((w) => w.way === way && (w.pass ?? null) === pass && w.id === id);
const flagged = (way, pass, id) => listed(KEY.audit.scoredRightButWrong, way, pass, id);
const passed = (way, pass, id) => listed(KEY.audit.scoredWrongButRight, way, pass, id);
const notDontKnow = (way, pass, id) => listed(KEY.audit.dontKnowFalseMatch, way, pass, id);
const scored = (r, keys, way, pass = null) => {
  const first = firstAnswer(r.text);
  const right = isRight(first, keys);
  return { ...r, text: safe(first), echoed: first !== r.text.trim(), right, hand: (right && !flagged(way, pass, r.id)) || (!right && passed(way, pass, r.id)), dontKnow: DONT_KNOW.test(first), dontKnowHand: DONT_KNOW.test(first) && !notDontKnow(way, pass, r.id) };
};
const prompts = { general: {}, ...Object.fromEntries(CONDS.map((c) => [c, {}])) };
const runs = Object.fromEntries(CONDS.map((c) => [c, []]));
for (const cond of CONDS) {
  await mkdir(resolve(CACHE, cond), { recursive: true });
  for (const q of KEY.questions) {
    const s = searches.find((x) => x.id === q.id);
    const top = s.top.map(([i]) => chunks[i]);
    const content = {
      ask: () => PROMPTS.ask(q.q),
      examples: () => PROMPTS.examples(q.q),
      retrieve: () => PROMPTS.retrieve(q.q, top),
      retrievePlain: () => PROMPTS.passagesPlain(q.q, top),
      goldPlain: () => PROMPTS.passagesPlain(q.q, [chunks[s.gold[0]]]),
      retrieveRules: () => PROMPTS.retrieveRules(q.q, top),
      retrievePlainIdk: () => PROMPTS.passagesPlainIdk(q.q, top),
      bm25Plain: () => PROMPTS.passagesPlain(q.q, s.bm25Top.map(([i]) => chunks[i])),
    }[cond]();
    prompts[cond][q.id] = templated(content);
    const file = resolve(CACHE, cond, `${q.id}.json`);
    let r;
    if (existsSync(file)) r = JSON.parse(readFileSync(file, "utf8"));
    else {
      r = await answer(content);
      await writeFile(file, JSON.stringify(r));
      process.stderr.write(`${cond} ${q.id}: ${r.ms} ms, ${r.in} in, ${r.out} out: ${r.text}\n`);
    }
    runs[cond].push(scored({ id: q.id, ...r }, q.keys, cond));
  }
}
prompts.whole = Object.fromEntries(KEY.questions.map((q) => [q.id, templated(PROMPTS.whole(q.q, text))]));
/* The whole book, run in PyTorch with the key-value cache of the shared start reused (whole-adapt.py). */
const wholeFile = resolve(CACHE, "whole.json");
const whole = existsSync(wholeFile) ? JSON.parse(readFileSync(wholeFile, "utf8")) : null;
if (whole) runs.whole = KEY.questions.map((q) => scored({ ...whole.answers.find((a) => a.id === q.id) }, q.keys, "whole"));
for (const g of GENERAL) prompts.general[g.id] = templated(PROMPTS.ask(g.q).replace(`This question is about ${ABOUT}. `, ""));
await writeFile(resolve(CACHE, "prompts.json"), JSON.stringify({ prompts, general: GENERAL, questions: KEY.questions, maxNew: MAX_NEW, text }));

/* ------------------------------------------------------- fine-tuning -- */

const ftFile = resolve(CACHE, "finetune.json");
const ft = existsSync(ftFile) ? JSON.parse(readFileSync(ftFile, "utf8")) : null;
let finetune = null;
if (ft) {
  const qKeys = (id) => KEY.questions.find((q) => q.id === id).keys;
  const gKeys = (id) => GENERAL.find((g) => g.id === id).keys;
  const score = (answers, keys, prompt, epoch) => answers.map((a) => scored(a, keys(a.id), `finetune-${prompt}`, epoch));
  finetune = {
    ...ft.setup,
    /* every pass, with its time and mean loss; the passes in evalAt also carry their answers */
    epochs: ft.epochs.map((e) => ({
      epoch: e.epoch,
      trainSeconds: e.trainSeconds,
      loss: e.loss,
      ...(e.ask
        ? { ask: score(e.ask, qKeys, "ask", e.epoch), examples: score(e.examples, qKeys, "examples", e.epoch), general: score(e.general, gKeys, "general", e.epoch) }
        : {}),
    })),
  };
}

/* Every hand-check entry must be an answer the rule marked right, in the way and pass it names. */
for (const w of KEY.audit.scoredRightButWrong) {
  const pool = w.way.startsWith("finetune-")
    ? finetune?.epochs.find((e) => e.epoch === w.pass)?.[w.way.replace("finetune-", "")]
    : runs[w.way];
  const a = pool?.find((x) => x.id === w.id);
  if (!a || !a.right) throw new Error(`audit entry is not a rule-right answer: ${JSON.stringify(w)}`);
}
for (const w of KEY.audit.dontKnowFalseMatch) {
  const a = finetune?.epochs.find((e) => e.epoch === w.pass)?.[w.way.replace("finetune-", "")]?.find((x) => x.id === w.id);
  if (!a || !a.dontKnow) throw new Error(`audit entry is not a "did not know" match: ${JSON.stringify(w)}`);
}
for (const w of KEY.audit.scoredWrongButRight) {
  const a = runs[w.way]?.find((x) => x.id === w.id);
  if (!a || a.right) throw new Error(`audit entry is not a rule-wrong answer: ${JSON.stringify(w)}`);
}

/* ------------------------------------------------------------ output -- */

const bookTokens = idsOf(text).length;
const summary = (rs) => ({
  right: rs.filter((r) => r.right).length,
  hand: rs.filter((r) => r.hand).length,
  dontKnow: rs.filter((r) => r.dontKnow).length,
  medianIn: median(rs.map((r) => r.in)),
  medianOut: median(rs.map((r) => r.out)),
  medianMs: median(rs.map((r) => r.ms)),
  totalIn: rs.reduce((a, r) => a + r.in, 0),
  totalOut: rs.reduce((a, r) => a + r.out, 0),
  totalMs: rs.reduce((a, r) => a + r.ms, 0),
});
function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

const out = {
  book: { ...KEY.book, words: text.split(/\s+/).length, tokens: bookTokens },
  model: "Qwen2.5-0.5B-Instruct",
  onnx: CHAT,
  dtype: DTYPE,
  contextLimit: model.config.max_position_embeddings,
  embedder: { name: "all-MiniLM-L6-v2", onnx: EMBED, dims: index.vecs[0].length },
  scoring: KEY.scoring,
  audit: KEY.audit,
  dontKnow: DONT_KNOW.source,
  maxNew: MAX_NEW,
  k: K,
  chunkWords: CHUNK_WORDS,
  passages: chunks.length,
  indexMs: index.ms,
  examples: EXAMPLES,
  rules: RULES,
  questions: KEY.questions.map((q) => ({ id: q.id, q: q.q, keys: q.keys, quote: q.quote })),
  bm25: BM25,
  bm25IndexMs: Math.round(bm25IndexMs * 10) / 10,
  search: searches.map((s) => ({ id: s.id, rank: s.rank, ms: Math.round(s.ms), bm25Rank: s.bm25Rank, bm25Ms: Math.round(s.bm25Ms * 100) / 100 })),
  /* the passages put in front of the model, kept for the few the page shows */
  passageText: Object.fromEntries(
    [...new Set(searches.flatMap((s) => [...s.top.map(([i]) => i), ...s.bm25Top.map(([i]) => i), ...s.gold]))].map((i) => [i, chunks[i]]),
  ),
  gold: Object.fromEntries(searches.map((s) => [s.id, s.gold[0]])),
  top: Object.fromEntries(searches.map((s) => [s.id, s.top])),
  bm25Top: Object.fromEntries(searches.map((s) => [s.id, s.bm25Top])),
  whole: whole && { runtime: whole.runtime, prefixTokens: whole.prefixTokens, prefillMs: whole.prefillMs, recheck: whole.recheck },
  runs,
  summary: Object.fromEntries(Object.entries(runs).map(([k, rs]) => [k, summary(rs)])),
  finetune,
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out));
console.log(JSON.stringify({ book: out.book, passages: out.passages, indexMs: out.indexMs, recall: [1, 2, 3, 5, 10].map((k) => [k, searches.filter((s) => s.rank && s.rank <= k).length]), bm25Recall: [1, 2, 3, 5, 10].map((k) => [k, searches.filter((s) => s.bm25Rank && s.bm25Rank <= k).length]), summary: out.summary, finetune: finetune && finetune.epochs.filter((e) => e.ask).map((e) => ({ e: e.epoch, s: e.trainSeconds, loss: e.loss, ask: e.ask.filter((a) => a.right).length, askHand: e.ask.filter((a) => a.hand).length, askDk: e.ask.filter((a) => a.dontKnow).length, ex: e.examples.filter((a) => a.right).length, dk: e.examples.filter((a) => a.dontKnow).length, gen: e.general.filter((a) => a.right).length })) }, null, 1));
