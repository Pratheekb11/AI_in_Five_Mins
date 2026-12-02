"use client";

import { BlameGraph, fmtNum } from "@/components/machines/BlameGraph";
import { Reel, type ReelStep, useReel } from "@/components/machines/Reel";
import { backward, forward, MICROGRAD, nudged, REEL_STAGES, stepped } from "@/lib/game/blame";

/**
 * Karpathy's micrograd neuron, played back: the forward pass, then blame
 * arriving from the output one rule at a time, then the check by nudging.
 * Every number is computed here, from the graph.
 */

const NUDGE = 0.01;
const RATE = 0.1;
/** Long enough to read: about 3.5 words a second, never under 4.6s. */
const holdFor = (caption: string) => Math.max(4600, Math.round((caption.split(/\s+/).length / 3.5) * 1000) + 1200);

export function BackpropReel() {
  const { graph, knobs, layout, labels } = MICROGRAD;
  const v = forward(graph);
  const g = backward(graph);
  const out = v[graph.output];
  const moved = forward(nudged(graph, "w1", NUDGE))[graph.output] - out;
  const after = stepped(graph, knobs, RATE);
  const outAfter = forward(after)[after.output];

  const CAPTIONS: Record<string, { label: string; caption: string }> = {
    forward: {
      label: "Forward",
      caption: `One neuron. Inputs times weights, plus a bias, squashed by tanh (which squeezes any number into −1 to 1). Every box is a number, worked out left to right. The yellow ones are knobs training can turn.`,
    },
    start: {
      label: "Start",
      caption: `Blame, in pink, means: if this box moved up a little, how much would the output move? For the output itself, exactly 1.`,
    },
    tanh: {
      label: "tanh",
      caption: `tanh passes back 1 − out². Out is ${fmtNum(out)}, so 1 − ${fmtNum(out)}² = ${fmtNum(g.n)}: about half the blame gets through. Near ±1 a tanh is flat and passes almost none: a vanishing gradient.`,
    },
    add: {
      label: "Add",
      caption: `Adding passes blame through unchanged, to every input. All four get ${fmtNum(g.sum)}.`,
    },
    multiply: {
      label: "Multiply",
      caption: `Multiplying hands each input the other one's value, times the blame. w1 gets x1 × ${fmtNum(g.x1w1)} = ${fmtNum(g.w1)}. w2 sits next to x2 = 0, so it gets none. The inputs get blame too; nobody turns them.`,
    },
    check: {
      label: "Check",
      caption: `Check: nudge w1 up by ${NUDGE} and run it again. The output moves ${moved.toFixed(4)}, as a blame of ${fmtNum(g.w1)} predicts.`,
    },
    step: {
      label: "Step",
      caption: `Positive blame: turning it up raises the output. To lower the output, turn each knob against its blame, knob − ${RATE} × blame. Output falls from ${out.toFixed(4)} to ${outAfter.toFixed(4)}. In training the output is the loss; that is one step.`,
    },
  };

  const steps: ReelStep[] = REEL_STAGES.map((s, i) => ({
    ...CAPTIONS[s.label],
    ms: holdFor(CAPTIONS[s.label].caption) + (i === REEL_STAGES.length - 1 ? 2000 : 0),
  }));
  const { ref, at, go } = useReel(steps);
  const stage = REEL_STAGES[at] ?? REEL_STAGES[0];
  const drawn = stage.label === "step" ? after : graph;

  return (
    <Reel
      steps={steps}
      at={at}
      frameRef={ref}
      onPick={go}
      tone={at === REEL_STAGES.length - 1 ? "good" : undefined}
      footnote={
        <>
          The worked example from Karpathy&rsquo;s micrograd lecture, computed
          live: forward, backward, and the nudge.
        </>
      }
    >
      <BlameGraph
        key={stage.label === "step" ? "after" : "before"}
        graph={drawn}
        layout={layout}
        labels={labels}
        knobs={knobs}
        shown={stage.label === "step" ? new Set() : new Set(stage.shown)}
        mark={stage.label === "check" ? "w1" : undefined}
      />
    </Reel>
  );
}
