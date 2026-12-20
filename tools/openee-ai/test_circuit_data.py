"""Local regression checks for the Kaggle input and browser output contract."""
import json
from pathlib import Path
import unittest

from circuit_data import CAP, COMMON, LABELS, NETS, ROWS, SCOPE, generate_circuits, normalize


class CircuitDatasetTest(unittest.TestCase):
    def test_release(self):
        release = Path(__file__).resolve().parents[2] / "public/assets/circuit-ai-v1"
        schema = json.loads((release / "schema.json").read_text())
        self.assertEqual(schema, {"labels": LABELS, "rows": ROWS})
        report = json.loads((release / "evaluation.json").read_text())
        self.assertEqual((release / "controller.onnx").stat().st_size, report["int8"]["bytes"])

    def test_splits(self):
        seen = set()
        for size, split in zip([50000, 2500, 2500], generate_circuits(), strict=True):
            self.assertEqual(len(split), size)
            self.assertEqual({label for _, label, _ in split}, set(LABELS))
            graphs = set()
            for prompt, label, rows in split:
                self.assertNotIn(prompt, seen)
                seen.add(prompt)
                self.assertEqual(normalize(prompt), prompt)
                if label not in NETS:
                    self.assertEqual(rows, [])
                    continue
                self.assertEqual(len(rows), len(set(rows)))
                self.assertEqual(set(rows) - {CAP, SCOPE}, set(COMMON + NETS[label]))
                if CAP in rows:
                    self.assertIn(label, {"bridge", "half", "ratio"})
                graphs.add(frozenset(rows))
            self.assertEqual(len(graphs), 18)


if __name__ == "__main__":
    unittest.main()
