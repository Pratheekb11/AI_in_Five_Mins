import { readFileSync } from "node:fs";
import path from "node:path";
import { BendTheLine } from "@/components/games/BendTheLine";
import { VideoPanel } from "@/components/lesson/VideoPanel";
import { Fold, LessonStageShell, type Beat } from "@/components/lesson/stage";
import { Check } from "@/components/lesson/checks/Check";
import { BendsReel } from "@/components/machines/BendsReel";
import type { CheckBeat } from "@/lib/check";
import { type BendsData, fitOf, fmtMiss, foldsWorse, MODEL_ORDER } from "@/lib/game/enoughBends";
import { getLesson } from "@/lib/lessons";
import { lessonMetadata } from "@/lib/metadata";
import { readGameData } from "@/lib/server/gameData";
import type { Source } from "@/lib/sources";
import { videoFor } from "@/lib/videos";

const lesson = getLesson("neurons-and-bends")!;
const video = videoFor("neurons-and-bends")!;

export const metadata = lessonMetadata(lesson);

const data = readGameData<BendsData>("bends.json");
const code = readFileSync(path.join(process.cwd(), "public", "code", "neurons-and-bends.py"), "utf8");
const fmt = (n: number) => n.toLocaleString("en-GB");
const ds = (id: string) => data.datasets.find((d) => d.id === id)!;
const alice = ds("alice");
const tax = ds("tax");
const t = data.training;
const biggestWinsPractice = data.datasets.filter((d) =>
  MODEL_ORDER.every((m) => fitOf(d, "bends32").trainError <= fitOf(d, m).trainError),
).length;
const taxFour = fitOf(tax, "bends4");
const taxBig = fitOf(tax, "bends32");
const NUMBER_WORDS = ["no", "one", "two", "three", "four"];

/* GPT-2 small, from its published config (n_embd 768, n_layer 12, vocab
   50,257, n_positions 1,024; n_inner unset, so 4 x n_embd). Counted, not
   quoted: the total lands on the 124,439,808 everyone cites. */
const E = 768;
const LAYERS = 12;
const INNER = 4 * E;
const mlpPerBlock = E * INNER + INNER + INNER * E + E;
const attnPerBlock = E * 3 * E + 3 * E + E * E + E;
const blockParams = mlpPerBlock + attnPerBlock + 4 * E;
const gpt2Total = 50257 * E + 1024 * E + LAYERS * blockParams + 2 * E;
const mlpShare = (100 * LAYERS * mlpPerBlock) / gpt2Total;

const SOURCES: Source[] = [
  {
    title: "Historic station data: Oxford",
    publisher: "Met Office",
    url: "https://www.metoffice.gov.uk/pub/data/weather/uk/climate/stationdata/oxforddata.txt",
    used: "Every month's average high and low, rain, sunshine and frost days at Oxford, for the weather datasets.",
    licence: "Open Government Licence",
  },
  {
    title: "Income Tax rates and Personal Allowances",
    publisher: "GOV.UK",
    url: "https://www.gov.uk/income-tax-rates",
    used: "England's bands for the 2026/27 tax year, and the allowance lost above £100,000, for the tax dataset.",
    licence: "Open Government Licence",
  },
  {
    title: "Alice's Adventures in Wonderland",
    publisher: "Lewis Carroll, via Project Gutenberg",
    url: "https://www.gutenberg.org/ebooks/11",
    used: "140 sentences, counted in characters and in GPT-4o tokens, for the straight-line dataset.",
    licence: "Public domain",
  },
  {
    title: "On the Number of Linear Regions of Deep Neural Networks",
    publisher: "Montúfar, Pascanu, Cho & Bengio (2014)",
    url: "https://arxiv.org/abs/1402.1869",
    used: "The most straight pieces a deep ReLU network can make.",
  },
  {
    title: "Deep ReLU Networks Have Surprisingly Few Activation Patterns",
    publisher: "Hanin & Rolnick (2019)",
    url: "https://arxiv.org/abs/1906.00904",
    used: "Trained networks make far fewer pieces than that maximum.",
  },
  {
    title: "GPT-2 configuration",
    publisher: "OpenAI, via Hugging Face",
    url: "https://huggingface.co/openai-community/gpt2/blob/main/config.json",
    used: "The sizes behind the count of GPT-2's parameters in the maths.",
  },
];

