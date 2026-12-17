/**
 * A small decoder-only transformer, the shape of GPT-2 and nanoGPT, written
 * out in plain JavaScript with its own backward pass. AI engineer chapter 11.
 *
 *   x = token row + position row
 *   repeat per block:
 *     x = x + attention(layernorm(x))     every position looks back
 *     x = x + mlp(layernorm(x))           every position thinks alone
 *   logits = layernorm(x) · Wout + bout
 *
 * Pre-layernorm, causal multi-head attention, a GELU MLP four times as wide,
 * an untied output layer, Adam. Seeded throughout, so a run is the same to
 * the byte every time.
 *
 * Parts can be switched off for the chapter's ablations:
 *   pos       the position rows (off: the model is told nothing about order)
 *   attn      the attention sublayer (off: no position can see another)
 *   mlp       the MLP sublayer
 *   residual  the "x +" skips (off: each sublayer replaces x)
 *   norm      the layernorms (off: passed straight through)
 *
 * gradCheck() at the bottom compares the backward pass against finite
 * differences; build-transformer.mjs runs it before it trains anything.
 */

import { rng } from "./charModel.mjs";

const GELU_C = Math.sqrt(2 / Math.PI);
const EPS = 1e-5;

/** Parameter shapes for one configuration, in a fixed order. */
function shapes({ V, T, d, layers, heads }) {
  const s = [
    ["tok", V * d],
    ["pos", T * d],
  ];
  for (let l = 0; l < layers; l++)
    s.push(
      [`ln1g${l}`, d],
      [`ln1b${l}`, d],
      [`Wq${l}`, d * d],
      [`Wk${l}`, d * d],
      [`Wv${l}`, d * d],
      [`Wo${l}`, d * d],
      [`ln2g${l}`, d],
      [`ln2b${l}`, d],
      [`W1${l}`, d * 4 * d],
      [`b1${l}`, 4 * d],
      [`W2${l}`, 4 * d * d],
      [`b2${l}`, d],
    );
  s.push(["lnfg", d], ["lnfb", d], ["Wout", d * V], ["bout", V]);
  if (d % heads) throw new Error("d must divide by heads");
  return s;
}

/** How many numbers the model learns, counting only the parts switched on. */
export function paramCount(cfg) {
  const on = { pos: true, attn: true, mlp: true, norm: true, ...cfg.parts };
  return shapes(cfg)
    .filter(([n]) => {
      if (n === "pos") return on.pos;
      if (/^(Wq|Wk|Wv|Wo|ln1)/.test(n)) return on.attn && (on.norm || !n.startsWith("ln"));
      if (/^(W1|W2|b1|b2|ln2)/.test(n)) return on.mlp && (on.norm || !n.startsWith("ln"));
      if (n.startsWith("lnf")) return on.norm;
      return true;
    })
    .reduce((a, [, k]) => a + k, 0);
}

