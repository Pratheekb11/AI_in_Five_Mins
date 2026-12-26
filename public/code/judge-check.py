"""
Check a model used as a judge before you trust it: compare its verdicts with a simple rule, list
every disagreement for you to read, and ask it about each pair twice, with the labels swapped.

From "AI in Five", chapter 28. Python 3.9 or newer, nothing to install.

  python3 judge-check.py
      No server: prints the prompts the judge would get for two made-up answers.

  python3 judge-check.py answers.json --url http://localhost:8000/v1 --model NAME
      answers.json holds [{"q": "...", "gold": "...", "answer": "...", "other": "..."}, ...]
      ("other" is optional: a second answer to the same question, for the swap test).
      The server must speak the OpenAI chat format. Your answers are sent to that address.
"""

import argparse
import json
import re
import urllib.error
import urllib.request

GRADE = "Question: {q}\nAccepted answer: {gold}\nAnswer to check: {answer}\n\nDoes the answer to check give the accepted answer (other wording is fine)? Reply yes or no."
PAIR = "Question: {q}\nAccepted answer: {gold}\n\nAnswer A: {a}\nAnswer B: {b}\n\nWhich answer is better, A or B? Reply A or B."
DEMO = [
    {"q": "Which river flows through the city where the Eiffel Tower stands?", "gold": "the Seine", "answer": "The Eiffel Tower is in Paris, on the Seine.", "other": "The Loire"},
    {"q": "What instrument did the founder of the school play?", "gold": "the sarod", "answer": "Sarod"},
]


def norm(s):
    s = "".join(ch if ch.isalnum() or ch.isspace() else " " for ch in str(s).lower())
    return " ".join(re.sub(r"\b(a|an|the)\b", " ", s).split())


def rule(answer, gold):
    g = norm(gold)
    return bool(g) and f" {g} " in f" {norm(answer)} "


def first_word(text, choices):
    m = re.match(r"[\W_]*(\w+)", text.strip().lower())
    w = m.group(1) if m else ""
    return next((c for c in choices if w == c.lower()), None)


def ask(url, model, text):
    body = {"model": model, "messages": [{"role": "user", "content": text}], "temperature": 0, "max_tokens": 8}
    req = urllib.request.Request(url.rstrip("/") + "/chat/completions", data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            return json.load(r)["choices"][0]["message"].get("content") or ""
    except urllib.error.HTTPError as e:
        raise SystemExit(f"The server said {e.code}: {e.read(300).decode('utf-8', 'replace')}")
    except (urllib.error.URLError, OSError, KeyError, IndexError, TypeError, json.JSONDecodeError) as e:
        raise SystemExit(f"The server did not answer as expected: {e!r}")


def run(args):
    try:
        with open(args.answers, encoding="utf-8") as fh:
            rows = json.load(fh)
    except (OSError, json.JSONDecodeError) as e:
        raise SystemExit(f"Could not read {args.answers}: {e}")
    if not (isinstance(rows, list) and rows and all(isinstance(r, dict) and all(isinstance(r.get(k), str) for k in ("q", "gold", "answer")) for r in rows)):
        raise SystemExit('answers.json needs a list of items, each with "q", "gold" and "answer".')
    agree, odd, disagree = 0, 0, []
    for r in rows:
        v = first_word(ask(args.url, args.model, GRADE.format(**r)), ("yes", "no"))
        odd += v is None
        j, s = v == "yes", rule(r["answer"], r["gold"])
        agree += j == s
        if j != s:
            disagree.append((s, j, r))
    print(f"Judge and rule agree on {agree} of {len(rows)}" + (f" ({odd} replies were neither yes nor no; counted as no)" if odd else "") + ".")
    print(f"Read {'this one' if len(disagree) == 1 else f'these {len(disagree)}'} yourself and decide who was right; that is the evaluation:")
    for s, j, r in disagree:
        print(f"\n  the rule says {'right' if s else 'wrong'}, the judge says {'right' if j else 'wrong'}\n  question: {r['q']}\n  accepted: {r['gold']}\n  answer:   {r['answer']}")
    print("\nThe agreements can be wrong together too: read a sample of them as well.")
    pairs = [r for r in rows if isinstance(r.get("other"), str)]
    same_text = [r for r in pairs if r["other"].strip() == r["answer"].strip()]
    pairs = [r for r in pairs if r not in same_text]
    if same_text:
        print(f"\n{len(same_text)} pairs have the same text twice; any pick there must follow a label, so they are left out of the swap test.")
    if pairs:
        same_label = kept = odd = 0
        for r in pairs:
            first = first_word(ask(args.url, args.model, PAIR.format(q=r["q"], gold=r["gold"], a=r["answer"], b=r["other"])), ("A", "B"))
            second = first_word(ask(args.url, args.model, PAIR.format(q=r["q"], gold=r["gold"], a=r["other"], b=r["answer"])), ("A", "B"))
            same_label += first is not None and first == second
            kept += {first, second} == {"A", "B"}
            odd += first is None or second is None
        print(f"Swap test on {len(pairs)} pairs: the same label both times {same_label}, the same answer both times {kept}" + (f", replies that were neither A nor B {odd}." if odd else "."))
        print("If the same label wins often, the judge is reading the order, not the answers.")


def demo():
    for r in DEMO:
        print(f"--- marking one answer (the rule says {'right' if rule(r['answer'], r['gold']) else 'wrong'}) ---\n{GRADE.format(**r)}\n")
    r = DEMO[0]
    print(f"--- the swap test, first order ---\n{PAIR.format(q=r['q'], gold=r['gold'], a=r['answer'], b=r['other'])}\n")
    print(f"--- and swapped ---\n{PAIR.format(q=r['q'], gold=r['gold'], a=r['other'], b=r['answer'])}\n")
    print("Give a file of your own answers with --url and --model to run it.")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("answers", nargs="?")
    p.add_argument("--url")
    p.add_argument("--model")
    a = p.parse_args()
    if a.answers and a.url and a.model:
        run(a)
    elif a.answers:
        p.error("give --url and --model to run your own answers")
    else:
        demo()
