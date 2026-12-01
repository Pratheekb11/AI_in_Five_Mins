"""Loss, accuracy, and the cut-off, in plain Python.

AI in Five, AI engineer chapter 5. No libraries. Run: python3 loss-vs-accuracy.py

The numbers are measured: spam filters trained on the SMS Spam Collection and
scored on the same 1,115 held-back texts as the page.
"""
import math

# 1. Three held-out texts: (is it spam?, the word filter's spam probability).
texts = [
    (1, 0.9999),  # "You have WON a guaranteed £1000 cash or a £2000 pr"
    (1, 0.6443),  # "Reminder: You have not downloaded the content you "
    (1, 0.0006958),  # "Do you ever notice that when you're driving, anyon"
]


def accuracy(rows):
    return sum((p > 0.5) == bool(y) for y, p in rows) / len(rows)


def loss(y, p):
    # cross-entropy: minus the log of the probability put on the truth
    return -math.log(p if y else 1 - p)


for y, p in texts:
    print(f"spam={y}  p={p:<10}  right side={(p > 0.5) == bool(y)!s:5}  loss {loss(y, p):.2f}")
print(f"accuracy {accuracy(texts):.0%}, average loss {sum(loss(y, p) for y, p in texts) / len(texts):.2f}")
print("accuracy counts the third text as one mistake; loss charges it most of the total\n")

# 2. Naive Bayes at different cut-offs: (flag when p is over this, spam caught, real texts flagged).
SPAM, REAL = 156, 959
cuts = [
    (0.5, 145, 4),
    (0.8, 142, 0),
    (0.9, 142, 0),
    (0.99, 138, 0),
    (0.999, 135, 0),
]
for cut, caught, false_alarms in cuts:
    acc = (caught + REAL - false_alarms) / (SPAM + REAL)
    precision = caught / (caught + false_alarms)  # of what it flags, how much is spam
    recall = caught / SPAM  # of the spam, how much it flags
    print(f"cut {cut:<6} accuracy {acc:.2%}  precision {precision:.1%}  recall {recall:.1%}  real flagged {false_alarms}")

# Try it: which cut-off would you use to delete texts unseen? To fill a folder
# someone skims weekly? Then work out by hand what one spam text costs at p = 0.0007.