export function makeModel(cfg, seed) {
  const { V, d, layers, heads } = cfg;
  const parts = { pos: true, attn: true, mlp: true, residual: true, norm: true, ...cfg.parts };
  const hd = d / heads;
  const scale = 1 / Math.sqrt(hd);
  const r = rng(seed);
  const gauss = () => {
    let u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  };

  /* Initialisation as in nanoGPT: normal(0, 0.02), the two projections that
     write into the residual stream scaled down by sqrt(2 × layers), layernorm
     gains 1, every bias 0. */
  const P = {};
  const G = {};
  for (const [name, n] of shapes(cfg)) {
    const w = new Float64Array(n);
    if (/^ln.*g/.test(name)) w.fill(1);
    else if (/^(ln.*b|b1|b2|bout)/.test(name)) w.fill(0);
    else {
      const std = /^(Wo|W2)/.test(name) ? 0.02 / Math.sqrt(2 * layers) : 0.02;
      for (let i = 0; i < n; i++) w[i] = gauss() * std;
    }
    P[name] = w;
    G[name] = new Float64Array(n);
  }

  /* ---------------------------------------------------------- helpers -- */

  /** out[N×M] (+)= A[N×K] · W[K×M] */
  function mm(A, W, out, N, K, M, add = false) {
    if (!add) out.fill(0, 0, N * M);
    for (let n = 0; n < N; n++) {
      const ro = n * M;
      for (let k = 0; k < K; k++) {
        const a = A[n * K + k];
        if (a === 0) continue;
        const rw = k * M;
        for (let m = 0; m < M; m++) out[ro + m] += a * W[rw + m];
      }
    }
  }
  /** dA[N×K] += dO[N×M] · Wᵀ ; dW[K×M] += Aᵀ · dO */
  function mmBack(A, W, dO, dA, dW, N, K, M) {
    for (let n = 0; n < N; n++) {
      const ro = n * M;
      for (let k = 0; k < K; k++) {
        const rw = k * M;
        const a = A[n * K + k];
        let s = 0;
        for (let m = 0; m < M; m++) {
          const g = dO[ro + m];
          s += g * W[rw + m];
          dW[rw + m] += a * g;
        }
        if (dA) dA[n * K + k] += s;
      }
    }
  }
  function lnForward(x, g, b, out, xhat, rstd, N) {
    for (let n = 0; n < N; n++) {
      const o = n * d;
      if (!parts.norm) {
        for (let i = 0; i < d; i++) out[o + i] = x[o + i];
        continue;
      }
      let mu = 0;
      for (let i = 0; i < d; i++) mu += x[o + i];
      mu /= d;
      let v = 0;
      for (let i = 0; i < d; i++) v += (x[o + i] - mu) ** 2;
      const rs = 1 / Math.sqrt(v / d + EPS);
      rstd[n] = rs;
      for (let i = 0; i < d; i++) {
        const xh = (x[o + i] - mu) * rs;
        xhat[o + i] = xh;
        out[o + i] = xh * g[i] + b[i];
      }
    }
  }
  function lnBackward(dout, xhat, rstd, g, dg, db, dx, N) {
    for (let n = 0; n < N; n++) {
      const o = n * d;
      if (!parts.norm) {
        for (let i = 0; i < d; i++) dx[o + i] += dout[o + i];
        continue;
      }
      let m1 = 0;
      let m2 = 0;
      for (let i = 0; i < d; i++) {
        const dxh = dout[o + i] * g[i];
        m1 += dxh;
        m2 += dxh * xhat[o + i];
        dg[i] += dout[o + i] * xhat[o + i];
        db[i] += dout[o + i];
      }
      m1 /= d;
      m2 /= d;
      for (let i = 0; i < d; i++) {
        const dxh = dout[o + i] * g[i];
        dx[o + i] += rstd[n] * (dxh - m1 - xhat[o + i] * m2);
      }
    }
  }

  /* -------------------------------------------------------- forward -- */

  /**
   * Runs B sequences of length L (L ≤ T) through the model. ids is B×L.
   * Returns the cache backward() needs; probs (N×V) are left in cache.p.
   */
  function forward(ids, B, L) {
    const N = B * L;
    const c = { B, L, N, ids, layers: [] };
    const x = new Float64Array(N * d);
    for (let b = 0; b < B; b++)
      for (let t = 0; t < L; t++) {
        const n = b * L + t;
        const tk = ids[n];
        for (let i = 0; i < d; i++) x[n * d + i] = P.tok[tk * d + i] + (parts.pos ? P.pos[t * d + i] : 0);
      }
    let cur = x;
    for (let l = 0; l < layers; l++) {
      const s = { xin: cur };
      let x1 = cur;
      if (parts.attn) {
        s.h1 = new Float64Array(N * d);
        s.xhat1 = new Float64Array(N * d);
        s.rstd1 = new Float64Array(N);
        lnForward(cur, P[`ln1g${l}`], P[`ln1b${l}`], s.h1, s.xhat1, s.rstd1, N);
        s.q = new Float64Array(N * d);
        s.k = new Float64Array(N * d);
        s.v = new Float64Array(N * d);
        mm(s.h1, P[`Wq${l}`], s.q, N, d, d);
        mm(s.h1, P[`Wk${l}`], s.k, N, d, d);
        mm(s.h1, P[`Wv${l}`], s.v, N, d, d);
        s.att = new Float64Array(B * heads * L * L);
        s.y = new Float64Array(N * d);
        for (let b = 0; b < B; b++)
          for (let h = 0; h < heads; h++)
            for (let t = 0; t < L; t++) {
              const qo = (b * L + t) * d + h * hd;
              const ao = ((b * heads + h) * L + t) * L;
              let mx = -Infinity;
              for (let u = 0; u <= t; u++) {
                const ko = (b * L + u) * d + h * hd;
                let dot = 0;
                for (let i = 0; i < hd; i++) dot += s.q[qo + i] * s.k[ko + i];
                dot *= scale;
                s.att[ao + u] = dot;
                if (dot > mx) mx = dot;
              }
              let z = 0;
              for (let u = 0; u <= t; u++) {
                const e = Math.exp(s.att[ao + u] - mx);
                s.att[ao + u] = e;
                z += e;
              }
              for (let u = 0; u <= t; u++) {
                const w = s.att[ao + u] / z;
                s.att[ao + u] = w;
                const vo = (b * L + u) * d + h * hd;
                for (let i = 0; i < hd; i++) s.y[qo + i] += w * s.v[vo + i];
              }
            }
        s.a = new Float64Array(N * d);
        mm(s.y, P[`Wo${l}`], s.a, N, d, d);
        x1 = new Float64Array(N * d);
        for (let i = 0; i < N * d; i++) x1[i] = (parts.residual ? cur[i] : 0) + s.a[i];
      }
      s.x1 = x1;
      let x2 = x1;
      if (parts.mlp) {
        s.h2 = new Float64Array(N * d);
        s.xhat2 = new Float64Array(N * d);
        s.rstd2 = new Float64Array(N);
        lnForward(x1, P[`ln2g${l}`], P[`ln2b${l}`], s.h2, s.xhat2, s.rstd2, N);
        s.u = new Float64Array(N * 4 * d);
        mm(s.h2, P[`W1${l}`], s.u, N, d, 4 * d);
        s.g = new Float64Array(N * 4 * d);
        const b1 = P[`b1${l}`];
        for (let n = 0; n < N; n++)
          for (let j = 0; j < 4 * d; j++) {
            const u = (s.u[n * 4 * d + j] += b1[j]);
            s.g[n * 4 * d + j] = 0.5 * u * (1 + Math.tanh(GELU_C * (u + 0.044715 * u * u * u)));
          }
        s.m = new Float64Array(N * d);
        mm(s.g, P[`W2${l}`], s.m, N, 4 * d, d);
        const b2 = P[`b2${l}`];
        x2 = new Float64Array(N * d);
        for (let n = 0; n < N; n++)
          for (let i = 0; i < d; i++) x2[n * d + i] = (parts.residual ? x1[n * d + i] : 0) + s.m[n * d + i] + b2[i];
      }
      c.layers.push(s);
      cur = x2;
    }
    c.xf = cur;
    c.hf = new Float64Array(N * d);
    c.xhatf = new Float64Array(N * d);
    c.rstdf = new Float64Array(N);
    lnForward(cur, P.lnfg, P.lnfb, c.hf, c.xhatf, c.rstdf, N);
    c.p = new Float64Array(N * V);
    mm(c.hf, P.Wout, c.p, N, d, V);
    for (let n = 0; n < N; n++) {
      const o = n * V;
      let mx = -Infinity;
      for (let k = 0; k < V; k++) {
        c.p[o + k] += P.bout[k];
        if (c.p[o + k] > mx) mx = c.p[o + k];
      }
      let z = 0;
      for (let k = 0; k < V; k++) z += c.p[o + k] = Math.exp(c.p[o + k] - mx);
      for (let k = 0; k < V; k++) c.p[o + k] /= z;
    }
    return c;
  }

  /* ------------------------------------------------------- backward -- */

  /** Mean cross-entropy over all N positions, gradients added into G. */
  function backward(c, targets) {
    const { B, L, N } = c;
    let loss = 0;
    const dlog = new Float64Array(N * V);
    for (let n = 0; n < N; n++) {
      const o = n * V;
      loss -= Math.log(Math.max(c.p[o + targets[n]], 1e-300));
      for (let k = 0; k < V; k++) dlog[o + k] = c.p[o + k] / N;
      dlog[o + targets[n]] -= 1 / N;
    }
    for (let n = 0; n < N; n++) for (let k = 0; k < V; k++) G.bout[k] += dlog[n * V + k];
    const dhf = new Float64Array(N * d);
    mmBack(c.hf, P.Wout, dlog, dhf, G.Wout, N, d, V);
    let dx = new Float64Array(N * d);
    lnBackward(dhf, c.xhatf, c.rstdf, P.lnfg, G.lnfg, G.lnfb, dx, N);

    for (let l = layers - 1; l >= 0; l--) {
      const s = c.layers[l];
      /* dx is the gradient on this block's output, x2. */
      let dx1 = dx;
      if (parts.mlp) {
        dx1 = new Float64Array(N * d);
        if (parts.residual) dx1.set(dx);
        const db2 = G[`b2${l}`];
        for (let n = 0; n < N; n++) for (let i = 0; i < d; i++) db2[i] += dx[n * d + i];
        const dg = new Float64Array(N * 4 * d);
        mmBack(s.g, P[`W2${l}`], dx, dg, G[`W2${l}`], N, 4 * d, d);
        const db1 = G[`b1${l}`];
        for (let n = 0; n < N; n++)
          for (let j = 0; j < 4 * d; j++) {
            const idx = n * 4 * d + j;
            const u = s.u[idx];
            const th = Math.tanh(GELU_C * (u + 0.044715 * u * u * u));
            const dgelu = 0.5 * (1 + th) + 0.5 * u * (1 - th * th) * GELU_C * (1 + 3 * 0.044715 * u * u);
            const du = dg[idx] * dgelu;
            dg[idx] = du;
            db1[j] += du;
          }
        const dh2 = new Float64Array(N * d);
        mmBack(s.h2, P[`W1${l}`], dg, dh2, G[`W1${l}`], N, d, 4 * d);
        lnBackward(dh2, s.xhat2, s.rstd2, P[`ln2g${l}`], G[`ln2g${l}`], G[`ln2b${l}`], dx1, N);
      }
      let dx0 = dx1;
      if (parts.attn) {
        dx0 = new Float64Array(N * d);
        if (parts.residual) dx0.set(dx1);
        const dy = new Float64Array(N * d);
        mmBack(s.y, P[`Wo${l}`], dx1, dy, G[`Wo${l}`], N, d, d);
        const dq = new Float64Array(N * d);
        const dk = new Float64Array(N * d);
        const dv = new Float64Array(N * d);
        const datt = new Float64Array(L);
        for (let b = 0; b < B; b++)
          for (let h = 0; h < heads; h++)
            for (let t = 0; t < L; t++) {
              const qo = (b * L + t) * d + h * hd;
              const ao = ((b * heads + h) * L + t) * L;
              let dot = 0;
              for (let u = 0; u <= t; u++) {
                const vo = (b * L + u) * d + h * hd;
                const w = s.att[ao + u];
                let da = 0;
                for (let i = 0; i < hd; i++) {
                  da += dy[qo + i] * s.v[vo + i];
                  dv[vo + i] += w * dy[qo + i];
                }
                datt[u] = da;
                dot += w * da;
              }
              for (let u = 0; u <= t; u++) {
                const ds = s.att[ao + u] * (datt[u] - dot) * scale;
                if (ds === 0) continue;
                const ko = (b * L + u) * d + h * hd;
                for (let i = 0; i < hd; i++) {
                  dq[qo + i] += ds * s.k[ko + i];
                  dk[ko + i] += ds * s.q[qo + i];
                }
              }
            }
        const dh1 = new Float64Array(N * d);
        mmBack(s.h1, P[`Wq${l}`], dq, dh1, G[`Wq${l}`], N, d, d);
        mmBack(s.h1, P[`Wk${l}`], dk, dh1, G[`Wk${l}`], N, d, d);
        mmBack(s.h1, P[`Wv${l}`], dv, dh1, G[`Wv${l}`], N, d, d);
        lnBackward(dh1, s.xhat1, s.rstd1, P[`ln1g${l}`], G[`ln1g${l}`], G[`ln1b${l}`], dx0, N);
      }
      dx = dx0;
    }
    for (let b = 0; b < B; b++)
      for (let t = 0; t < L; t++) {
        const n = b * L + t;
        const tk = c.ids[n];
        for (let i = 0; i < d; i++) {
          G.tok[tk * d + i] += dx[n * d + i];
          if (parts.pos) G.pos[t * d + i] += dx[n * d + i];
        }
      }
    return loss / N;
  }

  /* --------------------------------------------------------- adam -- */

  const names = Object.keys(P);
  const M1 = Object.fromEntries(names.map((n) => [n, new Float64Array(P[n].length)]));
  const M2 = Object.fromEntries(names.map((n) => [n, new Float64Array(P[n].length)]));
  let step = 0;
  function adam(lr, b1 = 0.9, b2 = 0.99, eps = 1e-8) {
    step += 1;
    const c1 = 1 - b1 ** step;
    const c2 = 1 - b2 ** step;
    for (const n of names) {
      const w = P[n];
      const g = G[n];
      const m = M1[n];
      const v = M2[n];
      for (let i = 0; i < w.length; i++) {
        m[i] = b1 * m[i] + (1 - b1) * g[i];
        v[i] = b2 * v[i] + (1 - b2) * g[i] * g[i];
        w[i] -= (lr * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + eps);
      }
      g.fill(0);
    }
  }

  return { P, G, cfg, parts, forward, backward, adam };
}

