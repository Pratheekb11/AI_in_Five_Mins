/**
 * The rules of Label Budget, as pure functions.
 *
 * Two kinds of round. A source round gives a real task and asks where its
 * labels would come from: people, the data itself, or nowhere (find groups).
 * A plan round sets a target, at most so many mistakes on 1,115 new texts, and
 * offers four plans (an approach and a number of labels to pay for); the right
 * one meets the target with the fewest labels. Every consequence quoted is a
 * measurement in labels.json.
 */

export type Approach = "scratch" | "pretrained";
export type Source = "people" | "itself" | "none";
/** A source, or a plan's id such as "pretrained-100". */
export type Choice = Source | string;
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

export type Plan = {
  id: string;
  approach: Approach;
  labelled: number;
  mistakes: number;
  caught: number;
  falseAlarms: number;
  draws: number;
};
export type SourceRound = { kind: "source"; task: TaskId; answer: Source };
export type PlanRound = { kind: "plan"; target: number; plans: Plan[]; answer: Plan };
export type Round = SourceRound | PlanRound;

export const ROUND_SIZE = 4;
const POINTS = 100;
/** A plan meets a target only with 8% to spare, and misses it only by 8%: draws are noisy. */
export const MARGIN = 0.08;

export const SOURCE_ORDER: Source[] = ["people", "itself", "none"];
export const SOURCE: Record<Source, { label: string; detail: string }> = {
  people: { label: "People label it", detail: "a person gives the answer for each example" },
  itself: { label: "The data labels itself", detail: "hide part of it, ask for it back" },
  none: { label: "No labels: find groups", detail: "let it sort the examples on its own" },
};

export const APPROACH: Record<Approach, { label: string; detail: string }> = {
  scratch: { label: "Your labels alone", detail: "learns which words spam uses, from the labelled texts only" },
  pretrained: { label: "Pretrained", detail: "a model that already turns any text into numbers, with a small one trained on top" },
};

const fmt = (n: number) => n.toLocaleString("en-GB");

/** The tasks, each with the answer and the prompt. Prompts never name a source. */
export const TASKS: Record<TaskId, { title: string; answer: Source; prompt: (d: LabelsData) => string }> = {
  report: {
    title: "A Report spam button",
    answer: "people",
    prompt: () => "Your messaging app has a Report spam button, and people press it every day. You want a filter that catches spam before anyone has to.",
  },
  autocomplete: {
    title: "Autocomplete",
    answer: "itself",
    prompt: () => "Your support team has years of past replies. You want to suggest the next few words as they type a new one.",
  },
  weather: {
    title: "Kinds of weather",
    answer: "none",
    prompt: (d) =>
      `You have ${d.weather.months} months of Oxford weather: each month's average high and hours of sun. You want to find out what kinds of month there are.`,
  },
};

export function answerOf(row: CurveRow): Approach {
  return row.meaningsMistakes < row.wordsMistakes ? "pretrained" : "scratch";
}

const planOf = (row: CurveRow, approach: Approach): Plan => ({
  id: `${approach}-${row.labelled}`,
  approach,
  labelled: row.labelled,
  mistakes: approach === "scratch" ? row.wordsMistakes : row.meaningsMistakes,
  caught: approach === "scratch" ? row.wordsCaught : row.meaningsCaught,
  falseAlarms: approach === "scratch" ? row.wordsFalseAlarms : row.meaningsFalseAlarms,
  draws: row.draws,
});

/**
 * Every clear spending round, targets in steps of 5. The answer is the plan
 * with the fewest labels that meets the target with room to spare; every plan
 * with as few labels or fewer misses it with room. Offered with it: the other
 * approach at the same budget, the best plan that misses for less, and the
 * cheapest other plan that also meets it, for more (or a second miss).
 */
export function planRounds(data: LabelsData): PlanRound[] {
  const all = data.curve.flatMap((row) => [planOf(row, "pretrained"), planOf(row, "scratch")]);
  const out: PlanRound[] = [];
  const seen = new Set<string>();
  for (let target = 15; target <= 150; target += 5) {
    const meets = (p: Plan) => p.mistakes <= target * (1 - MARGIN);
    const misses = (p: Plan) => p.mistakes > target * (1 + MARGIN);
    const answer = all.filter(meets).sort((a, b) => a.labelled - b.labelled)[0];
    if (!answer) continue;
    if (!all.filter((p) => p !== answer && p.labelled <= answer.labelled).every(misses)) continue;
    const twin = all.find((p) => p.labelled === answer.labelled && p !== answer)!;
    const cheaper = all
      .filter((p) => p.labelled < answer.labelled)
      .sort((a, b) => a.mistakes - b.mistakes);
    const dearer = all
      .filter((p) => p.labelled > answer.labelled && meets(p))
      .sort((a, b) => a.labelled - b.labelled || a.mistakes - b.mistakes);
    const missDearer = all.filter((p) => p.labelled > answer.labelled && misses(p));
    const offers = [answer, twin, ...cheaper.slice(0, 1), ...dearer.slice(0, 1), ...cheaper.slice(1), ...missDearer];
    const plans = [...new Map(offers.map((p) => [p.id, p])).values()].slice(0, 4);
    if (plans.length < 4) continue;
    const key = plans.map((p) => p.id).sort().join();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: "plan", target, plans: [...plans].sort((a, b) => a.labelled - b.labelled || a.approach.localeCompare(b.approach)), answer });
  }
  return out;
}

