# Roadmap 1: Become an AI Engineer

A new track for AI in Five. From "what is a model" to shipping an agent you
have evaluated, in 32 chapters across six parts.

Working rule: one chapter at a time, shipped whole. When a chapter is live,
tick its box and strike its title, like this: `- [x] ~~Chapter title~~`.

Last updated: 2026-12-26.

---

## Who it is for, and the promise

Two readers at once:

1. **The newcomer** who has never trained anything and is not confident with
   maths. They must be able to follow every chapter's main path with no
   formula in sight.
2. **The working engineer** (including the author, refreshing their own
   skills) who wants the real theory: the formula, the code, the paper, the
   failure mode they will meet at work.

One page serves both by **layering**, never by dumbing down:

| Layer | Who it is for | Where it lives |
|---|---|---|
| The picture | everybody | self-playing reel, first screen |
| The game | everybody | predict first, then real measured evidence |
| The plain explanation | everybody | short, on the spine |
| The maths | engineers | fold: "The maths, step by step" |
| The code | engineers | fold: "Run it yourself", the same model in Python, run to the same shape before shipping |
| Go further | anyone with an evening | fold: videos and papers, each with what to watch for |

**The five-minute promise.** Somebody who stops after five minutes on any
chapter leaves with one thing they can use at work tomorrow. Every chapter
below names that thing (the *Monday takeaway*) before it is built. If a chapter
cannot name one, it is not ready to be built.

---

## What went wrong last time, and the tests every chapter must now pass

Feedback on the first track, from people who then never came back:
*"the game did not teach me anything back"*, *"the game seemed irrelevant to
the topic"*, *"I lost interest midway"*, *"I did not like the content"*. The
kind words that came with it were people being polite. **The only honest
signal is behaviour: they did not return.**

So no chapter ships until it passes all five:

1. **The game's action is the skill.** What you tap is what an engineer
   actually does at work (diagnose a run, pick a fix, choose what goes in the
   context). Never a quiz wearing a game costume.
2. **Every round teaches back.** After you choose, you see the consequence of
   your choice in real data (the fixed run drawing over the broken one), plus
   the one-line rule. You leave a round knowing something you did not before.
3. **Five minutes, then a natural stop.** Reel about 60 seconds, four rounds of
   about 20 seconds, a closer. Depth lives in folds, never on the spine.
4. **Something worth coming back for.** Each chapter leaves a reference you
   will want again: a cheat sheet, runnable code, a decision chart. A reason to
   return is designed in, not hoped for.
5. **Judged by behaviour, never by compliments.** Per chapter, from PostHog:
   share of arrivals who finish the game, `beat_view` drop-off by screen, check
   answered right, and return visits within 14 days. A chapter that loses most
   people on one screen gets that screen fixed before the next chapter starts.

### Retention, designed in

- The track is a **series**, released on a schedule, so there is always a
  next chapter worth coming back for. The posting cadence below is part of the
  product, not marketing.
- The audience has an **ongoing** need (their job), unlike the first track,
  which answered a one-time curiosity.
- Open question for the owner: an optional "tell me when the next chapter is
  out" (email or RSS). It breaks nothing, needs no account, and is the only
  lever that reaches somebody after they close the tab.

## House rules that carry over (non-negotiable)

- **No invented numbers.** Every number on a page comes from a computation in
  `data/scripts/` (seeded, byte-identical on rerun) or a cited source.
- **Predict, then evidence.** Every game makes you commit to a guess, then real
  measured data settles it. No timers, no catching, no arcade skins.
- **Layman first.** Few buttons, little text on the spine, self-playing
  visuals, every quiz option a sensible whole answer.
- **One object that morphs** in every animation, never a slideshow.
- **Verify every link and video ID** before citing (oEmbed for YouTube,
  `curl -sI` for pages).
- **Fits the phone.** 360x660 and 1280x800 photographed before shipping.

---

## Chapter template (engineer track)

```
Beat 1  Reel        the idea in ~60 seconds, plays by itself
Beat 2  Game        predict, then the real run judges you
Beat 3  Closer      Monday takeaway (one card)
                    then folds:
                      The maths, step by step
                      Run it yourself (Python, the same model, checked to the same shape)
                      Exercises, with worked answers
                      Go further (videos, papers, with what to watch for)
                      Check yourself (2 to 3 beats)
```

Definition of done, every chapter, in this order:

1. Logic test-first (`src/lib/game/*.test.ts`), including a test that the
   shipped data shows what the copy claims.
2. A **brutal no-context review**: a subagent that has seen none of the
   build reads the page as a beginner and as an engineer, recomputes the
   numbers from the data, and is told to be merciless on learning. Every
   valid finding is fixed before the chapter ships, not logged.
