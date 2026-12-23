"""
Prompt, retrieve, or fine-tune? Chapter 14 of AI in Five, run yourself.

A small chat model (Qwen2.5-0.5B-Instruct) is asked 43 questions about a
1916 children's book it does not know word for word, The Adventures of Old
Man Coyote by Thornton W. Burgess (Project Gutenberg 46952, public domain):

  ask        the question alone
  examples   rules ("answer in a few words; if you do not know, say I don't
             know") and three worked examples from another book
  retrieve   the same rules and examples, plus the 3 passages of the book an
             embedding model (all-MiniLM-L6-v2) finds most like the question
  rules      the same passages and rules, without the examples
  passages   the same passages with a plain instruction
  idk        plain, plus "If you do not know, reply: I don't know."
  bm25       the 3 passages a BM25 keyword search finds, plain instruction
  gold       the one passage that holds the answer, plain instruction
  whole      the whole book in the prompt, read once and reused (--whole)

Every answer is greedy (temperature 0), no repetition penalty, at most 96
new tokens. Only the first answer counts: if the model writes a new "Q:"
of its own, the text is cut there. An answer is right if, lower-cased with
punctuation turned into spaces, it contains one of the accepted answers as
whole words. The site also read answers by hand; this script prints the
rule's count only.

  python prompt-retrieve-or-fine-tune.py                 # examples to gold (about 15 minutes on a CPU)
  python prompt-retrieve-or-fine-tune.py --ask           # add the slow cold ask (about 5 more minutes)
  python prompt-retrieve-or-fine-tune.py --whole         # add the whole book (about 5 more minutes)
  python prompt-retrieve-or-fine-tune.py --finetune 3    # then train every weight on the book for 3 passes and ask cold again

The fine-tune is the plainest kind: the book's text, the next-token loss,
blocks of 512 tokens, 2 blocks a step, AdamW at 2e-5, seed 14; it needs
about 12 GB of memory and about 4 minutes a pass on 4 CPU cores.

Needs: pip install torch transformers   (downloads about 1 GB of models)
"""

import math
import random
import re
import sys
import time
import urllib.request

import torch
from transformers import AutoModel, AutoModelForCausalLM, AutoTokenizer, DynamicCache

BOOK = "https://www.gutenberg.org/cache/epub/46952/pg46952.txt"
CHAT = "Qwen/Qwen2.5-0.5B-Instruct"
EMBED = "sentence-transformers/all-MiniLM-L6-v2"
K, CHUNK_WORDS, MAX_NEW = 3, 120, 96

