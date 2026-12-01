/**
 * Cost of Sure (AI engineer, chapter 5): loss, accuracy, and the gap between
 * them. Two kinds of round, both on the same 1,115 held-back texts.
 *
 * A texts round shows three real texts, each with one filter's spam
 * probability and its true label, and asks which one costs the most loss.
 * Loss charges minus the log of the probability put on the truth, so the
 * further wrong, the dearer, and accuracy cannot tell near from far. Which
 * side of 50% each text is on is not printed until after the pick: reading
 * the bar against the label is the skill.
 *
 * A cut-off round shows one filter at four cut-offs (flag a text when it is
 * more than so sure it is spam) and a job that prices its two mistakes, and
 * asks which cut-off to ship. The answer is the cheapest of all fourteen
 * measured cut-offs for that job, and it is always on offer, beside the most
 * accurate cut-off, which is never the cheapest for either job.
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
export const truthP = (x: { spam: boolean; p: number }) => (x.spam ? x.p : 1 - x.p);
export type LossData = {
  split: { train: number; test: number; testSpam: number };
  passes: number;
  flagNothing: { accuracy: number; loss: number };
  models: Model[];
  /** Per filter id, its held-out texts by kind. */
  texts: Record<string, Record<Kind, Text[]>>;
  reel: Text[];
  costliest: Text[];
  costliestShare: number;
};

export type Job = "delete" | "banner";
/** What each job pays for one spam let through and for one real text flagged. */
export const JOBS: Record<Job, { title: string; prompt: string; miss: number; flag: number }> = {
  delete: {
    title: "Delete on sight",
    prompt: "Flagged texts are deleted unseen. Losing one real text costs as much as 10 spam getting through.",
    miss: 1,
    flag: 10,
  },
  banner: {
    title: "A scam warning",
    prompt: "Flagged texts still arrive, under a \u201cpossible scam\u201d banner. A scam with no banner costs as much as 5 needless banners.",
    miss: 5,
    flag: 1,
  },
};

export const costOf = (c: Cut, job: Job, spam: number) => JOBS[job].miss * (spam - c.caught) + JOBS[job].flag * c.falseAlarms;
export const costRule = (job: Job) =>
  JOBS[job].miss === 1
    ? `cost = spam through + ${JOBS[job].flag} \u00d7 real flagged`
    : `cost = ${JOBS[job].miss} \u00d7 spam through + real flagged`;

/** Slots a texts round fills. The wrong ones split by how far wrong. */
export type Slot = "sureRight" | "unsureRight" | "unsureWrong" | "farWrong" | "nearWrong";
export const COMPOSITIONS: Slot[][] = [
  ["sureRight", "unsureRight", "unsureWrong"],
  ["unsureRight", "nearWrong", "farWrong"],
];

export function poolOf(data: LossData, model: string, slot: Slot): Text[] {
  const t = data.texts[model];
  if (slot === "farWrong") return t.unsureWrong.filter((x) => truthP(x) < 0.22);
  if (slot === "nearWrong") return t.unsureWrong.filter((x) => truthP(x) > 0.33);
  return t[slot];
}

/** A composition can be dealt for a filter when every slot has texts and its costliest slot always wins by 1.3 times. */
export function validComps(data: LossData, model: string): number[] {
  return COMPOSITIONS.flatMap((comp, i) => {
    const pools = comp.map((k) => poolOf(data, model, k));
    if (pools.some((p) => p.length === 0)) return [];
    const lo = pools.map((p) => Math.min(...p.map((x) => x.loss)));
    const hi = pools.map((p) => Math.max(...p.map((x) => x.loss)));
    const top = lo.indexOf(Math.max(...lo));
    return hi.every((h, k) => k === top || lo[top] > 1.3 * h) ? [i] : [];
  });
}

export type TextsRound = { kind: "texts"; model: string; comp: number; texts: Text[]; answer: number };
export type CutRound = { kind: "cut"; model: string; job: Job; options: Cut[]; answer: number };
export type Round = TextsRound | CutRound;

export const ROUND_SIZE = 4;
const POINTS = 100;

/** A filter's distinct cut-offs: where two give the same counts, only the looser. */
export function distinctCuts(m: Model): Cut[] {
  const out: Cut[] = [];
  for (const c of m.cuts)
    if (c.caught > 0 && !out.some((o) => o.caught === c.caught && o.falseAlarms === c.falseAlarms)) out.push(c);
  return out;
}

/** The cheapest cut-off of all for this filter and job. */
export function cheapest(data: LossData, m: Model, job: Job): Cut {
  return distinctCuts(m).reduce((a, c) => (costOf(c, job, data.split.testSpam) < costOf(a, job, data.split.testSpam) ? c : a));
}

