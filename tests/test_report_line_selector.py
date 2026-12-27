from pathlib import Path
import unittest


class ScheduledReportSelectorTests(unittest.TestCase):
    def test_scheduled_report_targets_line_209(self):
        source = (Path(__file__).resolve().parents[1] / "report.py").read_text(encoding="utf-8")
        self.assertIn("txt === '209'", source)
        self.assertIn("txt.startsWith('209\\\\n')", source)
        self.assertNotIn("txt === '206'", source)


if __name__ == "__main__":
    unittest.main()
