/**
 * Start Warm: chapter 15's game and its numbers. Chapter 1's character model,
 * trained on Alice and then trained further on a cookery book, scored all the
 * way on held-back pages of both (data/scripts/build-warm.mjs).
 *
 * The page reads every curve (public/data/warm.json) on the server and hands
 * the game and the reel a small view (warmView). Every number shown is worked
 * out here from those curves.
 */

export type Start = "warm" | "cold";
/** One row per point in `points`: [practice, watch, test, old]. */
export type Curve = number[][];
export type Cell = { start: Start; pages: number | null; rate: number; share: number; oldPages?: number; steps?: number; decayAt?: number; curves: Curve[] };
type Written = { samples: { step: number; text: string }[]; style: [number, number][][] };

export type WarmData = {
  texts: {
    alice: { title: string; author: string; url: string; chars: number; train: number; heldOut: number };
    cook: { title: string; author: string; url: string; recipes: number; train: number; watch: number; test: number };
    onlyAlice: number;
    onlyCook: number;
  };
  model: { context: number; params: number; alphabet: number; batch: number; pre: { rate: number; steps: number; decayAt: number } };
  page: number;
  steps: number;
  points: number[];
  cols: string[];
  seeds: number;
  pages: (number | null)[];
  rates: number[];
  shares: number[];
  main: number;
  blind: number;
  grid: Cell[];
  mixes: Cell[];
  swap: Cell[];
  /** Runs given more steps, or chapter 1's drop in the rate; scored at their own points. */
  controls: { points: number[]; cells: Cell[] };
  writing: { at: number[]; chars: number; warm: Written; mix: Written; cold: Written };
  gpt: {
    T: number;
    d: number;
    layers: number;
    heads: number;
    steps: number;
    rate: number;
    tokens: number;
    seeds: number;
    params: number;
    alice: number[];
    tune: { steps: number; rates: number[]; points: number[]; mixRate: number; mixShare: number };
    cells: Cell[];
  };
};

export const WATCH = 1;
export const TEST = 2;
export const OLD = 3;

/* ----------------------------------------------------------- numbers -- */

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Two-sided 95% points of Student's t for 1 to 4 degrees of freedom. */
const T95 = [0, 12.706, 4.303, 3.182, 2.776];

export type Diff = { mean: number; lo: number; hi: number; min: number; max: number; real: boolean };
/** Seed by seed differences a - b, with a 95% t interval. `real` is the plan's bar: the interval leaves out zero and every seed agrees. */
export function diff(a: number[], b: number[]): Diff {
  const d = a.map((x, i) => x - b[i]);
  const m = mean(d);
  const sd = Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / (d.length - 1));
  const half = (T95[d.length - 1] * sd) / Math.sqrt(d.length);
  const min = Math.min(...d);
  const max = Math.max(...d);
  return { mean: m, lo: m - half, hi: m + half, min, max, real: (m - half > 0 || m + half < 0) && min * max > 0 };
}

/* ----------------------------------------------------------- lookups -- */

export function cellOf(cells: Cell[], q: { start?: Start; pages: number | null; rate: number; share?: number; oldPages?: number }): Cell {
  const c = cells.find(
    (x) => x.start === (q.start ?? "warm") && x.pages === q.pages && x.rate === q.rate && x.share === (q.share ?? 0) && x.oldPages === q.oldPages,
  );
  if (!c) throw new Error(`no run for ${JSON.stringify(q)}`);
  return c;
}
/** One column at one point, seed by seed. */
export const colAt = (c: Cell, i: number, col: number) => c.curves.map((r) => (r[i] ? r[i][col] : NaN));
/** The last point's column, seed by seed. */
export const endOf = (c: Cell, col: number) => c.curves.map((r) => r[r.length - 1][col]);
/** The mean curve of one column. */
export const meanCurve = (c: Cell, col: number) => c.curves[0].map((_, i) => mean(colAt(c, i, col)));
/** Which point has the lowest watch loss, in one run. */
export const stopAt = (r: Curve) => r.reduce((b, row, i) => (row[WATCH] < r[b][WATCH] ? i : b), 0);
/** A column at each seed's own best stopping point, chosen on the watch recipes. */
export const stopped = (c: Cell, col: number) => c.curves.map((r) => r[stopAt(r)][col]);

