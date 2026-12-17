/**
 * Generates public/data/chat.json
 *
 * AI engineer, chapter 12: how a chat model is made.
 *
 * Two published models from one family, identical in shape and in their
 * pretraining: Qwen2.5-0.5B (the base model, pretrained only) and
 * Qwen2.5-0.5B-Instruct (the same model after instruction tuning and
 * preference tuning). Everything here compares the two.
 *
 *   weights   how far post-training moved every weight, tensor by tensor,
 *             straight from the two safetensors files
 *   shift     the chat model answers 40 real requests (greedy, and again
 *             with its default repetition penalty); the base
 *             model is shown the very same tokens and we record, at every
 *             token of each answer, whether the base model would have
 *             picked it too (after Lin et al. 2023, "The Unlocking Spell on
 *             Base LLMs")
 *   stop      once each answer is done, the chance each model gives to
 *             stopping there; and the base model, writing its own answers
 *             with and without the chat template, up to the same 1,024
 *             tokens: did it stop by itself
 *
 * Requests: the first 10 with no context and under 300 characters in each of four categories of
 * databricks-dolly-15k (CC BY-SA 3.0), in file order.
 *
 * Generation is greedy, so it is the same every run; each request's results
 * are cached under data/raw/cache/chat/, so an interrupted build resumes.
 *
 * Input:
 *   data/raw/qwen-base/model.safetensors      https://huggingface.co/Qwen/Qwen2.5-0.5B
 *   data/raw/qwen-instruct/model.safetensors  https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct
 *   data/raw/dolly/dolly.jsonl                https://huggingface.co/datasets/databricks/databricks-dolly-15k
 *   and the ONNX builds onnx-community/Qwen2.5-0.5B(-Instruct), fetched by
 *   transformers.js into data/raw/hf on first run.
 * Run: NODE_USE_ENV_PROXY=1 node data/scripts/build-chat.mjs   (one to two hours, 8 GB)
 */

import { closeSync, existsSync, openSync, readFileSync, readSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AutoModelForCausalLM, AutoTokenizer, env } from "@huggingface/transformers";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const RAW = (f) => resolve(ROOT, "data/raw", f);
const CACHE = RAW("cache/chat");
const OUT = resolve(ROOT, "public/data/chat.json");
env.cacheDir = RAW("hf");

const BASE = "onnx-community/Qwen2.5-0.5B";
const CHAT = "onnx-community/Qwen2.5-0.5B-Instruct";
const DTYPE = "fp32";
const CATEGORIES = ["open_qa", "brainstorming", "creative_writing", "general_qa"];
const PER = 10;
/* Every run, by either model, may write up to this many tokens. */
const MAX_LONG = 1024;
const r4 = (x) => Math.round(x * 10000) / 10000;

/* ------------------------------------------------------------ weights -- */

function header(path) {
  const fd = openSync(path, "r");
  const len = Buffer.alloc(8);
  readSync(fd, len, 0, 8, 0);
  const n = Number(len.readBigUInt64LE());
  const h = Buffer.alloc(n);
  readSync(fd, h, 0, n, 8);
  return { fd, start: 8 + n, tensors: JSON.parse(h.toString("utf8")) };
}

/** A bf16 tensor as float32. */
function read(f, name) {
  const t = f.tensors[name];
  if (t.dtype !== "BF16") throw new Error(`${name} is ${t.dtype}, not BF16`);
  const [a, b] = t.data_offsets;
  const buf = Buffer.alloc(b - a);
  readSync(f.fd, buf, 0, b - a, f.start + a);
  const u16 = new Uint16Array(buf.buffer, buf.byteOffset, (b - a) / 2);
  const u32 = new Uint32Array(u16.length);
  for (let i = 0; i < u16.length; i++) u32[i] = u16[i] << 16;
  return new Float32Array(u32.buffer);
}

