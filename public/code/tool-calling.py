# Tool calling: check the calls a model writes before your code runs them, and test a model on your own cases.
# From AI in Five, chapter 22 of the AI engineer track.
#
#   Python 3.9 or newer, nothing else to install.
#   python tool-calling.py                                     # a built-in example: five calls, checked, with the message each would get back
#   python tool-calling.py cases.jsonl --url http://localhost:11434/v1/chat/completions --model NAME
#                                                              # your cases against any server that speaks the usual chat format
#   python tool-calling.py cases.jsonl --url ... --model NAME --retry   # and give a broken call one more turn, the error as the function's result
#   python tool-calling.py cases.jsonl --url ... --model NAME --none-fits   # add the line that lets the model call nothing
#
# cases.jsonl, one case a line:
#   {"question": "...", "tools": [ {"name": ..., "description": ..., "parameters": {JSON Schema}} ...],
#    "expect": {"name": "...", "arguments": {"param": value, "other": {"one of": [value, value]}, ...}}}   # or "expect": null when no tool fits
# A key for the server, if it needs one, goes in the variable LLM_API_KEY; it is sent only over https or to this computer.
# Your cases are sent to that address, so mind what is in them.
# A call is right when the name matches, every required argument is there, no unknown one is, and each expected value matches
# (strings compared in lower case without spaces and punctuation, 3 and 3.0 the same, lists item by item). Only the arguments
# you list in "expect" are compared. With "expect": null, a case is right when the model makes no call at all.

import argparse, http.client, json, os, re, sys, urllib.error, urllib.parse, urllib.request

ap = argparse.ArgumentParser(description="Check tool calls, and test a model on your own cases.")
ap.add_argument("cases", nargs="?", help="a .jsonl file of cases")
ap.add_argument("--url", help="an address that takes chat completions with tools")
ap.add_argument("--model", default="", help="the model's name at that address")
ap.add_argument("--retry", action="store_true", help="send a broken call back once, the checker's message as the function's result")
ap.add_argument("--none-fits", action="store_true", help="add: if none of the functions fits, answer in plain words and call nothing")
ap.add_argument("--wait", type=int, default=120, help="seconds to wait for each answer")
args = ap.parse_args()
if args.cases and not args.url:
    ap.error("give --url (and --model) to test your cases")
if args.url and not re.match(r"https?://", args.url):
    ap.error("--url must start with http:// or https://")
KEY = os.environ.get("LLM_API_KEY")
if KEY and args.url:
    host = urllib.parse.urlparse(args.url).hostname or ""
    if not args.url.startswith("https://") and host not in ("localhost", "127.0.0.1", "::1"):
        ap.error("LLM_API_KEY is set, and --url is plain http to another computer: use https, or unset the key")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(errors="replace")

NONE_FITS = "If none of the functions fits the request, answer in plain words and call nothing."
KINDS = {"object": dict, "array": list, "string": str, "boolean": bool, "integer": int, "number": (int, float)}


def check(value, schema, where="arguments"):
    """A small JSON Schema check: type, required, properties, enum, items. Returns a message, or None."""
    t = schema.get("type")
    types = [x for x in (t if isinstance(t, list) else [t]) if isinstance(x, str)]
    if types and any(x in KINDS or x == "null" for x in types):
        def fits(x):
            if x == "null":
                return value is None
            if x not in KINDS or (x in ("integer", "number") and isinstance(value, bool)):
                return False
            return isinstance(value, KINDS[x]) or (x == "integer" and isinstance(value, float) and value.is_integer())
        if not any(fits(x) for x in types):
            return f"{where} should be {' or '.join(types)}, got {type(value).__name__} {json.dumps(value)[:40]}"
    if "enum" in schema and value not in schema["enum"]:
        return f"{where} must be one of {schema['enum']}, got {json.dumps(value)[:40]}"
    if isinstance(value, dict):
        for r in schema.get("required", []):
            if r not in value:
                return f"{where} is missing the required {r!r}"
        props = schema.get("properties")
        if props is not None:
            for k, v in value.items():
                if k not in props:
                    return f"{where} has {k!r}, which the function does not take"
                msg = check(v, props[k], f"{where}.{k}")
                if msg:
                    return msg
    if isinstance(value, list) and "items" in schema:
        for i, v in enumerate(value):
            msg = check(v, schema["items"], f"{where}[{i}]")
            if msg:
                return msg
    return None


