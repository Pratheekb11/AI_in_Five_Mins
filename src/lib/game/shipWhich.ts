/**
 * The rules of Ship Which, as pure functions.
 *
 * Two kinds of round, every number from loss.json. A run round shows two
 * checkpoints of one training run, held-out accuracy and held-out loss at
 * each, and asks what happened in between: still learning, or getting
 * overconfident. A ship round gives a job and two spam filters, and asks which
 * to ship. Every card shows accuracy, spam caught, real texts flagged and
 * loss; the skill is knowing which of them the job is about. Each game deals
 * one ship call where accuracy points the right way and one where it does
 * not, so neither trusting nor distrusting accuracy wins.
 */

export type Metrics = {
  accuracy: number;
  loss: number;
  caught: number;
  falseAlarms: number;
  missed: number;
  deleted: number;
  deletedReal: number;
  sureWrong: number;
};
export type Model = Metrics & { id: string; family: string; label: string };
export type RunPoint = { passes: number; train: { accuracy: number; loss: number }; test: Metrics };
export type RunId = "plain" | "balanced";
export type LossData = {
  split: { train: number; test: number; testSpam: number; seed: number };
  flagNothing: Metrics;
  checkpoints: number[];
  /** Three held-out texts and their spam probability at every checkpoint (plain run). */
  examples: { role: "sure" | "ham" | "missed"; body: string; spam: boolean; p: number[] }[];
  runs: Record<RunId, RunPoint[]>;
  models: Model[];
};

export type Reading = "learning" | "overconfident" | "stuck";
export type Side = "a" | "b";
export type Choice = Reading | Side;
export type Job = "delete" | "review" | "scores";

export type RunRound = { kind: "run"; run: RunId; from: RunPoint; to: RunPoint; answer: Exclude<Reading, "stuck"> };
export type ShipRound = { kind: "ship"; job: Job; a: Model; b: Model; answer: Side };
export type Round = RunRound | ShipRound;

export const ROUND_SIZE = 4;
const POINTS = 100;

export const READINGS: Record<Reading, { label: string; detail: string }> = {
  stuck: { label: "Stuck: stop here", detail: "nothing is changing any more" },
  learning: { label: "Still learning", detail: "keep training" },
  overconfident: { label: "Getting overconfident", detail: "go back to the earlier checkpoint" },
};
export const READING_ORDER: Reading[] = ["stuck", "learning", "overconfident"];

export const JOBS: Record<Job, { title: string; prompt: string }> = {
  delete: {
    title: "Delete on sight",
    prompt: "Whatever this filter calls spam is deleted. Nobody ever sees it.",
  },
  review: {
    title: "A review queue",
    prompt: "Whatever this filter calls spam goes to a folder a person checks each morning. Spam it misses lands in the inbox.",
  },
  scores: {
    title: "Show how sure",
    prompt: "Your app shows each text's spam score (\"93% likely spam\"), and the team will pick the cut-off later.",
  },
};

/* Rules for a pair, each on held-out numbers. */
const FLAT = 0.1; // accuracy points
const LOSS_MOVE = 0.02; // relative change in loss that counts as a move
const LATE = 100; // ignore the first passes, where everything improves at once

/** Every pair of checkpoints that reads one way only, on held-out data. */
export function runPairs(data: LossData): RunRound[] {
  const out: RunRound[] = [];
  for (const run of Object.keys(data.runs) as RunId[]) {
    const pts = data.runs[run].filter((p) => p.passes >= LATE);
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) {
        const [from, to] = [pts[i], pts[j]];
        /* Never across a turn: loss must move one way at every checkpoint between. */
        const steps = pts.slice(i + 1, j + 1).map((p, k) => p.test.loss - pts[i + k].test.loss);
        const oneWay = steps.every((d) => d < 0) || steps.every((d) => d > 0);
        if (!oneWay) continue;
        const dAcc = to.test.accuracy - from.test.accuracy;
        const dLoss = (to.test.loss - from.test.loss) / from.test.loss;
        if (Math.abs(dAcc) <= FLAT && dLoss <= -LOSS_MOVE) out.push({ kind: "run", run, from, to, answer: "learning" });
        else if (dAcc >= -FLAT && dLoss >= LOSS_MOVE && to.test.sureWrong > from.test.sureWrong) out.push({ kind: "run", run, from, to, answer: "overconfident" });
      }
  }
  return out;
}

/** Pairs for a job: the right filter wins clearly on the job's own number, within 2 accuracy points. */
export function shipPairs(data: LossData, job: Job): { right: Model; other: Model }[] {
  const out: { right: Model; other: Model }[] = [];
  for (const right of data.models)
    for (const other of data.models) {
      if (right === other || Math.abs(other.accuracy - right.accuracy) > 2) continue;
      const ok =
        job === "delete"
          ? other.falseAlarms - right.falseAlarms >= 2
          : job === "review"
            ? right.caught - other.caught >= 5
            : right.loss <= other.loss * 0.9;
      if (ok) out.push({ right, other });
    }
  return out;
}

/** Does accuracy point at the right filter? */
export const accuracyAgrees = (p: { right: Model; other: Model }) => p.right.accuracy > p.other.accuracy;

export type ShipScene = {
  rounds: Round[];
  at: number;
  picked: Choice | null;
  score: number;
  right: number;
  streak: number;
  done: boolean;
};

export function newScene(): ShipScene {
  return { rounds: [], at: 0, picked: null, score: 0, right: 0, streak: 0, done: false };
}

const take = <T,>(xs: T[], roll: number): T => xs[Math.min(xs.length - 1, Math.floor(roll * xs.length))];

