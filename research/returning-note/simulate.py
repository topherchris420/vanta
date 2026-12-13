"""Seeded discrete-response stress test and optional synthetic JSON export."""
import argparse
import json
from pathlib import Path

import numpy as np
from scipy.stats import t

from analyze import CELLS, SCORES, SYNTHETIC, contrast
from power import power


def generate(rng, n, shift):
    # For estimation, group the 12 positions into blocks, each in canonical
    # cell order. A separate within-block permutation restores playback order.
    ids = np.argsort(rng.random((n, 12)), axis=1).reshape(n,3,4)
    item = np.linspace(-.085, .085, 12)[ids]
    person = rng.uniform(-.10,.10,(n,1,1))
    anchor = np.array([-1,1,-1,1])
    last = np.array([1,-1,-1,1])
    context = .065 * anchor
    susceptibility = rng.uniform(-.035,.035,(n,1,1))
    drift = np.array([-.02,0,.02])[None,:,None]
    base = .4 + person + item + drift
    p = np.stack([base, base+context,
                  base+context+.025+last*(shift/2+susceptibility)], axis=-1)
    if p.min() < 0 or p.max() > .8:
        raise ValueError("Outside generator range")
    u = rng.random(p.shape)
    # P(Higher)=p, P(Not sure)=.2, P(Lower)=.8-p.
    y = np.where(u < p, 1., np.where(u < p+.2, .5, 0.))
    changes = (y[...,2]-y[...,1]).mean(axis=1)
    return contrast(changes), ids, y


def write_example(folder, n=119):
    rng = np.random.default_rng(281)
    values, ids, y = generate(rng, n, .11)
    folder.mkdir(parents=True, exist_ok=False)
    reverse = {v:k for k,v in SCORES.items()}
    for k in range(n):
        rows = []
        for b in range(3):
            for c in rng.permutation(4):
                rows.append(dict(phrase=int(ids[k,b,c])+1, sequence=CELLS[c],
                                 answers=[reverse[x] for x in y[k,b,c]]))
        doc = dict(version=SYNTHETIC, consent=True, modality="audio", rows=rows)
        (folder / f"synthetic-{k:03}.json").write_text(json.dumps(doc), encoding="utf8")
    return values


def evaluate(shift, reps=5000, n=119, seed=9281):
    rng = np.random.default_rng(seed)
    batches = []
    for start in range(0,reps,100):
        size = min(reps-start,100)
        scores = generate(rng,size*n,shift)[0]
        batches.append(scores.reshape(size,n))
    scores = np.concatenate(batches)
    sd = scores.std(ddof=1)
    mu = scores.mean(axis=1)
    margin = t.isf(.025,n-1)*scores.std(axis=1,ddof=1)/np.sqrt(n)
    reject = (abs(mu)>margin).mean()
    return dict(true_mean=shift, estimated_mean=float(mu.mean()), pooled_sd=float(sd),
                implied_dz=float(shift/sd), rejection_rate=float(reject),
                mcse=float(np.sqrt(reject*(1-reject)/reps)),
                coverage95=float((abs(mu-shift)<=margin).mean()),
                nct_reference=power(n,shift/sd))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--examples", type=Path, help="New folder, never overwrites")
    args = parser.parse_args()
    if args.examples:
        write_example(args.examples)
    else:
        print("SYNTHETIC ONLY | 5000 cohorts per scenario | N=119 | seed 9281")
        for shift in (0., .07, .11, -.11):
            print(json.dumps({k:round(v,6) for k,v in evaluate(shift).items()}))
