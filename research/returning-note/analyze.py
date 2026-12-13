"""Closed-schema local analysis. No row-level or filename output."""
import argparse
from collections import Counter
import json
from pathlib import Path

import numpy as np
from scipy.stats import t

CELLS = ("DU", "UD", "DD", "UU")
SCORES = {"Lower": 0., "Not sure": .5, "Higher": 1.}
REVIEW = "RN-1-review"
SYNTHETIC = "RN-1-synthetic"


def require(condition):
    if not condition:
        raise ValueError("Export violates the study contract")


def unique_keys(items):
    obj = dict(items)
    require(len(obj) == len(items))
    return obj


def validate(doc, version):
    require(version in (REVIEW, SYNTHETIC))
    require(type(doc) is dict and set(doc) == {"version", "consent", "modality", "rows"})
    require(doc["version"] == version and doc["consent"] is True and doc["modality"] == "audio")
    rows = doc["rows"]
    require(type(rows) is list and len(rows) == 12)
    for row in rows:
        require(type(row) is dict and set(row) == {"phrase", "sequence", "answers"})
        require(type(row["phrase"]) is int and row["sequence"] in CELLS)
        answers = row["answers"]
        require(type(answers) is list and len(answers) == 3)
        require(all(type(s) is str and s in SCORES for s in answers))
    require(sorted(row["phrase"] for row in rows) == list(range(1, 13)))
    for i in (0, 4, 8):
        require(set(row["sequence"] for row in rows[i:i+4]) == set(CELLS))
    return rows


def read_files(paths, version):
    sessions, seen = [], set()
    for index, path in enumerate(paths, 1):
        try:
            with Path(path).open("rb") as f:
                raw = f.read(16385)
            require(len(raw) <= 16384)
            rows = validate(json.loads(raw.decode("utf8"), object_pairs_hook=unique_keys), version)
            key = json.dumps(rows, sort_keys=True)
            require(key not in seen)
            seen.add(key)
            sessions.append(rows)
        except (ValueError, TypeError, OSError, RecursionError):
            raise ValueError(f"Input {index} is invalid, unreadable, or duplicated. Batch stopped.") from None
    if not sessions:
        raise ValueError("No files")
    return sessions


def contrast(changes):
    """Last axis is DU, UD, DD, UU. Positive means tracking the new direction."""
    du, ud, dd, uu = np.moveaxis(np.asarray(changes), -1, 0)
    return ((du - dd) - (ud - uu)) / 2


def cell_changes(rows, omit=None):
    return np.array([np.mean([SCORES[r["answers"][2]] - SCORES[r["answers"][1]]
                              for r in rows if r["sequence"] == cell and r["phrase"] != omit])
                     for cell in CELLS])


def inference(values):
    v = np.asarray(values, dtype=float)
    if v.ndim != 1 or len(v) < 2 or not np.isfinite(v).all():
        raise ValueError("Need at least two finite listener contrasts")
    mean = float(v.mean())
    if np.ptp(v) == 0:
        return dict(mean=mean, sd=0, inference="undefined: no between-listener variation")
    sd = float(v.std(ddof=1))
    se = sd / np.sqrt(len(v))
    df = len(v) - 1
    margin = t.isf(.025, df) * se
    return dict(mean=mean, sd=sd, ci95=[mean-margin, mean+margin], dz=mean/sd,
                t=mean/se, df=df, p_two_sided=2*t.sf(abs(mean/se), df))


def report(sessions, version):
    changes = np.stack([cell_changes(session) for session in sessions])
    counts = {str(p): Counter() for p in range(1,13)}
    choices = {cell: [Counter() for _ in range(3)] for cell in CELLS}
    for rows in sessions:
        for r in rows:
            cell = r["sequence"]
            counts[str(r["phrase"])][cell] += 1
            for j, answer in enumerate(r["answers"]):
                choices[cell][j][answer] += 1
    return dict(version=version, status="Rehearsal only. No human study inference.",
                n_listeners=len(sessions), primary=inference(contrast(changes)),
                descriptive=dict(mean_change=dict(zip(CELLS, changes.mean(axis=0))),
                                 choice_counts_baseline_first_second=choices,
                                 phrase_allocation=counts,
                                 mean_omitting_phrase={str(p):float(np.mean([
                                     contrast(cell_changes(rows,p)) for rows in sessions
                                 ])) for p in range(1,13)}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--review", action="store_true")
    modes.add_argument("--synthetic", action="store_true")
    parser.add_argument("--validate-only", action="store_true")
    parser.add_argument("files", nargs="+", type=Path)
    args = parser.parse_args()
    version = REVIEW if args.review else SYNTHETIC
    try:
        sessions = read_files(args.files, version)
        result = (dict(version=version, valid=len(sessions)) if args.validate_only
                  else report(sessions, version))
        print(json.dumps(result, indent=2, allow_nan=False))
    except ValueError as e:
        parser.error(str(e))
