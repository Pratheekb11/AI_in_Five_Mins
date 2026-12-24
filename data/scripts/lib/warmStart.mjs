/**
 * Chapter 1's character model (lib/charModel.mjs), taken apart so its weights
 * can be carried from one book to the next: AI engineer, chapter 15.
 *
 * Same five characters of context, same 10 numbers a character, same 128
 * neurons, same plain gradient descent, same dice. build-warm.mjs trains it on
 * Alice first and stops if the losses are not the ones chapter 1 published,
 * number for number, so this is that model and not a copy that drifted.
 *
 * What is new here is only the plumbing: a run can start from weights handed
 * to it, draw each batch from two texts in a chosen proportion, and be scored
 * on several held-back blocks as it goes.
 */

import { readFile } from "node:fs/promises";
import { CONTEXT as C, EMBED as E, HIDDEN as H, rng, SEED } from "./charModel.mjs";

const IN_W = C * E;

/** Chapter 1's clean-up: lower case, straight quotes, one space, a 36-character alphabet. */
export const tidy = (raw) =>
  raw
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .replace(/[^a-z .,'!?;:\-"]/g, "")
    .replace(/ +/g, " ")
    .trim();

/**
 * The cookery book: the recipes only, each without its number, whole recipes
 * dealt out ten at a time: eight to train on, the ninth to watch, the tenth to
 * test. Whole recipes, so no recipe is half practised on and half scored.
 */
export async function loadRecipes(path) {
  const raw = (await readFile(path, "utf8")).replace(/\r/g, "");
  const from = raw.indexOf("No. 1. BOILED BEEF.");
  const to = raw.indexOf("\nINDEX.\n", from);
  if (from < 0 || to < 0) throw new Error("the cookery book is not the file expected");
  const recipes = raw
    .slice(from, to)
    .split(/^No\. \d+\. /m)
    .slice(1)
    .map(tidy);
  const deal = (keep) => recipes.filter((_, i) => keep(i % 10));
  const list = { train: deal((k) => k < 8), watch: deal((k) => k === 8), test: deal((k) => k === 9) };
  return { recipes: recipes.length, list, train: list.train.join(" "), watch: list.watch.join(" "), test: list.test.join(" ") };
}

/** A fresh model, chapter 1's way, and the generator chapter 1 goes on to draw batches from. */
export function fresh(V, seed) {
  const r = rng(SEED + seed);
  const gauss = () => {
    let u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  };
  const w = {
    Emb: new Float64Array(V * E).map(() => gauss()),
    W1: new Float64Array(IN_W * H).map(() => (gauss() * (5 / 3)) / Math.sqrt(IN_W)),
    b1: new Float64Array(H).map(() => gauss() * 0.01),
    W2: new Float64Array(H * V).map(() => gauss() * 0.01),
    b2: new Float64Array(V),
  };
  return { w, r };
}

export const copyWeights = (w) => Object.fromEntries(Object.entries(w).map(([k, a]) => [k, Float64Array.from(a)]));

/** One model around a set of weights: score text, write text, take a step. */
export function machine(w, V) {
  const { Emb, W1, b1, W2, b2 } = w;
  const x = new Float64Array(IN_W);
  const h = new Float64Array(H);
  const p = new Float64Array(V);
  const g = Object.fromEntries(Object.entries(w).map(([k, a]) => [k, new Float64Array(a.length)]));
  const dh = new Float64Array(H);
  const dx = new Float64Array(IN_W);

  /* Sums run in the same order as charModel's, so the floats match to the bit. */
  function forward(D, pos) {
    for (let c = 0; c < C; c++) {
      const o = D[pos - C + c] * E;
      for (let e = 0; e < E; e++) x[c * E + e] = Emb[o + e];
    }
    for (let j = 0; j < H; j++) h[j] = b1[j];
    for (let i = 0; i < IN_W; i++) {
      const a = x[i];
      const o = i * H;
      for (let j = 0; j < H; j++) h[j] += a * W1[o + j];
    }
    for (let j = 0; j < H; j++) h[j] = Math.tanh(h[j]);
    for (let k = 0; k < V; k++) p[k] = b2[k];
    for (let j = 0; j < H; j++) {
      const a = h[j];
      const o = j * V;
      for (let k = 0; k < V; k++) p[k] += a * W2[o + k];
    }
    let m = -Infinity;
    for (let k = 0; k < V; k++) if (p[k] > m) m = p[k];
    let z = 0;
    for (let k = 0; k < V; k++) z += p[k] = Math.exp(p[k] - m);
    for (let k = 0; k < V; k++) p[k] /= z;
  }

  const surprise = (D, pos) => {
    forward(D, pos);
    return -Math.log(Math.max(p[D[pos]], 1e-300));
  };

  /** Mean surprise over every character of a block that has five before it. */
  function lossOver(D, lo = 0, hi = D.length) {
    let s = 0;
    for (let pos = lo + C; pos < hi; pos++) s += surprise(D, pos);
    return s / (hi - lo - C);
  }

  /** Mean surprise at given positions. */
  const lossAt = (D, at) => at.reduce((s, pos) => s + surprise(D, pos), 0) / at.length;

  /** Text, one roll at a time, from a blank line; the same dice every time. */
  function write(n, ALPHABET, seed = SEED + 777) {
    const rs = rng(seed);
    const buf = new Uint8Array(C + n).fill(ALPHABET.indexOf(" "));
    let out = "";
    for (let i = 0; i < n; i++) {
      forward(buf, C + i);
      let u = rs();
      let k = 0;
      for (; k < V - 1; k++) {
        u -= p[k];
        if (u <= 0) break;
      }
      out += ALPHABET[k];
      buf[C + i] = k;
    }
    return out;
  }

  /** The gradient of the mean surprise over a batch, a list of [text, position], left in `g`. */
  function grad(batch) {
    for (const a of Object.values(g)) a.fill(0);
    const B = batch.length;
    for (const [D, pos] of batch) {
      forward(D, pos);
      p[D[pos]] -= 1;
      for (let k = 0; k < V; k++) {
        p[k] /= B;
        g.b2[k] += p[k];
      }
      for (let j = 0; j < H; j++) {
        const o = j * V;
        const a = h[j];
        let s = 0;
        for (let k = 0; k < V; k++) {
          g.W2[o + k] += a * p[k];
          s += W2[o + k] * p[k];
        }
        dh[j] = s * (1 - a * a);
        g.b1[j] += dh[j];
      }
      for (let i = 0; i < IN_W; i++) {
        const o = i * H;
        const a = x[i];
        let s = 0;
        for (let j = 0; j < H; j++) {
          g.W1[o + j] += a * dh[j];
          s += W1[o + j] * dh[j];
        }
        dx[i] = s;
      }
      for (let c = 0; c < C; c++) {
        const o = D[pos - C + c] * E;
        for (let e = 0; e < E; e++) g.Emb[o + e] += dx[c * E + e];
      }
    }
    return g;
  }

  /** One nudge. */
  function step(batch, rate) {
    grad(batch);
    for (const n of ["Emb", "W1", "b1", "W2", "b2"]) {
      const a = w[n];
      const d = g[n];
      for (let i = 0; i < a.length; i++) a[i] -= rate * d[i];
    }
  }

  return { surprise, lossOver, lossAt, write, grad, step };
}
