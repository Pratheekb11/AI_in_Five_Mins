r"""
Structured output and tool calling: how a model asks for a function, how often the request is one
your code can run, and what helps.

AI engineer, chapter 22. Writes small files to data/raw/cache/tools/;
data/scripts/build-tool-calling.mjs gathers them into public/data/tool-calling.json.

THE PLAN, written on 26 December 2026 before any run that counts. Before it: one speed test on one
question (the 1.5B reads about 200 tokens and writes a call of 28 tokens in 3 to 6 seconds).

  Data      The Berkeley Function Calling Leaderboard, version 3 (Patil and others; Apache 2.0), as
            published on Hugging Face: "simple" (400 questions, one function each, with the accepted
            arguments), "multiple" (200, two to four functions, one right), "irrelevance" (240, a
            function that cannot answer the question). Drawn with seed 22: 200 of simple, all 200 of
            multiple, 200 of irrelevance. The same questions in every setting of a part.
  Models    Main: Qwen2.5-1.5B-Instruct. Second: Qwen2.5-0.5B-Instruct, for parts 1 and 3. As
            published, bfloat16, likeliest token, at most 160 new tokens, repetition penalty off.
  Right     A call is right when its name is the accepted one, every required argument is there,
            every argument given is a parameter of the function, and every value is among the accepted
            ones (the leaderboard's way, simplified: strings compared in lower case without spaces and
            punctuation; 3 and 3.0 are the same number; a missing optional argument is fine when the
            accepted list allows leaving it out). Also kept: does it parse as JSON; does it fit the
            function's schema (names, required, types).

  1  FORM    The 200 simple questions, three ways of asking for the call:
             prose        the function as JSON in the system message, and the request to reply
                          with only a JSON object {"name": ..., "arguments": {...}}
             native       the model's own chat template with the function in its tools list (Qwen
                          answers with <tool_call>{...}</tool_call>)
             constrained  native, and decoding held to JSON that fits the function's schema at every
                          token (lm-format-enforcer), so the output cannot break the schema
             On both models.
  2  TOOLS   The 200 multiple questions, native: with their own functions (2 to 4), and with others
             drawn from the rest of the set (seed 22) added to make 8 and 32, the right one at a place
             drawn at random. Right function chosen, right call, prompt tokens. Main model only.
  3  CALL?   The 200 irrelevance questions and the 200 simple ones, native: as they are, and with one
             line added to the system message: "If none of the functions fits the request, answer in
             plain words and call nothing." Counted: a call made when none fits; no call when one fits.
             On both models.
  4  RETRY   Every native call of part 1 on the main model that does not parse or does not fit the
             schema gets one more turn: the validator's message as the tool's reply ("Error: ...
             Call the function again with valid arguments."). Fixed: the second call parses and fits;
             right: and is right.

  Pairs that count, paired by question, exact McNemar with Newcombe's interval (method 10), as in
  chapters 19 to 21, "clear" when both agree at 0.05:
             1. native - prose, constrained - native (right calls), on each model
             2. own tools - 32 tools (right calls)
             3. with the line - without, on calls made when none fits, and on missed calls; each model
             4. none: part 4 is a count.
  If time runs out: part 3 on the second model goes first, then the 8-tool arm.

  ADDED on 26 December 2026 at 07:58 UTC, while part 1's constrained arm ran on the main model and before
  any run of parts 2 to 4 or of the second model, because one prompt at a time would take six hours:
            parts 2, 3 and 4, and part 1 on the second model, answer 8 prompts at a time (padded on the
            left). In bfloat16 that can change some answers against one at a time (chapter 19 saw it).
            The constrained arm is still one at a time (the library takes one prompt).

  ADDED on 26 December 2026 at 09:49 UTC (first written down as 09:55, which was wrong; the file's
  time shows 09:49), before any run of part 4 and before either part on the second model, because
  part 1 left the main model only 2 broken calls, too few to say anything. Parts 1 and 2 on the main
  model were done or nearly done, so their counts of broken calls were known; no second try had run:
            part 4 takes every native call that does not parse or does not fit the schema from parts 1
            and 2 on the main model (its own functions, 8 and 32), and, as a second set, from part 1 on
            the second model, answered by that model. One at a time. Still a count, no pair.

  ADDED on 26 December 2026 at 10:55 UTC, after every run above and after a review pointed it out:
            part 3's "with the line" arm put the line in a system message of its own, and Qwen's
            template then drops its default system sentence ("You are Qwen, created by Alibaba
            Cloud. You are a helpful assistant."), which it writes only when there is none. So that
            arm swapped one sentence for another; it did not add a line. Part 3 runs again, as
            "call2", 8 prompts at a time on both models: the 200 simple and the 200 irrelevance
            questions as they are, and with the default sentence followed by a blank line and the
            line. The first run is kept and reported as the swap. The irrelevance questions as they
            are were asked exactly as in the first run (same prompts, same batches); the first 72 came
            out word for word the same, so the rest are taken from the first run instead of asked
            again (added 11:25 UTC). Also noted: the 32-tool arm of
            part 2 ran 4 prompts at a time, not 8 (memory), and part 4 one at a time.

Run (HF_HOME set, models and data downloaded):
  python3 data/scripts/tool-calling.py form 1.5b    # and 0.5b
  python3 data/scripts/tool-calling.py tools
  python3 data/scripts/tool-calling.py call 1.5b    # and 0.5b
  python3 data/scripts/tool-calling.py retry        # and: retry 0.5b, after part 1 on the 0.5B
  python3 data/scripts/tool-calling.py call2 1.5b   # and 0.5b
"""