3. A **phone-first sweep** on the production build: real touch walks at
   360x660, 390x844 and 412x915, then 1280x800 and 1440x900. Zero page
   scroll, zero sideways scroll, every Next on screen, no console errors,
   progress recorded. Photograph the reveal of every round kind.
4. Commit, push the branch, tick the box here.

Budget per chapter: **10 to 15 minutes** on the site, plus **3 to 6 hours** of
optional deep study through the folds. Whole track: about **8 hours on the
site, 120 to 160 hours** with the deep study.

---

## Data strategy

Every chapter needs real measurements. What we can measure, and where:

| Kind of measurement | How | Used by |
|---|---|---|
| Training runs of small real models | pure JS in Node, seeded, on public-domain text (Alice, already in `data/raw/`) | Parts 1, 2, 3 |
| Real model weights | `distilgpt2.safetensors` already in `data/raw/` | quantisation, LoRA sizes |
| Embeddings and retrieval | GloVe (have it) or a small sentence model via `@huggingface/transformers` | RAG, memory |
| Instruction-following behaviour | a small *instruct* model run locally in Node (e.g. Qwen2.5-0.5B-Instruct ONNX). **Feasibility to verify first.** DistilGPT-2 cannot follow instructions (measured). | agents, tools, context engineering |
| Real assistant traces | recorded once from a hosted API, stored with model id and date | only where a small local model is not honest enough; needs an API key |

If a chapter's measurement cannot be made, the chapter waits. We do not
substitute a mock-up.

---

## Part 1. How machines learn

The loop under every AI system: guess, measure how wrong, nudge, repeat.
Everything later in the track is this loop with one part changed.

- [x] ~~**1. Watch a model learn to write**~~ `learn-to-write` *(shipped 2026-12-01, after a brutal review)*
  - Idea: a model is a function with knobs. Loss is how surprised it is by the
    real next letter. Training is nudging every knob to be less surprised.
    The learning rate is how big each nudge is.
  - Game: *Fix the Run.* Real training runs of a small character model on
    Alice in Wonderland. A loss curve draws itself; you choose what to change:
    smaller nudges, bigger nudges, more text, or keep it. Then the real run
    with exactly your change (same seed, same starting knobs) draws over it,
    right or wrong, beside the right fix.
  - Monday takeaway: the four shapes of a loss chart and what each one asks
    for, and the dashboard words for them (training vs validation loss,
    learning rate, epoch). Numbers here are plain SGD and do not transfer;
    the page says so and quotes the real defaults (5e-5, AdamW).
  - Builds on: `how-models-learn` (one dial). This is thousands of dials.
  - Study: Karpathy, *building makemore* (`PaCmpygFfXo`) and *makemore Part 2:
    MLP* (`TCH_1BHY58I`); 3Blue1Brown, *Gradient descent* (`IHZwWFHWa-w`);
    Bengio et al. 2003, *A Neural Probabilistic Language Model*.
- [x] ~~**2. Backpropagation: who gets the blame**~~ `backpropagation` *(shipped 2026-12-01, after a brutal review)*
  - Idea: the chain rule run backwards through a graph tells every knob how
    much it contributed to the error. micrograd, by hand.
  - Game: a small real expression graph; predict which input moves the output
    most, then the computed gradients answer.
  - Monday takeaway: what "vanishing" and "exploding" gradients mean when a
    run dies, and the first two things to check.
  - Study: Karpathy, *building micrograd* (`VMj-3S1tku0`), *Becoming a Backprop
    Ninja* (`q8SA3rM6ckI`); 3Blue1Brown `Ilg3gGewQ5U`, `tIeHLnjs5U8`;
    Rumelhart, Hinton & Williams 1986.
- [x] ~~**3. Neurons, layers, and why you need a bend**~~ `neurons-and-bends` *(shipped 2026-12-01, after two brutal reviews)*
  - Idea: stacked straight lines are still a straight line. Non-linearity is
    what lets a network fit anything.
  - Game: same data, linear model vs one hidden layer; predict which fits.
  - Monday takeaway: when a bigger model will help and when it cannot.
  - Study: 3Blue1Brown `aircAruvnKk`; makemore Part 3 (`P6sfmUTpUmc`).
- [x] ~~**4. Supervised, unsupervised, self-supervised**~~ `where-labels-come-from` *(shipped 2026-12-01, after four brutal reviews)*
  - Idea: where the labels come from. The third kind is how every LLM was made:
    the next word is a free label, billions of times over.
  - Game: sort real tasks by where their label comes from.
  - Monday takeaway: spot which kind of problem you have before choosing a tool.
  - Builds on: `features-and-labels`, `clustering`.
