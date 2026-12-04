/**
 * Generates public/data/bigram.json
 *
 * AI engineer, chapter 8: from counting to a neural net.
 *
 * The same nine tenths of Alice as chapters 1, 6 and 7, and the same 2,000
 * held-back positions their "new pages" numbers are scored on, so every
 * number here sits on one scale with theirs.
 *
 *   pairs      count which letter follows which: the bigram table
 *   smoothing  fake counts added to every cell, on the bigram table
 *   lengths    tables that read 0 to 5 letters back, at one pinch of fake counts
 *   net        a net with one knob per pair, nudged by gradient descent on the
 *              same pairs, from every knob at zero; it ends at the table's bets
 *   seen       chapter 7's best net (5 letters back, Adam, cosine to a tenth)
 *              against the 5-letter table, split by how often the 5 letters in
 *              front of each held-back letter appeared in training
 *
 * Counting is exact and fast. The nets of `seen` are chapter 1's model through
 * lib/charModel.mjs, three seeds each, in child processes. Seeded throughout,
 * so a rerun writes this file byte for byte.
 *
 * Input: data/raw/alice.txt (see build-write.mjs).
 * Run: node data/scripts/build-bigram.mjs   (a few minutes on 8 cores)
 */

import { fork } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CONTEXT, EVAL_POSITIONS, loadBook, makeTrainer, rng, round4, SEED } from "./lib/charModel.mjs";

const HERE = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(HERE), "../..");
const IN = resolve(ROOT, "data/raw/alice.txt");
const OUT = resolve(ROOT, "public/data/bigram.json");

const SEEDS = [1, 2, 3];
/** Chapter 7's best setting, and the same four times longer. */
const NETS = [
  { id: "net-6000", steps: 6000 },
  { id: "net-24000", steps: 24000 },
];
const SMOOTHING = [0, 0.01, 0.1, 1, 10, 100, 1000];
/** The pinch of fake counts every table in `lengths` and `seen` gets. */
const PINCH = 0.1;
const MAX_BACK = 5;
const NET_LR = 50;
const NET_RECORD = [0, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000];
/** The rows of the bigram table the page prints. */
const ROWS = ["q", "t"];
/** How often the 5 letters in front were seen in training: bucket edges. */
const BUCKETS = [
  { id: "never", label: "never", min: 0, max: 0 },
  { id: "once", label: "1 to 2 times", min: 1, max: 2 },
  { id: "few", label: "3 to 9 times", min: 3, max: 9 },
  { id: "some", label: "10 to 99 times", min: 10, max: 99 },
  { id: "lots", label: "100 times or more", min: 100, max: Infinity },
];
const SAMPLE = 140;

const cosine = (lr, steps, floor) => (t) =>
  lr * (floor + ((1 - floor) * (1 + Math.cos((Math.PI * t) / steps))) / 2);

/** The positions chapter 1's loss() scores: same generator, same order. */
function positions(seedE, lo, hi) {
  const re = rng(seedE);
  return Array.from({ length: EVAL_POSITIONS }, () => lo + CONTEXT + Math.floor(re() * (hi - lo - CONTEXT)));
}

/* ------------------------------------------------------------ one child -- */

if (process.argv[2] === "--one") {
  const [id, seed] = [process.argv[3], Number(process.argv[4])];
  const book = await loadBook(IN);
  const net = NETS.find((n) => n.id === id);
  const run = makeTrainer(book)({
    seed,
    learningRate: 0.01,
    steps: net.steps,
    every: net.steps,
    optimizer: "adam",
    rateAt: cosine(0.01, net.steps, 0.1),
    scoreAt: positions(SEED + 2, book.SPLIT, book.DATA.length),
  });
  process.send({ heldOut: run.curve.at(-1)[2], scored: run.scored });
  process.exit(0);
}

/* ------------------------------------------------------------- counting -- */

const BOOK = await loadBook(IN);
const { ALPHABET, V, DATA, SPLIT, INDEX } = BOOK;
const HELD = positions(SEED + 2, SPLIT, DATA.length);
const PRACTICE = positions(SEED + 1, 0, SPLIT);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Counts of what followed every n-letter lead-in in the training text. */
function countTable(n) {
  const rows = new Map();
  for (let p = n; p < SPLIT; p++) {
    const key = DATA.subarray(p - n, p).join(",");
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { counts: new Float64Array(V), total: 0 }));
    row.counts[DATA[p]] += 1;
    row.total += 1;
  }
  return rows;
}

const leadIn = (n, p) => DATA.subarray(p - n, p).join(",");

/** The table's bet on the letter at p, with k fake counts in every cell. */
function bet(table, n, p, k) {
  const row = table.get(leadIn(n, p));
  const c = row ? row.counts[DATA[p]] : 0;
  const z = row ? row.total : 0;
  return (c + k) / (z + k * V);
}

