"""
Show a model its tools two ways and count what each costs: every full description up
front, or a menu of names first and the chosen tool's description after.

From "AI in Five", chapter 26. Python 3.9 or newer, nothing to install.

  python3 short-list.py
      No server: prints both prompts for six made-up tools, with their sizes.

  python3 short-list.py tests.json --url http://localhost:8000/v1 --model NAME
      Runs both ways on your own requests and counts how often each calls the right tool.
      tests.json holds {"tools": [...], "requests": [{"q": "...", "tool": "right_name"}, ...]},
      each tool as the usual chat format has it: {"type": "function", "function": {"name",
      "description", "parameters"}}. The server must speak the OpenAI chat format, with tools.
      Your requests are sent to that address, so mind what is in them.
"""

import argparse
import json
import re
import math
import urllib.error
import urllib.request

DEMO = [
    ("get_weather", "Get the current weather for a city.", {"city": "string", "units": "string"}),
    ("convert_currency", "Convert an amount from one currency to another at today's rate.", {"amount": "number", "from": "string", "to": "string"}),
    ("book_room", "Book a meeting room for a time slot.", {"room": "string", "start": "string", "minutes": "integer"}),
    ("find_contact", "Look up a colleague's email and phone by name.", {"name": "string"}),
    ("translate", "Translate a short text into another language.", {"text": "string", "language": "string"}),
    ("track_parcel", "Find where a parcel is from its tracking number.", {"number": "string"}),
]


HELP = {"city": "City name, for example Lisbon.", "units": "Optional: 'metric' (default) or 'imperial'.", "amount": "How much money to convert.", "from": "Three-letter currency code to convert from, such as EUR.",
        "to": "Three-letter currency code to convert to.", "room": "The room's name as on the booking board.", "start": "Start time, as YYYY-MM-DD HH:MM.", "minutes": "How long, in minutes.",
        "name": "The colleague's full name.", "text": "The text to translate.", "language": "The language to translate into.", "number": "The tracking number on the receipt."}


def tool(name, desc, params):
    return {"type": "function", "function": {"name": name, "description": desc, "parameters": {"type": "object", "properties": {k: {"type": t, "description": HELP[k]} for k, t in params.items()}, "required": [k for k in params if k != "units"]}}}


def tokens(text):
    return round(len(text) / 4)  # a rough rule for English and JSON; your server's usage counts are exact


def first_sentence(text):
    t = " ".join(str(text or "").split())
    m = re.match(r"(.+?[.!?])(\s|$)", t)
    return (m.group(1) if m else t)[:160]


def menu(tools):
    return "\n".join(f"- {t['function']['name']}: {first_sentence(t['function'].get('description'))}" for t in tools)


def ask_name(q, tools):
    return f"{q}\n\nThese functions are available:\n{menu(tools)}\n\nWhich one function would you use for this request? Reply with its name only."


class ServerError(Exception):
    pass


def chat(url, model, messages, tools=None):
    body = {"model": model, "messages": messages, "temperature": 0, "max_tokens": 300}
    if tools:
        body["tools"] = tools
    req = urllib.request.Request(url.rstrip("/") + "/chat/completions", data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            out = json.load(r)
        msg = out["choices"][0]["message"]
    except urllib.error.HTTPError as e:
        raise ServerError(f"the server said {e.code}: {e.read(300).decode('utf-8', 'replace')}")
    except (urllib.error.URLError, OSError, KeyError, IndexError, TypeError, json.JSONDecodeError) as e:
        raise ServerError(f"the server did not answer as expected: {e!r}")
    if "usage" not in out:
        print("  (the server sent no token counts; prompt tokens show as 0)", flush=True)
    calls = msg.get("tool_calls") or []
    return (msg.get("content") or ""), (calls[0]["function"]["name"] if calls else None), out.get("usage", {}).get("prompt_tokens", 0)


def picked(text, tools):
    names = [t["function"]["name"] for t in tools]
    for line in text.splitlines():
        w = re.sub(r"\(.*$", "", line.strip().strip("-*`'\". ")).strip()
        if w in names:
            return w
    return next((n for n in sorted(names, key=len, reverse=True) if re.search(rf"(?<![\w.]){re.escape(n)}(?!\w)", text)), None)


def run(args):
    data = json.load(open(args.tests, encoding="utf-8"))
    tools, reqs = data["tools"], data["requests"]
    if not reqs or not tools:
        raise SystemExit('tests.json needs "tools" and at least one request in "requests".')
    score = {"all": [0, 0], "menu": [0, 0]}
    only = {"all": 0, "menu": 0}
    n = 0
    for i, r in enumerate(reqs, 1):
        try:
            _, name_all, tok = chat(args.url, args.model, [{"role": "user", "content": r["q"]}], tools)
            text, _, tok1 = chat(args.url, args.model, [{"role": "user", "content": ask_name(r["q"], tools)}])
            choice = picked(text, tools)
            name_menu, tok2 = None, 0
            if choice:
                _, name_menu, tok2 = chat(args.url, args.model, [{"role": "user", "content": r["q"]}], [t for t in tools if t["function"]["name"] == choice])
        except ServerError as e:
            print(f"Stopped at request {i}: {e}. Counts below are for the {n} before it.")
            break
        a, m = name_all == r["tool"], name_menu == r["tool"]
        score["all"][0] += a
        score["all"][1] += tok
        score["menu"][0] += m
        score["menu"][1] += tok1 + tok2
        only["all"] += a and not m
        only["menu"] += m and not a
        n += 1
        print(f"{i}/{len(reqs)}  every tool in full: {score['all'][0]} right   menu first: {score['menu'][0]} right", flush=True)
    if not n:
        return
    for k, label in (("all", "every tool in full, up front"), ("menu", "menu first, then one in full")):
        print(f"{label:30} {score[k][0]} of {n} right tools, {score[k][1] / n:.0f} prompt tokens a request")
    k, total = min(only.values()), sum(only.values())
    p = min(1.0, 2 * sum(math.comb(total, j) for j in range(k + 1)) / 2 ** total) if total else 1.0
    print(f"Right only up front: {only['all']}; right only the menu way: {only['menu']}. Exact McNemar p = {p:.3f}" + (" (below 0.05: a clear gap)" if p < 0.05 else " (could be luck)"))
    print("Right here means the right tool's name; check the arguments too before you trust it. The menu way makes two calls a request.")


def demo():
    tools = [tool(*t) for t in DEMO]
    q = "Is it going to be windy in Lisbon right now?"
    full = q + "\n" + json.dumps(tools)
    step1 = ask_name(q, tools)
    step2 = q + "\n" + json.dumps([t for t in tools if t["function"]["name"] == "get_weather"])
    print(f"The request: {q}\n")
    print(f"--- every tool in full, up front: about {tokens(full)} tokens of prompt (request and tools) ---\n{json.dumps(tools, indent=1)[:600]}\n  ...\n")
    print(f"--- menu first, step 1: about {tokens(step1)} tokens ---\n{step1}\n")
    print(f"--- step 2, the one it named in full: about {tokens(step2)} tokens ---\n{json.dumps(json.loads(step2[len(q) + 1:]), indent=1)}\n")
    print(f"Both menu steps: about {tokens(step1) + tokens(step2)} tokens against {tokens(full)}. The model's own chat format adds more to each prompt.")
    print("Most of a tool's definition is its parameters, so the gap grows with every tool you add.")
    print("Run it on your own tools and requests with --url and --model to see whether the right tool still gets picked.")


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