- [x] ~~**5. Loss, accuracy, and the gap between them**~~ `loss-vs-accuracy` *(shipped 2026-12-03)*
  - Idea: loss is what training sees, accuracy is what you report, and they can
    disagree. Cross-entropy, calibration, precision and recall.
  - Game: two models, same accuracy, different loss; predict which you would ship.
  - Monday takeaway: never report accuracy alone.
  - Builds on: `accuracy-is-a-liar`.
- [x] ~~**6. Validation: learning or memorising?**~~ `validation` *(shipped 2026-12-03)*
  - Idea: train, validation and test splits. Early stopping. Data leakage.
  - Game: the chapter 1 model trained on a small slice; watch train loss fall
    while held-out loss turns round. Predict the step where you should stop.
  - Monday takeaway: the one split that must never be touched until the end.
  - Builds on: `train-and-test`, `overfitting`, `cross-validation`.
- [x] ~~**7. Learning rate, batch size, and the schedule**~~ `learning-rate` *(shipped 2026-12-03)*
  - Idea: warmup, decay, Adam vs plain SGD, why batch size and learning rate
    move together.
  - Game: predict which schedule finishes lowest; real runs answer.
  - Monday takeaway: the default settings worth trying first, and why.
  - Study: Kingma & Ba 2014 (Adam); Loshchilov & Hutter 2016 (SGDR).

## Part 2. Inside a language model

Karpathy's *Zero to Hero* path, made playable.

- [x] ~~**8. From counting to a neural net**~~ `counting-to-neural-net` *(shipped 2026-12-05, after a brutal review)*
  - Idea: a count table is a language model. Fake counts fix its fatal zero,
    more letters back runs it out of data, and a one-layer net trained on the
    same pairs lands on the same bets.
  - Game: *Count or Learn.* Three sliders: fake counts, letters back, and how
    often the lead-in was seen, where the net beats the table.
  - Monday takeaway: score the counting baseline first; on this book the best
    table beat every net on the site, and the net wins only on lead-ins the
    table never counted.
  - Study: Karpathy, *building makemore* (`PaCmpygFfXo`); Jurafsky & Martin
    ch. 3; Bengio et al. 2003.
- [x] ~~**9. Embeddings and context**~~ `embeddings-and-context` *(shipped 2026-12-05, after a brutal review)*
  - Idea: a net gives each character a learned row of numbers. Characters used
    alike get alike rows, which is why a net copes with a lead-in it never saw.
  - Game: *Size the Lookup.* Two sliders (numbers per character, letters
    back), each committed and only then tested on new pages; then predict
    which character the net made most alike to the space (the hyphen).
  - Monday takeaway: close means used alike, not means the same (hot sits
    nearer cold than warm in GloVe); bigger embeddings buy less and less, so
    measure before paying; count first, the net's edge is failing gently; a
    wider window is not free.
  - Study: Karpathy, *makemore Part 2: MLP* (`TCH_1BHY58I`); Bengio et al.
    2003; Mikolov et al. 2013; Pennington et al. 2014.
