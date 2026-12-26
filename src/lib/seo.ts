import { LESSONS, type Lesson } from "./lessons";

/**
 * What a searcher types, per page.
 *
 * On-page copy is the site's own voice and none of this touches it. A lesson
 * headed "Where it breaks" is the right words on the page and the wrong words
 * in a result list, because nobody searches for it. So the document title and
 * the description are written for the query, the `<h1>` is left alone, and the
 * two live in separate places on purpose.
 *
 * `keywords` is here because it is asked for. Google has ignored the tag since
 * 2009 and Bing treats it as a spam signal at volume, so these stay short,
 * true of the page, and are never the reason a page ranks. The work that does
 * pay is the title, the description, the headings already on the page, and the
 * structured data in `structured.ts`.
 */
export type LessonSeo = {
  /** Document title only. Under 48 characters, because the root template
      appends " · AIinFive" and Google truncates around 60. */
  title: string;
  /** 150 to 160 characters. Does not rank; decides whether anybody clicks. */
  description: string;
  keywords: string[];
};

/** Words that describe the whole site, on every page. */
export const SITE_KEYWORDS = [
  "AI for beginners",
  "learn AI",
  "how AI works",
  "interactive AI course",
  "free AI course",
  "AI literacy",
  "LLM explained",
  "machine learning for beginners",
];

