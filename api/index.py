"""Vercel Python serverless entry point for Telegram webhook."""
from __future__ import annotations

import json
import os
from http.server import BaseHTTPRequestHandler

from bot import handle_webhook


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self._reply(200, {"ok": True, "service": "Amantex Telegram Bot"})

    def do_POST(self):
        expected = os.environ.get("TELEGRAM_WEBHOOK_SECRET", "")
        supplied = self.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
        if not expected or supplied != expected:
            self._reply(403, {"ok": False})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 1024 * 1024:
                self._reply(400, {"ok": False, "error": "invalid payload size"})
                return
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                self._reply(400, {"ok": False, "error": "invalid payload"})
                return
            handle_webhook(payload)
            self._reply(200, {"ok": True})
        except Exception:
            # Never return tokens, ERP response bodies, or exception details to Telegram.
            self._reply(200, {"ok": False, "error": "processing failed"})

    def _reply(self, status: int, body: dict):
        encoded = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)
