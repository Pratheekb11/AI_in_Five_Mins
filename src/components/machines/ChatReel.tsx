"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { type ChatData, clip, markers, words } from "@/lib/game/spotTheShift";

/**
 * How a chat model is made, on one real request. First the published
 * recipe; then what the chat model actually reads (the template); then the
 * same request given to the base model as plain text; then the chat model's
 * answer, which ends by itself.
 */

const STAGES = ["recipe", "template", "base", "chat"] as const;
type Stage = (typeof STAGES)[number];

const fmt = (n: number) => n.toLocaleString("en-GB");

function Recipe({ data }: { data: ChatData }) {
  const r = data.recipe;
  const steps = [
    {
      name: "Pretraining",
      what: `next token, over ${words(r.pretrainTokens)} tokens of text`,
      ink: "border-ink/30",
    },
    {
      name: "Instruction tuning",
      what: `over ${words(r.sftExamples)} example answers, ${r.sftEpochs} passes`,
      ink: "border-blue",
    },
    {
      name: "Preference tuning",
      what: `${fmt(r.dpoPairs)} pairs of a better and a worse answer`,
      ink: "border-blue",
    },
    {
      name: "Reinforcement learning",
      what: "its own answers, graded by a scoring model",
      ink: "border-blue",
    },
  ];
  return (
    <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
      {steps.map((s, i) => (
        <li
          key={s.name}
          className={`bg-paper-raised rounded-[2px] border-2 p-2 ${s.ink}`}
        >
          <p className="label text-ink-faint">
            {i === 0 ? "base model" : "post-training"}
          </p>
          <p className="text-[0.875rem] leading-tight font-semibold">
            {s.name}
          </p>
          <p className="text-ink-soft text-[0.75rem] leading-snug">{s.what}</p>
        </li>
      ))}
    </ol>
  );
}

function Template({ data }: { data: ChatData }) {
  return (
    <pre className="font-data bg-paper-sunk border-ink/15 rounded-[2px] border p-2 text-[0.75rem] leading-snug whitespace-pre-wrap">
      {markers(data.example.templateText).map((p, i) =>
        p.special ? (
          <span key={i} className="bg-yellow-wash text-yellow-text font-bold">
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
      <span className="text-ink-faint">…</span>
    </pre>
  );
}

function Said({ who, text, end }: { who: string; text: string; end?: string }) {
  return (
    <div className="bg-paper-sunk border-ink/15 rounded-[2px] border p-2">
      <p className="label text-ink-faint">{who}</p>
      <p className="text-[0.8125rem] leading-snug whitespace-pre-wrap">
        {text}
        {end ? (
          <span className="bg-yellow-wash text-yellow-text font-data ml-1 text-[0.75rem] font-bold">
            {end}
          </span>
        ) : null}
      </p>
    </div>
  );
}

export function ChatReel({ data }: { data: ChatData }) {
  const caption: Record<Stage, { label: string; caption: string }> = {
    recipe: {
      label: "Recipe",
      caption: `A chat model is made in stages. Pretraining, guessing the next token over ${words(data.recipe.pretrainTokens)} tokens of text, makes a base model. Post-training then shows it example answers, pairs of better and worse answers, and finally scores its own answers. This is ${data.models.chat}'s published recipe.`,
    },
    template: {
      label: "Template",
      caption:
        "There is no chat window inside. The model reads one long text: markers open and close each turn, and a default system line comes first. Its answer is whatever it writes after the word assistant.",
    },
    base: {
      label: "Base",
      caption: `The same text, given to the base model, ${data.models.base}. It has only ever learned to continue text. It answers, and then, with no end-of-turn marker learned, carries on.`,
    },
    chat: {
      label: "Chat",
      caption:
        "The chat model, reading the template, answers in an assistant's voice and then writes the end-of-turn marker itself. How much of this did chat training add? The game measures it.",
    },
  };
  const steps: ReelStep[] = STAGES.map((s) => {
    const n = caption[s].caption.split(/\s+/).length;
    return {
      ...caption[s],
      ms: Math.max(5000, Math.round((n / 2.5) * 1000) + 2000),
    };
  });
  const { ref, at: step, go, paused, togglePause } = useReel(steps);
  const stage: Stage = STAGES[step] ?? STAGES[0];

  return (
    <Reel
      steps={steps}
      at={step}
      frameRef={ref}
      onPick={go}
      paused={paused}
      onTogglePause={togglePause}
      tone={undefined}
      footnote={
        <>
          Both models run in this site&rsquo;s build, each always taking its top
          choice, on a request from databricks-dolly-15k. Yellow marks the
          template&rsquo;s special markers. Recipe from the Qwen2.5 technical
          report.
        </>
      }
    >
      <div className="grid">
        {STAGES.map((st) => (
          <div
            key={st}
            aria-hidden={st === stage ? undefined : true}
            inert={st === stage ? undefined : true}
            className={`min-w-0 space-y-2 [grid-area:1/1] ${st === stage ? "" : "pointer-events-none invisible"}`}
          >
            <Face data={data} stage={st} />
          </div>
        ))}
      </div>
    </Reel>
  );
}

function Face({ data, stage }: { data: ChatData; stage: Stage }) {
  const ex = data.example;
  const answer = ex.pieces.join("");
  return (
    <>
      {stage === "recipe" ? (
        <Recipe data={data} />
      ) : stage === "template" ? (
        <Template data={data} />
      ) : stage === "base" ? (
        <>
          <p className="text-[0.875rem] font-semibold">{ex.instruction}</p>
          <Said
            who={`${data.models.base}, with the template`}
            text={clip(ex.baseTemplate.replace(/\s+/g, " "), 300)}
          />
        </>
      ) : (
        <>
          <p className="text-[0.875rem] font-semibold">{ex.instruction}</p>
          <Said
            who={`${data.models.chat}, with the template`}
            text={answer.length <= 560 ? answer.trim() : clip(answer, 560)}
            end={answer.length <= 560 ? "<|im_end|>" : undefined}
          />
        </>
      )}
    </>
  );
}
