"""Run with python -m unittest test_qwen. No GPU, adapter or downloads required."""
from unittest import TestCase
from circuit_data import LABELS, ROWS, normalize
from qwen_data import expanded
from submit_qwen import assemble


class SandboxPilotTest(TestCase):
    def test_splits_and_schema(self):
        datasets = expanded()
        self.assertEqual(len(datasets['independent']),36)
        self.assertEqual(set(label for _,label,_ in datasets['train']),set(LABELS))
        seen = set()
        for group in datasets.values():
            for text,label,rows in group:
                self.assertIn(label, LABELS)
                self.assertNotIn(normalize(text), seen)
                seen.add(normalize(text))
                self.assertTrue(set(rows) <= set(ROWS))
                self.assertEqual(len(rows),len(set(rows)))
                if label == 'reject':
                    self.assertEqual(rows,[])

    def test_kernel_assembly(self):
        program = assemble()
        self.assertNotIn('# PILOT_CONFIG',program)
        self.assertNotIn('openee-circuit-autosave',program)
        self.assertIn('Qwen/Qwen2.5-0.5B-Instruct',program)