/**
 * Trains one model on DATA[0, split) with random windows of length T.
 * `tokens` predictions per nudge, split into ⌈tokens / T⌉ windows, so every
 * context length gets the same number of predictions per step.
 */
export function train(model, { DATA, split, steps, tokens, rateAt, seed, onStep }) {
  const { T } = model.cfg;
  const B = Math.max(1, Math.round(tokens / T));
  const r = rng(seed);
  const ids = new Int32Array(B * T);
  const tg = new Int32Array(B * T);
  let last = 0;
  for (let st = 0; st < steps; st++) {
    for (let b = 0; b < B; b++) {
      const s0 = Math.floor(r() * (split - T - 1));
      for (let t = 0; t < T; t++) {
        ids[b * T + t] = DATA[s0 + t];
        tg[b * T + t] = DATA[s0 + t + 1];
      }
    }
    const c = model.forward(ids, B, T);
    last = model.backward(c, tg);
    model.adam(rateAt(st));
    if (onStep) onStep(st, last);
  }
  return last;
}

/**
 * The model's bets on the character at each position in `at`, reading up to
 * T characters before it. Returns surprise in nats per position.
 */
export function score(model, DATA, at, chunk = 64) {
  const { T } = model.cfg;
  const out = [];
  for (let i = 0; i < at.length; i += chunk) {
    const group = at.slice(i, i + chunk);
    /* Group positions by how many characters they can see (all can see T here). */
    const L = Math.min(T, ...group);
    const ids = new Int32Array(group.length * L);
    group.forEach((p, b) => {
      for (let t = 0; t < L; t++) ids[b * L + t] = DATA[p - L + t];
    });
    const c = model.forward(ids, group.length, L);
    const V = model.cfg.V;
    group.forEach((p, b) => {
      const o = (b * L + L - 1) * V;
      out.push(-Math.log(Math.max(c.p[o + DATA[p]], 1e-300)));
    });
  }
  return out;
}

