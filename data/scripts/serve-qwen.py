r"""
A small local server that speaks the usual chat-completions format with tools, for a Qwen2.5 model
run with transformers on this computer. Chapter 24 used it to record four real runs
of public/code/first-agent.py; it is not part of the site.

  HF_HOME=... python3 data/scripts/serve-qwen.py --model Qwen/Qwen2.5-3B-Instruct --port 8811

It answers POST /v1/chat/completions with {"model", "messages", "tools"?}. Likeliest token, at most
256 new tokens. Calls the model writes in Qwen's <tool_call> tags come back as "tool_calls"; anything
else as "content". Listens on 127.0.0.1 only.
"""

import argparse
import json
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

ap = argparse.ArgumentParser()
ap.add_argument("--model", default="Qwen/Qwen2.5-3B-Instruct")
ap.add_argument("--port", type=int, default=8811)
ap.add_argument("--max-new", type=int, default=256)
args = ap.parse_args()

torch.set_num_threads(4)
tok = AutoTokenizer.from_pretrained(args.model)
model = AutoModelForCausalLM.from_pretrained(args.model, dtype=torch.bfloat16).eval()
lock = threading.Lock()


def for_template(messages):
    """OpenAI-style messages to what Qwen's template reads: call arguments as objects, not strings."""
    out = []
    for m in messages:
        m = dict(m)
        if m.get("tool_calls"):
            calls = []
            for c in m["tool_calls"]:
                f = dict(c.get("function", {}))
                if isinstance(f.get("arguments"), str):
                    try:
                        f["arguments"] = json.loads(f["arguments"])
                    except json.JSONDecodeError:
                        pass
                calls.append({"type": "function", "function": f})
            m["tool_calls"] = calls
        if m.get("content") is None:
            m["content"] = ""
        out.append(m)
    return out


def answer(body):
    tools = body.get("tools") or None
    kw = {"tools": tools} if tools else {}
    ids = tok.apply_chat_template(for_template(body["messages"]), add_generation_prompt=True, return_tensors="pt", return_dict=True, **kw)
    with lock, torch.no_grad():
        out = model.generate(**ids, max_new_tokens=args.max_new, do_sample=False, pad_token_id=tok.eos_token_id)
    n_in = int(ids["input_ids"].shape[1])
    text = tok.decode(out[0, n_in:], skip_special_tokens=False).replace("<|im_end|>", "").replace("<|endoftext|>", "").strip()
    calls = []
    for i, m in enumerate(re.finditer(r"<tool_call>\s*(.*?)\s*(?:</tool_call>|$)", text, re.S)):
        try:
            c = json.loads(m.group(1))
            calls.append({"id": f"call_{int(time.time() * 1000)}_{i}", "type": "function", "function": {"name": c.get("name"), "arguments": json.dumps(c.get("arguments", {}))}})
        except (json.JSONDecodeError, AttributeError):
            calls.append({"id": f"call_{int(time.time() * 1000)}_{i}", "type": "function", "function": {"name": "", "arguments": m.group(1)}})
    content = re.sub(r"<tool_call>.*", "", text, flags=re.S).strip() if calls else text
    msg = {"role": "assistant", "content": content or None, **({"tool_calls": calls} if calls else {})}
    usage = {"prompt_tokens": n_in, "completion_tokens": int(out.shape[1]) - n_in}
    return {"object": "chat.completion", "model": args.model, "choices": [{"index": 0, "message": msg, "finish_reason": "tool_calls" if calls else "stop"}], "usage": usage}


class H(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
            data = json.dumps(answer(body)).encode()
            self.send_response(200)
        except Exception as e:  # noqa: BLE001 - a local tool: say what went wrong
            data = json.dumps({"error": str(e)}).encode()
            self.send_response(400)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *a):
        pass


print(f"serving {args.model} on http://127.0.0.1:{args.port}/v1/chat/completions", flush=True)
ThreadingHTTPServer(("127.0.0.1", args.port), H).serve_forever()
