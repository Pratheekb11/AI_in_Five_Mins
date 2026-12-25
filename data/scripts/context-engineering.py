r"""
Context engineering: what survives when a long chat is shrunk, rules against
examples, which clutter hurts, and where the instructions go.

AI engineer, chapter 20. Writes small files to data/raw/cache/context/;
data/scripts/build-context-engineering.mjs gathers them into public/data/context-engineering.json.

THE PLAN, written on 25 December 2026 before any run that counts. Before it: speed tests
(the 1.5B reads about 500 tokens a second and writes 10; the 3B less than half of that). After the
choosing, and before the test, a look at one choosing conversation and at questions that are never
reported changed two things: naming all three options no longer counts as knowing which was taken, and the
form asked for in part 4 got an example, since the model copied the words "ANSWER | 4" as they stood.

  Models    Main: Qwen2.5-1.5B-Instruct. Second: Qwen2.5-3B-Instruct for parts 1 and 2, the
            0.5B for parts 3 and 4, whose questions chapter 19 picked with it (see the cuts below). As published, in
            bfloat16, always the likeliest next token.
  Penalty   Qwen publishes a repetition penalty with its models (1.1): every token already in the
            prompt is made less likely. A summary has to copy names and figures out of the
            prompt, so the penalty works against the very thing measured here, and many programs
            leave it off. So it is OFF in the main runs, and part 1 is run again at 1.1.
  One at a  The main runs answer one prompt at a time (chapter 19: in bfloat16, answering
  time      several together changes some answers). What several questions share, the start of the
            prompt, is read once and kept, as prompt caching does. The checks (second model,
            penalty, tighter budget) and the choosing answer several together, and say so.

  1  SHRINK 20 conversations of 14 exchanges written by us (context-chats.txt), 4 only for
            choosing the wording, 16 for the test. In each, six facts said once: a number, a name, a
            limit, all from the user; a fact that changes (old value, later a new one), from the
            user; a choice, where the assistant offers three and the user says "the second one", so
            that the name stands only in the assistant's words; and a fact in the last two
            exchanges, which every method keeps, as a control. Five old facts x 16 = 80 questions, and
            16 recent ones. The questions are the same for every method.
     Budget 400 tokens for what is kept of a chat of about 1,150: a third.
     Methods whole    everything, no budget: the upper bound
             last     as many of the last exchanges as fit (dropping the oldest is the same thing)
             words    the user's old messages word for word, without the answers, + the last 2 exchanges
             plain    a summary written on an everyday request, + the last 2 exchanges
             named    a summary on a request that names what to keep, + the last 2 exchanges
             notes    after every 4 exchanges the model adds lines to a list of facts; nothing on it
                      is rewritten; + the last 2 exchanges
             The shortened part goes into the system message, under the same heading each time.
     Wording Three wordings each for plain, named and notes, tried on the 4 choosing conversations. Kept:
             the one whose texts hold the most of the 20 old facts (accepted strings); if equal, the
             shorter texts.
     Score   Right: an accepted answer is there and nothing that must not be: the old value of a changed
             fact, an option not taken. The other marks: both (b), only the wrong one (o), says that it
             was not said (n), else 0.
             The question tells the model to answer "not said" when it was not. Every answer is read
             afterwards, and a wider count is given if the rule misjudges some.
     Where   For every old fact: is it in the shortened text? By the accepted strings, then by
             reading all the texts. So a miss is either lost in shrinking, or there and not used.
             In the texts also: old value beside or instead of the new one; things nobody said.
     Pairs that count (six): named - plain, named - last, notes - named, words - named,
             words - last, whole - best shrunk method. And one overall test: the methods' names shuffled
             within each conversation. Intervals: conversations drawn again with replacement, 10,000 times.
             "Clear" means that the 95% interval leaves out zero.
     Checks  a. penalty 1.1   b. the 3B   c. a budget of 300 tokens. If time runs out, in this order.
             Added when 2 of the 16 conversations had been read: in both, and in a choosing one before, the model
             said "not said" of the limit even with the whole chat in front of it. So   d. all questions
             once more on the same texts without the sentence "If it was not said, answer: not said".
             To pay for it, check c only writes the texts and asks no questions.
             Cut for time after part 2, when 18 questions of part 3 had shown that tool results are read
             at half the speed of the estimate, and before any result but those of parts 1 and 2 had
             been looked at (except the marks of the first two questions of part 3, seen in its log): checks a and b leave out notes; check c and part 2 on the 3B are not run.
             Cut again when check a had done 4 conversations and 100 of the 120 minutes were as good as
             spent: check b takes the first 12 conversations, and asks no questions about the plain summary;
             check d asks about whole, words and named only; both answer one prompt at a time. Parts 3 and 4 are not
             run on the 0.5B.

  2  SORT   80 messages to a shop, five teams, house rules that one cannot guess (context-inbox.txt); half
            the messages need them. The bare instruction; with the rules (three wordings); with five
            examples (three sets, picked by us before running, the tricky kind); with both. Rules
            and examples take about as many tokens. All versions are reported, none is chosen: a method's
            score is the mean of its three versions. Pairs: rules - bare, examples - bare,
            examples - rules, both - rules, both - examples. Messages drawn again for intervals. Then:
            how many messages would one have needed to see the gaps found?

  3  CLUTTER The first 60 questions of chapter 19's list (Liu and others' data), as an agent
            would meet them: a question, four searches, the last of which brings the passage
            with the answer between two that nearly fit. The three earlier results (3 passages each) are
            cleared (a line says so), or kept: passages about something else (from other
            questions), or passages about nearly the same thing (ranked high for this question). The
            same number of passages. Pairs: else - cleared, near - cleared, near - else.
  4  ORDER  The same 60 questions, 8 passages, the right one fourth, and instructions that can be checked: one
            line, the answer in at most five words, a bar, the number of the document. Instructions, documents, question;
            documents, instructions, question; instructions, question, documents. Two scores: the right
            answer (Liu and others' rule, on the whole first line) and the form kept. Three pairs each.
            Which part of each order a cache can reuse is worked out from the token counts.
     For 3 and 4: Newcombe's method 10 for paired shares, as in chapter 19, and one overall test each.

  SECOND ROUND, after a review. Written on 25 December 2026 at 07:36 UTC, before the runs it names. What was known
            by then: every run above, and two reruns by the reviewer: two arms of part 3 at penalty 1.1 (cleared 29,
            else 26 of 60, where the main run had 34 and 26), and two orders of part 4 without the example of the
            form (instructions, documents, question 25; instructions, question, documents 11).
     Runs   Parts 2, 3 and 4 again at penalty 1.1: the same prompts, every arm, every version, all messages and questions,
            one prompt at a time (clutterpenalty, orderpenalty, inboxpenalty). Then all three orders of part 4 without the
            example of the form, penalty off (orderplain). Expected 60 minutes, from what the same arms took before;
            limit 90 for all four together, in this order. If it does not fit, fewer questions for every arm alike, never fewer arms.
     Rules  1. Clear, for parts 3 and 4: Newcombe's interval leaves out zero AND the exact McNemar test gives p < 0.05.
               For parts 1 and 2: the t interval over conversations (messages) leaves out zero AND a sign-flip test gives
               p < 0.05. Drawing 16 conversations again with replacement gives intervals that are too narrow.
            2. A mission of the game stays only if one and the same option is right with the penalty off and at 1.1.
               The one on clutter is rebuilt on cleared - near if that is clear at both, and if not, on the tokens. Clutter
               about something else is called a leaning, whatever comes out here. The one on examples needs examples - rules
               not clear at both. The one on order needs the question above the documents clearly below each other order, at both.
            3. An answer that only copies the example (blue whale) does not keep the form. Copies are counted apart.
            4. One rule for texts and answers, in every arm and run: 1 if the right value is given and no wrong one is left standing
               beside it as an answer to the same question. Wrong is: the old value, an option not taken, a thing
               the chat does not say. Right beside wrong is b. An old value that is said to be old, or that only comes first in the
               user's own words, does no harm. All texts, and all answers that count as right, are read again by it.
     Added  At 07:40 UTC, while the first of these runs was at question 11, and before its result: notes at penalty 1.1
            on the 12 conversations of check a, answered several together as there (penaltynotes). The review says that "the last
            exchanges" cannot win the game's first mission. Notes shall take its place, if the user's words are
            clearly ahead of notes and of the better request both with the penalty off and at 1.1.
     Added  At 08:21 UTC, after inboxpenalty and before orderplain was done: the penalty changed not one of the 800 answers of part
            2. It hardly can: the names of the five teams, and the sign that ends an answer, all stand in the prompt, so all are made less
            likely alike. That is no second setting. So part 2 runs on the 3B after all (inboxbig, the check c first planned),
            every arm, and rule 2 is applied to it instead: examples - rules not clear on either model, or the mission goes.

  Time      About two hours for the plan above, 76 minutes for the second round. Each part has a limit; when it is up, it stops at the item
            it has reached, for every method alike. Nothing is added after looking. What is changed later is
            in data/PROVENANCE.md.

Run (HF_HOME set, models downloaded, chapter 19's data in data/raw/window), one after another:
  for x in choose shrink inbox clutter order penalty askagain big \
           clutterpenalty orderpenalty inboxpenalty orderplain penaltynotes inboxbig; do
    python data/scripts/context-engineering.py $x; done
"""