/** The rate whose early-stopped watch loss is lowest on average: chosen on the watch recipes, reported on the test ones. */
export function pickRate(d: WarmData, start: Start, pages: number | null): Cell {
  const cells = d.rates.map((rate) => cellOf(d.grid, { start, pages, rate }));
  return cells.reduce((a, b) => (mean(stopped(b, WATCH)) < mean(stopped(a, WATCH)) ? b : a));
}

export type Race = { pages: number | null; chars: number; warm: number[]; cold: number[]; warmRate: number; coldRate: number; lead: Diff };
/** Warm against cold at each size, each at its own best rate and stop. */
export function races(d: WarmData): Race[] {
  return d.pages.map((pages) => {
    const w = pickRate(d, "warm", pages);
    const c = pickRate(d, "cold", pages);
    const warm = stopped(w, TEST);
    const cold = stopped(c, TEST);
    return { pages, chars: pages === null ? d.texts.cook.train : pages * d.page, warm, cold, warmRate: w.rate, coldRate: c.rate, lead: diff(cold, warm) };
  });
}

/** Where a curve first comes down to `level`, read straight between recorded points; null if it never does. */
export function crossing(xs: number[], ys: number[], level: number): number | null {
  for (let i = 0; i < ys.length; i++) {
    if (ys[i] <= level) {
      if (i === 0) return xs[0];
      const f = (ys[i - 1] - level) / (ys[i - 1] - ys[i]);
      return xs[i - 1] + f * (xs[i] - xs[i - 1]);
    }
  }
  return null;
}
/** A curve's height at a step between recorded points. */
export function heightAt(xs: number[], ys: number[], x: number): number {
  const i = xs.findIndex((v) => v >= x);
  if (i <= 0) return ys[Math.max(0, i)];
  const f = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
  return ys[i - 1] + f * (ys[i] - ys[i - 1]);
}

export type Matched = { rate: number; steps: number[]; old: number[]; level: number };
/** Each rate, stopped where its recipe loss first reaches what the smallest rate ends on, seed by seed. */
export function matched(d: WarmData, pages: number | null = null): Matched[] {
  const slow = cellOf(d.grid, { pages, rate: d.rates[0] });
  const levels = endOf(slow, TEST);
  return d.rates.flatMap((rate) => {
    const c = cellOf(d.grid, { pages, rate });
    const steps = c.curves.map((r, s) => crossing(d.points.slice(0, r.length), r.map((x) => x[TEST]), levels[s]));
    if (steps.some((x) => x === null)) return [];
    return [{ rate, steps: steps as number[], old: c.curves.map((r, s) => heightAt(d.points, r.map((x) => x[OLD]), steps[s]!)), level: mean(levels) }];
  });
}

/** What share of Alice training's gain a run lost, seed by seed: 0 is the Alice model, 1 is a model that only ever saw recipes. */
export function lostShare(d: WarmData, c: Cell, i = d.points.length - 1): number[] {
  const never = cellOf(d.grid, { start: "cold", pages: c.pages, rate: c.rate });
  return c.curves.map((r, s) => (r[i][OLD] - r[0][OLD]) / (never.curves[s][never.curves[s].length - 1][OLD] - r[0][OLD]));
}

/** Of the words only one of the books uses, the share that are the recipes', per step written at, over all seeds. */
export const styleShare = (w: Written) =>
  w.style[0].map((_, i) => {
    const a = w.style.reduce((s, r) => s + r[i][0], 0);
    const c = w.style.reduce((s, r) => s + r[i][1], 0);
    return c / (a + c);
  });