const CHECK: CheckBeat[] = [
  {
    kind: "sort",
    prompt: "Count the kinks and humps: how big a network could draw each shape? Scatter with no shape needs no bend.",
    buckets: [
      { id: "line", label: "A straight line", hint: "no bend" },
      { id: "few", label: "A few neurons", hint: "a handful of kinks" },
      { id: "many", label: "Many neurons", hint: "tens of kinks or more" },
    ],
    items: [
      { id: "taxi", text: "A taxi fare: a fixed fee plus a rate per mile", bucket: "line" },
      { id: "revision", text: "Exam marks against hours revised: a rising cloud with lots of scatter", bucket: "line" },
      { id: "postage", text: "A parcel charge whose price per extra kg goes up at three weights", bucket: "few" },
      { id: "daylight", text: "Hours of daylight through one year: up to June, down after", bucket: "few" },
      { id: "decade", text: "Hours of daylight, day by day, for ten years", bucket: "many" },
      { id: "heart", text: "A heartbeat trace over one minute", bucket: "many" },
    ],
    because:
      "A fixed fee plus a rate is a line, and a cloud with no shape is best drawn as one too: kinks would chase the scatter. A rate that steps up at three weights has three kinks; one hump of daylight takes two neurons. Ten years of daylight is ten humps, about twenty kinks, and a minute of heartbeat is some seventy spikes. Training may want spare neurons on top, as the tax fit showed; this counts what could draw it.",
  },
  {
    kind: "choice",
    prompt: "A teammate's model sets self.act = nn.ReLU() in __init__, and its forward returns self.l3(self.l2(self.l1(x))). Adding a fourth Linear layer changes nothing. Why?",
    options: [
      "self.act is never called, so the layers multiply out into one line",
      "A ReLU must also go after self.l3, or none of the layers can bend",
      "One nn.ReLU object cannot be shared by several layers at once",
    ],
    answer: 0,
    because:
      "Defining an activation does nothing until forward calls it. Linear layers with nothing between them multiply out into one linear layer, however many you stack. The last layer usually has no activation at all, and one ReLU object can be reused anywhere, because it stores nothing.",
  },
];