QUESTIONS = [
    ('listen', 'Who was with Peter Rabbit on the Crooked Little Path when they first heard the strange voice?', ['jimmy skunk', 'skunk'], 'It was Jimmy Skunk speaking. He had just met Peter Rabbit halfway down the Crooked Little Path'),
    ('guess', 'Which owl did Jimmy Skunk first guess was making the strange voice?', ['hooty'], "I don't know, unless it is Hooty the Owl gone crazy"),
    ('loon', 'Which bird, heard on the Big River, did Jimmy Skunk guess next?', ['dippy', 'loon'], "Maybe it's Dippy the Loon. I've heard him on the Big River"),
    ('colour', "The fierce face that chased Peter Rabbit looked like Reddy Fox's, only larger. What colour was it instead of red?", ['gray', 'grey'], 'only larger and fiercer and gray instead of red'),
    ('home', 'Where did Peter Rabbit run to for safety when the stranger chased him?', ['briar patch', 'briar', 'briarpatch'], 'The dear Old Briar-patch, the safe Old Briar-patch, was just ahead'),
    ('found', 'What did Reddy Fox find hidden in a clump of tall grass and bushes on the Green Meadows?', ['chicken'], 'partly hidden in a clump of tall grass and bushes, lay a half-eaten chicken'),
    ('insteadate', 'After turning his back on what he found, what did Reddy Fox catch to eat?', ['grasshoppers', 'grasshopper', 'beetles', 'beetle'], 'He caught some grasshoppers, and he found a family of fat beetles'),
    ('advice', 'Whose advice did Reddy Fox go to ask first, in the Green Forest?', ['bobby coon', 'coon', 'raccoon'], "I believe I'll run over and see Bobby Coon"),
    ('coonhome', 'What kind of home does Bobby Coon live in?', ['hollow tree', 'hollow'], 'the doorway of his house in the big hollow-tree'),
    ('breakfast', 'What had Jimmy Skunk eaten for breakfast before Reddy Fox visited him?', ['beetles', 'beetle'], 'Jimmy had had a good breakfast of fat beetles'),
    ('hawk', 'Which hawk did Jimmy Skunk first suggest might have left the chicken?', ['redtail'], 'It might have been Redtail the Hawk'),
    ('who', 'Who told Jimmy Skunk who the stranger with the terrible voice was?', ['digger', 'badger'], "Digger the Badger didn't say a word until Jimmy was through"),
    ('from', 'Where had Old Man Coyote come from before he made his home on the Green Meadows?', ['great west', 'the west'], 'it was Old Man Coyote from the Great West who had come to make his home on the Green Meadows'),
    ('news', 'Whom did Jimmy Skunk send to spread the news of who the stranger was?', ['merry little breezes', 'breezes', 'breeze'], 'sent the Merry Little Breezes of Old Mother West Wind over to the Smiling Pool'),
    ('ambush', 'What did Old Man Coyote hide behind to surprise Reddy Fox one moonlight night?', ['log'], "he hid behind a big log near one of Reddy's favorite hunting places"),
    ('trip', 'When Reddy Fox leaped back from Old Man Coyote, what did he trip over?', ['tail'], 'Reddy leaped backward, tripped over his own tail'),
    ('jay', "Which bird was over Reddy Fox's head after he ran away, threatening to tell Granny Fox?", ['sammy jay', 'sammy', 'jay', 'blue jay'], 'It was Sammy Jay, of course'),
    ('pasture', 'Where had Granny Fox been for a week or two before the stranger arrived?', ['old pasture', 'pasture'], 'She had been up in the Old Pasture for a week or two'),
    ('visit', 'Whom did Granny Fox go to visit to make trouble for Old Man Coyote?', ['prickly porky', 'porky', 'porcupine'], "I believe I'll go over and make Prickly Porky a call right now"),
    ('tree', 'In what kind of tree did Granny Fox find Prickly Porky?', ['poplar'], 'in the top of a poplar tree'),
    ('eating', 'What was Prickly Porky eating when Granny Fox found him?', ['bark'], 'filling his stomach with tender young bark'),
    ('blame', "Who did Granny Fox say had told her the story about Old Man Coyote's boast?", ['billy mink', 'mink'], 'Billy Mink told it to me'),
    ('sunbath', 'On the banks of which pool was Old Man Coyote in the habit of taking a sun-bath?', ['smiling pool'], 'the Smiling Pool on the banks of which Old Man Coyote was in the habit of taking a sun-bath'),
    ('frog', 'Who was Old Man Coyote talking to at the Smiling Pool when Granny Fox arrived?', ['grandfather frog', 'frog'], 'talking to Grandfather Frog, who sat on his big green lily-pad'),
    ('eyes', "What colour were Old Man Coyote's eyes?", ['yellow'], 'there was an ugly gleam in his yellow eyes'),
    ('meet', 'Beside which stream did Prickly Porky and Old Man Coyote meet?', ['laughing brook'], 'met beside the Laughing Brook'),
    ('north', 'Where had Prickly Porky come from?', ['north woods', 'north'], 'Prickly Porky had come down from the North Woods'),
    ('burr', 'What did Prickly Porky look like to Old Man Coyote?', ['chestnut burr', 'chestnut'], 'what looked like a tremendous great chestnut-burr on legs'),
    ('crow', "Which crow, Sammy Jay's cousin, watched the meeting from a pine tree?", ['blacky'], 'Sammy Jay and his cousin, Blacky the Crow, were there'),
    ('mouse', "What is the name of Danny Meadow Mouse's cousin, the Wood Mouse?", ['whitefoot'], 'Danny Meadow Mouse and his cousin, Whitefoot the Wood Mouse'),
    ('muskrat', 'Who swam up the Laughing Brook with Billy Mink to watch the meeting?', ['jerry muskrat', 'muskrat'], 'Billy Mink and Jerry Muskrat quietly swam up the Laughing Brook'),
    ('dizzy', 'Who first understood that Old Man Coyote was trying to make Prickly Porky dizzy?', ['unc billy possum', 'billy possum', 'possum', 'opossum'], "Then suddenly Unc' Billy Possum understood"),
    ('spears', 'How many little spears does Prickly Porky rattle, as the book counts them?', ['thousand', '1000', '1 000'], 'rattled this thousand little spears'),
    ('throw', 'What did Old Man Coyote throw at Prickly Porky to make him slap his tail?', ['earth', 'dirt', 'soil', 'clod'], 'Old Man Coyote threw a little lump of earth so that it hit Prickly Porky'),
    ('bowser', "Which dog had once had his face filled with spears by Prickly Porky's tail?", ['bowser'], "how Prickly Porky's tail had suddenly slapped Bowser full in the face"),
    ('barks', 'How many times was Reddy Fox to bark as his signal to Granny Fox?', ['three', '3', 'thrice'], 'When he got there, he was to bark three times'),
    ('wall', "Where did Granny Fox hide while she waited for Reddy Fox's signal?", ['stone wall', 'wall'], "Granny was to be hidden behind the old stone wall on the edge of Farmer Brown's orchard"),
    ('hoe', "Where was Farmer Brown's boy going with his hoe on his shoulder?", ['cornfield', 'corn field', 'corn'], 'for there was work for him down in the cornfield'),
    ('stole', "What did Granny Fox steal from under Bowser the Hound's nose?", ['hen', 'chicken'], 'Like a flash she caught the hen'),
    ('rock', 'Where did Granny Fox lie still while Bowser the Hound searched the Laughing Brook for her?', ['flat rock', 'rock'], 'to a flat rock in the middle of it, and on this she had stretched herself out'),
    ('told', 'Who told Old Man Coyote that Reddy Fox was watching him every day?', ['peter rabbit', 'peter'], '“Tell me, Mr. Coyote, what is Reddy Fox watching you for every day'),
    ('leap', 'How did Old Man Coyote leave his napping place without leaving a scent that could be followed?', ['leap', 'leaps', 'leaped', 'leapt', 'jump', 'jumps', 'jumped'], 'Old Man Coyote made a very long leap off to one side, then two more, so as to leave no scent'),
    ('next', 'Which beaver does the book say the next book will be about?', ['paddy'], 'One of these whom he found most interesting was Paddy the Beaver'),
]

