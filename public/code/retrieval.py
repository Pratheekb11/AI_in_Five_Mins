# Retrieval: test how well a search finds the passages that answer your questions, before any model reads them.
# From AI in Five, chapter 21 of the AI engineer track.
#
#   Python 3.9 or newer. Keyword search needs nothing else.
#   python retrieval.py                                        # a tiny built-in example, to see what it prints
#   python retrieval.py docs/ questions.txt                    # your documents and questions: found at a budget, by piece size, keyword search
#   python retrieval.py docs/ questions.txt --meaning          # and meaning search, and both together (pip install sentence-transformers; 90 MB)
#   python retrieval.py docs/ questions.txt --meaning --reorder   # and a cross-encoder that reorders the first 30 (another 90 MB)
#   python retrieval.py docs/ questions.txt --sizes 64,128,256 --budget 1000 --misses 10
#
# docs: a folder of .txt or .md files (read recursively), or one such file. Each file is one document.
# questions.txt, one a line:   question | a short quote copied from the documents that answers it
#   What is the deposit for a studio? | The deposit for a studio is two months' rent
# The quote must stand in one document exactly as there, apart from line breaks and runs of spaces. Questions whose quote is not
# found are listed and left out. Write the questions in your users' words, not by copying the passage: copied words flatter keyword search.
#
# A question counts as found when one passage in the prompt holds its whole quote. "At a budget" means as many whole passages as
# fit in --budget words, so small and large pieces pay the same. Keyword search only returns pieces that share a word with the
# question, so it may send fewer. Your files are only read. Files of up to 50 MB in all.

import argparse, math, os, re, sys, time
from collections import Counter

ap = argparse.ArgumentParser(description="Measure how often a search puts the right passage in front of the model.")
ap.add_argument("docs", nargs="?", help="a folder of .txt/.md files, or one file")
ap.add_argument("questions", nargs="?", help="question | quote, one a line")
ap.add_argument("--sizes", default="32,64,128,256,512", help="piece sizes in words, separated by commas")
ap.add_argument("--overlap", type=float, default=0.0, help="share of a piece repeated at the start of the next, 0 to 0.9")
ap.add_argument("--budget", type=int, default=512, help="words of passages the prompt may hold")
ap.add_argument("--meaning", action="store_true", help="also meaning search with all-MiniLM-L6-v2, and both together")
ap.add_argument("--model", default="sentence-transformers/all-MiniLM-L6-v2", help="the model for meaning search")
ap.add_argument("--reorder", action="store_true", help="reorder the first 30 of 'both' with cross-encoder/ms-marco-MiniLM-L6-v2 (needs --meaning)")
ap.add_argument("--misses", type=int, default=5, help="questions not found to print, for the best way")
args = ap.parse_args()
try:
    sizes = sorted({int(x) for x in args.sizes.split(",") if x.strip()})
except ValueError:
    ap.error("--sizes: whole numbers separated by commas")
if not sizes or min(sizes) < 1:
    ap.error("--sizes: at least 1 word")
if not 0 <= args.overlap <= 0.9:
    ap.error("--overlap: between 0 and 0.9")
if args.budget < 1:
    ap.error("--budget: at least 1")
if args.reorder and not args.meaning:
    ap.error("--reorder needs --meaning")
if bool(args.docs) != bool(args.questions):
    ap.error("give a documents folder and a questions file, or neither")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(errors="replace")

EXAMPLE_DOCS = {
    "lease.txt": "The flat is let for twelve months from the first of the month after signing. The deposit for a studio is two months' rent, "
    "and for larger flats three months' rent. It is paid into a separate account and returned within thirty days after the keys are handed back. "
    "Pets need written permission. Small animals in cages do not. The tenant pays for electricity and internet; water and heating are in the rent. "
    "Notice is three months, in writing, to the end of a month.",
    "house-rules.txt": "Quiet hours are from ten at night to seven in the morning, and all day on public holidays. Bicycles go in the cellar, "
    "not in the stairwell. The laundry room may be booked for two hours at a time on the list beside its door. Rubbish is collected on Tuesdays; "
    "paper and glass on the first Friday of the month. Barbecues on balconies are allowed with electric grills only.",
}
EXAMPLE_QUESTIONS = [
    ("How much do I put down before moving into a one-room flat?", "The deposit for a studio is two months' rent"),
    ("When do I get my money back after I move out?", "returned within thirty days after the keys are handed back"),
    ("Can I keep a hamster?", "Small animals in cages do not"),
    ("Is heating extra?", "water and heating are in the rent"),
    ("Where should I leave my bike?", "Bicycles go in the cellar"),
    ("Which grill can I use outside?", "electric grills only"),
]

# ------------------------------------------------------------------ reading
LIMIT = 50_000_000


