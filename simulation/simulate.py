"""Seeded crisis model behind Part 9 of the PDF. These are MODEL PREDICTIONS built on assumed behaviour,
not observations. Three pools face the same savers, the same shock and the same cash:
  FCFS    pays in order of arrival, in full, until the cash is gone
  PUBLIC  equal share, every amount visible
  BLIND   equal share, amounts hidden, number of people queueing still visible
Usage: python simulate.py [runs]"""
import csv, json, sys
from multiprocessing import Pool
import numpy as np
RUNS = int(sys.argv[1]) if len(sys.argv) > 1 else 1000
BASE = dict(n=200, cash=.30, whale=.25, need=.10, crowd=.05, whale_leaves=1, whale_first=1, mu=.35, sd=.15, fear=.05, over=0., repay=.10, J=256)
MECH = ('FCFS', 'PUBLIC', 'BLIND')

def one(rng, P):
    n = P['n']; b = rng.lognormal(0, 1, n); b[0] = 0; b[1:] *= (1 - P['whale']) / b[1:].sum(); b[0] = P['whale']
    needer = rng.random(n) < P['need']; needer[0] = False
    if not needer.any(): needer[1 + rng.integers(n - 1)] = True
    need = np.where(needer, b * rng.uniform(.2, 1, n), 0.)
    theta = np.maximum(rng.normal(P['mu'], P['sd'], n), .01)          # how much exit it takes to scare each saver
    start = needer | (rng.random(n) < P['crowd']); start[0] = bool(P['whale_leaves'])
    over = rng.random(n) < P['over']; tie = rng.random(n)
    small = needer & (b <= np.quantile(b, .8))
    if not small.any(): small = needer
    res = {}
    for m in MECH:
        want = np.where(start, np.where(needer & ~over, need, b), 0.); inq = start.copy()
        while True:                                                    # fear spreads until nobody new joins
            heads = inq.mean(); value = want.sum()
            signal = heads + P['fear'] if m == 'BLIND' else max(heads, value)
            new = ~inq & (theta < signal)
            if not new.any(): break
            inq |= new; want[new] = b[new]
        left = want.copy(); needleft = np.where(small, need, 0.); cash = P['cash']; loans = 1 - cash
        out = {}
        for t in range(1, 13):
            R = left.sum()
            if m == 'FCFS':
                order = np.argsort(tie + np.where(np.arange(n) == 0, -1., 0.) * P['whale_first'])   # by default the big holder is quickest
                prev = np.cumsum(left[order]) - left[order]; pay = np.zeros(n); pay[order] = np.clip(cash - prev, 0, left[order])
            else:
                j = P['J'] if R <= cash else np.floor(P['J'] * cash / R); pay = left * j / P['J']
            if t == 1:
                act = left > 0; ratio = pay[act] / left[act]
                out['gap'] = ratio.max() - ratio.min(); out['joined'] = inq.mean(); out['asked'] = R
                out['small'] = (pay[small] / left[small]).mean(); out['worst'] = (pay[small] / left[small]).min()
                out['paid_nothing'] = (ratio < 1e-9).mean(); out['whale_got'] = pay[0]
            cash -= pay.sum(); left = left - pay
            back = min(loans, P['repay']); loans -= back; cash += back
            if left.sum() <= .05 * out['asked'] and 'rounds' not in out: out['rounds'] = t
        out.setdefault('rounds', 13); res[m] = out
    return res

KEYS = ('gap', 'small', 'worst', 'paid_nothing', 'joined', 'asked', 'whale_got', 'rounds')
def run(name, val, **kw):
    P = {**BASE, **kw}; rng = np.random.default_rng(20261223); X = {m: {k: [] for k in KEYS} for m in MECH}
    for _ in range(RUNS):
        r = one(rng, P)
        for m in MECH:
            for k in KEYS: X[m][k].append(r[m][k])
    rows = []
    for m in MECH:
        for k in KEYS:
            a = np.array(X[m][k]); rows.append(dict(sweep=name, value=val, mechanism=m, metric=k, median=np.median(a), mean=a.mean(), p5=np.quantile(a, .05), p95=np.quantile(a, .95), low=a.min(), high=a.max()))
    return rows

def job(name, val, kw): return run(name, val, **kw)

if __name__ == '__main__':
    jobs = [('base', 0, {}), ('order', 0, dict(whale_first=0))]
    jobs += [('users', v, dict(n=v)) for v in (20, 50, 200, 500)]
    jobs += [('cash', v, dict(cash=v)) for v in (.1, .2, .3, .5, .7, .9)]
    jobs += [('whale', v, dict(whale=max(v, 1e-9), whale_leaves=int(v > 0))) for v in (0., .1, .2, .3, .4, .5)]
    jobs += [('fear', v, dict(fear=v, mu=.55)) for v in (0., .05, .1, .15, .2, .3)]
    jobs += [('over', v, dict(over=v)) for v in (0., .5, 1.)]
    jobs += [('J', v, dict(J=v)) for v in (4, 16, 64, 256, 1024)]
    jobs += [('nerve_whale', v, dict(mu=v)) for v in (.25, .35, .45, .55, .65, .75)]
    jobs += [('nerve_crowd', v, dict(mu=v, whale=.005, whale_leaves=0, crowd=.10)) for v in (.25, .35, .45, .55, .65, .75)]
    with Pool(4) as pool: R = sum(pool.starmap(job, jobs, chunksize=1), [])
    with open('results/simulation.csv', 'w', newline='') as f:
        w = csv.DictWriter(f, R[0].keys()); w.writeheader(); w.writerows(R)
    # theft: loss as a share of the stolen balance, thief asks in the last second of the round
    rng = np.random.default_rng(7); T = []
    for mean in (10, 30, 60, 120):
        det = rng.exponential(mean, 200000)
        for cool in (0, 30, 60, 120, 240): T.append(dict(mean_detection_min=mean, cooling_min=cool, thief_paid=float((det > cool).mean()), exact=float(np.exp(-cool / mean))))
    csv.DictWriter(f := open('results/theft.csv', 'w', newline=''), T[0].keys()).writeheader(); csv.DictWriter(f, T[0].keys()).writerows(T); f.close()
    # October 2026 what-if: everything requested at 20:05, 60-minute rounds, loss in $bn if the freeze lands `det` minutes later
    B = []
    for cool in range(0, 181):
        B.append(dict(cooling=cool, **{f'd{d}': 6.34 * float(np.clip((d - cool) / 60, 0, 1)) for d in (27, 56, 142)}))
    csv.DictWriter(f := open('results/october.csv', 'w', newline=''), B[0].keys()).writeheader(); csv.DictWriter(f, B[0].keys()).writerows(B); f.close()
    json.dump(dict(runs=RUNS, seed=20261223, base=BASE), open('results/parameters.json', 'w'), indent=1)
    for s in ('base', 'order', 'users', 'cash', 'whale', 'fear', 'over', 'J', 'nerve_whale', 'nerve_crowd'):
        for v in sorted({r['value'] for r in R if r['sweep'] == s}):
            g = {(r['mechanism'], r['metric']): r for r in R if r['sweep'] == s and r['value'] == v}
            print(s, v, ' | '.join(f"{m} gap {g[m,'gap']['median']:.2f} small {g[m,'small']['mean']:.3f} [{g[m,'small']['p5']:.2f},{g[m,'small']['p95']:.2f}] worst {g[m,'worst']['mean']:.2f} join {g[m,'joined']['mean']:.2f} ask {g[m,'asked']['mean']:.2f} rds {g[m,'rounds']['median']:.0f}" for m in MECH))
