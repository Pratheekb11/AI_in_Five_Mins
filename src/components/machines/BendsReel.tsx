"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { type FitLine, ScatterFit } from "@/components/machines/ScatterFit";
import { type BendsData, fitOf, fmtMiss, type ReelModelId } from "@/lib/game/enoughBends";
import { useIsPhone } from "@/lib/useMedia";

/**
 * Thirty years of Oxford weather, and the same question asked six times: a
 * straight line, stacked lines, then one, two, four and thirty-two bends.
 * Then the opposite case: data with no hump, where extra bends make it worse.
 * Every curve is a real trained network; the miss is measured on hidden dots.
 */

const ORDER = ["line", "stacked", "bends1", "bends2", "bends4", "bends32", "noise"] as const;
type Stage = (typeof ORDER)[number];

export function BendsReel({ data }: { data: BendsData }) {
  const ds = data.datasets.find((d) => d.id === "seasons")!;
  const alice = data.datasets.find((d) => d.id === "alice")!;
  const err = (id: ReelModelId) => fitOf(ds, id).heldOutError;
  const miss = (id: ReelModelId) => fmtMiss(ds, err(id));
  const aliceMiss = (id: ReelModelId) => fmtMiss(alice, fitOf(alice, id).heldOutError);
  /* Said only if the measurement says it: within 5% is "no better". */
  const same = (a: ReelModelId, b: ReelModelId) => Math.abs(err(a) - err(b)) / err(b) < 0.05;
  const CAPTIONS: Record<Stage, { label: string; caption: string }> = {
    line: {
      label: "Line",
      caption: `Thirty years of Oxford, every month's average high. One neuron draws a straight line. On the hollow months, hidden from training, it misses by ${miss("line")} on average.`,
    },
    stacked: {
      label: "Stacked",
      caption: `Three layers, each feeding the next, with no bend between them. Still a straight line: a line of a line is a line. Misses by ${miss("stacked")}.`,
    },
    bends1: {
      label: "1 bend",
      caption: `Now one neuron with a bend after it: an activation called ReLU, which turns anything below 0 into 0. The line can turn once. Misses by ${miss("bends1")}.`,
    },
    bends2: {
      label: "2 bends",
      caption: `Two neurons, two bends: up into summer, down out of it. Misses by ${miss("bends2")}.`,
    },
    bends4: {
      label: "4 bends",
      caption: same("bends4", "bends2")
        ? `Four bends: ${miss("bends4")}. No real gain: one hump needs two bends.`
        : `Four bends: ${miss("bends4")}.`,
    },
    bends32: {
      label: "32 bends",
      caption: same("bends32", "bends2")
        ? `Thirty-two: ${miss("bends32")}. Still no gain. More humps and kinks need more bends; this shape has one hump.`
        : `Thirty-two: ${miss("bends32")}.`,
    },
    noise: {
      label: "No hump",
      caption: `Now data with no hump: Alice sentences, longer means more tokens, plus scatter. Thirty-two bends wiggle after the scatter and miss hidden sentences by ${aliceMiss("bends32")}. A straight line misses by ${aliceMiss("line")}. Extra bends only help where the shape bends.`,
    },
  };
  const steps: ReelStep[] = ORDER.map((id, i) => {
    const words = CAPTIONS[id].caption.split(/\s+/).length;
    return { ...CAPTIONS[id], ms: Math.max(4400, Math.round((words / 3.5) * 1000) + 1200) + (i === ORDER.length - 1 ? 2000 : 0) };
  });
  const { ref, at, go } = useReel(steps);
  const phone = useIsPhone();
  const stage: Stage = ORDER[at] ?? ORDER[0];
  const noisy = stage === "noise";
  const shown = noisy ? alice : ds;
  const lines: FitLine[] = noisy
    ? [
        { id: "a-line", points: fitOf(alice, "line").curve, ink: "teal" },
        { id: "a-32", points: fitOf(alice, "bends32").curve, ink: "pink", kinks: fitOf(alice, "bends32").kinks },
      ]
    : [{ id: stage, points: fitOf(ds, stage).curve, ink: "pink", kinks: fitOf(ds, stage).kinks }];

  return (
    <Reel
      steps={steps}
      at={at}
      frameRef={ref}
      onPick={go}
      tone={noisy ? "good" : undefined}
      footnote={
        <>
          {shown.source}. Each curve is a real network trained on the filled
          dots; the hollow ones are hidden from it. The miss is the average over
          five runs, each hiding a different fifth. Triangles mark where each
          bend sits.{noisy ? " Teal: a straight line. Pink: 32 bends." : ""}
        </>
      }
    >
      <ScatterFit
        key={noisy ? "alice" : "seasons"}
        points={shown.points}
        heldOut={new Set(shown.heldOut)}
        lines={lines}
        height={phone ? 170 : 200}
        xLabel={shown.x}
        yLabel={shown.y}
        label={`${shown.title}: ${CAPTIONS[stage].label} fit.`}
      />
    </Reel>
  );
}
