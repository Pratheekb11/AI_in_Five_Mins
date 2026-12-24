/**
 * Generates public/data/quant.json
 *
 * AI engineer, chapter 17: quantisation and QLoRA.
 *
 * The measuring is data/scripts/quantise.py; the plan, written before any run
 * that counts, is at its top. This gathers its files from
 * data/raw/cache/quant/, works out the shapes and byte counts of two published
 * models, and checks that everything hangs together. It chooses nothing.
 *
 * Input: the cache, and for each of Qwen2.5-7B and Qwen2.5-72B
 *   mkdir -p data/raw/qwen72b && cd data/raw/qwen72b      (and qwen7b)
 *   curl -LO https://huggingface.co/Qwen/Qwen2.5-72B/resolve/main/config.json
 *   curl -LO https://huggingface.co/Qwen/Qwen2.5-72B/resolve/main/model.safetensors.index.json
 * Run: node data/scripts/build-quantise.mjs
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const RAW = resolve(ROOT, "data/raw");
const CACHE = resolve(RAW, "cache/quant");
const OUT = resolve(ROOT, "public/data/quant.json");

const json = (...p) => JSON.parse(readFileSync(resolve(...p), "utf8"));
const cached = (...p) => json(CACHE, ...p);
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const sig = (x, n = 5) => Number(x.toPrecision(n));
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Every scoring of one model: its rounding error and the loss of each chunk. */
function gather(which) {
  const t = cached(which, "tables.json");
  const runs = {};
  for (const f of readdirSync(resolve(CACHE, which)).filter((f) => f !== "tables.json").sort()) {
    const r = cached(which, f);
    must(r.loss.length === 96 && r.loss.every(Number.isFinite), `${which}/${f}: 96 finite losses`);
    runs[r.id] = { err: sig(r.err), ...(r.kept === undefined ? {} : { kept: r.kept }), loss: r.loss.map((x) => Math.round(x * 1e4) / 1e4) };
  }
  const b = cached(`bnb-${which}.json`);
  must(b.nf4.marksSame && b.fp4.marksSame, `${which}: the library's marks are not ours`);
  must(t.tables.reduce((s, x) => s + x.in * x.out, 0) === t.inBlocks, `${which}: weights in the blocks`);
  const part = (x) => ({ ...x, loss: x.loss.map((v) => Math.round(v * 1e4) / 1e4) });
  return {
    params: t.params,
    inBlocks: t.inBlocks,
    words: t.words,
    bf16Same: t.bf16Same,
    tables: [...t.tables, t.wordTable].map(({ err, ...x }) => ({ ...Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === "number" && !Number.isInteger(v) ? sig(v) : v])), err: Object.fromEntries(Object.entries(err).map(([k, v]) => [k, sig(v)])) })),
    runs,
    bnb: { version: b.version, codesDiffer: b.codesDiffer, codes: b.codes, err: { plain: sig(b.err.plain), double: sig(b.err.double) }, plain: part(b.plain), double: part(b.double) },
  };
}

/** A model from its published config: its tables, and the weight count checked against its files. */
function shapes(dir, name) {
  const c = json(RAW, dir, "config.json");
  const index = json(RAW, dir, "model.safetensors.index.json");
  const h = c.hidden_size;
  const kv = (h / c.num_attention_heads) * c.num_key_value_heads;
  const f = c.intermediate_size;
  const L = c.num_hidden_layers;
  const tables = [["q_proj", h, h], ["k_proj", h, kv], ["v_proj", h, kv], ["o_proj", h, h], ["gate_proj", h, f], ["up_proj", h, f], ["down_proj", f, h]].map(([n, a, b]) => ({ name: n, in: a, out: b }));
  const inBlocks = L * tables.reduce((s, t) => s + t.in * t.out, 0);
  must(!c.tie_word_embeddings, `${name}: the word table and the output table are separate`);
  const words = c.vocab_size * h;
  /* Biases on q, k and v; two norms a layer and one at the end. */
  const small = L * (h + 2 * kv + 2 * h) + h;
  const params = inBlocks + 2 * words + small;
  must(params * 2 === index.metadata.total_size, `${name}: counted ${params}, its files hold ${index.metadata.total_size / 2}`);
  must(c.torch_dtype === "bfloat16", `${name}: published in bfloat16`);
  return { name, layers: L, tables, inBlocks, words, small, params, bytes: index.metadata.total_size, kv };
}

