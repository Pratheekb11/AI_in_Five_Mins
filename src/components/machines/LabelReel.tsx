"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import type { LabelsData } from "@/lib/game/labelBudget";

/**
 * Where a label comes from, told on one real message that changes in place:
 * a person stamps it (supervised), the stamp goes and the messages fall into
 * groups (unsupervised), the text is cut before a word and the word becomes
 * its own label (self-supervised), then a person's stamp on top of free labels.
 * The game then asks the same question of other cases.
 */

const STAGES = ["stamp", "groups", "hidden", "together"] as const;
type Stage = (typeof STAGES)[number];

/** The word to hide, by rule: the longest run of letters in the message. */
export function hiddenWord(body: string): string {
  const words = body.match(/[A-Za-z]+/g) ?? [];
  return words.reduce((a, b) => (b.length > a.length ? b : a), "");
}

const fmt = (n: number) => n.toLocaleString("en-GB");

export function LabelReel({ data }: { data: LabelsData }) {
  const msg = data.examples.spam.body;
  const word = hiddenWord(msg);
  const cut = msg.indexOf(word);
  const two = data.groups["2"];
  const caption: Record<Stage, { label: string; caption: string }> = {
    stamp: {
      label: "Supervised",
      caption: `A real text message, and its label: spam. Every one of the ${fmt(data.split.train + data.split.test)} messages here carries a label: spam picked out by hand from people's complaints on a phone forum, real texts taken from collections of everyday messages. Learning from labelled examples is supervised learning. Labels cost people's time.`,
    },
    groups: {
      label: "Unsupervised",
      caption: `Take the labels away and sort ${fmt(data.split.train)} messages into two groups by what their words mean: unsupervised learning. You get groups. Checked against the labels afterwards, one group is ${two.spamShare[0]}% spam and the other ${two.spamShare[1]}%: a direction, not a spam filter. What a group means, nothing in the data says; a person does.`,
    },
    hidden: {
      label: "Self-supervised",
      caption: `Cut the text before a word and ask for the next one. The answer was in the text all along, so the label is free: self-supervised learning. Chatbots learn to write this way, guessing the next word billions of times.`,
    },
    together: {
      label: "Both",
      caption: `Most real systems mix them: a model pretrained on huge amounts of text, mostly without labels, then something small trained on top with a few people's labels. How many labels you can afford decides how much that start is worth.`,
    },
  };
  const steps: ReelStep[] = STAGES.map((s, i) => {
    const words = caption[s].caption.split(/\s+/).length;
    return { ...caption[s], ms: Math.max(4400, Math.round((words / 3.5) * 1000) + 1200) + (i === STAGES.length - 1 ? 2000 : 0) };
  });
  const { ref, at, go } = useReel(steps);
  const stage: Stage = STAGES[at] ?? STAGES[0];
  const hide = stage === "hidden" || stage === "together";

  return (
    <Reel
      steps={steps}
      at={at}
      frameRef={ref}
      onPick={go}
      tone={stage === "together" ? "good" : undefined}
      footnote={
        <>
          The message and the group sizes are real: SMS Spam Collection.
          Groups by k-means, with no labels, on each message as 384 numbers
          from a pretrained text encoder.
        </>
      }
    >
      <div className="space-y-3 p-1">
        <div className="plate relative px-3 py-3 text-[0.9375rem] leading-snug sm:px-4">
          <p className="pr-16">
            {hide ? (
              <>
                {msg.slice(0, cut)}
                <span className="bg-yellow-wash text-yellow-text border-yellow/50 inline-block rounded-[2px] border px-1 font-semibold">
                  {stage === "together" ? word : "?".repeat(word.length)}
                </span>
                <span className={stage === "together" ? "" : "opacity-20"}>{msg.slice(cut + word.length)}</span>
              </>
            ) : (
              msg
            )}
          </p>
          <span
            className={`label absolute right-2 top-2 rounded-[2px] border px-1.5 py-0.5 transition-opacity duration-500 ${
              stage === "stamp" || stage === "together"
                ? "border-pink/60 text-pink-text bg-pink-wash opacity-100"
                : "opacity-0"
            }`}
          >
            spam
          </span>
          <p className={`label text-ink-faint mt-2 transition-opacity duration-500 ${hide ? "opacity-100" : "opacity-0"}`}>
            {stage === "together" ? "the free label and a person's label, together" : "label: the next word, free"}
          </p>
        </div>

        <div
          className={`grid grid-cols-2 gap-2 transition-opacity duration-500 ${stage === "groups" ? "opacity-100" : "opacity-30"}`}
          aria-hidden={stage !== "groups"}
        >
          {two.sizes.map((size, i) => (
            <div key={i} className="border-ink/20 rounded-[2px] border p-2">
              <p className="label text-ink-faint">Group {i + 1}</p>
              <p className="data text-[0.8125rem]">{fmt(size)} messages</p>
              <p className="text-ink-faint mt-0.5 text-[0.75rem]">no name, no label</p>
              <p className="data text-pink-text mt-0.5 text-[0.75rem]">{two.spamShare[i]}% spam, checked later</p>
            </div>
          ))}
        </div>

      </div>
    </Reel>
  );
}