export const answerId = (r: Round): Choice => (r.kind === "source" ? r.answer : r.answer.id);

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
 * Two of the three tasks, one spending round pretrained wins and one your own
 * labels win, all four in a shuffled order. 7 rolls.
 */
export function start(data: LabelsData, rolls: number[]): LabelScene {
  const ids = Object.keys(TASKS) as TaskId[];
  const skip = Math.floor((rolls[0] ?? 0) * ids.length) % ids.length;
  const sources: Round[] = ids.filter((_, i) => i !== skip).map((task) => ({ kind: "source", task, answer: TASKS[task].answer }));
  const pool = planRounds(data);
  const plans: Round[] = (["pretrained", "scratch"] as const).map((a, i) =>
    take(
      pool.filter((r) => r.answer.approach === a),
      rolls[1 + i] ?? 0,
    ),
  );
  const rounds = [...sources, ...plans];
  for (let i = rounds.length - 1; i > 0; i--) {
    const j = Math.floor((rolls[2 + i] ?? 0) * (i + 1)) % (i + 1);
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

export const planName = (p: Plan) => `${APPROACH[p.approach].label.toLowerCase()}, ${fmt(p.labelled)} labels`;

function sourceVerdict(d: LabelsData, task: TaskId, c: Source): string {
  const two = d.groups["2"];
  const all = d.curve.at(-1)!;
  const [warm, cool] = d.weather.groups;
  switch (task) {
    case "report": {
      const fact = `Trained on ${fmt(d.split.train)} labelled texts, a filter caught ${all.wordsCaught} of ${d.testSpam} spam in ${fmt(d.split.test)} new ones, with ${all.wordsFalseAlarms} false alarms.`;
      if (c === "people")
        return `Every press is a person's label, free: a by-product of using the app. ${fact} The spam in this chapter's own data was found the slow way: by hand, in people's complaints on a phone forum.`;
      if (c === "none")
        return `With no labels, the texts split into two groups, ${two.spamShare[0]}% and ${two.spamShare[1]}% spam. Junking the spammier group makes ${two.topGroupMistakes} mistakes on ${fmt(d.split.test)} new texts. You already have labels: the presses. ${fact}`;
      return `Hiding words teaches what text means, but no text says "I am spam". The presses already are labels, given by people. ${fact}`;
    }
    case "autocomplete": {
      const fact = `Chapter 1's model learned from exactly this kind of label, on Alice in Wonderland: every one of ${fmt(d.write.trainChars)} next characters. It went from as unsure as choosing among ${among(d.write.blind)} characters to about ${among(d.write.heldOut)}.`;
      if (c === "itself") return `The next word of every past reply is a label nobody had to write. ${fact}`;
      if (c === "people")
        return `Nobody needs to write the answers: each past reply already says which word came next. Hide it and ask for it back. ${fact}`;
      return `Groups of replies sort the archive; they suggest nothing. Suggesting is guessing what comes next, and the archive holds every answer. ${fact}`;
    }
    case "weather": {
      const fact = `Asked for two groups with no labels, it split ${d.weather.months} months into ${warm.months} warm ones (${warm.meanHigh}°C, ${warm.meanSun} hours of sun on average) and ${cool.months} cool ones (${cool.meanHigh}°C, ${cool.meanSun} hours). ${warm.aprToSep} of the ${warm.months} warm months fall April to September.`;
      if (c === "none") return `${fact} It found summer. A person still has to call it summer.`;
      if (c === "people") return `There is no answer to write down yet: finding the kinds is the question. ${fact}`;
      return `Hiding a month and guessing it back teaches forecasting, not what kinds there are. ${fact}`;
    }
  }
}

function planVerdict(d: LabelsData, r: PlanRound, c: string): string {
  const picked = r.plans.find((p) => p.id === c)!;
  const a = r.answer;
  const say = (p: Plan) => `${planName(p)}: ${p.mistakes} mistakes`;
  const Say = (p: Plan) => say(p).charAt(0).toUpperCase() + say(p).slice(1);
  const tail = `Pretrained starts knowing how texts are written, so it needs few labels; but it is frozen, and only your own labels in bulk get below about ${Math.min(...d.curve.map((x) => x.meaningsMistakes))} mistakes.`;
  const rest = r.plans
    .filter((p) => p !== a && p !== picked)
    .map(say)
    .join("; ");
  if (picked === a) return `${Say(a)}, under ${r.target} with the fewest labels. The others: ${rest}. ${tail}`;
  if (picked.mistakes > r.target) return `${Say(picked)}, over the target of ${r.target}. ${Say(a)} meets it. ${tail}`;
  return `${Say(picked)} meets the target, but pays for ${fmt(picked.labelled)} labels. ${Say(a)} meets it with ${fmt(a.labelled)}. ${tail}`;
}

/** The explanation after a pick: what the pick would have done, in numbers. */
export function verdict(data: LabelsData, r: Round, choice: Choice): string {
  if (r.kind === "source") return sourceVerdict(data, r.task, choice as Source);
  return planVerdict(data, r, choice);
}
