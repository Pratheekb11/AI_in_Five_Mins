/**
 * The rules of Label Budget, as pure functions.
 *
 * Two kinds of round. A source round gives a real task and asks where its
 * labels would come from: people, the data itself, or nowhere (find groups).
 * A budget round names a number of labels you can pay for and asks which
 * approach makes fewer mistakes on 1,115 new texts, or whether it is too close
 * to call. The answer is the random tries' verdict. Every consequence quoted
 * is a measurement in labels.json.
 */

export type Approach = "scratch" | "pretrained";
export type Source = "people" | "itself" | "none";
export type Choice = Source | Call;
export type TaskId = "report" | "autocomplete" | "weather";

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
  /** Random tries (of ten) in which each approach made strictly fewer mistakes. */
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

/** A budget call: which approach makes fewer mistakes, or neither clearly. */
export type Call = Approach | "close";
export type SourceRound = { kind: "source"; task: TaskId; answer: Source };
export type BudgetRound = { kind: "budget"; row: CurveRow; answer: Call };
export type Round = SourceRound | BudgetRound;

export const ROUND_SIZE = 4;
const POINTS = 100;

export const SOURCE_ORDER: Source[] = ["people", "itself", "none"];
export const SOURCE: Record<Source, { label: string; detail: string; short: string }> = {
  people: { label: "People label it", detail: "a person gives the answer for each example", short: "people's labels" },
  itself: { label: "The data labels itself", detail: "hide part of it, ask for it back", short: "the data's own labels" },
  none: { label: "No labels: find groups", detail: "let it sort the examples on its own", short: "no labels, find groups" },
};

export const CALL_ORDER: Call[] = ["pretrained", "scratch", "close"];
export const CALL: Record<Call, { label: string; detail: string; short: string }> = {
  pretrained: { label: "Pretrained, your labels on top", detail: "already turns any text into numbers; a small model learns your labels", short: "pretrained" },
  scratch: { label: "Your labels alone", detail: "learns which words spam uses, from your labelled texts only", short: "your labels alone" },
  close: { label: "Too close to call", detail: "neither wins clearly: measure both on your data", short: "too close to call" },
};

const fmt = (n: number) => n.toLocaleString("en-GB");

/** The tasks, each with the answer and the prompt. Prompts never name a source. */
export const TASKS: Record<TaskId, { title: string; answer: Source; prompt: (d: LabelsData) => string }> = {
  report: {
    title: "The junk folder",
    answer: "people",
    prompt: () =>
      "Over two years, users of your messaging app moved 30,000 messages into their junk folders. You want new junk caught before anyone sees it.",
  },
  autocomplete: {
    title: "Finish the sentence",
    answer: "itself",
    prompt: () => "Your support team has sent 200,000 replies. You want to finish an agent's sentence while they type.",
  },
  weather: {
    title: "Thirty years of weather",
    answer: "none",
    prompt: (d) =>
      `You have ${d.weather.months} months of Oxford weather, each month's average high and hours of sun, and nothing else. You want to plan a café's staffing by the kind of month it is.`,
  },
};

export function answerOf(row: CurveRow): Approach {
  return row.meaningsMistakes < row.wordsMistakes ? "pretrained" : "scratch";
}

/**
 * The random tries' verdict on a budget. Clear means 9 or more of 10 tries
 * (or the one full-data try); too close means neither side won more than 7.
 * Anything between is not dealt: it is neither clear nor a coin flip.
 */
export function callOf(row: CurveRow): Call | null {
  const [p, w] = [row.meaningsWins, row.wordsWins];
  if (row.draws === 1) return answerOf(row);
  if (p >= Math.ceil(row.draws * 0.9)) return "pretrained";
  if (w >= Math.ceil(row.draws * 0.9)) return "scratch";
  if (Math.max(p, w) <= Math.floor(row.draws * 0.7)) return "close";
  return null;
}

export function budgetRounds(data: LabelsData): BudgetRound[] {
  return data.curve.flatMap((row) => {
    const answer = callOf(row);
    return answer ? [{ kind: "budget" as const, row, answer }] : [];
  });
}

export const answerId = (r: Round): Choice => r.answer;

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
 * Two of the three tasks and budget calls for two of the three answers, one
 * budget each, all four in a shuffled order. 8 rolls.
 */