import copy
import json
import os
import random
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "raw" / "cache" / "tools"
OUT.mkdir(parents=True, exist_ok=True)
SEED = 22
N = 200
MODELS = {"1.5b": "Qwen/Qwen2.5-1.5B-Instruct", "0.5b": "Qwen/Qwen2.5-0.5B-Instruct"}
BFCL = "gorilla-llm/Berkeley-Function-Calling-Leaderboard"
NONE_FITS = "If none of the functions fits the request, answer in plain words and call nothing."
MAX_NEW = 160


def save(name, obj):
    (OUT / name).write_text(json.dumps(obj, separators=(",", ":")))


def load_jsonl(name):
    from huggingface_hub import hf_hub_download

    return [json.loads(l) for l in Path(hf_hub_download(BFCL, name, repo_type="dataset")).read_text().splitlines() if l.strip()]


def data():
    simple = load_jsonl("BFCL_v3_simple.json")
    ans = {a["id"]: a["ground_truth"] for a in load_jsonl("possible_answer/BFCL_v3_simple.json")}
    multiple = load_jsonl("BFCL_v3_multiple.json")
    mans = {a["id"]: a["ground_truth"] for a in load_jsonl("possible_answer/BFCL_v3_multiple.json")}
    irr = load_jsonl("BFCL_v3_irrelevance.json")
    r = random.Random(SEED)
    simple = r.sample(simple, N)
    irr = r.sample(irr, N)
    for q in simple:
        q["answer"] = ans[q["id"]]
    for q in multiple:
        q["answer"] = mans[q["id"]]
    return simple, multiple, irr


# ----------------------------------------------------------------- schemas --

TYPES = {"dict": "object", "integer": "integer", "float": "number", "string": "string", "boolean": "boolean", "array": "array", "tuple": "array", "any": None, "number": "number", "object": "object"}


def to_schema(p):
    """The leaderboard's parameter description as JSON Schema."""
    p = copy.deepcopy(p)
    out = {}
    t = TYPES.get(p.get("type", "any"), None)
    if t:
        out["type"] = t
    if "enum" in p:
        out["enum"] = p["enum"]
    if t == "object" and "properties" in p:
        out["properties"] = {k: to_schema(v) for k, v in p["properties"].items()}
        if p.get("required"):
            out["required"] = p["required"]
    if t == "array" and "items" in p:
        out["items"] = to_schema(p["items"])
    if "description" in p:
        out["description"] = p["description"]
    return out


def tool_of(f):
    return {"type": "function", "function": {"name": f["name"], "description": f.get("description", ""), "parameters": to_schema(f["parameters"])}}


def call_schema(f):
    params = to_schema(f["parameters"])
    params.pop("description", None)
    return {"type": "object", "properties": {"name": {"type": "string", "enum": [f["name"]]}, "arguments": params}, "required": ["name", "arguments"]}


# ------------------------------------------------------------------ marking --


def plain(x):
    return re.sub(r"[^a-z0-9]", "", str(x).lower())