def read_docs(path):
    files = []
    if os.path.isdir(path):
        for root, _, names in os.walk(path):
            files += [os.path.join(root, n) for n in sorted(names) if n.lower().endswith((".txt", ".md"))]
    elif os.path.isfile(path):
        files = [path]
    else:
        sys.exit(f"Not found: {path}")
    if not files:
        sys.exit(f"No .txt or .md files in {path}")
    if sum(os.path.getsize(f) for f in files) > LIMIT:
        sys.exit("More than 50 MB of documents; take a part of them.")
    out = {}
    for f in sorted(files):
        with open(f, encoding="utf-8-sig", errors="replace") as fh:
            out[os.path.relpath(f, path) if os.path.isdir(path) else os.path.basename(f)] = fh.read()
    return out


def read_questions(path):
    rows = []
    with open(path, encoding="utf-8-sig", errors="replace") as fh:
        for n, line in enumerate(fh, 1):
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            if "|" not in line:
                sys.exit(f"{path}, line {n}: no '|' between question and quote")
            q, quote = line.split("|", 1)
            rows.append((q.strip(), quote.strip()))
    if not rows:
        sys.exit(f"No questions in {path}")
    return rows


# ------------------------------------------------------------ the evidence
def locate(docs, questions):
    """Each question's quote, at every place it stands, as (document, first word, last word); words are what whitespace separates."""
    words = {name: text.split() for name, text in docs.items()}
    flat = {name: " ".join(w) for name, w in words.items()}
    found, lost = [], []
    for q, quote in questions:
        quote_flat = " ".join(quote.split())
        hits = []
        for name, text in flat.items():
            c = text.find(quote_flat)
            while c >= 0 and quote_flat:
                first = len(text[:c].split()) - (0 if c == 0 or text[c - 1] == " " else 1)
                hits.append((name, first, len(text[: c + len(quote_flat)].split()) - 1))
                c = text.find(quote_flat, c + 1)
        (found if hits else lost).append((q, quote, hits))
    return words, found, lost


def cut(words, size, overlap):
    step = max(1, round(size * (1 - overlap)))
    out = []
    for name, w in words.items():
        for s in range(0, len(w), step):
            out.append((name, s, min(len(w), s + size)))
            if s + size >= len(w):
                break
    return out


def holds(piece, places):
    """The piece holds the quote at one of the places it stands."""
    return any(piece[0] == ev[0] and piece[1] <= ev[1] and ev[2] < piece[2] for ev in places)


# ------------------------------------------------------------------ search
TOKEN = re.compile(r"\w+")


class BM25:
    def __init__(self, texts, k1=1.2, b=0.75):
        self.k1, self.b = k1, b
        docs = [Counter(TOKEN.findall(t.lower())) for t in texts]
        self.len = [sum(c.values()) for c in docs]
        self.avg = sum(self.len) / max(1, len(self.len))
        df = Counter(w for c in docs for w in c)
        n = len(docs)
        self.idf = {w: math.log(1 + (n - f + 0.5) / (f + 0.5)) for w, f in df.items()}
        self.post = {}
        for i, c in enumerate(docs):
            for w, f in c.items():
                self.post.setdefault(w, []).append((i, f))

    def top(self, query, k=100):
        score = Counter()
        for w in set(TOKEN.findall(query.lower())):
            for i, f in self.post.get(w, ()):
                score[i] += self.idf[w] * f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * self.len[i] / self.avg))
        return [i for i, _ in score.most_common(k)]


def fuse(*lists, k=60):
    score = Counter()
    for l in lists:
        for r, i in enumerate(l):
            score[i] += 1 / (k + r + 1)
    return [i for i, _ in score.most_common(100)]


