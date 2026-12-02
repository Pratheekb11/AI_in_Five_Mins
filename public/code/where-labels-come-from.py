"""Where labels come from: the three kinds, in plain Python.

AI in Five, AI engineer chapter 4. No libraries. Run: python3 where-labels-come-from.py
"""

# 1. Supervised: a person wrote the answer next to each example.
labelled = [
    ("WINNER! Claim your free prize now", "spam"),
    ("Are we still on for lunch?", "ham"),
    ("URGENT: your account has been selected", "spam"),
    ("Running late, be there in ten", "ham"),
]
print("supervised: each example arrives with an answer a person gave")
for text, label in labelled:
    print(f"  {label:4}  <-  {text}")

# 2. Self-supervised: the answer is hidden in the data itself.
#    Every word is the label for the words before it. Nobody wrote these.
text = (
    "Alice was beginning to get very tired of sitting by her sister on the bank, "
    "and of having nothing to do"
)
words = text.split()
pairs = [(" ".join(words[:i]), words[i]) for i in range(1, len(words))]
print("\nself-supervised: next-word pairs, made from one sentence")
for context, answer in pairs[:5]:
    print(f"  {context!r:45} -> {answer}")
print(f"  ... {len(pairs)} free labels from {len(words)} words")

# Scale that up: every word of every text is a label, so a language model
# trained on a trillion words gets about a trillion of them, for free.
for n in (len(words), 1_000_000, 6_000_000_000):
    print(f"  {n:>16,} words -> {n - 1:>16,} next-word labels")

# 3. Unsupervised: no answers at all. k-means puts each point in the group
#    whose centre is nearest, moves each centre to the middle of its group,
#    and repeats. It finds groups; it cannot know what you wanted them to mean.
points = [1.0, 1.2, 0.8, 5.0, 5.3, 4.9, 9.1, 8.8]
centres = [points[0], points[3]]  # two groups, started on two of the points
for step in range(10):
    groups = [[], []]
    for p in points:
        nearest = min(range(2), key=lambda k: abs(p - centres[k]))
        groups[nearest].append(p)
    new = [sum(g) / len(g) for g in groups]
    if new == centres:
        break
    centres = new
print("\nunsupervised: k-means, two groups, no labels")
print(f"  settled after {step + 1} passes: centres {[round(c, 2) for c in centres]}")
print(f"  groups {groups}")
print("  three clumps, asked for two: it splits them anyway, and nobody told it which split you meant")

# Try it: ask for three groups (start a third centre on points[6]) and watch
# the clumps come apart. Then label one point in each group by hand: that is
# what "a person still names the groups" means.
