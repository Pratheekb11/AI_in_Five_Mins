/**
 * Cost of Sure (AI engineer, chapter 5): loss, accuracy, and the gap between
 * them. Two kinds of round, both on the same 1,115 held-back texts.
 *
 * A texts round shows three real texts, each with one filter's spam
 * probability and its true label, and asks which one costs the most loss.
 * Loss charges minus the log of the probability put on the truth, so a sure
 * wrong answer costs far more than an unsure one, and accuracy cannot tell
 * them apart. One round is the word filter, which only errs one way; the
 * other is naive Bayes, which errs both ways, so the bar has to be read
 * against the label, not just as "low means costly".
 *
 * A cut-off round shows one filter at four cut-offs (flag a text when it is
 * more than so sure it is spam) and a job that prices its two mistakes, and
 * asks which cut-off to ship: the one with the lowest cost. The answer can
 * sit in any row but the first, and no dealt round is won by taking the most
 * accurate row or the first row that flags no real text.
 */

export type Text = { body: string; spam: boolean; p: number; loss: number; joke?: boolean };
export type Kind = "sureRight" | "unsureRight" | "unsureWrong" | "sureWrong";
export type Cut = { cut: number; caught: number; falseAlarms: number; accuracy: number };
export type Model = {
  id: string;
  label: string;
  accuracy: number;
  loss: number;
  caught: number;
  falseAlarms: number;
  lossFromWrong: number;
  /** Mistakes it was over 99% sure of. */
  sureWrong: number;
  cuts: Cut[];
};
export type TextModel = "words" | "bayes";
export const truthP = (x: { spam: boolean; p: number }) => (x.spam ? x.p : 1 - x.p);
export type LossData = {
  split: { train: number; test: number; testSpam: number };
  passes: number;
  flagNothing: { accuracy: number; loss: number };
  models: Model[];
  texts: Record<TextModel, Record<Kind, Text[]>>;
  reel: Text[];
  costliest: Text[];
  costliestShare: number;
};

export type Job = "delete" | "folder";
export const JOBS: Record<Job, { title: string; prompt: string; price: number }> = {
  delete: {
    title: "Delete on sight",
    prompt: "Flagged texts are deleted unseen. Losing one real text costs as much as 10 spam getting through.",
    price: 10,
  },
  folder: {
    title: "A junk folder",
    prompt: "Flagged texts go to a folder people skim weekly. One real text stuck there costs as much as 3 spam getting through.",
    price: 3,
  },
};

/** Spam let through plus the job's price for every real text flagged. */
export const costOf = (c: Cut, job: Job, spam: number) => spam - c.caught + JOBS[job].price * c.falseAlarms;

/** The unsure-wrong texts split by how far wrong: under 15% on the truth, or over 30%. */
export type Slot = Kind | "farWrong" | "nearWrong";

/**
 * Which three kinds of text a texts round shows, per filter. Each has one
 * clear costliest, and half of them put two texts on the wrong side, so
 * "pick the wrong one" is not enough. Naive Bayes's unsure-wrong texts are
 * always real texts it flagged, so a low bar is not the answer by default.
 */
export const COMPOSITIONS: Record<TextModel, Slot[][]> = {
  words: [
    ["sureRight", "unsureRight", "unsureWrong"],
    ["unsureRight", "nearWrong", "farWrong"],
  ],
  bayes: [
    ["sureRight", "unsureRight", "unsureWrong"],
    ["unsureRight", "unsureWrong", "sureWrong"],
  ],
};
export const TEXT_FILTER: Record<TextModel, string> = { words: "word filter", bayes: "naive Bayes filter" };

/** The texts a slot draws from. */
export function poolOf(data: LossData, model: TextModel, slot: Slot): Text[] {
  if (slot === "farWrong") return data.texts[model].unsureWrong.filter((x) => truthP(x) < 0.15);
  if (slot === "nearWrong") return data.texts[model].unsureWrong.filter((x) => truthP(x) > 0.3);
  if (model === "bayes" && slot === "unsureWrong") return data.texts.bayes.unsureWrong.filter((x) => !x.spam);
  return data.texts[model][slot];
}

export type TextsRound = { kind: "texts"; model: TextModel; comp: number; texts: Text[]; answer: number };
export type CutRound = { kind: "cut"; model: string; job: Job; options: Cut[]; answer: number };
export type Round = TextsRound | CutRound;

export const ROUND_SIZE = 4;
const POINTS = 100;


