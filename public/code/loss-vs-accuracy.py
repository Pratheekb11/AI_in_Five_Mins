"""Loss, accuracy and the cut-off, on a real spam filter, in plain Python.

AI in Five, AI engineer chapter 5. No libraries. Run: python3 loss-vs-accuracy.py

Downloads the SMS Spam Collection (UCI, about 200 KB, once), makes the same
80/20 split as the page, trains naive Bayes, and prints what the page shows:
accuracy and loss, the five texts that cost the most loss, and the cut-off
table. Expect 98.65% accuracy and a loss of about 0.099.
"""
import io
import math
import os
import re
import urllib.request
import zipfile

URL = "https://archive.ics.uci.edu/static/public/228/sms+spam+collection.zip"
FILE = "SMSSpamCollection"

if not os.path.exists(FILE):
    with zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(URL).read())) as z:
        z.extract(FILE)

rows = []
for line in open(FILE, encoding="utf-8"):
    label, _, body = line.strip().partition("\t")
    if label in ("ham", "spam"):
        rows.append((1 if label == "spam" else 0, body))

# The site's split: a seeded shuffle, the first 80% to train on.
state = 20260802
def rand():
    global state
    state = (state * 1664525 + 1013904223) % 2**32
    return state / 2**32
order = list(range(len(rows)))
for i in range(len(order) - 1, 0, -1):
    j = int(rand() * (i + 1))
    order[i], order[j] = order[j], order[i]
cut = int(len(order) * 0.8)
train, test = [rows[i] for i in order[:cut]], [rows[i] for i in order[cut:]]

def words(body):
    return re.findall(r"[a-z£$']+|\d+", body.lower())

# Naive Bayes: how often each word appears in spam and in real texts.
counts, totals, docs = [{}, {}], [0, 0], [0, 0]
for y, body in train:
    docs[y] += 1
    for w in words(body):
        counts[y][w] = counts[y].get(w, 0) + 1
        totals[y] += 1
vocab = set(counts[0]) | set(counts[1])

def p_spam(body):
    score = []
    for c in (0, 1):
        s = math.log(docs[c] / len(train))
        for w in words(body):
            if w in vocab:
                s += math.log((counts[c].get(w, 0) + 1) / (totals[c] + len(vocab)))
        score.append(s)
    return 1 / (1 + math.exp(min(700, score[0] - score[1])))

def loss(y, p):
    # cross-entropy: minus the log of the probability put on the truth
    on_truth = p if y else 1 - p
    return -math.log(max(on_truth, 1e-12))

scored = [(y, p_spam(body), body) for y, body in test]
right = sum((p > 0.5) == bool(y) for y, p, _ in scored)
mean = sum(loss(y, p) for y, p, _ in scored) / len(scored)
print(f"{len(test)} held-out texts: accuracy {right / len(test):.2%}, loss {mean:.3f}\n")

# Habit 1: sort by loss and read the top before touching the model.
# (Some spam in this collection is sexual; those texts are left out of the printout.)
ADULT = re.compile(r"sex|horny|naked|nude|virgin|xxx|porn|dirty|hot to|babe|girls|lapdanc", re.I)
ranked = sorted(scored, key=lambda t: -loss(t[0], t[1]))
print("The five costliest texts:")
for y, p, body in [t for t in ranked if not ADULT.search(t[2])][:5]:
    print(f"  loss {loss(y, p):5.2f}  {'spam' if y else 'real'}, p(spam) {p:.2g}  {body[:70]}")

# Habit 2: the cut-off is a choice. Price the two mistakes for the job.
spam = sum(y for y, _, _ in scored)
print("\ncut-off  caught  real flagged  accuracy   delete unseen   scam banner")
for c in (0.1, 0.2, 0.3, 0.5, 0.6, 0.8, 0.9, 0.99, 0.999):
    caught = sum(1 for y, p, _ in scored if y and p > c)
    flagged = sum(1 for y, p, _ in scored if not y and p > c)
    acc = (caught + (len(test) - spam) - flagged) / len(test)
    delete = (spam - caught) + 10 * flagged   # a lost real text costs 10 spam
    banner = 5 * (spam - caught) + flagged    # a missed scam costs 5 needless banners
    print(f"{c:7}  {caught:3}/{spam}  {flagged:12}  {acc:8.2%}  {delete:14}  {banner:12}")

# Try it: which cut-off is cheapest for each job, and which has the best
# accuracy? Then sort by loss on your own model's data.