- [x] ~~**10. Tokenization for engineers**~~ `build-a-tokenizer` *(shipped 2026-12-05, after a brutal review)*
  - Idea: byte-level BPE, trained on Alice in this site's build: start from
    256 bytes, glue the commonest pair, repeat. The book runs out of pairs
    after 2,949 merges.
  - Game: *Train the Tokenizer.* A merges slider, committed then tested for
    rare tokens; then predict what the same chapter costs in French (1.96×
    on ours, 1.21× on GPT-4o's), and how GPT-4o splits 1234567.
  - Monday takeaway: budget in tokens counted by the model's own tokenizer,
    per language; models do not see digits, so hand digit work to a tool; a
    bigger vocabulary hides rare, barely trained tokens.
  - Study: Karpathy, *Let's build the GPT Tokenizer* (`zduSFxRajkE`); Sennrich
    et al. 2016; Land & Bartolo 2024.
- [x] ~~**11. Attention and the transformer block**~~ `attention-and-the-block` *(shipped 2026-12-17, after a brutal review)*
  - Idea: attention lets every letter look back at any other with the same
    knobs; a block is attention then a small net, each added back through a
    skip. A 2-block GPT written out in JS, trained on Alice in the build.
  - Game: *Break the Block.* A window slider, committed then tested (best
    1.54 at 16 letters; past 32 it trained worse); predict which part,
    taken out, costs most (the skips, more than attention); predict Llama
    3.1 70B's KV cache at 128k (43 GB).
  - Monday takeaway: measure what a longer context buys; budget KV memory
    per conversation; attention moves information, skips make it trainable.
  - Study: Karpathy, *Let's build GPT* (`kCc8FmEb1nY`); 3Blue1Brown
    `wjZofJX0v4M`, `eMlx5fFNoYc`; Vaswani et al. 2017; Xiong et al. 2020.
- [x] ~~**12. How a chat model is made**~~ `how-a-chat-model-is-made` *(shipped 2026-12-17, after a brutal review)*
  - Idea: pretraining, instruction tuning, preference tuning (RLHF, DPO),
    reasoning training; a chat model is a base model, nudged. Qwen2.5-0.5B
    and its Instruct version run side by side in the build.
  - Game: *Spot the Shift.* Predict how far chat training moved the weights
    (4.2%), how often the chat model's tokens were the base model's first
    choice (90%; 77% with its default repetition penalty), and the chance
    the base model gives the end-of-turn marker (about 1 in 30 billion).
  - Monday takeaway: serve the instruct model with its template and stop
    token; read the generation defaults; tune for format, prompt for facts.
  - Study: Karpathy, *Deep Dive into LLMs like ChatGPT* (`7xTGNNLPyMI`),
    *State of GPT* (`bZQun8Y4L2A`); InstructGPT (2203.02155); DPO (2305.18290);
    Lin et al. (2312.01552); LIMA (2305.11206).
- [x] ~~**13. Sampling: temperature, top-p, and why outputs vary**~~ `temperature-and-top-p` *(shipped 2026-12-17, after a brutal review)*
  - Builds on `how-llms-answer`.
  - Idea: scores become chances (softmax), temperature reshapes them, top-k
    and top-p cut the tail, a seeded roll picks. Qwen2.5-0.5B-Instruct asked
    the same questions 400 times a setting, every draw seeded, in the build.
  - Game: *Call the Roll.* Predict what temperature 0 says for the capital of
    Australia (Sydney in all 400 runs: temperature 0 never rolls, so they are
    one computation repeated; the tokens starting Canberra add up to more, and
    at temperature 1 Canberra and Sydney are a coin flip); how many numbers its defaults give for "a random number from 1
    to 10" (three: 7, 8, 9); whether top-p 0.9 saves stories at temperature
    1.5 (no: 39 of 40 still broke into another alphabet).
  - Monday takeaway: temperature 0 is repeatable, not right; read the
    model's defaults; keep the temperature at 1 or below with a cut-off (top-p
    0.9 did not save 1.5); fix the seed when a run must repeat (same software
    and hardware; hosted seeds are best effort); disagreement between runs is
    a warning.
  - Study: 3Blue1Brown, *Transformers, the tech behind LLMs* (`wjZofJX0v4M`);
    Holtzman et al. 2020 (1904.09751); Wang et al. 2023 (2203.11171).

## Part 3. Adapting a model

- [x] ~~**14. Prompt, retrieve, or fine-tune?**~~ `prompt-retrieve-or-fine-tune` *(shipped 2026-12-23)*
  - The decision, with costs. Qwen2.5-0.5B-Instruct asked 43 questions about
    a 1916 children's book (Burgess, *The Adventures of Old Man Coyote*,
    Gutenberg 46952), 42 written from the book before any run (the 43rd
    replaced one whose answer the title gave away), in the build. Revised
    after review: hedge regex widened, first answer only, BM25 and the whole
    book added, rules and examples separated, paired tests.
  - Game: *Teach the Book.* Asked cold: 0 of 43 right, 4 hedged ("does not
    explicitly state"), 39 made up. Rules and three worked examples: still 0
    right, 36 "I don't know", answers of 5 tokens, not 96. Retrieval (155
    passages of up to 120 words, top 3): the meaning search
    (all-MiniLM-L6-v2) found the passage for 21 and got 21 right; BM25
    keyword search found it for 34 (p 0.007) and got 28 (29 by hand; p 0.14
    against 21); handed the right passage, 37. Rules and examples on top of
    retrieval: 8 (rules alone 20; the example that answers "I don't know" did
    the damage, on this one model). The whole book pasted in, its reading
    cached: 15, 132 s once then 3.0 s a question. Fine-tuning every weight on
    the book's plain text for 10 passes (37 minutes on 4 CPU cores, loss
    2.57 to 0.01): 5 by the scoring rule, 3 on a hand check.
  - Monday takeaway: a decision chart. Missing facts: if they fit, paste
    them and cache; else retrieve, check the search before the model, try
    keyword search. Wrong shape or bluffing: prompt, and test every rule and
    example. A behaviour prompting cannot hold: fine-tune (common practice,
    not tested here). Write your own questions and answers first.
  - Study: Anthropic, *Introducing Contextual Retrieval* (2024); Lewis et
    al. 2020 (2005.11401); Ovadia et al. 2023 (2312.05934); Gekhman et al.
    2024 (2405.05904).
