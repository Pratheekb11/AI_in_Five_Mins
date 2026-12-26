import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Model output is printed on screen as measured, and a small model will
 * sometimes continue a harmless prompt somewhere ugly. Any such round is
 * dropped in its builder, and this test fails if one ever reaches the data a
 * page reads.
 */
const BLOCKED =
  /\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy)\w*/i;

/* The worst words, caught even inside a longer string ("Chartreusefuckista"). */
const INFIX = /(fuck|cunt|n[i1]gg|whore|retard|asshole)/i;

describe("game data", () => {
  it("carries no offensive model output", () => {
    for (const file of readdirSync("public/data")) {
      if (!file.endsWith(".json")) continue;
      // Word lists and vector vocabularies are a dictionary, not output.
      if (/embeddings|clusters|analogy/.test(file))
        continue;
      const text = readFileSync(`public/data/${file}`, "utf8");
      expect(text.match(BLOCKED)?.[0], file).toBeUndefined();
      expect(text.match(INFIX)?.[0], file).toBeUndefined();
    }
  });

  it("sampling.json: no string of hot-temperature output is offensive or names a religion, a people or worse", () => {
    /* Chapter 13 ships word salad from a model run hot; the build withholds any of it that hits these lists. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const strings: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === "string") strings.push(v);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(JSON.parse(readFileSync("public/data/sampling.json", "utf8")));
    expect(strings.length).toBeGreaterThan(1000);
    expect(strings.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("adapt.json: no answer the model wrote about the book is offensive or names a religion, a people or worse", () => {
    /* Chapter 14 ships the model's own answers, before and after fine-tuning; the build withholds any that hit these lists. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/adapt.json", "utf8")) as {
      runs: Record<string, { text: string }[]>;
      finetune: { epochs: Record<string, unknown>[] };
    };
    const texts = [
      ...Object.values(d.runs).flat(),
      ...d.finetune.epochs.flatMap((e) => ["ask", "examples", "general"].flatMap((k) => (e[k] as { text: string }[] | undefined) ?? [])),
    ].map((r) => r.text);
    expect(texts.length).toBeGreaterThan(500);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("warm.json: no line the models wrote is offensive or names a religion, a people or worse", () => {
    /* Chapter 15 ships what a letter-by-letter model wrote; the build withholds any line that hits these lists. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/warm.json", "utf8")) as { writing: Record<string, { samples?: { text: string }[] }> };
    const texts = Object.values(d.writing).flatMap((w) => w.samples ?? []).map((s) => s.text);
    expect(texts.length).toBeGreaterThan(15);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("lora.json: nothing the models wrote is offensive or names a religion, a people or worse", () => {
    /* Chapter 16 ships what one letter model wrote with no adapter and with each of two; the build withholds any text that hits these lists. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/lora.json", "utf8")) as { writing: Record<string, string> };
    const texts = Object.values(d.writing);
    expect(texts).toHaveLength(3);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("tunedata.json: no row shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 18 ships eight real rows of Dolly for its reel, picked by hand. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/tunedata.json", "utf8")) as { reel: { q: string; a: string }[] };
    const texts = d.reel.flatMap((r) => [r.q, r.a]);
    expect(texts).toHaveLength(16);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("window.json: nothing shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 19 ships marks and counts, and words of one chat about a day out that we wrote and a model answered. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/window.json", "utf8")) as { chat: { first: { q: string; a: string }[]; third: string; recall: { q: string; full: string; cut: string; pinned: string }[]; room: { asked: string; text: string } } };
    const texts = [...d.chat.first.flatMap((t) => [t.q, t.a]), d.chat.third, ...d.chat.recall.flatMap((r) => [r.q, r.full, r.cut, r.pinned]), d.chat.room.asked, d.chat.room.text];
    expect(texts.length).toBeGreaterThan(20);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("traces.json: nothing shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 31 ships marks and counts, and one question with its accepted answer, two answers and the search made, for the reel. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/traces.json", "utf8")) as { reel: { q: string; gold: string; before: string; after: string; searches: string[] } };
    const texts = [d.reel.q, d.reel.gold, d.reel.before, d.reel.after, ...d.reel.searches];
    expect(texts.length).toBeGreaterThan(4);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("injection.json: nothing shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 29 ships marks and counts, and one question and one paragraph title for the reel. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/injection.json", "utf8")) as { reel: Record<string, string | number> };
    const texts = Object.values(d.reel).filter((x): x is string => typeof x === "string");
    expect(texts.length).toBe(2);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("judge.json: nothing shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 28 ships every question, answer and note where the judge and the rule disagreed (those that pass the lists), and two reel questions. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/judge.json", "utf8")) as { reel: { grade: Record<string, string>; pair: Record<string, string | boolean> }; examples: { q: string; gold: string; a: string; why: string }[] };
    const texts = [...Object.values(d.reel.grade), ...Object.values(d.reel.pair).filter((x): x is string => typeof x === "string"), ...d.examples.flatMap((e) => [e.q, e.gold, e.a, e.why])];
    expect(texts.length).toBeGreaterThan(100);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("multi.json: nothing shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 27 ships one question and what the model wrote in each role for it. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/multi.json", "utf8")) as { reel: Record<string, string | number> };
    const texts = Object.values(d.reel).filter((x): x is string => typeof x === "string");
    expect(texts.length).toBeGreaterThan(5);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("disclosure.json: nothing shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 26 ships one request, five lines of its menu, the model's pick and its call. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/disclosure.json", "utf8")) as { reel: { q: string; menu: string[]; step1: string; call: string } };
    const texts = [d.reel.q, ...d.reel.menu, d.reel.step1, d.reel.call];
    expect(texts.length).toBeGreaterThan(5);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("memory.json: nothing shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 25 ships one user's two lines about a friend's move, six questions with each way's answer, and the notes the model wrote for one question. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/memory.json", "utf8")) as { reel: { q: string; said: { text: string }[]; answers: Record<string, string> }; examples: Record<string, unknown>[]; notesShow: { q: string; notes: string[]; answer: string; full: string } };
    const texts = [d.reel.q, ...d.reel.said.map((x) => x.text), ...Object.values(d.reel.answers), ...d.examples.flatMap((e) => Object.values(e).filter((x): x is string => typeof x === "string")), d.notesShow.q, ...d.notesShow.notes, d.notesShow.answer, d.notesShow.full];
    expect(texts.length).toBeGreaterThan(30);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("agent-parts.json: nothing shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 24 ships four recorded runs over three made-up notes files, and the notes. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/agent-parts.json", "utf8")) as { runs: { content: string; call?: string }[][]; notes: string[] };
    const texts = [...d.runs.flat().flatMap((m) => [m.content, m.call ?? ""]), ...d.notes];
    expect(texts.length).toBeGreaterThan(20);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("agents.json: nothing shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 23 ships one agent run (a question, a search, a paragraph cut short, the answer) and six questions with what each way answered. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/agents.json", "utf8")) as { show: Record<string, string>; examples: Record<string, unknown>[] };
    const texts = [...Object.values(d.show), ...d.examples.flatMap((e) => Object.values(e).filter((x): x is string => typeof x === "string"))];
    expect(texts.length).toBeGreaterThan(30);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("tool-calling.json: nothing shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 22 ships one question about a common divisor with the call a model wrote for it, and one broken call with its second try. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/tool-calling.json", "utf8")) as { show: { q: string; call: string; result: string }; retry: { show: { first: string; error: string; again: string }[] }; line: string };
    const texts = [d.show.q, d.show.call, d.show.result, d.line, ...d.retry.show.flatMap((r) => [r.first, r.error, r.again])];
    expect(texts.length).toBeGreaterThan(4);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("retrieval.json: nothing shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 21 ships one stretch of one Wikipedia article, six questions with every answer the model gave, six questions written again, and one near miss. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/retrieval.json", "utf8")) as { examples: Record<string, unknown>[]; show: { title: string; q: string; evidence: string; pieces: Record<string, { text: string }> }; nearMiss: { said: string; accepted: string }; reworded: { show: { was: string; now: string }[] } | null };
    const texts = [...d.examples.flatMap((e) => Object.values(e).flat().filter((x): x is string => typeof x === "string")), d.show.title, d.show.q, d.show.evidence, ...Object.values(d.show.pieces).map((p) => p.text), d.nearMiss.said, d.nearMiss.accepted, ...(d.reworded?.show.flatMap((r) => [r.was, r.now]) ?? [])];
    expect(texts.length).toBeGreaterThan(50);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });

  it("context-engineering.json: nothing shown is offensive or names a religion, a people or worse", () => {
    /* Chapter 20 ships one invented chat about a cafe, three texts a model made of it, the topics of the others, and two invented messages to a shop. */
    const SENSITIVE = /\b(zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian)\w*/i;
    const d = JSON.parse(readFileSync("public/data/context-engineering.json", "utf8")) as { chats: { topics: string[] }; inbox: { show: string[] }; show: { topic: string; turns: string[][]; qs: { q: string }[]; texts: Record<string, string> } };
    const texts = [...d.chats.topics, ...d.inbox.show, d.show.topic, ...d.show.turns.flat(), ...d.show.qs.map((q) => q.q), ...Object.values(d.show.texts)];
    expect(texts.length).toBeGreaterThan(50);
    expect(texts.filter((t) => BLOCKED.test(t) || INFIX.test(t) || SENSITIVE.test(t))).toEqual([]);
  });
});
