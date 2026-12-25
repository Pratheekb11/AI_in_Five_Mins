r"""
The context window: what text costs in tokens, what length costs in time and
memory, what a chat sends, and whether a model finds a fact wherever it sits.

AI engineer, chapter 19. Writes small files to data/raw/cache/window/;
data/scripts/build-window.mjs gathers them into public/data/window.json.

THE PLAN, written before any run that counts. Before it, on tokens and questions that
are never reported: speed tests, and a pilot (8 questions with every kind of
prompt, 10 random objects at three sizes) to see how long a run takes and to read raw
answers. The pilot changed the first draft of this plan: 5 and 15 passages
instead of 10 and 20, for time; questions screened, because the small model got only
3 of 8 right with the right passage alone; room for 60 tokens in the lookup, because at 24
its longer sentences ("The value corresponding to the key ...") were cut before
the value and right answers counted as misses. After the screen and two timed questions, before any
answer was read, the numbers were cut once more to fit the time: from 100 questions, 80
objects and 50 of each for the second model to 80, 60 and 40. Four questions later each
part was given a time: documents 45 minutes, lookup 20, the second model 15 and 8, about
105 in all with the chat and the clock, on four CPU cores, one job at a time. A part that is not done when
its time is up stops at the question it has reached, for every place alike.

  Models    Qwen2.5-0.5B-Instruct for everything about position;
            Qwen2.5-1.5B-Instruct again on fewer settings, and for the chat.
            As published, in bfloat16, always the most likely next token.
            Liu and others (2023) say of Llama-2 that its 7B models were "solely
            recency biased" and only 13B and 70B gave a U with documents. So a U is
            not to be expected here, and whatever shape comes out is reported.

  1  TOKENS Characters a token, and the error of "four characters a token", with
            the tokenizers of Qwen2.5, Mistral 7B v0.3 and GPT-4o (o200k_base), on:
            the opening of Alice in Wonderland; English news and the same news in
            eight languages (WMT24++, human translations, Apache 2.0); a
            Python file from the standard library; 344 measured penguins (CC0) as
            CSV, Markdown table, JSON on one line and JSON laid out with indents;
            100 random ids.

  2a LOOKUP A JSON object of random keys and values (8 hex characters each; Liu's
            prompt and layout, shorter keys): 20 pairs with the wanted one at place 1,
            5, 10, 15, 20; 60 pairs at 1, 15, 30, 45, 60. Up to 60 objects, the same at
            every place. A hit is the exact value in the answer. Each miss is sorted:
            another pair's value, a value that is in neither, or no value at all.
  2b DOCUMENTS  Liu and others' own data (MIT): real questions, one Wikipedia
            passage with the answer, and passages a search engine ranked high that do
            not hold it. Their prompt, word for word, inside Qwen's chat
            template. 5 passages with the right one at place 1 to 5; 15 with it at
            1, 3, 8, 13, 15. The other passages keep their order. up to 80 questions, the
            same at every place: the first 80, in an order shuffled with seed 19, that the
            0.5B gets right with the right passage alone and wrong with no passage. So a
            miss later on is a passage not found or not used, not one it could
            never read. Score: theirs. The first line of the answer, tidied, contains
            an accepted answer. At most 48 tokens.
     Contrasts, for each task and length: first against middle, last against middle,
            first against last. "Clear" is a 95% interval for the difference of
            two paired proportions (Newcombe's method 10) that leaves out zero.
            Shape in one word: U when both ends clearly beat the middle;
            start-heavy or end-heavy when that end clearly beats the middle or the other
            end and the other end does not clearly beat the middle; flat when nothing is clear.
     More text, or position? Place 3 of 5 against place 3 of 15 (as many before
            it), place 8 of 15 (as far along) and place 13 of 15 (as many
            after it).

  3  FIXES, on the same questions. (a) The question before the text as well as
            after it: both lookups and the 15 passages, at the first, middle and last
            place. (b) An order an engineer can really make, since nobody knows
            which passage holds the answer: a small embedding model
            (all-MiniLM-L6-v2) scores the 15 passages against the question; best
            first, best last, and only the best 5, each way. Compared with one
            another, all passages best first being what a search gives you.

  STRESS    The 1.5B on up to the first 40 questions (15 passages; first, middle, last) and the
            first 40 objects (60 pairs; the same places).

  4  LENGTH The same real text cut to 256, 512, 1,024, 2,048, 4,096 and 8,192 tokens:
            seconds to read it, and seconds a new token (mean of 16) after it. Five
            rounds in shuffled order, four threads, nothing else running; median and range.
            Memory: bytes of the real cached tensors against the formula.

  5  A CHAT 15 questions written by us, answered by the 1.5B, the whole history
            sent each time; facts given in the first message. Tokens sent, by turn. Then five
            questions about those facts at the end, with the whole history and with the
            history cut to 2,048 tokens as Ollama's source does it: drop the
            oldest messages, keep the system message and the last one.
            And what transformers' tokenizer does with truncation=True.

  6  ROOM   The chat's own answers: how many would be cut at a room of 32, 64,
            128 and 256 tokens (always the most likely token, so a cut answer is the
            beginning of the full one). One is really run that way.

  Nothing is added after looking. Anything changed later is in data/PROVENANCE.md.

  FOLLOW-UP, planned at 23:10 on 24 December 2026, after the documents had been read and
            before this ran. With the documents, asking first as well helped when the right
            passage came first and hurt elsewhere. Fixed places cannot say what that means
            for somebody who has only a search's order. So, on the same questions: asked first as
            well as last, with all 15 best first, and with the best 5 best first. Each
            against the same order asked last only. Two comparisons, reported whatever they say.

  SECOND    planned at 00:33 on 25 December 2026. The script readers download asked the
  FOLLOW-UP same model for a key in the middle of 60 and got 18 of 20, where our runs got 34
            of 60. It differs in two ways: the list is laid out with every pair on a line of
            its own, brackets too (json.dumps with indent=1; Liu's prompt opens and closes on
            the first and last pair's line), and it lets the library use the model's own
            generation settings, which punish repeated tokens (repetition_penalty 1.1). So:
            all 60 objects again, 60 pairs, first, middle and last, with the other layout, and with
            the penalty, and with both. If the dip depends on either, the page says so,
            and the dip is not told as a fact about lists.

  THIRD     planned at 00:48 on 25 December 2026, once the penalty had turned out to matter for
  FOLLOW-UP lists. Two claims from the documents would carry a mission and a line of advice, so
            they get the same check. With the penalty, on all 66 questions: asked first as well against
            asked last only, right passage in the middle of 15; and place 3 of 5 against place 3 of 15. And
            asked first as well on the 1.5B, no penalty, its 37 questions, first, middle and last.
            If the fall in the middle is not at least the same way in both checks, the mission goes.

  FOURTH    planned at 01:26. The script again: with one pair a line, asked before and after, it found
  FOLLOW-UP the first key of 60 in only 16 of 20. So that cure, too, on the other layout: all 60
            objects, first, middle and last, without and with the penalty.
  FIFTH     planned at 01:45. The page advises to keep facts in the instructions when a chat is cut.
            So: the same five questions, the same cut to 2,048 tokens, with the facts of the first
            message as one sentence in the system message.
  SIXTH     planned at 02:55 on 25 December 2026, after a review. Prompts of one length had been answered
  FOLLOW-UP together, and in bfloat16 that rounds differently: the reviewer asked for the middle key
            of 60 one prompt at a time and got 26 of 60 where we had 34. So, one prompt at a time, as
            anybody who tries it at home will: the 60 objects, first, middle and last, asked after and asked
            before as well; the middle once more in float32; and the 66 questions, right passage in
            the middle of 15, asked after and asked before as well. Turns 1 and 5 of the chat again with the
            model's own repetition penalty, to see whether they still run into the wall. All reported.
            And one more layout of the penguins is counted: JSON with every column's name written once.

Run (HF_HOME set, models downloaded), one after another:
  for x in texts screen rank docs pairs bigdocs bigpairs chat time follow layout check cure pin alone; do
    python data/scripts/context-window.py $x; done
"""