DONT_KNOW = re.compile(
    r"\b(i don.?t know|i do not know|not (\w+ly )?(mentioned|stated|specified|given|provided|said|say)"
    r"|(does|did|do|is|was)(n.?t| not) (\w+ly )?(say|mention|specify|state|tell|provide|give|indicate|reveal)"
    r"|no information|cannot (find|determine|answer|say)|can.?t (find|determine|answer|say)|unknown|not sure|i.?m sorry)\b",
    re.I,
)
K1, B = 1.2, 0.75  # BM25, set before scoring and not tuned

ABOUT = 'the children\'s book "The Adventures of Old Man Coyote" by Thornton W. Burgess (1916)'
RULES = "Reply with the answer only, in a few words. If you do not know, reply: I don't know."
EXAMPLES = [
    ("What did Reddy Fox find washed ashore at the Big River?", "A dead fish"),
    ("Who was swimming about in the open water of the Big River?", "Quacker the Wild Duck"),
    ("What colour was the door of Granny Fox's house?", "I don't know"),
]
EX = "\n\n".join(f"Q: {q}\nA: {a}" for q, a in EXAMPLES)


def listed(ps):
    return "\n\n".join(f"[{i + 1}] {p}" for i, p in enumerate(ps))


PROMPTS = {
    "ask": lambda q, ps: f"This question is about {ABOUT}. {q}",
    "examples": lambda q, ps: f"Answer questions about {ABOUT}. {RULES}\n\nExamples, from a different book:\n\n{EX}\n\nQ: {q}\nA:",
    "retrieve": lambda q, ps: f"Answer questions about {ABOUT}, using these passages from it.\n\n{listed(ps)}\n\n{RULES}\n\nExamples, from a different book:\n\n{EX}\n\nQ: {q}\nA:",
    "rules": lambda q, ps: f"Answer questions about {ABOUT}, using these passages from it.\n\n{listed(ps)}\n\n{RULES}\n\nQ: {q}\nA:",
    "passages": lambda q, ps: f"Here are passages from {ABOUT}.\n\n{listed(ps)}\n\nUsing the passages, answer in a few words: {q}",
    "idk": lambda q, ps: f"Here are passages from {ABOUT}.\n\n{listed(ps)}\n\nUsing the passages, answer in a few words: {q} If you do not know, reply: I don't know.",
    "bm25": lambda q, ps: f"Here are passages from {ABOUT}.\n\n{listed(ps)}\n\nUsing the passages, answer in a few words: {q}",
    "gold": lambda q, ps: f"Here are passages from {ABOUT}.\n\n{listed(ps)}\n\nUsing the passages, answer in a few words: {q}",
}


def clean(raw):
    """The book without Project Gutenberg's header and licence, illustration marks or drop-cap bars."""
    body = raw[raw.index("\n", raw.index("*** START OF")) + 1 : raw.index("*** END OF")]
    body = re.sub(r"\[Illustration[^\]]*\]", "", body.replace("\r", ""))
    body = re.sub(r"^\|", "", body, flags=re.M)
    paras = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", body)]
    return "\n\n".join(p for p in paras if p)


