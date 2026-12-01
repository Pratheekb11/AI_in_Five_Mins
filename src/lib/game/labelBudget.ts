/**
 * The rules of Label Budget, as pure functions.
 *
 * One task, spam or not. Each budget round gives the player some number of
 * messages a person has labelled and asks which approach makes fewer mistakes
 * on 1,115 new messages: words learned from those labels alone, or word
 * meanings learned beforehand from text nobody labelled. The no-label round
 * asks whether grouping by meaning, with no labels at all, finds the spam.
 * Every answer is a measurement in labels.json.
 */

export type Approach = "scratch" | "pretrained";
export type YesNo = "yes" | "no";
export type Choice = Approach | YesNo;

export type CurveRow = {
  labelled: number;
  words: number;
  meanings: number;
  wordsCaught: number;
  meaningsCaught: number;
  wordsFalseAlarms: number;
  meaningsFalseAlarms: number;
  wordsMistakes: number;
  meaningsMistakes: number;
  draws: number;
};

export type Groups = {
  sizes: number[];
  spamShare: number[];
  heldOutAccuracy: number;
  mistakes: number;
  spamCaught: number;
  spamTotal: number;
};

export type LabelsData = {
  examples: { spam: { body: string }; ham: { body: string } };
  split: { train: number; test: number; seed: number };
  gloveCoverage: number;
  flagNothing: number;
  testSpam: number;
  curve: CurveRow[];
  groups: Record<"2" | "8", Groups>;
};

export type BudgetRound = { kind: "budget"; row: CurveRow; answer: Approach };
export type ClusterRound = { kind: "cluster"; answer: YesNo };
export type Round = BudgetRound | ClusterRound;

export const ROUND_SIZE = 4;
const POINTS = 100;

export const APPROACH: Record<Approach, { label: string; detail: string }> = {
  scratch: { label: "Learn from your labels", detail: "which words spam uses, from these messages only" },
  pretrained: { label: "Start pretrained", detail: "word meanings learned first from 6 billion unlabelled words" },
};

export function answerOf(row: CurveRow): Approach {
  return row.meaningsMistakes < row.wordsMistakes ? "pretrained" : "scratch";
}

/** Is one of the two no-label groups mostly spam? Read off the data. */
export function clusterAnswer(data: LabelsData): YesNo {
  return data.groups["2"].spamShare.some((s) => s > 50) ? "yes" : "no";
}

export type LabelScene = {
  rounds: Round[];
  at: number;
  picked: Choice | null;
  score: number;
  right: number;
  streak: number;
  missed: Round[];
  done: boolean;
};

export function newScene(): LabelScene {
  return { rounds: [], at: 0, picked: null, score: 0, right: 0, streak: 0, missed: [], done: false };
}

const take = <T,>(xs: T[], roll: number): T => xs[Math.min(xs.length - 1, Math.floor(roll * xs.length))];

/**
 * One budget from each side of the crossover, one more from anywhere, and the
 * no-label round, in a shuffled order. Needs 8 rolls.
 */
export function start(data: LabelsData, rolls: number[]): LabelScene {
  const rows = data.curve;
  const few = rows.filter((r) => answerOf(r) === "pretrained");
  const many = rows.filter((r) => answerOf(r) === "scratch");
  const a = take(few, rolls[0]);
  const b = take(many, rolls[1]);
  const c = take(
    rows.filter((r) => r !== a && r !== b),
    rolls[2],
  );
  const rounds: Round[] = [a, b, c].map((row) => ({ kind: "budget", row, answer: answerOf(row) }));
  rounds.push({ kind: "cluster", answer: clusterAnswer(data) });
  for (let i = rounds.length - 1; i > 0; i--) {
    const j = Math.floor((rolls[3 + i] ?? 0) * (i + 1)) % (i + 1);
    [rounds[i], rounds[j]] = [rounds[j], rounds[i]];
  }
  return { ...newScene(), rounds };
}

export function current(scene: LabelScene): Round | undefined {
  return scene.rounds[scene.at];
}

export function pick(scene: LabelScene, choice: Choice): LabelScene {
  const r = current(scene);
  if (!r || scene.done || scene.picked !== null) return scene;
  const ok = choice === r.answer;
  return {
    ...scene,
    picked: choice,
    score: scene.score + (ok ? POINTS : 0),
    right: scene.right + (ok ? 1 : 0),
    streak: ok ? scene.streak + 1 : 0,
    missed: ok ? scene.missed : [...scene.missed, r],
  };
}

export function next(scene: LabelScene): LabelScene {
  if (scene.picked === null) return scene;
  const at = scene.at + 1;
  if (at >= scene.rounds.length) return { ...scene, done: true };
  return { ...scene, at, picked: null };
}

/* ---------------------------------------------------------------- words -- */

const fmt = (n: number) => n.toLocaleString("en-GB");

/** The verdict after a pick, in measured numbers. */
export function verdict(data: LabelsData, r: Round, choice: Choice): string {
  const ok = choice === r.answer;
  const lead = ok ? "Right." : "Not this time.";
  if (r.kind === "cluster") {
    const [x, y] = data.groups["2"].spamShare.map((s) => `${Math.round(s)}%`);
    const eight = data.groups["8"];
    const top = Math.round(Math.max(...eight.spamShare));
    return `${lead} The two groups were ${x} and ${y} spam: they split on something else. Ask for eight groups and one is ${top}% spam, but only a person reading it can say which one, and that is a label.`;
  }
  const { row } = r;
  const n = fmt(row.labelled);
  const win = r.answer === "pretrained" ? "Starting pretrained" : "Learning from your labels";
  const counts = `${row.meaningsMistakes} mistakes pretrained, ${row.wordsMistakes} from your labels alone, out of ${fmt(data.split.test)} new messages`;
  if (r.answer === "pretrained")
    return `${lead} ${win} wins with ${n} labels: ${counts}. From ${n} messages alone it caught ${row.wordsCaught} of ${data.testSpam} spam; the pretrained meanings already knew which words go together.`;
  return `${lead} ${win} wins with ${n} labels: ${counts}. With this many, it learns this task's own words and beats general-purpose meanings.`;
}
