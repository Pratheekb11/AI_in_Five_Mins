"""
How a chat model is made: a base model and the same model after chat
training, side by side.

    pip install torch transformers
    python how-a-chat-model-is-made.py
    python how-a-chat-model-is-made.py "Why is the sky blue?"

It downloads Qwen2.5-0.5B (the base model) and Qwen2.5-0.5B-Instruct (the
same model after chat training) from Hugging Face, about 1 GB each, then:

  1. how far chat training moved the weights, overall
  2. the chat model answers your question with its chat template, always
     taking its top choice (no sampling, no repetition penalty),
     and each token is marked by where the base model ranked it:
       plain     the base model's first choice too
       {braces}  its second or third choice
       [square]  further down its list
  3. once the answer is done, each model's chance of stopping there
"""

import sys

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

BASE = "Qwen/Qwen2.5-0.5B"
CHAT = "Qwen/Qwen2.5-0.5B-Instruct"
QUESTION = sys.argv[1] if len(sys.argv) > 1 else "Is beauty objective or subjective?"

torch.set_grad_enabled(False)
tok = AutoTokenizer.from_pretrained(CHAT)
base = AutoModelForCausalLM.from_pretrained(BASE, torch_dtype=torch.float32).eval()
chat = AutoModelForCausalLM.from_pretrained(CHAT, torch_dtype=torch.float32).eval()

# 1. How far the weights moved: the size of all the changes against the size of the weights.
diff2 = base2 = 0.0
same = total = 0
chat_params = dict(chat.named_parameters())
for name, b in base.named_parameters():
    c = chat_params[name]
    diff2 += ((c - b) ** 2).sum().item()
    base2 += (b**2).sum().item()
    same += (c == b).sum().item()
    total += b.numel()
print(f"weights moved {100 * (diff2 / base2) ** 0.5:.2f}% overall; {100 * same / total:.2f}% of {total:,} numbers unchanged")

# 2. The chat model answers, with its template.
prompt = tok.apply_chat_template([{"role": "user", "content": QUESTION}], tokenize=False, add_generation_prompt=True)
enc = tok(prompt, return_tensors="pt")
ids = enc.input_ids
# The Instruct model's generation config asks for a repetition penalty of 1.1; turn it off.
out = chat.generate(**enc, max_new_tokens=1024, do_sample=False, repetition_penalty=1.0, top_p=None, top_k=None, temperature=None)
END = tok.convert_tokens_to_ids("<|im_end|>")
EOT = tok.convert_tokens_to_ids("<|endoftext|>")
answer = out[0, ids.shape[1] :].tolist()
stopped = bool(answer) and answer[-1] in (END, EOT)
if stopped:
    answer = answer[:-1]

# The base model reads the same template and answer; rank each of the chat model's tokens.
full = torch.tensor([ids[0].tolist() + answer])
logits = base(full).logits[0]
start = ids.shape[1] - 1
marked, kinds = [], [0, 0, 0]
for j, t in enumerate(answer):
    row = logits[start + j]
    rank = int((row > row[t]).sum())
    piece = tok.decode([t])
    k = 0 if rank == 0 else 1 if rank < 3 else 2
    kinds[k] += 1
    marked.append(piece if k == 0 else "{" + piece + "}" if k == 1 else "[" + piece + "]")
print(f"\nQ: {QUESTION}\n")
print("".join(marked))
n = max(len(answer), 1)
print(f"\n{n} tokens: {100 * kinds[0] / n:.1f}% first choice, {100 * kinds[1] / n:.1f}% second or third, {100 * kinds[2] / n:.1f}% further down")

# 3. Once the answer is done: each model's chance for the next token being a stop.
if stopped:
    p_base = torch.softmax(logits[-1], -1)
    p_chat = torch.softmax(chat(full).logits[0, -1], -1)
    print(f"chat model, end of turn:   {100 * p_chat[END].item():.2f}%")
    print(f"base model, end of turn:   {100 * p_base[END].item():.2e}%")
    print(f"base model, end of text:   {100 * p_base[EOT].item():.2f}%   (its first choice: {tok.decode([int(p_base.argmax())])!r})")
else:
    print("the answer hit the 1,024-token limit before it stopped")