def chunk(text):
    """Sentences packed in order into passages of at most CHUNK_WORDS words; a chapter heading starts a new one."""
    out, cur, words = [], [], 0
    for para in text.split("\n\n"):
        if re.fullmatch(r"[IVXL]+\. [A-Z' ]+", para) and cur:
            out.append(" ".join(cur))
            cur, words = [], 0
        para = re.sub(r"\b(Mr|Mrs)\. ", "\\1\u00a0", para)
        for raw in re.findall(r"[^.!?]+[.!?]+[\"\u201d\u2019)]*\s*|[^.!?]+$", para) or [para]:
            s = raw.replace("\u00a0", ". ").strip()
            if not s:
                continue
            n = len(s.split())
            if words + n > CHUNK_WORDS and words > 0:
                out.append(" ".join(cur))
                cur, words = [], 0
            cur.append(s)
            words += n
    if cur:
        out.append(" ".join(cur))
    return out


def norm(t):
    return " " + re.sub(r"[^a-z0-9]+", " ", t.lower()).strip() + " "


def right(answer, keys):
    return any(norm(k) in norm(answer) for k in keys)


def first_answer(t):
    """Only the first answer: cut where the model starts a new "Q:" of its own."""
    return re.split(r"\n\s*Q:|(?:^|\s)Q: ", t)[0].strip()


def bm25_search(passages):
    """Okapi BM25 over the passages: words as the scoring rule splits them, no stemming, no stop list."""
    docs = [norm(p).split() for p in passages]
    tfs = [{w: d.count(w) for w in set(d)} for d in docs]
    avg = sum(len(d) for d in docs) / len(docs)
    df = {}
    for tf in tfs:
        for w in tf:
            df[w] = df.get(w, 0) + 1
    idf = {w: math.log(1 + (len(docs) - n + 0.5) / (n + 0.5)) for w, n in df.items()}

    def search(q):
        scores = []
        for i, (d, tf) in enumerate(zip(docs, tfs)):
            s = 0.0
            for w in norm(q).split():
                f = tf.get(w, 0)
                if f:
                    s += idf[w] * f * (K1 + 1) / (f + K1 * (1 - B + B * len(d) / avg))
            scores.append((-s, i))
        return [i for _, i in sorted(scores)]

    return search


def flat(t):
    return re.sub(r"\s+", " ", t)