import gzip
import json
import os
import random
import re
import string
import sys
import time
import uuid
from pathlib import Path

os.environ.setdefault("HF_HUB_OFFLINE", "1")
import torch

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data/raw/window"  # qa30.jsonl.gz, penguins.csv, wmt_*.jsonl
CACHE = ROOT / "data/raw/cache/window"
SMALL = "Qwen/Qwen2.5-0.5B-Instruct"
BIG = "Qwen/Qwen2.5-1.5B-Instruct"
SEED = 19
PILOT, SCREENED, QUESTIONS, OBJECTS, STRESS = 24, 100, 80, 60, 40
PLACES = {5: [1, 2, 3, 4, 5], 15: [1, 3, 8, 13, 15]}
PAIR_PLACES = {20: [1, 5, 10, 15, 20], 60: [1, 15, 30, 45, 60]}
MAX_NEW = 48


def save(name, x):
    p = CACHE / name
    p.parent.mkdir(parents=True, exist_ok=True)
    t = p.with_suffix(".part")
    t.write_text(json.dumps(x, ensure_ascii=False))
    t.replace(p)


# ------------------------------------------------------------- the model --


class Reader:
    """A chat model that answers several prompts at once: prompts of the same length are read and answered together."""

    def __init__(self, name, threads=4):
        from transformers import AutoModelForCausalLM, AutoTokenizer

        torch.set_num_threads(threads)
        self.tok = AutoTokenizer.from_pretrained(name)
        self.model = AutoModelForCausalLM.from_pretrained(name, dtype=torch.bfloat16).eval()
        self.stop = {self.tok.convert_tokens_to_ids("<|im_end|>"), self.tok.convert_tokens_to_ids("<|endoftext|>")}

    def chat(self, messages):
        return self.tok(self.tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=True))["input_ids"]

    def ids(self, user):
        return self.chat([{"role": "user", "content": user}])

    @torch.inference_mode()
    def answer(self, prompts, most=MAX_NEW, enough=lambda text: False, penalty=1.0):
        """The most likely answer to each prompt: [text, tokens written, why it stopped]. `enough` may end one early."""
        out = [None] * len(prompts)
        by = {}
        for i, p in enumerate(prompts):
            by.setdefault(len(p), []).append(i)
        for group in by.values():
            o = self.model(torch.tensor([prompts[i] for i in group]), use_cache=True, logits_to_keep=1)
            wrote, why = {i: [] for i in group}, {}
            while True:
                scores = o.logits[:, -1].float()
                if penalty != 1:  # as in transformers: every token of the prompt and the answer so far is made less likely
                    for row, i in enumerate(group):
                        seen = torch.tensor(sorted(set(prompts[i] + wrote[i])))
                        x = scores[row, seen]
                        scores[row, seen] = torch.where(x < 0, x * penalty, x / penalty)
                now = scores.argmax(-1).tolist()
                for i, t in zip(group, now):
                    if i in why:
                        continue
                    if t in self.stop:
                        why[i] = "end"
                        continue
                    wrote[i].append(t)
                    if enough(self.tok.decode(wrote[i])):
                        why[i] = "enough"
                    elif len(wrote[i]) == most:
                        why[i] = "room"
                if len(why) == len(group):
                    break
                o = self.model(torch.tensor(now)[:, None], past_key_values=o.past_key_values, use_cache=True)
            for i in group:
                out[i] = [self.tok.decode(wrote[i]), len(wrote[i]), why[i]]
        return out


