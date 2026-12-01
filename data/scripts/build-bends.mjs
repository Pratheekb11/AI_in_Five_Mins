/**
 * Generates public/data/bends.json
 *
 * AI engineer, chapter 3: neurons, layers, and why you need a bend. One
 * question, measured on real data: which is the smallest network that fits?
 *
 * Six datasets, every one real:
 *   alice     sentence length vs tokens, 140 sentences (regression.json)
 *   tax       income tax owed in England, 2026/27, from the gov.uk bands
 *   seasons   Oxford monthly max temperature by month of year, 1996-2025
 *   years     Oxford monthly max temperature, month by month, 2021-2025
 *   sun       Oxford monthly sunshine hours by month of year, 1996-2025
 *   warming   Oxford yearly mean max temperature, 1853-2025
 *
 * Four networks, each one input to one output:
 *   line      y = w x + b
 *   stacked   three linear layers (1 -> 8 -> 8 -> 1), no bend between them
 *   bends4    one hidden layer of 4 ReLU neurons
 *   bends32   one hidden layer of 32 ReLU neurons
 * plus bends1 and bends2 on `seasons`, for the reel.
 *
 * Each is trained full-batch with Adam (lr 0.01, 4,000 steps) from five
 * seeded starts; the start with the lowest TRAINING error is kept, so the
 * held-out number is never used to choose. 20% of each dataset is held out.
 *
 * Seeded, byte-identical on rerun.
 *
 * Input: data/raw/oxforddata.txt (Met Office historic station data, Oxford),
 * public/data/regression.json.
 * Run: node data/scripts/build-bends.mjs   (about a minute)
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = resolve(ROOT, "public/data/bends.json");
const SEED = 20260802;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------------------------------------------- the data -- */

