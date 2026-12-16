import os
import json
import hmac
import urllib.request
import urllib.error
from http.server import BaseHTTPRequestHandler

BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
ALLOWED = os.environ.get("TELEGRAM_ALLOWED_CHAT_IDS", "").strip()
WEBHOOK_SECRET = os.environ.get("TELEGRAM_WEBHOOK_SECRET", "").strip()
SETUP_KEY = os.environ.get("TELEGRAM_SETUP_KEY", "").strip()
WEBHOOK_URL = "https://amantex-line209-report.vercel.app/api"

def telegram(method, payload=None):
    url = f"https://api.telegram.org/bot{BOT_TOKEN}/{method}"
    data = json.dumps(payload or {}).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as response:
        return json.loads(response.read().decode())

class handler(BaseHTTPRequestHandler):
    def reply(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        supplied = self.headers.get("X-Setup-Key", "")
        if not SETUP_KEY or not hmac.compare_digest(supplied, SETUP_KEY):
            return self.reply(401, {"ok": False, "error": "unauthorized"})
        if not all([BOT_TOKEN, ALLOWED, WEBHOOK_SECRET]):
            return self.reply(409, {"ok": False, "error": "required_environment_missing"})
        try:
            me = telegram("getMe")
            if not me.get("ok"):
                return self.reply(502, {"ok": False, "error": "telegram_bot_token_rejected"})
            info = telegram("getWebhookInfo").get("result", {})
            current = (info.get("url") or "").strip()
            if current and current != WEBHOOK_URL:
                return self.reply(409, {"ok": False, "error": "different_webhook_already_configured", "webhook_host": current.split("/")[2] if "://" in current else "unknown"})
            if not current:
                result = telegram("setWebhook", {
                    "url": WEBHOOK_URL,
                    "secret_token": WEBHOOK_SECRET,
                    "allowed_updates": ["message"],
                    "drop_pending_updates": False
                })
                if not result.get("ok"):
                    return self.reply(502, {"ok": False, "error": "telegram_set_webhook_failed"})
            verified = telegram("getWebhookInfo").get("result", {})
            final_url = (verified.get("url") or "").strip()
            return self.reply(200, {
                "ok": final_url == WEBHOOK_URL,
                "bot_username": me.get("result", {}).get("username"),
                "webhook_configured": final_url == WEBHOOK_URL,
                "pending_update_count": verified.get("pending_update_count", 0),
                "last_error_date": verified.get("last_error_date"),
                "last_error_message": verified.get("last_error_message")
            })
        except urllib.error.HTTPError as exc:
            return self.reply(502, {"ok": False, "error": "telegram_api_http_error", "status": exc.code})
        except Exception:
            return self.reply(502, {"ok": False, "error": "setup_check_failed"})

    def do_GET(self):
        return self.reply(405, {"ok": False, "error": "method_not_allowed"})
