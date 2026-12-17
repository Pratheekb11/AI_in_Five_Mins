/**
 * Videos offered alongside the lessons.
 */

export type Video = {
  youtubeId: string;
  title: string;
  channel: string;
  /** Why a learner on this particular lesson would want it. */
  why: string;
};

export const VIDEOS: Record<string, Video> = {
  // ------------------------------------------------------------ use it well --
  "what-an-llm-is": {
    youtubeId: "5sLYAQS9sWQ",
    title: "How Large Language Models Work",
    channel: "IBM Technology",
    why: "The same next-word idea you just played against, at full scale.",
  },
  "context-is-everything": {
    youtubeId: "-QVoIxEpFkM",
    title: "What is a Context Window? Unlocking LLM Secrets",
    channel: "IBM Technology",
    why: "Why the belt has a fixed length, and what falls off the end.",
  },
  "prompting-as-delegation": {
    youtubeId: "dOxUroR57xs",
    title: "Prompt Engineering Overview",
    channel: "Elvis Saravia",
    why: "A tour of the techniques, if you want more than the five elements.",
  },
  "where-it-breaks": {
    youtubeId: "cfqtFvWOfg0",
    title: "Why Large Language Models Hallucinate",
    channel: "IBM Technology",
    why: "Where invented answers come from, explained plainly.",
  },
  "tools-change-the-game": {
    youtubeId: "zjkBMFhNj_g",
    title: "Intro to Large Language Models",
    channel: "Andrej Karpathy",
    why: "A long talk, but the best account of what tools add to a model.",
  },

  // ----------------------------------------------------------- how it works --
  "what-is-ai": {
    youtubeId: "aircAruvnKk",
    title: "But what is a neural network?",
    channel: "3Blue1Brown",
    why: "Watch what a network learning from examples actually looks like inside.",
  },
  // ---------------------------------------------------------- AI engineer --
  "neurons-and-bends": {
    youtubeId: "aircAruvnKk",
    title: "But what is a neural network? | Deep learning chapter 1",
    channel: "3Blue1Brown",
    why: "Neurons, layers and activations drawn out, the picture this chapter measures.",
  },
  "where-labels-come-from": {
    youtubeId: "zjkBMFhNj_g",
    title: "[1hr Talk] Intro to Large Language Models",
    channel: "Andrej Karpathy",
    why: "An hour-long talk: pretraining on the next word, then fine-tuning on examples people wrote. This chapter's free labels and paid ones, in a real LLM.",
  },
  "loss-vs-accuracy": {
    youtubeId: "6ArSys5qHAU",
    title: "Neural Networks Part 6: Cross Entropy",
    channel: "StatQuest with Josh Starmer",
    why: "Cross-entropy worked by hand, one prediction at a time: the loss this chapter's filters were trained on.",
  },
  backpropagation: {
    youtubeId: "VMj-3S1tku0",
    title: "The spelled-out intro to neural networks and backpropagation: building micrograd",
    channel: "Andrej Karpathy",
    why: "The engine behind this chapter, built from nothing in one sitting, with the same neuron the reel uses.",
  },
  "counting-to-neural-net": {
    youtubeId: "PaCmpygFfXo",
    title: "The spelled-out intro to language modeling: building makemore",
    channel: "Andrej Karpathy",
    why: "This chapter's two models built in Python, on names instead of Alice: a count table, then a one-layer net trained to the same loss. Watch for the moment he adds fake counts, and the one where the net's loss lands on the table's.",
  },
  "embeddings-and-context": {
    youtubeId: "TCH_1BHY58I",
    title: "Building makemore Part 2: MLP",
    channel: "Andrej Karpathy",
    why: "This chapter's net built line by line in Python, on names instead of Alice. Watch for the lookup table C, and the moment he plots its two numbers per letter and the vowels sit together.",
  },
  "build-a-tokenizer": {
    youtubeId: "zduSFxRajkE",
    title: "Let's build the GPT Tokenizer",
    channel: "Andrej Karpathy",
    why: "This chapter's tokenizer built in Python, from bytes to merges to encode and decode. Watch for the pair-counting loop, the regex that stops merges crossing words, and his list of failures that trace back to tokens.",
  },
  "attention-and-the-block": {
    youtubeId: "kCc8FmEb1nY",
    title: "Let's build GPT: from scratch, in code, spelled out.",
    channel: "Andrej Karpathy",
    why: "This chapter's model built line by line in PyTorch, on Shakespeare instead of Alice. Watch for the averaging-the-past trick that becomes self-attention, the causal mask, and the moment he adds skips and layernorm and a deeper model starts to train.",
  },
  "how-a-chat-model-is-made": {
    youtubeId: "7xTGNNLPyMI",
    title: "Deep Dive into LLMs like ChatGPT",
    channel: "Andrej Karpathy",
    why: "The whole pipeline this chapter measures, from pretraining to post-training to reinforcement learning, in one long talk. Watch for the base model as an internet-document simulator, the conversation template, and why post-training data is written by people following labelling rules.",
  },
  "temperature-and-top-p": {
    youtubeId: "wjZofJX0v4M",
    title: "Transformers, the tech behind LLMs",
    channel: "3Blue1Brown",
    why: "Where the scores this chapter samples from come from: a transformer turns text into one score per token, then softmax turns the scores into chances. Watch the opening, where a model writes by predicting, sampling and repeating, and the closing part on softmax with temperature, this chapter's first dial drawn out.",
  },
  "learn-to-write": {
    youtubeId: "TCH_1BHY58I",
    title: "Building makemore Part 2: MLP",
    channel: "Andrej Karpathy",
    why: "The same kind of model as this chapter's, a character-level network, built line by line in Python.",
  },
  "how-models-learn": {
    youtubeId: "IHZwWFHWa-w",
    title: "Gradient descent, how neural networks learn",
    channel: "3Blue1Brown",
    why: "The same downhill step you just steered, drawn in more dimensions.",
  },
  tokens: {
    youtubeId: "LPZh9BOjkQs",
    title: "Large Language Models explained briefly",
    channel: "3Blue1Brown",
    why: "Where tokens sit in the whole pipeline, in a few minutes.",
  },
  embeddings: {
    youtubeId: "wjZofJX0v4M",
    title: "Transformers, the tech behind LLMs",
    channel: "3Blue1Brown",
    why: "Opens with embeddings, words as directions in space, before going deeper.",
  },
  attention: {
    youtubeId: "eMlx5fFNoYc",
    title: "Attention in transformers, step-by-step",
    channel: "3Blue1Brown",
    why: "The clearest account of the mechanism you just wired by hand.",
  },
  "how-llms-answer": {
    youtubeId: "LPZh9BOjkQs",
    title: "Large Language Models explained briefly",
    channel: "3Blue1Brown",
    why: "Next-token prediction, end to end, without the maths.",
  },
  "why-ai-gets-things-wrong": {
    youtubeId: "zjkBMFhNj_g",
    title: "Intro to Large Language Models",
    channel: "Andrej Karpathy",
    why: "A long talk, but the section on how these models fail is worth it.",
  },

  // ------------------------------------------------------------ before you go --
  "verification-habits": {
    youtubeId: "SHNprb2hgzU",
    title: "Sort Fact from Fiction Online with Lateral Reading",
    channel: "Digital Inquiry Group",
    why: "Nothing to do with AI, which is the point. This is how professional fact-checkers settle a claim: by leaving the thing they are reading.",
  },
  "task-audit": {
    youtubeId: "dPJ6Bxsky0s",
    title: 'Ethan Mollick: "Navigating the Jagged Technological Frontier"',
    channel: "Stanford Digital Economy Lab",
    why: "The field experiment behind the idea you just sorted your week with: 758 consultants, big gains on tasks inside the frontier and worse work on tasks outside it.",
  },

  /* `judgment-and-limits` has no video and should keep having none until one
     turns up that is actually about the judgement call. What exists is either
     GDPR compliance training, which is the wrong register for a beginner, or
     enterprise governance decks, which are about somebody else's policy rather
     than what you personally decide to paste in. */
};

export function videoFor(slug: string): Video | undefined {
  return VIDEOS[slug];
}
