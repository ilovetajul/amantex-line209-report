import unittest
from unittest.mock import patch

from bot import _chunks, _format_records, handle_update


class BotTests(unittest.TestCase):
    def test_report_format_keeps_multiple_jobs(self):
        rows = [
            {
                "unit": "U-2", "line": "209", "job": "26-2627",
                "total": 1573, "total_gwh": 1058, "total_otwh": 515,
                "hourly": [{"hour": 5, "qty": 110}],
                "hourly_total": 110, "hourly_matches_total": True,
            },
            {
                "unit": "U-2", "line": "209", "job": "26-9999",
                "total": 10, "total_gwh": 10, "total_otwh": 0,
                "hourly": [], "hourly_total": 0, "hourly_matches_total": False,
            },
        ]
        result = _format_records(rows, "2026-12-15", "U-2 Line 209")
        self.assertIn("Job records: 2", result)
        self.assertIn("Job 26-2627", result)
        self.assertIn("Job 26-9999", result)
        self.assertIn("WARNING", result)

    def test_chunks_respect_limit(self):
        chunks = _chunks("\n".join(["x" * 1000] * 9), limit=2500)
        self.assertGreater(len(chunks), 1)
        self.assertTrue(all(len(chunk) <= 2500 for chunk in chunks))

    @patch.dict("os.environ", {"TELEGRAM_ALLOWED_CHAT_IDS": "123"})
    @patch("bot._send")
    def test_help_command(self, send):
        handle_update(
            {"message": {"chat": {"id": 123}, "text": "/help"}},
            "dummy-token",
        )
        send.assert_called_once()
        self.assertIn("/report U-2 209", send.call_args.args[2])


if __name__ == "__main__":
    unittest.main()