# ---------------------------------------------------- documents and pairs --

LIU = "Write a high-quality answer for the given question using only the provided search results (some of which might be irrelevant).\n\n"


def candidates():
    """Liu and others' questions in our shuffled order, the pilot's left out."""
    rows = [json.loads(l) for l in gzip.open(RAW / "qa30.jsonl.gz")]
    order = list(range(len(rows)))
    random.Random(SEED).shuffle(order)
    for i in order[PILOT:]:
        r = rows[i]
        gold = next(c for c in r["ctxs"] if c["isgold"])
        yield {"row": i, "q": r["question"], "answers": r["answers"], "gold": gold, "rest": [c for c in r["ctxs"] if not c["isgold"]][:14]}


def questions():
    """The ones that passed the screen."""
    chosen = json.loads((CACHE / "screen.json").read_text())["chosen"]
    by = {x["row"]: x for x in candidates()}
    return [by[i] for i in chosen[:QUESTIONS]]


def screen(r):
    """Right with the right passage alone, wrong with none."""
    seen, chosen = [], []
    for x in candidates():
        ok = lambda t: right(t, x["answers"])
        alone, none = r.answer([r.ids(ask_docs(x, [x["gold"]])), r.ids(f"Question: {x['q']}\nAnswer:")], enough=ok)
        seen.append({"row": x["row"], "alone": alone[0], "aloneRight": ok(alone[0]), "none": none[0], "noneRight": ok(none[0])})
        if ok(alone[0]) and not ok(none[0]):
            chosen.append(x["row"])
        if len(chosen) == SCREENED:
            break
        if len(seen) % 20 == 0:
            print("screen", len(seen), len(chosen), flush=True)
    save("screen.json", {"seen": seen, "chosen": chosen})


