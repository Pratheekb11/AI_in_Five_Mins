import { readFileSync } from "node:fs";
import path from "node:path";
import { CallTheRoll } from "@/components/games/CallTheRoll";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { RollReel } from "@/components/machines/RollReel";
import type { CheckBeat } from "@/lib/check";
import {
  allSame,
  breakAt,
  brokeScript,
  withheld,
  atLeast,
  canberraStart,
  canberraTokens,
  fmt,
  nucleusOf,
  numbersSeen,
  percent,
  resultOf,
  type SamplingData,
  settingOf,
  settingWords,
  shareOf,
  shortOf,
  showToken,
  storyOf,
  tempOf,
} from "@/lib/game/callTheRoll";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { videoFor } from "@/lib/videos";

const lesson = getLesson("temperature-and-top-p")!;
const video = videoFor("temperature-and-top-p")!;

export const metadata = lessonMetadata(lesson);

const full = readGameData<SamplingData>("sampling.json");
/* Every answer and story stays in the file for anyone checking; the page ships the few it shows. */
const data: SamplingData = {
  ...full,
  /* the reel shows the cat's first five at temperature 1; no other first five ships */
  short: full.short.map((s) => ({
    ...s,
    results: s.results.map((r) => ({
      ...r,
      answers: r.answers.slice(0, 3),
      firstFive: s.id === "cat" && r.setting === "t1" ? r.firstFive : [],
    })),
  })),
  story: {
    ...full.story,
    /* one story per setting: the one that broke into another alphabet soonest, else the first */
    results: full.story.results.map((r) => {
      const broke = r.texts.filter((t) => brokeScript(t.text) && !withheld(t.text)).sort((a, b) => breakAt(a.text) - breakAt(b.text) || a.seed - b.seed);
      return { ...r, texts: [broke[0] ?? r.texts[0]] };
    }),
  },
};
const code = readFileSync(path.join(process.cwd(), "public", "code", "temperature-and-top-p.py"), "utf8");

/* Every number the copy quotes, read off the shipped measurements. */
const N = data.runs;
const d = data.defaults;
const cap = shortOf(data, "capital");
const greedyCap = resultOf(data, "capital", "t0");
const [greedyAnswer, greedyTimes] = greedyCap.answers[0];
const syd = cap.first.top.find(([t]) => /^\s*Sy/.test(t))!;
const canStart = canberraStart(data);
const canToks = canberraTokens(data);
/* tokens the defaults' cut kept at the capital's first step, and the Canberra starts it threw away */
const defKept = cap.first.top.slice(0, cap.first.defaultsKeep).map(([t]) => t);
const canCut = canToks.filter(([t]) => !defKept.includes(t));
/* "Can" starts more than Canberra: the other answers it began at temperature 1, from every answer */
const canOthers = full.short
  .find((s) => s.id === "capital")!
  .results.find((r) => r.setting === "t1")!
  .answers.filter(([t]) => /^Can/.test(t) && !/^Canberra/.test(t));
const canOtherRuns = canOthers.reduce((a, [, n]) => a + n, 0);
const sydT07 = shareOf(data, "capital", "t07", "Sydney");
const canT1 = shareOf(data, "capital", "t1", "Canberra");
const sydT1 = shareOf(data, "capital", "t1", "Sydney");
const canDef = shareOf(data, "capital", "defaults", "Canberra");
const sydDef = shareOf(data, "capital", "defaults", "Sydney");
const vote = atLeast(5, 3, canT1);
/* from every answer, before the page trims the list */
const agree5 = allSame(full.short.find((s) => s.id === "capital")!.results.find((r) => r.setting === "t1")!, 5);
const num = shortOf(data, "number");
const seenDef = numbersSeen(data, "defaults");
const sevenT1 = shareOf(data, "number", "t1", "7");
/** "7, 8 and 9": the numbers a setting gave, in order. */
const inWords = (seen: [string, number][]) => {
  const ns = seen.map(([k]) => k).sort((a, b) => Number(a) - Number(b));
  return ns.length > 1 ? `${ns.slice(0, -1).join(", ")} and ${ns.at(-1)}` : (ns[0] ?? "nothing");
};
const count = (n: number) => (n === 0 ? "none" : String(n));
const st = (id: Parameters<typeof storyOf>[1]) => storyOf(data, id);
const hot = st("t15");
const hotP = st("t15p9");
const def = st("defaults");
const again = data.again.cat;
const greedyStory = st("t0");
const h = data.holtzman;
/* Exercise 1: two tokens' chances at temperature 1, and what 0.7 does to their ratio. */
const [a1, b1] = cap.first.top;
const ratio1 = a1[1] / b1[1];
const t07 = tempOf(cap.first, 0.7);
const ratio07 = ratio1 ** (1 / 0.7);
const power07 = (1 / 0.7).toFixed(2);
/* the temperatures the build measured first-token chances at, in words */
const tempsMeasured = cap.first.temps.map((t) => String(t.temperature));
const tempsWords = `${tempsMeasured.slice(0, -1).join(", ")} and ${tempsMeasured.at(-1)}`;
const loopsAll = data.story.results.reduce((a, r) => a + r.loops, 0);
const storiesAll = data.story.results.reduce((a, r) => a + r.runs, 0);
/* Exercise 2: top-p 0.9 by hand on the number question's first token. */
const numT1 = num.first.top;
const byHand = nucleusOf(
  numT1.map(([, p]) => p),
  0.9,
);
const running = numT1.slice(0, byHand).reduce<number[]>((acc, [, p]) => [...acc, (acc.at(-1) ?? 0) + p], []);

