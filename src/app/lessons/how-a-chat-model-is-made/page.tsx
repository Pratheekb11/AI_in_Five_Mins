import { readFileSync } from "node:fs";
import path from "node:path";
import { SpotTheShift } from "@/components/games/SpotTheShift";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { ChatReel } from "@/components/machines/ChatReel";
import type { CheckBeat } from "@/lib/check";
import { afterStart, type ChatData, oneIn, percent, words } from "@/lib/game/spotTheShift";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { videoFor } from "@/lib/videos";

const lesson = getLesson("how-a-chat-model-is-made")!;
const video = videoFor("how-a-chat-model-is-made")!;

export const metadata = lessonMetadata(lesson);

const full = readGameData<ChatData>("chat.json");
/* The per-request texts stay in the file for anyone checking; the page does not need them. */
const data: ChatData = { ...full, samples: [] };
const code = readFileSync(path.join(process.cwd(), "public", "code", "how-a-chat-model-is-made.py"), "utf8");

/* Every number the copy quotes, read off the shipped measurements. */
const fmt = (n: number) => n.toLocaleString("en-GB");
const w = data.weights;
const s = data.shift;
const pen = s.withPenalty;
const e = data.ends;
const r = data.recipe;
const kind = (k: string) => w.byKind.find((x) => x.kind === k)!.relative;
const mlp = ["mlp.gate_proj", "mlp.up_proj", "mlp.down_proj"].map(kind);
const blockNorms = Math.max(kind("input_layernorm"), kind("post_attention_layernorm"));
const cond = (c: string) => data.template.find((t) => t.condition === c)!;
/** "7 of 40": how many runs of a condition stopped by themselves. */
const stopped = (c: string) => `${Math.round(cond(c).stopped * cond(c).runs)} of ${cond(c).runs}`;
const firstFive = s.byPos[0];
const lastPart = s.byPos.at(-1)!;
const within3 = s.unshifted + s.marginal;
const endOfText = e.baseNext.find(([t]) => t === "<|endoftext|>")?.[1] ?? 0;
const cap = fmt(data.requests.maxLong);
/* Exercise 3: an assumed 500 tokens an example; the report gives no average. */
const ASSUMED = 500;
const postTokens = r.sftExamples * r.sftEpochs * ASSUMED;

