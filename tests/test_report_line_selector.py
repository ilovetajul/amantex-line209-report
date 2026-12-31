import os
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

with patch.dict(os.environ, {"TELEGRAM_BOT_TOKEN": "test-token", "TELEGRAM_CHAT_ID": "test-chat"}):
    import report


class ScheduledReportSelectorTests(unittest.TestCase):
    def test_scheduled_report_targets_line_209(self):
        source = (Path(__file__).resolve().parents[1] / "report.py").read_text(encoding="utf-8")
        self.assertIn("txt === '209'", source)
        self.assertIn("txt.startsWith('209\\\\n')", source)
        self.assertNotIn("txt === '206'", source)

    def test_send_telegram_confirms_api_accepted_message(self):
        response = Mock()
        response.json.return_value = {"ok": True}
        with patch("report.requests.post", return_value=response) as post, patch("builtins.print") as output:
            report.send_telegram("test report")
        post.assert_called_once_with(
            "https://api.telegram.org/bottest-token/sendMessage",
            json={"chat_id": "test-chat", "text": "test report"},
            timeout=20,
        )
        response.raise_for_status.assert_called_once()
        output.assert_called_once_with("Telegram API accepted the report message.")

    def test_send_telegram_rejects_api_ok_false(self):
        response = Mock()
        response.json.return_value = {"ok": False, "description": "Rejected"}
        with patch("report.requests.post", return_value=response):
            with self.assertRaisesRegex(RuntimeError, "Rejected"):
                report.send_telegram("test report")

    def test_send_telegram_rejects_invalid_json(self):
        response = Mock()
        response.json.side_effect = ValueError("invalid json")
        with patch("report.requests.post", return_value=response):
            with self.assertRaisesRegex(RuntimeError, "invalid JSON"):
                report.send_telegram("test report")


if __name__ == "__main__":
    unittest.main()