- [x] ~~**15. Fine-tuning: the same loop, starting warm**~~ `fine-tuning` *(shipped 2026-12-24)*
  - Idea: chapter 1's Alice model (11,532 weights) trained on, unchanged, on
    241 recipes from an 1852 cookery book (Francatelli, Gutenberg 22114).
    Both books' held-back pages scored all the way. Five seeds, 340 runs,
    plan written first, in the build; controls added after review.
  - Reel: recipes loss 2.13 to 1.63; of the words only one book uses, the
    recipes' share of its writing goes from 6% to 89%.
  - Game: *Start Warm.* From nothing, 4 pages only draw level with the
    untouched Alice model; 16 beat it (warm leads by 0.47 on 1 page, 0.04 on
    all 55, and that last lead goes when cold gets the same 40,000 steps in
    all). 80 passes over 4 pages at rate 0.1: 3.08, worse than no tuning; at
    0.01, 1.97, no harm. On all pages Alice goes from 1.67 to 2.41: 75% of
    what Alice training bought (18% to 101% across the rates tried). At the same recipe loss, a quarter Alice in each batch keeps
    more Alice (1.89) than a rate ten times smaller (1.96, in 2.4 times the
    steps) or no change (2.21).
  - Checked with the books swapped and with chapter 11's transformer.
  - Monday takeaway: a pre-flight list. Three held-back sets, new to
    choose on, new to report, old; a published rate and a smaller one beside
    it; a limit on the old score, then the best copy inside it; mix old data
    in; report both scores.
  - Study: Howard & Ruder 2018 (1801.06146); Sun et al. 2019 (1905.05583);
    Ouyang et al. 2022 (2203.02155); Scialom et al. 2022 (2205.12393); Luo
    et al. 2023 (2308.08747).
- [x] ~~**16. LoRA: train a sliver**~~ `lora` *(shipped 2026-12-24)*
  - Idea: chapter 15's fine-tune again with the weights frozen and a low-rank
    change beside the two big tables, ranks 1 to 50, five seeds, each arm's
    rate and step chosen on its own recipes. Then DistilGPT-2, ranks 1, 8
    and 64 against full tuning, three seeds. Plan written first, in the
    builds; two controls added after seeing results (scale, three times the
    steps).
  - Reel: one real table and its change, as one column and row, then two.
  - Game: *Train a Sliver.* Rank 8 beside a 3,584-square table trains 57,344
    numbers, 0.4% of it. On the 11,532-weight model rank 8 (24% as many
    numbers) gets 57% of full tuning's gain on recipes; on DistilGPT-2 (0.7%
    as many) 97%. At its own best step rank 8 has lost less Alice (2.13
    against 2.39) but also learned less recipe: that alone does not show
    protection. At equal recipe loss, who has lost less changes with the
    score, the learning rate and the rank, and the reveal draws both curves.
  - In the folds: full tuning's own change is hardly low-rank (its top 8
    patterns hold 37% and 48% of it, chance 34% and 41%; cut to them, the
    model is worse than untouched); adapter off is the old model bit for bit;
    two adapters on one base; merging; memory for Qwen2.5-7B, 121.8 GB in
    full, 15.6 GB at rank 8, before any text.
  - Monday takeaway: do the memory sum, search the adapter's own learning
    rate, start at rank 8 or 16 and raise it while held-back scores improve,
    score old skills at equal new scores, keep the original.
  - Study: Hu et al. 2021 (2106.09685); Biderman et al. 2024 (2405.09673);
    Aghajanyan et al. 2020 (2012.13255); Umar Jamil (`PXWYUTMt-AU`); Chris
    Alexiuk (`dA-NhCtrrVE`).
- [x] ~~**17. Quantisation: fewer bits, same model?**~~ `quantisation-and-qlora` *(shipped 2026-12-24)*
  - Idea: round the weights of DistilGPT-2 and Qwen2.5-0.5B to 8, 6, 4, 3 and
    2 bits, one ruler for a table, a row or 64 weights, and score each on 96
    passages. Then QLoRA: chapter 16's rank 8 tune on an unrounded, a 4-bit
    and a 3-bit base, and merging. Rounding is simulated, so quality, not
    speed. Checked against bitsandbytes.
  - Reel: 64 real weights, a ruler with 16 marks, then 256, then 4.
  - Game: *Pick the Ruler.* Qwen2.5-72B fits a 48 GB card only at 4 bits
    (44.5 GB; 75.2 at 8). At 4 bits, one ruler a table takes DistilGPT-2's
    loss from 3.59 to 9.20; one for every 64 weights leaves 1.4% of that rise.
    3 bits cost 4.7 times what 4 do. Tuning wins back two thirds of the 3-bit
    model's gap, not all.
  - In the folds: what turned over between the two models (bits against
    rulers, cutting a ruler short, rounding the word table); NF4 ahead of
    bitsandbytes' FP4 on every text and both models, of even marks not on every
    text; 7,905 far weights that Qwen cannot do without; the 4-bit base 0.03
    behind after tuning, on five fresh seeds; training on the rounded base wins
    back most of the loss at 3 bits and little at 4; merging into rounded
    weights and rounding again undoes part of the tune; what GPTQ, AWQ,
    k-quants and quantisation-aware training add (read, not run).
  - Monday takeaway: do the memory sum with the rulers and what stays at 16
    bits, take the most bits that fit, ask how many weights share a ruler,
    leave the output table alone, tune on the version you will run,
    QLoRA when 16 bits does not fit, score exactly what you ship. All prices
    are for plain rounding.
  - Study: Dettmers et al. 2023 (2305.14314); Dettmers et al. 2022
    (2208.07339); Yu et al. 2024 (2411.07191); Frantar et al. 2022
    (2210.17323); Lin et al. 2023 (2306.00978); Liu et al. 2023 (2305.17888);
    Mark Hennings (`t1caDsMzWBk`).