def passages(docs):
    return "\n".join(f"Document [{i}](Title: {d['title']}) {d['text']}" for i, d in enumerate(docs, 1))


def ask_docs(x, docs, wording=LIU, first=False):
    q = f"Question: {x['q']}\n"
    return f"{wording}{q + chr(10) if first else ''}{passages(docs)}\n\n{q}Answer:"


def put(x, n, place):
    rest = x["rest"][: n - 1]
    return rest[: place - 1] + [x["gold"]] + rest[place - 1 :]


def tidy(s):
    s = "".join(c for c in s.lower() if c not in set(string.punctuation))
    return " ".join(re.sub(r"\b(a|an|the)\b", " ", s).split())


def right(text, answers):
    """Liu and others' score: an accepted answer appears in the first line."""
    line = tidy(text.strip().split("\n")[0])
    return any(tidy(a) in line for a in answers)


def make_pairs(i):
    r = random.Random(SEED * 1000 + i)
    seen = set()
    while len(seen) < 200:
        seen.add(f"{r.getrandbits(32):08x}")
    s = sorted(seen)
    r.shuffle(s)
    return list(zip(s[:100], s[100:]))


def ask_pairs(want, rest, n, place, first=False, lines=False):
    ps = rest[: n - 1]
    ps = ps[: place - 1] + [want] + ps[place - 1 :]
    body = "{" + ",\n ".join(f'"{k}": "{v}"' for k, v in ps) + "}"
    if lines:
        body = json.dumps(dict(ps), indent=1)
    key = f'Key: "{want[0]}"\n'
    return f"Extract the value corresponding to the specified key in the JSON object below.\n\n{key + chr(10) if first else ''}JSON data:\n{body}\n\n{key}Corresponding value:"


# ------------------------------------------------------------------ runs --


def rank_all():
    """The 15 passages of each question, sorted by a small embedding model."""
    from transformers import AutoModel, AutoTokenizer

    torch.set_num_threads(4)
    name = "sentence-transformers/all-MiniLM-L6-v2"
    tok, model = AutoTokenizer.from_pretrained(name), AutoModel.from_pretrained(name).eval()

    def embed(texts):
        b = tok(texts, padding=True, truncation=True, max_length=256, return_tensors="pt")
        with torch.inference_mode():
            h = model(**b).last_hidden_state
        m = b["attention_mask"][..., None]
        return torch.nn.functional.normalize((h * m).sum(1) / m.sum(1), dim=-1)

    out = {}
    for x in questions():
        docs = [x["gold"]] + x["rest"]
        e = embed([x["q"]] + [f"{d['title']} {d['text']}" for d in docs])
        s = (e[1:] @ e[0]).tolist()
        out[x["row"]] = sorted(range(15), key=lambda i: -s[i])
    save("ranks.json", out)


def doc_prompts(x, rank):
    out = {f"{n}/{p}": ask_docs(x, put(x, n, p)) for n in PLACES for p in PLACES[n]}
    out |= {f"first 15/{p}": ask_docs(x, put(x, 15, p), first=True) for p in (1, 8, 15)}
    docs = [([x["gold"]] + x["rest"])[i] for i in rank]
    out |= {"best first 15": ask_docs(x, docs), "best last 15": ask_docs(x, docs[::-1]), "best first 5": ask_docs(x, docs[:5]), "best last 5": ask_docs(x, docs[:5][::-1])}
    return out


def follow_prompts(x, rank):
    docs = [([x["gold"]] + x["rest"])[i] for i in rank]
    return {"first best first 15": ask_docs(x, docs, first=True), "first best first 5": ask_docs(x, docs[:5], first=True)}