/* ----------------------------------------------------------- wording -- */

export const fmt = (n: number) => n.toLocaleString("en-GB");
export const two = (x: number) => x.toFixed(2);
export const pct = (x: number) => `${Math.round(100 * x)}%`;
/** "1 page", "4 pages", "all 55 pages". */
export function pagesOf(d: { page: number; texts: { cook: { train: number } } }, pages: number | null): string {
  return pages === null ? `all ${Math.floor(d.texts.cook.train / d.page)} pages` : pages === 1 ? "1 page" : `${pages} pages`;
}
/** A difference with its 95% interval: "0.42 (0.35 to 0.49)". */
export const withRange = (d: Diff) => `${two(Math.abs(d.mean))} (${two(Math.min(Math.abs(d.lo), Math.abs(d.hi)))} to ${two(Math.max(Math.abs(d.lo), Math.abs(d.hi)))})`;

/* -------------------------------------------------------------- view -- */

export type Line = [number, number][];
/** The share of each batch the reel and mission 4 draw from Alice. */
export const MIX = 0.25;
/** The small slice of recipes mission 2 trains on, in pages. */
export const SMALL = 4;
/** How near a tie has to be to count as one, in loss. */
export const TIE = 0.05;

export type Marked = { step: number; text: string; marks: number[][] };

/** What the game and the reel need, worked out from every curve on the server. */
export function warmView(d: WarmData) {
  const line = (c: Cell, col: number): Line => meanCurve(c, col).map((v, i) => [d.points[i], Math.round(v * 1e5) / 1e5]);
  const warm = cellOf(d.grid, { pages: null, rate: d.main });
  const cold = cellOf(d.grid, { start: "cold", pages: null, rate: d.main });
  const mix = cellOf(d.mixes, { pages: null, rate: d.main, share: MIX });
  /* The rate ten times smaller: missions 2 and 4 set it beside the main one. */
  const slowRate = d.rates.find((r) => Math.abs(r * 10 - d.main) < 1e-9)!;
  const slow = cellOf(d.grid, { pages: null, rate: slowRate });
  const small = cellOf(d.grid, { pages: SMALL, rate: d.main });
  const gentle = cellOf(d.grid, { pages: SMALL, rate: slowRate });
  const untouched = mean(colAt(warm, 0, TEST));

  const race = races(d).map((r) => ({
    pages: r.pages,
    label: pagesOf(d, r.pages),
    chars: r.chars,
    warm: mean(r.warm),
    cold: mean(r.cold),
    /* Does the fresh model beat the Alice model that has never seen a recipe? */
    beats: diff(colAt(warm, 0, TEST), r.cold),
    lead: r.lead,
    warmRate: r.warmRate,
  }));

  /* Mission 4: three ways to reach one recipe loss, the highest of the three endings, seed by seed. */
  const ways = [
    { id: "slow", cell: slow },
    { id: "mix", cell: mix },
    { id: "same", cell: warm },
  ] as const;
  const levels = warm.curves.map((_, s) => Math.max(...ways.map((w) => w.cell.curves[s].at(-1)![TEST])));
  const reach = ways.map(({ id, cell }) => {
    const steps = cell.curves.map((r, s) => crossing(d.points, r.map((x) => x[TEST]), levels[s])!);
    const old = cell.curves.map((r, s) => heightAt(d.points, r.map((x) => x[OLD]), steps[s]));
    return { id, steps, old };
  });
  const both = cellOf(d.mixes, { pages: null, rate: slowRate, share: MIX });
  const best = reach.reduce((a, b) => (mean(b.old) < mean(a.old) ? b : a));

  const lost = lostShare(d, warm);
  const writing = d.writing;
  const samples = (w: Written, at: number): Marked => {
    const s = w.samples.find((x) => x.step === at)! as Marked;
    return { step: s.step, text: s.text, marks: s.marks };
  };
  const shares = styleShare(writing.warm);

  return {
    steps: d.steps,
    seeds: d.seeds,
    batch: d.model.batch,
    params: d.model.params,
    preSteps: d.model.pre.steps,
    page: d.page,
    allPages: Math.floor(d.texts.cook.train / d.page),
    rate: d.main,
    slowRate,
    books: { old: d.texts.alice.title, new: d.texts.cook.title, author: d.texts.cook.author },
    untouched,
    aliceStart: mean(colAt(warm, 0, OLD)),
    lines: {
      warm: { new: line(warm, TEST), old: line(warm, OLD) },
      cold: { new: line(cold, TEST), old: line(cold, OLD) },
      small: { practice: line(small, 0), new: line(small, TEST), gentle: line(gentle, TEST) },
    },
    race,
    small: {
      passes: Math.round((d.steps * d.model.batch) / (SMALL * d.page)),
      stopSteps: small.curves.map((r) => d.points[stopAt(r)]),
      stopNew: mean(stopped(small, TEST)),
      endNew: mean(endOf(small, TEST)),
      practiceEnd: mean(endOf(small, 0)),
      /* against the Alice model, untouched, on the same recipes */
      endVsStart: diff(endOf(small, TEST), colAt(small, 0, TEST)),
      /* the same steps at a tenth of the rate */
      gentleEnd: mean(endOf(gentle, TEST)),
      gentleVsStart: diff(endOf(gentle, TEST), colAt(gentle, 0, TEST)),
    },
    lost: { mean: mean(lost), min: Math.min(...lost), max: Math.max(...lost), never: mean(endOf(cold, OLD)) },
    reach: {
      level: mean(levels),
      ways: reach.map((r) => ({ id: r.id, steps: mean(r.steps), old: mean(r.old) })),
      best: best.id,
      /* the smaller rate and the mixing together, run to the end: it is slower still, so it may not reach the level */
      both: { new: mean(endOf(both, TEST)), old: mean(endOf(both, OLD)) },
      /* how far the best way beats each of the others, on Alice */
      by: reach.filter((r) => r !== best).map((r) => ({ id: r.id, d: diff(r.old, best.old) })),
    },
    reel: {
      warm: writing.at.map((at) => samples(writing.warm, at)),
      share: shares,
      chars: writing.chars,
    },
  };
}
export type WarmView = ReturnType<typeof warmView>;

