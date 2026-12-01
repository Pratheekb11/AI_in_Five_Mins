/**
 * Cost of Sure (AI engineer, chapter 5): loss, accuracy, and the gap between
 * them. Two kinds of round, both on the same 1,115 held-back texts.
 *
 * A texts round shows three real texts, each with the word filter's spam
 * probability and its true label, and asks which one costs the most loss.
 * Loss charges minus the log of the probability put on the truth, so a sure
 * wrong answer costs far more than an unsure one, and accuracy cannot tell
 * them apart.
 *
 * A cut-off round shows one filter at four cut-offs (flag a text when it is
 * more than so sure it is spam) and a job with a rule about real texts, and
 * asks which cut-off to ship: the loosest that keeps the rule, since it
 * catches the most spam. The most accurate cut-off is often not it.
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
export type LossData = {
  split: { train: number; test: number; testSpam: number };
  passes: number;
  flagNothing: { accuracy: number; loss: number };
  models: Model[];
  texts: Record<Kind, Text[]>;
  reel: Text[];
  costliest: Text[];
  costliestShare: number;
};

export type Job = "delete" | "folder";
export const JOBS: Record<Job, { title: string; prompt: string; limit: number; rule: string }> = {
  delete: {
    title: "Delete on sight",
    prompt: "Flagged texts are deleted before anyone sees them, so no real text may be flagged. Catch as much spam as that allows.",
    limit: 0,
    rule: "no real text flagged",
  },
  folder: {
    title: "A junk folder",
    prompt: "Flagged texts go to a junk folder people skim once a week. It can hold up to 10 real texts before they stop trusting it. Catch as much spam as that allows.",
    limit: 10,
    rule: "at most 10 real texts flagged",
  },
};

/** Which three kinds of text a texts round shows. Each has one clear costliest. */
export const COMPOSITIONS: Kind[][] = [
  ["sureRight", "unsureWrong", "sureWrong"],
  ["sureRight", "unsureRight", "unsureWrong"],
  ["unsureRight", "unsureWrong", "sureWrong"],
  ["sureRight", "unsureRight", "sureWrong"],
];

export type TextsRound = { kind: "texts"; comp: number; texts: Text[]; answer: number };
export type CutRound = { kind: "cut"; model: string; job: Job; options: Cut[]; answer: number };
export type Round = TextsRound | CutRound;

export const ROUND_SIZE = 4;
const POINTS = 100;

export const truthP = (x: Text) => (x.spam ? x.p : 1 - x.p);

/**
 * Every clear cut-off round. The answer is the loosest cut-off that keeps the
 * job's rule. Offered with it: one or two looser ones that break the rule and
 * stricter ones that catch less spam, four in all, in order. Each filter and
 * job gives one round per way of splitting looser and stricter offers.
 */