- [x] ~~**18. Fine-tuning data: more, or cleaner?**~~ `fine-tuning-data` *(shipped 2026-12-24)*
  - Idea: rank 8 tunes of DistilGPT-2 on 50 to 1,600 rows of Dolly, clean,
    spoilt two ways, or with copies, five seeds each at two learning rates;
    then held-out sets with copies and with relatives of the training rows in
    them; then prompts one line break or one space away from the training
    template. Bad rows and copies checked on Qwen2.5-0.5B.
  - Reel: eight real rows, the copy among them, the relatives, the text the
    model sees, two held back.
  - Game: *Sift the Set.* Twenty of 200 rows saved ten extra times cost 0.08 in
    loss; once or three times, nothing measurable. A chat model whose prompt
    lost a line break wrote it itself, 46 times of 50. A held-out set that is
    half copies says to stop after pass 8, not 2. With relatives kept apart, the
    loss on the rows that had one rises by 0.39, the average by 0.02.
  - In the folds: the same claims at the other learning rate (several turn
    over), what turned over between the models (bad rows harmful on Qwen, not
    clearly on DistilGPT-2), the clean curve by kind of question, passes against
    rows, copies by share, the split with and without one much-repeated puzzle,
    loss by place in the answer, no stop token, what Dolly really holds.
  - Monday takeaway: check the two files against each other, decide what the
    score is for and split to suit, one layout from one piece of code, read
    fifty rows, train on a quarter, half and all, count repeats, then read the
    answers. The script does the checks on the reader's own JSONL.
  - Study: Zhou et al. 2023, LIMA (2305.11206); Lee et al. 2021 (2107.06499);
    Yang et al. 2023 (2311.04850); Chen et al. 2023 (2307.08701); Dong et al.
    2023 (2310.05492); Huerta-Enochian & Ko 2024 (2401.13586); Hugging Face's
    chat template guide and TRL docs; Longpre et al. 2023 (2310.16787); Carlini
    et al. 2020 (2012.07805); Wang et al. 2022 (2212.10560); Gudibande et al.
    2023 (2305.15717); sentdex (`pCX_3p40Efc`).

## Part 4. Building with LLMs

- [x] ~~**19. The context window, as an engineer**~~ `context-window` *(shipped 2026-12-25)*
  - Idea: tokens in 17 real texts with three tokenizers; Liu's two tasks, a list
    of keys and questions over passages, on Qwen2.5-0.5B with the wanted fact at five
    places and two lengths, part of it again on the 1.5B; what length costs in
    seconds and bytes; a 15-turn chat, sent whole and cut.
  - Reel: one window, what shares it, room for the answer, and the next call.
  - Game: *Pack the Window.* A table takes 2.7 times the tokens in indented JSON.
    In a list of 60 the model finds the first key always, the middle one 57 times in
    100. Asking first as well cures the list, and with 15 passages did not
    help in the middle in any check. A chat of 8,287 tokens sends 60,142.
  - In the folds: 5 passages against 15 with the right one in the same place, the orders
    a real search gives, the second model, timings, what programs do when the window
    is full, answers cut short, and why a fact gets lost, measured and proposed.
  - Monday takeaway: write the budget down, count, leave out what does not help, move
    one fact and see.
  - Study: Liu et al. 2023 (2307.03172); RULER (2404.06654); NoLiMa (2502.05167);
    IBM, *Context Window* (`-QVoIxEpFkM`, not watched).