function weights() {
  const fb = header(RAW("qwen-base/model.safetensors"));
  const fi = header(RAW("qwen-instruct/model.safetensors"));
  const names = Object.keys(fb.tensors).filter((k) => k !== "__metadata__").sort();
  let numbers = 0;
  let same = 0;
  let base2 = 0;
  let diff2 = 0;
  const kinds = new Map();
  const layers = [];
  for (const name of names) {
    const a = read(fb, name);
    const b = read(fi, name);
    let s0 = 0;
    let s1 = 0;
    let eq = 0;
    for (let i = 0; i < a.length; i++) {
      s0 += a[i] * a[i];
      s1 += (b[i] - a[i]) ** 2;
      if (a[i] === b[i]) eq += 1;
    }
    numbers += a.length;
    same += eq;
    base2 += s0;
    diff2 += s1;
    const kind = name
      .replace(/^model\.layers\.\d+\./, "")
      .replace(/^model\./, "")
      .replace(/\.(weight|bias)$/, "");
    const k = kinds.get(kind) ?? { kind, numbers: 0, base2: 0, diff2: 0 };
    k.numbers += a.length;
    k.base2 += s0;
    k.diff2 += s1;
    kinds.set(kind, k);
    const m = name.match(/^model\.layers\.(\d+)\./);
    if (m) {
      const l = Number(m[1]);
      layers[l] ??= { layer: l, base2: 0, diff2: 0 };
      layers[l].base2 += s0;
      layers[l].diff2 += s1;
    }
  }
  closeSync(fb.fd);
  closeSync(fi.fd);
  return {
    numbers,
    unchanged: r4(same / numbers),
    relative: r4(Math.sqrt(diff2 / base2)),
    byKind: [...kinds.values()].map((k) => ({ kind: k.kind, numbers: k.numbers, relative: r4(Math.sqrt(k.diff2 / k.base2)) })),
    byLayer: layers.map((l) => ({ layer: l.layer, relative: r4(Math.sqrt(l.diff2 / l.base2)) })),
  };
}

/* ----------------------------------------------------------- requests -- */

function requests() {
  const rows = readFileSync(RAW("dolly/dolly.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  return CATEGORIES.flatMap((c) =>
    rows
      .filter((r) => r.category === c && !r.context.trim() && r.instruction.length < 300)
      .slice(0, PER)
      .map((r) => ({ category: c, instruction: r.instruction.trim() })),
  );
}

/* ----------------------------------------------------------- the runs -- */

const tok = await AutoTokenizer.from_pretrained(CHAT);
const models = {
  base: await AutoModelForCausalLM.from_pretrained(BASE, { dtype: DTYPE }),
  chat: await AutoModelForCausalLM.from_pretrained(CHAT, { dtype: DTYPE }),
};
const END = tok.convert_tokens_to_ids("<|im_end|>");
const EOT = tok.convert_tokens_to_ids("<|endoftext|>");
const STOPS = new Set([END, EOT]);

/** The prompt as token ids: with the chat template, or as raw text. */
function promptIds(text, template) {
  const s = template
    ? tok.apply_chat_template([{ role: "user", content: text }], { tokenize: false, add_generation_prompt: true })
    : text;
  return { text: s, ids: Array.from(tok(s).input_ids.data, Number) };
}

/**
 * Greedy: always the top choice. The Instruct model's generation_config asks
 * for a repetition penalty of 1.1 and the base model's does not; it is turned
 * off here so both models write their own top choices.
 */
async function generate(model, ids, max = MAX_LONG, penalty = 1.0) {
  const { Tensor } = await import("@huggingface/transformers");
  const input_ids = new Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]);
  const attention_mask = new Tensor("int64", new BigInt64Array(ids.length).fill(1n), [1, ids.length]);
  const out = await model.generate({ input_ids, attention_mask, max_new_tokens: max, do_sample: false, repetition_penalty: penalty });
  const all = Array.from(out.data, Number);
  const gen = all.slice(ids.length);
  const stopAt = gen.findIndex((t) => STOPS.has(t));
  const answer = stopAt < 0 ? gen : gen.slice(0, stopAt);
  return { answer, stopped: stopAt >= 0 };
}

