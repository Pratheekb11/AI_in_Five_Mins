# Memory test: ask a model questions about earlier chats four ways (no memory, the whole history, notes, a keyword search)
# and count right answers and prompt sizes.
# From AI in Five, chapter 25 of the AI engineer track.
#
#   Python 3.9 or newer, nothing else to install.
#   python memory-test.py                                  # a made-up example: what each way puts in the prompt
#   python memory-test.py chats.json --url http://localhost:11434/v1/chat/completions --model NAME
#
# chats.json: {"chats": [{"date": "2026-05-21", "turns": [{"role": "user", "content": "..."}, {"role": "assistant", "content": "..."}]}, ...],
#              "questions": [{"q": "Where did Rachel move to?", "answer": "the suburbs", "date": "2026-06-24"}, ...]}
# Dates as YYYY-MM-DD, so that they sort. A question sees only the chats dated on or before its own date.
# Right = the reply contains the answer (lower case, no punctuation, number words as digits). Read some replies yourself too.
# As in the chapter: notes get at most 160 new tokens, answers 32.
# A key for the server, if it needs one, goes in LLM_API_KEY; it is sent only over https or to this computer.
# Your chats are sent to that address, so mind what is in them.

import argparse, json, math, os, re, sys, urllib.error, urllib.parse, urllib.request
from collections import Counter

ap = argparse.ArgumentParser(description="Test ways of remembering earlier chats.")
ap.add_argument("chats", nargs="?"); ap.add_argument("--url"); ap.add_argument("--model")
ap.add_argument("--wait", type=int, default=600)
args = ap.parse_args()
if args.chats and not (args.url and args.model):
    ap.error("give --url and --model to test your chats")
KEY = os.environ.get("LLM_API_KEY")
if KEY and args.url and not args.url.lower().startswith("https://") and (urllib.parse.urlparse(args.url).hostname or "") not in ("localhost", "127.0.0.1", "::1"):
    ap.error("LLM_API_KEY is set, and --url is plain http to another computer: use https, or unset the key")
NOTES = "Write short notes of the facts about the user in this conversation that would be worth remembering later, one a line."
NUM = {w: str(i) for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split())}

EXAMPLE = {"chats": [
    {"date": "2026-05-21", "turns": [{"role": "user", "content": "I'm thinking of visiting my friend Rachel, who just moved to a flat in the city. What's the weather like there in June?"},
                                     {"role": "assistant", "content": "June is usually mild there, with some rain. Pack a light jacket."}]},
    {"date": "2026-05-26", "turns": [{"role": "user", "content": "Change of plan: Rachel moved back to the suburbs, so I want somewhere quiet near a big city. Any ideas?"},
                                     {"role": "assistant", "content": "A seaside town an hour from the city could suit you."}]},
    {"date": "2026-06-02", "turns": [{"role": "user", "content": "Can you suggest a vegetarian dinner for six?"},
                                     {"role": "assistant", "content": "A big vegetable lasagne and a green salad."},
                                     {"role": "user", "content": "Two of them don't eat cheese. What else?"},
                                     {"role": "assistant", "content": "A chickpea and spinach curry with rice."},
                                     {"role": "user", "content": "Perfect, and a dessert?"},
                                     {"role": "assistant", "content": "Poached pears."}]}],
    "questions": [{"q": "Where does Rachel live now?", "answer": "the suburbs", "date": "2026-06-24"}]}


def norm(s):
    s = "".join(ch if ch.isalnum() or ch.isspace() else " " for ch in str(s).lower())
    return " ".join(NUM.get(w, w) for w in re.sub(r"\b(a|an|the)\b", " ", s).split())


def chat(turns):
    return "\n".join(f"{'User' if t['role'] == 'user' else 'Assistant'}: {t['content']}" for t in turns)


def top(said, query, k=4):
    docs = [Counter(re.findall(r"\w+", t.lower())) for _, t in said]
    if not docs:
        return []
    avg = sum(sum(d.values()) for d in docs) / len(docs)
    df = Counter(w for d in docs for w in d)
    q = set(re.findall(r"\w+", query.lower()))
    def score(d):
        n = sum(d.values())
        return sum(math.log(1 + (len(docs) - df[w] + 0.5) / (df[w] + 0.5)) * d[w] * 2.2 / (d[w] + 1.2 * (0.25 + 0.75 * n / avg)) for w in q if w in d)
    return sorted(sorted(range(len(docs)), key=lambda i: -score(docs[i]))[:k])