const topAccuracy = (o: Cut[]) => o.reduce((a, c, i) => (c.accuracy > o[a].accuracy ? i : a), 0);
const firstClean = (o: Cut[]) => Math.max(0, o.findIndex((c) => c.falseAlarms === 0));

/**
 * Every fair cut-off round: four cut-offs of one filter, in order, with no
 * two rows alike, whose cheapest row for the job beats the next by at least
 * 2, and where neither the most accurate row nor the first row with no real
 * text flagged is the cheapest. Those two habits are what the round tests.
 */
const built = new WeakMap<LossData, CutRound[]>();
export function cutRounds(data: LossData): CutRound[] {
  const hit = built.get(data);
  if (hit) return hit;
  const spam = data.split.testSpam;
  const out: CutRound[] = [];
  for (const m of data.models)
    for (const job of Object.keys(JOBS) as Job[]) {
      const cs = m.cuts.filter((c) => c.caught > 0);
      const n = cs.length;
      for (let a = 0; a < n; a++)
        for (let b = a + 1; b < n; b++)
          for (let c = b + 1; c < n; c++)
            for (let e = c + 1; e < n; e++) {
              const options = [cs[a], cs[b], cs[c], cs[e]];
              if (new Set(options.map((o) => `${o.caught}/${o.falseAlarms}`)).size < 4) continue;
              const cost = options.map((o) => costOf(o, job, spam));
              const min = Math.min(...cost);
              if (cost.filter((x) => x < min + 2).length > 1) continue;
              const answer = cost.indexOf(min);
              if (topAccuracy(options) === answer || firstClean(options) === answer) continue;
              out.push({ kind: "cut", model: m.id, job, options, answer });
            }
    }
  built.set(data, out);
  return out;
}

export type CostScene = {
  rounds: Round[];
  at: number;
  picked: number | null;
  score: number;
  right: number;
  streak: number;
  done: boolean;
};

export function newScene(): CostScene {
  return { rounds: [], at: 0, picked: null, score: 0, right: 0, streak: 0, done: false };
}

const take = <T,>(xs: T[], roll: number): T => xs[Math.min(xs.length - 1, Math.floor(roll * xs.length))];

/**
 * One texts round per filter, then a cut-off round per job on two different
 * filters, the answer's row chosen evenly from the rows that filter allows
 * (a filter that allows only one row is never dealt).
 * Shuffled. 16 rolls.
 */
export function start(data: LossData, rolls: number[]): CostScene {
  const r = (i: number) => rolls[i] ?? 0;
  const texts: Round[] = (["words", "bayes"] as TextModel[]).map((model, j) => {
    const comps = COMPOSITIONS[model];
    const comp = Math.min(comps.length - 1, Math.floor(r(j) * comps.length));
    const picks = comps[comp].map((k, i) => take(poolOf(data, model, k), r(2 + 3 * j + i)));
    const order = [0, 1, 2];
    for (let i = 2; i > 0; i--) {
      const s = Math.floor(r(8 + j) * (i + 1) * (i + 2)) % (i + 1);
      [order[i], order[s]] = [order[s], order[i]];
    }
    const shown = order.map((i) => picks[i]);
    const losses = shown.map((x) => x.loss);
    return { kind: "texts", model, comp, texts: shown, answer: losses.indexOf(Math.max(...losses)) };
  });
  const pool = cutRounds(data);
  const dealCut = (job: Job, roll: number, not?: string) => {
    const fit = pool.filter((c) => c.job === job && c.model !== not);
    /* Only filters whose answer can sit in more than one row, so the row says nothing. */
    const rowsOf = (m: string) => new Set(fit.filter((c) => c.model === m).map((c) => c.answer)).size;
    const models = [...new Set(fit.map((c) => c.model))].filter((m) => rowsOf(m) > 1);
    const model = take(models, roll);
    const mine = fit.filter((c) => c.model === model);
    const rows = [...new Set(mine.map((c) => c.answer))].sort();
    const row = take(rows, (roll * models.length) % 1);
    const at = mine.filter((c) => c.answer === row);
    return take(at, (roll * models.length * rows.length) % 1);
  };
  const del = dealCut("delete", r(10));
  const fold = dealCut("folder", r(11), del.model);
  const rounds = [...texts, del, fold];
  for (let i = rounds.length - 1; i > 0; i--) {
    const j = Math.floor(r(12 + i) * (i + 1)) % (i + 1);
    [rounds[i], rounds[j]] = [rounds[j], rounds[i]];
  }
  return { ...newScene(), rounds };
}

export function current(scene: CostScene): Round | undefined {
  return scene.rounds[scene.at];
}

