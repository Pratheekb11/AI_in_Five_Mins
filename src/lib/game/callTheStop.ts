/**
 * The rules of Call the Stop, as pure functions.
 *
 * Missions 1 and 2 read validation.json's runs (data/scripts/build-validation.mjs):
 * chapter 1's character model trained on a slice of Alice, checked every 100
 * steps on its own slice (practice) and on a block of the book it never
 * trains on (held back). Mission 3 reads the same file's leak study: the real
 * SMS test set split into texts that also sit in the training set word for
 * word, and texts that do not.
 */

/** [step, practice loss, held-back loss, test loss], in nats, every 100 steps. */
export type Point = [number, number, number, number];
export type Run = { id: string; seed: number; trainChars: number; curve: Point[] };
export type Score = { texts: number; spam: number; accuracy: number; caught: number; falseAlarms: number };
export type Part = "all" | "copies" | "fresh";
export type StopData = {
  corpus: { title: string; chars: number; train: number; validation: number; test: number };
  model: { steps: number; every: number; evalPositions: number };
  runs: Run[];
  leak: { texts: number; copies: number; test: number; testSpam: number; lookup: Record<Part, Score>; bayes: Record<Part, Score> };
};

/** Within this share of a run's best chance counts as its best. */
export const SLACK = 0.03;
/** The run mission 1 plays, and the slices mission 2 offers (all seed 1). */
export const STOP_RUN = "c3000-s1";
export const SEED = 1;
export const PARTS: Part[] = ["all", "copies", "fresh"];

export type MissionId = "stop" | "more" | "leak";

export type Mission = { id: MissionId; goal: string; rule: string; knob: string; start: number };

export const MISSIONS: Mission[] = [
  {
    id: "stop",
    goal: "Stop training when it is best on pages it never practised on.",
    rule: "Keep training and practice keeps improving while held-back pages get worse: it starts memorising. The held-back pages tell you when to stop.",
    knob: "Stop after",
    start: 0,
  },
  {
    id: "more",
    goal: "Give it enough text that training to the end does no harm.",
    rule: "With little text it memorises fast and has to be stopped early. With all the training text, it was still learning at the end.",
    knob: "Text it trains on",
    start: 0,
  },
  {
    id: "leak",
    goal: "This filter only memorised its training texts. Find the test that catches it out.",
    rule: "Texts copied into the test from training make memorising look like skill. Test only on texts it has never seen.",
    knob: "Test it on",
    start: 0,
  },
];

/**
 * The typical chance it gives the real next letter: e to the minus the mean
 * loss, the geometric mean of the probability it put on the truth. In percent.
 */
export const chanceOf = (loss: number) => Math.round(Math.exp(-loss) * 10000) / 100;

export function runOf(d: StopData, id: string): Run {
  const r = d.runs.find((x) => x.id === id);
  if (!r) throw new Error(`no run ${id}`);
  return r;
}

/** Mission 2's runs, smallest slice first. */
export function sizeRuns(d: StopData): Run[] {
  return d.runs.filter((r) => r.seed === SEED).sort((a, b) => a.trainChars - b.trainChars);
}

/** Its best checkpoint on held-back pages: lowest loss, as a chance. */
export function bestOf(run: Run): { step: number; heldOut: number; loss: number } {
  const p = run.curve.reduce((a, c) => (c[2] < a[2] ? c : a));
  return { step: p[0], heldOut: chanceOf(p[2]), loss: p[2] };
}

export type Reading =
  | { kind: "run"; run: Run; step: number; practice: number; heldOut: number; loss: number; best: ReturnType<typeof bestOf> }
  | { kind: "test"; part: Part; score: Score };

export function stopsOf(d: StopData, mission: number): Reading[] {
  switch (MISSIONS[mission].id) {
    case "stop": {
      const run = runOf(d, STOP_RUN);
      return run.curve.map((p) => ({ kind: "run", run, step: p[0], practice: chanceOf(p[1]), heldOut: chanceOf(p[2]), loss: p[2], best: bestOf(run) }));
    }
    case "more":
      return sizeRuns(d).map((run) => {
        const p = run.curve.at(-1)!;
        return { kind: "run", run, step: p[0], practice: chanceOf(p[1]), heldOut: chanceOf(p[2]), loss: p[2], best: bestOf(run) };
      });
    case "leak":
      return PARTS.map((part) => ({ kind: "test", part, score: d.leak.lookup[part] }));
  }
}

export function passes(d: StopData, mission: number, stop: number): boolean {
  const r = stopsOf(d, mission)[stop];
  if (r.kind === "test") return r.part === "fresh";
  return Math.exp(r.best.loss - r.loss) >= 1 - SLACK;
}

export function hint(d: StopData, mission: number, stop: number): string {
  const r = stopsOf(d, mission)[stop];
  if (r.kind === "test")
    return r.part === "copies"
      ? "Every one of these was in its training set. Of course it gets them right."
      : "Some of these test texts were also in training. They flatter it. Try another test.";
  if (MISSIONS[mission].id === "stop")
    return r.step < r.best.step
      ? "Still getting better on held-back pages. Keep going."
      : "Practice keeps improving, but held-back pages got worse. Too late: come back.";
  return `By the end it was worse on held-back pages than at step ${r.best.step}. More text.`;
}

/* ----------------------------------------------------------------- scene -- */

export type StopScene = { mission: number; value: number; passed: boolean; tries: number; done: boolean };

export function newScene(): StopScene {
  return { mission: 0, value: MISSIONS[0].start, passed: false, tries: 0, done: false };
}

export function set(d: StopData, s: StopScene, stop: number): StopScene {
  if (s.done || s.passed) return s;
  const n = stopsOf(d, s.mission).length;
  const v = Math.max(0, Math.min(n - 1, Math.round(stop)));
  if (v === s.value) return s;
  return { ...s, value: v, tries: s.tries + 1, passed: passes(d, s.mission, v) };
}

export function nextMission(s: StopScene): StopScene {
  if (!s.passed || s.done) return s;
  const mission = s.mission + 1;
  if (mission >= MISSIONS.length) return { ...s, done: true };
  return { mission, value: MISSIONS[mission].start, passed: false, tries: 0, done: false };
}