const SOURCES: Source[] = [
  {
    title: "Qwen2.5-0.5B and Qwen2.5-0.5B-Instruct",
    publisher: "Qwen team, Alibaba Cloud, on Hugging Face",
    url: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct",
    used: `The two models compared, ${fmt(w.numbers)} numbers each: weights read straight from both files; answers run from the ONNX builds at onnx-community.`,
    licence: "Apache 2.0",
  },
  {
    title: "Qwen2.5 Technical Report",
    publisher: "Qwen team, arXiv (2024)",
    url: r.source,
    used: `The recipe: ${words(r.pretrainTokens)} tokens of pretraining; over ${words(r.sftExamples)} instruction examples for ${r.sftEpochs} passes; about ${fmt(r.dpoPairs)} preference pairs (DPO) for ${r.dpoEpochs}; then online reinforcement learning with ${r.online}.`,
  },
  {
    title: "databricks-dolly-15k",
    publisher: "Databricks (2023)",
    url: "https://huggingface.co/datasets/databricks/databricks-dolly-15k",
    used: `The ${s.answers} requests: the first ${data.requests.per} with no context and under 300 characters in each of ${data.requests.categories.length} categories, in file order.`,
    licence: "CC BY-SA 3.0",
  },
  {
    title: "The Unlocking Spell on Base LLMs: Rethinking Alignment via In-Context Learning",
    publisher: "Lin et al., ICLR (2024)",
    url: "https://arxiv.org/abs/2312.01552",
    used: "The token-shift measure: rank each of the chat model's tokens under the base model. For Llama-2-7b they found 77.7% first choices and 92.2% within the top 3; across their pairs of 7B models, about 5% to 8% further down, mostly words of style.",
  },
  {
    title: "LIMA: Less Is More for Alignment",
    publisher: "Zhou et al., NeurIPS (2023)",
    url: "https://arxiv.org/abs/2305.11206",
    used: "A 65B base model tuned on 1,000 careful examples, and the superficial alignment hypothesis: a model's knowledge comes from pretraining, and chat tuning mostly teaches the format.",
  },
  {
    title: "Training language models to follow instructions with human feedback (InstructGPT)",
    publisher: "Ouyang et al., NeurIPS (2022)",
    url: "https://arxiv.org/abs/2203.02155",
    used: "The three-step recipe chat models still follow: example answers, a reward model trained on people's rankings, then reinforcement learning.",
  },
  {
    title: "Direct Preference Optimization: Your Language Model is Secretly a Reward Model",
    publisher: "Rafailov et al., NeurIPS (2023)",
    url: "https://arxiv.org/abs/2305.18290",
    used: "Preference tuning straight from pairs of better and worse answers, with no separate reward model.",
  },
  {
    title: "DeepSeekMath (GRPO) and DeepSeek-R1",
    publisher: "Shao et al. (2024); DeepSeek-AI (2025), arXiv",
    url: "https://arxiv.org/abs/2501.12948",
    used: "GRPO, the reinforcement learning Qwen2.5 uses (arXiv 2402.03300), and reasoning training: reinforcement learning on problems whose answers can be checked.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "choice",
    prompt: "A support bot built on a base model, behind a chat template, answers and then keeps writing. What is the fix?",
    options: [
      "Raise the temperature so that it samples some other way to end",
      "Use the instruct model and stop on its own end-of-turn token",
      "Fine-tune the base model on all of your product manuals first",
    ],
    answer: 1,
    because: `Ending a turn is learned in chat training. After a finished answer the chat model gave its end-of-turn marker ${percent(e.chat.median)} in the middle case; the base model, ${oneIn(e.base.median)}. Within ${cap} tokens the chat model stopped by itself in ${stopped("chat-template")} requests; the base model behind the template, in ${stopped("base-template")}.`,
  },
  {
    kind: "match",
    prompt: "Match each stage or part to what it gives a chat model.",
    pairs: [
      { left: "pretraining", right: "the facts and the grammar" },
      { left: "instruction tuning", right: "the shape of a helpful reply" },
      { left: "preference tuning", right: "a lean toward the answer people rate higher" },
      { left: "chat template", right: "markers where each turn opens and closes" },
    ],
    because: `${percent(s.unshifted)} of the chat model's tokens were the base model's first choice too: what it says comes mostly from pretraining. Tuning moved the openings and the voice, and taught it to close the turn.`,
  },
];

export default function HowAChatModelIsMadeLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Spot the shift",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            A chat model is a base model, <span className="text-blue-text">nudged</span>
          </h1>
          <p className="text-ink-soft max-w-[62ch] text-[0.9375rem] leading-snug [text-wrap:pretty]">
            Every model so far learned one thing: guess the next token. So where does a helpful assistant come
            from? Here are two real published models, the same one before and after chat training, run in this
            site&rsquo;s build.
          </p>
          <ChatReel data={data} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      selfAdvance: true,
      node: <SpotTheShift data={data} />,
    },
  ];

  const lead = (
    <section aria-labelledby="chat-rules" className="plate prose-measure mx-auto space-y-3 p-4 sm:p-5">
      <h2 id="chat-rules" className="display-md">
        What it means on Monday
      </h2>
      <ul className="space-y-2 text-[0.9375rem] leading-snug">
        <li>
          <strong>Put the instruct model behind a chat, not the base model.</strong> Writing up to {cap}{" "}
          tokens, the chat model ended its turn by itself in {stopped("chat-template")} requests. The base model,
          behind the same template, in {stopped("base-template")}; the rest ran to the limit, often repeating
          itself. The base model is for continuing text, and for tuning your own.
        </li>
        <li>
          <strong>Use the model&rsquo;s own template, and stop on its end-of-turn token.</strong> After a finished
          answer the chat model gave that token {percent(e.chat.median)} in the middle case. It is how the model
          says it is done; a server that does not stop on it lets the model run on.
        </li>
        <li>
          <strong>Know your generation settings.</strong>{" "}This Instruct model&rsquo;s own config quietly adds a
          repetition penalty of {pen.penalty}. With it on, {percent(pen.unshifted)}{" "}of its tokens were the base
          model&rsquo;s first choice; with it off, {percent(s.unshifted)}. Defaults shipped with a model change
          what it writes; read them.
        </li>
        <li>
          <strong>Tuning changes the voice more than the knowledge.</strong> {percent(s.unshifted)}{" "}of the chat
          model&rsquo;s tokens were the base model&rsquo;s first choice too, {percent(within3)} in its top three.
          The changes bunch at the start: in {s.openers.asAn} of {s.answers}{" "}answers it opened &ldquo;As an AI
          language model&rdquo;, where the base model would have started otherwise. Lin et al. and LIMA reach the
          same view on bigger models. When facts are missing or wrong, give them in the prompt; tune for format
          and tone.
        </li>
        <li>
          <strong>It is a nudge, made with little data.</strong> All of chat training moved the weights{" "}
          {percent(w.relative)}, measured against their size, on far fewer tokens than pretraining (exercise 3).
          Your own fine-tune starts from where the model already is.
        </li>
      </ul>
      <p className="label text-ink-faint pt-1">The same words a paper uses</p>
      <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[0.875rem] leading-snug sm:grid-cols-[auto_1fr] sm:gap-y-1">
        <dt className="font-semibold max-sm:mt-1.5">base model</dt>
        <dd>a <em>pretrained</em> model; on model hubs, the name without &ldquo;Instruct&rdquo; or &ldquo;Chat&rdquo;</dd>
        <dt className="font-semibold max-sm:mt-1.5">chat training</dt>
        <dd><em>post-training</em> or <em>alignment</em>: SFT, then RLHF, DPO or another kind of RL</dd>
        <dt className="font-semibold max-sm:mt-1.5">example answers</dt>
        <dd><em>supervised fine-tuning</em> (SFT), also <em>instruction tuning</em></dd>
        <dt className="font-semibold max-sm:mt-1.5">better and worse pairs</dt>
        <dd><em>preference data</em>: chosen and rejected answers</dd>
        <dt className="font-semibold max-sm:mt-1.5">the markers</dt>
        <dd>the <em>chat template</em>; its end-of-turn token is a <em>stop token</em> or EOS</dd>
        <dt className="font-semibold max-sm:mt-1.5">always its top choice</dt>
        <dd><em>greedy decoding</em></dd>
      </dl>
    </section>
  );

  const tail = (
    <>
      <div data-section="deeper" className="space-y-4">
        <Fold title="The maths, step by step" note="The three training stages, and how each measurement works.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. Instruction tuning is the same loss.</strong>{" "}Conversations are laid out in the template, and
              the model is trained to guess the next token exactly as in pretraining, usually with only the
              assistant&rsquo;s tokens counting towards the loss, end-of-turn marker included. Qwen2.5 used over{" "}
              {words(r.sftExamples)}{" "}examples, {r.sftEpochs} passes.
            </p>
            <p>
              <strong>2. Preference tuning compares two answers.</strong>{" "}For a prompt x with a better answer y
              <sub>w</sub> and a worse one y<sub>l</sub>, DPO lowers &minus;log σ(β[(log π(y<sub>w</sub>|x) &minus; log
              π<sub>ref</sub>(y<sub>w</sub>|x)) &minus; (log π(y<sub>l</sub>|x) &minus; log π<sub>ref</sub>(y
              <sub>l</sub>|x))]): raise the better answer&rsquo;s chance, relative to the model before this stage,
              more than the worse one&rsquo;s. β sets how far it may stray. Qwen2.5: about {fmt(r.dpoPairs)} pairs,{" "}
              {r.dpoEpochs} pass. Then {r.online}: write several answers to a prompt, score each with a reward model
              trained on preferences, and push up the ones that beat the group&rsquo;s average. Reasoning models add
              reinforcement learning on problems with checkable answers, such as maths; this 0.5B model is not one.
            </p>
            <p>
              <strong>3. How far the weights moved.</strong>{" "}Take the difference of every pair of numbers, square,
              add up, take the root, and divide by the same for the base model&rsquo;s numbers: √Σ(chat &minus;
              base)² / √Σ base². Over all {fmt(w.numbers)}: {percent(w.relative)}. Only {percent(w.unchanged)} came
              through exactly unchanged. The token table moved most, {percent(kind("embed_tokens"))}, then the small
              net in each block, {percent(Math.min(...mlp))} to {percent(Math.max(...mlp))}; the attention keys moved{" "}
              {percent(kind("self_attn.k_proj"))}, and the norms inside the blocks at most {percent(blockNorms)}.
            </p>
            <p>
              <strong>4. Token shift.</strong>{" "}The chat model answered each request with the template, always taking
              its top choice. Then the base model read the same template and answer, and at each token we asked
              where it ranked the chat model&rsquo;s pick. Over {fmt(s.tokens)} tokens: first choice{" "}
              {percent(s.unshifted)}, second or third {percent(s.marginal)}, further down {percent(s.shifted)}. With
              the model&rsquo;s default repetition penalty of {pen.penalty}, which pushes it off words it has already
              used, the same measure gave {percent(pen.unshifted)}, {percent(pen.marginal)} and {percent(pen.shifted)}.
              Lin et al. found 77.7% first choices for Llama-2-7b. Further down, by place in the answer: the first{" "}
              {firstFive.to}{" "}tokens {percent(firstFive.shifted)}; after the 100th, {percent(lastPart.shifted)}. The
              very first token was further down in {s.openers.shifted} of {s.answers} answers.
            </p>
            <p>
              <strong>5. Stopping.</strong>{" "}At the end of each answer that finished, {e.answers} of {s.answers}, we
              read off each model&rsquo;s chance for the next token. The chat model&rsquo;s end-of-turn marker:{" "}
              {percent(e.chat.median)} in the middle case, never below {percent(e.chat.min)}. The base model&rsquo;s:{" "}
              {oneIn(e.base.median)}, at most {oneIn(e.base.max)}. Its own end-of-text token, the one that ends a
              document, was its first choice at {endOfText} of {e.answers} ends; with the marker, {percent(e.baseAny.median)}{" "}
              in the middle case. Writing its own answers, up to {cap} tokens: given plain text it stopped by itself
              in {stopped("base-raw")} requests, behind the template in {stopped("base-template")}, and{" "}
              {data.echoes.echoed}{" "}times it wrote the template&rsquo;s system line back out.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Both models in PyTorch, on any question you like. About a 2 GB download.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It downloads both models from Hugging Face, prints how far the weights moved, has the chat model
              answer a question, and marks each token the way the game does: [square brackets] for further down the
              base model&rsquo;s list, {"{"}braces{"}"}{" "}for its second or third choice. Pass your own question as
              an argument. It runs in float32 on a CPU, so expect a few minutes; tiny differences in arithmetic from
              the page&rsquo;s ONNX runtime can change a word or two.{" "}
              <a href="/code/how-a-chat-model-is-made.py" download className="underline underline-offset-2">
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
              The chat model&rsquo;s answers averaged {Math.round(s.meanTokens)}{" "}tokens. About how many of
              those would be further down the base model&rsquo;s list, and where?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                {percent(s.shifted)} × {Math.round(s.meanTokens)} ≈ {Math.round(s.shifted * s.meanTokens)} tokens. They
                are likelier near the start: {percent(firstFive.shifted)} of the first {firstFive.to} tokens, against{" "}
                {percent(afterStart(data))} of the rest.
              </details>
            </li>
            <li>
              A colleague plans to fine-tune on your 2,000 product pages so the model knows your prices. What does
              this chapter suggest instead?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                Chat training mostly changed how the model opens, sounds and stops; most of what it said, the base
                model would have said, and Lin et al. and LIMA found the same. Put the prices in the prompt, fetched
                for each question (retrieval). Fine-tune when you need a format or a tone the prompt cannot get.
              </details>
            </li>
            <li>
              Suppose each of Qwen2.5&rsquo;s {words(r.sftExamples)} instruction examples averaged {ASSUMED} tokens
              (a guess; the report gives no average). Over {r.sftEpochs} passes, what share is that of its{" "}
              {words(r.pretrainTokens)}{" "}pretraining tokens?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                {words(r.sftExamples)} × {r.sftEpochs} × {ASSUMED} = {words(postTokens)} tokens; ÷{" "}
                {words(r.pretrainTokens)} ≈ {((100 * postTokens) / r.pretrainTokens).toFixed(3)}%. Even at ten times
                the guess, well under 1%. Chat training is a small amount of training on top of a very large one.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note={video.why}>
          <div className="space-y-4">
            <VideoPanel video={video} />
            <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
              <li>
                <a href="https://www.youtube.com/watch?v=bZQun8Y4L2A" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  Karpathy, State of GPT
                </a>
                : the same pipeline in 45 minutes, as of 2023. Watch for why base models are not assistants and
                how a reward model is trained from rankings.
              </li>
              <li>
                <a href="https://arxiv.org/abs/2312.01552" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  Lin et al., The Unlocking Spell on Base LLMs
                </a>
                : this chapter&rsquo;s token-shift measure, and a base model made to chat with three examples in
                the prompt and no tuning at all.
              </li>
              <li>
                <a href="https://arxiv.org/abs/2305.18290" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  Rafailov et al., Direct Preference Optimization
                </a>
                : section 4 derives the loss in maths fold 2 from the reward-model recipe.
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
