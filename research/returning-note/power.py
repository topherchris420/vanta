"""Two-sided, one independent contrast per listener. No pilot data."""
import math
from scipy.stats import binom, nct, t

ALPHA = .05
TARGET_D = .30
TARGET_POWER = .90
YIELD = .80


def power(n, dz, alpha=ALPHA):
    if n < 2 or not 0 < alpha < 1 or not math.isfinite(dz):
        raise ValueError("Invalid power assumptions")
    q = t.isf(alpha / 2, n - 1)
    nc = math.sqrt(n) * dz
    return float(nct.sf(q, n - 1, nc) + nct.cdf(-q, n - 1, nc))


def minimum(dz, target):
    if not 0 < dz or not ALPHA < target < 1:
        raise ValueError("Require positive effect and power above alpha")
    lo, hi = 1, 2
    while power(hi, dz) < target:
        lo, hi = hi, hi * 2
        if hi > 10**7:
            raise ValueError("Outside planning range")
    while hi - lo > 1:
        mid = (hi + lo) // 2
        if power(mid, dz) >= target:
            hi = mid
        else:
            lo = mid
    return hi


def cap(n, rate, assurance=.95):
    if n < 1 or not 0 < rate <= 1 or not 0 < assurance < 1:
        raise ValueError("Invalid yield assumptions")
    # Number of attempts to the nth success follows a shifted negative binomial.
    from scipy.stats import nbinom
    return n + int(nbinom.ppf(assurance, n, rate))


if __name__ == '__main__':
    print("Listener contrast | two-sided alpha .05 | hypothetical effects")
    print("dz     N80   N90   power at planned N")
    n = minimum(TARGET_D, TARGET_POWER)
    for d in (.15, .20, .25, .30, .35, .40, .50):
        print(f"{d:.2f}  {minimum(d,.8):5} {minimum(d,.9):5}   {power(n,d):.5f}")
    print(f"Minimum N = {n}, previous N power = {power(n-1,TARGET_D):.6f}")
    print("Usable export probability | attempts for expectation | cap for >=95% attainment | P(hit)")
    for rate in (.60, .70, .80, .90, 1.0):
        limit = cap(n, rate)
        print(f"{rate:.2f}   {math.ceil(n/rate):3}   {limit:3}   {binom.sf(n-1, limit, rate):.5f}")