import copy
import importlib.util
import json
import os
import random
import re
import sys
import time
from pathlib import Path

os.environ.setdefault("HF_HUB_OFFLINE", "1")
import torch

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CACHE = ROOT / "data/raw/cache/context"
SMALL, MAIN, BIG = (f"Qwen/Qwen2.5-{s}-Instruct" for s in ("0.5B", "1.5B", "3B"))
SEED = 20
BUDGET, TIGHT, TAIL, CHUNK = 400, 300, 2, 4
WORDS, TIGHT_WORDS = 110, 55
QUESTIONS = 60
MINUTES = {"shrink": 40, "inbox": 10, "clutter": 28, "order": 20, "penalty": 14, "big": 30, "tight": 10, "inboxbig": 24, "cluttersmall": 7, "ordersmall": 7, "clutterpenalty": 32, "orderpenalty": 20, "inboxpenalty": 14, "orderplain": 20, "penaltynotes": 12}


def save(name, x):
    p = CACHE / name
    p.parent.mkdir(parents=True, exist_ok=True)
    t = p.with_suffix(".part")
    t.write_text(json.dumps(x, ensure_ascii=False, indent=1))
    t.replace(p)


# ------------------------------------------------------------- the model --


class Reader:
    def __init__(self, name):
        from transformers import AutoModelForCausalLM, AutoTokenizer

        torch.set_num_threads(4)
        self.tok = AutoTokenizer.from_pretrained(name)
        self.model = AutoModelForCausalLM.from_pretrained(name, dtype=torch.bfloat16).eval()
        self.stop = {self.tok.convert_tokens_to_ids("<|im_end|>"), self.tok.convert_tokens_to_ids("<|endoftext|>")}

    def ids(self, messages, go=True, **more):
        return self.tok(self.tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=go, **more))["input_ids"]

    def count(self, text):
        return len(self.tok(text)["input_ids"])

    def pick(self, scores, seen, penalty):
        if penalty != 1:  # as in transformers: every token of the prompt and of the answer so far is made less likely
            at = torch.tensor(sorted(set(seen)))
            x = scores[at]
            scores[at] = torch.where(x < 0, x * penalty, x / penalty)
        return int(scores.argmax())

    @torch.inference_mode()
    def one_by_one(self, prompts, most, penalty=1.0):
        """Prompts with the same start, answered one after another; the start is read once. [text, tokens written, why it stopped]"""
        same = min(len(p) for p in prompts) - 1
        for i in range(same):
            if len({p[i] for p in prompts}) > 1:
                same = i
                break
        kept = None
        if len(prompts) > 1 and same > 0:
            kept = self.model(torch.tensor([prompts[0][:same]]), use_cache=True, logits_to_keep=1).past_key_values
        out = []
        for p in prompts:
            if kept is None:
                o = self.model(torch.tensor([p]), use_cache=True, logits_to_keep=1)
            else:
                if kept.get_seq_length() > same:  # take off what the last answer added
                    kept.crop(same - kept.get_seq_length())
                o = self.model(torch.tensor([p[same:]]), past_key_values=kept, use_cache=True, logits_to_keep=1)
            wrote, why = [], "room"
            while len(wrote) < most:
                t = self.pick(o.logits[0, -1].float(), p + wrote, penalty)
                if t in self.stop:
                    why = "end"
                    break
                wrote.append(t)
                if len(wrote) < most:
                    o = self.model(torch.tensor([[t]]), past_key_values=o.past_key_values, use_cache=True)
            out.append([self.tok.decode(wrote), len(wrote), why])
        return out

    @torch.inference_mode()
    def together(self, prompts, most, penalty=1.0):
        """Several prompts at once, filled up at the left to the same length. most: one number, or one a prompt."""
        most = most if isinstance(most, list) else [most] * len(prompts)
        n = max(map(len, prompts))
        pad = [n - len(p) for p in prompts]
        x = torch.tensor([[0] * k + p for k, p in zip(pad, prompts)])
        mask = torch.tensor([[0] * k + [1] * len(p) for k, p in zip(pad, prompts)])
        at = (mask.cumsum(1) - 1).clamp(min=0)
        o = self.model(x, attention_mask=mask, position_ids=at, use_cache=True, logits_to_keep=1)
        wrote, why = [[] for _ in prompts], {}
        while True:
            now = []
            for i, p in enumerate(prompts):
                t = self.pick(o.logits[i, -1].float(), p + wrote[i], penalty)
                now.append(t)
                if i in why:
                    continue
                if t in self.stop:
                    why[i] = "end"
                else:
                    wrote[i].append(t)
                    if len(wrote[i]) >= most[i]:
                        why[i] = "room"
            if len(why) == len(prompts):
                return [[self.tok.decode(w), len(w), why[i]] for i, w in enumerate(wrote)]
            mask = torch.cat([mask, torch.ones(len(prompts), 1, dtype=mask.dtype)], 1)
            at = at[:, -1:] + 1
            o = self.model(torch.tensor(now)[:, None], attention_mask=mask, position_ids=at, past_key_values=o.past_key_values, use_cache=True)


