import copy
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

import numpy as np
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import analyze as a
from power import minimum, power, cap
from simulate import evaluate, write_example


def fixture():
    return dict(version=a.SYNTHETIC, modality="audio", consent=True, rows=[
        dict(phrase=i+1, sequence=a.CELLS[i%4], answers=["Not sure"]*3) for i in range(12)])


class Endpoint(unittest.TestCase):
    def test_switch_repetition_and_baseline(self):
        rows = fixture()["rows"]
        for r in rows:
            r["answers"][1:] = ["Higher" if c == "U" else "Lower" for c in r["sequence"]]
        self.assertEqual(a.contrast(a.cell_changes(rows)), 1)
        for r in rows:
            r["answers"][0] = "Higher"
            r["answers"][1:] = r["answers"][1:][::-1]
        self.assertEqual(a.contrast(a.cell_changes(rows)), -1)
        for r in rows:
            r["answers"][1:] = ["Lower", "Higher"]
        self.assertEqual(a.contrast(a.cell_changes(rows)), 0)
        for r in rows:
            r["answers"][2] = "Higher" if r["sequence"][0] == "U" else "Not sure"
        self.assertEqual(a.contrast(a.cell_changes(rows)), 0)

    def test_control_subtraction(self):
        self.assertEqual(a.contrast([.5, -.5, .25, 0]), .375)
        self.assertEqual(a.contrast([0, 0, -.25, .25]), .25)
        self.assertEqual(a.contrast([0, 0, 0, 0]), 0)

    def test_t_reference(self):
        v = [-.2, 0, .05, .15, .5, .7, .8]
        expected = stats.ttest_1samp(v,0)
        result = a.inference(v)
        self.assertAlmostEqual(result["p_two_sided"], expected.pvalue, 12)
        np.testing.assert_allclose(result["ci95"], expected.confidence_interval())
        self.assertNotIn("p_two_sided", a.inference([1,1]))
        with self.assertRaises(ValueError):
            a.inference([1])

    def test_invalid_documents(self):
        good = fixture()
        for mutate in [
            lambda d: d.update(consent=1), lambda d: d.update(consent=False),
            lambda d: d.update(name="X"), lambda d: d.update(modality="score"),
            lambda d: d.update(version=a.REVIEW), lambda d: d["rows"].pop(),
            lambda d: d["rows"][0].update(phrase=True), lambda d: d["rows"][0].update(phrase=2),
            lambda d: d["rows"][1].update(sequence="DU"),
            lambda d: d["rows"][0].update(answers=["Higher"]*2),
            lambda d: d["rows"][1].update(answers=["Higher", "Lower", None]),
            lambda d: d["rows"][1].update(ip="x"), lambda d: d["rows"][0].update(sequence="UUU")
        ]:
            doc = copy.deepcopy(good)
            mutate(doc)
            with self.assertRaises(ValueError):
                a.validate(doc,a.SYNTHETIC)

    def test_batch_refuses_duplicates(self):
        with TemporaryDirectory() as tmp:
            x, y = Path(tmp)/'a', Path(tmp)/'b'
            x.write_text(json.dumps(fixture()))
            y.write_text(json.dumps(fixture(),indent=2,sort_keys=True))
            with self.assertRaises(ValueError):
                a.read_files([x,y],a.SYNTHETIC)
            for bad in [b'{"version":"x",'+x.read_bytes()[1:], b' '*17000, b'\xff', b'{}']:
                y.write_bytes(bad)
                with self.assertRaises(ValueError):
                    a.read_files([x,y],a.SYNTHETIC)

    def test_roundtrip(self):
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)/'set'
            scores = write_example(folder)
            sessions = a.read_files(sorted(folder.glob("*.json")),a.SYNTHETIC)
            out = a.report(sessions,a.SYNTHETIC)
            self.assertEqual(out['primary']['df'],118)
            self.assertAlmostEqual(out['primary']['mean'],scores.mean())
            self.assertAlmostEqual(out['primary']['p_two_sided'],stats.ttest_1samp(scores,0).pvalue)
            self.assertNotIn('"rows"',json.dumps(out,allow_nan=False))
            with self.assertRaises(ValueError):
                a.read_files([next(folder.glob('*.json'))],a.REVIEW)

    def test_size_and_assurance(self):
        self.assertEqual(minimum(.3,.90),119)
        self.assertEqual(minimum(.2,.90),265)
        self.assertLess(power(118,.30),.9)
        self.assertGreater(power(119,.30),.9)
        self.assertAlmostEqual(power(119,0),.05)
        self.assertEqual(cap(119,.8),159)
        self.assertLess(stats.binom.sf(118,158,.80),.95)
        self.assertGreater(stats.binom.sf(118,159,.80),.95)

    def test_seeded_calibration(self):
        null = evaluate(0, reps=1000)
        self.assertLess(abs(null["rejection_rate"]-.05),.025)
        for value in (.11, -.11):
            result = evaluate(value,reps=1000)
            self.assertLess(abs(result["estimated_mean"]-value),.006)
            self.assertLess(abs(result["coverage95"]-.95),.025)
            self.assertLess(abs(result["rejection_rate"]-result["nct_reference"]),.04)


if __name__ == '__main__':
    unittest.main()
