"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import type { LossData } from "@/lib/game/shipWhich";

/**
 * Accuracy and loss read off the same three held-out texts, which stay on
 * screen while training runs on: one spam, one real text, one text the
 * collection labels spam that the filter keeps calling real. Each bar is the
 * filter's spam probability at that checkpoint; the line is 50%.
 */

const STAGES = ["side", "charge", "on", "over"] as const;
type Stage = (typeof STAGES)[number];
const PASSES: Record<Stage, number> = { side: 100, charge: 100, on: 1000, over: 3000 };

/** What loss charges one text: minus the log of the probability on the truth. */
const charge = (p: number, spam: boolean) => -Math.log(spam ? p : 1 - p);
const pct = (p: number) => {
  const v = p * 100;
  return v >= 99.9 || v <= 0.1 ? `${v.toFixed(2)}%` : `${v.toFixed(1)}%`;
};

export function LossReel({ data }: { data: LossData }) {
  const at = (passes: number) => data.checkpoints.indexOf(passes);
  const run = (passes: number) => data.runs.plain.find((p) => p.passes === passes)!.test;
  const [a, b] = [run(1000), run(3000)];
  const missed = data.examples.find((x) => x.role === "missed")!;
  const caption: Record<Stage, { label: string; caption: string }> = {
    side: {
      label: "Accuracy",
      caption: `Three real held-out texts, and a spam filter after 100 passes of training. Each bar is how likely it thinks the text is spam. Accuracy asks one thing per text: which side of the 50% line? Two of three are right.`,
    },
    charge: {
      label: "Loss",
      caption: `Loss asks how much it bet on the truth, and charges more the less it bet: minus the log of that probability. A sure right answer costs almost nothing; a sure wrong one costs a lot. Training lowers the average charge.`,
    },
    on: {
      label: "1,000 passes",
      caption: `Train on. The two right answers grow surer and their charges fall, while the wrong one's climbs. Over all 1,115 held-back texts, loss fell from ${run(100).loss.toFixed(4)} to ${a.loss.toFixed(4)}. Accuracy on these three cannot see any of it: still two of three.`,
    },
    over: {
      label: "3,000 passes",
      caption: `The wrong one grows surer too: ${pct(1 - missed.p[at(3000)])} sure the text it misses is not spam. Over all 1,115 held-back texts, accuracy rose from ${a.accuracy.toFixed(2)}% to ${b.accuracy.toFixed(2)}% while loss rose from ${a.loss.toFixed(4)} to ${b.loss.toFixed(4)}. They disagree, and loss is the one training sees.`,
    },
  };
  const steps: ReelStep[] = STAGES.map((s, i) => {
    const words = caption[s].caption.split(/\s+/).length;
    return { ...caption[s], ms: Math.max(4400, Math.round((words / 3.5) * 1000) + 1200) + (i === STAGES.length - 1 ? 2000 : 0) };
  });
  const { ref, at: step, go } = useReel(steps);
  const stage: Stage = STAGES[step] ?? STAGES[0];
  const k = at(PASSES[stage]);
  const showCharge = stage !== "side";
  const right = data.examples.filter((x) => (x.p[k] > 0.5) === x.spam).length;
  const total = data.examples.reduce((s, x) => s + charge(x.p[k], x.spam), 0);

  return (
    <Reel
      steps={steps}
      at={step}
      frameRef={ref}
      onPick={go}
      tone={stage === "over" ? "bad" : undefined}
      footnote={
        <>
          Real texts and real probabilities: logistic regression on which words
          appear, SMS Spam Collection, the same 1,115 held-back texts as every
          number in this chapter. The third text is labelled spam in the
          collection.
        </>
      }
    >
      <div className="space-y-2 p-1">
        <p className="label text-ink-faint">after {PASSES[stage].toLocaleString("en-GB")} passes</p>
        {data.examples.map((x) => {
          const p = x.p[k];
          const ok = p > 0.5 === x.spam;
          return (
            <div key={x.role} className="border-ink/20 rounded-[2px] border p-2">
              <p className="line-clamp-2 text-[0.8125rem] leading-snug">{x.body}</p>
              <div className="mt-1.5 flex items-center gap-2">
                <span className={`label w-12 shrink-0 ${x.spam ? "text-pink-text" : "text-teal-text"}`}>
                  {x.spam ? "spam" : "real"}
                </span>
                <div className="bg-paper-sunk relative h-3 grow">
                  <div className="bg-pink absolute inset-y-0 left-0 transition-[width] duration-700" style={{ width: `${p * 100}%` }} />
                  <div className="bg-ink absolute inset-y-[-3px] left-1/2 w-px" aria-hidden />
                </div>
                <span className="data w-14 shrink-0 text-right text-[0.75rem]">{pct(p)}</span>
              </div>
              <p className="data mt-1 flex justify-between text-[0.75rem]">
                <span className={ok ? "text-teal-text" : "text-pink-text"}>{ok ? "right side" : "wrong side"}</span>
                <span className={`transition-opacity duration-500 ${showCharge ? "opacity-100" : "opacity-0"}`}>
                  loss charges {charge(p, x.spam).toFixed(2)}
                </span>
              </p>
            </div>
          );
        })}
        <div className="data grid grid-cols-2 gap-2 text-[0.8125rem]">
          <p className="border-ink/20 rounded-[2px] border p-2">
            accuracy <strong>{right} of 3</strong>
          </p>
          <p className={`border-ink/20 rounded-[2px] border p-2 transition-opacity duration-500 ${showCharge ? "opacity-100" : "opacity-30"}`}>
            total loss <strong>{showCharge ? total.toFixed(2) : "?"}</strong>
          </p>
        </div>
      </div>
    </Reel>
  );
}