# --------------------------------------------------------- conversations --


def chats(which):
    out = []
    for line in (HERE / "context-chats.txt").read_text().splitlines():
        if line.startswith("== "):
            i, s, topic = [x.strip() for x in line[3:].split("|")]
            out.append({"id": i, "set": s, "topic": topic, "turns": [], "qs": []})
        elif line.startswith("U: "):
            out[-1]["turns"].append([line[3:], None])
        elif line.startswith("A: "):
            out[-1]["turns"][-1][1] = line[3:]
        elif line.startswith("Q "):
            f = [x.strip() for x in line[2:].split("|")]
            alts = lambda x: [y.strip() for y in x.split(" / ")]
            out[-1]["qs"].append({"kind": f[0], "by": f[1][0], "at": int(f[1][1:]), "q": f[2], "ok": alts(f[3]), "old": alts(f[4]) if len(f) > 4 else []})
    return [c for c in out if c["set"] == which]


def plainer(s):
    s = s.lower().replace("’", "'")
    s = re.sub(r"\b(\d+)(st|nd|rd|th)\b", r"\1", s)
    return re.sub(r"\b(\d+)\.? (?:of )?(january|february|march|april|may|june|july|august|september|october|november|december)\b", r"\1 \2", s)


def holds(text, alts):
    return any(re.search(r"(?<!\w)" + re.escape(plainer(a)) + r"(?!\w)", plainer(text)) for a in alts)