export function pick(scene: CostScene, choice: number): CostScene {
  const r = current(scene);
  if (!r || scene.done || scene.picked !== null) return scene;
  const ok = choice === r.answer;
  return {
    ...scene,
    picked: choice,
    score: scene.score + (ok ? POINTS : 0),
    right: scene.right + (ok ? 1 : 0),
    streak: ok ? scene.streak + 1 : 0,
  };
}

export function next(scene: CostScene): CostScene {
  if (scene.picked === null) return scene;
  const at = scene.at + 1;
  if (at >= scene.rounds.length) return { ...scene, done: true };
  return { ...scene, at, picked: null };
}

/* ---------------------------------------------------------------- words -- */

/** A percentage that never prints a sure bet as certain. */
export const pct = (p: number) => {
  const v = p * 100;
  if (v > 99.99) return ">99.99%";
  if (v < 0.01) return "<0.01%";
  return v >= 99.95 || v < 0.05 ? `${v.toFixed(2)}%` : `${v.toFixed(1)}%`;
};
export const cutLabel = (c: number) => `${+(c * 100).toFixed(1)}%`;

/** A verdict: one plain line first, then the numbers it rests on. */
export type Verdict = { line: string; detail: string };

function textsVerdict(r: TextsRound, i: number): Verdict {
  const x = r.texts[i];
  const a = r.texts[r.answer];
  const charge = (t: Text) => `${pct(truthP(t))} on the truth, so loss charges ${t.loss.toFixed(2)}`;
  if (i === r.answer) {
    const others = r.texts.filter((t) => t !== x).map((t) => t.loss.toFixed(2)).join(" and ");
    return {
      line: truthP(x) < 0.05 ? "Sure and wrong costs the most." : "The least on the truth costs the most.",
      detail: `It put ${charge(x)}, against ${others} for the other two.`,
    };
  }
  if (truthP(x) < 0.5)
    return {
      line: "Both are wrong, and accuracy counts them the same. Loss charges the surer mistake more.",
      detail: `This one put ${charge(x)}. The costliest put ${charge(a)}.`,
    };
  if (truthP(x) > 0.99)
    return {
      line: `A bar at the edge is only costly on the wrong side. This one is ${x.spam ? "spam" : "real"}, so it is right, and costs almost nothing.`,
      detail: `It put ${charge(x)}. The costliest put ${charge(a)}.`,
    };
  return {
    line: "Right side, though unsure: a small cost.",
    detail: `It put ${charge(x)}. The costliest put ${charge(a)}.`,
  };
}

function cutVerdict(d: LossData, r: CutRound, i: number): Verdict {
  const o = r.options[i];
  const a = r.options[r.answer];
  const spam = d.split.testSpam;
  const price = JOBS[r.job].price;
  const say = (c: Cut) =>
    `At ${cutLabel(c.cut)}: ${c.caught} of ${spam} caught, ${spam - c.caught} through, ${c.falseAlarms} real flagged. Cost ${spam - c.caught} + ${price} × ${c.falseAlarms} = ${costOf(c, r.job, spam)}.`;
  const top = Math.max(...r.options.map((c) => c.accuracy));
  const acc =
    a.accuracy < top
      ? ` The most accurate row prices both mistakes the same; this job does not.`
      : ` Two rows tie on accuracy; only the job's prices separate them.`;
  if (i === r.answer) return { line: `Cheapest for this job: cost ${costOf(o, r.job, spam)}.`, detail: `${say(o)}${acc}` };
  const why =
    o.cut < a.cut
      ? `catches ${o.caught - a.caught} more spam but flags ${o.falseAlarms - a.falseAlarms} more real ${o.falseAlarms - a.falseAlarms === 1 ? "text" : "texts"}`
      : o.falseAlarms < a.falseAlarms
        ? `flags ${a.falseAlarms - o.falseAlarms} fewer real ${a.falseAlarms - o.falseAlarms === 1 ? "text" : "texts"} but lets ${a.caught - o.caught} more spam through`
        : `lets ${a.caught - o.caught} more spam through and flags no fewer real texts`;
  return {
    line: `That costs ${costOf(o, r.job, spam)}; ${cutLabel(a.cut)} costs ${costOf(a, r.job, spam)}. Yours ${why}.`,
    detail: `${say(o)} ${say(a)}${acc}`,
  };
}

/** The explanation after a pick: a plain line, then what the pick measured and why the answer wins. */
export function verdict(data: LossData, r: Round, choice: number): Verdict {
  return r.kind === "texts" ? textsVerdict(r, choice) : cutVerdict(data, r, choice);
}