/** One run of each reading, two ship calls for different jobs (accuracy right in one, wrong in the other), shuffled. Needs 9 rolls. */
export function start(data: LossData, rolls: number[]): ShipScene {
  const pairs = runPairs(data);
  const runs: Round[] = (["learning", "overconfident"] as const).map((a, i) =>
    take(
      pairs.filter((p) => p.answer === a),
      rolls[i] ?? 0,
    ),
  );
  const jobs = Object.keys(JOBS) as Job[];
  const skip = Math.floor((rolls[2] ?? 0) * jobs.length) % jobs.length;
  const agreeFirst = (rolls[8] ?? 0) < 0.5;
  const ships: Round[] = jobs
    .filter((_, i) => i !== skip)
    .map((job, i) => {
      const agree = (i === 0) === agreeFirst;
      const pool = shipPairs(data, job).filter((p) => accuracyAgrees(p) === agree);
      const { right, other } = take(pool, rolls[3 + i] ?? 0);
      const rightFirst = (rolls[5 + i] ?? 0) < 0.5;
      return rightFirst
        ? { kind: "ship", job, a: right, b: other, answer: "a" }
        : { kind: "ship", job, a: other, b: right, answer: "b" };
    });
  const rounds = [...runs, ...ships];
  for (let i = rounds.length - 1; i > 0; i--) {
    const j = Math.floor((rolls[6 + i] ?? 0) * (i + 1)) % (i + 1);
    [rounds[i], rounds[j]] = [rounds[j], rounds[i]];
  }
  return { ...newScene(), rounds };
}

export function current(scene: ShipScene): Round | undefined {
  return scene.rounds[scene.at];
}

export function pick(scene: ShipScene, choice: Choice): ShipScene {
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

export function next(scene: ShipScene): ShipScene {
  if (scene.picked === null) return scene;
  const at = scene.at + 1;
  if (at >= scene.rounds.length) return { ...scene, done: true };
  return { ...scene, at, picked: null };
}

/* ---------------------------------------------------------------- words -- */

const fmt = (n: number) => n.toLocaleString("en-GB");
const pct = (n: number) => `${n.toFixed(2)}%`;

function runVerdict(r: RunRound, c: Reading): string {
  const { from, to } = r;
  const nums = `Held-out accuracy ${pct(from.test.accuracy)} to ${pct(to.test.accuracy)}; held-out loss ${from.test.loss.toFixed(4)} to ${to.test.loss.toFixed(4)}.`;
  if (r.answer === "learning") {
    const why = `Accuracy only counts which side of 50% each text lands on, so it cannot see a filter growing surer of answers it already had right. Loss can: it fell ${Math.round(((from.test.loss - to.test.loss) / from.test.loss) * 100)}%.`;
    if (c === "learning") return `${nums} ${why}`;
    if (c === "stuck") return `Accuracy looks stuck, and is not the whole story. ${nums} ${why}`;
    return `Overconfidence shows as loss going up; here it went down. ${nums} ${why}`;
  }
  const why = `Loss rose because the filter grew surer of everything, its mistakes included: it was over 99% sure of ${to.test.sureWrong} wrong answers at ${fmt(to.passes)} passes, against ${from.test.sureWrong} at ${fmt(from.passes)}. Loss charges a confident mistake far more than an unsure one.`;
  if (c === "overconfident") return `${nums} ${why}`;
  if (c === "learning")
    return to.test.accuracy > from.test.accuracy
      ? `Accuracy went up, and that is what makes this one tempting. ${nums} ${why}`
      : `Learning would bring held-out loss down; it went up. ${nums} ${why}`;
  return `Something is changing: held-out loss went up. ${nums} ${why}`;
}

function shipVerdict(d: LossData, r: ShipRound, c: Side): string {
  const right = r[r.answer];
  const other = r[r.answer === "a" ? "b" : "a"];
  const name = (m: Model) => (m === r.a ? "A" : "B");
  const acc = `A scores ${pct(r.a.accuracy)}, B ${pct(r.b.accuracy)}`;
  const lead =
    c === r.answer
      ? ""
      : other.accuracy > right.accuracy
        ? `${name(other)} is the more accurate, and for this job that is the wrong number. `
        : `This time accuracy and the job's own number agree. `;
  if (r.job === "delete")
    return `${lead}${acc}, but ${name(other)} would delete ${other.falseAlarms} real texts from the ${fmt(d.split.test)}, and ${name(right)} ${right.falseAlarms}. When a mistake cannot be undone, count that mistake: false alarms.`;
  if (r.job === "review")
    return `${lead}${acc}, but ${name(right)} sends ${right.caught} of the ${d.split.testSpam} spam to the queue, and ${name(other)} ${other.caught}. A person catches its ${right.falseAlarms} false alarms each morning; missed spam reaches the inbox. Count what costs you: misses.`;
  const sure =
    other.sureWrong > right.sureWrong
      ? ` ${name(other)} was over 99% sure of ${other.sureWrong} of its mistakes, ${name(right)} of ${right.sureWrong}.`
      : "";
  return `${lead}${acc}. Their losses are ${r.a.loss.toFixed(4)} and ${r.b.loss.toFixed(4)}: loss charges every text for the probability it put on the wrong answer, so the lower one has the more honest scores.${sure} When the score itself is used, judge the score: loss.`;
}

export function verdict(data: LossData, r: Round, choice: Choice): string {
  return r.kind === "run" ? runVerdict(r, choice as Reading) : shipVerdict(data, r, choice as Side);
}
