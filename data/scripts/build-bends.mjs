/**
 * Generates public/data/bends.json
 *
 * AI engineer, chapter 3: neurons, layers, and why you need a bend. One
 * question, measured on real data: which is the smallest network that fits?
 *
 * Datasets, every one real:
 *   alice     sentence length vs tokens, 140 sentences (regression.json)
 *   seasons   Oxford monthly max temperature by month of year, 1996-2025 (reel)
 *   minmax    Oxford: each month's average low against its average high
 *   rain      Oxford rainfall by month of year, 1996-2025
 *   sun       Oxford sunshine hours by month of year, 1996-2025
 *   frost     Oxford air-frost days by month of year, 1996-2025
 *   years     Oxford monthly max temperature, month by month, 2021-2025
 *   sunyears  Oxford monthly sunshine hours, month by month, 2021-2025
 *   rainyears, frostyears   the same five years, rain and air-frost days
 *   warming   Oxford yearly mean max temperature, 1853-2025
 *   tax       income tax owed in England, 2026/27, from the gov.uk bands
 *             (a story in the closer, not dealt in the game)
 *
 * Networks, each one input to one output:
 *   line      y = w x + b
 *   stacked   three linear layers (1 -> 8 -> 8 -> 1), no bend between them
 *   bends4    one hidden layer of 4 ReLU neurons
 *   bends32   one hidden layer of 32 ReLU neurons
 * plus bends1 and bends2 on `seasons`, for the reel.
 *
 * Five-fold cross-validation: every point is hidden exactly once. In each
 * fold every network is trained full-batch with Adam (lr 0.01, 4,000 steps)
 * from five seeded starts, and the start with the lowest TRAINING error is
 * kept, so the hidden points never choose anything. The miss reported is the
 * mean over the five folds; the curve drawn is fold 1's.
 *
 * The answer is the smallest of line, bends4, bends32 whose mean miss is
 * within 5% of the best. A dataset is dealt in the game only if every fold,
 * judged alone, gives the same answer.
 *
 * Seeded, byte-identical on rerun.
 *
 * Input: data/raw/oxforddata.txt (Met Office historic station data, Oxford),
 * public/data/regression.json.
 * Run: node data/scripts/build-bends.mjs   (several minutes)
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
    return { year: +f[0], month: +f[1], tmax: num(f[2]), tmin: num(f[3]), af: num(f[4]), rain: num(f[5]), sun: num(f[6]) };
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

const recent = (key) => between(1996, 2025).filter((r) => r[key] !== null);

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
    id: "seasons",
    title: "Oxford through the year",
    x: "month (1 = January)",
    y: "average daily high (°C)",
    source: "Met Office, Oxford station, every month 1996 to 2025",
    points: recent("tmax").map((r) => [r.month, r.tmax]),
    reelOnly: true,
  },
  {
    id: "minmax",
    title: "Warm days, warm nights",
    x: "average daily high in the month (°C)",
    y: "average nightly low (°C)",
    source: "Met Office, Oxford station, every month 1996 to 2025",
    points: recent("tmax").filter((r) => r.tmin !== null).map((r) => [r.tmax, r.tmin]),
  },
  {
    id: "rain",
    title: "Oxford rain through the year",
    x: "month (1 = January)",
    y: "rain in the month (mm)",
    source: "Met Office, Oxford station, every month 1996 to 2025",
    points: recent("rain").map((r) => [r.month, r.rain]),
  },
  {
    id: "sun",
    title: "Oxford sunshine through the year",
    x: "month (1 = January)",
    y: "hours of sun in the month",
    source: "Met Office, Oxford station, every month 1996 to 2025",
    points: recent("sun").map((r) => [r.month, r.sun]),
  },
  {
    id: "frost",
    title: "Frosty nights through the year",
    x: "month (1 = January)",
    y: "nights below freezing",
    source: "Met Office, Oxford station, air frost days, every month 1996 to 2025",
    points: recent("af").map((r) => [r.month, r.af]),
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
    id: "sunyears",
    title: "Oxford sunshine, five years",
    x: "months since January 2021",
    y: "hours of sun in the month",
    source: "Met Office, Oxford station, January 2021 to December 2025",
    points: between(2021, 2025)
      .filter((r) => r.sun !== null)
      .map((r) => [(r.year - 2021) * 12 + r.month - 1, r.sun]),
  },
  {
    id: "rainyears",
    title: "Oxford rain, five years",
    x: "months since January 2021",
    y: "rain in the month (mm)",
    source: "Met Office, Oxford station, January 2021 to December 2025",
    points: between(2021, 2025)
      .filter((r) => r.rain !== null)
      .map((r) => [(r.year - 2021) * 12 + r.month - 1, r.rain]),
  },
  {
    id: "frostyears",
    title: "Frosty nights, five years",
    x: "months since January 2021",
    y: "nights below freezing",
    source: "Met Office, Oxford station, air frost days, January 2021 to December 2025",
    points: between(2021, 2025)
      .filter((r) => r.af !== null)
      .map((r) => [(r.year - 2021) * 12 + r.month - 1, r.af]),
  },
  {
    id: "warming",
    title: "Oxford, 173 years",
    x: "year",
    y: "average daily high (°C)",
    source: "Met Office, Oxford station, yearly mean of monthly highs, complete years 1853 to 2025",
    points: warming.map(([y, t]) => [y, Math.round(t * 100) / 100]),
  },
  {
    id: "tax",
    title: "Income tax in England",
    x: "yearly income (£)",
    y: "tax owed (£)",
    source: "gov.uk income tax bands, 2026/27, at every £1,000 from £0 to £200,000",
    points: Array.from({ length: 201 }, (_, i) => [i * 1000, Math.round(englandTax(i * 1000))]),
    reelOnly: true,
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
const FOLDS = 5;

function deadCount(net, tx) {
  const L = net.layers[0];
  let dead = 0;
  for (let j = 0; j < L.m; j++) {
    if (tx.every((x) => x * L.W[j] + L.b[j] <= 0)) dead++;
  }
  return dead;
}

function fitFold(ds, models, heldOut, draw) {
  const xs = ds.points.map((p) => p[0]);
  const ys = ds.points.map((p) => p[1]);
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const sd = (a) => Math.sqrt(mean(a.map((v) => (v - mean(a)) ** 2)));
  const [mx, sx, my, sy] = [mean(xs), sd(xs), mean(ys), sd(ys)];
  const nx = (x) => (x - mx) / sx;
  const trainIdx = ds.points.map((_, i) => i).filter((i) => !heldOut.has(i));
  const tx = trainIdx.map((i) => nx(xs[i]));
  const ty = trainIdx.map((i) => (ys[i] - my) / sy);
  const rmse = (net, idx) =>
    Math.sqrt(mean(idx.map((i) => (forward(net, nx(xs[i])).out * sy + my - ys[i]) ** 2)));
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);

  return models.map((model) => {
    let best = null;
    const deadPerStart = [];
    for (let s = 0; s < STARTS; s++) {
      const net = train(makeNet(model.sizes, model.bend, rng(SEED + s * 101 + model.sizes.length)), tx, ty);
      const tr = rmse(net, trainIdx);
      /* A dead neuron is off (pre-activation <= 0) on every training point:
         it outputs 0, gets no blame, and never moves again. */
      deadPerStart.push(model.bend ? deadCount(net, tx) : 0);
      if (!best || tr < best.tr) best = { net, tr, dead: deadPerStart[s] };
    }
    const { net } = best;
    const heldOutError = round(rmse(net, [...heldOut]));
    if (!draw) return { id: model.id, heldOutError };
    const curve = Array.from({ length: CURVE_POINTS + 1 }, (_, i) => {
      const x = lo + ((hi - lo) * i) / CURVE_POINTS;
      return [round(x, 3), round(forward(net, nx(x)).out * sy + my, 3)];
    });
    /* Where each hidden ReLU switches on: one bend per neuron, if inside the data. */
    /* Where each live hidden ReLU switches on, and by how much it changes
       the slope there (in y units per x unit). */
    const kinks = [];
    if (model.bend) {
      const L = net.layers[0];
      const out = net.layers[1];
      for (let j = 0; j < L.m; j++) {
        if (L.W[j] === 0 || out.W[j] === 0) continue;
        const x = (-L.b[j] / L.W[j]) * sx + mx;
        if (x > lo && x < hi) kinks.push([round(x, 2), round((Math.abs(L.W[j] * out.W[j]) * sy) / sx, 6)]);
      }
      kinks.sort((a, b) => a[0] - b[0]);
    }
    return {
      id: model.id,
      trainError: round(best.tr),
      heldOutError,
      curve,
      kinks: kinks.map((k) => k[0]),
      kinkSlopes: kinks.map((k) => k[1]),
      dead: best.dead,
      deadPerStart,
    };
  });
}