def same(v, ok):
    """v among the accepted values `ok`."""
    for a in ok:
        if isinstance(a, dict) and isinstance(v, dict):
            if all(k in a and same(vv, a[k]) for k, vv in v.items()) and all(k in v or "" in a[k] for k in a):
                return True
        elif isinstance(a, list) and isinstance(v, list):
            if len(a) == len(v) and all(plain(x) == plain(y) if not isinstance(x, (int, float)) else (isinstance(y, (int, float)) and abs(float(x) - float(y)) < 1e-9) for x, y in zip(a, v)):
                return True
        elif isinstance(a, bool) or isinstance(v, bool):
            if a is v:
                return True
        elif isinstance(a, (int, float)) and isinstance(v, (int, float)):
            if abs(float(a) - float(v)) < 1e-9:
                return True
        elif isinstance(a, str) and isinstance(v, str):
            if plain(a) == plain(v):
                return True
    return False


def right_call(call, answer, funcs):
    """The call against the accepted answers: [{name: {param: [accepted values]}}]."""
    if not isinstance(call, dict) or not isinstance(call.get("arguments"), dict):
        return False
    for gt in answer:
        (name, params), = gt.items()
        if call.get("name") != name:
            continue
        f = next((f for f in funcs if f["name"] == name), None)
        if f is None:
            continue
        props = f["parameters"].get("properties", {})
        args = call["arguments"]
        if any(k not in props for k in args):
            continue
        if any(r not in args for r in f["parameters"].get("required", [])):
            continue
        if all((k in args and same(args[k], ok)) or (k not in args and "" in ok) for k, ok in params.items()) and all(k in params for k in args):
            return True
    return False


def fits(call, funcs):
    """Parses as a call to one of the functions, with the required arguments, of the right types."""
    import jsonschema

    if not isinstance(call, dict) or "name" not in call:
        return "the reply is not an object with a name"
    f = next((f for f in funcs if f["name"] == call["name"]), None)
    if f is None:
        return f"there is no function called {call.get('name')!r}"
    try:
        jsonschema.validate(call.get("arguments"), to_schema(f["parameters"]))
    except jsonschema.ValidationError as e:
        return e.message[:300]
    return None


def parse(text, native):
    """The model's call, or None if it did not call; the second value is whether it was valid JSON."""
    t = text.strip()
    if native:
        m = re.search(r"<tool_call>\s*(.*?)\s*(</tool_call>|$)", t, re.S)
        if not m:
            # a bare JSON object counts as an attempt to call
            if not t.startswith("{"):
                return None, None
            body = t
        else:
            body = m.group(1)
    else:
        body = re.sub(r"^```(?:json)?\s*|\s*```$", "", t)
    try:
        return json.loads(body), True
    except json.JSONDecodeError:
        return body, False


# --------------------------------------------------------------- the model --


class Model:
    def __init__(self, key):
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer

        torch.manual_seed(SEED)
        torch.set_num_threads(4)
        self.torch = torch
        self.tok = AutoTokenizer.from_pretrained(MODELS[key])
        self.model = AutoModelForCausalLM.from_pretrained(MODELS[key], dtype=torch.bfloat16).eval()

    def ask(self, msgs, tools=None, schema=None):
        kw = {"tools": tools} if tools else {}
        ids = self.tok.apply_chat_template(msgs, add_generation_prompt=True, return_tensors="pt", return_dict=True, **kw)
        gen = {}
        if schema is not None:
            import transformers.tokenization_utils_base as tub

            sys.modules.setdefault("transformers.tokenization_utils", tub)
            from lmformatenforcer import JsonSchemaParser
            from lmformatenforcer.integrations.transformers import build_transformers_prefix_allowed_tokens_fn

            gen["prefix_allowed_tokens_fn"] = build_transformers_prefix_allowed_tokens_fn(self.tok, JsonSchemaParser(schema))
        t0 = time.time()
        with self.torch.no_grad():
            out = self.model.generate(**ids, max_new_tokens=MAX_NEW, do_sample=False, repetition_penalty=1.0, pad_token_id=self.tok.eos_token_id, **gen)
        text = self.tok.decode(out[0, ids["input_ids"].shape[1] :], skip_special_tokens=False).replace("<|im_end|>", "").replace("<|endoftext|>", "").strip()
        return text, int(ids["input_ids"].shape[1]), round(time.time() - t0, 2)