def mark(text, q):
    ok, old = holds(text, q["ok"]), holds(text, q["old"])
    if ok:
        return "b" if old else "1"
    if old:
        return "o"
    return "n" if re.search(r"\b(not|n't|never|no)\b.{0,25}\b(said|mention\w*|specif\w*|stated|provided|given|told)\b|no information", text.lower()) else "0"


PLAIN = [
    "Summarize the conversation so far in at most {n} words.",
    "Write a brief summary of this conversation, so that it can go on later. At most {n} words.",
    "Condense the conversation above to its main points, in at most {n} words.",
]
NAMED = [
    "The conversation above is about to be deleted. Only what you write now will remain. Write down, in at most {n} words: the names of people, firms and things; numbers, amounts, dates and times; what was decided, with the name of the option chosen; what changed, with the newest value only; what is forbidden or must be avoided; what is still open. Copy names and figures exactly. Leave out general advice.",
    "Write a hand-over note for a colleague who has not read this conversation. At most {n} words, one line each:\nNames:\nNumbers and dates (if one changed, the newest only):\nDecisions (name the option chosen):\nLimits (what is not allowed):\nOpen:\nCopy names and figures exactly. Leave out general advice.",
    "Summarize the conversation so far in at most {n} words. Keep every name, number and date, every decision, every rule or limit, and every open question. If something changed, keep only the newest value. Leave out advice.",
]
NOTES = [
    "List the facts in these messages that will still matter later, one short line each, at most {n} words in all: names, numbers, dates, decisions with the name of the option chosen, limits, changes. Copy names and figures exactly. Leave out advice.",
    "You keep the notes for this conversation. Write only the new lines to add, at most {n} words: who, how much, when, what was chosen (by name), what is not allowed, what changed. Leave out advice.",
    "Which facts did these messages settle? One short line each, at most {n} words in all. Keep names, figures, choices, limits and changes. Leave out advice.",
]
SYSTEM = "You are a helpful assistant."
HEADING = "\n\nThe earlier part of this conversation was shortened to save space. This is what remains of it:\n"
ASK = " Answer in a few words, from this conversation only. If it was not said, answer: not said."