/**
 * For each answer token: its rank under `model` given everything before it,
 * and the model's top pick there. Also, once the answer is complete, the
 * chance the model gives the end-of-turn token next.
 */
async function ranks(model, promptIds_, answer) {
  const { Tensor } = await import("@huggingface/transformers");
  const ids = [...promptIds_, ...answer];
  const input_ids = new Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]);
  const attention_mask = new Tensor("int64", new BigInt64Array(ids.length).fill(1n), [1, ids.length]);
  const { logits } = await model({ input_ids, attention_mask });
  const V = logits.dims[2];
  const L = logits.data;
  const at = answer.map((t, j) => {
    const o = (promptIds_.length - 1 + j) * V;
    const mine = L[o + t];
    let rank = 0;
    let top = 0;
    for (let k = 0; k < V; k++) {
      if (L[o + k] > mine) rank += 1;
      if (L[o + k] > L[o + top]) top = k;
    }
    return { rank, top };
  });
  const o = (ids.length - 1) * V;
  let max = -Infinity;
  for (let k = 0; k < V; k++) max = Math.max(max, L[o + k]);
  let z = 0;
  for (let k = 0; k < V; k++) z += Math.exp(L[o + k] - max);
  let next = 0;
  for (let k = 0; k < V; k++) if (L[o + k] > L[o + next]) next = k;
  const pr = (k) => Math.exp(L[o + k] - max) / z;
  return { at, end: pr(END), endAny: pr(END) + pr(EOT), next };
}

await mkdir(CACHE, { recursive: true });
const REQ = requests();
if (REQ.length !== CATEGORIES.length * PER) throw new Error(`expected ${CATEGORIES.length * PER} requests, got ${REQ.length}`);

const runs = [];
for (let i = 0; i < REQ.length; i++) {
  const file = resolve(CACHE, `base${String(i).padStart(2, "0")}.json`);
  if (existsSync(file)) {
    runs.push(JSON.parse(readFileSync(file, "utf8")));
    continue;
  }
  const t0 = Date.now();
  const r = { ...REQ[i], runs: {} };
  for (const template of [true, false]) {
    const g = await generate(models.base, promptIds(r.instruction, template).ids);
    r.runs[`base-${template ? "template" : "raw"}`] = {
      tokens: g.answer.length,
      stopped: g.stopped,
      text: tok.decode(g.answer, { skip_special_tokens: false }),
    };
  }
  await writeFile(file, JSON.stringify(r));
  runs.push(r);
  process.stderr.write(`request ${i} done in ${Math.round((Date.now() - t0) / 1000)}s\n`);
}

/* Stage 2: the chat model answers with the template, up to the same MAX_LONG
   tokens; then both models read that answer. */
const longs = [];
for (let i = 0; i < REQ.length; i++) {
  const file = resolve(CACHE, `chat${String(i).padStart(2, "0")}.json`);
  if (existsSync(file)) {
    longs.push(JSON.parse(readFileSync(file, "utf8")));
    continue;
  }
  const t0 = Date.now();
  const p = promptIds(REQ[i].instruction, true);
  const g = await generate(models.chat, p.ids, MAX_LONG);
  const rb = await ranks(models.base, p.ids, g.answer);
  const rc = await ranks(models.chat, p.ids, g.answer);
  const l = {
    tokens: g.answer.length,
    stopped: g.stopped,
    text: tok.decode(g.answer),
    pieces: g.answer.map((t) => tok.decode([t])),
    baseRank: rb.at.map((x) => x.rank),
    baseTop: rb.at.map((x) => tok.decode([x.top])),
    endBase: rb.end,
    endBaseAny: rb.endAny,
    baseNext: tok.decode([rb.next]),
    endChat: rc.end,
  };
  await writeFile(file, JSON.stringify(l));
  longs.push(l);
  process.stderr.write(`long ${i} done in ${Math.round((Date.now() - t0) / 1000)}s\n`);
}

