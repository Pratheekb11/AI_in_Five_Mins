/**
 * The rules of Label Budget, as pure functions.
 *
 * Two kinds of round. A source round gives a real task and asks where its
 * labels would come from: people, the data itself, or nowhere (find groups).
 * A budget round gives a number of spam labels and asks which approach makes
 * fewer mistakes on 1,115 new messages: a model of your own words, or a frozen
 * pretrained encoder with a small classifier on top. Every consequence quoted
 * is a measurement in labels.json.
 */

export type Approach = "scratch" | "pretrained";
export type Source = "people" | "itself" | "none";
export type Choice = Approach | Source;
export type TaskId = "spam" | "alice" | "weather" | "words";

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
  /** Draws (of ten) in which each approach made strictly fewer mistakes. */
  wordsWins: number;
  meaningsWins: number;
  draws: number;
};

export type Groups = {
  sizes: number[];
  /** Spam among the training messages in each group, and in all. */
  spamCounts: number[];
  trainSpam: number;
  spamShare: number[];
  /** Mistakes on held-out messages if the spammiest group is called spam. */
  topGroupMistakes: number;
  mistakes: number;
  spamCaught: number;
  spamTotal: number;
};

export type LabelsData = {
  write: { trainChars: number; blind: number; heldOut: number; steps: number };
  examples: { spam: { body: string }; ham: { body: string } };
  split: { train: number; test: number; seed: number };
  gloveCoverage: number;
  flagNothing: number;
  testSpam: number;
  curve: CurveRow[];
  groups: Record<"2" | "8", Groups>;
  probe: { word: string; vocab: number; neighbours: { word: string; cosine: number }[] };
  weather: { months: number; groups: { months: number; meanHigh: number; meanSun: number; aprToSep: number }[] };
};

export type SourceRound = { kind: "source"; task: TaskId; answer: Source };
export type BudgetRound = { kind: "budget"; row: CurveRow; answer: Approach };
export type Round = SourceRound | BudgetRound;

export const ROUND_SIZE = 5;
const POINTS = 100;

export const SOURCE_ORDER: Source[] = ["people", "itself", "none"];
export const SOURCE: Record<Source, { label: string; detail: string }> = {
  people: { label: "People label it", detail: "someone writes the answer for each example" },
  itself: { label: "The data labels itself", detail: "hide part of it, ask for it back" },
  none: { label: "No labels: find groups", detail: "let it sort the examples on its own" },
};

export const APPROACH: Record<Approach, { label: string; detail: string }> = {
  scratch: { label: "Learn from your labels", detail: "which words spam uses, from these texts only" },
  pretrained: { label: "Start pretrained", detail: "a frozen text encoder, trained first on text nobody labelled spam" },
};

const fmt = (n: number) => n.toLocaleString("en-GB");

/** The tasks, each with the answer and the prompt. Prompts never name a source. */
export const TASKS: Record<TaskId, { title: string; answer: Source; prompt: (d: LabelsData) => string }> = {
  spam: {
    title: "A junk folder",
    answer: "people",
    prompt: (d) => `Your phone holds ${fmt(d.split.train)} texts. You want new spam sent to junk on its own.`,
  },
  alice: {
    title: "Write like Carroll",
    answer: "itself",
    prompt: (d) =>
      `You have Alice in Wonderland, ${fmt(d.write.trainChars)} characters of it. You want a program that writes new lines in its style.`,
  },
  weather: {
    title: "Kinds of weather",
    answer: "none",
    prompt: (d) =>
      `You have ${d.weather.months} months of Oxford weather: each month's average high and hours of sun. You want to find out what kinds of month there are.`,
  },
  words: {
    title: "Words used alike",
    answer: "itself",
    prompt: (d) =>
      `You want a program to know which of ${fmt(d.probe.vocab)} English words are used alike, so that "${d.probe.word}" sits near "${d.probe.neighbours[0].word}".`,
  },
};

export function answerOf(row: CurveRow): Approach {
  return row.meaningsMistakes < row.wordsMistakes ? "pretrained" : "scratch";
}

/** A budget is dealt only if the winner won at least 9 draws in 10. */
export function decisive(row: CurveRow): boolean {
  const wins = answerOf(row) === "pretrained" ? row.meaningsWins : row.wordsWins;
  return wins >= Math.ceil(row.draws * 0.9);
}

export type LabelScene = {
  rounds: Round[];
  at: number;
  picked: Choice | null;
  score: number;
  right: number;
  streak: number;
  done: boolean;
};

export function newScene(): LabelScene {
  return { rounds: [], at: 0, picked: null, score: 0, right: 0, streak: 0, done: false };
}

const take = <T,>(xs: T[], roll: number): T => xs[Math.min(xs.length - 1, Math.floor(roll * xs.length))];

/**
 * Three of the four tasks in a shuffled order, then a budget the pretrained
 * encoder clearly wins, then one your own model clearly wins. Small before
 * large, so the second budget overturns what the first one taught. 5 rolls.
 */
export function start(data: LabelsData, rolls: number[]): LabelScene {
  const ids = Object.keys(TASKS) as TaskId[];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor((rolls[i - 1] ?? 0) * (i + 1)) % (i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const sources: Round[] = ids.slice(0, 3).map((task) => ({ kind: "source", task, answer: TASKS[task].answer }));
  const sure = data.curve.filter(decisive);
  const small = take(sure.filter((r) => answerOf(r) === "pretrained"), rolls[3] ?? 0);
  const large = take(sure.filter((r) => answerOf(r) === "scratch"), rolls[4] ?? 0);
  const budgets: Round[] = [small, large].map((row) => ({ kind: "budget", row, answer: answerOf(row) }));
  return { ...newScene(), rounds: [...sources, ...budgets] };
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
  };
}

