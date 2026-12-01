"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { type LossData, truthP } from "@/lib/game/costOfSure";

/**
 * Accuracy and loss on the same three held-out texts, then on two whole
 * filters that disagree, then the texts that carry the loss. Each bar is the
 * word filter's spam probability; the line is 50%.
 */

const STAGES = ["side", "charge", "disagree", "costliest"] as const;
type Stage = (typeof STAGES)[number];

const pct = (p: number) => {
  const v = p * 100;
  return v >= 99.95 || v < 0.05 ? `${v.toFixed(2)}%` : `${v.toFixed(1)}%`;
};
const short = (s: string, n = 70) => (s.length > n ? `${s.slice(0, s.lastIndexOf(" ", n))}…` : s);

export function LossReel({ data }: { data: LossData }) {
  const by = Object.fromEntries(data.models.map((m) => [m.id, m]));
  const [words, bayes] = [by.words, by.bayes];
  const worst = data.reel.reduce((a, x) => (x.loss > a.loss ? x : a));
  const jokes = data.costliest.filter((x) => x.joke).length;
  const share = Math.round(data.costliestShare * 100);
  const n = data.split.test.toLocaleString("en-GB");
  const caption: Record<Stage, { label: string; caption: string }> = {
    side: {
      label: "Accuracy",
      caption: `Three real texts a spam filter never saw. Each bar is how sure it is the text is spam. Accuracy asks one thing: which side of the 50% line? Two of three are right.`,
    },
    charge: {
      label: "Loss",
      caption: `Loss asks how much it bet on the truth, and charges minus the log of that bet. Sure and right costs almost nothing; sure and wrong costs ${worst.loss.toFixed(2)}. Training lowers the average charge.`,
    },
    disagree: {
      label: "Disagree",
      caption: `On all ${n} texts, naive Bayes is more accurate than the word filter, yet its loss is higher: ${Math.round(bayes.lossFromWrong * 100)}% of it comes from its ${data.split.testSpam - bayes.caught + bayes.falseAlarms} mistakes, ${bayes.sureWrong} of them over 99% sure.`,
    },
    costliest: {
      label: "Read the top",
      caption: `Sort all ${n} by loss and read the top. Five texts carry ${share}% of it, and ${jokes} are jokes between friends that the collection labels spam. When loss jumps, read these before touching the model.`,
    },
  };
  const steps: ReelStep[] = STAGES.map((s, i) => {
    const w = caption[s].caption.split(/\s+/).length;
    return { ...caption[s], ms: Math.max(4400, Math.round((w / 3.5) * 1000) + 1200) + (i === STAGES.length - 1 ? 2000 : 0) };
  });
  const { ref, at: step, go } = useReel(steps);
  const stage: Stage = STAGES[step] ?? STAGES[0];
  const showCharge = stage !== "side";
  const right = data.reel.filter((x) => truthP(x) > 0.5).length;
  const mean = data.reel.reduce((s, x) => s + x.loss, 0) / data.reel.length;

  return (
    <Reel
      steps={steps}
      at={step}
      frameRef={ref}
      onPick={go}
      tone={stage === "costliest" ? "bad" : undefined}
      footnote={
        <>
          Real texts and real probabilities: logistic regression on which words
          appear, SMS Spam Collection, scored on the same {n} held-back texts as
          every number in this chapter. The jokes were picked out by reading.
        </>
      }
    >
      {stage === "disagree" ? (
        <div className="space-y-2 p-1">
          <p className="label text-ink-faint">all {n} held-back texts</p>
          {[words, bayes].map((m) => (
            <div key={m.id} className="border-ink/20 rounded-[2px] border p-2">
              <p className="text-[0.875rem] font-semibold">{m.label}</p>
              <dl className="data mt-1 grid grid-cols-2 gap-x-3 text-[0.8125rem]">
                <dt className="text-ink-faint">accuracy</dt>
                <dd className={m === bayes ? "text-teal-text font-bold" : ""}>{m.accuracy.toFixed(2)}%</dd>
                <dt className="text-ink-faint">average loss</dt>
                <dd className={m === bayes ? "text-pink-text font-bold" : ""}>{m.loss.toFixed(3)}</dd>
                <dt className="text-ink-faint">loss from its mistakes</dt>
                <dd>{Math.round(m.lossFromWrong * 100)}%</dd>
              </dl>
            </div>
          ))}
        </div>
      ) : stage === "costliest" ? (
        <div className="space-y-1.5 p-1">
          <p className="label text-ink-faint">the five costliest of {n}</p>
          {data.costliest.map((x) => (
            <div key={x.body} className="border-ink/20 flex items-start gap-2 rounded-[2px] border p-1.5">
              <span className="data text-pink-text w-10 shrink-0 text-[0.8125rem] font-bold">{x.loss.toFixed(2)}</span>
              <p className="grow text-[0.8125rem] leading-snug">{short(x.body)}</p>
              {x.joke && <span className="label text-yellow-text shrink-0">joke</span>}
            </div>
          ))}
          <p className="data text-[0.8125rem]">
            labelled spam, all five · {share}% of the loss
          </p>
        </div>
      ) : (
        <div className="space-y-2 p-1">
          {data.reel.map((x) => {
            const ok = truthP(x) > 0.5;
            return (
              <div key={x.body} className="border-ink/20 rounded-[2px] border p-2">
                <p className="line-clamp-2 text-[0.875rem] leading-snug">{x.body}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className={`label w-10 shrink-0 ${x.spam ? "text-pink-text" : "text-teal-text"}`}>
                    {x.spam ? "spam" : "real"}
                  </span>
                  <div className="bg-paper-sunk relative h-3 grow">
                    <div className="bg-pink absolute inset-y-0 left-0" style={{ width: `${x.p * 100}%` }} />
                    <div className="bg-ink absolute inset-y-[-3px] left-1/2 w-px" aria-hidden />
                  </div>
                  <span className="data w-14 shrink-0 text-right text-[0.8125rem]">{pct(x.p)}</span>
                </div>
                <p className="data mt-1 flex justify-between text-[0.8125rem]">
                  <span className={ok ? "text-teal-text" : "text-pink-text"}>{ok ? "right side" : "wrong side"}</span>
                  <span className={`transition-opacity duration-500 ${showCharge ? "opacity-100" : "opacity-0"}`}>
                    loss {x.loss.toFixed(2)}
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
              average loss <strong>{showCharge ? mean.toFixed(2) : "?"}</strong>
            </p>
          </div>
        </div>
      )}
    </Reel>
  );
}
