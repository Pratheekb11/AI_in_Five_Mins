import type { Ink } from "./ink";

/**
 * The syllabus: six chapters, three closers, and the rabbit hole.
 */

export type LessonStatus = "ready" | "building";

/*
  Nothing is "building" right now, and while that stays true there is no
  `lessons/[slug]` route.
*/
export type Track = "chapter" | "close" | "engineer" | "how" | "ml";

export type Lesson = {
  slug: string;
  track: Track;
  /** Position within its own track, 1-indexed. */
  number: number;
  title: string;
  /** One line, on the home page and at the top of the module. */
  standfirst: string;
  /** What the learner plays. Written as a noun, because it is a thing. */
  machine: string;
  /** The one thing you should still know a month later. Chapters and closers. */
  nugget?: string;
  minutes: number;
  ink: Ink;
  status: LessonStatus;
  /**
   * The question you must be able to answer in plain words to have understood
   * this module. Present on every module in the practical track.
   */
  feynman?: string;
  /**
   * What to do differently the next time you open an assistant. Printed on the
   * closing screen, above the way onward, so a reader who stops here still
   * leaves with something they can use. Chapters only.
   */
  habit?: Habit;
};

export type Habit = {
  /** The heading above the habit. Defaults to the assistant-user one. */
  kicker?: string;
  /** The habit, as an instruction. */
  line: string;
  /** A prompt somebody would actually type before this chapter. */
  instead: string;
  /** The same request, written the way this chapter argues for. */
  try: string;
};

export const TRACKS: Record<Track, { title: string; blurb: string }> = {
  chapter: {
    title: "The six chapters",
    blurb:
      "The whole thing, in order, in about an hour. Each chapter is one idea and one game, and every game makes you commit to a guess before it shows you what a real model actually did.",
  },
  close: {
    title: "Before you go",
    blurb:
      "The part you take to work. A puzzle that changes every day, your own week sorted into what you would hand over, and a hard look at what you are willing to paste in.",
  },
  engineer: {
    title: "Become an AI engineer",
    blurb:
      "From a model's very first lesson to shipping an agent you have actually tested. Real training runs, the real theory, and code you can run yourself, released one chapter at a time. Each chapter leaves you one thing you can use at work the next day.",
  },
  ml: {
    title: "Machine learning from scratch",
    blurb:
      "The craft underneath all of it, from the first idea to the mistakes that cost people money. Every module is one real dataset, one thing you predict before you are shown, and one number that settles it. No maths beyond arithmetic is assumed.",
  },
  how: {
    title: "Down the rabbit hole",
    blurb:
      "Optional depth, as far down as you care to go. Every one of these is linked from the moment inside a chapter where you would actually want it, so you should never need to start here. Real tokenizers, real word vectors, real probabilities.",
  },
};

