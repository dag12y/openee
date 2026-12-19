"""Sanity checks for the training generator, independent of PyTorch and Kaggle."""
import json
from itertools import combinations
from pathlib import Path
import unittest

from dataset import FRAMES, LABELS, generate, normalize


class DatasetTest(unittest.TestCase):
    def test_partition_boundaries(self):
        seen = []
        for rows, frame, count in zip(generate(), FRAMES, (20000, 1200, 1200), strict=True):
            self.assertEqual(len(rows), count)
            self.assertEqual(len({row["command"] for row in rows}), count)
            self.assertEqual({label for row in rows for label in row["labels"]}, set(LABELS))
            clauses = [clause for row in rows for clause in row["clauses"]]
            keys = set(map(normalize, clauses))
            self.assertEqual(len(keys), len(clauses))
            self.assertTrue(all(text.startswith(tuple(frame[0].split("|"))) for text in clauses))
            self.assertTrue(any(row["invalid"] for row in rows))
            self.assertTrue(any(len(row["labels"]) > 1 for row in rows))
            seen.append(keys)
        for a, b in combinations(seen, 2):
            self.assertFalse(a & b)
        heldout = json.loads(Path(__file__).with_name("heldout.json").read_text())
        for command, *_ in heldout:
            self.assertNotIn(normalize(command.rstrip("?! .")), seen[0])


if __name__ == "__main__":
    unittest.main()
