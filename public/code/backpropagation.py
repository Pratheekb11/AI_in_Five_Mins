"""
Backpropagation, with the engine in about 45 lines: a tiny automatic-differentiation engine in
the shape of Andrej Karpathy's micrograd (github.com/karpathy/micrograd).

Every Value remembers which Values made it and how. backward() walks the graph
from the output back to the knobs, and each step applies one local rule:
  add:       pass the blame through unchanged
  multiply:  hand each input the other one's value times the blame
  tanh:      multiply the blame by 1 - out**2
Blame is ADDED (+=), so a value used twice collects both shares. That is also
why you must zero the blame once per training step.

Run: python3 backpropagation.py   (no libraries needed)
"""
import math


class Value:
    def __init__(self, data, inputs=(), label=""):
        self.data = data
        self.grad = 0.0              # the blame: d(output) / d(this)
        self._inputs = inputs
        self._backward = lambda: None
        self.label = label

    def __add__(self, other):
        out = Value(self.data + other.data, (self, other))
        def _backward():
            self.grad += out.grad
            other.grad += out.grad
        out._backward = _backward
        return out

    def __mul__(self, other):
        out = Value(self.data * other.data, (self, other))
        def _backward():
            self.grad += other.data * out.grad
            other.grad += self.data * out.grad
        out._backward = _backward
        return out

    def tanh(self):
        t = math.tanh(self.data)
        out = Value(t, (self,))
        def _backward():
            self.grad += (1 - t * t) * out.grad
        out._backward = _backward
        return out

    def backward(self):
        order, seen = [], set()
        def visit(v):                      # every input before what uses it
            if v not in seen:
                seen.add(v)
                for i in v._inputs:
                    visit(i)
                order.append(v)
        visit(self)
        self.grad = 1.0                    # the output's blame on itself
        for v in reversed(order):
            v._backward()


def neuron(w1v):
    x1, w1 = Value(2.0, label="x1"), Value(w1v, label="w1")
    x2, w2 = Value(0.0, label="x2"), Value(1.0, label="w2")
    b = Value(6.881373587019543, label="b")
    o = (x1 * w1 + x2 * w2 + b).tanh()
    return o, [x1, w1, x2, w2, b]


o, leaves = neuron(-3.0)
o.backward()
print(f"output {o.data:.4f}")
for v in leaves:
    print(f"  blame on {v.label:2s} = {v.grad:+.4f}")

# The check: nudge w1 and measure. It should move by about blame x nudge.
h = 0.01
o2, _ = neuron(-3.0 + h)
print(f"nudge w1 by {h}: output moves {o2.data - o.data:+.4f}, predicted {leaves[1].grad * h:+.4f}")

# Used twice: a appears in both products, so its blames add up (b + c).
a, b2, c = Value(3.0), Value(-2.0), Value(5.0)
y = a * b2 + a * c
y.backward()
print(f"a used twice: blame {a.grad:+.1f} = b + c = {b2.data + c.data:+.1f}")

# Forget to zero, the way it really happens: two training steps, each on a
# fresh graph from a new input, and the knob's blame is never reset.
w = Value(0.5, label="w")
for step, x in enumerate([2.0, 3.0], start=1):
    y = w * Value(x)            # a new graph each step
    y.backward()                # adds to w.grad; nothing clears it
    print(f"step {step}, input {x}: blame on w {w.grad:+.1f} (should be {x:+.1f})")
    w.data -= 0.1 * w.grad      # the step itself, pushed by the stale blame too
# Step 2 is pushed by both inputs' blame. Zero it once per optimizer step:
# w.grad = 0 here, optimizer.zero_grad() in PyTorch. Skipping it on purpose,
# to sum several small batches before one step, is gradient accumulation.
