"""
A byte-level BPE tokenizer, trained from scratch on Alice in Wonderland.

The same algorithm GPT-2 and GPT-4o use: start from the 256 byte values,
count every pair of neighbours, glue the commonest pair into a new token,
repeat. Then it measures what the chapter's game shows: how short new pages
get, how many learned tokens are rare, and what the same chapter costs in
French and German.

Standard library only. Downloads three public-domain books from Project
Gutenberg the first time (about 550 KB). Takes about a minute.

    python3 build-a-tokenizer.py
"""

import re
import urllib.request
from collections import Counter
from pathlib import Path

BOOKS = {
    "en": "https://www.gutenberg.org/cache/epub/11/pg11.txt",
    "fr": "https://www.gutenberg.org/cache/epub/55456/pg55456.txt",
    "de": "https://www.gutenberg.org/cache/epub/19778/pg19778.txt",
}
# GPT-2's pre-tokenizer, written for Python's own re module: merges never
# cross these boundaries, so " the" can become a token but "e t" cannot.
PRE = re.compile(r"""'s|'t|'re|'ve|'m|'ll|'d| ?[^\W\d_]+| ?\d+| ?(?:[^\s\w]|_)+|\s+(?!\S)|\s+""")
STOPS = [0, 50, 200, 500, 1000, 2000]
RARE = 10


def fetch(lang):
    path = Path(f"alice-{lang}.txt")
    if not path.exists():
        with urllib.request.urlopen(BOOKS[lang]) as r:
            path.write_bytes(r.read())
    return path.read_text(encoding="utf-8").replace("\r\n", "\n")


def between(raw, start, end):
    a = raw.index(start)
    b = raw.index(end, a + len(start))
    text = re.sub(r"\[Illustration[^\]]*\]", " ", raw[a:b])
    return re.sub(r"\s+", " ", text).strip()


en, fr, de = fetch("en"), fetch("fr"), fetch("de")
book = between(en, "CHAPTER I.\n", "*** END OF THE PROJECT GUTENBERG EBOOK")
split = int(len(book) * 0.9)
train, new = book[:split], book[split:]
chapter = {
    "en": between(en, "CHAPTER XII.\nAlice", "THE END"),
    "fr": between(fr, "CHAPITRE XII.", "FIN."),
    "de": between(de, "Zwölftes Kapitel.", "End of Project Gutenberg"),
}

# --- training ----------------------------------------------------------------

words = Counter(PRE.findall(train))
pieces = [[list(w.encode("utf-8")), n] for w, n in words.items()]
merges = []  # (a, b): token 256 + i is a followed by b

while True:
    pairs = Counter()
    for ids, n in pieces:
        for a, b in zip(ids, ids[1:]):
            pairs[a, b] += n
    if not pairs:
        break
    # The commonest pair; ties go to the smaller pair of ids.
    (a, b), count = min(pairs.items(), key=lambda kv: (-kv[1], kv[0]))
    if count < 2:
        break
    new_id = 256 + len(merges)
    merges.append((a, b))
    for piece in pieces:
        ids, out, i = piece[0], [], 0
        while i < len(ids):
            if i + 1 < len(ids) and ids[i] == a and ids[i + 1] == b:
                out.append(new_id)
                i += 2
            else:
                out.append(ids[i])
                i += 1
        piece[0] = out

print(f"{len(merges)} merges before no pair occurs twice")

# --- encoding ----------------------------------------------------------------


def encoder(k):
    """Encodes with the first k merges, lowest rank first, as GPT-2 does."""
    rank = {pair: i for i, pair in enumerate(merges[:k])}
    cache = {}

    def word(w):
        if w not in cache:
            ids = list(w.encode("utf-8"))
            while True:
                found = [(rank[p], i) for i, p in enumerate(zip(ids, ids[1:])) if p in rank]
                if not found:
                    break
                r, i = min(found)
                ids[i : i + 2] = [256 + r]
            cache[w] = ids
        return cache[w]

    return lambda text: [t for w in PRE.findall(text) for t in word(w)]


for k in STOPS + [len(merges)]:
    code = encoder(k)
    seen = Counter(code(train))
    rare = sum(1 for t in range(256, 256 + k) if seen[t] < RARE)
    fresh = 100 * len(code(new)) / len(new)
    print(f"{k:5} merges: {fresh:5.1f} tokens per 100 characters on new pages, {rare} of {k} learned tokens rare")

code = encoder(1000)
cost = {lang: len(code(text)) for lang, text in chapter.items()}
for lang in ["fr", "de"]:
    print(f"chapter XII in {lang}: {cost[lang] / cost['en']:.2f} times the tokens of English")
