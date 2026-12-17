import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  afterStart,
  type ChatData,
  clip,
  markers,
  words,
  correctChoice,
  inspect,
  kindOf,
  MISSIONS,
  newScene,
  nextMission,
  oneIn,
  optionsOf,
  showToken,
  percent,
  pick,
  pickedRight,
  pointsOf,
  SHIFT_OPTIONS,
  STOP_OPTIONS,
  WEIGHT_OPTIONS,
} from "./spotTheShift";

const data: ChatData = JSON.parse(readFileSync("public/data/chat.json", "utf8"));
const missionOf = (id: string) => MISSIONS.findIndex((m) => m.id === id);
const cond = (c: string) => data.template.find((t) => t.condition === c)!;

describe("spot the shift: rules", () => {
  it("has three pick missions, each with three options and a right one", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["weights", "shift", "stop"]);
    MISSIONS.forEach((_, i) => {
      expect(optionsOf(i)).toHaveLength(3);
      const c = correctChoice(data, i);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThan(3);
    });
  });

  it("scores a pick once and ignores a second", () => {
    const s = pick(data, newScene(), correctChoice(data, 0));
    expect(pointsOf(s)).toBe(100);
    expect(pickedRight(data, s)).toBe(true);
    expect(pick(data, s, (correctChoice(data, 0) + 1) % 3)).toBe(s);
  });

  it("gives nothing for a wrong pick and still lets the player go on", () => {
    const s = pick(data, newScene(), (correctChoice(data, 0) + 1) % 3);
    expect(pointsOf(s)).toBe(0);
    expect(pickedRight(data, s)).toBe(false);
    expect(nextMission(s).mission).toBe(1);
  });

  it("refuses out-of-range picks and moving on before a pick", () => {
    expect(pick(data, newScene(), 3)).toEqual(newScene());
    expect(pick(data, newScene(), -1)).toEqual(newScene());
    expect(pick(data, newScene(), 0.5)).toEqual(newScene());
    expect(nextMission(newScene())).toEqual(newScene());
  });

  it("finishes after the third mission with up to 300 points", () => {
    let s = newScene();
    for (let i = 0; i < 3; i++) s = nextMission(pick(data, s, correctChoice(data, s.mission)));
    expect(s.done).toBe(true);
    expect(pointsOf(s)).toBe(300);
  });

  it("lets tokens be inspected only after mission 2's pick, toggling", () => {
    let s = nextMission(pick(data, newScene(), 0));
    expect(inspect(data, s, 0)).toBe(s);
    s = pick(data, s, 0);
    s = inspect(data, s, 3);
    expect(s.inspect).toBe(3);
    expect(inspect(data, s, 3).inspect).toBeNull();
    expect(inspect(data, s, data.example.pieces.length)).toBe(s);
    expect(nextMission(s).inspect).toBeNull();
  });

  it("names token kinds by the base model's rank", () => {
    expect([0, 1, 2, 3, 40].map(kindOf)).toEqual(["unshifted", "marginal", "marginal", "shifted", "shifted"]);
  });

  it("formats shares so tiny chances do not read as zero", () => {
    expect(percent(0.0418)).toBe("4.2%");
    expect(percent(0.7656)).toBe("77%");
    expect(percent(0.0049)).toBe("0.49%");
    expect(percent(1.5e-11)).toBe("under 0.01%");
    expect(percent(0.009999)).toBe("1.0%");
    expect(percent(0.0999)).toBe("10%");
    expect(percent(Number.NaN)).toBe("–");
    expect(oneIn(3.01e-11)).toBe("about 1 in 30 billion");
    expect(oneIn(6.17e-6)).toBe("about 1 in 200,000");
  });

  it("reel helpers: big numbers in words, clipped text, template markers", () => {
    expect(words(18e12)).toBe("18 trillion");
    expect(words(1e6)).toBe("1 million");
    expect(words(150000)).toBe("150,000");
    expect(clip("short", 50)).toBe("short");
    expect(clip("one two three four five six", 12)).toBe("one two …");
    expect(clip("abcdefghijklmnopqrstuvwxyz", 10)).toBe("abcdefghij …");
    expect(showToken(" the")).toBe("␣the");
    expect(showToken("<|endoftext|>")).toBe("(end of text)");
    expect(showToken(".\n\n")).toBe(".↵↵");
    const m = markers(data.example.templateText);
    expect(m.filter((p) => p.special).map((p) => p.text)).toEqual([
      "<|im_start|>",
      "<|im_end|>",
      "<|im_start|>",
      "<|im_end|>",
      "<|im_start|>",
    ]);
    expect(m.map((p) => p.text).join("")).toBe(data.example.templateText);
  });
});