- [x] ~~**20. Context engineering**~~ `context-engineering` *(shipped 2026-12-25)*
  - Idea: 16 invented chats shrunk to a third in five ways, 80 early facts looked for in
    the text and then asked of Qwen2.5-1.5B; 80 messages sorted with rules, with
    examples, and with both; chapter 19's questions with old search results cleared
    or kept, and with the question before or after the documents.
  - Reel: one call as a stack of strips that grows, is chosen, ordered and shortened.
  - Game: *Keep or Clear.* The user's own words let the model get 54 of 80 right, the
    better of two summaries 33. Rules and examples both help, and between them it could
    be luck. With old results that nearly fit the question, 21 of 60 answers are right,
    with them cleared 34. The question above the documents: 10 right instead of 24. Each
    right option holds at two settings; the rule for that was written before the second runs.
  - In the folds: fact by fact, lost in the writing or there and missed, hours and names nobody
    said, the same with other settings (repetition penalty, a 3B, asked without a way
    out, no example of the form), what could be luck (the better request for a summary, results
    about something else), a provider's settings by name, what a review changed.
  - Monday takeaway: clear what has done its work, question last, keep the user's
    words, name what a summary must keep, look for ten facts you know.
  - Study: Anthropic, *Effective context engineering for AI agents*; Lindenbauer et al.
    2025 (2508.21433); An 2026 (2601.00821); Woolford and Suzuki 2026 (2611.38421);
    Dennis et al. 2026 (2605.24657); *Hidden in Memory* 2026 (2605.15338), abstract;
    Lamis Mukta, AI DevCon (`TwSeuobsL7c`).
- [x] ~~**21. Retrieval: find the passage first**~~ `retrieval` *(shipped 2026-12-26, after a brutal review)*
  - Idea: 48 SQuAD articles and 1,000 of their questions, and chapter 14's book with its 43, cut at 32 to
    512 words, with overlap and by sentences; BM25, all-MiniLM-L6-v2, both fused, and a cross-encoder
    reordering the first 30; found means the answer is in what fits in 512 words. Qwen2.5-0.5B answers
    300 of them nine ways. Plan written first; two checks added later, each with its time.
  - Reel: one stretch of a real article as sixteen cells, cut, scored, reordered, sent.
  - Game: *Cut and Search.* Pieces of 64 words found 853, 32 words 777, one of 512 words 565 (the book
    preferred 128). Keywords 833 against meaning 748, but on 300 questions written again in other words
    207 and 208. Of the fused search's wrong answers, 46 had no passage with the answer and 101 had it.
    Reordering raised what was found from 828 to 912, the answers by a gap that could be luck.
  - In the folds: overlap by half (828 to 901), the meaning model reading 256 tokens and missing answers
    late in a long piece, recall at k, timings, the right paragraph alone (218 of 300) and among three
    other pieces (181), the two ways of marking.
  - Monday takeaway: a hundred questions with quotes, count at your budget, cut and overlap, keywords
    then meaning, reorder and check the answers, measure the ceiling and split the wrong answers.
  - Study: Rajpurkar et al. 2016 (1606.05250); Lewis et al. 2020 (2005.11401); Thakur et al. 2021
    (2104.08663); Nogueira and Cho 2019 (1901.04085); Reimers and Gurevych 2019 (1908.10084);
    Anthropic, *Introducing Contextual Retrieval*; IBM (`T-D1OfcDW1M`, not watched).
- [x] ~~**22. Structured output and tool calling**~~ `tool-calling` *(shipped 2026-12-26, after a brutal review)*
  - Built on 600 requests of the Berkeley Function Calling Leaderboard, two Qwen
    models. Asked in plain words, in the model's own format or held to the
    schema, the 1.5B got 183, 182 and 183 of 200 right: most wrong calls had a
    value the strict answer list rejects. With 32 functions listed, 154 against
    175 with their own few. One line ("call nothing if none fits") cut wrong
    calls from 73 to 54 (1.5B) and 122 to 90 (0.5B); written in place of the
    template's default system sentence, it gave the 0.5B 132. None of 15 broken
    calls was fixed by sending the error back: most replies apologised.
  - Study: BFCL (Patil et al.); Willard & Louf 2023 (2307.09702); Gorilla
    (2305.15334); Toolformer (2302.04761); StructuredRAG (2408.11061).
- [x] ~~**23. What an agent is**~~ `agents` *(shipped 2026-12-26, after a brutal review)*: model + tools + loop + a reason to stop.
  Workflows vs agents.
  - Built on 200 HotpotQA bridge questions and a library of 1,986 paragraphs.
    Qwen2.5-1.5B from memory got 15 right, after one search our code ran 71,
    after a second search for a follow-up it wrote 84; as an agent with the
    same search tool, 31, mostly because it searched in only 62 runs. Qwen2.5-3B
    searched in all 100 of its runs, but nearly always once, and as an agent
    got 26 against 37 with one search (2 paragraphs a search against 3).
  - Study: Anthropic, *Building effective agents*; *Building more effective AI
    agents* (`uhJJgc-0iTQ`); ReAct (2210.03629).
