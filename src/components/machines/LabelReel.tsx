"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import type { LabelsData } from "@/lib/game/labelBudget";

/**
 * Where a label comes from, told on one real message that changes in place:
 * a person stamps it (supervised), the stamp goes and the messages fall into
 * groups (unsupervised), a word is hidden and becomes its own label
 * (self-supervised), then a few stamps on top of free labels.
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
  const first = data.curve[0];
  const caption: Record<Stage, { label: string; caption: string }> = {
    stamp: {
      label: "Supervised",
      caption: `A real text message, and its label: spam. Every one of the ${fmt(data.split.train + data.split.test)} messages in this collection came labelled by people. Learning from labelled examples is supervised learning. The labels cost people's time.`,
    },
    groups: {
      label: "Unsupervised",
      caption: `Take the labels away and sort ${fmt(data.split.train)} messages into two groups by what their words mean: unsupervised learning. The groups are real, but neither one is the spam: ${Math.round(two.spamShare[0])}% and ${Math.round(two.spamShare[1])}%.`,
    },
    hidden: {
      label: "Self-supervised",
      caption: `Hide a word and ask for it back. The answer was in the text all along, so the label is free: self-supervised learning. Chatbots learn to write this way, guessing the next word billions of times. The word meanings used next came from 6 billion words, each word's neighbours its label.`,
    },
    together: {
      label: "Together",
      caption: `Now give a model just ${first.labelled} labelled messages. Learning from them alone, it makes ${first.wordsMistakes} mistakes on ${fmt(data.split.test)} new messages. Start it from those free word meanings and it makes ${first.meaningsMistakes}.`,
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
          The message and the counts are real: SMS Spam Collection, 1,115
          messages held back for testing. Groups by k-means on GloVe word
          meanings.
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
                  {stage === "together" ? word : "?".repeat(Math.min(word.length, 8))}
                </span>
                {msg.slice(cut + word.length)}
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
            {stage === "together" ? "the free label and a person's label, together" : "label: the hidden word, free"}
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
              <div className="bg-paper-sunk mt-1 h-2 w-full">
                <div className="bg-pink h-2 transition-[width] duration-700" style={{ width: `${stage === "groups" ? two.spamShare[i] : 0}%` }} />
              </div>
              <p className="data text-pink-text mt-0.5 text-[0.75rem]">{Math.round(two.spamShare[i])}% spam</p>
            </div>
          ))}
        </div>

        <div
          className={`grid grid-cols-2 gap-2 transition-opacity duration-500 ${stage === "together" ? "opacity-100" : "opacity-30"}`}
          aria-hidden={stage !== "together"}
        >
          <div className="border-ink/20 rounded-[2px] border p-2">
            <p className="label text-ink-faint">{first.labelled} labels alone</p>
            <p className="data text-blue-text text-[1.25rem] font-bold">{stage === "together" ? first.wordsMistakes : "?"}</p>
            <p className="text-ink-faint text-[0.75rem]">mistakes</p>
          </div>
          <div className="border-ink/20 rounded-[2px] border p-2">
            <p className="label text-ink-faint">{first.labelled} labels, pretrained</p>
            <p className="data text-pink-text text-[1.25rem] font-bold">{stage === "together" ? first.meaningsMistakes : "?"}</p>
            <p className="text-ink-faint text-[0.75rem]">mistakes</p>
          </div>
        </div>
      </div>
    </Reel>
  );
}
