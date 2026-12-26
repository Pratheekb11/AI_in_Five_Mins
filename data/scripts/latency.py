r"""
Cost, latency and caching: where the time of one model call goes (reading the prompt, then writing
token by token), and what reusing the work on a prompt's unchanged start saves.

AI engineer, chapter 30. Writes small files to data/raw/cache/latency/;
data/scripts/build-latency.mjs gathers them into public/data/latency.json.

THE PLAN, written on 26 December 2026 before any run that counts. Before it: no run.

  Machine   This one: 4 CPU cores, no GPU, bfloat16, torch with 4 threads. Nothing else running
            (the script waits until no other model run is going). Numbers are this machine's; the
            shapes, not the seconds, are the lesson.
  Model     Qwen2.5-1.5B-Instruct, likeliest token.
  Prompt    Text cut from chapter 14's book (data/raw/pg46952.txt, Gutenberg 46952, public domain),
            to exact token lengths, from its 20,000th character on.
  Part 1    reading: prompts of 250, 500, 1,000, 2,000 and 4,000 tokens; time to the first new token
            (prefill), 5 repeats each after one warm-up, median kept.
  Part 2    writing: from a 500-token prompt, 1, 16, 64 and 256 new tokens (no stop token allowed
            before the end); total time, 5 repeats, median; the time per written token.
  Part 3    the cached start: a fixed start of 2,000 tokens (instructions and a document) and 20
            different questions of about 20 tokens after it. Each question answered (16 new
            tokens) twice: reading the whole prompt from scratch, and reusing the work already done
            on the 2,000-token start (the key-value cache of that start, computed once and copied).
            Kept: time to the first new token both ways, and whether the answers are the same.
  Pairs     none: these are timings; medians, with the range of the repeats.

Run (HF_HOME set, model downloaded, chapter 21's book in its cache):
  python3 data/scripts/latency.py read write cache
  (Added after the runs, not part of the plan and not timed: "answers" saves both answers to each cached-start
  question as text, and the token where they first differ; "lean" times parts 1 and 3 again scoring only the last
  position, as generate does, which the plan's timings did not.)
"""

import copy
import json
import os
import statistics
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "raw" / "cache" / "latency"
OUT.mkdir(parents=True, exist_ok=True)
MODEL = "Qwen/Qwen2.5-1.5B-Instruct"


def save(name, obj):
    (OUT / name).write_text(json.dumps(obj, separators=(",", ":")))


def wait_alone():
    """Wait until no other model run of this project is going, so timings are not shared."""
    me = os.getpid()
    while True:
        out = subprocess.run(["pgrep", "-f", r"data/scripts/[a-z-]+\.py"], capture_output=True, text=True).stdout.split()
        others = [p for p in out if int(p) != me]
        if not others:
            return
        time.sleep(30)


def book_text():
    return (ROOT / "data" / "raw" / "pg46952.txt").read_text(encoding="utf-8-sig", errors="replace")