const LABEL: Record<string, string> = { capital: "the capital", number: "the random number", cat: "the cat's name", story: "the story" };

const SOURCES: Source[] = [
  {
    title: "Qwen2.5-0.5B-Instruct",
    publisher: "Qwen team, Alibaba Cloud, on Hugging Face",
    url: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct",
    used: `The model asked every question, from the fp32 ONNX build at onnx-community; its generation_config.json gives the defaults: temperature ${d.temperature}, top-k ${d.topK}, top-p ${d.topP}, repetition penalty ${d.repetitionPenalty} (off here).`,
    licence: "Apache 2.0",
  },
  {
    title: "The Curious Case of Neural Text Degeneration",
    publisher: "Holtzman, Buys, Du, Forbes & Choi, ICLR (2020)",
    url: h.source,
    used: `Top-p (nucleus) sampling: the smallest set of top tokens whose chances reach p. Table 1: ${h.model} continuing ${fmt(h.passages)} passages of up to ${h.maxTokens} tokens; always taking the top token ended in a repeating loop in ${h.repetition.greedy}% of them, nucleus sampling at 0.95 in ${h.repetition.nucleus95}%, human text ${h.repetition.human}%.`,
  },
  {
    title: "Self-Consistency Improves Chain of Thought Reasoning in Language Models",
    publisher: "Wang et al., ICLR (2023)",
    url: "https://arxiv.org/abs/2203.11171",
    used: "Sample several reasoning paths instead of taking the greedy one, then keep the final answer most of them agree on. Exercise 3 is the plain majority vote behind that idea, on one-word answers.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "choice",
    prompt: "A test suite checks a model's sampled answers, and they keep changing between runs. What makes each run repeat?",
    options: [
      "Fix the random seed, or set the temperature to 0",
      "Turn on top-p at 0.9 to cut off the rare tokens",
      "Raise the temperature so the chances even out",
    ],
    answer: 0,
    because: `Top-p and temperature change the chances; the roll still varies. The seed fixes the roll: seed ${again.seed} drawn twice gave "${again.first}" both times. Temperature 0 takes no roll at all. Both repeat on the same software and hardware; a hosted API may still vary, as its seed is best effort. And a repeat is not a right answer: at temperature 0 it said ${greedyAnswer} ${greedyTimes} times in ${greedyCap.runs}.`,
  },
  {
    kind: "match",
    prompt: "Match each setting or term to what it does.",
    pairs: [
      { left: "logits", right: "a raw score for every token" },
      { left: "temperature", right: "divides the scores before softmax" },
      { left: "top-p", right: "keeps the fewest top tokens reaching p" },
      { left: "seed", right: "starts the rolls, so a run repeats" },
    ],
    because: `Temperature divides the scores, softmax turns them into chances, top-p and top-k cut the tail, and the seeded roll picks. At its defaults the model could only ever answer ${inWords(seenDef)} to "pick a random number".`,
  },
];