export function cutRounds(data: LossData): CutRound[] {
  const out: CutRound[] = [];
  for (const m of data.models)
    for (const job of Object.keys(JOBS) as Job[]) {
      const limit = JOBS[job].limit;
      const a = m.cuts.findIndex((c) => c.falseAlarms <= limit);
      if (a < 0 || m.cuts[a].caught === 0) continue;
      const looser = m.cuts.slice(0, a).filter((c) => c.falseAlarms > limit);
      const stricter = m.cuts.slice(a + 1).filter((c) => c.caught < m.cuts[a].caught && c.caught > 0);
      /* At least one looser offer, so the table always has a rule to read. */
      for (let nLoose = 1; nLoose <= 2; nLoose++) {
        const nStrict = 3 - nLoose;
        if (looser.length < nLoose || stricter.length < nStrict) continue;
        const loose = looser.slice(looser.length - nLoose);
        /* The nearest stricter cut-off, then ones spread across the rest. */
        const strict = Array.from({ length: nStrict }, (_, i) =>
          stricter[Math.round((i * (stricter.length - 1)) / Math.max(1, nStrict - 1))],
        );
        if (new Set(strict).size < nStrict) continue;
        out.push({ kind: "cut", model: m.id, job, options: [...loose, m.cuts[a], ...strict], answer: nLoose });
      }
    }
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

/** Two text rounds of different compositions, two cut-off rounds (one per job, different filters), shuffled. 12 rolls. */
export function start(data: LossData, rolls: number[]): CostScene {
  const r = (i: number) => rolls[i] ?? 0;
  const first = Math.floor(r(0) * COMPOSITIONS.length) % COMPOSITIONS.length;
  const second = (first + 1 + (Math.floor(r(1) * (COMPOSITIONS.length - 1)) % (COMPOSITIONS.length - 1))) % COMPOSITIONS.length;
  const texts: Round[] = [first, second].map((comp, j) => {
    const picks = COMPOSITIONS[comp].map((k, i) => take(data.texts[k], r(2 + 3 * j + i)));
    const order = [0, 1, 2];
    for (let i = 2; i > 0; i--) {
      const s = Math.floor(r(8 + j) * (i + 1) * (i + 2)) % (i + 1);
      [order[i], order[s]] = [order[s], order[i]];
    }
    const shown = order.map((i) => picks[i]);
    const losses = shown.map((x) => x.loss);
    return { kind: "texts", comp, texts: shown, answer: losses.indexOf(Math.max(...losses)) };
  });
  const pool = cutRounds(data);
  const del = take(
    pool.filter((c) => c.job === "delete"),
    r(10),
  );
  const fold = take(
    pool.filter((c) => c.job === "folder" && c.model !== del.model),
    r(11),
  );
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

const pct = (p: number) => {
  const v = p * 100;
  return v >= 99.95 || v < 0.05 ? `${v.toFixed(2)}%` : `${v.toFixed(1)}%`;
};
export const cutLabel = (c: number) => `${+(c * 100).toFixed(1)}%`;

function textsVerdict(d: LossData, r: TextsRound, i: number): string {
  const x = r.texts[i];
  const a = r.texts[r.answer];
  const side = (t: Text) => (truthP(t) > 0.5 ? "right" : "wrong");
  const charge = (t: Text) => `${pct(truthP(t))} on the truth, so loss charges ${t.loss.toFixed(2)}`;
  const costly = d.costliest.some((c) => c.body === a.body)
    ? ` It is one of the five texts that carry ${Math.round(d.costliestShare * 100)}% of all the loss on ${d.split.test.toLocaleString("en-GB")} texts${a.joke ? ", and it reads like a joke between friends that the collection labels spam: when loss jumps, read the costliest texts first, because some labels are wrong" : ""}.`
    : "";
  if (i === r.answer) {
    const others = r.texts.filter((t) => t !== x).map((t) => t.loss.toFixed(2)).join(" and ");
    return `It put ${charge(x)}, against ${others} for the other two. Sure and wrong costs the most.${costly}`;
  }
  if (side(x) === "wrong")
    return `Both are on the wrong side, so accuracy counts them the same. Loss does not: this one put ${charge(x)}; the costliest put ${charge(a)}. Unsure and wrong costs little; sure and wrong costs a lot.${costly}`;
  if (truthP(x) > 0.99)
    return `A bar near the edge is only expensive on the wrong side. This one is right and sure: ${charge(x)}, almost nothing. The costliest put ${charge(a)}.${costly}`;
  return `Right side, though unsure: ${charge(x)}, a small cost. The costliest put ${charge(a)}.${costly}`;
}

function cutVerdict(d: LossData, r: CutRound, i: number): string {
  const o = r.options[i];
  const a = r.options[r.answer];
  const spam = d.split.testSpam;
  const say = (c: Cut) => `At ${cutLabel(c.cut)}: ${c.caught} of ${spam} spam caught, ${c.falseAlarms} real flagged, accuracy ${c.accuracy.toFixed(2)}%.`;
  const best = r.options.reduce((b, c) => (c.accuracy > b.accuracy ? c : b));
  const accNote =
    best !== a ? ` The most accurate offer was ${cutLabel(best.cut)}: accuracy counts a flagged real text the same as a missed spam, and this job does not.` : "";
  if (i === r.answer) return `${say(o)} The loosest cut-off that keeps the rule (${JOBS[r.job].rule}).${accNote}`;
  if (o.cut < a.cut) return `${say(o)} That breaks the rule (${JOBS[r.job].rule}). ${say(a)}${accNote}`;
  return `${say(o)} It keeps the rule but lets ${a.caught - o.caught} more spam through than ${cutLabel(a.cut)}. ${say(a)}${accNote}`;
}

/** The explanation after a pick: what the pick measured, and why the answer wins. */
export function verdict(data: LossData, r: Round, choice: number): string {
  return r.kind === "texts" ? textsVerdict(data, r, choice) : cutVerdict(data, r, choice);
}