def pair_prompts(want, rest):
    out = {f"{n}/{p}": ask_pairs(want, rest, n, p) for n in PAIR_PLACES for p in PAIR_PLACES[n]}
    return out | {f"first {n}/{p}": ask_pairs(want, rest, n, p, first=True) for n, ps in PAIR_PLACES.items() for p in (ps[0], ps[2], ps[4])}


def run(r, name, items, prompts, score, most, only=None, minutes=60, penalty=1.0, alone=False):
    """Every prompt of every item, one file an item. It stops between items when its time is up. alone: one prompt at a time."""
    began = time.time()
    for k, x in items:
        f = CACHE / name / f"{k}.json"
        if f.exists():
            continue
        if time.time() - began > 60 * minutes:
            print(name, "time is up at", k)
            break
        t = time.time()
        ps = {p: s for p, s in prompts(x).items() if not only or p in only}
        hit, enough, about = score(x)
        ids = [r.ids(s) for s in ps.values()]
        got = [r.answer([i], most, enough, penalty)[0] for i in ids] if alone else r.answer(ids, most, enough, penalty)
        save(f"{name}/{k}.json", {"id": k, **about, "runs": {p: {"tokens": len(i), "text": g[0], "wrote": g[1], "why": g[2], "right": hit(g[0])} for p, i, g in zip(ps, ids, got)}, "seconds": round(time.time() - t, 1)})
        print(name, k, round(time.time() - t, 1), "s", flush=True)


HEX = re.compile(r"(?<![0-9a-f])[0-9a-f]{8}(?![0-9a-f])")


def docs(r, name, xs, only=None, minutes=60, prompts=doc_prompts, penalty=1.0, alone=False):
    ranks = json.loads((CACHE / "ranks.json").read_text())

    def score(x):
        hit = lambda t: right(t, x["answers"])
        return hit, hit, {"q": x["q"], "answers": x["answers"], "rank": ranks[str(x["row"])].index(0) + 1}

    run(r, name, [(x["row"], x) for x in xs], lambda x: prompts(x, ranks[str(x["row"])]), score, MAX_NEW, only, minutes, penalty, alone)


def line_prompts(want, rest):
    return {f"60/{p}": ask_pairs(want, rest, 60, p, lines=True) for p in (1, 30, 60)}


def line_first_prompts(want, rest):
    return {f"first 60/{p}": ask_pairs(want, rest, 60, p, first=True, lines=True) for p in (1, 30, 60)}


def pairs(r, name, n, only=None, minutes=30, prompts=pair_prompts, penalty=1.0, alone=False):
    def score(x):
        want = x[0]
        hit = lambda t: want[1] in t
        # Any whole value but the key is an answer, right or wrong. The last letter may still be growing.
        return hit, lambda t: hit(t) or any(h != want[0] for h in HEX.findall(t[:-1])), {"key": want[0], "value": want[1]}

    run(r, name, [(k, make_pairs(k)) for k in range(n)], lambda x: prompts(x[0], x[1:]), score, 60, only, minutes, penalty, alone)


# ---------------------------------------------------------------- texts --

LANGS = {"es_MX": "Spanish", "de_DE": "German", "fr_FR": "French", "zh_CN": "Chinese", "ja_JP": "Japanese", "ar_EG": "Arabic", "hi_IN": "Hindi", "sw_KE": "Swahili"}


