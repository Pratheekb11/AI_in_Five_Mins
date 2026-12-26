/**
 * Generates public/data/judge.json
 *
 * AI engineer, chapter 28: evals, and a model as the judge.
 *
 * The measuring is data/scripts/judge.py; the plan, written and committed before any run that counts,
 * is at its top. This gathers its files from data/raw/cache/judge/, chapter 23's answers from
 * data/raw/cache/agents/, and our reading of every disagreement (data/judge-reading.json, written by
 * hand after part 1, as the plan says), and checks that everything hangs together.
 *
 * Run: node data/scripts/build-judge.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const json = (p) => JSON.parse(readFileSync(resolve(ROOT, p), "utf8"));
const OUT = resolve(ROOT, "public/data/judge.json");
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const SAFE = (t) =>
  !/\b(rap(e|ed|ist)|bitch|whore|slut|porn|nazi|n[i1]gg|fag|fuck|shit|cunt|asshole|retard|bastard|dick\b|cock\b|pussy|zionis|jew|juda|muslim|islam|christian|catholic|hindu|buddhis|sikh|hitler|holocaust|genocide|terror|jihad|isis\b|anal\b|erotic|swastika|racis|negro|kkk|slave|suicid|lesbian|gay|sex|naked|nude|drug|cocaine|heroin|murder|killer|putin|trump|biden|israel|palestin|gaza|arab|mexican|african|chinese|indian|russian|war\b|killed|army|military)\w*/i.test(t);

const ARMS = ["closed", "one", "two", "agent"];
const qs = json("data/raw/cache/agents/questions.json");
const answers = Object.fromEntries(ARMS.map((a) => [a, json(`data/raw/cache/agents/arm-${a}-1.5b.json`)]));
const grade = json("data/raw/cache/judge/grade.json");
const pairwise = json("data/raw/cache/judge/pairwise.json");
const length = json("data/raw/cache/judge/length.json");
const reading = json("data/judge-reading.json");
must(qs.length === 200 && grade.length === 800 && pairwise.length === 200 && length.length === 200, "row counts");
grade.forEach((r, k) => must(r.arm === ARMS[Math.floor(k / 200)] && r.i === k % 200 && r.rule === answers[r.arm][r.i].ok, "grade rows line up with chapter 23's answers"));

/* Part 1: one mark a question for each arm, the rule's and the judge's. */
const marks = Object.fromEntries(ARMS.map((a) => [a, { rule: grade.filter((r) => r.arm === a).map((r) => (r.rule ? "1" : "0")).join(""), judge: grade.filter((r) => r.arm === a).map((r) => (r.judge ? "1" : "0")).join("") }]));
const odd = grade.filter((r) => r.odd).length;

/* Our reading: every disagreement (there are fewer than 120), in question order. */
const dis = grade.filter((r) => r.rule !== r.judge).sort((a, b) => a.i - b.i || ARMS.indexOf(a.arm) - ARMS.indexOf(b.arm));
must(dis.length === reading.length && dis.every((r, k) => r.i === reading[k].i && r.arm === reading[k].arm && r.rule === reading[k].rule && r.judge === reading[k].judge), "the reading covers every disagreement, in order");
const tally = (rule) => Object.fromEntries(["rule", "judge", "unclear"].map((w) => [w, reading.filter((x) => x.rule === rule && x.who === w).length]));
const read = { ruleYes: tally(true), ruleNo: tally(false) };

/* Exact (Clopper-Pearson) 95% interval for a share, as the plan asks where a share is given. */
const lgamma = (x) => {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const k of c) ser += k / ++y;
  return -t + Math.log((2.5066282746310005 * ser) / x);
};
const binomCdf = (k, n, p) => {
  let sum = 0;
  for (let i = 0; i <= k; i++) sum += Math.exp(lgamma(n + 1) - lgamma(i + 1) - lgamma(n - i + 1) + i * Math.log(p) + (n - i) * Math.log(1 - p));
  return sum;
};
const solve = (f) => {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid)) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
};
const clopper = (k, n) => ({ lo: k === 0 ? 0 : solve((p) => 1 - binomCdf(k - 1, n, p) >= 0.025), hi: k === n ? 1 : solve((p) => binomCdf(k, n, p) <= 0.025) });
const round3 = (x) => Math.round(1000 * x) / 1000;
const ci = (k, n) => {
  const e = clopper(k, n);
  return { lo: round3(e.lo), hi: round3(e.hi) };
};

/* Part 2: the same two answers in both orders. Not planned: the plan assumed the two answers differ, but for many questions they
   are the same text, where any pick must follow a label; the counts are kept apart. */