export default function TemperatureAndTopPLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Call the roll",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Same question, <span className="text-yellow-text">another roll</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">
            A model does not pick its next token; it rolls for it. Here are the dials that load the dice, on a real chat model
            run in this site&rsquo;s build.
          </p>
          <RollReel data={data} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <CallTheRoll data={data} />,
    },
  ];

  const lead = (
    <section aria-labelledby="roll-rules" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="roll-rules" className="display-md">
        What it means on Monday
      </h2>
      <ul className="space-y-2 text-[0.9375rem] leading-snug">
        <li>
          <strong>Temperature 0 makes an answer repeatable, not right.</strong> Asked the capital of Australia at
          temperature 0, it said {greedyAnswer} {greedyTimes} times in {greedyCap.runs}: temperature 0 never rolls, so those
          were one computation, repeated. Its top first token was &ldquo;{showToken(syd[0])}&rdquo; at {percent(syd[1])}, but
          the tokens that can start Canberra ({canToks.map(([t]) => `“${showToken(t)}”`).join(" and ")}) added up to{" "}
          {percent(canStart)}
          {canOtherRuns > 0 ? `, though “${showToken(canToks[0][0])}” also began ${canOtherRuns} other answers at temperature 1, ${canOthers[0][0]} among them` : ""}
          . Cooling pushes it towards its top token, right or wrong: Sydney came back in {percent(sydT1)}{" "}of runs at
          temperature 1, {percent(sydT07)}{" "}at 0.7, and every time at 0. The model&rsquo;s defaults gave Sydney{" "}
          {percent(sydDef)}, but not by cooling alone: their cut kept only the top {cap.first.defaultsKeep}{" "}first tokens
          {canCut.length > 0 ? `, and threw away ${canCut.map(([t]) => `“${showToken(t)}”`).join(" and ")}` : ""}.
        </li>
        <li>
          <strong>When one answer matters, ask more than once, then check it.</strong> Where runs agree the model is sure;
          where they split it is guessing. At temperature 1, five runs of the capital question would all give the same answer
          only {percent(agree5)} of the time: a warning worth having. A vote is no fix, though. At temperature 1 it picked
          Canberra in {percent(canT1)} of runs and Sydney in {percent(sydT1)}, close to a coin flip, so five runs give Canberra at least three times
          only {percent(vote)} of the time (exercise 3). Check what matters against a source.
        </li>
        <li>
          <strong>Read the model&rsquo;s defaults.</strong>{" "}This model ships with {settingWords(settingOf(data, "defaults"))}{" "}
          and a repetition penalty of {d.repetitionPenalty}. Asked for a random number from 1 to 10, {N} times at those
          settings with its {d.repetitionPenalty}{" "}repetition penalty switched off, as everywhere here, it only ever said{" "}
          {inWords(seenDef)}. Even at temperature 1, with nothing cut, it picked 7 in {percent(sevenT1)}{" "}of runs. If you need random, use code, not a model.
        </li>
        <li>
          <strong>Keep the temperature at 1 or below, with a cut-off; top-p 0.9 did not rescue a hot run.</strong>{" "}Of{" "}
          {hot.runs} stories at temperature 1.5, {hot.otherScript} broke into another alphabet; with top-p 0.9 as well,{" "}
          {count(hotP.otherScript)}. At temperature 1, {count(st("t1").otherScript)}; with top-p 0.9,{" "}
          {count(st("t1p9").otherScript)}, and at the model&rsquo;s defaults, {count(def.otherScript)}. Top-p earns its place at sensible temperatures: it cut the long shots (tokens the model itself gave under{" "}
          {percent(data.longShot)}) at temperature 1 from {st("t1").longShotsPer100.toFixed(1)} to{" "}
          {st("t1p9").longShotsPer100.toFixed(1)} per 100 tokens.
        </li>
        <li>
          <strong>Fix the seed when a run must repeat.</strong> The same seed gives the same rolls and so the same text: seed{" "}
          {again.seed} at temperature 1 named the cat &ldquo;{again.first}&rdquo;, and again &ldquo;{again.second}&rdquo;. That
          holds on the same software and hardware; a hosted API may still vary, as its seed is best effort. Log the seed and
          the settings with every output you may need to reproduce.
        </li>
      </ul>
      <p className="label text-ink-faint pt-1">The same words a paper uses</p>
      <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[0.875rem] leading-snug sm:grid-cols-[auto_1fr] sm:gap-y-1">
        <dt className="font-semibold max-sm:mt-1.5">a score for each token</dt>
        <dd>a <em>logit</em>; the model outputs one per token in its vocabulary</dd>
        <dt className="font-semibold max-sm:mt-1.5">scores into chances</dt>
        <dd><em>softmax</em>: raise e to each score and divide by the total</dd>
        <dt className="font-semibold max-sm:mt-1.5">always the top choice</dt>
        <dd><em>greedy decoding</em>, also <em>argmax</em> or temperature 0</dd>
        <dt className="font-semibold max-sm:mt-1.5">rolling for the token</dt>
        <dd><em>sampling</em>, also <em>multinomial sampling</em></dd>
        <dt className="font-semibold max-sm:mt-1.5">keep the top few</dt>
        <dd><em>top-k</em>: a fixed number; <em>top-p</em> or <em>nucleus sampling</em>: enough to reach a share p</dd>
        <dt className="font-semibold max-sm:mt-1.5">the unlikely rest</dt>
        <dd>the <em>tail</em> of the distribution</dd>
        <dt className="font-semibold max-sm:mt-1.5">what starts the rolls</dt>
        <dd>the <em>random seed</em></dd>
      </dl>
    </section>
  );

  const tail = (
    <>
      <div data-section="deeper" className="space-y-4">
        <Fold title="The maths, step by step" note="Softmax, temperature, top-k and top-p, the roll, and how each measurement works.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. Scores into chances.</strong>{" "}The model gives every token i a score z<sub>i</sub>. Softmax with
              temperature T turns them into chances: p<sub>i</sub> = e<sup>z<sub>i</sub>/T</sup> / Σ<sub>j</sub> e
              <sup>z<sub>j</sub>/T</sup>. T = 1 is the model as trained. Two tokens&rsquo; chances stand in the ratio e
              <sup>(z<sub>a</sub> &minus; z<sub>b</sub>)/T</sup>, so dividing by T below 1 stretches every gap and above 1
              shrinks it. As T falls to 0 all the chance goes to the top token, which is why temperature 0 means greedy: no
              roll at all.
            </p>
            <p>
              <strong>2. Cutting the tail.</strong>{" "}Top-k keeps the k likeliest tokens. Top-p keeps the smallest set from the
              top whose chances add up to at least p (Holtzman et al., equation 2). Either way the kept chances are scaled back
              up to add to 1 and the rest can never be drawn. Hugging Face applies temperature first, then top-k, then top-p, and
              so does this build. How many tokens top-p 0.9 kept at the first token of each answer, at temperature{" "}
              {tempsWords}:{" "}
              {[...data.short, { id: "story", first: data.story.first }].map((s, i, all) => (
                <span key={s.id}>
                  {LABEL[s.id]} {s.first.temps.map((t) => fmt(t.nucleus)).join(", ")}
                  {i < all.length - 1 ? "; " : "."}
                </span>
              ))}{" "}
              Heat spreads the chance, so the kept set grows.
            </p>
            <p>
              <strong>3. The roll.</strong>{" "}Each run has its own random number generator (mulberry32), started with the
              run&rsquo;s number as its seed: runs 0 to {N - 1}{" "}for each short question, 0 to {data.storyRuns - 1}{" "}for
              the stories. For every token it gives a number u between 0 and 1, and the token is the first, in token-id order,
              at which the kept chances added up pass u. Every setting uses the same seeds, so a run&rsquo;s first roll is the
              same number under every setting; once the texts differ, later rolls no longer line up. Rerun a seed at the same
              setting and you get the same text.
            </p>
            <p>
              <strong>4. What counts as broken.</strong>{" "}Each story was cut at {data.storyMax} tokens. A{" "}
              <em>long shot</em> is a token the model itself gave under {percent(data.longShot)} before any setting: per 100
              tokens, {data.settings.map((s) => `${s.id === "defaults" ? "its defaults" : settingWords(s)} ${st(s.id).longShotsPer100.toFixed(1)}`).join("; ")}.
              A story <em>broke into another alphabet</em> if it holds any Greek, Cyrillic, Hebrew, Arabic, Indic, Thai, Lao, Chinese,
              Japanese or Korean letter, which an English story should not. Runs whose text holds an offensive word are counted
              like the rest, but their text is not shown. At temperature 1.5 with top-p 0.9 the kept set
              grew as stories went on: a middle case of {fmt(Math.round(hotP.keptFirst10))} tokens over each story&rsquo;s first 10,{" "}
              {fmt(Math.round(hotP.keptAfter50))} after its 50th. At temperature 1 with top-p 0.9 it grew too, from{" "}
              {fmt(Math.round(st("t1p9").keptFirst10))} to {fmt(Math.round(st("t1p9").keptAfter50))}, so some of the growth is
              just being further into a story; at 1.5 it grew far more, as odd tokens piled up. The first 10 include the first
              step, which is the same for every run.
            </p>
            <p>
              <strong>5. The other way to fail: loops.</strong>{" "}Always taking the top token can trap a model in a loop, as the
              top choice after a repeat is often to repeat again. Holtzman et al. found {h.model}, continuing {fmt(h.passages)}{" "}
              web passages, ended in a loop {h.repetition.greedy}% of the time when greedy, against {h.repetition.nucleus95}% with
              nucleus sampling and {h.repetition.human}% for people. We counted loops their way: a phrase of at least {data.loop.min}{" "}
              tokens repeated at least {data.loop.times}{" "}times at the end of the text. At temperature 0 all{" "}
              {greedyStory.runs}{" "}runs wrote the same story, and it {greedyStory.loops > 0 ? "looped" : "did not loop"}{" "}
              within {data.storyMax}{" "}tokens; across every setting, {loopsAll === 0 ? "none" : loopsAll} of {storiesAll}{" "}
              stories did. Their tokens are GPT-2&rsquo;s and ours are Qwen&rsquo;s, and a chat-tuned model ending a short story
              is not a base model continuing web text, so the two numbers do not compare directly.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="The same model and sampler in PyTorch, on any question you like. About a 1 GB download.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It downloads the model from Hugging Face, prints its first-token chances at three temperatures and how many
              tokens top-p keeps, then draws {N}{" "}answers at each of the page&rsquo;s settings with the same seeds and the same
              sampler, written out in full. Pass your own question as an argument. It takes about a quarter of an hour on a CPU.{" "}
              <a href="/code/temperature-and-top-p.py" download className="underline underline-offset-2">
                Download the script
              </a>
              .
            </p>
            <pre className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
          </div>
        </Fold>

        <Fold title="Exercises" note="Three, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Asked the capital, its two likeliest first tokens at temperature 1 were &ldquo;{showToken(a1[0])}&rdquo; at{" "}
              {percent(a1[1])} and &ldquo;{showToken(b1[0])}&rdquo; at {percent(b1[1])}. How many times likelier is the first at
              temperature 0.7?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                At temperature 1 the ratio is {a1[1]} ÷ {b1[1]} ≈ {ratio1.toFixed(2)}. Dividing the scores by 0.7 raises every
                ratio to the power 1 ÷ 0.7: {ratio1.toFixed(2)}
                <sup>{power07}</sup> ≈ {ratio07.toFixed(2)}. The build measured {percent(t07.chances[0])} and{" "}
                {percent(t07.chances[1])}, a ratio of {(t07.chances[0] / t07.chances[1]).toFixed(2)}.
              </details>
            </li>
            <li>
              Asked for a random number, its top first tokens at temperature 1 were{" "}
              {numT1
                .slice(0, byHand + 1)
                .map(([t, p]) => `${t.trim()} ${percent(p)}`)
                .join(", ")}
              . How many does top-p 0.9 keep?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Add from the top until you reach 90%: {running.map((c) => percent(c)).join(", ")}. That is {byHand} tokens; the
                build counted {tempOf(num.first, 1).nucleus}. Every other real token, {fmt(data.realTokens - byHand)}{" "}of them,
                can never be drawn.
              </details>
            </li>
            <li>
              At temperature 1 the capital came back Canberra in {percent(canT1)} of runs. Ask five times and go with an answer
              at least three runs agree on: how often is that Canberra?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Each run is a separate roll, so add up the chances of exactly 3, 4 and 5 Canberras: Σ<sub>k=3..5</sub> C(5,k){" "}
                {canT1.toFixed(2)}
                <sup>k</sup> {(1 - canT1).toFixed(2)}
                <sup>5&minus;k</sup> ≈ {percent(vote)}. Temperature 0 would say {greedyAnswer}{" "}every time. At the
                model&rsquo;s defaults Canberra came back {percent(canDef)} of the time. Voting helps only when the right answer is
                the most likely one. This is a majority vote, the idea behind self-consistency, where a model samples several
                reasoning paths and keeps the final answer most of them reach.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note={video.why}>
          <div className="space-y-4">
            <VideoPanel video={video} />
            <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
              <li>
                <a href={h.source} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  Holtzman et al., The Curious Case of Neural Text Degeneration
                </a>
                : figure 3 puts greedy, beam search, pure sampling, top-k and nucleus side by side on one prompt. Watch for
                where each goes wrong.
              </li>
              <li>
                <a href="https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/blob/main/generation_config.json" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  The model&rsquo;s generation_config.json
                </a>
                : the defaults a server will use unless told otherwise. Open the same file for any model you ship.
              </li>
            </ul>
          </div>
        </Fold>
      </div>

      <Fold title="Check yourself" note="Two questions. It marks itself.">
        <Check slug={lesson.slug} beats={CHECK} />
      </Fold>
    </>
  );

  return <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} lead={lead} tail={tail} />;
}
