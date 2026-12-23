"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { type BookView, fmt, minutes, secs } from "@/lib/game/teachTheBook";

/**
 * One real question about a real book, asked five ways: cold, with a better
 * prompt, with a search's passages pasted in, after training on the book,
 * and with the whole book pasted in. Each step shows what the model
 * answered and what that cost.
 */

const STAGES = ["book", "ask", "prompt", "retrieve", "finetune", "whole"] as const;
type Stage = (typeof STAGES)[number];

function Answer({ said, right }: { said: string; right: boolean }) {
  return (
    <p className={`border-l-4 px-2 py-1 text-[0.8125rem] leading-snug ${right ? "border-teal bg-teal-wash" : "border-pink bg-pink-wash"}`}>
      <span className="label text-ink-faint">It answered</span> <strong className={right ? "text-teal-text" : "text-pink-text"}>{right ? "right" : "wrong"}</strong>
      <br />
      &ldquo;{said}&rdquo;
    </p>
  );
}

function Cost({ items }: { items: [string, string][] }) {
  return (
    <dl className="text-ink-soft flex flex-wrap gap-x-3 gap-y-0.5 text-[0.75rem] leading-tight">
      {items.map(([k, val]) => (
        <div key={k} className="flex gap-1">
          <dt>{k}</dt>
          <dd className="data text-ink">{val}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AdaptReel({ view: v }: { view: BookView }) {
  const r = v.reel;
  const c = v.cells;
  const losses = v.ft.losses;
  const maxLoss = Math.max(...losses);
  const key = r.key.replace(/^./, (ch) => ch.toUpperCase());
  const caption: Record<Stage, { label: string; caption: string }> = {
    book: {
      label: "The book",
      caption: `A ${v.book.year} children's book, ${fmt(v.book.words)} words. We wrote ${v.n} questions from it, each with the sentence that answers it. Here is one, asked five ways.`,
    },
    ask: {
      label: "Ask cold",
      caption: `Asked with no book in front of it, the model answers anyway, at length and sure of itself. The book says ${key}.`,
    },
    prompt: {
      label: "Prompt",
      caption: `Add rules and three worked examples. The answer gets short${r.gaveUp ? ", and here it gives up" : ""}. A prompt changes how it answers, not what it knows.`,
    },
    retrieve: {
      label: "Retrieve",
      caption: `Search the book's ${v.passages} passages and paste the ${v.k} best matches in. ${r.passage.rank === 1 && r.passage.bm25Rank === 1 ? "Both searches put the answering passage first" : `The meaning search ranked the answering passage #${r.passage.rank}`}, so now it can read the answer.`,
    },
    finetune: {
      label: "Fine-tune",
      caption: `Or train all ${fmt(v.ft.params)} weights on the book's text: ${v.ft.passes} passes, ${minutes(v.ft.trainSeconds)} on ${v.ft.threads} CPU cores. Then ask without the book.`,
    },
    whole: {
      label: "Whole book",
      caption: `The book is ${fmt(v.book.tokens)} tokens; this model reads up to ${fmt(v.contextLimit)}. So paste it all in, read it once, keep that reading, and ask on top.`,
    },
  };
  const steps: ReelStep[] = STAGES.map((s) => {
    const n = caption[s].caption.split(/\s+/).length;
    return { ...caption[s], ms: Math.max(6000, Math.round((n / 3) * 1000) + 1500) };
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
      footnote={
        <>
          {v.model}, greedy, run in this site&rsquo;s build on {v.book.title} by {v.book.author} (Project Gutenberg, public domain).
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
            <p className="text-[0.8125rem] leading-snug font-semibold">{r.q}</p>
            {st === "book" ? (
              <div className="space-y-1.5 text-[0.8125rem] leading-snug">
                <p className="bg-paper-sunk border-ink/15 rounded-[2px] border px-2 py-1">
                  <span className="label text-ink-faint">The book says</span>
                  <br />
                  &ldquo;{r.quote}&rdquo;
                </p>
                <p className="text-ink-soft text-[0.75rem]">
                  Marked right if the answer contains <strong className="font-data">{r.key}</strong>.
                </p>
              </div>
            ) : st === "ask" ? (
              <>
                <Answer said={r.said.ask} right={r.right.ask} />
                <Cost
                  items={[
                    ["prompt", `${c.ask.medianIn} tokens`],
                    ["answer", `${c.ask.medianOut} tokens`],
                    ["time", secs(c.ask.medianMs)],
                  ]}
                />
              </>
            ) : st === "prompt" ? (
              <>
                <Answer said={r.said.examples} right={r.right.examples} />
                <Cost
                  items={[
                    ["prompt", `${c.examples.medianIn} tokens`],
                    ["answer", `${c.examples.medianOut} tokens`],
                    ["time", secs(c.examples.medianMs)],
                  ]}
                />
              </>
            ) : st === "retrieve" ? (
              <>
                <p className="bg-paper-sunk border-ink/15 rounded-[2px] border px-2 py-1 text-[0.75rem] leading-snug">
                  <span className="label text-ink-faint">Passage #{r.passage.rank}, pasted in</span>
                  <br />
                  {r.passage.pre}
                  <mark className="bg-teal-wash text-ink font-semibold">{r.passage.quote}</mark>
                  {r.passage.post}
                </p>
                <Answer said={r.said.retrieve} right={r.right.retrieve} />
                <Cost
                  items={[
                    ["prompt", `${c.retrievePlain.medianIn} tokens`],
                    ["time", secs(c.retrievePlain.medianMs)],
                    ["index, once", secs(v.indexMs)],
                  ]}
                />
              </>
            ) : st === "finetune" ? (
              <>
                <div className="flex items-end gap-2">
                  <div className="border-ink/15 bg-paper-sunk flex h-10 w-28 shrink-0 items-end gap-[2px] rounded-[2px] border p-0.5" aria-hidden="true">
                    {losses.map((l, i) => (
                      <span key={i} className="bg-blue block flex-1" style={{ height: `${Math.max(4, (100 * l) / maxLoss)}%` }} />
                    ))}
                  </div>
                  <p className="text-ink-soft text-[0.75rem] leading-tight">
                    Training loss, pass by pass: {losses[0].toFixed(2)} down to {losses.at(-1)!.toFixed(2)}. Lower means better at predicting the book&rsquo;s next token.
                  </p>
                </div>
                <Answer said={r.said.finetune} right={r.right.finetune} />
              </>
            ) : (
              <>
                <Answer said={r.said.whole} right={r.right.whole} />
                <Cost
                  items={[
                    ["prompt", `${fmt(c.whole.medianIn)} tokens`],
                    ["read once", secs(v.whole.prefillMs)],
                    ["then", `${secs(c.whole.medianMs)} a question`],
                  ]}
                />
              </>
            )}
          </div>
        ))}
      </div>
    </Reel>
  );
}
