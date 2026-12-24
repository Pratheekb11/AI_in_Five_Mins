/**
 * LoRA on chapter 1's character model: AI engineer, chapter 16.
 *
 * The model's weights are frozen. Beside each of its two big tables of
 * weights, W1 (50 inputs to 128 neurons) and W2 (128 neurons to 36 letters),
 * sits a change written as two thin tables:
 *
 *   W + (alpha / r) · B · A        A: r rows as long as the table's input side
 *                                  B: r columns as long as its output side
 *
 * A starts at small random numbers and B at zero (Hu et al. 2021, section
 * 4.1), so the change starts at exactly nothing. Only A and B are trained.
 * alpha = r here, so the scale is 1 and the learning rate, which is searched,
 * does its job. The other three pieces (the letters' own numbers, the two rows
 * of biases) stay frozen, as Hugging Face PEFT leaves them by default.
 *
 * The gradient for A and B comes from the gradient for the whole table, G:
 *   dA = Bᵀ·G,  dB = G·Aᵀ
 * which is the chain rule and not an approximation; gradCheck() compares it
 * with finite differences and build-lora.mjs runs it before training anything.
 *
 * svd() is a plain one-sided Jacobi, for the change a full fine-tune made.
 */

import { CONTEXT, EMBED, HIDDEN, rng, SEED } from "./charModel.mjs";
import { copyWeights, machine } from "./warmStart.mjs";

/** The two tables LoRA is put beside, as [name, input side, output side]. Stored input by output, row after row. */
export const tablesOf = (V) => [
  ["W1", CONTEXT * EMBED, HIDDEN],
  ["W2", HIDDEN, V],
];
/** A table can hold no more than this many independent patterns. */
export const maxRank = (V) => tablesOf(V).map(([, a, b]) => Math.min(a, b));
/** How many numbers rank r trains; r is cut to what each table can hold. */
export const adapterSize = (V, r) => tablesOf(V).reduce((s, [, a, b]) => s + Math.min(r, a, b) * (a + b), 0);

/** A fresh adapter: A as PEFT starts it (uniform, ±1/√inputs), B zero. */
export function makeAdapter(V, r, seed) {
  const dice = rng(SEED + 8000 + seed);
  return Object.fromEntries(
    tablesOf(V).map(([name, a, b]) => {
      const k = Math.min(r, a, b);
      const lim = 1 / Math.sqrt(a);
      return [name, { k, a, b, A: new Float64Array(k * a).map(() => (2 * dice() - 1) * lim), B: new Float64Array(k * b) }];
    }),
  );
}

/** The whole table of changes, B·A, written out: input by output, like the table it is added to. */
export function changeOf({ k, a, b, A, B }, out = new Float64Array(a * b)) {
  out.fill(0);
  for (let q = 0; q < k; q++)
    for (let i = 0; i < a; i++) {
      const x = A[q * a + i];
      const o = i * b;
      for (let j = 0; j < b; j++) out[o + j] += x * B[q * b + j];
    }
  return out;
}

/** The model with its adapter on: the same machine as chapter 15's, around base + change. The base arrays are only read. */
export function withAdapter(base, V, ad) {
  const w = copyWeights(base);
  const names = Object.keys(ad);
  const change = Object.fromEntries(names.map((n) => [n, new Float64Array(base[n].length)]));
  const put = () => {
    for (const n of names) {
      changeOf(ad[n], change[n]);
      for (let i = 0; i < w[n].length; i++) w[n][i] = base[n][i] + change[n][i];
    }
  };
  put();
  const m = machine(w, V);
  /** dA = Bᵀ·G and dB = G·Aᵀ, for each table. */
  function gradAB(batch) {
    const g = m.grad(batch);
    return Object.fromEntries(
      names.map((n) => {
        const { k, a, b, A, B } = ad[n];
        const G = g[n];
        const dA = new Float64Array(k * a);
        const dB = new Float64Array(k * b);
        for (let q = 0; q < k; q++)
          for (let i = 0; i < a; i++) {
            const o = i * b;
            const x = A[q * a + i];
            let s = 0;
            for (let j = 0; j < b; j++) {
              s += G[o + j] * B[q * b + j];
              dB[q * b + j] += G[o + j] * x;
            }
            dA[q * a + i] = s;
          }
        return [n, { dA, dB }];
      }),
    );
  }
  function step(batch, rate) {
    const g = gradAB(batch);
    for (const n of names) {
      const { A, B } = ad[n];
      for (let i = 0; i < A.length; i++) A[i] -= rate * g[n].dA[i];
      for (let i = 0; i < B.length; i++) B[i] -= rate * g[n].dB[i];
    }
    put();
  }
  return { ...m, w, gradAB, step, put };
}

