"""
Time your own model calls: how long to read the prompt, how long to write, and whether a repeated
start comes back faster.

From "AI in Five", chapter 30. Python 3.9 or newer, nothing to install.

  python3 time-it.py
      No address: prints what it would send.

  python3 time-it.py --url http://localhost:8000/v1/chat/completions --model NAME [--key KEY]
      Sends prompts of about 250, 1,000 and 4,000 tokens (a repeated filler sentence), asking for a one-line answer, and times the first token and the whole answer by
      streaming. Then sends one long start, new for this run, three times with a different question
      after it: if the server reuses work on the start (prompt caching), the later ones are faster to
      their first token. It also prints the prompt tokens the server says it took from its cache,
      where the server reports that. Each timing is sent --tries times (3 unless you say); the median
      is printed. --key is sent as a bearer token.

A reasoning model's first visible token comes after its hidden reasoning, so its first-token time
includes that thinking.

The text sent is filler, but every call may cost money at a paid service.
"""

import argparse
import json
import statistics
import sys
import time
import urllib.error
import urllib.request

FILLER = "The quick brown fox jumps over the lazy dog near the old stone bridge. "  # about 15 tokens
SIZES = [("short", 17), ("medium", 67), ("long", 267)]  # repeats of the filler: about 250, 1,000, 4,000 tokens


def prompt_of(n, question, fresh=True):
    # A new first line each time, so a server that reuses a shared start cannot reuse this one.
    top = f"Request {time.time_ns()}.\n" if fresh else ""
    return top + FILLER * n + "\n\n" + question


def stream(url, model, key, text, max_tokens):
    body = json.dumps({"model": model, "messages": [{"role": "user", "content": text}], "max_tokens": max_tokens, "temperature": 0, "stream": True, "stream_options": {"include_usage": True}}).encode()
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = f"Bearer {key}"
    req = urllib.request.Request(url, data=body, headers=headers)
    t0 = time.perf_counter()
    first, pieces, cached = None, 0, None
    with urllib.request.urlopen(req, timeout=300) as r:
        for raw in r:
            line = raw.decode("utf-8", "replace").strip()
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                break
            try:
                chunk = json.loads(data)
            except json.JSONDecodeError:
                continue
            usage = chunk.get("usage") or {}
            details = usage.get("prompt_tokens_details") or {}
            if isinstance(details, dict) and details.get("cached_tokens") is not None:
                cached = details["cached_tokens"]
            choices = chunk.get("choices") or []
            d = choices[0].get("delta", {}) if choices else {}
            delta = d.get("content") or d.get("reasoning_content")
            if delta:
                pieces += 1
                if first is None:
                    first = time.perf_counter() - t0
    total = time.perf_counter() - t0
    return (first if first is not None else total), total, pieces, cached


def med(rows, i):
    return statistics.median(r[i] for r in rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url")
    ap.add_argument("--model")
    ap.add_argument("--key")
    ap.add_argument("--tries", type=int, default=3)
    a = ap.parse_args()
    if not a.url:
        print(f"Would send, {a.tries} times each, asking for a one-line answer:")
        for name, n in SIZES:
            print(f"  {name}: the filler sentence {n} times (about {15 * n} tokens), then a question")
        print("Then a long start, new for the run, three times with a different question after it, to test reuse.")
        print("\nGive --url and --model to run it.")
        return
    if not a.model:
        ap.error("give --model too")
    q = "In one line: what animal jumps over the dog?"

    def timed(text, k):
        try:
            return [stream(a.url, a.model, a.key, text, k) for _ in range(a.tries)]
        except urllib.error.HTTPError as e:
            sys.exit(f"The server said {e.code}: {e.read(300).decode('utf-8', 'replace')}")
        except OSError as e:
            sys.exit(f"Could not reach {a.url}: {e}")

    print("Prompt        first token   whole answer")
    for name, n in SIZES:
        rows = timed(prompt_of(n, q), 30)
        print(f"{name:<12}  {med(rows, 0):9.2f} s   {med(rows, 1):10.2f} s")
    print("\nWriting: the same short prompt, asking for 20 and then 200 tokens.")
    for k in (20, 200):
        rows = timed(prompt_of(17, "Write a long story about the fox."), k)
        print(f"up to {k:<4} tokens: whole answer {med(rows, 1):.2f} s, {med(rows, 2):.0f} pieces streamed")
    print("\nReuse: one long start, new for this run, then a different question after it, three times.")
    start = f"Run {time.time_ns()}.\n" + FILLER * 267
    firsts = []
    for i, w in enumerate(["fox", "dog", "bridge"]):
        rows = timed(start + f"\n\nIn one line: what is said about the {w}?", 20)
        # The first try of question 1 is the only one with nothing to reuse; later tries of it could be cached.
        firsts.append(rows[0][0] if i == 0 else med(rows, 0))
        cached = rows[0][3] if i == 0 else rows[-1][3]
        print(f"  question {i + 1}: first token {firsts[-1]:.2f} s" + (f", {cached} prompt tokens from the cache" if cached is not None else ""))
    if firsts[0] > 0 and min(firsts[1:]) < 0.6 * firsts[0]:
        print("The later ones were much faster to start: the server seems to reuse the shared start.")
    else:
        print("No clear speed-up in time: this server may not reuse the start, the start may be too short for it, or the network hides it.")

if __name__ == "__main__":
    main()