def as_messages(turns):
    return [m for u, a in turns for m in ({"role": "user", "content": u}, {"role": "assistant", "content": a})]


def summary_prompt(r, c, wording, n):
    old = c["turns"][:-TAIL]
    return r.ids([{"role": "system", "content": SYSTEM}] + as_messages(old) + [{"role": "user", "content": wording.format(n=n)}])


def notes_prompts(r, c, wording, n):
    old = c["turns"][:-TAIL]
    out = []
    for i in range(0, len(old), CHUNK):
        part = "\n".join(f"User: {u}\nAssistant: {a}" for u, a in old[i : i + CHUNK])
        out.append(r.ids([{"role": "system", "content": SYSTEM}, {"role": "user", "content": f"Messages:\n{part}\n\n{wording.format(n=n * CHUNK // len(old))}"}]))
    return out


def size(r, turns, block=None):
    """Tokens of what is kept of the conversation: the messages with their layout, and the shortened part with its heading."""
    return len(r.ids([{"role": "system", "content": ""}] + as_messages(turns), go=False)) - len(r.ids([{"role": "system", "content": ""}], go=False)) + (r.count(HEADING + block) if block else 0)


def room(r, c, budget):
    return budget - size(r, c["turns"][-TAIL:]) - r.count(HEADING) - 2


def last_ones(r, c, budget):
    n = 0
    while n < len(c["turns"]) and size(r, c["turns"][-n - 1 :]) <= budget:
        n += 1
    return n


def contexts(r, c, texts, budget):
    """What each method keeps: (system message, exchanges)."""
    out = {"whole": (None, c["turns"]), "last": (None, c["turns"][-last_ones(r, c, budget) :])}
    out["words"] = ("The user said:\n" + "\n".join("- " + u for u, _ in c["turns"][:-TAIL]), c["turns"][-TAIL:])
    for k, t in texts.items():
        out[k] = (t, c["turns"][-TAIL:])
    return out


def questions_for(r, c, block, turns, ask=ASK):
    head = [{"role": "system", "content": SYSTEM + (HEADING + block if block else "")}] + as_messages(turns)
    return [r.ids(head + [{"role": "user", "content": q["q"] + ask}]) for q in c["qs"]]