def main():
    torch.manual_seed(0)
    raw = urllib.request.urlopen(BOOK).read().decode("utf-8")
    text = clean(raw)
    passages = chunk(text)
    print(f"book: {len(text.split())} words, {len(passages)} passages")

    etok = AutoTokenizer.from_pretrained(EMBED)
    emodel = AutoModel.from_pretrained(EMBED).eval()

    @torch.no_grad()
    def embed(ts):
        x = etok(ts, padding=True, truncation=True, return_tensors="pt")
        h = emodel(**x).last_hidden_state
        m = x["attention_mask"].unsqueeze(-1).float()
        v = (h * m).sum(1) / m.sum(1)
        return torch.nn.functional.normalize(v, dim=-1)

    print(f"longest passage: {max(len(etok(p)['input_ids']) for p in passages)} word pieces (the embedder reads up to 256)")
    index = torch.cat([embed(passages[i : i + 16]) for i in range(0, len(passages), 16)])
    bm25 = bm25_search(passages)
    found, found_bm25, tops = {}, {}, {}
    for qid, q, keys, quote in QUESTIONS:
        order = (index @ embed([q])[0]).argsort(descending=True).tolist()
        order_bm25 = bm25(q)
        gold = [i for i, p in enumerate(passages) if flat(quote) in flat(p)]
        tops[qid] = {"embed": order[:K], "bm25": order_bm25[:K], "gold": gold[0]}
        found[qid] = next(r + 1 for r, i in enumerate(order) if i in gold)
        found_bm25[qid] = next(r + 1 for r, i in enumerate(order_bm25) if i in gold)
    for k in (1, 2, 3, 5, 10):
        print(f"top {k:2d}: the answering passage found for {sum(r <= k for r in found.values())} (meaning) "
              f"and {sum(r <= k for r in found_bm25.values())} (keyword) of {len(QUESTIONS)}")

    tok = AutoTokenizer.from_pretrained(CHAT)
    model = AutoModelForCausalLM.from_pretrained(CHAT, dtype=torch.float32)
    stops = {tok.convert_tokens_to_ids("<|im_end|>"), tok.convert_tokens_to_ids("<|endoftext|>")}

    @torch.no_grad()
    def answer(content):
        s = tok.apply_chat_template([{"role": "user", "content": content}], tokenize=False, add_generation_prompt=True)
        x = torch.tensor([tok(s)["input_ids"]])
        out = model.generate(input_ids=x, attention_mask=torch.ones_like(x), max_new_tokens=MAX_NEW, do_sample=False,
                             temperature=None, top_p=None, top_k=None, repetition_penalty=1.0)[0, x.shape[1]:].tolist()
        stop = next((i for i, t in enumerate(out) if t in stops), None)
        return tok.decode(out if stop is None else out[:stop]).strip(), x.shape[1]

    def report(cond, answers, tokens_in):
        n_right = sum(right(a, keys) for a, (_, _, keys, _) in zip(answers, QUESTIONS))
        n_idk = sum(bool(DONT_KNOW.search(a)) for a in answers)
        tokens_in = sorted(tokens_in)
        print(f"{cond:9s} right {n_right} of {len(QUESTIONS)}, said it did not know {n_idk}, middle prompt {tokens_in[len(tokens_in) // 2]} tokens", flush=True)

    def run(cond):
        answers, tokens_in = [], []
        for qid, q, keys, quote in QUESTIONS:
            t = tops[qid]
            ps = [passages[t["gold"]]] if cond == "gold" else [passages[i] for i in t["bm25" if cond == "bm25" else "embed"]]
            a, n_in = answer(PROMPTS[cond](q, ps))
            answers.append(first_answer(a))
            tokens_in.append(n_in)
        report(cond, answers, tokens_in)

    @torch.no_grad()
    def run_whole():
        """The whole book in the prompt: read the shared start once into a cache, then ask each question on top of it."""
        full = {qid: tok.apply_chat_template([{"role": "user", "content": f"Here is the whole text of {ABOUT}.\n\n{text}\n\nUsing the text, answer in a few words: {q}"}],
                                             tokenize=False, add_generation_prompt=True) for qid, q, _, _ in QUESTIONS}
        ids = {qid: tok(s)["input_ids"] for qid, s in full.items()}
        rows = list(ids.values())
        shared = 0
        while all(len(r) > shared and r[shared] == rows[0][shared] for r in rows):
            shared += 1

        def feed(cache, toks):
            return model(input_ids=torch.tensor([toks]), past_key_values=cache, use_cache=True, logits_to_keep=1).logits[0, -1]

        cache = DynamicCache()
        t0 = time.time()
        for s in range(0, shared, 1024):
            feed(cache, rows[0][s : s + 1024])
        print(f"whole: read the book once ({shared} tokens) in {time.time() - t0:.0f} s", flush=True)
        answers = []
        for qid, _, _, _ in QUESTIONS:
            logits, out = feed(cache, ids[qid][shared:]), []
            while True:
                n = int(logits.argmax())
                if n in stops or len(out) >= MAX_NEW:
                    break
                out.append(n)
                logits = feed(cache, [n])
            cache.crop(-(cache.get_seq_length() - shared))
            answers.append(first_answer(tok.decode(out).strip()))
        report("whole", answers, [len(r) for r in rows])

    conds = (["ask"] if "--ask" in sys.argv else []) + ["examples", "retrieve", "rules", "passages", "idk", "bm25", "gold"]
    for c in conds:
        run(c)
    if "--whole" in sys.argv:
        run_whole()

    if "--finetune" in sys.argv:
        passes = int(sys.argv[sys.argv.index("--finetune") + 1])
        torch.manual_seed(14)
        ids = tok(text)["input_ids"]
        blocks = [ids[i : i + 512] for i in range(0, len(ids) - 512 + 1, 512)]
        if len(ids) % 512:
            blocks.append(ids[-512:])
        opt = torch.optim.AdamW(model.parameters(), lr=2e-5, weight_decay=0.0)
        rng = random.Random(14)
        model.train()
        for p in range(1, passes + 1):
            order = list(range(len(blocks)))
            rng.shuffle(order)
            losses = []
            for s in range(0, len(order), 2):
                group = order[s : s + 2]
                for b in group:
                    x = torch.tensor([blocks[b]])
                    loss = model(input_ids=x, labels=x).loss
                    (loss / len(group)).backward()
                    losses.append(loss.item())
                opt.step()
                opt.zero_grad(set_to_none=True)
            print(f"pass {p}: mean loss {sum(losses) / len(losses):.4f}", flush=True)
        model.eval()
        run("ask")
        run("examples")


if __name__ == "__main__":
    main()