/** Mean surprise in nats; null when it bet 0% on something that happened. */
function score(table, n, ps, k) {
  let s = 0;
  for (const p of ps) {
    const q = bet(table, n, p, k);
    if (q === 0) return null;
    s -= Math.log(q);
  }
  return round4(s / ps.length);
}

const tables = Array.from({ length: MAX_BACK + 1 }, (_, n) => countTable(n));
const pairsTable = tables[1];

const rowOf = (ch) => {
  const row = pairsTable.get(String(INDEX[ch]));
  const order = [...row.counts.keys()].sort((a, b) => row.counts[b] - row.counts[a] || a - b);
  return {
    after: ch,
    total: row.total,
    top: order.slice(0, 6).map((k) => [ALPHABET[k], row.counts[k]]),
  };
};

let zeroCells = 0;
for (let i = 0; i < V; i++) {
  const row = pairsTable.get(String(i));
  for (let j = 0; j < V; j++) if (!row || row.counts[j] === 0) zeroCells += 1;
}

const unseen = HELD.filter((p) => bet(pairsTable, 1, p, 0) === 0).map((p) => {
  const lo = BOOK.book.lastIndexOf(" ", p - 2) + 1;
  const hi = BOOK.book.indexOf(" ", p);
  return { pair: ALPHABET[DATA[p - 1]] + ALPHABET[DATA[p]], word: BOOK.book.slice(lo, hi < 0 ? undefined : hi).replace(/[^a-z]/g, "") };
});

/* The letter the game follows: the "h" of "childhood", which completes a pair
   ("dh") that never once appears in the counted text. Its lead-ins, from no
   letters back to five, with how often each was counted and the bet on "h". */
const CHILD = HELD.find((p) => ALPHABET[DATA[p - 1]] + ALPHABET[DATA[p]] === "dh");
const example = {
  word: unseen.find((u) => u.pair === "dh").word,
  truth: ALPHABET[DATA[CHILD]],
  byK: SMOOTHING.map((k) => Number(bet(pairsTable, 1, CHILD, k).toPrecision(3))),
  leadIns: tables.map((t, n) => {
    const row = t.get(leadIn(n, CHILD));
    return {
      back: n,
      text: Array.from(DATA.subarray(CHILD - n, CHILD), (c) => ALPHABET[c]).join(""),
      counted: row ? row.total : 0,
      followed: row ? row.counts[DATA[CHILD]] : 0,
      bet: Number(bet(t, n, CHILD, PINCH).toPrecision(3)),
    };
  }),
};

const smoothing = SMOOTHING.map((k) => ({
  k,
  practice: score(pairsTable, 1, PRACTICE, k),
  heldOut: score(pairsTable, 1, HELD, k),
}));

const lengths = tables.map((t, n) => ({
  back: n,
  leadIns: t.size,
  practice: score(t, n, PRACTICE, PINCH),
  heldOut: score(t, n, HELD, PINCH),
  /* Held-back letters whose lead-in never appeared in training. */
  unseenLeadIns: HELD.filter((p) => !t.has(leadIn(n, p))).length,
}));

/** What a table writes after "said alice. ": each letter drawn by its bets.
 *  No fake counts here: drawn from raw counts, every lead-in it reaches was
 *  read in training, so the table always has something to say. */
const PROMPT = "said alice. ";
/* The book's first sentence, which the reel walks along pair by pair. */
const START = BOOK.book.indexOf("alice was beginning");
const SNIPPET = BOOK.book.slice(START, BOOK.book.lastIndexOf(" ", START + 60));
function write(n) {
  const r = rng(SEED + 777);
  const buf = Array.from(PROMPT.slice(PROMPT.length - n), (c) => INDEX[c]);
  let out = "";
  for (let i = 0; i < SAMPLE; i++) {
    const row = tables[n].get(buf.join(","));
    let u = r() * row.total;
    let c = 0;
    for (; c < V - 1; c++) {
      u -= row.counts[c];
      if (u <= 0) break;
    }
    out += ALPHABET[c];
    buf.shift();
    buf.push(c);
  }
  return out;
}

/* --------------------------------------------------- the one-layer net -- */

/* One knob per pair: W[a][b] is the score of b after a, and the bets are the
   softmax of a's row. Every knob starts at zero, so the first bets are even.
   Full-batch gradient descent on the mean surprise over every training pair,
   which for this net needs only the pair counts. */