/* ---------------------------------------------------------- missions -- */

/** Mission 3's bands, on the yardstick its question gives. Set after a trial run in NumPy, not blind; wide enough that every seed falls in one band. */
export const LOST_BANDS = [
  [0, 0.2],
  [0.2, 0.45],
  [0.45, Infinity],
] as const;
export const bandOf = (x: number) => LOST_BANDS.findIndex(([lo, hi]) => x >= lo && x < hi);

export type MissionId = "pages" | "long" | "forget" | "fix";
export type Mission = { id: MissionId; goal: (v: WarmView) => string; options: (v: WarmView) => string[]; rule: (v: WarmView) => string };

/* A question states every setting its answer depends on, and nothing before it, reel included, may give the answer away. */
export const MISSIONS: Mission[] = [
  {
    id: "pages",
    goal: (v) =>
      `The Alice model has never seen a recipe, yet scores ${two(v.untouched)} on them (loss: lower is better). You train a new model from nothing. What is the fewest pages of recipes it needs to beat that in all ${v.seeds} of our runs?`,
    options: (v) => v.race.map((r) => r.label),
    rule: () =>
      "Much of what it learned is spelling, spaces and common words, and recipes use those too. A trained start is worth most when text is short.",
  },
  {
    id: "long",
    goal: (v) =>
      `So tune the Alice model, on ${SMALL} pages. Chapter 1’s learning rate ${v.rate} (the size of each nudge), ${fmt(v.steps)} steps, ${v.small.passes} passes over the pages. How does it end up on recipes it never saw?`,
    options: () => ["Worse than before the tuning", "About where it started", "Better than before the tuning"],
    rule: () => "Hold back two sets: one to choose the step to stop at, one to report the score. The loss on the pages it practises will not tell you when.",
  },
  {
    id: "forget",
    goal: (v) =>
      `Now all ${v.allPages} pages, again at rate ${v.rate} for ${fmt(v.steps)} steps. Recipes go from ${two(v.untouched)} to ${two(v.lines.warm.new.at(-1)![1])}: it works. How much of its Alice skill is gone? Call the Alice model 0% gone, and the same model trained only on these recipes 100%.`,
    options: () => ["Under 20%", "20% to 45%", "More than 45%"],
    rule: () => "The recipe score cannot show this. Score what the model could do before, too, and decide beforehand how far that may fall.",
  },
  {
    id: "fix",
    goal: (v) =>
      `Recipes must come down to ${two(v.reach.level)}, keeping as much Alice as you can. Each run stops when it gets there. Which one? (A batch is the ${v.batch} letters it learns from at each step.)`,
    options: (v) => [`A learning rate ten times smaller (${v.slowRate})`, "A quarter of every batch from Alice", "The same run, no change"],
    rule: () => "Mixing old text back in is called rehearsal. The old skill stays in the score the model trains on, so there is a reason to keep it.",
  },
];

