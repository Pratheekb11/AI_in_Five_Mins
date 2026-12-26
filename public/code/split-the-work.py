"""
A lead and two helpers against a plain two-search workflow, on your own questions.

From "AI in Five", chapter 27. Python 3.9 or newer, nothing to install.

  python3 split-the-work.py
      No server: prints the prompts each role would get for one made-up question.

  python3 split-the-work.py tests.json --url http://localhost:8000/v1 --model NAME
      tests.json holds {"paragraphs": ["...", ...], "questions": [{"q": "...", "answer": "..."}, ...]}.
      Runs both ways and counts right answers, model calls and prompt tokens. The server must speak
      the OpenAI chat format. Your paragraphs and questions are sent to that address.
"""

import argparse
import json
import math
import re
import urllib.error
import urllib.request
from collections import Counter

ANSWER = "Answer with a few words only."
FIRST = "To answer the question, what must be found out first? Reply with one short question."
SECOND = "Now, using that, what single question would give the final answer? Reply with one short question."
FOLLOW = "To answer it, what should be looked up next? Reply with a short search query only."

DEMO = {
    "paragraphs": [
        "Harbour Lights is a 1998 novel by Mara Quell, set in a fishing town.",
        "Mara Quell (born 1961) is a novelist who grew up in Port Ellis and studied in Leeds.",
        "Port Ellis is a small town on the north coast, known for its lighthouse.",
        "Leeds is a city in West Yorkshire with two universities.",
    ],
    "questions": [{"q": "In which town did the author of Harbour Lights grow up?", "answer": "Port Ellis"}],
}


class Search:
    """BM25 over the paragraphs, as in chapter 21."""

    def __init__(self, docs):
        self.docs = [Counter(re.findall(r"\w+", d.lower())) for d in docs]
        self.avg = sum(sum(c.values()) for c in self.docs) / max(1, len(self.docs))
        df = Counter(w for c in self.docs for w in c)
        self.idf = {w: math.log(1 + (len(docs) - f + 0.5) / (f + 0.5)) for w, f in df.items()}

    def top(self, query, k):
        q = set(re.findall(r"\w+", query.lower()))
        def score(i):
            c, n = self.docs[i], sum(self.docs[i].values())
            return sum(self.idf[w] * c[w] * 2.2 / (c[w] + 1.2 * (0.25 + 0.75 * n / self.avg)) for w in q if w in c)
        scores = [(score(i), i) for i in range(len(self.docs))]
        return [i for sc, i in sorted(scores, key=lambda x: -x[0]) if sc > 0][:k]  # only paragraphs that share a word


def show(paras, idx):
    return "\n\n".join(paras[i] for i in idx)


def norm(s):
    s = "".join(ch if ch.isalnum() or ch.isspace() else " " for ch in str(s).lower())
    return " ".join(re.sub(r"\b(a|an|the)\b", " ", s).split())


class Model:
    def __init__(self, url, model):
        self.url, self.model, self.calls, self.tokens = url.rstrip("/") + "/chat/completions", model, 0, 0

    def __call__(self, text, max_tokens=32, line=False):
        body = {"model": self.model, "messages": [{"role": "user", "content": text}], "temperature": 0, "max_tokens": max_tokens}
        req = urllib.request.Request(self.url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=600) as r:
                out = json.load(r)
            reply = out["choices"][0]["message"].get("content") or ""
        except urllib.error.HTTPError as e:
            raise SystemExit(f"The server said {e.code}: {e.read(300).decode('utf-8', 'replace')}")
        except (urllib.error.URLError, OSError, KeyError, IndexError, TypeError, json.JSONDecodeError) as e:
            raise SystemExit(f"The server did not answer as expected: {e!r}")
        self.calls += 1
        self.tokens += (out.get("usage") or {}).get("prompt_tokens", 0)
        return reply.strip().strip('"').split("\n")[0].strip() if line else reply.strip()


