"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { type FitLine, ScatterFit } from "@/components/machines/ScatterFit";
import { type BendsData, fitOf, fmtMiss, foldsWorse, type ReelModelId } from "@/lib/game/enoughBends";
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
  /* Gains are quoted, never characterised: the numbers say how small. */
  const gain = (from: ReelModelId, to: ReelModelId) => fmtMiss(ds, err(from) - err(to));
  const folds = fitOf(alice, "line").foldErrors.length;
  const CAPTIONS: Record<Stage, { label: string; caption: string }> = {
    line: {
      label: "Line",
      caption: `Thirty years of Oxford, every month's average high. One neuron draws a straight line. On the hollow months, hidden from training, it misses by ${miss("line")} on average.`,
    },
    stacked: {
      label: "Stacked",
      caption: `Three layers (rows of neurons, each feeding the next), with no bend between them. Still a straight line: a line of a line is a line. Misses by ${miss("stacked")}.`,
    },
    bends1: {
      label: "1 bend",
      caption: `Now one neuron with a bend after it: an activation called ReLU, which turns anything below 0 into 0. One neuron, one kink: flat, then a slope. Misses by ${miss("bends1")}.`,
    },
    bends2: {
      label: "2 bends",
      caption: `Two neurons: one to climb into summer, one to turn down out of it. Misses by ${miss("bends2")}, ${gain("line", "bends2")} better than the line.`,
    },
    bends4: {
      label: "4 bends",
      caption: `Four neurons: ${miss("bends4")}, only ${gain("bends2", "bends4")} better than two. One hump needs two.`,
    },
    bends32: {
      label: "32 bends",
      caption: `Thirty-two: ${miss("bends32")}, ${gain("bends2", "bends32")} better than two, where the first two bought ${gain("line", "bends2")}. More humps need more neurons; this shape has one.`,
    },
    noise: {
      label: "No hump",
      caption: `Now data with no hump: Alice sentences, where longer ones take more tokens (the chunks a language model reads), plus scatter. Thirty-two neurons wiggle after the scatter: ${aliceMiss("bends32")} on hidden sentences, against ${aliceMiss("line")} for a straight line, worse in ${foldsWorse(alice, "bends32", "line")} of ${folds} tries with different hidden sentences. Extra kinks only help where the shape has them.`,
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