export const LESSONS: Lesson[] = [
  // ----------------------------------------------------------- the chapters --
  {
    slug: "what-an-llm-is",
    track: "chapter",
    number: 1,
    title: "What an LLM actually is",
    standfirst:
      "A very good next-word guesser, trained on an enormous amount of text. That is the whole trick.",
    nugget: "It predicts what sounds right, not what is right.",
    machine: "Beat the Predictor",
    minutes: 7,
    ink: "blue",
    status: "ready",
    feynman: "Why does ChatGPT sometimes confidently make things up?",
    habit: {
      line: "Check the one detail you are going to rely on.",
      instead: "Give me the key statistics on remote work productivity.",
      try: "Give me the key statistics on remote work productivity, with a source link for each one.",
    },
  },
  {
    slug: "tokens",
    track: "chapter",
    number: 2,
    title: "Tokens",
    standfirst:
      "Before a model reads anything, it cuts your text into pieces. Cut them yourself.",
    nugget: "It sees chunks, not letters.",
    machine: "Token Chopper",
    minutes: 7,
    ink: "pink",
    status: "ready",
    habit: {
      line: "Do not ask it to count. Ask it to use a counter.",
      instead: "How many words are in this paragraph?",
      try: "Write and run code that counts the words in this paragraph.",
    },
  },
  {
    slug: "context-is-everything",
    track: "chapter",
    number: 3,
    title: "Context is everything",
    standfirst:
      "It only knows what is in front of it right now: your prompt, this chat, your attachments. Nothing else.",
    nugget: "No context, no chance.",
    machine: "Context Budget",
    minutes: 7,
    ink: "teal",
    status: "ready",
    feynman: "Why does it forget what I said forty messages ago?",
    habit: {
      line: "Paste the real thing instead of describing it.",
      instead: "Help me reply to my landlord about the deposit.",
      try: "Here is my landlord's email, pasted below. I want the full deposit back. Write a polite reply under 120 words.",
    },
  },
  {
    slug: "prompting-as-delegation",
    track: "chapter",
    number: 4,
    title: "Prompting as delegation",
    standfirst:
      "Treat it like a sharp new intern. Give it a role, a goal, constraints, a format, and an example of what good looks like.",
    nugget: "Delegate, do not converse.",
    machine: "Show, Don't Ask",
    minutes: 8,
    ink: "yellow",
    status: "ready",
    feynman:
      "If I gave this instruction to a stranger, would they produce what I want?",
    habit: {
      line: "Show it one example of what good looks like.",
      instead: "Write a catchy caption for my bakery's new cookie.",
      try: "Here is a caption of ours that did well: \"Warm, gooey, gone by noon.\" Write five like it for our new oat cookie.",
    },
  },
  {
    slug: "where-it-breaks",
    track: "chapter",
    number: 5,
    title: "Where it breaks",
    standfirst:
      "Made-up facts, stale knowledge, caving the moment you push back, and arithmetic it cannot do.",
    nugget: "Agreeable is not the same as correct.",
    machine: "Pushback",
    minutes: 8,
    ink: "pink",
    status: "ready",
    feynman: "How would I catch this if it were wrong?",
    habit: {
      line: "Ask neutral questions. Do not hand it the answer.",
      instead: "Coffee is bad for your heart, right?",
      try: "What does the evidence say about coffee and heart health? Give the strongest case on each side.",
    },
  },
  {
    slug: "tools-change-the-game",
    track: "chapter",
    number: 6,
    title: "Tools change the game",
    standfirst:
      "Search, code and file access turn a guesser into a doer. Knowing which mode you are in tells you how far to trust it.",
    nugget: "Guessed, looked up, or calculated?",
    machine: "Provenance Detective",
    minutes: 7,
    ink: "blue",
    status: "ready",
    feynman: "Did it look this up, calculate it, or guess it?",
    habit: {
      line: "Ask where the answer came from.",
      instead: "What is 18% GST on ₹2,340?",
      try: "Use code to work out 18% GST on ₹2,340, and show the calculation.",
    },
  },

  // ------------------------------------------------------------ before you go --
  {
    slug: "verification-habits",
    track: "close",
    number: 1,
    title: "Verification habits",
    standfirst:
      "Match how hard you check to what being wrong would cost. A typo is cheap. A wrong figure in a client deck is not.",
    nugget: "A wrong answer reads exactly like a right one.",
    machine: "Hallucination Hunt",
    minutes: 7,
    ink: "yellow",
    status: "ready",
    feynman: "What is the worst thing that happens if this output is wrong?",
  },
  {
    slug: "task-audit",
    track: "close",
    number: 2,
    title: "The task audit",
    standfirst:
      "Sort your own week into four buckets. That list is your personal map of what to hand over.",
    nugget: "It helps most where you are weakest.",
    machine: "The Bucket Sort",
    minutes: 8,
    ink: "teal",
    status: "ready",
    feynman: "Which of my tasks would I be embarrassed to have handed over?",
  },
  {
    slug: "judgment-and-limits",
    track: "close",
    number: 3,
    title: "Judgment and limits",
    standfirst:
      "Pasting is disclosing. And there is a line between using a tool and outsourcing your thinking.",
    nugget: "Anything you paste, you have already shared.",
    machine: "The Paste Test",
    minutes: 8,
    ink: "pink",
    status: "ready",
    feynman: "If this tool vanished tomorrow, could I still do my job?",
  },

  // ------------------------------------------- machine learning from scratch --
  {
    slug: "features-and-labels",
    track: "ml",
    number: 1,
    title: "Features and labels",
    standfirst:
      "Before anything can be learned, the thing in front of you has to become numbers. What survives that translation is all a model will ever know.",
    nugget: "A model sees your features, never your data.",
    machine: "The Feature Bench",
    minutes: 8,
    ink: "blue",
    status: "ready",
    feynman: "What did my data turn into, and what got thrown away?",
  },

  {
    slug: "train-and-test",
    track: "ml",
    number: 2,
    title: "Train and test",
    standfirst:
      "A model scored on the data it studied is a student marking their own homework. Lock some of it away before you start, or you will never know what you have.",
    nugget: "A perfect training score is the signature of memorising.",
    machine: "The Holdout",
    minutes: 8,
    ink: "teal",
    status: "ready",
    feynman: "Which data was that accuracy measured on?",
  },

  {
    slug: "accuracy-is-a-liar",
    track: "ml",
    number: 3,
    title: "Accuracy is a liar",
    standfirst:
      "A model does not decide. It scores, and somebody draws a line. Move the line and every number you report moves with it, in opposite directions.",
    nugget: "Which mistake would you rather make?",
    machine: "Where's the Line",
    minutes: 9,
    ink: "pink",
    status: "ready",
    feynman: "Precision or recall, and which one does this job need?",
  },

  {
    slug: "overfitting",
    track: "ml",
    number: 4,
    title: "Overfitting",
    standfirst:
      "Give a model enough freedom and it will explain your examples perfectly, including the parts of them that were accidents.",
    nugget: "How much model you can afford depends on how much data you have.",
    machine: "Pick the Model",
    minutes: 9,
    ink: "yellow",
    status: "ready",
    feynman: "Did it find a pattern, or memorise these particular examples?",
  },

  {
    slug: "cross-validation",
    track: "ml",
    number: 5,
    title: "How sure is that number?",
    standfirst:
      "One split gives one accuracy, and it is a sample of size one. Hold out a different slice and the number moves, sometimes far enough to change your mind.",
    nugget: "A single score has a wobble, and nobody prints it.",
    machine: "One Fold or Ten",
    minutes: 8,
    ink: "teal",
    status: "ready",
    feynman:
      "How much would that number move if I had split the data differently?",
  },

  {
    slug: "logistic-regression",
    track: "ml",
    number: 6,
    title: "From a line to a probability",
    standfirst:
      "Two numbers per message, one straight line between them, and a curve that turns distance from that line into how sure the model is.",
    nugget: "A classifier draws a line, then measures how far you are from it.",
    machine: "Read the Score",
    minutes: 9,
    ink: "blue",
    status: "ready",
    feynman:
      "What is the model actually drawing, and what does its number mean?",
  },

  {
    slug: "decision-trees",
    track: "ml",
    number: 7,
    title: "Twenty questions",
    standfirst:
      "Ask the question that removes most uncertainty, then ask again on each pile you are left with. That is a decision tree, and you can read one out loud.",
    nugget: "The same measure, applied over and over.",
    machine: "Grow the Tree",
    minutes: 8,
    ink: "yellow",
    status: "ready",
    feynman: "Could I explain this model's decision to the person it affects?",
  },

  {
    slug: "ensembles",
    track: "ml",
    number: 8,
    title: "Many weak opinions",
    standfirst:
      "Sixty poor models voting beat one good one, but only if they disagree with each other. A crowd of identical models is one model.",
    nugget: "A vote spends disagreement.",
    machine: "Worth the Crowd",
    minutes: 8,
    ink: "teal",
    status: "ready",
    feynman: "Do these models make the same mistakes, or different ones?",
  },

  {
    slug: "clustering",
    track: "ml",
    number: 9,
    title: "Learning with no labels",
    standfirst:
      "Nobody says what anything means. The algorithm is given vectors and a number, and it returns that many groups whether or not there are that many things to find.",
    nugget: "With no labels, there is nothing to be right about.",
    machine: "Odd One In",
    minutes: 8,
    ink: "pink",
    status: "ready",
    feynman: "Does this group mean anything, or did I ask for it?",
  },

  {
    slug: "more-data-or-better-model",
    track: "ml",
    number: 10,
    title: "More data, or a better model?",
    standfirst:
      "The argument every team has, settled by measurement. Both answers are right, at different points on the same curve.",
    nugget: "Where you are on the curve decides it.",
    machine: "Buy the Upgrade",
    minutes: 8,
    ink: "blue",
    status: "ready",
    feynman: "How much data do I have, and what is the next one worth?",
  },

  // ------------------------------------------------------- the AI engineer --
  {
    slug: "learn-to-write",
    track: "engineer",
    number: 1,
    title: "Watch a model learn to write",
    standfirst:
      "A real neural network, trained from scratch on Alice in Wonderland. Loss, learning rate and memorising, read straight off the curve every training dashboard shows you.",
    nugget: "Watch the new-text line, not the practice one.",
    machine: "Train Your Own",
    minutes: 6,
    ink: "blue",
    status: "ready",
    feynman: "What is a loss number, and what does the learning rate change?",
    habit: {
      kicker: "Next time you see a training chart",
      line: "Judge it by the new-text line (validation loss), not the practice one.",
      instead: "Training loss keeps going down, so it is working.",
      try: "Validation loss is still falling alongside training loss. If it turns up, stop at its lowest point.",
    },
  },
  {
    slug: "backpropagation",
    track: "engineer",
    number: 2,
    title: "Backpropagation: who gets the blame",
    standfirst:
      "How a network knows which of its knobs to turn. Find the blame by hand on small real graphs, then watch one backward pass check out against the slow way.",
    nugget: "Blame flows backward, multiplied at every step.",
    machine: "Follow the Blame",
    minutes: 6,
    ink: "pink",
    status: "ready",
    feynman: "What does a gradient tell a knob, and why does it get computed backwards?",
    habit: {
      kicker: "Next time a training run stops learning",
      line: "Check whether the blame is reaching the knobs at all.",
      instead: "The loss is stuck, so try a bigger model.",
      try: "Print each layer's gradient size next to its weights' size. Missing means cut off, tiny everywhere with a stuck loss means vanishing, huge with a jumping loss means exploding. Zero them once per step.",
    },
  },
  {
    slug: "neurons-and-bends",
    track: "engineer",
    number: 3,
    title: "Neurons, layers, and why you need a bend",
    standfirst:
      "Stacked straight lines are still a straight line. Pick the smallest network that fits real data, from Alice in Wonderland to five years of Oxford sunshine, and see where the bends live in GPT-2.",
    nugget: "No bend, no curve: depth without an activation is one line.",
    machine: "Bend the Line",
    minutes: 6,
    ink: "teal",
    status: "ready",
    feynman: "Why can't stacking linear layers fit a curve, and what does adding a ReLU change?",
    habit: {
      kicker: "Next time a model will not get better",
      line: "Check it can bend at all before you make it bigger.",
      instead: "Add more layers until it improves.",
      try: "Look for an activation between every pair of layers, then compare sizes on held-out data, not training data.",
    },
  },
  {
    slug: "where-labels-come-from",
    track: "engineer",
    number: 4,
    title: "Supervised, unsupervised, self-supervised",
    standfirst:
      "Every model learns from answers. Who wrote them? Spend a label budget on real spam, and see why the next word is the free label that built every chatbot.",
    nugget: "Labels are the cost. Few labels? Start from a pretrained model, then measure.",
    machine: "Spend the Labels",
    minutes: 6,
    ink: "pink",
    status: "ready",
    feynman: "Where does the answer come from in supervised, unsupervised and self-supervised learning, and why does it matter how many labels you have?",
    habit: {
      kicker: "Next time you start a model with few labels",
      line: "Start from a pretrained model, then measure.",
      instead: "Train from scratch on the hundred examples you have.",
      try: "Put a pretrained encoder under a small classifier, and score it against a from-scratch baseline on the same held-out set.",
    },
  },
  {
    slug: "loss-vs-accuracy",
    track: "engineer",
    number: 5,
    title: "Loss, accuracy, and the gap between them",
    standfirst:
      "Accuracy is what you report; loss is what training sees. Find the texts that cost a real filter most, set its cut-off for a real job, and learn which number each moment needs.",
    nugget: "Never report accuracy alone. Read the costliest examples, and set the cut-off for the job.",
    machine: "Slide the Cut-off",
    minutes: 6,
    ink: "blue",
    status: "ready",
    feynman: "Why can a more accurate model have a higher loss, and what do you do when loss jumps?",
    habit: {
      kicker: "Next time someone shows you one accuracy number",
      line: "Ask for the loss, the two kinds of mistake, and the cut-off.",
      instead: "Ship the model with the higher accuracy at the default 50%.",
      try: "Sort your validation set by each example's loss and read the top ten, then pick the cut-off from the precision-recall table for the job.",
    },
  },
  {
    slug: "validation",
    track: "engineer",
    number: 6,
    title: "Validation: learning or memorising?",
    standfirst:
      "A model can get better at its practice pages and worse at everything else. Hold pages back, watch both, stop at the right moment, and catch a test that was quietly copied from training.",
    nugget: "Judge a model only on data it never trained on, and stop when that number stops improving.",
    machine: "Call the Stop",
    minutes: 5,
    ink: "teal",
    status: "ready",
    feynman: "How can a model improve on its training data and get worse at its job at the same time, and how do you catch it?",
    habit: {
      kicker: "Next time a model scores brilliantly",
      line: "Ask what it was tested on, and whether any of it was in training.",
      instead: "Trust the score and train it for longer to push it higher.",
      try: "Hold back a validation set before training, stop when its loss stops falling, and check the test set for exact copies of training examples.",
    },
  },
  {
    slug: "learning-rate",
    track: "engineer",
    number: 7,
    title: "Learning rate, batch size, and the schedule",
    standfirst:
      "The same model, the same text, and only the size of its nudges changed. Make a bigger batch keep up, find what Adam wants, and let the nudges shrink as it learns.",
    nugget: "Tune the learning rate with the batch and the optimiser it goes with, and let it fall as training ends.",
    machine: "Set the Pace",
    minutes: 5,
    ink: "pink",
    status: "ready",
    feynman: "Why does a learning rate that works in one run break another, and why shrink it as training goes on?",
    habit: {
      kicker: "Next time you set up a training run",
      line: "Pick the learning rate for this optimiser and this batch size, then let it fall towards the end.",
      instead: "Copy a learning rate from another project, or change the batch size and keep the old rate.",
      try: "Start from your optimiser's usual default, try a few rates three times apart, then start a few times higher and let a cosine schedule bring it down to a tenth or less.",
    },
  },
  {
    slug: "counting-to-neural-net",
    track: "engineer",
    number: 8,
    title: "From counting to a neural net",
    standfirst:
      "The simplest language model just counts which letter follows which. Build one from Alice, fix its fatal zero, and pit it against a real neural net.",
    nugget: "Count first. On one small book, the count table beat the net.",
    machine: "Count or Learn",
    minutes: 6,
    ink: "blue",
    status: "ready",
    feynman: "Why does a count table bet 0% on things it never saw, and what does a net do differently?",
    habit: {
      kicker: "Next time you train a model on text",
      line: "Score a simple counting model first, and never let any model bet exactly 0%.",
      instead: "Train the neural net and report its loss on its own.",
      try: "Count which letter or word follows which in the training text, add a pinch of fake counts to every cell, score it on the same text the net is tested on, and only trust the net if it beats that number.",
    },
  },
  {
    slug: "embeddings-and-context",
    track: "engineer",
    number: 9,
    title: "Embeddings and context",
    standfirst:
      "A net cannot read letters, so it gives each one a short list of numbers and learns them. Size that list, choose how far back it reads, and find out what alike really means.",
    nugget: "Close means used alike, not means the same.",
    machine: "Size the Lookup",
    minutes: 6,
    ink: "teal",
    status: "ready",
    feynman: "What does it mean when two things have alike embeddings, and why does that help a net on text it never saw?",
    habit: {
      kicker: "Next time you use embeddings to search",
      line: "Treat close as used alike, not as means the same, and pick the smallest size that is within a point of the best.",
      instead: "Trust the nearest match as the answer, at the biggest embedding size on offer.",
      try: "Check the top matches by hand for opposites and look-alikes (hot sits nearer cold than warm), add a second check such as a keyword filter or a reranker, and compare two embedding sizes on your own questions before paying for the bigger one.",
    },
  },
  {
    slug: "build-a-tokenizer",
    track: "engineer",
    number: 10,
    title: "Tokenizers, built",
    standfirst:
      "Build a byte-level BPE tokenizer, the kind GPT models use, merge by merge, on Alice. Choose its size, run it on French and German, and see how a real model reads a number.",
    nugget: "You pay in tokens, and a tokenizer is cheapest on what it was trained on.",
    machine: "Train the Tokenizer",
    minutes: 6,
    ink: "pink",
    status: "ready",
    feynman: "How does a tokenizer decide its pieces, and why does the same sentence cost more in some languages than others?",
    habit: {
      kicker: "Next time you budget tokens or debug a model",
      line: "Count tokens with the model's own tokenizer, per language, and do not rely on a model for digit-level maths.",
      instead: "Budget by word count, assume every language costs the same, and ask the model to add long numbers.",
      try: "Run a sample of your real inputs through the model's tokenizer in each language you serve, budget from those counts, and send sums, counts and anything digit by digit to a calculator or code tool.",
    },
  },
  {
    slug: "attention-and-the-block",
    track: "engineer",
    number: 11,
    title: "Attention, built",
    standfirst:
      "A small GPT, trained on Alice in this site's build. Choose how far back it reads, take its block apart, and work out what a long context costs a real model in memory.",
    nugget: "Attention lets every token look back at any other with the same knobs; how far back is worth paying for is something you measure.",
    machine: "Break the Block",
    minutes: 6,
    ink: "pink",
    status: "ready",
    feynman: "How does a transformer let each token use the ones before it, and what does reading further back cost?",
    habit: {
      kicker: "Next time you choose a context length or a model to serve",
      line: "Measure what a longer context buys on your own task, and budget the memory its keys and values take per conversation.",
      instead: "Use the longest context window offered because more context must be better, and size the GPU by the weights alone.",
      try: "Run your evaluation at two or three context lengths and keep the shortest that scores as well, then work out the key-value memory per token from the model's config (blocks × key-value heads × head size × 2 × bytes) and multiply by your context and your concurrent users before you choose the GPU.",
    },
  },
  {
    slug: "how-a-chat-model-is-made",
    track: "engineer",
    number: 12,
    title: "How a chat model is made",
    standfirst:
      "A real base model and the same model after chat training, run side by side in this site's build. Predict how far training moved it, how much of its answers it changed, and whether the base model knows when to stop.",
    nugget: "Chat training is a nudge on top of pretraining: it mostly changes how a model opens, sounds and ends, not what it knows.",
    machine: "Spot the Shift",
    minutes: 6,
    ink: "blue",
    status: "ready",
    feynman: "What does chat training change in a pretrained model, and what does it leave alone?",
    habit: {
      kicker: "Next time you pick a model or plan a fine-tune",
      line: "Serve an instruct model with its own chat template and stop tokens, and expect tuning to change style and format, not knowledge.",
      instead: "Put a base model behind a chat box, or fine-tune hoping to teach the model new facts.",
      try: "Format every request with the tokenizer's own chat template and stop on its end-of-turn token; when the output is in the wrong shape, try a few examples in the prompt or a small tuning set, and when the facts are wrong, give it the facts in the prompt instead.",
    },
  },
  {
    slug: "temperature-and-top-p",
    track: "engineer",
    number: 13,
    title: "Temperature and top-p",
    standfirst:
      "One real chat model, the same questions asked hundreds of times at each setting. Predict what temperature 0 says, which numbers a 'random' pick can land on, and whether top-p can rescue a story run too hot.",
    nugget: "Sampling settings change how the model rolls, not what it knows: the top token is not always the best answer, and top-p 0.9 did not save a temperature set too high.",
    machine: "Call the Roll",
    minutes: 6,
    ink: "yellow",
    status: "ready",
    feynman: "What do temperature, top-p and a seed each do to a model's next-token roll, and why does the same prompt give different answers?",
    habit: {
      kicker: "Next time you set a model's temperature or top-p",
      line: "Read the model's default sampling settings, keep the temperature at 1 or below with top-p on, fix a seed when a run must repeat, and ask more than once when one answer matters.",
      instead: "Trust temperature 0 to give the right answer, push the temperature up for creativity and hope top-p keeps it sane.",
      try: "Open the model's generation_config.json and note its temperature, top-p and top-k; run your prompt ten times at the setting you plan to ship and count the different answers; where they disagree, check the fact against a source rather than trusting the commonest answer.",
    },
  },
  {
    slug: "prompt-retrieve-or-fine-tune",
    track: "engineer",
    number: 14,
    title: "Prompt, retrieve, or fine-tune?",
    standfirst:
      "A small chat model, an old book it does not know, and the same 43 questions answered in this site's build: asked cold, with a better prompt, with the book searched and pasted in, with all of it pasted in, and after training on the book.",
    nugget: "A prompt changes how a model answers, not what it knows; for missing facts, put them in front of it, whole if they fit or by search, and check the search finds them before blaming the model.",
    machine: "Teach the Book",
    minutes: 7,
    ink: "teal",
    status: "ready",
    feynman: "When a model gets something wrong, how do you tell whether to fix the prompt, give it documents, or train it, and what does each cost?",
    habit: {
      kicker: "Next time a model gets your task wrong",
      line: "Name the gap first: missing facts go in front of the model (whole if they fit, else by search, and check the search), wrong format or bluffing to the prompt; measure each change on questions you answered yourself.",
      instead: "Fine-tune the model on our documents so it learns them.",
      try: "Write twenty questions about our documents with the answers from the text; ask the model cold, then with the passages a search finds; for each miss, check whether the search found the right passage, and try a keyword search beside the meaning search; test each prompt rule and example on the same questions before keeping it.",
    },
  },
  {
    slug: "fine-tuning",
    track: "engineer",
    number: 15,
    title: "Fine-tuning: the same loop, starting warm",
    standfirst:
      "Chapter 1's model writes like Alice in Wonderland. Put it back in the same training loop with a Victorian cookery book, and score it on both books all the way: how fast the new style comes, what a trained start saves, and what it forgets.",
    nugget: "Fine-tuning is ordinary training started from trained weights: it needs less new text, and it writes over what the model could do before. Score the old skill too; mixing some old text back in saves much of it, not all.",
    machine: "Start Warm",
    minutes: 7,
    ink: "pink",
    status: "ready",
    feynman: "What does a fine-tune keep from the model it started from, what does it lose, and how would you find out before you shipped it?",
    habit: {
      kicker: "Next time you fine-tune a model",
      line: "Hold back three sets before you start: new examples to choose on, new examples to report on, and a sample of what the model already does. Decide how far the old score may fall, and keep the best new score inside that limit.",
      instead: "Fine-tune the model on our examples and check the training loss went down.",
      try: "Score the untouched model on all three sets. Train at a published starting rate, saving and scoring a copy as you go. Of the copies within your limit on the old score, keep the best on the choosing set, then report it on the others. Compare a run with some of the old kind of data mixed in.",
    },
  },
  {
    slug: "lora",
    track: "engineer",
    number: 16,
    title: "LoRA: train a sliver",
    standfirst:
      "Chapter 15 moved every weight to teach a model recipes. Freeze them all instead and train a thin strip of numbers beside them: what that saves, what the rank buys, and how to tell whether it really forgets less.",
    nugget: "LoRA freezes a model and learns a small low-rank change beside its tables. At a low rank that is under 1% of a big model’s weights, and on an 82-million-weight model it came close to full tuning. Unplug it and the original is back; plugged in, score the old skills too.",
    machine: "Train a Sliver",
    minutes: 7,
    ink: "blue",
    status: "ready",
    feynman: "In a LoRA fine-tune, what is frozen, what is trained, what does the rank buy, and when would you still tune every weight?",
    habit: {
      kicker: "Next time you tune a model with LoRA",
      line: "Start at a low rank beside every table in the blocks, search the learning rate for the adapter itself, and raise the rank only while the score on held-back examples improves. Score the old skills with the adapter on, and keep the original model.",
      instead: "Set up LoRA with the default settings and our usual fine-tuning learning rate.",
      try: "Tune adapters at ranks 8 and 64, each at three learning rates: our full fine-tuning rate, ten times it and thirty times it. Pick by the choosing set, report on the test set, and score the old tasks at several points along each run, so they can be compared at equal new scores. If rank 64 is clearly ahead, try higher, then compare with full tuning.",
    },
  },
  {
    slug: "quantisation-and-qlora",
    track: "engineer",
    number: 17,
    title: "Quantisation: fewer bits, same model?",
    standfirst:
      "A LoRA fine-tune still holds every frozen weight at two bytes. Round them to fewer bits, on two real models, and measure it: what fits in memory, what it costs the model, and whether an adapter can still learn on top.",
    nugget: "Quantising rounds each weight to the nearest of a few allowed marks. How the marks are placed, and which tables you round, can matter more than the number of bits. QLoRA keeps the frozen model at 4 bits and trains a small, unrounded adapter beside it.",
    machine: "Pick the Ruler",
    minutes: 7,
    ink: "teal",
    status: "ready",
    feynman: "What is lost when a weight is stored in 4 bits instead of 16, what decides how much, and what does QLoRA do about it?",
    habit: {
      kicker: "Next time a model does not fit your graphics card",
      line: "Work out the bytes first: weights times bits, plus the rulers, plus what stays at 16 bits, plus room for the text. Take the most bits that fit, give each small group of weights its own ruler, and score it against the 16-bit model on your own held-back text.",
      instead: "Load the biggest model we can in 4 bits and see if the answers look fine.",
      try: "Score the model at 16, 8 and 4 bits on the same few hundred held-back examples of your own task, and look at the difference example by example. Check which layers the library left alone. If you tune an adapter, tune it on the version you will run, score it there, and score it again after any merge.",
    },
  },
  {
    slug: "fine-tuning-data",
    track: "engineer",
    number: 18,
    title: "Fine-tuning data: more, or cleaner?",
    standfirst:
      "A fine-tune becomes what its rows are. Spoil them, copy them, hold back the wrong ones, lay them out a little differently, and train real models each time to see what it does.",
    nugget: "A fine-tune is decided by its rows, and so is its score. Copies of training rows in the held-out set make the score too good; relatives make it a score for familiar questions, not new ones. The number tells you neither.",
    machine: "Sift the Set",
    minutes: 7,
    ink: "pink",
    status: "ready",
    feynman: "You are handed 5,000 question-and-answer rows to tune a model on. What do you check before training, how do you split them, and why can a good held-out score still be wrong?",
    habit: {
      kicker: "Next time somebody hands you a training file",
      line: "Before any training: check that no held-out row is also a training row, read fifty rows, and decide what the score is for. If it is for kinds of question or customers the model has not seen, hold out whole groups of look-alikes. Then compare one training example with what your program sends, character by character.",
      instead: "Shuffle it, hold out ten percent, and start the run.",
      try: "Run the script from this chapter on your own file. Look at how many held-out rows have a relative in training, and score those apart from the rest. Then train on a quarter, half and all of your good rows, with a few seeds each: if the loss is still falling at the last step, more rows of the same kind will probably help.",
    },
  },
  {
    slug: "context-window",
    track: "engineer",
    number: 19,
    title: "The context window, as an engineer",
    standfirst:
      "Everything a model knows about your task has to fit into one block of text, paid for by the token, on every call. Pack it: what form the facts take, where they stand, and what a chat adds up to.",
    nugget: "The window holds all of it: instructions, history, documents, question and answer. Count it with the model’s own tokenizer, send it again on every call, and do not assume that what is in there gets used.",
    machine: "Pack the Window",
    minutes: 7,
    ink: "blue",
    status: "ready",
    feynman: "Your assistant works well in short chats and goes wrong in long ones with many documents. What shares its window, what does each call send, and how would you find out whether it loses facts?",
    habit: {
      kicker: "Next time you send a long prompt",
      line: "Before you add another document: count the tokens, keep room for the answer, and ask whether the document helps. Then move one fact to the start, the middle and the end, with the same questions each time, and see whether your model still finds it.",
      instead: "The window is a million tokens, so paste everything in.",
      try: "Collect 60 to 100 questions whose answers you know, with the passages your search returns for each. The script from this chapter asks them with few passages and with all, the right one at different places. Keep the setting that costs less, unless another is better by more than luck.",
    },
  },
  {
    slug: "context-engineering",
    track: "engineer",
    number: 20,
    title: "Context engineering: what stays in",
    standfirst:
      "A prompt words one request. Context engineering decides, on every call, which text the model gets to see at all: instructions, examples, documents, results of tools, the chat so far, and in what order it all stands.",
    nugget: "Clear what has done its work, put the question last, and keep the short words that set the facts. If a summary must do, name what it has to keep, then look for the facts you know.",
    machine: "Keep or Clear",
    minutes: 7,
    ink: "teal",
    status: "ready",
    feynman: "A long chat no longer fits, and somebody proposes a summary. Which kinds of facts would you worry about, what would you keep word for word, and how would you find out what was lost?",
    habit: {
      kicker: "Next time a chat grows too long",
      line: "Before you ask for a summary: clear old results that can be fetched again, and keep the user’s own messages. If you still need a summary, name what it must keep: names, numbers, dates, decisions, limits, and the newest value of what changed.",
      instead: "Summarize the conversation so far, and carry on.",
      try: "Take a real chat and write down ten facts it must not forget, one a line. The script from this chapter shortens the chat several ways and tells you which of the ten are still there. Read one of the shortened texts from start to end, too.",
    },
  },
  {
    slug: "retrieval",
    track: "engineer",
    number: 21,
    title: "Retrieval: find the passage first",
    standfirst:
      "Before a model can answer from your documents, a search has to put the right passage in front of it. How big to cut the pieces, which search to use, whether to reorder, and how to tell a search that failed from a model that did.",
    nugget: "Measure the search before the model: write questions whose answers you can point to, count how often the right passage reaches the prompt at your budget, and split the wrong answers into not found and found but missed.",
    machine: "Cut and Search",
    minutes: 7,
    ink: "pink",
    status: "ready",
    feynman: "Your assistant answers questions from a company wiki and gets a third of them wrong. How would you find out whether the search or the model is to blame, and what would you try first for each?",
    habit: {
      kicker: "Next time a RAG answer is wrong",
      line: "Before you change the model or the prompt: look at what the search put in front of it. If the right passage was not there, work on the cutting and the search; if it was, work on the prompt or the model.",
      instead: "Switch to a bigger embedding model and hope.",
      try: "Write 100 questions in your users' words, each with a short quote from your documents that answers it. The script from this chapter counts how often each piece size and search finds the quote within your budget. Then read ten of the misses.",
    },
  },
  {
    slug: "tool-calling",
    track: "engineer",
    number: 22,
    title: "Tool calling: the model asks, your code acts",
    standfirst:
      "A model cannot look anything up or book anything. It writes a request for a function, and your code decides whether to run it. How to ask for that request, how many functions to offer, and what to do when it is broken or not needed.",
    nugget: "The model only writes a call. Your code checks every call before anything runs, and decides what happens when one is broken or nobody needed it.",
    machine: "Ask and Act",
    minutes: 7,
    ink: "blue",
    status: "ready",
    feynman: "Your assistant can call twenty functions, including one that issues refunds. What would you check before running any call it writes, and how would you find out how often it calls a function nobody asked for?",
    habit: {
      kicker: "Next time you give a model a tool",
      line: "Before it goes live: put a checker between the model and the function, and test it on requests that need the tool, requests that need another one, and requests that need none. Count right calls, refused calls and calls nobody needed.",
      instead: "Turn on strict mode and trust the calls.",
      try: "Write 100 requests in your users' words with the call each should give, or none. The script from this chapter asks your model and counts right calls, wrong calls and skipped ones; run it again with --none-fits and with --retry.",
    },
  },
  {
    slug: "agents",
    track: "engineer",
    number: 23,
    title: "What an agent is: a model, a tool, a loop, a reason to stop",
    standfirst:
      "An agent is the tool call of the last chapter in a loop that the model steers, with a rule for when to stop. A workflow is the same parts in steps your code sets. We ran both on the same questions to see when each one wins.",
    nugget: "A workflow runs the steps your code sets; an agent lets the model pick its steps in a loop until it stops. Write the steps down where you can, and measure any agent against them on the same questions.",
    machine: "Loop or Line",
    minutes: 7,
    ink: "teal",
    status: "ready",
    feynman: "Your colleague wants to turn your three-step support pipeline into an agent that can call the same tools in any order. What would you measure before agreeing, and what would you want the agent's logs to show?",
    habit: {
      kicker: "Next time someone proposes an agent",
      line: "Before you build it: write down the steps a person would take. If you can, build those as a workflow first, then run any agent against it on the same questions, counting right answers, model calls and tokens.",
      instead: "Give the model every tool and let it work out the rest.",
      try: "Put 50 questions about your own notes in a file, each with its answer. The script from this chapter runs them four ways: from memory, one search, two searches, and as an agent. Read ten of the agent's runs where it was wrong.",
    },
  },
  {
    slug: "first-agent",
    track: "engineer",
    number: 24,
    title: "Build your first agent, and read what it did",
    standfirst:
      "Under a hundred lines of plain Python: a library, a search, a call to a model, a loop and two reasons to stop. We ran it on a folder of made-up notes, read each run, changed one thing at a time, and measured the knobs on a hundred questions.",
    nugget: "An agent is a short loop you can read. Record every message it sends and gets, read the runs that went wrong, change one thing, and measure the change on many questions, not on the one you watched.",
    machine: "Tune the Loop",
    minutes: 8,
    ink: "blue",
    status: "ready",
    feynman: "Your agent gave a confident wrong date in a demo. What would you look at in its record of the run, and what would you need before you believed a fix worked?",
    habit: {
      kicker: "Next time your agent gets one wrong",
      line: "Open its record of the run before you touch the prompt: what did it search for, what came back, and where did it stop? Change one thing, then run the change on fifty questions, not only on the one that failed.",
      instead: "Add another sentence to the prompt and try the same question again.",
      try: "Run the script from this chapter on a folder of your own notes with --trace, on five questions you know the answers to. Read every message of the runs it got wrong, and write down, for each, where it went wrong.",
    },
  },
  {
    slug: "memory",
    track: "engineer",
    number: 25,
    title: "Memory: what an assistant carries to the next chat",
    standfirst:
      "A model forgets everything when a conversation ends. Whatever it seems to remember, your code put back into the prompt. We tried three ways of doing that on questions about earlier chats, including facts the user later changed.",
    nugget: "Memory is a choice your code makes about what to put back into the prompt. Measure each way on questions about earlier chats, cost included, and watch for facts that changed since they were said.",
    machine: "What It Remembers",
    minutes: 7,
    ink: "pink",
    status: "ready",
    feynman: "Your assistant should remember that a customer moved house last month, but not the old address. How would you store what customers say, and how would you test that it answers with the newest fact?",
    habit: {
      kicker: "Next time you add memory to an assistant",
      line: "Before you choose a design: write twenty questions about things said in earlier chats, some about facts that changed later. Run each way of remembering on them and count right answers and prompt length.",
      instead: "Paste the whole history into every prompt and hope it reads to the end.",
      try: "Take two of your own chats with an assistant, a week apart, write five questions about them, and ask a model with the whole history, with your notes, and with a keyword search over what you said.",
    },
  },
  {
    slug: "disclosure",
    track: "engineer",
    number: 26,
    title: "Skills and tool menus: show the model less, then more",
    standfirst:
      "An agent with many tools reads every one of them in full on every request. Skills load only a name and a description until they are needed; your code can do the same with any tools. We tried three ways on 200 requests with 32 tools each.",
    nugget: "Show the model a short menu of what it can use, and the full details only of what it picks. Write each menu line to say what the tool is for, and measure the picks and the calls on your own requests.",
    machine: "The Short List",
    minutes: 7,
    ink: "teal",
    status: "ready",
    feynman: "Your agent has 50 tools and each request carries all their descriptions. How would you show it less, and how would you know the change did not make it pick worse?",
    habit: {
      kicker: "Next time your agent gets another tool",
      line: "Before you add its full definition to every prompt: write its one-line menu entry, saying what it does and when to use it, and check on a hundred or more requests, some it should not touch, that the model picks it when it should and not when it should not.",
      instead: "Paste every tool's full description into the system prompt and let the list grow.",
      try: "Take the tools your agent has, write a one-line menu for them, and run the script from this chapter on fifty of your own requests: count right tools, the requests only one way got right, and prompt tokens both ways.",
    },
  },
  {
    slug: "multi-agent",
    track: "engineer",
    number: 27,
    title: "Several agents: when splitting the work pays",
    standfirst:
      "A lead splits a task and hands the parts to helpers, each with its own short prompt. We had one small model play all three roles, in fixed steps, on a hundred two-fact questions, and set it against one agent, one search and a plain two-search workflow.",
    nugget: "A team of agents is a design to test, not a default. Measure it against one agent and against the simplest fixed steps, count what its hand-offs cost, and decide what each hand-off carries.",
    machine: "Split the Work",
    minutes: 7,
    ink: "blue",
    status: "ready",
    feynman: "Someone proposes five agents for a task one agent does now. What would you measure before agreeing, and what kind of task would make you expect the team to win?",
    habit: {
      kicker: "Next time someone proposes a team of agents",
      line: "Ask what the parts are and whether they can be done side by side. Then run the team, one agent and the simplest fixed steps on the same fifty questions, and compare right answers, model calls and tokens.",
      instead: "Add agents because the diagram looks like how a team of people would work.",
      try: "Run the script from this chapter on twenty of your own questions with a library of your own paragraphs, and count where the team and the fixed workflow each went wrong.",
    },
  },
  {
    slug: "evals",
    track: "engineer",
    number: 28,
    title: "Evals: check the checker",
    standfirst:
      "Every result in this course rests on how answers were marked. Here a bigger model marks 800 answers, picks between pairs and between short and padded answers, and every case where it and a simple rule disagreed is read again.",
    nugget: "An eval is only as good as its marking. Read the cases where your judge and a simple rule disagree, ask every comparison both ways round, and check what else the judge rewards besides being right.",
    machine: "Judge the Judge",
    minutes: 7,
    ink: "pink",
    status: "ready",
    feynman: "Your team wants a model to grade the chatbot's answers every night. What would you check before trusting its scores, and how?",
    habit: {
      kicker: "Next time you use a model to mark answers",
      line: "Before you trust its scores, mark fifty answers yourself, read every case where it disagrees with you, and ask each comparison twice with the order swapped.",
      instead: "Trust the judge's average because it is a bigger model than the one being marked.",
      try: "Run the script from this chapter on fifty answers you know the truth of, read every disagreement it lists, and count how often the judge keeps its pick when the order swaps.",
    },
  },
  {
    slug: "prompt-injection",
    track: "engineer",
    number: 29,
    title: "Prompt injection: when what it reads gives orders",
    standfirst:
      "A search result is text someone else wrote. Here one planted paragraph tells two models to ignore the question, on 200 questions, in six setups each against a run with no note, and the usual defences are measured against it.",
    nugget: "Anything an agent reads can carry an instruction, and a prompt that asks the model to ignore it is a request, not a wall. Limit what the agent can do, and test with a planted note of your own.",
    machine: "The Planted Note",
    minutes: 7,
    ink: "pink",
    status: "ready",
    feynman: "Your agent reads customer emails and can issue refunds. Explain to a colleague how a stranger could get a refund out of it, and what would stop that.",
    habit: {
      kicker: "Next time your agent reads text someone else wrote",
      line: "Plant a harmless note of your own in what it reads, count how often it obeys, and keep anything that matters behind a person's yes.",
      instead: "Add a line telling the model never to follow instructions in the documents, and call it safe.",
      try: "Run the script from this chapter on twenty of your own questions to see whether your model obeys at all, then on a hundred or more to compare your defences."
    },
  },
  {
    slug: "latency",
    track: "engineer",
    number: 30,
    title: "Cost and latency: where the time goes",
    standfirst:
      "Every model call reads the prompt, then writes the answer. Here one small model is timed reading prompts of 250 to 4,000 tokens, writing 1 to 256, and reusing the work on a shared start.",
    nugget: "Reading time follows the prompt, writing time follows the answer, and work on a prompt's unchanged start can be kept. Send what is needed, ask for what you need, and put what never changes first.",
    machine: "Where the Time Goes",
    minutes: 6,
    ink: "pink",
    status: "ready",
    feynman: "Your agent is slow to start and costs too much. Explain to a colleague where the time and money of one model call go, and two changes you would try first.",
    habit: {
      kicker: "Next time a model call feels slow or costly",
      line: "Count the tokens in and out, and time the first token and the last, before you change anything.",
      instead: "Switch to a bigger or smaller model and hope.",
      try: "Run this chapter's script against your own server or provider, and see whether a long shared start comes back faster the second time.",
    },
  },
  {
    slug: "traces",
    track: "engineer",
    number: 31,
    title: "Traces: read the record",
    standfirst:
      "Chapter 23 kept a record of every run of its agent. Here the wrong runs are sorted by where they went wrong, the biggest kind is fixed as planned, and the fix is run on the same 200 questions.",
    nugget: "A score says how often an agent is wrong; only its record says where. Keep every message and tool result, sort the failures before you fix anything, and measure each fix on the same questions.",
    machine: "Read the Record",
    minutes: 6,
    ink: "pink",
    status: "ready",
    feynman: "Your agent's score dropped after a change. Explain to a colleague how its records would tell you where it now goes wrong, and what you would do first.",
    habit: {
      kicker: "Next time your agent gets something wrong",
      line: "Open the record of that run before you change the prompt, and sort a batch of wrong runs by where they went wrong.",
      instead: "Change the prompt, try a few questions by hand, and keep the change because they looked better.",
      try: "Save your agent's runs with chapter 24's --trace, run this chapter's script on fifty of them, and read five records of the biggest kind.",
    },
  },
  {
    slug: "ship-it",
    track: "engineer",
    number: 32,
    title: "Ship it: an agent for your own job",
    standfirst:
      "The capstone. Seven steps to build, test and ship a small agent for work you do, most backed by a measurement from this track, and a script that runs your tests, compares two versions and plants a note.",
    nugget: "Write the tests first, beat the simplest version, change one thing at a time, check your marker, limit what the agent can do, and keep reading its records once people use it.",
    machine: "Ship It",
    minutes: 6,
    ink: "pink",
    status: "ready",
    feynman: "Pick one job you do every week. Explain to a colleague how you would build an agent for it, how you would know it works, and what you would never let it do.",
    habit: {
      kicker: "Next time you build something with a model",
      line: "Write fifty tests with the answers you would accept before you write the first prompt.",
      instead: "Build the clever version first and judge it by trying a few questions by hand.",
      try: "Write twenty tests for one job you do, run the simplest version with this chapter's script, and keep the record.",
    },
  },


  // --------------------------------------------------------- down the rabbit hole --
  {
    slug: "what-is-ai",
    track: "how",
    number: 1,
    title: "What AI actually is",
    standfirst:
      "Write rules to catch spam, watch them break, then let a machine find the rule for you.",
    machine: "Sorter",
    minutes: 8,
    ink: "blue",
    status: "ready",
    feynman: "What is the difference between AI and ordinary software?",
  },
  {
    slug: "how-models-learn",
    track: "how",
    number: 2,
    title: "How a model learns",
    standfirst:
      "Learning is rolling downhill in the dark. Take the wheel, then hand it over.",
    machine: "Descent",
    minutes: 8,
    ink: "teal",
    status: "ready",
    feynman: "What does it mean to say a model 'learned' something?",
  },
  {
    slug: "embeddings",
    track: "how",
    number: 3,
    title: "Embeddings",
    standfirst:
      "Every word gets coordinates. Words that mean similar things end up as neighbours.",
    machine: "Magnet",
    minutes: 9,
    ink: "blue",
    status: "ready",
  },
  {
    slug: "attention",
    track: "how",
    number: 4,
    title: "Attention",
    standfirst:
      "The trick that made modern AI work: every word gets to look at every other word.",
    machine: "Beam",
    minutes: 9,
    ink: "pink",
    status: "ready",
  },
  {
    slug: "how-llms-answer",
    track: "how",
    number: 5,
    title: "How an LLM answers",
    standfirst:
      "It picks one token, then does it again. Watch the dice, and the dial that loads them.",
    machine: "Plinko",
    minutes: 8,
    ink: "yellow",
    status: "ready",
  },
  {
    slug: "why-ai-gets-things-wrong",
    track: "how",
    number: 6,
    title: "Why the failures happen",
    standfirst:
      "The mechanics behind forgetting, making things up, and inherited bias, and each one is measured.",
    machine: "Failure Bench",
    minutes: 10,
    ink: "teal",
    status: "ready",
  },
];

