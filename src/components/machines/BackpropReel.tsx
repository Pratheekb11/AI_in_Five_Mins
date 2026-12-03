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
      label: "Neuron",
      caption: `One neuron, the building block of every network. It multiplies each input by a knob (a weight), adds them up with one more knob (a bias), then squashes the total into −1 to 1 (the tanh box). Yellow boxes are the knobs training can turn.`,
    },
    start: {
      label: "Blame",
      caption: `Blame, in pink, asks of every box: if this went up a little, how much would the output go up? The output's own blame is 1.`,
    },
    tanh: {
      label: "Squash",
      caption: `Blame flows backwards, box by box. The squash lets ${fmtNum(g.n)} of it through here, about half. Pushed to its flat ends it lets almost none through: a vanishing gradient.`,
    },
    add: {
      label: "Add",
      caption: `Adding passes blame straight through: every box that was added gets ${fmtNum(g.sum)}.`,
    },
    multiply: {
      label: "Multiply",
      caption: `Multiplying gives each knob the blame times the input it was multiplied by: w1 gets ${fmtNum(g.w1)}. w2's input is 0, so w2 gets none: turning it would change nothing.`,
    },
    check: {
      label: "Check",
      caption: `Check: nudge w1 up by ${NUDGE} and run it again. The output moves ${moved.toFixed(4)}, just as a blame of ${fmtNum(g.w1)} predicts.`,
    },
    step: {
      label: "Step",
      caption: `To make the output smaller, turn each knob a little against its blame. It falls from ${out.toFixed(4)} to ${outAfter.toFixed(4)}. In training the output is the loss, and that is one training step.`,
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