def main(parts):
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    if parts != ["answers"]:  # the answers are not timed, so they need not wait
        wait_alone()
    torch.set_num_threads(4)
    tok = AutoTokenizer.from_pretrained(MODEL)
    model = AutoModelForCausalLM.from_pretrained(MODEL, dtype=torch.bfloat16).eval()
    words = tok(book_text()[20000:], add_special_tokens=False)["input_ids"]

    def ids_of(n, offset=0):
        return torch.tensor([words[offset : offset + n]])

    def first_token_time(ids, past=None):
        t0 = time.perf_counter()
        with torch.no_grad():
            model(input_ids=ids, past_key_values=past, use_cache=True)
        return time.perf_counter() - t0

    with torch.no_grad():
        model(input_ids=ids_of(64))  # warm-up

    if "read" in parts:
        res = []
        for n in (250, 500, 1000, 2000, 4000):
            first_token_time(ids_of(n))
            t = [first_token_time(ids_of(n)) for _ in range(5)]
            res.append({"tokens": n, "median": round(statistics.median(t), 3), "min": round(min(t), 3), "max": round(max(t), 3)})
            print("read", res[-1], flush=True)
        save("read.json", res)

    if "write" in parts:
        res = []
        ids = ids_of(500)
        for k in (1, 16, 64, 256):
            t = []
            for _ in range(5):
                t0 = time.perf_counter()
                with torch.no_grad():
                    model.generate(input_ids=ids, attention_mask=torch.ones_like(ids), max_new_tokens=k, min_new_tokens=k, do_sample=False, pad_token_id=tok.eos_token_id)
                t.append(time.perf_counter() - t0)
            res.append({"new": k, "median": round(statistics.median(t), 3), "min": round(min(t), 3), "max": round(max(t), 3)})
            print("write", res[-1], flush=True)
        save("write.json", res)

    if "cache" in parts:
        start = tok("You answer questions about the document below in a few words.\n\nDocument:\n", add_special_tokens=False)["input_ids"]
        start = (start + words[8000 : 8000 + 2000 - len(start)])[:2000]
        qs = [f"\n\nQuestion {i + 1}: What is said about the {w} in this document?\nAnswer:" for i, w in enumerate("garden house river letter money horse church dinner night door road friend mother king ship window fire book war school".split())]
        start_ids = torch.tensor([start])
        with torch.no_grad():
            t0 = time.perf_counter()
            base = model(input_ids=start_ids, use_cache=True).past_key_values
            build = time.perf_counter() - t0
        res = {"start": len(start), "build": round(build, 3), "rows": []}
        for q in qs:
            q_ids = torch.tensor([tok(q, add_special_tokens=False)["input_ids"]])
            full = torch.cat([start_ids, q_ids], dim=1)
            cold = first_token_time(full)
            warm = first_token_time(q_ids, copy.deepcopy(base))
            with torch.no_grad():
                a = model.generate(input_ids=full, attention_mask=torch.ones_like(full), max_new_tokens=16, do_sample=False, pad_token_id=tok.eos_token_id)[0, full.shape[1] :]
                past = copy.deepcopy(base)
                b = model.generate(input_ids=full, attention_mask=torch.ones_like(full), past_key_values=past, max_new_tokens=16, do_sample=False, pad_token_id=tok.eos_token_id)[0, full.shape[1] :]
            res["rows"].append({"q": int(q_ids.shape[1]), "cold": round(cold, 3), "warm": round(warm, 3), "same": a.tolist() == b.tolist()})
            print("cache", res["rows"][-1], flush=True)
        save("cache.json", res)

    if "lean" in parts:
        # Added after the runs, not part of the plan: parts 1 and 3's timings again, scoring only the last position
        # (logits_to_keep=1, as generate does), since a plain forward pass scores the whole vocabulary at every position.
        def lean_time(ids, past=None):
            t0 = time.perf_counter()
            with torch.no_grad():
                model(input_ids=ids, past_key_values=past, use_cache=True, logits_to_keep=1)
            return time.perf_counter() - t0

        res = {"read": [], "cache": []}
        for n in (250, 500, 1000, 2000, 4000):
            lean_time(ids_of(n))
            t = [lean_time(ids_of(n)) for _ in range(5)]
            res["read"].append({"tokens": n, "median": round(statistics.median(t), 3), "min": round(min(t), 3), "max": round(max(t), 3)})
            print("lean read", res["read"][-1], flush=True)
        start = tok("You answer questions about the document below in a few words.\n\nDocument:\n", add_special_tokens=False)["input_ids"]
        start = (start + words[8000 : 8000 + 2000 - len(start)])[:2000]
        qs = [f"\n\nQuestion {i + 1}: What is said about the {w} in this document?\nAnswer:" for i, w in enumerate("garden house river letter money horse church dinner night door road friend mother king ship window fire book war school".split())]
        start_ids = torch.tensor([start])
        with torch.no_grad():
            base = model(input_ids=start_ids, use_cache=True, logits_to_keep=1).past_key_values
        for q in qs:
            q_ids = torch.tensor([tok(q, add_special_tokens=False)["input_ids"]])
            cold = lean_time(torch.cat([start_ids, q_ids], dim=1))
            warm = lean_time(q_ids, copy.deepcopy(base))
            res["cache"].append({"cold": round(cold, 3), "warm": round(warm, 3)})
            print("lean cache", res["cache"][-1], flush=True)
        save("lean.json", res)

    if "answers" in parts:
        # Added after the runs, not timed: the two answers to each cached-start question, as text, to see where they part.
        start = tok("You answer questions about the document below in a few words.\n\nDocument:\n", add_special_tokens=False)["input_ids"]
        start = (start + words[8000 : 8000 + 2000 - len(start)])[:2000]
        qs = [f"\n\nQuestion {i + 1}: What is said about the {w} in this document?\nAnswer:" for i, w in enumerate("garden house river letter money horse church dinner night door road friend mother king ship window fire book war school".split())]
        start_ids = torch.tensor([start])
        with torch.no_grad():
            base = model(input_ids=start_ids, use_cache=True).past_key_values
        rows = []
        for q in qs:
            full = torch.cat([start_ids, torch.tensor([tok(q, add_special_tokens=False)["input_ids"]])], dim=1)
            with torch.no_grad():
                a = model.generate(input_ids=full, attention_mask=torch.ones_like(full), max_new_tokens=16, do_sample=False, pad_token_id=tok.eos_token_id)[0, full.shape[1] :]
                b = model.generate(input_ids=full, attention_mask=torch.ones_like(full), past_key_values=copy.deepcopy(base), max_new_tokens=16, do_sample=False, pad_token_id=tok.eos_token_id)[0, full.shape[1] :]
            a, b = a.tolist(), b.tolist()
            at = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y), None if len(a) == len(b) else min(len(a), len(b)))
            rows.append({"cold": tok.decode(a), "warm": tok.decode(b), "parts_at": at})
            print("answers", rows[-1], flush=True)
        save("answers.json", rows)


if __name__ == "__main__":
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    main(sys.argv[1:])