def main():
    if args.docs:
        docs, questions = read_docs(args.docs), read_questions(args.questions)
    else:
        print("No files given, so here is a tiny built-in example: two made-up documents and six questions in other words,")
        print("with a budget of 48 words and pieces of 12, 24 and 48, so that a search has something to do.\n")
        docs, questions = EXAMPLE_DOCS, EXAMPLE_QUESTIONS
        args.budget = 48
        sizes[:] = [12, 24, 48]
    words, found, lost = locate(docs, questions)
    total = sum(len(w) for w in words.values())
    print(f"{len(words)} document{'s' if len(words) != 1 else ''}, {total:,} words; {len(found)} questions whose quote was found" + (f", {len(lost)} not found:" if lost else "."))
    for q, quote, _ in lost[:10]:
        print(f"  not in the documents: {quote[:70]!r}  ({q[:50]})")
    if not found:
        sys.exit("Nothing to measure.")
    if total <= args.budget:
        print(f"\nAll {total:,} words fit in the budget of {args.budget}: send everything, no search needed. Raise --budget only if your prompt has room; lower it to see what a search would do.")
        if args.docs:
            return
    embed = rerank = None
    timing = {}
    if args.meaning:
        try:
            from sentence_transformers import SentenceTransformer, CrossEncoder
        except ImportError:
            sys.exit("--meaning needs: pip install sentence-transformers")
        embed = SentenceTransformer(args.model, device="cpu")
        if args.reorder:
            rerank = CrossEncoder("cross-encoder/ms-marco-MiniLM-L6-v2", device="cpu")
    rows, best, runner = [], None, None
    for size in sizes:
        pieces = cut(words, size, args.overlap)
        texts = [" ".join(words[n][s:e]) for n, s, e in pieces]
        if size > args.budget:
            print(f"  {size} words: larger than the budget of {args.budget}, left out.")
            continue
        keep = args.budget // size
        split = sum(not any(holds(p, ev) for p in pieces) for _, _, ev in found)
        bm = BM25(texts)
        orders = {"keywords": [bm.top(q) for q, _, _ in found]}
        seconds = timing
        if embed is not None:
            t0 = time.time()
            vec = embed.encode(texts, batch_size=64, normalize_embeddings=True, convert_to_numpy=True)
            qv = embed.encode([q for q, _, _ in found], batch_size=64, normalize_embeddings=True, convert_to_numpy=True)
            seconds[f"meaning, {size} words"] = time.time() - t0
            sims = qv @ vec.T
            orders["meaning"] = [list(map(int, (-row).argsort()[:100])) for row in sims]
            orders["both"] = [fuse(a, b) for a, b in zip(orders["keywords"], orders["meaning"])]
            long = sum(len(embed.tokenizer(t)["input_ids"]) > embed.max_seq_length for t in texts)
            if long:
                print(f"  {size} words: {long} of {len(texts)} pieces are longer than the {embed.max_seq_length} word pieces the meaning model reads; it judges them by their start.")
            if rerank is not None:
                t0 = time.time()
                ro = []
                for (q, _, _), o in zip(found, orders["both"]):
                    head = o[:30]
                    s = rerank.predict([(q, texts[j]) for j in head])
                    ro.append([head[j] for j in sorted(range(len(head)), key=lambda j: -s[j])] + o[30:])
                orders["reorder"] = ro
                seconds[f"reorder, {size} words"] = time.time() - t0
        for name, ords in orders.items():
            hits = [any(holds(pieces[i], ev) for i in o[:keep]) for o, (_, _, ev) in zip(ords, found)]
            at1 = sum(bool(o) and holds(pieces[o[0]], ev) for o, (_, _, ev) in zip(ords, found))
            row = (size, name, keep, sum(hits), at1, split, len(pieces))
            rows.append(row)
            if best is None or row[3] > best[0][3]:
                runner = best
                best = (row, hits, ords, pieces)
            elif runner is None or row[3] > runner[0][3]:
                runner = (row, hits, ords, pieces)
    n = len(found)
    print(f"\nFound at a budget of {args.budget} words (as many whole pieces as fit), of {n} questions:")
    if not rows:
        sys.exit("No piece size fits in the budget.")
    print(f"{'size':>5} {'pieces':>7}  {'search':<9} {'sent':>5} {'found':>6} {'first':>6} {'cut by a border':>16}")
    for size, name, keep, hit, at1, split, count in rows:
        print(f"{size:>5} {count:>7}  {name:<9} {min(keep, count):>5} {hit:>6} {at1:>6} {split:>16}")
    for name, sec in timing.items():
        print(f"  {name}: {sec:.1f} s in all")
    row, hits, ords, pieces = best
    ties = [r for r in rows if r[3] == row[3]]
    print(f"\nMost found: {row[0]} words, {row[1]}, {row[3]} of {n} ({100 * row[3] / n:.0f}%)" + (f"; {len(ties) - 1} other way(s) found as many." if len(ties) > 1 else "."))
    if runner is not None and runner[0][3] < row[3]:
        only_best = sum(a and not b for a, b in zip(hits, runner[1]))
        only_next = sum(b and not a for a, b in zip(hits, runner[1]))
        print(f"Against the next best ({runner[0][0]} words, {runner[0][1]}): {only_best} questions only the first found, {only_next} only the second.")
        print("  If those two counts are close, or small (under about 10 apart), the order could be luck: write more questions.")
    shown = 0
    for (q, quote, ev), ok, o in zip(found, hits, ords):
        if ok or shown >= args.misses:
            continue
        shown += 1
        top = pieces[o[0]] if o else None
        print(f"\n  missed: {q}\n    wanted: {quote[:90]}\n    first:  " + (" ".join(words[top[0]][top[1] : top[2]])[:90] if top else "(nothing)"))
    print("\nNext: give the model the passages that won, and check its answers on the same questions. Found is not yet answered.")


if __name__ == "__main__":
    main()
