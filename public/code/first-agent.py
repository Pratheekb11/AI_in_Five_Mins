# Your first agent: a model, one tool, a loop and a reason to stop, in under a hundred lines of plain Python.
# From AI in Five, chapter 24 of the AI engineer track.
#
#   Python 3.9 or newer, nothing else to install.
#   python first-agent.py notes/ "When does the lease end, and who do I tell if I leave early?" --url http://localhost:11434/v1/chat/completions --model NAME
#   python first-agent.py notes/ "..." --url ... --model NAME --limit 3 --trace run.jsonl
#
# notes/: a folder of .txt or .md files; the tool searches their paragraphs by keywords (chapter 21's BM25) and returns the 3 best.
# The server must speak the usual chat format with tools. A key, if it needs one, goes in LLM_API_KEY; it is sent only over https
# or to this computer. Your question and the paragraphs it finds are sent to that address, so mind what is in them.
# --trace writes the settings, then every message as it happens, one a line, to a new file (kept even if the run fails).

import argparse, json, math, os, re, sys, urllib.error, urllib.parse, urllib.request
from collections import Counter

ap = argparse.ArgumentParser(description="A small agent that searches your notes.")
ap.add_argument("folder"); ap.add_argument("question")
ap.add_argument("--url", required=True); ap.add_argument("--model", required=True, help="the model's name at that address")
ap.add_argument("--limit", type=int, default=6, help="the most model turns that may call the tool (one turn can hold several calls) before it must answer")
ap.add_argument("--trace", help="write every message to this new file")
ap.add_argument("--wait", type=int, default=600, help="seconds to wait for each answer (a model on a laptop can take minutes)")
args = ap.parse_args()
if args.trace and os.path.exists(args.trace):
    ap.error(f"{args.trace} exists; give a new name")
KEY = os.environ.get("LLM_API_KEY")
if KEY and not args.url.lower().startswith("https://") and (urllib.parse.urlparse(args.url).hostname or "") not in ("localhost", "127.0.0.1", "::1"):
    ap.error("LLM_API_KEY is set, and --url is plain http to another computer: use https, or unset the key")

# ---- the library: the paragraphs of your files, and a keyword search over them (chapter 21)
paras = []
for root, _, names in os.walk(args.folder):
    for n in sorted(names):
        if n.lower().endswith((".txt", ".md")):
            with open(os.path.join(root, n), encoding="utf-8-sig", errors="replace") as fh:
                parts = [p.strip() for p in re.split(r"\n\s*\n", fh.read()) if p.strip()]
                head = ""
                for p in parts:                                   # a heading is no answer: keep it with the paragraph after it
                    if re.match(r"#+\s", p) and "\n" not in p:
                        head = p.lstrip("# ") + ". "
                        continue
                    paras.append(f"{n}: {head}{p}")
                    head = ""
if not paras:
    sys.exit(f"No paragraphs in .txt or .md files under {args.folder}")
words = [Counter(re.findall(r"\w+", p.lower())) for p in paras]
avg = sum(sum(w.values()) for w in words) / len(words)
df = Counter(t for w in words for t in w)

def search(query):
    q = set(re.findall(r"\w+", query.lower()))
    def score(w):
        n = sum(w.values())
        return sum(math.log(1 + (len(words) - df[t] + 0.5) / (df[t] + 0.5)) * w[t] * 2.2 / (w[t] + 1.2 * (0.25 + 0.75 * n / avg)) for t in q if t in w)
    best = sorted(range(len(paras)), key=lambda i: -score(words[i]))[:3]
    return "\n\n".join(paras[i][:800] for i in best if score(words[i]) > 0) or "Nothing found."

# ---- the model: one call to the server
TOOLS = [{"type": "function", "function": {"name": "search", "description": "Search the user's notes by keywords. Returns the 3 best paragraphs. The answer is in the notes, not in your memory.",
          "parameters": {"type": "object", "properties": {"query": {"type": "string", "description": "A few keywords."}}, "required": ["query"]}}}]

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):                         # never follow a redirect: the key could go elsewhere
        return None

def model(messages, tools):
    body = {"model": args.model, "messages": messages, "temperature": 0, **({"tools": tools} if tools else {})}
    req = urllib.request.Request(args.url, json.dumps(body).encode(), {"Content-Type": "application/json", **({"Authorization": f"Bearer {KEY}"} if KEY else {})})
    try:
        with urllib.request.build_opener(NoRedirect).open(req, timeout=args.wait) as r:
            return json.load(r)["choices"][0]["message"]
    except urllib.error.HTTPError as e:
        sys.exit(f"The server said {e.code}: {e.read(500).decode('utf-8', 'replace')}")
    except (urllib.error.URLError, OSError, KeyError, IndexError, json.JSONDecodeError) as e:
        sys.exit(f"The server did not answer as expected: {e!r}")

# ---- the record: settings first, then each message as it is added, so a failed run is still on file
log = open(args.trace, "w", encoding="utf-8") if args.trace else None
if log:
    log.write(json.dumps({"settings": {"url": args.url, "model": args.model, "limit": args.limit, "tools": TOOLS}}) + "\n")

def add(message):
    messages.append(message)
    if log:
        log.write(json.dumps(message, ensure_ascii=False) + "\n"); log.flush()

# ---- the loop, and the reasons to stop
messages = []
first = [{"role": "user", "content": f"{args.question}\n\nSearch the notes as often as you need. Before you answer, check that what you found answers every part "
             "of the question; if a part is missing, search again for that part. Then answer in a few sentences, from the notes only."}]
for m in first:
    add(m)
turns = searches = 0
while True:
    tools = TOOLS if turns < args.limit else None                 # reason to stop 1: the limit
    if tools is None:
        add({"role": "user", "content": "No more searches. Answer from what you have."})
    reply = model(messages, tools)
    turns += 1
    calls = (reply.get("tool_calls") or []) if tools else []
    add({"role": "assistant", "content": reply.get("content"), **({"tool_calls": calls} if calls else {})})
    if not calls:                                                 # reason to stop 2: it answered
        break
    for call in calls:
        try:                                                      # check the call before acting on it (chapter 22)
            if call["function"]["name"] != "search":
                raise ValueError("unknown tool")
            query = json.loads(call["function"]["arguments"])["query"]
            if not isinstance(query, str):
                raise ValueError("query is not text")
            result = search(query)
            searches += 1
            print(f"  search {searches}: {query}")
        except (KeyError, TypeError, ValueError, json.JSONDecodeError):
            result = 'Error: call search with {"query": "..."}, or answer.'
            print("  a call that could not be run")
        add({"role": "tool", "tool_call_id": call.get("id", ""), "content": result})

print("\n" + (reply.get("content") or "(no answer)"))
print(f"\n{searches} searches in {turns} model calls.")
if log:
    log.close()