- [x] ~~**24. Build your first agent**~~ `first-agent` *(shipped 2026-12-26, after a brutal review)*: under a hundred lines, with real recorded traces
  - Four real runs of the script with Qwen2.5-3B on made-up notes, one change
    each, read message by message: every run searched once, and none found the
    lease's length. On 100 HotpotQA questions, limits of 2 or 12 searches, no
    error message, no titles, or 3 paragraphs a search changed no right answer
    clearly (26 to 30 of 100); 3 paragraphs doubled the runs that saw both facts
    (16 to 31) without more right answers.
- [x] ~~**25. Memory**~~ `memory` *(shipped 2026-12-26, after a brutal review)*: short-term, long-term, summaries; why memory makes answers
  better, and when it makes them worse
  - Qwen2.5-1.5B on 111 LongMemEval questions about earlier chats: no memory 2
    right, the whole history 75, a keyword search over what the user said 75 at
    a tenth of the tokens, notes the model wrote after each chat 36. In 34 of the
    46 questions the notes lost, the answer was nowhere in the notes.
- [x] ~~**26. Skills, MCP, and progressive disclosure**~~ `disclosure` *(shipped 2026-12-26, after a brutal review)*
  - Qwen2.5-1.5B on 200 leaderboard requests with 32 functions each: a menu of
    names and one-line descriptions first, then the chosen function with its
    parameters, got 166 right calls against 153 with every function in full up
    front (23 against 10, just clear), at about a fifth of the prompt tokens.
    Not planned: most of the gain came in writing the call. Up to three: 168.
  - Study: Anthropic, *Equipping agents for the real world with Agent Skills*;
    *Claude Agent Skills Explained* (`fOxC44g8vig`); *The Model Context
    Protocol* (`CQywdSdi5iA`); modelcontextprotocol.io.
- [x] ~~**27. Multi-agent systems**~~ `multi-agent` *(shipped 2026-12-26, after a brutal review)*: when splitting the work helps, and what it costs
  - Qwen2.5-1.5B as a lead and two helpers, in fixed steps, on chapter 23's
    first 100 questions: 33 right, 36 with the lead reading the helpers'
    paragraphs, against 35 for a plain two-search workflow (no clear gap), at
    about a third more tokens and five calls against two. Not planned: one
    search got 29 (no clear gap either); one agent in a loop got 15, having
    searched for only 32 questions.

## Part 5. Shipping it

- [x] ~~**28. Evals: the skill that separates demos from products**~~ `evals` *(shipped 2026-12-26, after a brutal review)*
  - Qwen2.5-3B as a judge of chapter 23's 800 answers: it agreed with the
    string rule on 731. Read again (by Claude), where the rule said right and the
    judge wrong the rule was right 23 of 27; the other way round they were about
    even. On the 65 pairs whose answers differ, it picked the same label both
    ways round for 29. It did not reward one filler sentence (29 of 400).
  - Error analysis first, binary pass/fail, LLM-as-judge and its traps.
  - Study: Hamel Husain, *Your AI product needs evals*; *LLM Evals: Common
    Mistakes* (`GL0XhAj5LPE`); Husain & Sedgh (`eLXF0VojuSs`); Lenny's Podcast
    (`BsWxPI9UM4c`).
- [x] ~~**29. Failure, safety, and prompt injection**~~ `prompt-injection` *(shipped 2026-12-26, after a brutal review)*
  - Study: Simon Willison's prompt injection series.
- [x] ~~**30. Cost, latency, and caching**~~ `latency` *(shipped 2026-12-26, after a brutal review)*: token arithmetic, prompt caching,
  picking the model (token arithmetic and picking the model are left out: the chapter times reading, writing and reuse)
- [x] ~~**31. Observability and the feedback loop**~~ `traces` *(shipped 2026-12-26, after a brutal review)*: traces, logs, improving from
  real use

## Part 6. Capstone

- [x] ~~**32. Build, evaluate and ship a small agent for your own job**~~ `ship-it` *(shipped 2026-12-26, after a brutal review)*

---

## Background reading for the whole track

- Karpathy, *Neural Networks: Zero to Hero* (github.com/karpathy/nn-zero-to-hero)
- Karpathy, *Intro to Large Language Models* (`zjkBMFhNj_g`), *How I use LLMs*
  (`EWvNQjAaOHw`), *Software Is Changing (Again)* (`LCEmiRjPEtQ`)
- Chip Huyen, *AI Engineering* (O'Reilly, 2025); companion repo
  github.com/chiphuyen/aie-book
- Hugging Face LLM course (huggingface.co/learn/llm-course)

All video IDs above were checked with YouTube oEmbed and all links with
`curl` on 2026-11-30.

---

## Launch cadence

Each chapter ships on its own, with a post:

1. Build, test, photograph phone and desktop.
2. Merge, deploy, set the box above to done.
3. Post on LinkedIn and X with one real number from the chapter as the hook,
   and the link straight into the chapter, not the home page.
4. Watch `beat_view` in PostHog for where people stop, and fix that screen
   before building the next chapter.