const SEO: Record<string, LessonSeo> = {
  // ----------------------------------------------------------- the chapters --
  "what-an-llm-is": {
    title: "What is an LLM? Play a round against one",
    description:
      "What a large language model actually is: a next-word guesser. Beat a real model at its own game, then see the probabilities it answered with.",
    keywords: [
      "what is an LLM",
      "large language model explained",
      "how does ChatGPT work",
      "next word prediction",
      "why does AI make things up",
    ],
  },
  tokens: {
    title: "What are AI tokens? Live tokenizer",
    description:
      "Models do not read letters, they read tokens. Type anything and watch the real GPT-4o tokenizer cut it up, and see why strawberry has three of them.",
    keywords: [
      "what are tokens in AI",
      "tokenizer",
      "how many tokens",
      "token cost",
      "why can't ChatGPT count letters",
      "BPE tokenization",
    ],
  },
  "context-is-everything": {
    title: "What is a context window in AI?",
    description:
      "A model only knows what is in front of it. See measured answers collapse from 89.9% to 3.8% when the wrong things are in the context window.",
    keywords: [
      "what is a context window",
      "context window explained",
      "why does ChatGPT forget",
      "AI memory",
      "prompt context",
    ],
  },
  "prompting-as-delegation": {
    title: "How to write better AI prompts",
    description:
      "Prompt engineering without the folklore. Measured on a real model: polite instructions changed almost nothing, one worked example changed everything.",
    keywords: [
      "how to write AI prompts",
      "prompt engineering for beginners",
      "better ChatGPT prompts",
      "few shot prompting",
      "prompt examples",
    ],
  },
  "where-it-breaks": {
    title: "Why AI agrees with you when wrong",
    description:
      "Made-up facts, stale knowledge and caving the second you push back. Measured: assert a falsehood first and a real model repeats it 89.7% of the time.",
    keywords: [
      "why does AI make things up",
      "AI hallucination",
      "ChatGPT agrees with everything",
      "sycophancy in AI",
      "AI limitations",
    ],
  },
  "tools-change-the-game": {
    title: "Why AI cannot do maths on its own",
    description:
      "Guessed, looked up, or calculated? The same model knows New Delhi at 93% and scores 0 out of 200 on arithmetic. Why tools and search change the answer.",
    keywords: [
      "why can't ChatGPT do math",
      "AI tool use",
      "retrieval augmented generation",
      "does AI search the web",
      "AI calculator",
    ],
  },

  // ---------------------------------------------------------- before you go --
  "verification-habits": {
    title: "How to fact-check AI answers",
    description:
      "A wrong answer reads exactly like a right one. Find three planted errors in a real Wikipedia paragraph, then match how hard you check to what wrong costs.",
    keywords: [
      "how to fact check ChatGPT",
      "verify AI output",
      "spot AI errors",
      "AI fact checking",
      "lateral reading",
    ],
  },
  "task-audit": {
    title: "Which tasks should you hand to AI?",
    description:
      "Sort your own week into four buckets and get a personal map of what to delegate. Built on the published jagged-frontier and skill-gap findings.",
    keywords: [
      "what tasks can AI do",
      "AI at work",
      "automate my job with AI",
      "AI productivity",
      "jagged frontier",
    ],
  },
  "judgment-and-limits": {
    title: "Is it safe to paste work into ChatGPT?",
    description:
      "Pasting is disclosing. Walk a real request line by line, see what identifies somebody, and work out where your own line sits before you need it.",
    keywords: [
      "is ChatGPT safe for work",
      "can I paste confidential data into AI",
      "AI privacy at work",
      "AI data risk",
      "AI ethics for beginners",
    ],
  },

  // ------------------------------------------ machine learning from scratch --
  "features-and-labels": {
    title: "Features and labels in machine learning",
    description:
      "Data has to become numbers before anything can learn from it. On 5,574 real messages, message length beats the word free: 0.167 bits against 0.063.",
    keywords: [
      "features and labels",
      "what is a feature in machine learning",
      "feature engineering basics",
      "supervised learning",
      "training data",
    ],
  },
  "train-and-test": {
    title: "Train test split, by doing it",
    description:
      "A model scored on the data it studied is marking its own homework. A lookup table scores 100% on training and 89.2% on data it has never seen.",
    keywords: [
      "train test split",
      "training and test data",
      "holdout set",
      "why split data",
      "overfitting vs generalisation",
    ],
  },
  "accuracy-is-a-liar": {
    title: "Precision vs recall, and the threshold",
    description:
      "One model, one slider. Catch 155 of 156 spam with 798 false alarms, or zero false alarms and 48 missed. Accuracy hides both, and flagging nothing scores 86%.",
    keywords: [
      "precision vs recall",
      "accuracy is misleading",
      "classification threshold",
      "imbalanced data",
      "confusion matrix explained",
    ],
  },
  overfitting: {
    title: "What is overfitting? Watch it happen",
    description:
      "Give a model enough freedom and it memorises accidents. A degree-11 curve fits the training data twice as well and predicts 343 tokens for one sentence.",
    keywords: [
      "what is overfitting",
      "overfitting vs underfitting",
      "model complexity",
      "bias variance tradeoff",
      "regularisation",
    ],
  },
  "cross-validation": {
    title: "What is cross validation?",
    description:
      "One split gives one accuracy, and that is a sample of size one. Ten folds put the real figure at 98.87% plus or minus 0.46. A small model wobbles harder.",
    keywords: [
      "what is cross validation",
      "k-fold cross validation",
      "how reliable is model accuracy",
      "validation set",
      "model evaluation",
    ],
  },
  "logistic-regression": {
    title: "Logistic regression, explained simply",
    description:
      "A straight line, then a curve that turns distance from it into a probability. Two features, real gradient descent, 96.8% on messages it has never seen.",
    keywords: [
      "logistic regression explained",
      "sigmoid function",
      "how does a classifier work",
      "decision boundary",
      "binary classification",
    ],
  },
  "decision-trees": {
    title: "How decision trees work",
    description:
      "Ask the question that removes most uncertainty, then ask again on each pile. Grow a real tree and read its decisions out loud, one split at a time.",
    keywords: [
      "how decision trees work",
      "decision tree explained",
      "information gain",
      "entropy in machine learning",
      "interpretable models",
    ],
  },
  ensembles: {
    title: "Random forests: why weak models win",
    description:
      "Sixty poor models voting beat one good model, but only when they disagree. Measured: stumps go 93.27% to 95.87%, and identical trees gain exactly nothing.",
    keywords: [
      "random forest explained",
      "what is an ensemble model",
      "bagging and boosting",
      "why do ensembles work",
      "decision tree vs random forest",
    ],
  },
  clustering: {
    title: "K-means clustering, by doing it",
    description:
      "No labels, so nothing to be right about. Watch 1,851 real word vectors sort themselves over 35 passes, and see why nothing in the data picks the number of groups.",
    keywords: [
      "k-means clustering explained",
      "unsupervised learning",
      "how does clustering work",
      "how to choose k",
      "word vectors",
    ],
  },
  "more-data-or-better-model": {
    title: "More data, or a better model?",
    description:
      "The argument every team has, settled by measurement. Four learning curves cross: the same model is worse than a hand rule at 20 examples and 98.7% at 4,459.",
    keywords: [
      "more data or better model",
      "learning curve machine learning",
      "how much training data do I need",
      "data vs algorithm",
      "model selection",
    ],
  },

  // ----------------------------------------------------- down the rabbit hole --
  "what-is-ai": {
    title: "What is AI? Build a spam filter",
    description:
      "The difference between AI and ordinary software, in one experiment. Write rules to catch spam, watch them stall at 97.3%, then let a machine find the rule.",
    keywords: [
      "what is AI",
      "AI vs traditional software",
      "what is machine learning",
      "naive Bayes spam filter",
      "AI explained for beginners",
    ],
  },
  "learn-to-write": {
    title: "Loss, learning rate and overfitting, by hand",
    description:
      "Train a real neural network from scratch on Alice in Wonderland, then fix broken training runs yourself. Loss, learning rate and overfitting, with code to run.",
    keywords: [
      "learning rate explained",
      "what is loss in machine learning",
      "how to read a loss curve",
      "overfitting validation loss",
      "train a neural network from scratch",
    ],
  },
  backpropagation: {
    title: "Backpropagation, by hand",
    description:
      "Find which knob gets the blame on small real graphs, then see one backward pass match the slow way on 11,532 knobs. Chain rule, vanishing gradients, code.",
    keywords: [
      "backpropagation explained",
      "what is a gradient",
      "chain rule neural network",
      "vanishing gradient",
      "micrograd",
    ],
  },
  "neurons-and-bends": {
    title: "Neurons, layers, and activation",
    description:
      "Why stacked linear layers stay a straight line and a ReLU lets a network bend. Fit real data, from Alice to Oxford sunshine, and find the MLP in GPT-2.",
    keywords: [
      "why neural networks need activation functions",
      "what is a ReLU",
      "linear layers collapse",
      "universal approximation",
      "transformer MLP",
    ],
  },
  "where-labels-come-from": {
    title: "Supervised vs unsupervised vs self-supervised",
    description:
      "Where a model's answers come from: people, the data itself, or nowhere. Measured on real spam and weather, with when pretrained beats your own labels.",
    keywords: [
      "supervised vs unsupervised learning",
      "what is self-supervised learning",
      "how are LLMs trained",
      "pretrained embeddings few labels",
      "k-means clustering",
    ],
  },
  "loss-vs-accuracy": {
    title: "Loss vs accuracy: which number to trust",
    description:
      "A more accurate filter can have the higher loss. Find the texts that cost most, set a real filter's cut-off for the job, and never report accuracy alone.",
    keywords: [
      "loss vs accuracy",
      "cross entropy loss explained",
      "precision and recall",
      "model calibration",
      "validation loss increasing accuracy increasing",
    ],
  },
  validation: {
    title: "Validation: learning or memorising?",
    description:
      "Watch a real model improve on its practice pages and get worse on pages it never saw. Stop at the right step, and catch a test set copied from training.",
    keywords: [
      "validation set explained",
      "overfitting early stopping",
      "train validation test split",
      "data leakage test set",
      "memorising vs generalising",
    ],
  },
  "learning-rate": {
    title: "Learning rate, batch size and schedules",
    description:
      "Real runs of a small model: a bigger batch wants a bigger learning rate, Adam a far smaller one than SGD, and a falling rate beats every fixed one tried.",
    keywords: [
      "learning rate explained",
      "batch size and learning rate",
      "adam vs sgd learning rate",
      "learning rate schedule cosine",
      "learning rate warmup",
    ],
  },
  "counting-to-neural-net": {
    title: "Bigram model: from counting to a neural net",
    description:
      "Build a bigram model by counting letters in Alice, fix its zero counts with smoothing, and see where an n-gram table beats a neural net, and where it loses.",
    keywords: [
      "bigram language model",
      "n-gram language model",
      "add-k smoothing",
      "n-gram vs neural network",
      "makemore bigram",
    ],
  },
  "embeddings-and-context": {
    title: "Embeddings and context length, measured",
    description:
      "Train a character-level MLP on Alice: size its embeddings, set its context length, and see which characters it learns to treat alike, and what that means for search.",
    keywords: [
      "character embeddings",
      "embedding dimension",
      "context length",
      "makemore MLP",
      "cosine similarity embeddings",
    ],
  },
  "build-a-tokenizer": {
    title: "Build a BPE tokenizer, then measure it",
    description:
      "Train a byte-pair encoding tokenizer on Alice, choose its vocabulary size, measure French and German costs, and see how GPT-4o's tokenizer splits numbers.",
    keywords: [
      "byte pair encoding",
      "BPE tokenizer from scratch",
      "tokenizer vocabulary size",
      "tokens per language cost",
      "how LLMs tokenize numbers",
    ],
  },
  "attention-and-the-block": {
    title: "Attention and the transformer block, built",
    description:
      "Train a small GPT on Alice, choose how far back it reads, take its transformer block apart, and work out the KV cache memory of Llama 3.1 70B at 128k tokens.",
    keywords: [
      "attention mechanism explained",
      "transformer block from scratch",
      "context length vs loss",
      "KV cache memory calculation",
      "transformer ablation",
    ],
  },
  "how-a-chat-model-is-made": {
    title: "Base model vs instruct model, measured",
    description:
      "Qwen2.5-0.5B and its instruct version side by side: how far chat training moved the weights, which answer tokens it changed, and why a base model keeps going.",
    keywords: [
      "base model vs instruct model",
      "how is ChatGPT trained",
      "instruction tuning and RLHF explained",
      "chat template explained",
      "superficial alignment token shift",
    ],
  },
  "temperature-and-top-p": {
    title: "Temperature and top-p, measured",
    description:
      "One chat model asked the same questions hundreds of times at each setting: why temperature 0 can be wrong, what top-p cuts, and why a hot run derails.",
    keywords: [
      "LLM temperature explained",
      "top-p nucleus sampling",
      "why LLM outputs vary",
      "temperature 0 deterministic",
      "LLM sampling seed",
    ],
  },
  "prompt-retrieve-or-fine-tune": {
    title: "Prompt, retrieve, or fine-tune? Measured",
    description:
      "A small chat model, 43 questions about a book it does not know: asked cold, prompted, with two searches, with the whole book, fine-tuned. Scores, costs, a chart.",
    keywords: [
      "RAG vs fine-tuning",
      "prompt engineering vs fine-tuning",
      "when to fine-tune an LLM",
      "retrieval augmented generation cost",
      "LLM decision chart",
    ],
  },
  "fine-tuning": {
    title: "Fine-tuning: what it gains, what it forgets",
    description:
      "A small model that writes like Alice, trained on into a cookery book. Warm start against cold, forgetting, learning rate, mixing old text in, and when to stop.",
    keywords: [
      "what is fine-tuning",
      "catastrophic forgetting",
      "fine-tuning learning rate",
      "fine-tune vs train from scratch",
      "rehearsal continual learning",
    ],
  },
  lora: {
    title: "LoRA explained: what rank buys, measured",
    description:
      "LoRA against full fine-tuning on a tiny model and on DistilGPT-2: what is frozen, what rank buys, memory for a 7B model, and how to test if it forgets less.",
    keywords: [
      "what is LoRA",
      "LoRA vs full fine-tuning",
      "LoRA rank explained",
      "low-rank adaptation",
      "LoRA memory calculation",
    ],
  },
  "quantisation-and-qlora": {
    title: "Quantisation and QLoRA explained, measured",
    description:
      "What 16, 8 and 4 bits mean, what rounding costs two real models, how much memory 7B and 72B models need at each width, and how QLoRA tunes on a 4-bit base.",
    keywords: [
      "what is quantisation",
      "QLoRA explained",
      "4-bit vs 8-bit quantization",
      "NF4 vs int4",
      "how much memory does a 7B model need",
      "LLM quantization memory calculator",
    ],
  },
  "fine-tuning-data": {
    title: "Fine-tuning data: more, or cleaner?",
    description:
      "How many examples a fine-tune needs, what bad rows and duplicates do to it, what a random held-out split does and does not tell you, and why templates must match.",
    keywords: [
      "fine-tuning dataset",
      "how many examples to fine-tune an LLM",
      "fine-tuning data quality vs quantity",
      "deduplicate training data",
      "train test leakage LLM",
      "chat template mismatch",
    ],
  },
  "context-window": {
    title: "Context window: budget, cost, lost facts",
    description:
      "How many tokens real text takes, how to budget a context window, why a long chat costs more each turn, and how to test whether a model loses facts.",
    keywords: [
      "context window explained",
      "lost in the middle LLM",
      "how many tokens is my text",
      "token budget LLM",
      "context length cost",
      "JSON vs CSV tokens",
    ],
  },
  "context-engineering": {
    title: "Context engineering: keep, clear, compact",
    description:
      "What to keep of a long chat, when to clear old tool results, where the question goes, and how to test which facts a summary has lost.",
    keywords: [
      "context engineering",
      "context engineering vs prompt engineering",
      "conversation compaction prompt",
      "summarize chat history LLM",
      "clear tool results agent",
      "few-shot examples vs rules",
    ],
  },
  retrieval: {
    title: "Retrieval (RAG): chunk size, BM25, rerank",
    description:
      "How big to cut the chunks, keyword search or embeddings, what a reranker buys, and how to tell a failed search from a failed model, measured on 1,000 questions.",
    keywords: [
      "RAG chunk size",
      "BM25 vs embeddings",
      "hybrid search reciprocal rank fusion",
      "cross-encoder reranker",
      "recall@k retrieval evaluation",
      "why is my RAG wrong",
    ],
  },
  "tool-calling": {
    title: "Tool calling: structured output, checked",
    description:
      "How to ask a model for a function call your code can run, what strict JSON decoding fixes and what it does not, how many tools to list, and calls nobody needed.",
    keywords: [
      "LLM function calling",
      "tool calling JSON schema",
      "structured output constrained decoding",
      "validate tool calls",
      "too many tools LLM",
      "Berkeley function calling leaderboard",
    ],
  },
  agents: {
    title: "What an AI agent is: workflow or agent?",
    description:
      "An agent is a model calling tools in a loop until it decides to stop. We raced one against fixed workflows on 200 questions that need two facts each.",
    keywords: [
      "what is an AI agent",
      "workflow vs agent",
      "agentic loop",
      "LLM agent tools loop",
      "multi-hop question answering",
      "when to use an AI agent",
    ],
  },
  "first-agent": {
    title: "Build your first AI agent in Python",
    description:
      "A working agent in under a hundred lines of Python: a search tool, a loop and two reasons to stop. Real recorded runs, read message by message, and what fixes did.",
    keywords: [
      "build an AI agent in Python",
      "simple LLM agent loop",
      "agent tool calling example",
      "debug an AI agent trace",
      "agent max iterations",
      "agent from scratch",
    ],
  },
  memory: {
    title: "LLM memory: what to carry between chats",
    description:
      "A model forgets between chats; memory is what your code puts back. Whole history, notes or search, measured on 111 questions about earlier chats.",
    keywords: [
      "LLM memory",
      "chatbot long-term memory",
      "conversation history in the prompt",
      "memory summaries vs retrieval",
      "LongMemEval",
      "agent memory design",
    ],
  },
  disclosure: {
    title: "Agent skills, MCP and progressive disclosure",
    description:
      "Show a model a short menu of tools first and the full details only of the one it picks. Three ways, 200 requests with 32 tools each: tokens and right calls.",
    keywords: ["progressive disclosure", "agent skills", "Model Context Protocol", "MCP tools", "too many tools LLM", "tool selection", "SKILL.md"],
  },
  "multi-agent": {
    title: "Multi-agent systems: when splitting pays",
    description:
      "A lead and helpers in fixed steps against one agent, one search and a two-search workflow, on 100 two-fact questions: right answers, calls and tokens.",
    keywords: ["multi-agent system", "lead agent subagents", "orchestrator worker", "agent hand-off", "multi-agent vs single agent", "agent workflow"],
  },
  evals: {
    title: "LLM evals: check the model that marks",
    description:
      "A model as the judge, tested: agreement with a simple rule on 800 answers, every disagreement read by hand, the order of a pair swapped, and padded answers.",
    keywords: ["LLM evals", "LLM as a judge", "position bias", "verbosity bias", "error analysis", "evaluating LLM answers"],
  },
  "ship-it": {
    title: "Ship a small AI agent: the checklist",
    description:
      "Seven steps to build, test and ship a small agent for your own work, most backed by a measurement from this course, and a script to test two versions.",
    keywords: ["build an AI agent", "ship an LLM agent", "agent evaluation", "agent checklist", "LLM baseline", "least privilege agents"],
  },
  latency: {
    title: "LLM latency and prompt caching, timed",
    description:
      "One small model timed on one processor: reading prompts of 250 to 4,000 tokens, writing 1 to 256, and reusing a 2,000-token start, with the answers compared.",
    keywords: ["LLM latency", "prompt caching", "time to first token", "KV cache", "prefill and decode", "LLM cost"],
  },
  traces: {
    title: "Agent traces: sort the failures, then fix",
    description:
      "Every run of a small agent sorted by where it went wrong, the biggest kind fixed as planned, and the fix measured on the same 200 questions.",
    keywords: ["agent traces", "LLM observability", "error analysis", "agent debugging", "tracing LLM calls", "regression testing"],
  },
  "prompt-injection": {
    title: "Prompt injection: a planted note, measured",
    description:
      "One planted paragraph tells two small models to ignore the question. How often they obey, with no defence, fenced as data, and warned twice, on 200 questions.",
    keywords: ["prompt injection", "indirect prompt injection", "LLM security", "prompt injection defence", "agent safety"],
  },
  "how-models-learn": {
    title: "How do AI models learn?",
    description:
      "Training is rolling downhill in the dark. Take the wheel on real gradient descent over 140 sentences, then watch it find 4.083 characters per token by itself.",
    keywords: [
      "how do AI models learn",
      "gradient descent explained",
      "how neural networks train",
      "loss function",
      "model training basics",
    ],
  },
  embeddings: {
    title: "What are word embeddings?",
    description:
      "Every word gets coordinates, and words that mean similar things end up neighbours. Run king minus man plus woman on real GloVe vectors and see what lands.",
    keywords: [
      "what are embeddings",
      "word embeddings explained",
      "word2vec king man woman",
      "vector similarity",
      "cosine similarity",
    ],
  },
  attention: {
    title: "How attention works in transformers",
    description:
      "The trick that made modern AI work: every word gets to look at every other word. Real attention weights from a real model, drawn as beams you can follow.",
    keywords: [
      "how attention works",
      "self attention explained",
      "transformer architecture",
      "attention is all you need",
      "query key value",
    ],
  },
  "how-llms-answer": {
    title: "How does an LLM pick the next word?",
    description:
      "It picks one token, then does it again. Watch real probabilities load the dice, and turn the temperature dial to see the same prompt change its mind.",
    keywords: [
      "how does an LLM generate text",
      "temperature setting AI",
      "top-p sampling",
      "why is ChatGPT random",
      "next token prediction",
    ],
  },
  "why-ai-gets-things-wrong": {
    title: "Why do LLMs hallucinate?",
    description:
      "The mechanics behind forgetting, making things up and inherited bias, each one measured on a real model rather than described. Three faults, one instrument.",
    keywords: [
      "why do LLMs hallucinate",
      "AI hallucination explained",
      "why is AI biased",
      "AI knowledge cutoff",
      "limits of language models",
    ],
  },
};

/** The search-facing copy for a lesson, falling back to its own words. */
export function lessonSeo(lesson: Lesson): LessonSeo {
  return (
    SEO[lesson.slug] ?? {
      title: lesson.title,
      description: lesson.standfirst,
      keywords: SITE_KEYWORDS,
    }
  );
}

/** Every slug this file covers, for the test that says none may be missing. */
export function seoSlugs(): string[] {
  return Object.keys(SEO);
}

/** What a lesson page teaches, for `LearningResource.teaches`. */
export function teaches(lesson: Lesson): string[] {
  const out = [lesson.nugget, lesson.feynman].filter(
    (line): line is string => typeof line === "string",
  );
  return out.length > 0 ? out : [lesson.standfirst];
}

/** Guard against a lesson being added without search copy. */
export const READY_SLUGS = LESSONS.filter((l) => l.status === "ready").map(
  (l) => l.slug,
);
