"""Neurons, layers, and why you need a bend. Plain Python, no libraries.

1. Three straight-line layers, stacked, collapse into one straight line.
2. Put a ReLU between them and the line can bend.
3. Four ReLU neurons draw England's 2026/27 income tax exactly.
"""


def relu(z):
    return max(0.0, z)


# 1. Stacked lines. Each layer is y = w * x + b. Feed one into the next...
layers = [(2.0, 1.0), (-0.5, 3.0), (4.0, -2.0)]


def stacked(x):
    for w, b in layers:
        x = w * x + b
    return x


# ...and multiply it out: one w, one b. Same answer for every x.
W, B = 1.0, 0.0
for w, b in layers:
    W, B = w * W, w * B + b
print(f"three stacked layers = one line: y = {W:g}x {'+' if B >= 0 else '-'} {abs(B):g}")
for x in [-3.0, 0.0, 2.5, 10.0]:
    print(f"  x = {x:5}: stacked {stacked(x):+8.2f}   one line {W * x + B:+8.2f}")


# 2. A ReLU between layers. relu(x) + relu(-x) is |x|: one bend, at 0.
print("\nwith a bend: relu(x) + relu(-x)")
for x in [-2.0, -1.0, 0.0, 1.0, 2.0]:
    print(f"  x = {x:+.0f}: {relu(x) + relu(-x):.0f}")


# 3. England's income tax, 2026/27 rates. The rule from gov.uk:
def tax(income):
    allowance = max(0.0, 12570 - max(0.0, income - 100000) / 2)
    taxable = max(0.0, income - allowance)
    return (0.20 * min(taxable, 37700)
            + 0.40 * max(0.0, min(taxable, 125140) - 37700)
            + 0.45 * max(0.0, taxable - 125140))


# Four neurons, one per kink. Each adds the CHANGE in the rate from its kink on:
# 0 -> 20% at 12,570; 20 -> 40% at 50,270; 40 -> 60% at 100,000 (the lost
# allowance); 60 -> 45% at 125,140.
NEURONS = [(0.20, 12570), (0.20, 50270), (0.20, 100000), (-0.15, 125140)]


def net(income):
    return sum(w * relu(income - kink) for w, kink in NEURONS)


worst = max(abs(net(x) - tax(x)) for x in range(0, 300001, 10))
print(f"\nfour ReLU neurons vs the tax rule, every £10 to £300,000: worst gap £{worst:.6f}")
for x in [20000, 60000, 110000, 150000]:
    print(f"  £{x:,}: rule £{tax(x):,.2f}   network £{net(x):,.2f}")