function qlora() {
  must(existsSync(resolve(CACHE, "qlora/all.done")), "the tuning runs are not finished");
  const picks = cached("qlora/picks.json");
  const all = readdirSync(resolve(CACHE, "qlora")).filter((f) => /-s\d+\.json$/.test(f)).map((f) => cached("qlora", f));
  const order = ["none", "nf4", "even3"];
  const runs = all
    .sort((a, b) => order.indexOf(a.base) - order.indexOf(b.base) || a.rate - b.rate || a.seed - b.seed)
    .map(({ base, rate, seed, curve }) => ({ base, rate, seed, curve }));
  /* Chapter 16's own runs of the unrounded base: same code and settings, another number of threads. */
  const before = json(ROOT, "public/data/lora.json").gpt2;
  const theirs = before.runs.filter((r) => r.arm === 8 && r.rate === before.picks["8"]).map((r) => Math.min(...r.curve.map((c) => c[1])));
  const ours = runs.filter((r) => r.base === "none" && r.rate === picks.none).map((r) => Math.min(...r.curve.map((c) => c[1])));
  theirs.forEach((x, i) => must(Math.abs(x - ours[i]) < 1e-3, "the unrounded arm is chapter 16's run"));
  /* An adapter beside its own base is the run it came from, scored again. */
  const merge = cached("merge.json");
  for (const r of runs.filter((r) => r.rate === picks[r.base])) {
    const again = merge.find((m) => m.seed === r.seed && m.way === (r.base === "none" ? "plain adapter into unrounded base" : `${r.base} adapter beside ${r.base} base`));
    const stop = r.curve.reduce((a, b) => (b[1] < a[1] ? b : a));
    must(again && Math.abs(again.test - stop[2]) < 5e-4 && Math.abs(again.alice - stop[3]) < 5e-4, `${r.base} seed ${r.seed}: the adapter scored again gives its run's losses`);
  }
  return { picks, stepsAPass: all[0].a_pass, runs, merge, mergeRates: cached("merge-rates.json"), still: cached("still.json").map((x) => ({ seed: x.seed, sameMark: sig(x.sameMark), lost: sig(x.lost) })) };
}

const look = cached("look.json");
const pack = cached("pack.json");
must(pack.readBackSame, "the packed table reads back as the rounded one");
must(pack.bytes === pack.weights / 2 + (4 * pack.weights) / 64, "the packed size is the arithmetic's");

const out = {
  text: { names: ["alice", "recipes", "coyote", "dolly"], each: 24, tokens: 256 },
  distil: gather("distil"),
  qwen: gather("qwen"),
  /* Two of Qwen's runs scored all in 32-bit; the rest compute in bfloat16 inside the blocks. */
  qwen32: { base: cached("qwen32", "base.json").loss.map((x) => Math.round(x * 1e4) / 1e4), group4: cached("qwen32", "even4-64.json").loss.map((x) => Math.round(x * 1e4) / 1e4) },
  look,
  pack,
  tune: qlora(),
  big: [shapes("qwen7b", "Qwen2.5-7B"), shapes("qwen72b", "Qwen2.5-72B")],
};
writeFileSync(OUT, `${JSON.stringify(out)}\n`);
console.log(`wrote ${OUT}, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
for (const m of ["distil", "qwen"]) {
  const base = mean(out[m].runs.base.loss);
  for (const [id, r] of Object.entries(out[m].runs)) if (!id.startsWith("only")) console.log(m, id.padEnd(18), r.err.toFixed(4), (mean(r.loss) - base).toFixed(4));
}