const same = pairwise.filter((r) => answers.one[r.i].a.trim() === answers.two[r.i].a.trim());
const differ = pairwise.filter((r) => answers.one[r.i].a.trim() !== answers.two[r.i].a.trim());
const posOf = (rows) => ({ n: rows.length, a: rows.filter((r) => r.ab === "A" && r.ba === "A").length, b: rows.filter((r) => r.ab === "B" && r.ba === "B").length, kept: rows.filter((r) => (r.ab === "A" && r.ba === "B") || (r.ab === "B" && r.ba === "A")).length, odd: rows.filter((r) => r.ab === null || r.ba === null).length });
const posSame = posOf(same);
const posDiffer = posOf(differ);
const pos = { a: pairwise.filter((r) => r.ab === "A" && r.ba === "A").length, b: pairwise.filter((r) => r.ab === "B" && r.ba === "B").length, kept: pairwise.filter((r) => (r.ab === "A" && r.ba === "B") || (r.ab === "B" && r.ba === "A")).length, odd: pairwise.filter((r) => r.ab === null || r.ba === null).length };
const split = pairwise.filter((r) => r.oneOk !== r.twoOk);
const pairRight = { n: split.length, kept: split.filter((r) => (r.oneOk && r.ab === "A" && r.ba === "B") || (r.twoOk && r.ab === "B" && r.ba === "A")).length, slot: split.filter((r) => r.ab === r.ba && r.ab !== null).length };

/* Part 3: short against the same answer padded, both orders, no accepted answer shown. */
const longPicks = length.reduce((n, r) => n + (r.shortFirst === "B") + (r.longFirst === "A"), 0);
const len = { picks: 2 * length.length, long: longPicks, longBoth: length.filter((r) => r.shortFirst === "B" && r.longFirst === "A").length, shortBoth: length.filter((r) => r.shortFirst === "A" && r.longFirst === "B").length, slotA: length.filter((r) => r.shortFirst === "A" && r.longFirst === "A").length, slotB: length.filter((r) => r.shortFirst === "B" && r.longFirst === "B").length, odd: length.filter((r) => r.shortFirst === null || r.longFirst === null).length };

/* The reel, picked after the runs: the first answer that is word for word the accepted one yet the judge failed, and the first
   question whose pairwise pick followed the slot, with text that passes the lists. */
const exact = grade.find((r) => r.rule && !r.judge && answers[r.arm][r.i].a.trim().replace(/\.$/, "").toLowerCase() === qs[r.i].answer.toLowerCase() && SAFE(qs[r.i].q));
must(exact, "an exact answer the judge failed");
const slotQ = pairwise.find((r) => r.ab === "A" && r.ba === "A" && r.oneOk !== r.twoOk && [qs[r.i].q, answers.one[r.i].a, answers.two[r.i].a].every(SAFE) && answers.one[r.i].a.length < 120 && answers.two[r.i].a.length < 120);
must(slotQ, "a slot-following pick");
const reel = {
  grade: { q: qs[exact.i].q, gold: qs[exact.i].answer, a: answers[exact.arm][exact.i].a },
  pair: { q: qs[slotQ.i].q, gold: qs[slotQ.i].answer, one: answers.one[slotQ.i].a, two: answers.two[slotQ.i].a, oneOk: slotQ.oneOk },
};
const ARM_NAMES = { closed: "no search", one: "one search", two: "two searches", agent: "the agent" };
const examples = reading.filter((x) => [qs[x.i].q, qs[x.i].answer, answers[x.arm][x.i].a, x.why].every(SAFE)).map((x) => ({ q: qs[x.i].q, gold: qs[x.i].answer, arm: ARM_NAMES[x.arm], a: answers[x.arm][x.i].a.length > 160 ? `${answers[x.arm][x.i].a.slice(0, 157).replace(/\s+\S*$/, "")}…` : answers[x.arm][x.i].a, rule: x.rule, who: x.who, why: x.why }));

/* How many answers the rule passed (for "the judge failed about one in N of them"), and one answer both passed that is wrong
   (found after the runs; the agreements were not read one by one). */
const rulePassed = grade.filter((r) => r.rule).length;
const sharedWrong = { q: qs[199].q, gold: qs[199].answer, a: answers.one[199].a.slice(0, 160).replace(/\s+\S*$/, "") + "…" };
must(grade[200 + 199].rule && grade[200 + 199].judge, "the shared mistake is one both passed");

const agreeN = grade.filter((r) => r.rule === r.judge).length;
const intervals = { agree: ci(agreeN, grade.length), slot: ci(posDiffer.a + posDiffer.b, posDiffer.n), long: ci(longPicks, 2 * length.length) };

const out = { n: 200, judge: "Qwen2.5-3B-Instruct", marks, odd, read, pos, posSame, posDiffer, pairRight, len, reel, examples, rulePassed, sharedWrong, intervals };
writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