export function start(data: LabelsData, rolls: number[]): LabelScene {
  const ids = Object.keys(TASKS) as TaskId[];
  const skipTask = Math.floor((rolls[0] ?? 0) * ids.length) % ids.length;
  const sources: Round[] = ids.filter((_, i) => i !== skipTask).map((task) => ({ kind: "source", task, answer: TASKS[task].answer }));
  const pool = budgetRounds(data);
  const skipCall = Math.floor((rolls[1] ?? 0) * CALL_ORDER.length) % CALL_ORDER.length;
  const budgets: Round[] = CALL_ORDER.filter((_, i) => i !== skipCall).map((c, i) =>
    take(
      pool.filter((r) => r.answer === c),
      rolls[2 + i] ?? 0,
    ),
  );
  const rounds = [...sources, ...budgets];
  for (let i = rounds.length - 1; i > 0; i--) {
    const j = Math.floor((rolls[4 + i] ?? 0) * (i + 1)) % (i + 1);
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
  const ok = choice === answerId(r);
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

/** Missed spam plus false alarms, with a false alarm weighted as `w` missed spam. */
const costOf = (d: LabelsData, caught: number, falseAlarms: number, w: number) => d.testSpam - caught + w * falseAlarms;

const TERM: Record<Source, string> = { people: "supervised", itself: "self-supervised", none: "unsupervised" };

function sourceVerdict(d: LabelsData, task: TaskId, c: Source): string {
  const two = d.groups["2"];
  const all = d.curve.at(-1)!;
  const [warm, cool] = d.weather.groups;
  const term = `That is ${TERM[TASKS[task].answer]} learning.`;
  switch (task) {
    case "report": {
      const fact = `Trained on ${fmt(d.split.train)} labelled texts, a filter caught ${all.wordsCaught} of ${d.testSpam} spam in ${fmt(d.split.test)} new ones, with ${all.wordsFalseAlarms} false alarms.`;
      const trap = "One catch: a message nobody moved is not proof it was fine.";
      if (c === "people") return `Every move to junk is a person's answer, collected for free. ${term} ${fact} ${trap}`;
      if (c === "none")
        return `Without labels, the texts split into two groups, ${two.spamShare[0]}% and ${two.spamShare[1]}% spam: junking the spammier makes ${two.topGroupMistakes} mistakes in ${fmt(d.split.test)} new texts, against ${d.testSpam} for junking nothing. Each move to junk is a person's answer. ${term} ${fact} ${trap}`;
      return `Hiding words teaches what text means, but no text says "I am junk". Each move to junk is a person's answer. ${term} ${fact} ${trap}`;
    }
    case "autocomplete": {
      const fact = `Chapter 1's model learned from the same kind of free label, one character at a time: every one of ${fmt(d.write.trainChars)} next characters of Alice in Wonderland. It went from as unsure as choosing among ${among(d.write.blind)} characters to about ${among(d.write.heldOut)}.`;
      if (c === "itself") return `The next word of every sent reply is an answer nobody had to write. ${term} ${fact}`;
      if (c === "people")
        return `Nobody needs to write answers: each sent reply already shows which word came next. Hide it, ask for it back. ${term} ${fact}`;
      return `Groups of replies sort the archive; they finish no sentences. The archive already holds every next word. ${term} ${fact}`;
    }
    case "weather": {
      const fact = `Asked for two groups, with no labels, it split ${d.weather.months} months into ${warm.months} warm ones (${warm.meanHigh}°C, ${warm.meanSun} hours of sun on average) and ${cool.months} cool ones (${cool.meanHigh}°C, ${cool.meanSun} hours). ${warm.aprToSep} of the ${warm.months} warm months fall April to September.`;
      if (c === "none") return `${fact} It found summer. ${term} A person still has to call it summer.`;
      if (c === "people") return `There is no answer to write down yet: what kinds exist is the question. ${term} ${fact}`;
      return `Hiding a month and guessing it back teaches forecasting, not what kinds there are. ${term} ${fact}`;
    }
  }
}

function budgetVerdict(d: LabelsData, r: BudgetRound, c: Call): string {
  const row = r.row;
  const tries = row.draws === 1 ? "one try each, as no labels are left to draw" : `pretrained won ${row.meaningsWins} of ${row.draws} tries`;
  const measured = `Pretrained ${row.meaningsMistakes} mistakes, yours ${row.wordsMistakes}; ${tries}.`;
  const why: Record<Call, string> = {
    pretrained: "Pretrained already knows how texts are written; that part is frozen (never changes) and your labels train a small model on top.",
    scratch: "Yours learns only words your labels show it: with few, most spam slips through; with all, it learns this task's own words.",
    close: "Here the winner changes from one random set of labels to the next.",
  };
  const miss: Record<Call, string> = {
    pretrained: "Its head start matters most when labels are few.",
    scratch: "Yours needs many labels before it knows spam's words.",
    close: row.draws === 1 ? `Not close: with every label, ${row.wordsMistakes} mistakes to ${row.meaningsMistakes}.` : "Not close: one side won nearly every try.",
  };
  const [p5, w5] = [costOf(d, row.meaningsCaught, row.meaningsFalseAlarms, 5), costOf(d, row.wordsCaught, row.wordsFalseAlarms, 5)];
  const weighted = p5 < w5 ? "pretrained" : "scratch";
  const alarms = `At the default 50% cut-off, pretrained raised ${row.meaningsFalseAlarms} false alarms, yours ${row.wordsFalseAlarms}.`;
  const score = weighted === "scratch" ? `yours ${w5}, pretrained ${p5}` : `pretrained ${p5}, yours ${w5}`;
  const cost =
    r.answer === "close"
      ? `${alarms} When it is close, cost decides: weigh a binned real text as five missed spam and it is ${score}.`
      : weighted !== r.answer
        ? `${alarms} Weigh a binned real text as five missed spam and the call flips: ${score}. With costs that lopsided, set the cut-off for the cost first (chapter 5).`
        : `${alarms} Weigh each as five missed spam and it still holds: ${score}.`;
  const lead = c === r.answer ? why[c] : `${miss[c]} ${why[r.answer]}`;
  return `${measured} ${lead} ${cost}`;
}

/** The explanation after a pick: what the pick would have done, in numbers. */
export function verdict(data: LabelsData, r: Round, choice: Choice): string {
  if (r.kind === "source") return sourceVerdict(data, r.task, choice as Source);
  return budgetVerdict(data, r, choice as Call);
}