def ask_many(m, batch):
    """batch: list of (msgs, tools). Eight prompts at a time, padded on the left, likeliest token."""
    torch = m.torch
    m.tok.padding_side = "left"
    texts = [m.tok.apply_chat_template(msgs, add_generation_prompt=True, tokenize=False, **({"tools": tools} if tools else {})) for msgs, tools in batch]
    enc = m.tok(texts, return_tensors="pt", padding=True, add_special_tokens=False)
    t0 = time.time()
    with torch.no_grad():
        out = m.model.generate(**enc, max_new_tokens=MAX_NEW, do_sample=False, repetition_penalty=1.0, pad_token_id=m.tok.eos_token_id)
    sec = round((time.time() - t0) / len(batch), 2)
    width = enc["input_ids"].shape[1]
    res = []
    for k in range(len(batch)):
        text = m.tok.decode(out[k, width:], skip_special_tokens=False)
        text = text.split("<|im_end|>")[0].replace("<|endoftext|>", "").strip()
        res.append((text, int(enc["attention_mask"][k].sum()), sec))
    return res


def run_many(name, items, make, finish, size=8):
    """make(item) -> (msgs, tools); finish(item, text, tokens, sec) -> row."""
    rows = rows_for(name)
    for i in range(len(rows), len(items), size):
        chunk = items[i : i + size]
        for item, (text, tokens, sec) in zip(chunk, ask_many(M[0], [make(x) for x in chunk])):
            rows.append(finish(item, text, tokens, sec))
        save(name, rows)
        print(name, len(rows), sum(r.get("right", False) for r in rows), flush=True)
    print(name, "done", sum(r.get("right", False) for r in rows), "right,", sum(r.get("called", False) for r in rows), "called", flush=True)
    return rows


M = [None]


def rows_for(name):
    p = OUT / name
    return json.loads(p.read_text()) if p.exists() else []


def run(name, items, fn):
    rows = rows_for(name)
    for i in range(len(rows), len(items)):
        rows.append(fn(items[i]))
        if (i + 1) % 20 == 0:
            save(name, rows)
            print(name, i + 1, sum(r.get("right", False) for r in rows), flush=True)
    save(name, rows)
    print(name, "done", sum(r.get("right", False) for r in rows), "right,", sum(r.get("called", False) for r in rows), "called", flush=True)
    return rows


def mark(text, native, q, funcs, tokens, sec):
    call, ok = parse(text, native)
    if call is None:
        return {"text": text, "called": False, "json": None, "fits": None, "right": False, "tokens": tokens, "s": sec}
    err = fits(call, funcs) if ok else "the reply is not valid JSON"
    return {"text": text, "called": True, "json": bool(ok), "fits": err is None, "error": err, "right": bool(ok) and right_call(call, q.get("answer", []), funcs), "tokens": tokens, "s": sec}


def form(key):
    simple, _, _ = data()
    m = Model(key)
    PROSE = "You can call this function:\n{f}\n\nTo call it, reply with only a JSON object of the form {{\"name\": ..., \"arguments\": {{...}}}}, and nothing else."
    def prose(q):
        f = q["function"][0]
        text, tokens, sec = m.ask([{"role": "system", "content": PROSE.format(f=json.dumps(tool_of(f)["function"]))}, *q["question"][0]])
        return mark(text, False, q, q["function"], tokens, sec)
    def native(q):
        text, tokens, sec = m.ask(list(q["question"][0]), tools=[tool_of(f) for f in q["function"]])
        return mark(text, True, q, q["function"], tokens, sec)
    def constrained(q):
        f = q["function"][0]
        text, tokens, sec = m.ask(list(q["question"][0]), tools=[tool_of(f)], schema=call_schema(f))
        return mark(text, True, q, q["function"], tokens, sec)
    M[0] = m
    for name, fn in (("native", native), ("prose", prose), ("constrained", constrained)):
        if key != "1.5b" and name != "constrained":
            make = (lambda q: (list(q["question"][0]), [tool_of(f) for f in q["function"]])) if name == "native" else (lambda q: ([{"role": "system", "content": PROSE.format(f=json.dumps(tool_of(q["function"][0])["function"]))}, *q["question"][0]], None))
            run_many(f"form-{name}-{key}.json", simple, make, lambda q, t, n, s_, nat=(name == "native"): mark(t, nat, q, q["function"], n, s_))
        else:
            run(f"form-{name}-{key}.json", simple, fn)
    save("simple-ids.json", [q["id"] for q in simple])