/* Stage 3: the same, but with the repetition penalty the Instruct model's own
   generation_config asks for, as a server using its defaults would run it. */
const PENALTY = 1.1;
const pens = [];
for (let i = 0; i < REQ.length; i++) {
  const file = resolve(CACHE, `pen${String(i).padStart(2, "0")}.json`);
  if (existsSync(file)) {
    pens.push(JSON.parse(readFileSync(file, "utf8")));
    continue;
  }
  const p = promptIds(REQ[i].instruction, true);
  const g = await generate(models.chat, p.ids, MAX_LONG, PENALTY);
  const rb = await ranks(models.base, p.ids, g.answer);
  const l = { tokens: g.answer.length, stopped: g.stopped, baseRank: rb.at.map((x) => x.rank) };
  await writeFile(file, JSON.stringify(l));
  pens.push(l);
  process.stderr.write(`penalty ${i} done\n`);
}
const penAll = pens.flatMap((l) => l.baseRank);

/* ------------------------------------------------------------ summary -- */

/* Every run, at the same cap of MAX_LONG tokens: did it stop by itself. */
const conds = ["base-raw", "base-template", "chat-template"];
const runOf = (c, i) => (c === "chat-template" ? longs[i] : runs[i].runs[c]);
const template = conds.map((c) => {
  const rs = runs.map((_, i) => runOf(c, i));
  return {
    condition: c,
    runs: rs.length,
    stopped: r4(rs.filter((x) => x.stopped).length / rs.length),
    meanTokens: r4(rs.reduce((a, x) => a + x.tokens, 0) / rs.length),
  };
});

/* Lin et al.'s three kinds of token: the base model's top pick ("unshifted"),
   in its top 3 ("marginal"), or further down ("shifted"). Over the long,
   finished answers. */
const all = longs.flatMap((l) => l.baseRank.map((rank, j) => ({ rank, piece: l.pieces[j], pos: j })));
const share = (xs, f) => r4(xs.filter(f).length / xs.length);
const shiftedCounts = new Map();
for (const t of all.filter((x) => x.rank >= 3)) shiftedCounts.set(t.piece, (shiftedCounts.get(t.piece) ?? 0) + 1);
const byPos = [
  [0, 5],
  [5, 20],
  [20, 100],
  [100, Infinity],
].map(([a, b]) => {
  const xs = all.filter((x) => x.pos >= a && x.pos < b);
  return { from: a, to: Number.isFinite(b) ? b : null, tokens: xs.length, unshifted: share(xs, (x) => x.rank === 0), shifted: share(xs, (x) => x.rank >= 3) };
});

/* The end of a finished answer: the chance each model gives "end of turn". */
const done = longs.filter((l) => l.stopped);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const sig = (x) => Number(x.toPrecision(3));
const nexts = new Map();
for (const l of done) nexts.set(l.baseNext, (nexts.get(l.baseNext) ?? 0) + 1);
const ends = {
  answers: done.length,
  chat: { median: r4(median(done.map((l) => l.endChat))), min: r4(Math.min(...done.map((l) => l.endChat))) },
  /* the base model: "end of turn" alone, and either of its two stop tokens */
  base: { median: sig(median(done.map((l) => l.endBase))), max: sig(Math.max(...done.map((l) => l.endBase))) },
  baseAny: { median: sig(median(done.map((l) => l.endBaseAny))), max: sig(Math.max(...done.map((l) => l.endBaseAny))) },
  baseNext: [...nexts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)),
};

/** The example the page shows: the shortest finished answer of at least 25 tokens. */
const ex = longs
  .map((l, i) => ({ i, l }))
  .filter((x) => x.l.stopped && x.l.tokens >= 25)
  .sort((a, b) => a.l.tokens - b.l.tokens || a.i - b.i)[0];