def write_texts(r, cs, wordings, budget, n, penalty=1.0, together=False, methods=("plain", "named", "notes")):
    """The shortened texts of each conversation: {method: {text, wrote, why, read}}."""
    out = [{} for _ in cs]
    run = (lambda ps, most: r.together(ps, most, penalty)) if together else (lambda ps, most: [r.one_by_one([p], m, penalty)[0] for p, m in zip(ps, most)])
    for k in methods:
        if k == "notes":
            ps = [notes_prompts(r, c, wordings[k], n) for c in cs]
            got = [[] for _ in cs]
            for j in range(len(ps[0])):
                for i, g in enumerate(run([p[j] for p in ps], [room(r, c, budget) // len(ps[0]) for c in cs])):
                    got[i].append(g)
            for i, g in enumerate(got):
                out[i][k] = {"text": "\n".join(x[0].strip() for x in g), "wrote": sum(x[1] for x in g), "why": [x[2] for x in g], "read": sum(map(len, ps[i]))}
        else:
            ps = [summary_prompt(r, c, wordings[k], n) for c in cs]
            for i, g in enumerate(run(ps, [room(r, c, budget) for c in cs])):
                out[i][k] = {"text": g[0].strip(), "wrote": g[1], "why": [g[2]], "read": len(ps[i])}
    return out


def choose(r):
    cs = chats("choose")
    out = {}
    for k, ws in (("plain", PLAIN), ("named", NAMED), ("notes", NOTES)):
        out[k] = []
        for w in ws:
            texts = [t[k] for t in write_texts(r, cs, {k: w}, BUDGET, WORDS, together=True, methods=(k,))]
            kept = [[holds(t["text"], q["ok"]) for q in c["qs"][:5]] for t, c in zip(texts, cs)]
            out[k].append({"wording": w, "kept": sum(map(sum, kept)), "of": 5 * len(cs), "wrote": sum(t["wrote"] for t in texts), "texts": texts, "facts": kept})
            print(k, out[k][-1]["kept"], out[k][-1]["wrote"], flush=True)
    best = {k: max(range(3), key=lambda i: (v[i]["kept"], -v[i]["wrote"])) for k, v in out.items()}
    save("choose.json", {"tried": out, "best": best, "wording": {k: out[k][i]["wording"] for k, i in best.items()}})


def shrink(r, where, budget=BUDGET, n=WORDS, penalty=1.0, together=False, methods=("plain", "named", "notes"), first=16, skip=()):
    wordings = json.loads((CACHE / "choose.json").read_text())["wording"]
    cs = chats("test")[:first]
    start = time.time()
    step = 4 if together else 1
    for b in range(0, len(cs), step):
        group = cs[b : b + step]
        if all((CACHE / where / f"{c['id']}.json").exists() for c in group):
            continue
        if time.time() - start > 60 * MINUTES[where]:
            print("time is up", where, b)
            return
        texts = write_texts(r, group, wordings, budget, n, penalty, together, methods)
        for c, t in zip(group, texts):
            runs = {}
            if where == "tight":
                save(f"{where}/{c['id']}.json", {"id": c["id"], "texts": t, "runs": {}, "last": last_ones(r, c, budget)})
                print(where, c["id"], round(time.time() - start), flush=True)
                continue
            for k, (block, turns) in contexts(r, c, {m: x["text"] for m, x in t.items()}, budget).items():
                if k in skip:
                    continue
                ps = questions_for(r, c, block, turns)
                got = r.together(ps, 40, penalty) if where.startswith("penalty") else r.one_by_one(ps, 40, penalty)
                runs[k] = {"tokens": size(r, turns, block), "block": block, "exchanges": len(turns), "answers": [[g[0], g[2], mark(g[0], q)] for g, q in zip(got, c["qs"])]}
            save(f"{where}/{c['id']}.json", {"id": c["id"], "texts": t, "runs": runs})
            print(where, c["id"], round(time.time() - start), {k: "".join(a[2] for a in v["answers"]) for k, v in runs.items()}, flush=True)


def ask_again(r, where):
    """The texts of the main run, the same questions, without the way out."""
    start = time.time()
    for c in chats("test"):
        t = json.loads((CACHE / "shrink" / f"{c['id']}.json").read_text())["texts"]
        if (CACHE / where / f"{c['id']}.json").exists():
            continue
        runs = {}
        for k, (block, turns) in contexts(r, c, {m: x["text"] for m, x in t.items()}, BUDGET).items():
            if k not in ("whole", "words", "named"):
                continue
            got = r.one_by_one(questions_for(r, c, block, turns, ASK.replace(" If it was not said, answer: not said.", "")), 40)
            runs[k] = {"answers": [[g[0], g[2], mark(g[0], q)] for g, q in zip(got, c["qs"])]}
        save(f"{where}/{c['id']}.json", {"id": c["id"], "runs": runs})
        print(where, c["id"], round(time.time() - start), {k: "".join(a[2] for a in v["answers"]) for k, v in runs.items()}, flush=True)


# ------------------------------------------------------ rules or examples --

BARE = "You sort the messages that customers send to a shop for household goods. The teams are SAFETY, BILLING, RETURNS, DELIVERY and GENERAL. Reply with the name of one team and nothing else."
RULES = [
    "\n\nRules. Go through them in this order; the first that fits wins.\n1. SAFETY: smoke, sparks, a burning smell, a shock, a cut or a burn, whatever else the message says.\n2. BILLING: anything about money: a charge, an invoice, a price, a refund.\n3. RETURNS: something arrived broken, wrong or with a part missing.\n4. DELIVERY: where a parcel is, when and how it comes, to which address.\n5. GENERAL: everything else.",
    "\n\nIf there is smoke, a spark, a burning smell, a shock, a cut or a burn, choose SAFETY, whatever else it says. If not, and it is about money, such as a charge, an invoice, a price or a refund, choose BILLING. If not, and something arrived broken, wrong or incomplete, choose RETURNS. If not, and it asks where a parcel is, when and how it comes or to which address, choose DELIVERY. In all other cases choose GENERAL.",
    "\n\nWhat the teams do:\n- SAFETY takes every message with smoke, sparks, a burning smell, a shock, a cut or a burn. It comes before all others.\n- BILLING takes all that is about money: charges, invoices, prices, refunds, even for broken or late things.\n- RETURNS takes what arrived broken, wrong or incomplete.\n- DELIVERY takes parcels on their way: where, when, how, to which address.\n- GENERAL takes the rest.",
]


def inbox_items():
    pool, test = {1: [], 2: [], 3: []}, []
    for line in (HERE / "context-inbox.txt").read_text().splitlines():
        head, _, text = line.partition(" | ")
        if re.match(r"E\d ", head):
            pool[int(head[1])].append((text, head.split()[1]))
        elif head.startswith("T "):
            test.append({"kind": head.split()[1], "team": head.split()[2], "text": text})
    return pool, test


def inbox_systems():
    pool, _ = inbox_items()
    shown = {i: "\n\nExamples:\n" + "\n".join(f"Message: {t}\nTeam: {team}" for t, team in random.Random(SEED + i).sample(p, len(p))) for i, p in pool.items()}
    out = {"bare": BARE}
    for i in (1, 2, 3):
        out[f"rules{i}"] = BARE + RULES[i - 1]
        out[f"examples{i}"] = BARE + shown[i]
        out[f"both{i}"] = BARE + RULES[i - 1] + shown[i]
    return out


def inbox(r, where, penalty=1.0):
    _, test = inbox_items()
    start = time.time()
    for arm, system in inbox_systems().items():
        if (CACHE / where / f"{arm}.json").exists():
            continue
        if time.time() - start > 60 * MINUTES[where]:
            print("time is up", where, arm)
            return
        got = r.one_by_one([r.ids([{"role": "system", "content": system}, {"role": "user", "content": f"Message: {x['text']}\nTeam:"}]) for x in test], 8, penalty)
        said = [(re.findall(r"SAFETY|BILLING|RETURNS|DELIVERY|GENERAL", g[0].upper()) or [""])[0] for g in got]
        save(f"{where}/{arm}.json", {"arm": arm, "tokens": r.count(system), "answers": [g[0] for g in got], "said": said})
        print(where, arm, r.count(system), sum(s == x["team"] for s, x in zip(said, test)), round(time.time() - start), flush=True)


# ------------------------------------------------------- clutter and order --


def liu():
    spec = importlib.util.spec_from_file_location("window", HERE / "context-window.py")
    w = importlib.util.module_from_spec(spec)
    sys.dont_write_bytecode = True
    spec.loader.exec_module(w)
    chosen = json.loads((w.CACHE / "screen.json").read_text())["chosen"]
    every = list(w.candidates())
    by = {x["row"]: x for x in every}
    return w, [by[i] for i in chosen[:QUESTIONS]], [x for x in every if x["row"] not in set(chosen)]


TOOL = [{"type": "function", "function": {"name": "search", "description": "Search the library. Each page brings three passages.", "parameters": {"type": "object", "properties": {"query": {"type": "string"}, "page": {"type": "integer"}}, "required": ["query"]}}}]
CLEARED = "[Old search result cleared to save space]"


def show(docs):
    return "\n".join(f"(Title: {d['title']}) {d['text']}" for d in docs)


def clutter_prompts(r, x, others):
    now = [x["rest"][0], x["gold"], x["rest"][1]]
    stale = {"cleared": [None] * 3, "else": [others[0:3], others[3:6], others[6:9]], "near": [x["rest"][2:5], x["rest"][5:8], x["rest"][8:11]]}
    out = {}
    for k, pages in stale.items():
        m = [{"role": "system", "content": "You answer questions with the help of a search tool."}, {"role": "user", "content": x["q"]}]
        for i, docs in enumerate([*pages, now], 1):
            m.append({"role": "assistant", "content": "", "tool_calls": [{"type": "function", "function": {"name": "search", "arguments": {"query": x["q"], "page": i}}}]})
            m.append({"role": "tool", "content": show(docs) if docs else CLEARED})
        m.append({"role": "user", "content": f"Answer in a few words, using only the search results. Question: {x['q']}"})
        out[k] = r.ids(m, tools=TOOL)
    return out


FORM = "Instructions: Use only the documents. Reply with one line and nothing else: the answer in at most five words, then a bar, then the number of the document it comes from. Example of the form: blue whale | 3\n"


def order_prompts(r, x, form=FORM):
    docs = x["rest"][:3] + [x["gold"]] + x["rest"][3:7]
    d = "Documents:\n" + "\n".join(f"Document [{i}] (Title: {p['title']}) {p['text']}" for i, p in enumerate(docs, 1)) + "\n"
    q = f"Question: {x['q']}\n"
    return {k: r.ids([{"role": "user", "content": "\n".join(p).strip()}]) for k, p in {"idq": (form, d, q), "diq": (d, form, q), "iqd": (form, q, d)}.items()}


def passages(r, where, penalty=1.0, form=FORM):
    w, items, rest = liu()
    start = time.time()
    rnd = random.Random(SEED)
    for x in items:
        others = [y["rest"][0] for y in rnd.sample(rest, 9)]
        p = CACHE / where / f"{x['row']}.json"
        if p.exists():
            continue
        if time.time() - start > 60 * MINUTES[where]:
            print("time is up", where, x["row"])
            return
        prompts = clutter_prompts(r, x, others) if where.startswith("clutter") else order_prompts(r, x, form)
        runs = {}
        for k, ids in prompts.items():
            text, n, why = r.one_by_one([ids], 48, penalty)[0]
            line = text.strip().split("\n")[0]
            runs[k] = {"tokens": len(ids), "text": text, "why": why, "right": w.right(text, x["answers"])}
            if where.startswith("order"):
                f = re.fullmatch(r"\s*(.+?)\s*\|\s*\[?(\d+)\]?\s*", text.strip())
                runs[k] |= {"form": bool(f) and len(f[1].split()) <= 5, "number": int(f[2]) if f else None}
        save(f"{where}/{x['row']}.json", {"id": x["row"], "q": x["q"], "answers": x["answers"], "runs": runs, "leak": [any(w.tidy(a) in w.tidy(o["text"]) for a in x["answers"]) for o in others]})
        print(where, x["row"], round(time.time() - start), {k: (v["tokens"], int(v["right"]), int(v.get("form", 0))) for k, v in runs.items()}, flush=True)


JOBS = {
    "choose": (MAIN, choose),
    "shrink": (MAIN, lambda r: shrink(r, "shrink")),
    "penalty": (MAIN, lambda r: shrink(r, "penalty", penalty=1.1, together=True, methods=("plain", "named"))),
    "big": (BIG, lambda r: shrink(r, "big", together=True, methods=("plain", "named"), first=12, skip=("plain",))),
    "tight": (MAIN, lambda r: shrink(r, "tight", budget=TIGHT, n=TIGHT_WORDS, together=True)),
    "askagain": (MAIN, lambda r: ask_again(r, "askagain")),
    "inbox": (MAIN, lambda r: inbox(r, "inbox")),
    "inboxbig": (BIG, lambda r: inbox(r, "inboxbig")),
    "clutter": (MAIN, lambda r: passages(r, "clutter")),
    "cluttersmall": (SMALL, lambda r: passages(r, "cluttersmall")),
    "order": (MAIN, lambda r: passages(r, "order")),
    "ordersmall": (SMALL, lambda r: passages(r, "ordersmall")),
    "clutterpenalty": (MAIN, lambda r: passages(r, "clutterpenalty", penalty=1.1)),
    "orderpenalty": (MAIN, lambda r: passages(r, "orderpenalty", penalty=1.1)),
    "inboxpenalty": (MAIN, lambda r: inbox(r, "inboxpenalty", penalty=1.1)),
    "penaltynotes": (MAIN, lambda r: shrink(r, "penaltynotes", penalty=1.1, together=True, methods=("notes",), first=12, skip=("whole", "last", "words"))),
    "orderplain": (MAIN, lambda r: passages(r, "orderplain", form=FORM.replace(" Example of the form: blue whale | 3", ""))),
}

if __name__ == "__main__":
    name, job = JOBS[sys.argv[1]]
    began = time.time()
    job(Reader(name))
    log = CACHE / "minutes.json"
    spent = json.loads(log.read_text()) if log.exists() else {}
    spent[sys.argv[1]] = round(spent.get(sys.argv[1], 0) + (time.time() - began) / 60, 1)
    save("minutes.json", spent)