/** Attention weights for one window: [layer][head][t][u], plus last-position probs. */
export function lookAt(model, ids) {
  const L = ids.length;
  const c = model.forward(Int32Array.from(ids), 1, L);
  const { heads, V } = model.cfg;
  const att = c.layers.map((s) =>
    s.att
      ? Array.from({ length: heads }, (_, h) =>
          Array.from({ length: L }, (_, t) => Array.from(s.att.subarray((h * L + t) * L, (h * L + t) * L + t + 1))),
        )
      : null,
  );
  return { att, p: Array.from(c.p.subarray((L - 1) * V, L * V)) };
}

/** Finite-difference check of every parameter group. Returns the worst relative error. */
export function gradCheck(parts = {}) {
  const cfg = { V: 7, T: 5, d: 8, layers: 2, heads: 2, parts };
  const m = makeModel(cfg, 99);
  /* Bigger weights so every path carries signal. */
  const r = rng(5);
  for (const n of Object.keys(m.P)) for (let i = 0; i < m.P[n].length; i++) m.P[n][i] += (r() - 0.5) * 0.6;
  const B = 3;
  const L = 5;
  const ids = Int32Array.from({ length: B * L }, () => Math.floor(r() * 7));
  const tg = Int32Array.from({ length: B * L }, () => Math.floor(r() * 7));
  const lossOf = () => {
    const c = m.forward(ids, B, L);
    let s = 0;
    for (let n = 0; n < B * L; n++) s -= Math.log(c.p[n * 7 + tg[n]]);
    return s / (B * L);
  };
  for (const n of Object.keys(m.G)) m.G[n].fill(0);
  m.backward(m.forward(ids, B, L), tg);
  let worst = 0;
  for (const n of Object.keys(m.P)) {
    const w = m.P[n];
    for (let i = 0; i < w.length; i += 3) {
      const keep = w[i];
      const h = 1e-5;
      w[i] = keep + h;
      const up = lossOf();
      w[i] = keep - h;
      const down = lossOf();
      w[i] = keep;
      const num = (up - down) / (2 * h);
      const ana = m.G[n][i];
      const rel = Math.abs(num - ana) / Math.max(1e-7, Math.abs(num) + Math.abs(ana));
      if (rel > worst) worst = rel;
    }
  }
  return worst;
}