def prompts(data, item, notes=None):
    end = f"Today is {item['date']}. {item['q']}\n\nAnswer with a few words only."
    chats = [c for c in data["chats"] if c["date"] <= item["date"]]  # nothing from after the question
    notes = None if notes is None else [(d, n) for d, n in notes if d <= item["date"]]
    said = [(c["date"], t["content"]) for c in chats for t in c["turns"] if t["role"] == "user"]
    out = {"none": end,
           "full": "Earlier conversations with the user:\n\n" + "\n\n".join(f"Conversation on {c['date']}:\n{chat(c['turns'])}" for c in chats) + f"\n\n{end}",
           "search": "Things the user said in earlier conversations:\n\n" + "\n\n".join(f"On {said[i][0]} the user said: {said[i][1]}" for i in top(said, item["q"])) + f"\n\n{end}"}
    if notes is not None:
        out["notes"] = "Your notes from earlier conversations with the user:\n\n" + "\n\n".join(f"Notes from {d}:\n{n}" for d, n in notes) + f"\n\n{end}"
    return out


def ask(text, max_tokens=32):
    body = {"model": args.model, "messages": [{"role": "user", "content": text}], "temperature": 0, "max_tokens": max_tokens}
    req = urllib.request.Request(args.url, json.dumps(body).encode(), {"Content-Type": "application/json", **({"Authorization": f"Bearer {KEY}"} if KEY else {})})
    try:
        with urllib.request.urlopen(req, timeout=args.wait) as r:
            return json.load(r)["choices"][0]["message"].get("content") or ""
    except urllib.error.HTTPError as e:
        sys.exit(f"The server said {e.code}: {e.read(500).decode('utf-8', 'replace')}")
    except (urllib.error.URLError, OSError, KeyError, IndexError, TypeError, AttributeError, json.JSONDecodeError) as e:
        sys.exit(f"The server did not answer as expected: {e!r}")


def main():
    if not args.chats:
        item = EXAMPLE["questions"][0]
        print("No file given, so here is a made-up user with three chats and one question weeks later.")
        print(f"  {item['q']}  (right: {item['answer']})\n")
        for name, text in prompts(EXAMPLE, item).items():
            print(f"--- {name}: {len(text.split())} words in the prompt ---\n{text}\n")
        print("The search kept the user's 4 best-matching messages of 5. Notes, the fourth way, need a model to write them;")
        print("give --url and --model with a file of your own chats to test all four.")
        return
    with open(args.chats, encoding="utf-8-sig") as fh:
        data = json.load(fh)
    try:
        assert isinstance(data, dict) and data["questions"] and all(isinstance(q["q"], str) and isinstance(q["answer"], str) and isinstance(q["date"], str) for q in data["questions"])
        assert all(isinstance(c["date"], str) and all(t["role"] and isinstance(t["content"], str) for t in c["turns"]) for c in data["chats"])
    except (AssertionError, KeyError, TypeError):
        sys.exit('The file needs "chats" (each with "date" and "turns" of "role" and "content") and at least one question with "q", "answer" and "date".')
    data["chats"].sort(key=lambda c: c["date"])
    notes = [(c["date"], ask(f"{chat(c['turns'])}\n\n{NOTES}", 160)) for c in data["chats"]]
    right, words = Counter(), Counter()
    for item in data["questions"]:
        for name, text in prompts(data, item, notes).items():
            reply = ask(text)
            ok = bool(norm(item["answer"])) and f" {norm(item['answer'])} " in f" {norm(reply)} "
            right[name] += ok
            words[name] += len(text.split())
            print(f"{name:>6} {'right' if ok else 'wrong'}  {item['q'][:50]}  ->  {reply[:60]!r}")
    n = len(data["questions"])
    print()
    for name in ("none", "full", "notes", "search"):
        print(f"{name:>6}: {right[name]} of {n} right, {words[name] / n:,.0f} words of prompt a question")
    print(f"Writing the notes read {sum(len(chat(c['turns']).split()) for c in data['chats']):,} words once, not counted above.")
    if n < 50:
        print(f"\n{n} questions is few: a gap of a few can be luck (chapter 21 shows how to tell).")


if __name__ == "__main__":
    main()