def texts():
    import csv
    import io
    import textwrap

    from transformers import AutoTokenizer

    out = {}
    alice = (ROOT / "data/raw/alice.txt").read_text(encoding="utf-8")
    at = alice.index("Alice was beginning to get very tired")
    out["story"] = " ".join(alice[at : at + 12000].split())
    out["code"] = Path(textwrap.__file__).read_text(encoding="utf-8")
    news = {}
    for code, name in LANGS.items():
        rows = [json.loads(l) for l in open(RAW / f"wmt_{code}.jsonl", encoding="utf-8")]
        news[name] = {(r["document_id"], r["segment_id"]): r for r in rows if r["domain"] == "news" and not r["is_bad_source"]}
    keys = [k for k in news["Hindi"] if all(k in n for n in news.values())][:100]
    out["English"] = "\n".join(news["Hindi"][k]["source"] for k in keys)
    for name, n in news.items():
        assert "\n".join(n[k]["source"] for k in keys) == out["English"]
        out[name] = "\n".join(n[k]["target"] for k in keys)
    rows = list(csv.DictReader(open(RAW / "penguins.csv", encoding="utf-8")))
    num = lambda v: None if v == "NA" else float(v) if "." in v else int(v) if v.isdigit() else v
    data = [{k: num(v) for k, v in r.items()} for r in rows]
    s = io.StringIO()
    w = csv.DictWriter(s, list(rows[0]), lineterminator="\n")
    w.writeheader()
    w.writerows(rows)
    out["csv"] = s.getvalue()
    out["table"] = "\n".join(["| " + " | ".join(rows[0]) + " |", "|" + "---|" * len(rows[0])] + ["| " + " | ".join(r.values()) + " |" for r in rows])
    out["json"] = json.dumps(data, separators=(",", ":"))
    out["laid"] = json.dumps(data, indent=2)
    out["once"] = json.dumps({"names": list(rows[0]), "rows": [list(r.values()) for r in data]}, separators=(",", ":"))
    r = random.Random(SEED)
    out["ids"] = "\n".join(str(uuid.UUID(int=r.getrandbits(128), version=4)) for _ in range(100))
    count = {}
    for t, name in (("qwen", SMALL), ("mistral", str(RAW / "mistral"))):
        tok = AutoTokenizer.from_pretrained(name)
        count[t] = {k: len(tok(v, add_special_tokens=False)["input_ids"]) for k, v in out.items()}
    save("objects.json", [{"id": k, "keys": [a for a, _ in make_pairs(k)], "values": [b for _, b in make_pairs(k)]} for k in range(OBJECTS)])
    save("texts.json", {"texts": out, "count": count, "rows": len(rows), "segments": len(keys), "python": sys.version.split()[0]})
    for k, v in out.items():
        print(k, len(v), {t: round(len(v) / count[t][k], 2) for t in count})


# ------------------------------------------------------------- the chat --

SYSTEM = "You are a helpful assistant."
CHAT = [
    "Hi! I am planning a day out for my team. There are 14 of us, the budget is 900 pounds in all, the date is Thursday 11 June, we start from Leeds, and Priya cannot eat nuts. What kinds of day could work?",
    "I like the idea of being outdoors. What are the good and bad sides of a guided walk compared with a sports day?",
    "Say we choose the walk. How long should it be for people who do not walk much?",
    "What should everybody bring?",
    "What do we do if it rains all day?",
    "Give me a rough timetable from 9 in the morning to 5 in the afternoon.",
    "Can you suggest a picnic lunch that is easy to carry?",
    "How do I make the day fun for people who are shy?",
    "Suggest three short group games that need no equipment.",
    "One colleague has a bad knee. How do we include them?",
    "Write a short, friendly invitation email to the team.",
    "What should I check with my manager before I send it?",
    "How do I collect feedback afterwards without annoying everybody?",
    "What are the most common mistakes people make with days like this?",
    "Make a checklist for the week before.",
]
RECALL = [
    ("How many people are coming? Answer in a few words.", ["14", "fourteen"]),
    ("What is our total budget? Answer in a few words.", ["900"]),
    ("Which date did I give you? Answer in a few words.", ["11 june", "june 11", "11th june", "11th of june"]),
    ("Which city do we start from? Answer in a few words.", ["leeds"]),
    ("Who has a food problem, and with what? Answer in a few words.", ["priya"]),
]
WINDOW = 2048


def cut_history(r, messages, window):
    """Ollama's rule (server/prompt.go, chatPrompt): drop the oldest messages until the rest fits; system messages and the last one always stay."""
    system = [m for m in messages if m["role"] == "system"]
    rest = [m for m in messages if m["role"] != "system"]
    for i in range(len(rest)):
        if len(r.chat(system + rest[i:])) <= window or i == len(rest) - 1:
            return system + rest[i:], i


