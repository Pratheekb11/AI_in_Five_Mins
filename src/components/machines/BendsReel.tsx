"use client";

import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { ScatterFit } from "@/components/machines/ScatterFit";
import { type BendsData, fitOf, type ReelModelId } from "@/lib/game/enoughBends";
import { useIsPhone } from "@/lib/useMedia";

/**
 * One year of Oxford weather, and the same question asked six times: a
 * straight line, stacked lines, then one, two, four and thirty-two bends.
 * Every curve is a real trained network; the miss is measured on the hollow
 * dots, which it never saw.
 */

const ORDER: ReelModelId[] = ["line", "stacked", "bends1", "bends2", "bends4", "bends32"];

export function BendsReel({ data }: { data: BendsData }) {
  const ds = data.datasets.find((d) => d.id === "seasons")!;
  const err = (id: ReelModelId) => fitOf(ds, id).heldOutError;
  const miss = (id: ReelModelId) => `${err(id).toFixed(1)}°C`;
  /* Said only if the measurement says it: within 5% is "no better". */
  const same = (a: ReelModelId, b: ReelModelId) => Math.abs(err(a) - err(b)) / err(b) < 0.05;
  const CAPTIONS: Record<string, { label: string; caption: string }> = {
    line: {
      label: "Line",
      caption: `Thirty years of Oxford, every month's average high. One neuron draws a straight line. On the hollow months, held back from training, it misses by ${miss("line")}.`,
    },
    stacked: {
      label: "Stacked",
      caption: `Three layers, each feeding the next, with no bend between them. Still a straight line: a line of a line is a line. Misses by ${miss("stacked")}.`,
    },
    bends1: {
      label: "1 bend",
      caption: `Now one neuron with a bend after it (a ReLU: anything below 0 becomes 0). The line can turn once. Misses by ${miss("bends1")}.`,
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
  };
  const steps: ReelStep[] = ORDER.map((id, i) => {
    const words = CAPTIONS[id].caption.split(/\s+/).length;
    return { ...CAPTIONS[id], ms: Math.max(4400, Math.round((words / 3.5) * 1000) + 1200) + (i === ORDER.length - 1 ? 2000 : 0) };
  });
  const { ref, at, go } = useReel(steps);
  const phone = useIsPhone();
  const id = ORDER[at] ?? ORDER[0];
  const fit = fitOf(ds, id);

  return (
    <Reel
      steps={steps}
      at={at}
      frameRef={ref}
      onPick={go}
      tone={at === ORDER.length - 1 ? "good" : undefined}
      footnote={
        <>
          {ds.source}. Each curve is a real network trained on the filled dots;
          the hollow ones are held back to measure the miss. Triangles mark
          where each bend sits.
        </>
      }
    >
      <ScatterFit
        key={id}
        points={ds.points}
        heldOut={new Set(ds.heldOut)}
        lines={[{ id, points: fit.curve, ink: "pink", kinks: fit.kinks }]}
        height={phone ? 170 : 200}
        xLabel={ds.x}
        yLabel={ds.y}
        label={`${ds.title}: ${id} fit, missing by ${fit.heldOutError} on held-out months.`}
      />
    </Reel>
  );
}