const GAME = ["line", "bends4", "bends32"];
const pickAnswer = (errs) => {
  const best = Math.min(...GAME.map((id) => errs[id]));
  return GAME.find((id) => errs[id] <= best * (1 + TOLERANCE));
};

const datasets = [];
for (const ds of DATASETS) {
  const r = rng(SEED + ds.points.length);
  const order = ds.points.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const folds = Array.from({ length: FOLDS }, (_, f) => new Set(order.filter((_, k) => k % FOLDS === f)));
  const models = ds.id === "seasons" ? [...MODELS, ...REEL_EXTRA] : MODELS;
  const t0 = Date.now();
  const perFold = folds.map((heldOut, f) => fitFold(ds, models, heldOut, f === 0));
  const fits = perFold[0].map((fit, m) => {
    const errs = perFold.map((fold) => fold[m].heldOutError);
    return { ...fit, foldErrors: errs, heldOutError: round(errs.reduce((a, b) => a + b, 0) / FOLDS) };
  });
  const errOf = (rows) => Object.fromEntries(rows.map((f) => [f.id, f.heldOutError]));
  const answer = pickAnswer(errOf(fits));
  const foldAnswers = perFold.map((fold) => pickAnswer(errOf(fold)));
  const stable = foldAnswers.every((a) => a === answer);
  console.log(
    ds.id.padEnd(8),
    fits.map((f) => `${f.id} ${f.heldOutError}`).join("  "),
    `-> ${answer} folds ${foldAnswers.join(",")}  ${((Date.now() - t0) / 1000).toFixed(0)}s`,
  );
  const { reelOnly, ...rest } = ds;
  datasets.push({
    ...rest,
    heldOut: [...folds[0]].sort((a, b) => a - b),
    fits,
    answer,
    foldAnswers,
    inGame: !reelOnly && stable,
  });
}

const out = {
  models: Object.fromEntries(
    [...MODELS, ...REEL_EXTRA].map((m) => [
      m.id,
      { sizes: m.sizes, bend: m.bend, params: m.sizes.slice(1).reduce((s, n, i) => s + n * m.sizes[i] + n, 0) },
    ]),
  ),
  training: { optimiser: "Adam", learningRate: 0.01, steps: 4000, starts: STARTS, folds: FOLDS },
  tolerance: TOLERANCE,
  datasets,
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out) + "\n");
console.log(`wrote ${OUT}`);