def validate(text_or_call, tools):
    """The call as your code would receive it: a JSON string or an object. Returns (call or None, message or None)."""
    call = text_or_call
    if isinstance(call, str):
        body = re.sub(r"^```(?:json)?\s*|\s*```$", "", call.strip())
        m = re.search(r"<tool_call>\s*(.*?)\s*(</tool_call>|$)", body, re.S)
        body = m.group(1) if m else body
        try:
            call = json.loads(body)
        except json.JSONDecodeError as e:
            return None, f"the call is not valid JSON ({e.msg} at character {e.pos})"
    if not isinstance(call, dict) or "name" not in call:
        return None, "the call needs a name and arguments"
    tool = next((t for t in tools if t["name"] == call["name"]), None)
    if tool is None:
        return None, f"there is no function called {call['name']!r}; the functions are {[t['name'] for t in tools]}"
    a = call.get("arguments", {})
    if isinstance(a, str):
        try:
            a = json.loads(a)
        except json.JSONDecodeError:
            return None, "the arguments are not valid JSON"
    msg = check(a, tool.get("parameters", {"type": "object"}))
    return ({"name": call["name"], "arguments": a} if not msg else None), msg


def plain(x):
    return re.sub(r"[^a-z0-9]", "", str(x).lower())


def same(v, want):
    """v matches want: {"one of": [...]} takes any of them; lists item by item; objects key by key."""
    if isinstance(want, dict) and set(want) == {"one of"}:
        return any(same(v, w) for w in want["one of"])
    if isinstance(want, bool) or isinstance(v, bool):
        return v is want
    if isinstance(want, (int, float)) and isinstance(v, (int, float)):
        return abs(float(want) - float(v)) < 1e-9
    if isinstance(want, list):
        return isinstance(v, list) and len(v) == len(want) and all(same(x, w) for x, w in zip(v, want))
    if isinstance(want, dict):
        return isinstance(v, dict) and all(k in v and same(v[k], x) for k, x in want.items())
    return isinstance(v, str) and isinstance(want, str) and plain(v) == plain(want)


def right(call, expect, called):
    """called: the model tried to call at all, even if the call was broken."""
    if expect is None:
        return not called
    return call is not None and call["name"] == expect["name"] and all(k in call["arguments"] and same(call["arguments"][k], v) for k, v in expect.get("arguments", {}).items())


EXAMPLE_TOOLS = [{"name": "book_table", "description": "Book a table at the restaurant.", "parameters": {"type": "object", "properties": {"people": {"type": "integer"}, "time": {"type": "string", "description": "24-hour time, like 19:30"}, "terrace": {"type": "boolean"}}, "required": ["people", "time"]}}]
EXAMPLE_CALLS = [
    '{"name": "book_table", "arguments": {"people": 4, "time": "19:30"}}',
    '{"name": "book_table", "arguments": {"people": "four", "time": "19:30"}}',
    '{"name": "book_table", "arguments": {"time": "19:30"}}',
    '{"name": "reserve", "arguments": {"people": 4, "time": "19:30"}}',
    '{"name": "book_table", "arguments": {"people": 4, "time": "19:30"',
]


def demo():
    print("No file given, so here are five calls a model might write for 'A table for four at half past seven',")
    print("each checked against one function, book_table(people: integer, time: string, terrace: boolean = optional).\n")
    for c in EXAMPLE_CALLS:
        call, msg = validate(c, EXAMPLE_TOOLS)
        print(f"  {c}\n    -> {'runs' if call else 'refused: ' + msg}\n")
    print("A refused call should not be run. You can send the message back as the function's result and check once more,")
    print("but in chapter 22 that fixed none of 15 broken calls of two small models: most apologised instead. Measure it on")
    print("your own model with --retry before you rely on it, and otherwise fail clearly. Test your cases with --url and --model.")