export function next(scene: LabelScene): LabelScene {
  if (scene.picked === null) return scene;
  const at = scene.at + 1;
  if (at >= scene.rounds.length) return { ...scene, done: true };
  return { ...scene, at, picked: null };
}

/* ---------------------------------------------------------------- words -- */

/** Cross-entropy in nats as "as unsure as choosing among N". */
const among = (nats: number) => {
  const n = Math.exp(nats);
  return n >= 10 ? String(Math.round(n)) : n.toFixed(1);
};

function sourceVerdict(d: LabelsData, task: TaskId, c: Source): string {
  const two = d.groups["2"];
  const all = d.curve.at(-1)!;
  const [warm, cool] = d.weather.groups;
  switch (task) {
    case "spam": {
      const fact = `With every one of the ${fmt(d.split.train)} labelled by people, a model caught ${all.wordsCaught} of ${d.testSpam} spam in ${fmt(d.split.test)} new texts, with ${all.wordsFalseAlarms} false alarms.`;
      if (c === "people") return `Only a person knows which texts you call junk. ${fact}`;
      if (c === "none")
        return `With no labels, it split the texts into two groups, ${Math.round(two.spamShare[0])}% and ${Math.round(two.spamShare[1])}% spam. Junk the spammier group and you make ${two.topGroupMistakes} mistakes on ${fmt(d.split.test)} new texts, more than junking nothing (${d.testSpam}). It found a split, not yours.`;
      return `Hiding words teaches what words mean, but no text says "I am spam". That free learning helps, as the budget rounds show; the answer itself still comes from people. ${fact}`;
    }
    case "alice": {
      const fact = `Chapter 1's model learned from exactly those labels and went from as unsure as choosing among ${among(d.write.blind)} characters to about ${among(d.write.heldOut)}.`;
      if (c === "itself") return `Every next character of the book is a label nobody wrote: ${fmt(d.write.trainChars)} of them. ${fact}`;
      if (c === "people")
        return `A person would have to write the right next character ${fmt(d.write.trainChars)} times, and the book already has. Hide each next character and ask for it back. ${fact}`;
      return `Groups of sentences sort the book; they write nothing. Writing is guessing what comes next, and the book holds every answer. ${fact}`;
    }
    case "weather": {
      const fact = `Asked for two groups with no labels, it split ${d.weather.months} months into ${warm.months} warm ones (${warm.meanHigh}°C, ${warm.meanSun} hours of sun on average) and ${cool.months} cool ones (${cool.meanHigh}°C, ${cool.meanSun} hours). ${warm.aprToSep} of the ${warm.months} warm months fall April to September.`;
      if (c === "none") return `${fact} It found summer. A person still has to call it summer.`;
      if (c === "people")
        return `There is no answer to write down yet: finding the kinds is the question. ${fact}`;
      return `Hiding a month and guessing it back teaches forecasting, not what kinds there are. ${fact}`;
    }
    case "words": {
      const near = d.probe.neighbours.map((n) => n.word).join(", ");
      const fact = `GloVe learned from how often words appear near each other in 6 billion words of text, with no labels. Its nearest words to "${d.probe.word}": ${near}. Measured, oddities included.`;
      const pairs = Math.round((d.probe.vocab * (d.probe.vocab - 1)) / 2 / 1e9);
      if (c === "itself") return `The text shows which words keep company. ${fact}`;
      if (c === "people")
        return `People would have to rate about ${pairs} billion pairs of words. The text already shows which words keep company. ${fact}`;
      return `To group words, it first needs numbers for each word, and those numbers are what you are trying to make. They come from the text itself. ${fact}`;
    }
  }
}

function budgetVerdict(d: LabelsData, row: CurveRow, c: Approach, answer: Approach): string {
  const n = fmt(row.labelled);
  const wins = answer === "pretrained" ? row.meaningsWins : row.wordsWins;
  const who = answer === "pretrained" ? "Pretrained" : "Yours";
  const won = row.draws > 1 ? ` ${who} won ${wins} of ${row.draws} draws of ${n} labels.` : " One run, every label used.";
  const counts = `Starting pretrained made ${row.meaningsMistakes} mistakes on ${fmt(d.split.test)} new texts; your labels alone made ${row.wordsMistakes}.${won}`;
  if (answer === "pretrained") {
    const why = `From ${n} texts alone a model meets too few words: it caught ${row.wordsCaught} of ${d.testSpam} spam. The encoder arrived knowing how texts are written and caught ${row.meaningsCaught}.`;
    return c === "pretrained" ? `${counts} ${why}` : `${n} texts is too few to learn words from. ${counts} ${why}`;
  }
  const why = `The encoder's numbers were fixed before it saw a single text; with ${n} labels, your own model learns this inbox's tells (${row.wordsFalseAlarms} false alarms against ${row.meaningsFalseAlarms}). Fine-tuning the encoder itself was not measured here.`;
  return c === "scratch" ? `${counts} ${why}` : `Pretrained helps most when labels are few. ${counts} ${why}`;
}

/** The explanation after a pick: what the pick would have done, in numbers. */
export function verdict(data: LabelsData, r: Round, choice: Choice): string {
  if (r.kind === "source") return sourceVerdict(data, r.task, choice as Source);
  return budgetVerdict(data, r.row, choice as Approach, r.answer);
}