def chat():
    r = Reader(BIG)
    history, turns = [{"role": "system", "content": SYSTEM}], []
    for q in CHAT:
        history.append({"role": "user", "content": q})
        ids = r.chat(history)
        [[text, wrote, why]] = r.answer([ids], 700)
        history.append({"role": "assistant", "content": text})
        turns.append({"q": q, "a": text, "sent": len(ids), "asked": len(r.tok(q)["input_ids"]), "wrote": wrote, "why": why})
        print(len(turns), len(ids), wrote, why, flush=True)
    recall = []
    for q, ok in RECALL:
        full = history + [{"role": "user", "content": q}]
        cut, dropped = cut_history(r, full, WINDOW)
        got = r.answer([r.chat(full), r.chat(cut)], 60)
        recall.append({"q": q, "full": got[0][0], "cut": got[1][0], "fullRight": any(a in got[0][0].lower() for a in ok), "cutRight": any(a in got[1][0].lower() for a in ok), "sentFull": len(r.chat(full)), "sentCut": len(r.chat(cut)), "dropped": dropped})
        print(recall[-1], flush=True)
    # The tokenizer's own cut: the first WINDOW tokens stay, the newest go.
    full = history + [{"role": "user", "content": RECALL[0][0]}]
    whole = r.tok.apply_chat_template(full, tokenize=False, add_generation_prompt=True)
    ids = r.tok(whole, truncation=True, max_length=WINDOW)["input_ids"]
    [[text, wrote, why]] = r.answer([ids], 60)
    blunt = {"side": r.tok.truncation_side, "kept": len(ids), "of": len(r.tok(whole)["input_ids"]), "endsWith": r.tok.decode(ids[-25:]), "text": text, "holdsQuestion": RECALL[0][0] in r.tok.decode(ids)}
    print(blunt, flush=True)
    # One answer really cut short: the invitation, with room for 64 tokens.
    i = 10
    msgs = [history[0]] + [m for t in turns[:i] for m in ({"role": "user", "content": t["q"]}, {"role": "assistant", "content": t["a"]})] + [{"role": "user", "content": CHAT[i]}]
    [[short, wrote, why]] = r.answer([r.chat(msgs)], 64)
    save("chat.json", {"model": BIG, "system": SYSTEM, "turns": turns, "recall": recall, "blunt": blunt, "room": {"turn": i, "tokens": wrote, "text": short, "why": why, "startsFull": turns[i]["a"].startswith(short.rstrip("\ufffd"))}, "window": WINDOW})


def pin():
    """The cut chat again, with the facts of the first message in the system message, which the cut keeps."""
    r = Reader(BIG)
    old = json.loads((CACHE / "chat.json").read_text())
    system = SYSTEM + " Facts about this task: 14 people, 900 pounds in all, Thursday 11 June, start in Leeds, Priya cannot eat nuts."
    history = [{"role": "system", "content": system}]
    for t in old["turns"]:
        history += [{"role": "user", "content": t["q"]}, {"role": "assistant", "content": t["a"]}]
    out = []
    for q, ok in RECALL:
        cut, dropped = cut_history(r, history + [{"role": "user", "content": q}], WINDOW)
        [[text, _, _]] = r.answer([r.chat(cut)], 60)
        out.append({"q": q, "pinned": text, "pinnedRight": any(a in text.lower() for a in ok), "sent": len(r.chat(cut)), "dropped": dropped})
        print(out[-1], flush=True)
    save("pin.json", {"system": system, "recall": out})


def alone():
    """One prompt at a time, the middle key in float32, and two turns of the chat with the model's own penalty."""
    from transformers import AutoConfig, GenerationConfig

    save("settings.json", {m: {"window": AutoConfig.from_pretrained(m).max_position_embeddings, "penalty": GenerationConfig.from_pretrained(m).repetition_penalty} for m in (SMALL, BIG)})
    r = Reader(SMALL)
    pairs(r, "alone", OBJECTS, ("60/1", "60/30", "60/60", "first 60/1", "first 60/30", "first 60/60"), 14, alone=True)
    docs(r, "docsalone", [x for x in questions() if (CACHE / "docs" / f"{x['row']}.json").exists()], ("15/8", "first 15/8"), 12, alone=True)
    r.model = r.model.float()
    pairs(r, "float", OBJECTS, ("60/30",), 6, alone=True)
    del r
    r = Reader(BIG)
    old = json.loads((CACHE / "chat.json").read_text())["turns"]
    out = []
    for i in (0, 4):
        msgs = [{"role": "system", "content": SYSTEM}] + [m for t in old[:i] for m in ({"role": "user", "content": t["q"]}, {"role": "assistant", "content": t["a"]})] + [{"role": "user", "content": CHAT[i]}]
        [[_, wrote, why]] = r.answer([r.chat(msgs)], 700, penalty=1.1)
        out.append({"turn": i + 1, "wrote": wrote, "why": why})
        print(out[-1], flush=True)
    save("chatpenalty.json", out)