const N = SPLIT - 1;
const W = Array.from({ length: V }, () => new Float64Array(V));
const softmax = (row) => {
  const m = Math.max(...row);
  const e = Array.from(row, (x) => Math.exp(x - m));
  const z = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / z);
};
const counts = Array.from({ length: V }, (_, i) => pairsTable.get(String(i)));
const netPractice = () => {
  let s = 0;
  for (let i = 0; i < V; i++) {
    const pr = softmax(W[i]);
    for (let j = 0; j < V; j++) if (counts[i].counts[j]) s -= counts[i].counts[j] * Math.log(pr[j]);
  }
  return round4(s / N);
};
const netHeld = () => round4(mean(HELD.map((p) => -Math.log(softmax(W[DATA[p - 1]])[DATA[p]]))));
const tRow = rowOf("t");
const netCurve = [];
for (let step = 0; step <= NET_RECORD.at(-1); step++) {
  if (NET_RECORD.includes(step)) {
    const pr = softmax(W[INDEX.t]);
    netCurve.push({
      step,
      practice: netPractice(),
      heldOut: netHeld(),
      /* Its bets after "t", on the letters the table's row is printed for. */
      afterT: tRow.top.map(([ch]) => round4(pr[INDEX[ch]])),
    });
  }
  if (step === NET_RECORD.at(-1)) break;
  for (let i = 0; i < V; i++) {
    const pr = softmax(W[i]);
    const { counts: c, total } = counts[i];
    for (let j = 0; j < V; j++) W[i][j] -= (NET_LR * (total * pr[j] - c[j])) / N;
  }
}
/* The largest gap, anywhere in the table, between the net's bet and the
   share the counts give, over every letter that appears in training. */
let maxGap = 0;
for (let i = 0; i < V; i++) {
  const pr = softmax(W[i]);
  for (let j = 0; j < V; j++) maxGap = Math.max(maxGap, Math.abs(pr[j] - counts[i].counts[j] / counts[i].total));
}

/* ---------------------------------------------- the nets, in children -- */

const PLAN = NETS.flatMap((n) => SEEDS.map((seed) => ({ ...n, seed })));
const results = await Promise.all(
  PLAN.map(
    (p) =>
      new Promise((ok, fail) => {
        const child = fork(HERE, ["--one", p.id, String(p.seed)]);
        child.on("message", ok);
        child.on("exit", (code) => code && fail(new Error(`${p.id} seed ${p.seed} exited ${code}`)));
      }),
  ),
);
const nets = NETS.map((n) => {
  const mine = results.filter((_, i) => PLAN[i].id === n.id);
  return { id: n.id, steps: n.steps, heldOut: round4(mean(mine.map((r) => r.heldOut))), perSeed: mine.map((r) => r.heldOut) };
});
const best = results.filter((_, i) => PLAN[i].id === NETS[0].id);

const five = tables[MAX_BACK];
const seenCount = (p) => five.get(leadIn(MAX_BACK, p))?.total ?? 0;
const seen = BUCKETS.map((b) => {
  const idx = HELD.map((p, i) => [p, i]).filter(([p]) => {
    const c = seenCount(p);
    return c >= b.min && c <= b.max;
  });
  return {
    id: b.id,
    label: b.label,
    letters: idx.length,
    table: round4(mean(idx.map(([p]) => -Math.log(bet(five, MAX_BACK, p, PINCH))))),
    net: round4(mean(best.map((r) => mean(idx.map(([, i]) => r.scored[i]))))),
    /* Mission 2's best table, which reads only 3 letters, on the same letters. */
    three: round4(mean(idx.map(([p]) => -Math.log(bet(tables[3], 3, p, PINCH))))),
  };
});

/* Three of the letters whose 5-letter lead-in was never counted, for the
   board: the first in scoring order whose lead-in and letter are plain
   letters and spaces, each lead-in different. Bets by every model. */
const shown = new Set();
const neverExamples = [];
for (const [i, p] of HELD.entries()) {
  if (neverExamples.length === 3) break;
  if (seenCount(p) !== 0) continue;
  const text = Array.from(DATA.subarray(p - MAX_BACK, p), (c) => ALPHABET[c]).join("");
  const truth = ALPHABET[DATA[p]];
  if (!/^[a-z ]+$/.test(text) || !/[a-z]/.test(truth) || shown.has(text)) continue;
  shown.add(text);
  neverExamples.push({
    leadIn: text,
    truth,
    five: round4(bet(five, MAX_BACK, p, PINCH)),
    three: round4(bet(tables[3], 3, p, PINCH)),
    net: round4(Math.exp(-mean(best.map((r) => r.scored[i])))),
  });
}

const out = {
  corpus: {
    title: "Alice's Adventures in Wonderland",
    chars: DATA.length,
    train: SPLIT,
    heldOut: DATA.length - SPLIT,
    alphabet: ALPHABET.join(""),
  },
  evalPositions: EVAL_POSITIONS,
  blind: round4(Math.log(V)),
  pinch: PINCH,
  pairs: { cells: V * V, zeroCells, rows: ROWS.map(rowOf), unseen },
  smoothing,
  lengths,
  samples: { prompt: PROMPT, pairs: write(1), three: write(3), snippet: SNIPPET },
  net: {
    knobs: V * V,
    learningRate: NET_LR,
    curve: netCurve,
    maxGap: round4(maxGap),
    /* Its bet on "h" after "d" once trained: never counted, yet not zero. */
    dh: Number(softmax(W[INDEX.d])[INDEX.h].toPrecision(3)),
  },
  nets,
  seen,
  neverExamples,
  example,
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, `${JSON.stringify(out)}\n`);
console.log(JSON.stringify(out, null, 1).slice(0, 4000));