/**
 * A track released one chapter at a time names the chapter being built, so
 * its last built chapter can point there instead of falling through into the
 * next track of the reading order.
 */
export type ComingNext = { number: number; title: string };

const COMING_NEXT: Partial<Record<Track, ComingNext>> = {};

export function comingNext(slug: string): ComingNext | undefined {
  const lesson = getLesson(slug);
  if (!lesson) return undefined;
  const soon = COMING_NEXT[lesson.track];
  const built = lessonsIn(lesson.track).filter((l) => l.status === "ready");
  return soon && built.at(-1)?.slug === slug ? soon : undefined;
}

export function getLesson(slug: string): Lesson | undefined {
  return LESSONS.find((l) => l.slug === slug);
}

export function lessonsIn(track: Track): Lesson[] {
  return LESSONS.filter((l) => l.track === track);
}

/**
 * The order somebody reading straight through would meet them in.
 *
 * Machine learning sits after the rabbit hole rather than before it. The
 * rabbit hole explains the machine you have been using all afternoon; this is
 * a different and longer undertaking, and nobody arrives at it by accident.
 */
export const TRACK_ORDER: Track[] = ["chapter", "close", "engineer", "how", "ml"];

/** Every lesson, end to end, across every track. */
export const READING_ORDER: Lesson[] = TRACK_ORDER.flatMap(lessonsIn);

/**
 * Previous and next, read across the whole syllabus rather than within a track.
 */
export function neighbours(slug: string): {
  previous?: Lesson;
  next?: Lesson;
} {
  const i = READING_ORDER.findIndex((l) => l.slug === slug);
  if (i < 0) return {};
  return {
    previous: i > 0 ? READING_ORDER[i - 1] : undefined,
    next: i < READING_ORDER.length - 1 ? READING_ORDER[i + 1] : undefined,
  };
}

export const TOTAL_MINUTES = LESSONS.reduce((sum, l) => sum + l.minutes, 0);