/* The base model behind the template: how often it wrote the template's own
   system line back out, a sign it does not know the turn is over. */
const SYSTEM_LINE = "You are Qwen, created by Alibaba Cloud. You are a helpful assistant.";
const echoes = runs.filter((r) => r.runs["base-template"].text.includes(SYSTEM_LINE)).length;

/* The published recipe, from the Qwen2.5 technical report (arXiv 2412.15115),
   sections 3 and 4: not measured here. */
const RECIPE = {
  source: "https://arxiv.org/abs/2412.15115",
  pretrainTokens: 18e12,
  sftExamples: 1e6,
  sftEpochs: 2,
  dpoPairs: 150000,
  dpoEpochs: 1,
  online: "GRPO",
};

const out = {
  recipe: RECIPE,
  models: { base: "Qwen2.5-0.5B", chat: "Qwen2.5-0.5B-Instruct", onnx: [BASE, CHAT], dtype: DTYPE },
  config: { layers: 24, width: 896, heads: 14, kvHeads: 2, vocab: 151936, context: 32768 },
  requests: { source: "databricks-dolly-15k", categories: CATEGORIES, per: PER, maxLong: MAX_LONG },
  weights: weights(),
  shift: {
    answers: longs.length,
    finished: done.length,
    tokens: all.length,
    meanTokens: r4(all.length / longs.length),
    unshifted: share(all, (x) => x.rank === 0),
    marginal: share(all, (x) => x.rank > 0 && x.rank < 3),
    shifted: share(all, (x) => x.rank >= 3),
    byPos,
    withPenalty: {
      penalty: PENALTY,
      tokens: penAll.length,
      unshifted: r4(penAll.filter((r) => r === 0).length / penAll.length),
      marginal: r4(penAll.filter((r) => r > 0 && r < 3).length / penAll.length),
      shifted: r4(penAll.filter((r) => r >= 3).length / penAll.length),
    },
    /* answers whose very first token the base model would not have picked
       (further down its list), and how many of those open "As an AI ..." */
    openers: {
      shifted: longs.filter((l) => l.baseRank[0] >= 3).length,
      asAn: longs.filter((l) => l.baseRank[0] >= 3 && /^As an (AI|artificial intelligence) language model/.test(l.text)).length,
    },
    topShifted: [...shiftedCounts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 12),
  },
  ends,
  template,
  echoes: { runs: runs.length, echoed: echoes, line: SYSTEM_LINE },
  example: {
    index: ex.i,
    instruction: REQ[ex.i].instruction,
    templateText: promptIds(REQ[ex.i].instruction, true).text,
    category: REQ[ex.i].category,
    pieces: ex.l.pieces,
    baseRank: ex.l.baseRank,
    baseTop: ex.l.baseTop,
    endBase: sig(ex.l.endBase),
    endBaseAny: sig(ex.l.endBaseAny),
    baseNext: ex.l.baseNext,
    endChat: r4(ex.l.endChat),
    baseTemplate: runs[ex.i].runs["base-template"].text.slice(0, 1500),
    baseTemplateStopped: runs[ex.i].runs["base-template"].stopped,
    baseTemplateTokens: runs[ex.i].runs["base-template"].tokens,
    baseRawStopped: runs[ex.i].runs["base-raw"].stopped,
    baseRaw: runs[ex.i].runs["base-raw"].text,
  },
  samples: runs.map((r, i) => ({
    category: r.category,
    instruction: r.instruction,
    ...Object.fromEntries(conds.map((c) => [c, { stopped: runOf(c, i).stopped, tokens: runOf(c, i).tokens, text: runOf(c, i).text.slice(0, 400) }])),
  })),
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out));
console.log(JSON.stringify({ weights: { relative: out.weights.relative, unchanged: out.weights.unchanged }, shift: { ...out.shift, topShifted: undefined }, ends, template }));