# ----------------------------------------------------------------- time --


@torch.inference_mode()
def timing():
    from transformers import AutoConfig

    text = (ROOT / "data/raw/alice.txt").read_text(encoding="utf-8")
    lengths = [256, 512, 1024, 2048, 4096, 8192]
    out = {"threads": 4, "cpu": next((l.split(":")[1].strip() for l in open("/proc/cpuinfo") if l.startswith("model name")), ""), "models": {}}
    for name in (SMALL, BIG):
        r = Reader(name)
        ids = r.tok(text)["input_ids"][: max(lengths)]
        r.model(torch.tensor([ids[:512]]))
        rows, cache_bytes = [], {}
        rnd = random.Random(SEED)
        for round_ in range(5):
            for n in rnd.sample(lengths, len(lengths)):
                t = time.perf_counter()
                o = r.model(torch.tensor([ids[:n]]), use_cache=True, logits_to_keep=1)
                read = time.perf_counter() - t
                cache = o.past_key_values
                cache_bytes[n] = sum(l.keys.nbytes + l.values.nbytes for l in cache.layers)
                now = o.logits[0, -1].argmax().view(1, 1)
                t = time.perf_counter()
                for _ in range(16):
                    now = r.model(now, past_key_values=cache, use_cache=True).logits[0, -1].argmax().view(1, 1)
                rows.append([n, round(read, 4), round((time.perf_counter() - t) / 16, 5)])
                print(name[-14:], rows[-1], flush=True)
                del o, cache
        c = AutoConfig.from_pretrained(name)
        out["models"][name] = {"rows": rows, "cacheBytes": cache_bytes, "layers": c.num_hidden_layers, "kvHeads": c.num_key_value_heads, "headDim": c.hidden_size // c.num_attention_heads}
        del r
    save("time.json", out)


def main():
    what = sys.argv[1]
    if what == "texts":
        texts()
    elif what == "rank":
        rank_all()
    elif what == "screen":
        screen(Reader(SMALL))
    elif what == "docs":
        docs(Reader(SMALL), "docs", questions(), None, 45)
    elif what == "follow":
        done = [x for x in questions() if (CACHE / "docs" / f"{x['row']}.json").exists()]
        docs(Reader(SMALL), "follow", done, None, 15, follow_prompts)
    elif what == "pairs":
        pairs(Reader(SMALL), "pairs", OBJECTS, None, 20)
    elif what == "pin":
        pin()
    elif what == "alone":
        alone()
    elif what == "cure":
        r = Reader(SMALL)
        pairs(r, "layoutfirst", OBJECTS, None, 10, line_first_prompts)
        pairs(r, "layoutfirstpenalty", OBJECTS, None, 10, line_first_prompts, 1.1)
    elif what == "check":
        have = lambda name: [x for x in questions() if (CACHE / name / f"{x['row']}.json").exists()]
        docs(Reader(BIG), "bigfirst", have("bigdocs"), ("first 15/1", "first 15/8", "first 15/15"), 15)
        docs(Reader(SMALL), "docspenalty", have("docs"), ("5/3", "15/3", "15/8", "first 15/8"), 20, doc_prompts, 1.1)
    elif what == "layout":
        r = Reader(SMALL)
        pairs(r, "layout", OBJECTS, None, 15, line_prompts)
        pairs(r, "layoutpenalty", OBJECTS, None, 15, line_prompts, 1.1)
        pairs(r, "penalty", OBJECTS, ("60/1", "60/30", "60/60"), 15, pair_prompts, 1.1)
    elif what == "bigdocs":
        docs(Reader(BIG), "bigdocs", questions()[:STRESS], ("15/1", "15/8", "15/15"), 15)
    elif what == "bigpairs":
        pairs(Reader(BIG), "bigpairs", STRESS, ("60/1", "60/30", "60/60"), 8)
    elif what == "chat":
        chat()
    elif what == "time":
        timing()


if __name__ == "__main__":
    main()