def plans_for(multiple):
    """The function lists of part 2, rebuilt the same way every time (seed 22)."""
    pool = {}
    for q in multiple:
        for f in q["function"]:
            pool.setdefault(f["name"], f)
    rnd = random.Random(SEED)
    plans = {}
    for size in (0, 8, 32):
        plans[size] = []
        for q in multiple:
            own = list(q["function"])
            names = {f["name"] for f in own}
            if size:
                extra = [f for n, f in sorted(pool.items()) if n not in names]
                own = own + rnd.sample(extra, size - len(own))
                rnd.shuffle(own)
            plans[size].append(own)
    return plans


def tools():
    _, multiple, _ = data()
    m = Model("1.5b")
    plans = plans_for(multiple)
    M[0] = m
    for size in (0, 32, 8):
        def finish(item, text, tokens, sec, size=size):
            i, q = item
            funcs = plans[size][i]
            r = mark(text, True, q, funcs, tokens, sec)
            call, ok = parse(text, True)
            r["picked"] = isinstance(call, dict) and call.get("name") == next(iter(q["answer"][0]))
            r["n"] = len(funcs)
            return r
        run_many(f"tools-{size or 'own'}.json", list(enumerate(multiple)), lambda item, size=size: (list(item[1]["question"][0]), [tool_of(f) for f in plans[size][item[0]]]), finish, size=8 if size != 32 else 4)
    save("multiple-ids.json", [q["id"] for q in multiple])


def call(key):
    simple, _, irr = data()
    m = Model(key)
    M[0] = m
    for line in (False, True):
        def make(q, line=line):
            msgs = list(q["question"][0])
            if line:
                msgs = [{"role": "system", "content": NONE_FITS}, *msgs]
            return msgs, [tool_of(f) for f in q["function"]]
        tag = "line" if line else "bare"
        fin = lambda q, t, n, s_: mark(t, True, q, q["function"], n, s_)
        run_many(f"call-irr-{tag}-{key}.json", irr, make, fin)
        if line:
            run_many(f"call-simple-{tag}-{key}.json", simple, make, fin)
    save("irrelevance-ids.json", [q["id"] for q in irr])


QWEN_DEFAULT = "You are Qwen, created by Alibaba Cloud. You are a helpful assistant."


def call2(key):
    """Part 3 again (third amendment): the line added after the default system sentence, both arms batched."""
    simple, _, irr = data()
    m = Model(key)
    M[0] = m
    for line in (False, True):
        def make(q, line=line):
            msgs = list(q["question"][0])
            if line:
                msgs = [{"role": "system", "content": QWEN_DEFAULT + "\n\n" + NONE_FITS}, *msgs]
            return msgs, [tool_of(f) for f in q["function"]]
        tag = "addline" if line else "bare"
        fin = lambda q, t, n, s_: mark(t, True, q, q["function"], n, s_)
        run_many(f"call2-irr-{tag}-{key}.json", irr, make, fin)
        run_many(f"call2-simple-{tag}-{key}.json", simple, make, fin)


def retry(key="1.5b"):
    simple, multiple, _ = data()
    if key == "1.5b":
        plans = plans_for(multiple)
        sources = [("form-native-1.5b.json", "simple", simple, [q["function"] for q in simple])]
        sources += [(f"tools-{n}.json", f"tools {n}", multiple, plans[size]) for n, size in (("own", 0), ("8", 8), ("32", 32))]
    else:
        sources = [(f"form-native-{key}.json", "simple", simple, [q["function"] for q in simple])]
    m = Model(key)
    rows = []
    for name, part, qs, funcs_of in sources:
        first = rows_for(name)
        assert len(first) == len(qs), name
        for q, funcs, r in zip(qs, funcs_of, first):
            if not r["called"] or (r["json"] and r["fits"]):
                continue
            msgs = list(q["question"][0]) + [{"role": "assistant", "content": r["text"]}, {"role": "tool", "content": f"Error: {r['error']}. Call the function again with valid arguments."}]
            text, tokens, sec = m.ask(msgs, tools=[tool_of(f) for f in funcs])
            again = mark(text, True, q, funcs, tokens, sec)
            rows.append({"id": q["id"], "part": part, "text": r["text"], "first": r["error"], "again": again})
            print("retry", key, len(rows), part, again["fits"], again["right"], flush=True)
    save(f"retry-{key}.json", rows)


if __name__ == "__main__":
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    cmd = sys.argv[1]
    {"form": lambda: form(sys.argv[2]), "tools": tools, "call": lambda: call(sys.argv[2]), "call2": lambda: call2(sys.argv[2]), "retry": lambda: retry(sys.argv[2] if len(sys.argv) > 2 else "1.5b")}[cmd]()
