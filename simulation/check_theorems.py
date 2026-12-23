"""Numerical checks of every result in Part 4 of the PDF. Seeded; writes results/theorem_checks.json.
A check that passes is evidence, not a proof. The proofs are in the PDF."""
import json, math, itertools, random
from fractions import Fraction as F
from collections import OrderedDict
import numpy as np, sympy as sp

rng = random.Random(20261223); nrng = np.random.default_rng(20261223)
OUT = OrderedDict()
def share(R, C, J): return J if R == 0 else min(J, J * C // R)
def pay(rs, C, J):
    j = share(sum(rs), C, J); return [r * j // J for r in rs], j
def rec(k, trials, ok, **kw): OUT[k] = dict(trials=trials, passed=bool(ok), **kw); print(k, OUT[k])

# 1 solvency, exhaustive on small values then random large ones
ok, n = True, 0
for J in (1, 2, 5, 20, 256):
    for rs in itertools.product(range(5), repeat=3):
        for C in range(14):
            p, _ = pay(rs, C, J); n += 1; ok &= sum(p) <= C and all(0 <= a <= b for a, b in zip(p, rs))
for _ in range(100000):
    rs = [rng.randrange(10**9) for _ in range(rng.randint(1, 8))]; C = rng.randrange(2 * 10**9); J = rng.choice((20, 100, 256, 1024))
    p, _ = pay(rs, C, J); n += 1; ok &= sum(p) <= C and all(a <= b for a, b in zip(p, rs))
rec('T1_solvency', n, ok)

# 1b binary search equals the definition
def bits(R, C, m):
    lim = min(C, R) << m; acc = j = 0
    for k in range(m, -1, -1):
        if acc + (R << k) <= lim: acc += R << k; j += 1 << k
    return min(j, 1 << m), acc
ok, n = True, 0
for m in (1, 2, 4, 8):
    for R in range(0, 60):
        for C in range(0, 70):
            j, acc = bits(R, C, m); n += 1
            brute = max(t for t in range((1 << m) + 1) if t * R <= (1 << m) * C)
            ok &= j == brute and (acc >> m) <= C
rec('T1b_binary_search', n, ok)

# 2 idle cash
ok, worst, n = True, 0, 0
for _ in range(200000):
    J = rng.choice((5, 20, 64, 256)); rs = [rng.randrange(1, 10**6) for _ in range(rng.randint(1, 6))]; R = sum(rs); C = rng.randrange(0, 2 * R)
    p, j = pay(rs, C, J); idle = min(C, R) - sum(p); b = F(R, J) + len(rs); ok &= idle < b; worst = max(worst, float(idle / b)); n += 1
rec('T2_idle_cash', n, ok, largest_fraction_of_bound=round(worst, 4))

# 3 zero-share trap and self-release
ex, j = pay([1000, 1000], 7, 256); ok = j == 0 and sum(ex) == 0
for _ in range(20000):
    R = rng.randrange(1, 10**6); J = 256; ok &= (share(R, rng.randrange(0, 10**4), J) >= 0)
    C = rng.randrange(0, 10**4); ok &= (share(R, C, J) == 0) == (R > J * C)
rec('T3_zero_share', 20001, ok, example='R=2000, C=7, J=256 gives j=0')

# 4 order, 5 splitting
ok4 = ok5 = True; gain = 0
for _ in range(50000):
    J = 256; rs = [rng.randrange(1, 10**5) for _ in range(5)]; C = rng.randrange(0, 5 * 10**5)
    p, _ = pay(rs, C, J); perm = list(range(5)); rng.shuffle(perm); q, _ = pay([rs[i] for i in perm], C, J)
    ok4 &= all(q[a] == p[i] for a, i in enumerate(perm))
    k = rng.randint(2, 6); cuts = sorted(rng.randrange(0, rs[0] + 1) for _ in range(k - 1)); parts = [b - a for a, b in zip([0] + cuts, cuts + [rs[0]])]
    s, _ = pay(parts + rs[1:], C, J); ok5 &= sum(s[:k]) <= p[0]
rec('T4_order', 50000, ok4); rec('T5_splitting', 50000, ok5)

# 6 Lipschitz constant 2 in l1, and jumps of the stepped map
mx = 0
for _ in range(200000):
    n = rng.randint(1, 6); r = nrng.random(n) * nrng.choice([.01, 1, 5]); h = nrng.normal(size=n) * 10 ** nrng.uniform(-6, 0); s = np.maximum(r + h, 0); C = nrng.uniform(0.01, 3)
    f = lambda v: v * min(1, C / v.sum()) if v.sum() > 0 else v * 0
    d = np.abs(r - s).sum(); mx = max(mx, np.abs(f(r) - f(s)).sum() / d if d > 0 else 0)
# sharp case: one tiny request next to one large one
n_ = 10**6; tight = 2 * (1 - 1 / n_)
rec('T6_lipschitz', 200000, mx <= 2 + 1e-9, largest_ratio_seen=round(float(mx), 4), limit_case=tight)

# 7 first come first served against equal share, equal requests
n, m, r = 20, 6, 1.0; T = 200000
got = nrng.random((T, n)).argsort(1)[:, 0] < m
rec('T7_variance', T, abs(got.mean() - m / n) < .005 and abs(got.var() - m / n * (1 - m / n)) < .005, mean=round(float(got.mean()), 4), exact_mean=m / n, var=round(float(got.var()), 4), exact_var=round(m / n * (1 - m / n), 4))

# 8 clearing over rounds
D = [1.0]; [D.append(D[-1] * (1 - .25)) for _ in range(40)]
E_ = [1.0]; [E_.append(E_[-1] * (1 - 1 / (t + 2) ** 2)) for t in range(200000)]
rec('T8_decay', 2, abs(D[-1] - .75 ** 40) < 1e-12 and abs(E_[-1] - .5) < 1e-4, summable_example_limit=round(E_[-1], 5))

# 8b finishing time: paid in full exactly when total cash received covers the debt (dust below n units per round)
ok = True
for _ in range(20000):
    J = 256; rs = [rng.randrange(1, 10**7) for _ in range(5)]; D0 = sum(rs); C = rng.randrange(0, D0); inc = rng.randrange(D0 // 40 + 1, D0); S = C; t = 0
    while sum(rs) and t < 200:
        p, j = pay(rs, C, J); short = S < D0; C -= sum(p); rs = [a - b for a, b in zip(rs, p)]; ok &= (sum(rs) > 0) == short
        S += inc; C += inc; t += 1
    ok &= sum(rs) == 0
rec('T8b_finish', 20000, ok)
a1, j1 = pay([128, 128], 100, 256); a2, j2 = pay([129, 128], 100, 256); rec('T6b_jump', 1, (a1, j1, a2, j2) == ([50, 50], 100, [49, 49], 99))

# 9 negative results
a, _ = pay([10, 90], 50, 256); b, _ = pay([60, 90], 50, 256)
def uniform(d, C):
    if sum(d) <= C: return list(map(F, d))
    d = list(map(F, d)); lo = F(0); left = F(C); act = sorted(range(len(d)), key=lambda i: d[i]); out = [F(0)] * len(d); k = len(d)
    for i in act:
        out[i] = min(d[i], left / k); left -= out[i]; k -= 1
    return out
u1 = uniform([60, 60], 60); u2 = uniform([30, 30, 60], 60)
rec('T9_negative', 3, b[0] > a[0] and u2[0] + u2[1] > u1[0], overask_truth=a[0], overask_lie=b[0], uniform_one_wallet=str(u1[0]), uniform_two_wallets=str(u2[0] + u2[1]))

# 10 leakage and the all-but-one attacker
ok = True; widths = []
for _ in range(20000):
    J = 256; v = rng.randrange(1, 10**6); C = rng.randrange(10**5, 10**6); known = rng.randrange(1, 10**6); j = share(known + v, C, J)
    if 0 < j < J:
        hi = F(J * C, j) - known; lo = F(J * C, j + 1) - known; ok &= lo < v <= hi; widths.append(float((hi - lo) / v))
rec('T10_probe', 20000, ok, median_relative_width_after_one_round=round(float(np.median(widths)), 4))

# 11 freeze timing
a_, L, D_ = 1 / 30, 60, 90
U = nrng.uniform(0, L, 10**6); X = nrng.exponential(1 / a_, 10**6)
sim = float((X <= L - U).mean()); ex = 1 - (1 - math.exp(-a_ * L)) / (a_ * L)
sim2 = float((X <= D_).mean())
rec('T11_freeze', 10**6, abs(sim - ex) < .003 and abs(sim2 - (1 - math.exp(-a_ * D_))) < .003, uniform_theft=round(sim, 4), exact=round(ex, 4), last_second_no_cooling=0, last_second_cooling=round(sim2, 4))

# 13a value of hiding when asking for more is free, or costs c per extra unit (B fixed, large)
def best(d, S, C, c, cap):
    g = np.linspace(0, cap, 4001); p = g * np.minimum(1, C / (S + g)) if S > 0 else np.minimum(g, C)
    v = np.minimum(p, d) - c * np.maximum(p - d, 0) - 0 * g; return g[np.flatnonzero(v >= v.max() - 1e-9)[0]], v.max()
d, C, cap = 10, 50, 200
rows = []
S_vals = [20, 60, 120, 240]
for c in (0, 1 / 256, .05, .5):
    g = np.linspace(0, cap, 4001)
    V = np.array([np.minimum(g * np.minimum(1, C / (S + g)), d) - c * np.maximum(g * np.minimum(1, C / (S + g)) - d, 0) for S in S_vals])
    informed = V.max(1).mean(); blind = V.mean(0).max(); rows.append(dict(cost=c, informed=round(float(informed), 4), blind=round(float(blind), 4), value_of_seeing=round(float(informed - blind), 4)))
rec("T13_value_of_seeing", 4, abs(rows[0]['value_of_seeing']) < 1e-9 and all(r['value_of_seeing'] > 0 for r in rows[1:]), rows=rows)

# 13b cascade threshold model
from math import erf
Fb = lambda x, mu=.35, sd=.15: .5 * (1 + erf((x - mu) / (sd * 2 ** .5)))
def fix(s): 
    x = s
    for _ in range(10000): x = s + (1 - s) * Fb(x)
    return x
tab = [dict(s=s, visible=round(fix(s), 4), hidden_no_extra_fear=round(s + (1 - s) * Fb(0), 4), breakeven_fear=round(fix(s), 4)) for s in (.02, .05, .10, .15, .20, .30)]
rec('T13b_cascade', len(tab), all(t['visible'] >= t['hidden_no_extra_fear'] for t in tab), rows=tab)

# symbolic check used in Theorem 6 and 2
x, y, c = sp.symbols('x y c', positive=True); f = x * c / (x + y); g = y * c / (x + y)
rec('SYM_l1_column_sum', 1, sp.simplify(sp.diff(f, x) - sp.diff(g, x) - 2 * c * y / (x + y) ** 2) == 0)
assert all(v['passed'] for v in OUT.values())
json.dump(OUT, open('results/theorem_checks.json', 'w'), indent=1)
print('ALL PASS', sum(v['trials'] for v in OUT.values()))