/** Full tuning of the two big tables only: what LoRA would be with no limit on rank. */
export function tablesOnly(w, V) {
  const m = machine(w, V);
  return {
    ...m,
    w,
    step(batch, rate) {
      const g = m.grad(batch);
      for (const [n] of tablesOf(V)) for (let i = 0; i < w[n].length; i++) w[n][i] -= rate * g[n][i];
    },
  };
}

/** Worst relative gap between the gradient above and a finite difference. */
export function gradCheck(base, V, text) {
  const ad = makeAdapter(V, 3, 1);
  const dice = rng(5);
  for (const t of Object.values(ad)) for (let i = 0; i < t.B.length; i++) t.B[i] = (dice() - 0.5) * 0.2;
  const m = withAdapter(base, V, ad);
  const batch = Array.from({ length: 8 }, (_, i) => [text, 50 + 97 * i]);
  const g = m.gradAB(batch);
  const loss = () => {
    m.put();
    return batch.reduce((s, [D, p]) => s + m.surprise(D, p), 0) / batch.length;
  };
  let worst = 0;
  for (const [n, t] of Object.entries(ad))
    for (const [x, d] of [
      [t.A, g[n].dA],
      [t.B, g[n].dB],
    ])
      for (let i = 0; i < x.length; i += 7) {
        const keep = x[i];
        x[i] = keep + 1e-5;
        const up = loss();
        x[i] = keep - 1e-5;
        const down = loss();
        x[i] = keep;
        const num = (up - down) / 2e-5;
        worst = Math.max(worst, Math.abs(num - d[i]) / Math.max(1e-6, Math.abs(num) + Math.abs(d[i])));
      }
  return worst;
}

/* ----------------------------------------------------------- patterns -- */

/**
 * Singular values and vectors of an a×b table M (row after row), one-sided
 * Jacobi on whichever side is shorter. Returns the strengths, largest first,
 * and a function giving the best copy of M that has rank r.
 */
export function svd(M, a, b) {
  const flip = a < b;
  const m = flip ? b : a;
  const n = flip ? a : b;
  /* U holds the columns to be made perpendicular, each of length m. */
  const U = Array.from({ length: n }, (_, j) => Float64Array.from({ length: m }, (_, i) => (flip ? M[j * b + i] : M[i * b + j])));
  const W = Array.from({ length: n }, (_, j) => Float64Array.from({ length: n }, (_, i) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < n - 1; p++)
      for (let q = p + 1; q < n; q++) {
        let x = 0;
        let y = 0;
        let z = 0;
        for (let i = 0; i < m; i++) {
          x += U[p][i] * U[p][i];
          y += U[q][i] * U[q][i];
          z += U[p][i] * U[q][i];
        }
        if (Math.abs(z) <= 1e-15 * Math.sqrt(x * y) || z === 0) continue;
        off = Math.max(off, Math.abs(z) / Math.sqrt(x * y));
        const t0 = (y - x) / (2 * z);
        const t = Math.sign(t0 || 1) / (Math.abs(t0) + Math.sqrt(1 + t0 * t0));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = c * t;
        for (const [P, len] of [
          [U, m],
          [W, n],
        ])
          for (let i = 0; i < len; i++) {
            const u = P[p][i];
            const v = P[q][i];
            P[p][i] = c * u - s * v;
            P[q][i] = s * u + c * v;
          }
      }
    if (off < 1e-13) break;
  }
  const size = U.map((u) => Math.sqrt(u.reduce((s, x) => s + x * x, 0)));
  const order = size.map((_, i) => i).sort((i, j) => size[j] - size[i]);
  return {
    s: order.map((i) => size[i]),
    top(r) {
      const out = new Float64Array(a * b);
      for (const j of order.slice(0, r))
        for (let i = 0; i < m; i++) for (let k = 0; k < n; k++) out[flip ? k * b + i : i * b + k] += U[j][i] * W[j][k];
      return out;
    },
  };
}