export const optionsOf = (v: WarmView, mission: number) => MISSIONS[mission].options(v);

/** The index of each mission's right option, decided by the measurements. */
export function correctChoice(v: WarmView, mission: number): number {
  switch (MISSIONS[mission].id) {
    case "pages":
      return v.race.findIndex((r) => r.beats.min > 0);
    case "long": {
      const e = v.small.endVsStart;
      return Math.abs(e.mean) < TIE || !e.real ? 1 : e.mean < 0 ? 2 : 0;
    }
    case "forget":
      return bandOf(v.lost.mean);
    case "fix":
      return v.reach.ways.findIndex((w) => w.id === v.reach.best);
  }
}

/* ------------------------------------------------------------- scene -- */

export type WarmScene = { mission: number; picked: number | null; done: boolean; score: number };
export const newScene = (): WarmScene => ({ mission: 0, picked: null, done: false, score: 0 });

export function pick(v: WarmView, s: WarmScene, choice: number): WarmScene {
  if (s.done || s.picked !== null) return s;
  if (!Number.isInteger(choice) || choice < 0 || choice >= optionsOf(v, s.mission).length) return s;
  return { ...s, picked: choice, score: s.score + (choice === correctChoice(v, s.mission) ? 100 : 0) };
}
export const pickedRight = (v: WarmView, s: WarmScene) => s.picked !== null && s.picked === correctChoice(v, s.mission);