def workflow(ask, paras, s, q):
    first = s.top(q, 2)
    follow = ask(f"Paragraphs:\n{show(paras, first)}\n\nQuestion: {q}\n\n{FOLLOW}", 24, line=True)
    second = [i for i in s.top(follow, 4) if i not in first][:2]
    return ask(f"Paragraphs:\n{show(paras, first + second)}\n\nQuestion: {q}\n\n{ANSWER}")


def team(ask, paras, s, q):
    def helper(sub):
        return ask(f"Paragraphs:\n{show(paras, s.top(sub, 3))}\n\nQuestion: {sub}\n\n{ANSWER}")
    q1 = ask(f"Question: {q}\n\n{FIRST}", line=True)
    a1 = helper(q1)
    q2 = ask(f"Question: {q}\n\nFirst: {q1}\nFound: {a1}\n\n{SECOND}", line=True)
    a2 = helper(q2)
    return ask(f"What your helpers found:\n{q1} {a1}\n{q2} {a2}\n\nQuestion: {q}\n\n{ANSWER}")


def right(reply, gold):
    g = norm(gold)
    return bool(g) and f" {g} " in f" {norm(reply)} "  # whole words, as in the chapter


def run(args):
    try:
        data = json.load(open(args.tests, encoding="utf-8"))
        paras, qs = data.get("paragraphs") or [], data.get("questions") or []
        assert paras and qs and all(isinstance(x.get("q"), str) and isinstance(x.get("answer"), str) for x in qs)
    except (OSError, json.JSONDecodeError, AssertionError, AttributeError) as e:
        raise SystemExit(f'tests.json needs "paragraphs" and "questions", each with "q" and "answer" ({e.__class__.__name__}).')
    s = Search(paras)
    score, only = {}, {"workflow": 0, "team": 0}
    marks = {}
    for name, fn in (("workflow", workflow), ("team", team)):
        m = Model(args.url, args.model)
        marks[name] = [right(fn(m, paras, s, x["q"]), x["answer"]) for x in qs]
        score[name] = (sum(marks[name]), m.calls / len(qs), m.tokens / len(qs))
        print(f"{name:9} {score[name][0]} of {len(qs)} right, {score[name][1]:.1f} model calls and {score[name][2]:.0f} prompt tokens a question", flush=True)
    for a, b in zip(marks["workflow"], marks["team"]):
        only["workflow"] += a and not b
        only["team"] += b and not a
    k, n = min(only.values()), sum(only.values())
    p = min(1.0, 2 * sum(math.comb(n, j) for j in range(k + 1)) / 2 ** n) if n else 1.0
    print(f"Right only with the workflow: {only['workflow']}; only with the team: {only['team']}. Exact McNemar p = {p:.3f}" + (" (below 0.05)" if p < 0.05 else " (could be luck)"))
    print("Tokens here are prompt tokens only. The chapter also asks that a range for the gap leave out zero before calling it clear.")


def demo():
    paras, x = DEMO["paragraphs"], DEMO["questions"][0]
    s = Search(paras)
    q1 = "Who wrote Harbour Lights?"  # what a lead might write; a real run asks the model
    print(f"The question: {x['q']}\n")
    print(f"--- the lead, step 1 ---\nQuestion: {x['q']}\n\n{FIRST}\n")
    print(f"--- helper 1, if the lead wrote '{q1}' ---\nParagraphs:\n{show(paras, s.top(q1, 3))}\n\nQuestion: {q1}\n\n{ANSWER}\n")
    print("--- the lead, step 2: the question, helper 1's question and answer, then ---\n" + SECOND + "\n")
    print("--- helper 2: the same as helper 1, with the lead's second question ---\n")
    print(f"--- the lead, last ---\nWhat your helpers found:\n<question 1> <answer 1>\n<question 2> <answer 2>\n\nQuestion: {x['q']}\n\n{ANSWER}\n")
    print("Five model calls a question, against two for the workflow. Run your own with --url and --model to see whether it pays.")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("tests", nargs="?")
    p.add_argument("--url")
    p.add_argument("--model")
    a = p.parse_args()
    if a.tests and a.url and a.model:
        run(a)
    elif a.tests:
        p.error("give --url and --model to run your own tests")
    else:
        demo()