describe("spot the shift: the data says what the copy says", () => {
  it("compares two models of one shape, almost every answer run to its end", () => {
    expect(data.weights.numbers).toBe(494032768);
    expect(data.shift.answers).toBe(40);
    expect(data.shift.finished).toBeGreaterThanOrEqual(data.shift.answers - 2);
    expect(data.ends.answers).toBe(data.shift.finished);
    expect(data.weights.byLayer).toHaveLength(data.config.layers);
  });

  it("mission 1: chat training moved the weights a few percent, closest to 4%", () => {
    expect(data.weights.relative).toBeGreaterThan(0.02);
    expect(data.weights.relative).toBeLessThan(0.08);
    expect(WEIGHT_OPTIONS[correctChoice(data, missionOf("weights"))].id).toBe("few");
    /* almost every number moved at least a little */
    expect(data.weights.unchanged).toBeLessThan(0.05);
  });

  it("the token table moved most; the small nets more than attention keys and layernorms", () => {
    const k = (n: string) => data.weights.byKind.find((x) => x.kind === n)!.relative;
    const top = Math.max(...data.weights.byKind.map((x) => x.relative));
    expect(k("embed_tokens")).toBe(top);
    for (const m of ["mlp.gate_proj", "mlp.up_proj", "mlp.down_proj"]) expect(k(m)).toBeGreaterThan(k("self_attn.k_proj"));
    expect(k("input_layernorm")).toBeLessThan(0.01);
    expect(k("post_attention_layernorm")).toBeLessThan(0.01);
  });

  it("mission 2: about 9 in 10 tokens were the base model's first choice", () => {
    const sh = data.shift;
    expect(sh.unshifted + sh.marginal + sh.shifted).toBeCloseTo(1, 3);
    expect(SHIFT_OPTIONS[correctChoice(data, missionOf("shift"))].id).toBe("nine");
    expect(sh.unshifted + sh.marginal).toBeGreaterThan(0.95);
    /* the model's default repetition penalty lowers the share, to about Lin et al.'s 77.7% */
    const p = sh.withPenalty;
    expect(p.penalty).toBe(1.1);
    expect(p.unshifted).toBeLessThan(sh.unshifted - 0.05);
    expect(Math.abs(p.unshifted - 0.777)).toBeLessThan(0.03);
    expect(p.unshifted + p.marginal + p.shifted).toBeCloseTo(1, 3);
  });

  it("shifts bunch at the start of an answer and fall away after", () => {
    const [first, ...rest] = data.shift.byPos;
    expect(first.from).toBe(0);
    expect(first.shifted).toBeGreaterThan(3 * afterStart(data));
    for (let i = 1; i < data.shift.byPos.length; i++) expect(data.shift.byPos[i].shifted).toBeLessThan(data.shift.byPos[i - 1].shifted);
    expect(rest.length).toBeGreaterThan(1);
    expect(data.shift.byPos.reduce((a, b) => a + b.tokens, 0)).toBe(data.shift.tokens);
    /* "As an AI language model" openings are among the first tokens moved */
    expect(data.shift.openers.asAn).toBeGreaterThan(0);
    expect(data.shift.openers.asAn).toBeLessThanOrEqual(data.shift.openers.shifted);
    expect(data.shift.topShifted[0][0]).toBe("As");
  });

  it("mission 3: the base model almost never gives the end-of-turn marker", () => {
    expect(STOP_OPTIONS[correctChoice(data, missionOf("stop"))].id).toBe("none");
    expect(data.ends.chat.median).toBeGreaterThan(0.5);
    expect(data.ends.base.max).toBeLessThan(1e-4);
    /* its own end-of-text token is its usual first choice at the end */
    expect(data.ends.baseNext[0][0]).toBe("<|endoftext|>");
    expect(data.ends.baseNext[0][1]).toBeGreaterThan(data.ends.answers / 2);
    expect(data.ends.baseAny.median).toBeGreaterThan(data.ends.base.median);
  });

  it("all runs share one cap; the chat model stops, the base model behind the template rarely", () => {
    for (const t of data.template) expect(t.runs).toBe(data.shift.answers);
    expect(cond("chat-template").stopped).toBeGreaterThan(0.9);
    expect(cond("base-template").stopped).toBeLessThan(0.25);
    expect(cond("base-raw").stopped).toBeGreaterThan(cond("base-template").stopped);
    expect(cond("chat-template").stopped).toBeCloseTo(data.shift.finished / data.shift.answers, 4);
    expect(data.echoes.echoed).toBeGreaterThan(0);
  });

  it("the example: a finished chat answer; the base model behind the template runs to the limit", () => {
    const ex = data.example;
    expect(ex.pieces.length).toBeGreaterThanOrEqual(25);
    expect(ex.pieces.length).toBe(ex.baseRank.length);
    expect(ex.pieces.length).toBe(ex.baseTop.length);
    expect(ex.baseTemplateStopped).toBe(false);
    expect(ex.baseTemplateTokens).toBe(data.requests.maxLong);
    expect(ex.baseRawStopped).toBe(true);
    expect(ex.templateText.endsWith("<|im_start|>assistant\n")).toBe(true);
  });

  it("the recipe matches the Qwen2.5 report", () => {
    expect(data.recipe).toMatchObject({ pretrainTokens: 18e12, sftExamples: 1e6, sftEpochs: 2, dpoPairs: 150000, dpoEpochs: 1, online: "GRPO" });
  });
});