export function nextMission(s: WarmScene): WarmScene {
  if (s.picked === null || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { ...s, mission, picked: null };
}
export const pointsOf = (s: WarmScene) => s.score;

/* -------------------------------------------------------------- page -- */

export type RateRow = { rate: number; end: { new: number; old: number }; matched: { steps: number; old: number } | null };
/** Every rate on all the recipes: where it ends, and Alice's loss when recipes first reach the smallest rate's ending. */
export function rateRows(d: WarmData): RateRow[] {
  const m = matched(d);
  return d.rates.map((rate) => {
    const c = cellOf(d.grid, { pages: null, rate });
    const x = m.find((r) => r.rate === rate);
    return {
      rate,
      end: { new: mean(endOf(c, TEST)), old: mean(endOf(c, OLD)) },
      matched: x ? { steps: mean(x.steps), old: mean(x.old) } : null,
    };
  });
}

export type MixRow = { share: number; oldPages?: number; new: number; old: number; dNew: Diff; dOld: Diff };
/** Every share of old text at one size: where it ends, and against no old text, seed by seed. */
export function mixRows(d: WarmData, pages: number | null): MixRow[] {
  const none = cellOf(d.grid, { pages, rate: d.main });
  const rows = [none, ...d.mixes.filter((c) => c.pages === pages && c.rate === d.main)];
  return rows.map((c) => ({
    share: c.share,
    ...(c.oldPages ? { oldPages: c.oldPages } : {}),
    new: mean(endOf(c, TEST)),
    old: mean(endOf(c, OLD)),
    dNew: diff(endOf(c, TEST), endOf(none, TEST)),
    dOld: diff(endOf(c, OLD), endOf(none, OLD)),
  }));
}

export type CheckRow = { warm: number; cold: number; lead: Diff; oldStart: number; oldEnd: number; rise: Diff };
/** Warm against cold, and what the warm run forgot, for a set of runs scored at one rate. */
export function checkRow(cells: Cell[], pages: number | null, rate: number): CheckRow {
  const w = cellOf(cells, { pages, rate });
  const c = cellOf(cells, { start: "cold", pages, rate });
  return {
    warm: mean(stopped(w, TEST)),
    cold: mean(stopped(c, TEST)),
    lead: diff(stopped(c, TEST), stopped(w, TEST)),
    oldStart: mean(colAt(w, 0, OLD)),
    oldEnd: mean(endOf(w, OLD)),
    rise: diff(endOf(w, OLD), colAt(w, 0, OLD)),
  };
}

/** The share of the Alice skill gone at the end, for each rate, on all the recipes: against the model trained from nothing at that rate. */
export const lostByRate = (d: WarmData) => d.rates.map((rate) => ({ rate, lost: mean(lostShare(d, cellOf(d.grid, { pages: null, rate }))) }));

/** How many of the runs behind one row of the race chose the last step there was: those scores are at the cap, not at a best. */
export function atCap(d: WarmData, pages: number | null): { warm: number; cold: number } {
  const n = (start: Start) => pickRate(d, start, pages).curves.filter((r) => stopAt(r) === d.points.length - 1).length;
  return { warm: n("warm"), cold: n("cold") };
}

export type Equal = { warm: number; cold: number; long: number; lead: Diff; leadLong: Diff };
/** The recipe score at each run's best step (chosen on the watch recipes, as in the race), constant rate and with chapter 1's drop: warm, from nothing for as many fine-tuning steps, and from nothing for as many steps in all. */
export function equalSteps(d: WarmData): { constant: Equal; drop: Equal; sixteen: { warm: number; long: number; leadLong: Diff } } {
  const find = (q: { start: Start; pages: number | null; long: boolean; drop: boolean }) => {
    const c = d.controls.cells.find((x) => x.start === q.start && x.pages === q.pages && (x.steps ?? d.steps) > d.steps === q.long && Boolean(x.decayAt) === q.drop);
    if (!c) throw new Error(`no control for ${JSON.stringify(q)}`);
    return stopped(c, TEST);
  };
  const row = (warm: number[], cold: number[], long: number[]): Equal => ({
    warm: mean(warm),
    cold: mean(cold),
    long: mean(long),
    lead: diff(cold, warm),
    leadLong: diff(long, warm),
  });
  const grid = (start: Start) => stopped(cellOf(d.grid, { start, pages: null, rate: d.main }), TEST);
  const warm16 = stopped(pickRate(d, "warm", 16), TEST);
  const long16 = find({ start: "cold", pages: 16, long: true, drop: false });
  return {
    constant: row(grid("warm"), grid("cold"), find({ start: "cold", pages: null, long: true, drop: false })),
    drop: row(
      find({ start: "warm", pages: null, long: false, drop: true }),
      find({ start: "cold", pages: null, long: false, drop: true }),
      find({ start: "cold", pages: null, long: true, drop: true }),
    ),
    sixteen: { warm: mean(warm16), long: mean(long16), leadLong: diff(long16, warm16) },
  };
}