const mostAccurate = (m: Model) => distinctCuts(m).reduce((a, c) => (c.accuracy > a.accuracy ? c : a));

/**
 * Every cut-off round: the cheapest cut-off for the job, the most accurate
 * one, and two more of the filter's distinct cut-offs, in order. A scam
 * warning round always offers a cut-off that flags no real text, so playing
 * safe is on the table to be refused.
 */
const built = new WeakMap<LossData, CutRound[]>();
export function cutRounds(data: LossData): CutRound[] {
  const hit = built.get(data);
  if (hit) return hit;
  const out: CutRound[] = [];
  for (const m of data.models)
    for (const job of Object.keys(JOBS) as Job[]) {
      const best = cheapest(data, m, job);
      const top = mostAccurate(m);
      if (top === best) continue;
      const rest = distinctCuts(m).filter((c) => c !== best && c !== top);
      for (let a = 0; a < rest.length; a++)
        for (let b = a + 1; b < rest.length; b++) {
          const options = [best, top, rest[a], rest[b]].sort((x, y) => x.cut - y.cut);
          if (job === "banner" && !options.some((o) => o.falseAlarms === 0)) continue;
          out.push({ kind: "cut", model: m.id, job, options, answer: options.indexOf(best) });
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
 * Two texts rounds on two different filters, no text twice; one cut-off
 * round per job on two other filters, the answer's row chosen evenly from
 * the rows that filter allows. Shuffled. 16 rolls.
 */
export function start(data: LossData, rolls: number[]): CostScene {
  const r = (i: number) => rolls[i] ?? 0;
  const textual = data.models.map((m) => m.id).filter((id) => validComps(data, id).length > 0);
  const shown = new Set<string>();
  let used = "";
  const texts: Round[] = [0, 1].map((j) => {
    /* Every other filter and composition that still has an unseen text for each slot. */
    const fits = textual
      .filter((id) => id !== used)
      .flatMap((model) => validComps(data, model).map((comp) => ({ model, comp })))
      .filter(({ model, comp }) => COMPOSITIONS[comp].every((k) => poolOf(data, model, k).some((x) => !shown.has(x.body))));
    const { model, comp } = take(fits, r(j));
    used = model;
    const picks = COMPOSITIONS[comp].map((k, i) => {
      const x = take(
        poolOf(data, model, k).filter((t) => !shown.has(t.body)),
        r(2 + 3 * j + i),
      );
      shown.add(x.body);
      return x;
    });
    const order = [0, 1, 2];
    for (let i = 2; i > 0; i--) {
      const s = Math.floor(r(8 + j) * (i + 1) * (i + 2)) % (i + 1);
      [order[i], order[s]] = [order[s], order[i]];
    }
    const dealt = order.map((i) => picks[i]);
    const losses = dealt.map((x) => x.loss);
    return { kind: "texts", model, comp, texts: dealt, answer: losses.indexOf(Math.max(...losses)) };
  });
  const pool = cutRounds(data);
  const dealCut = (job: Job, roll: number, not: string[]) => {
    const fit = pool.filter((c) => c.job === job && !not.includes(c.model));
    const ok = fit.length ? fit : pool.filter((c) => c.job === job);
    const ms = [...new Set(ok.map((c) => c.model))];
    const model = take(ms, roll);
    const mine = ok.filter((c) => c.model === model);
    const rows = [...new Set(mine.map((c) => c.answer))].sort();
    const row = take(rows, (roll * ms.length) % 1);
    return take(
      mine.filter((c) => c.answer === row),
      (roll * ms.length * rows.length) % 1,
    );
  };
  const del = dealCut("delete", r(10), []);
  const ban = dealCut("banner", r(11), [del.model]);
  const rounds = [...texts, del, ban];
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
  const { miss, flag } = JOBS[r.job];
  const times = (k: number, n: number) => (k === 1 ? `${n}` : `${k} \u00d7 ${n}`);
  const say = (c: Cut) =>
    `At ${cutLabel(c.cut)}: ${c.caught} of ${spam} caught, ${spam - c.caught} through, ${c.falseAlarms} real flagged. Cost ${times(miss, spam - c.caught)} + ${times(flag, c.falseAlarms)} = ${costOf(c, r.job, spam)}.`;
  const top = Math.max(...r.options.map((c) => c.accuracy));
  const acc =
    a.accuracy < top
      ? ` The most accurate row prices both mistakes the same; this job does not.`
      : ` Two rows tie on accuracy; only the job's prices separate them.`;
  if (i === r.answer)
    return { line: `The cheapest of all its cut-offs for this job: cost ${costOf(o, r.job, spam)}.`, detail: `${say(o)}${acc}` };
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
