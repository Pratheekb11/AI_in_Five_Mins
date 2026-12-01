"""Loss, accuracy, and the gap between them, in plain Python.

AI in Five, AI engineer chapter 5. No libraries. Run: python3 loss-vs-accuracy.py

The numbers are measured: spam filters trained on the SMS Spam Collection and
scored on the same 1,115 held-back texts as the page.
"""
import math

# 1. Three held-out texts: (is it spam?, the filter's spam probability after
#    100, 1,000 and 3,000 passes of training).
texts = [
    (1, [0.7295, 0.9519, 0.9801]),  # sure
    (0, [0.2731, 0.0456, 0.01358]),  # ham
    (1, [0.01135, 0.0006958, 0.0001209]),  # missed
]
PASSES = [100, 1000, 3000]


def accuracy(rows, k):
    return sum((p[k] > 0.5) == bool(y) for y, p in rows) / len(rows)


def loss(rows, k):
    # cross-entropy: minus the log of the probability put on the truth
    return sum(-math.log(p[k] if y else 1 - p[k]) for y, p in rows) / len(rows)


print("passes  accuracy  loss")
for k, n in enumerate(PASSES):
    print(f"{n:6}  {accuracy(texts, k):8.2f}  {loss(texts, k):.3f}")
print("accuracy never moves; loss sees every change in how sure it is")

# 2. Two filters on all 1,115 texts. Which is better depends on the job.
filters = {
    "word filter, 1,000 passes": dict(caught=137, missed=19, false_alarms=0, real=959),
    "naive Bayes": dict(caught=145, missed=11, false_alarms=4, real=959),
}
for name, f in filters.items():
    n = f["caught"] + f["missed"] + f["real"]
    acc = (f["caught"] + f["real"] - f["false_alarms"]) / n
    precision = f["caught"] / (f["caught"] + f["false_alarms"])  # of what it flags, how much is spam
    recall = f["caught"] / (f["caught"] + f["missed"])  # of the spam, how much it flags
    print(f"\n{name}: accuracy {acc:.2%}, precision {precision:.1%}, recall {recall:.1%}")
    print(f"  deletes {f['false_alarms']} real texts if it deletes on sight; lets {f['missed']} spam through")

# Try it: change the 0.5 in accuracy() to 0.9. Which texts change side?
# Then work out by hand what one text costs at p = 0.0001 when it is spam.