export default function NeuronsAndBendsLesson() {
  const beats: Beat[] = [
    {
      id: "reel",
      cta: "Now you bend it",
      node: (
        <div className="mx-auto max-w-2xl space-y-3">
          <h1 className="display-md">
            Why a network needs a <span className="text-pink-text">bend</span>
          </h1>
          <p className="text-ink-soft text-[0.9375rem] leading-snug">
            A neuron multiplies, adds, and then <strong>bends</strong>. The bend
            is called an <strong>activation</strong>. Without it, a hundred
            layers can only ever draw a straight line. With it, each neuron
            lets the fit turn once. Watch real data get fitted seven ways.
          </p>
          <BendsReel data={data} />
        </div>
      ),
    },
    {
      id: "game",
      cta: "What you learned",
      node: <BendTheLine data={data} />,
    },
  ];

  const tail = (
    <>
      <section aria-labelledby="bend-rules" className="plate prose-measure mb-4 space-y-3 p-4 sm:p-5">
        <h2 id="bend-rules" className="display-md">
          Bends, in four lines
        </h2>
        <ul className="space-y-2 text-[0.9375rem] leading-snug">
          <li><strong>A layer without a bend adds nothing.</strong> Stacked straight-line layers multiply out into one straight line.</li>
          <li><strong>Each ReLU neuron adds at most one kink.</strong> Width is how many turns the fit can make; a hump takes two.</li>
          <li><strong>Judge on hidden data.</strong> On the Alice sentences, 32 neurons missed hidden ones by {fmtMiss(alice, fitOf(alice, "bends32").heldOutError)} against a line&rsquo;s {fmtMiss(alice, fitOf(alice, "line").heldOutError)}, worse in {foldsWorse(alice, "bends32", "line")} of {t.folds} tries with different hidden sentences.</li>
          <li><strong>Try several sizes, bigger ones included, then keep the smallest that measures as well.</strong> Four neurons can draw England&rsquo;s tax rule exactly. Trained, four missed by {fmtMiss(tax, taxFour.heldOutError)}, with {NUMBER_WORDS[taxFour.dead] ?? taxFour.dead} of the four dead; thirty-two missed by {fmtMiss(tax, taxBig.heldOutError)}. Spare neurons give training more chances; hidden data says which size to keep.</li>
        </ul>
      </section>

      <div data-section="deeper" className="space-y-4">
        <Fold title="At work: three checks, and where the bends live in a transformer" note="PyTorch code for a model you own.">
          <div className="prose-measure space-y-3">
        <pre className="bg-paper-sunk border-ink/15 overflow-x-auto rounded-[2px] border p-2.5 text-[0.75rem] leading-snug"><code className="font-data">{`# 1. can it bend at all? print(model) lists an activation even if
#    forward() never calls it, so test the behaviour instead
a, b, z = torch.randn(1, 10), torch.randn(1, 10), torch.zeros(1, 10)
f = lambda x: model(x) - model(z)
print(torch.allclose(f(a + b), f(a) + f(b), atol=1e-5))  # True = one straight line

# 2. dead neurons: share of a batch each hidden unit is on for
h = torch.relu(model.l1(x))
print((h > 0).float().mean(0))   # 0.0 = dead, it gets no more updates

# 3. no ReLU on the output of a regression: it can never predict below 0
nn.Sequential(nn.Linear(10, 64), nn.ReLU(), nn.Linear(64, 1))  # ends linear`}</code></pre>
        <p className="text-[0.9375rem] leading-snug">
          In a transformer, most of the bends live in the <strong>MLP</strong>{" "}
          inside every block: a layer four times wider than the model, a GELU (a
          smooth ReLU), and a layer back down. In GPT-2 that part holds{" "}
          {mlpShare.toFixed(0)}% of all the parameters.
        </p>
          </div>
        </Fold>
        <Fold title="The maths, step by step" note="Why stacking lines fails, why a bend fixes it, and where the bends sit in GPT-2.">
          <div className="prose-measure space-y-3 text-[0.9375rem] leading-relaxed">
            <p>
              <strong>1. A neuron.</strong> It takes inputs{" "}
              <span className="font-data">x</span>, computes{" "}
              <span className="font-data">z = w·x + b</span>, then applies an
              activation: <span className="font-data">relu(z) = max(0, z)</span>.
              A layer is many neurons side by side, written{" "}
              <span className="font-data">h = relu(Wx + b)</span>.
            </p>
            <p>
              <strong>2. Lines compose into a line.</strong> Without the
              activation, two layers give{" "}
              <span className="font-data">W₂(W₁x + b₁) + b₂ = (W₂W₁)x + (W₂b₁ + b₂)</span>:
              one matrix and one bias. Any number of linear layers is one linear
              layer. The reel&rsquo;s stacked network (sizes 1, 8, 8, 1), trained on
              every dataset here, learned the same line as the single neuron each
              time.
            </p>
            <p>
              <strong>3. One ReLU is one hinge.</strong>{" "}
              <span className="font-data">a·relu(x − k)</span> is flat until{" "}
              <span className="font-data">k</span>, then a line of slope{" "}
              <span className="font-data">a</span>. Adding hinges at different{" "}
              <span className="font-data">k</span> builds any shape made of straight
              pieces, and with enough pieces any smooth curve to any accuracy. That
              is the <em>universal approximation</em> result: one hidden layer, wide
              enough, can approximate any continuous function on a bounded range. It
              says the network exists, not that training will find it.
            </p>
            <p>
              <strong>4. Tax, exactly, with four neurons.</strong>{" "}England&rsquo;s
              2026/27 marginal rate goes 0 → 20% at £12,570, 20 → 40% at £50,270,
              40 → 60% at £100,000 (the allowance is withdrawn, £1 for every £2) and
              60 → 45% at £125,140. So{" "}
              <span className="font-data">0.2·relu(x−12570) + 0.2·relu(x−50270) + 0.2·relu(x−100000) − 0.15·relu(x−125140)</span>{" "}
              is the tax rule. The script below checks it every £10 to £300,000: the
              gap is zero.
            </p>
            <p>
              <strong>5. Existing is not finding.</strong> Trained with {t.optimiser}{" "}
              ({fmt(t.steps)} steps, learning rate {t.learningRate}, best of {t.starts}{" "}
              starts by training error), four neurons missed the tax rule by{" "}
              {fmtMiss(tax, taxFour.heldOutError)}, and {NUMBER_WORDS[taxFour.dead] ?? taxFour.dead}{" "}
              of the four {taxFour.dead === 1 ? "was" : "were"} <em>dead</em>: switched off for every training
              income, so its blame is zero and it stops getting updates. Thirty-two
              missed by {fmtMiss(tax, taxBig.heldOutError)}, though they drew{" "}
              {taxBig.kinks.length} bends where the rule has four: training finds
              a close answer, not the tidy one. Extra neurons give gradient
              descent more chances, which is one reason real networks are built
              far bigger than the smallest that could work.
            </p>
            <p>
              <strong>6. Why not just make it huge?</strong> More bends can bend
              towards the noise. Every answer here comes from{" "}
              <em>{t.folds}-fold cross-validation</em>: the points are split into{" "}
              {t.folds} fifths, each network is trained {t.folds} times with a
              different fifth hidden, and the miss is the average on the hidden
              points (as a root mean square error, RMSE). The answer is the
              smallest network within {Math.round(data.tolerance * 100)}% of the
              best, and the game counts any network that close to the best as a fit.
              On practice points the biggest network nearly always wins, so that
              number cannot tell you which to ship: here it had the smallest
              practice miss on {biggestWinsPractice} of the{" "}
              {data.datasets.length}{" "}datasets. The 5% bar is this game&rsquo;s
              rule; a common one at work is the <em>one-standard-error rule</em>:
              keep the smallest model whose miss is within one standard error of
              the best, across the folds. And looking at the dots only works with
              one input: with ten, you cannot see the shape, so measuring is the
              only way. Hiding random points tests fitting a
              shape; forecasting the future needs the latest points hidden
              instead, which comes later in the track.
            </p>
            <p>
              <strong>7. Depth, honestly.</strong>{" "}With bends between them, deeper
              layers can compose bends into more bends: at most, a deep network
              can make many more pieces than a shallow one with the same number of
              neurons (Montúfar et al. 2014 count them). Trained networks come
              nowhere near that maximum (Hanin &amp; Rolnick 2019), so it is one
              argument for depth, not the whole story. Either way, it only works
              because of the activation.
            </p>
            <p>
              <strong>8. Where the bends sit in GPT-2.</strong> Each of its{" "}
              {LAYERS} blocks has an MLP: {fmt(E)} → {fmt(INNER)} with a GELU (a
              smooth ReLU), then {fmt(INNER)} → {fmt(E)}. That is {fmt(mlpPerBlock)}{" "}
              parameters per block. Counted from the published config, the whole
              model has {fmt(gpt2Total)}, and the MLPs hold{" "}
              {fmt(LAYERS * mlpPerBlock)} of them, {mlpShare.toFixed(1)}%. Attention
              (the next part of the track) moves information between words; the MLP
              is where each word&rsquo;s numbers get bent.
            </p>
          </div>
        </Fold>

        <Fold title="Run it yourself" note="Plain Python, no libraries.">
          <div className="space-y-3">
            <p className="text-ink-soft text-[0.9375rem]">
              It multiplies three stacked layers out into one line, draws |x|
              with two ReLUs (one bend, two neurons, because this network has no
              straight path from input to output to carry the other side), and
              checks four neurons against the tax rule. Then
              try it: add a fifth neuron for a made-up band at £200,000, and
              check it.{" "}
              <a href="/code/neurons-and-bends.py" download className="underline underline-offset-2">
                Download the script
              </a>
              .
            </p>
            <pre className="bg-paper-sunk border-ink/15 max-h-[28rem] overflow-auto rounded-[2px] border p-3 text-[0.75rem] leading-snug">
              <code className="font-data">{code}</code>
            </pre>
          </div>
        </Fold>

        <Fold title="Exercises" note="Four, with worked answers. Try each before you open it.">
          <ol className="prose-measure list-decimal space-y-3 pl-5 text-[0.9375rem] leading-snug">
            <li>
              Layer 1 is <span className="font-data">y = 3x + 1</span>, layer 2 is{" "}
              <span className="font-data">z = −2y + 5</span>. Write z as one line.
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                z = −2(3x + 1) + 5 = −6x + 3. One line, as promised.
              </details>
            </li>
            <li>
              Draw <span className="font-data">relu(x) − relu(x − 1)</span> for x
              from −1 to 3. What shape is it?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                0 up to x = 0, rising to 1 at x = 1, then flat at 1. A ramp that
                levels off: two hinges make a step with a slope.
              </details>
            </li>
            <li>
              With hidden layer width 64, how many bends can a one-input,
              one-hidden-layer ReLU network make at most?
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                64: each neuron switches on at one point. Some may land outside
                the data or be dead, so the trained number is often fewer, as the
                four-neuron tax fit showed.
              </details>
            </li>
            <li>
              GPT-2&rsquo;s MLP is 768 → 3,072 → 768 with biases. Count its
              parameters for one block.
              <details className="text-ink-soft mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Answer</summary>
                768 × 3,072 + 3,072 + 3,072 × 768 + 768 = {fmt(mlpPerBlock)}.
                Twelve blocks make {fmt(LAYERS * mlpPerBlock)}.
              </details>
            </li>
          </ol>
        </Fold>

        <Fold title="Go further" note={video.why}>
          <div className="space-y-4">
            <VideoPanel video={video} />
            <ul className="prose-measure list-disc space-y-2 pl-5 text-[0.9375rem] leading-snug">
              <li>
                <a href="https://www.youtube.com/watch?v=P6sfmUTpUmc" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  Karpathy, makemore Part 3: activations and gradients
                </a>
                : dead and saturated neurons in a real network, and how to spot them.
              </li>
            </ul>
          </div>
        </Fold>
      </div>

      <Fold title="Check yourself" note="Two questions. It marks itself.">
        <Check slug={lesson.slug} beats={CHECK} />
      </Fold>
    </>
  );

  return <LessonStageShell lesson={lesson} sources={SOURCES} beats={beats} tail={tail} />;
}