class NoAnswer(Exception):
    pass


def post(messages, tools):
    body = {"model": args.model, "messages": messages, "temperature": 0, "tools": [{"type": "function", "function": t} for t in tools]}
    headers = {"Content-Type": "application/json"}
    if KEY:
        headers["Authorization"] = f"Bearer {KEY}"
    req = urllib.request.Request(args.url, data=json.dumps(body).encode(), headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=args.wait) as r:
            msg = json.load(r)["choices"][0]["message"]
    except urllib.error.HTTPError as e:
        raise NoAnswer(f"the server said {e.code}: {e.read(300).decode('utf-8', 'replace')}")
    except (urllib.error.URLError, http.client.HTTPException, ConnectionError, TimeoutError, OSError, KeyError, IndexError, TypeError, json.JSONDecodeError) as e:
        raise NoAnswer(f"the server did not answer as expected: {e!r}")
    calls = msg.get("tool_calls") or []
    if calls:
        f = calls[0].get("function", {})
        return {"name": f.get("name"), "arguments": f.get("arguments", "{}")}, msg
    content = msg.get("content") or ""
    return (content if "<tool_call>" in content or content.strip().startswith("{") else None), msg


def main():
    if not args.cases:
        return demo()
    cases = []
    with open(args.cases, encoding="utf-8-sig") as fh:
        for n, line in enumerate(fh, 1):
            if line.strip():
                try:
                    cases.append(json.loads(line))
                except json.JSONDecodeError as e:
                    sys.exit(f"{args.cases}, line {n}: not JSON ({e.msg})")
    counts = {"right": 0, "refused": 0, "fixed": 0, "called_when_none_fits": 0, "missed_call": 0}
    done = 0
    try:
        for i, c in enumerate(cases, 1):
            msgs = ([{"role": "system", "content": NONE_FITS}] if args.none_fits else []) + [{"role": "user", "content": c["question"]}]
            raw, reply = post(msgs, c["tools"])
            called = raw is not None
            call, msg = (None, None) if raw is None else validate(raw, c["tools"])
            # Counted on the first reply, whatever the second try does.
            if c.get("expect") is None and called:
                counts["called_when_none_fits"] += 1
            if c.get("expect") is not None and not called:
                counts["missed_call"] += 1
            note = f"  [{msg}]" if msg else ""
            if called and msg:
                counts["refused"] += 1
            if called and msg and args.retry:
                tc = (reply.get("tool_calls") or [None])[0]
                if tc and tc.get("id"):
                    # The error goes back the way a result would: the assistant's call, then a tool message for it.
                    msgs += [{"role": "assistant", "content": reply.get("content"), "tool_calls": reply["tool_calls"]}, {"role": "tool", "tool_call_id": tc["id"], "content": f"Error: {msg}. Call the function again with valid arguments."}]
                else:
                    # The call came as text, with no id to answer, so the error goes back as a user message.
                    msgs += [{"role": "assistant", "content": raw if isinstance(raw, str) else json.dumps(raw)}, {"role": "user", "content": f"Error: {msg}. Call the function again with valid arguments."}]
                raw, reply = post(msgs, c["tools"])
                call, msg2 = (None, None) if raw is None else validate(raw, c["tools"])
                counts["fixed"] += call is not None
                note += "  then fixed" if call is not None else f"  then still broken [{msg2 or 'no call'}]"
            ok = right(call, c.get("expect"), called)
            counts["right"] += ok
            done = i
            print(f"{i:>3} {'right' if ok else 'wrong'}  {c['question'][:60]}{note}")
    except NoAnswer as e:
        print(f"\nStopped at case {done + 1}: {e}")
    n = done
    print(f"\n{counts['right']} of {n} right. Refused by the checker: {counts['refused']}" + (f", fixed on the second try: {counts['fixed']}" if args.retry else "") + f". Called when none fits: {counts['called_when_none_fits']}. No call when one was needed: {counts['missed_call']}.")
    if 0 < n < 100:
        print(f"{n} cases is few: a gap of a few between two settings can be luck.")


if __name__ == "__main__":
    main()