const oxford = (await readFile(resolve(ROOT, "data/raw/oxforddata.txt"), "utf8"))
  .split("\n")
  .map((line) => line.trim().split(/\s+/))
  .filter((f) => /^\d{4}$/.test(f[0]) && /^\d{1,2}$/.test(f[1]))
  .map((f) => {
    const num = (s) => (s === undefined || s.startsWith("---") ? null : Number(s.replace(/[*#]/g, "")));
    return { year: +f[0], month: +f[1], tmax: num(f[2]), sun: num(f[6]) };
  });

const between = (a, b) => oxford.filter((r) => r.year >= a && r.year <= b);

/** Tax owed in England, 2026/27 (gov.uk/income-tax-rates, checked 2026-12-01). */
function englandTax(income) {
  const allowance = Math.max(0, 12570 - Math.max(0, income - 100000) / 2);
  const taxable = Math.max(0, income - allowance);
  return (
    0.2 * Math.min(taxable, 37700) +
    0.4 * Math.max(0, Math.min(taxable, 125140) - 37700) +
    0.45 * Math.max(0, taxable - 125140)
  );
}

const regression = JSON.parse(await readFile(resolve(ROOT, "public/data/regression.json"), "utf8"));

const warming = [];
for (let y = 1853; y <= 2025; y++) {
  const months = oxford.filter((r) => r.year === y && r.tmax !== null);
  if (months.length === 12) warming.push([y, months.reduce((s, r) => s + r.tmax, 0) / 12]);
}

const DATASETS = [
  {
    id: "alice",
    title: "Sentence length and tokens",
    x: "characters in the sentence",
    y: "tokens",
    source: "140 sentences from Alice in Wonderland, counted with GPT-4o's tokenizer",
    points: regression.points.map((p) => [p.chars, p.tokens]),
  },
  {
    id: "tax",
    title: "Income tax in England",
    x: "yearly income (£)",
    y: "tax owed (£)",
    source: "gov.uk income tax bands, 2026/27, at every £1,000 from £0 to £200,000",
    points: Array.from({ length: 201 }, (_, i) => [i * 1000, Math.round(englandTax(i * 1000))]),
  },
  {
    id: "seasons",
    title: "Oxford through the year",
    x: "month (1 = January)",
    y: "average daily high (°C)",
    source: "Met Office, Oxford station, every month 1996 to 2025",
    points: between(1996, 2025).filter((r) => r.tmax !== null).map((r) => [r.month, r.tmax]),
  },
  {
    id: "years",
    title: "Oxford, five years",
    x: "months since January 2021",
    y: "average daily high (°C)",
    source: "Met Office, Oxford station, January 2021 to December 2025",
    points: between(2021, 2025)
      .filter((r) => r.tmax !== null)
      .map((r) => [(r.year - 2021) * 12 + r.month - 1, r.tmax]),
  },
  {
    id: "sun",
    title: "Oxford sunshine through the year",
    x: "month (1 = January)",
    y: "hours of sun in the month",
    source: "Met Office, Oxford station, every month 1996 to 2025",
    points: between(1996, 2025).filter((r) => r.sun !== null).map((r) => [r.month, r.sun]),
  },
  {
    id: "warming",
    title: "Oxford, 173 years",
    x: "year",
    y: "average daily high (°C)",
    source: "Met Office, Oxford station, yearly mean of monthly highs, complete years 1853 to 2025",
    points: warming.map(([y, t]) => [y, Math.round(t * 100) / 100]),
  },
];

/* ---------------------------------------------------------- the networks -- */

/** layers: sizes, e.g. [1, 4, 1]; bend: ReLU between layers or not. */
function makeNet(sizes, bend, r) {
  const gauss = () => {
    let u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  };
  const layers = [];
  for (let l = 0; l + 1 < sizes.length; l++) {
    const [n, m] = [sizes[l], sizes[l + 1]];
    layers.push({
      n,
      m,
      W: Float64Array.from({ length: n * m }, () => gauss() * Math.sqrt((bend ? 2 : 1) / n)),
      b: Float64Array.from({ length: m }, () => (bend && l === 0 ? gauss() : 0)),
    });
  }
  return { layers, bend };
}

function forward(net, x) {
  const acts = [Float64Array.of(x)];
  const pre = [];
  net.layers.forEach((L, l) => {
    const a = acts[l];
    const z = new Float64Array(L.m);
    for (let j = 0; j < L.m; j++) {
      let s = L.b[j];
      for (let i = 0; i < L.n; i++) s += a[i] * L.W[i * L.m + j];
      z[j] = s;
    }
    pre.push(z);
    const last = l === net.layers.length - 1;
    acts.push(net.bend && !last ? z.map((v) => Math.max(0, v)) : z);
  });
  return { acts, pre, out: acts[acts.length - 1][0] };
}

/** Full-batch Adam on mean squared error. Returns the trained net. */
function train(net, xs, ys, steps = 4000, lr = 0.01) {
  const params = net.layers.flatMap((L) => [L.W, L.b]);
  const m = params.map((p) => new Float64Array(p.length));
  const v = params.map((p) => new Float64Array(p.length));
  const [b1, b2, eps] = [0.9, 0.999, 1e-8];
  for (let t = 1; t <= steps; t++) {
    const grads = params.map((p) => new Float64Array(p.length));
    for (let k = 0; k < xs.length; k++) {
      const { acts, pre, out } = forward(net, xs[k]);
      let delta = Float64Array.of((2 * (out - ys[k])) / xs.length);
      for (let l = net.layers.length - 1; l >= 0; l--) {
        const L = net.layers[l];
        const gW = grads[2 * l];
        const gb = grads[2 * l + 1];
        const a = acts[l];
        for (let j = 0; j < L.m; j++) {
          gb[j] += delta[j];
          for (let i = 0; i < L.n; i++) gW[i * L.m + j] += a[i] * delta[j];
        }
        if (l === 0) break;
        const back = new Float64Array(L.n);
        for (let i = 0; i < L.n; i++) {
          let s = 0;
          for (let j = 0; j < L.m; j++) s += L.W[i * L.m + j] * delta[j];
          back[i] = net.bend && pre[l - 1][i] <= 0 ? 0 : s;
        }
        delta = back;
      }
    }
    params.forEach((p, q) => {
      for (let i = 0; i < p.length; i++) {
        const g = grads[q][i];
        m[q][i] = b1 * m[q][i] + (1 - b1) * g;
        v[q][i] = b2 * v[q][i] + (1 - b2) * g * g;
        const mh = m[q][i] / (1 - b1 ** t);
        const vh = v[q][i] / (1 - b2 ** t);
        p[i] -= (lr * mh) / (Math.sqrt(vh) + eps);
      }
    });
  }
  return net;
}

const MODELS = [
  { id: "line", sizes: [1, 1], bend: false },
  { id: "stacked", sizes: [1, 8, 8, 1], bend: false },
  { id: "bends4", sizes: [1, 4, 1], bend: true },
  { id: "bends32", sizes: [1, 32, 1], bend: true },
];
const REEL_EXTRA = [
  { id: "bends1", sizes: [1, 1, 1], bend: true },
  { id: "bends2", sizes: [1, 2, 1], bend: true },
];
const STARTS = 5;
const CURVE_POINTS = 120;
/** The smallest model within this fraction of the best held-out error fits. */
const TOLERANCE = 0.05;

const round = (x, d = 4) => Number(x.toFixed(d));

function fitAll(ds, models, split) {
  const xs = ds.points.map((p) => p[0]);
  const ys = ds.points.map((p) => p[1]);
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const sd = (a) => Math.sqrt(mean(a.map((v) => (v - mean(a)) ** 2)));
  const [mx, sx, my, sy] = [mean(xs), sd(xs), mean(ys), sd(ys)];
  const nx = (x) => (x - mx) / sx;
  const trainIdx = split.filter((i) => !split.heldOut.has(i));
  const tx = trainIdx.map((i) => nx(xs[i]));
  const ty = trainIdx.map((i) => (ys[i] - my) / sy);
  const rmse = (net, idx) =>
    Math.sqrt(mean(idx.map((i) => (forward(net, nx(xs[i])).out * sy + my - ys[i]) ** 2)));
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);

  return models.map((model) => {
    let best = null;
    for (let s = 0; s < STARTS; s++) {
      const net = train(makeNet(model.sizes, model.bend, rng(SEED + s * 101 + model.sizes.length)), tx, ty);
      const tr = rmse(net, trainIdx);
      if (!best || tr < best.tr) best = { net, tr };
    }
    const { net } = best;
    const curve = Array.from({ length: CURVE_POINTS + 1 }, (_, i) => {
      const x = lo + ((hi - lo) * i) / CURVE_POINTS;
      return [round(x, 3), round(forward(net, nx(x)).out * sy + my, 3)];
    });
    /* Where each hidden ReLU switches on: one bend per neuron, if inside the data. */
    const kinks = [];
    if (model.bend) {
      const L = net.layers[0];
      const out = net.layers[1];
      for (let j = 0; j < L.m; j++) {
        if (L.W[j] === 0 || out.W[j] === 0) continue;
        const x = -L.b[j] / L.W[j] * sx + mx;
        if (x > lo && x < hi) kinks.push(round(x, 2));
      }
      kinks.sort((a, b) => a - b);
    }
    return {
      id: model.id,
      trainError: round(best.tr),
      heldOutError: round(rmse(net, [...split.heldOut])),
      curve,
      kinks,
    };
  });
}

const datasets = [];
for (const ds of DATASETS) {
  const r = rng(SEED + ds.points.length);
  const order = ds.points.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const split = Object.assign(order.slice(), {
    heldOut: new Set(order.slice(0, Math.round(order.length * 0.2))),
  });
  const t0 = Date.now();
  const fits = fitAll(ds, ds.id === "seasons" ? [...MODELS, ...REEL_EXTRA] : MODELS, split);
  const best = Math.min(...fits.filter((f) => MODELS.some((m) => m.id === f.id)).map((f) => f.heldOutError));
  const answer = ["line", "bends4", "bends32"].find(
    (id) => fits.find((f) => f.id === id).heldOutError <= best * (1 + TOLERANCE),
  );
  console.log(
    ds.id.padEnd(8),
    fits.map((f) => `${f.id} ${f.trainError}/${f.heldOutError}`).join("  "),
    `-> ${answer}  ${((Date.now() - t0) / 1000).toFixed(0)}s`,
  );
  datasets.push({
    ...ds,
    heldOut: [...split.heldOut].sort((a, b) => a - b),
    fits,
    answer,
  });
}

const out = {
  models: Object.fromEntries(
    [...MODELS, ...REEL_EXTRA].map((m) => [
      m.id,
      { sizes: m.sizes, bend: m.bend, params: m.sizes.slice(1).reduce((s, n, i) => s + n * m.sizes[i] + n, 0) },
    ]),
  ),
  training: { optimiser: "Adam", learningRate: 0.01, steps: 4000, starts: STARTS, heldOutShare: 0.2 },
  tolerance: TOLERANCE,
  datasets,
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out) + "\n");
console.log(`wrote ${OUT}`);
