import os, json, hmac, urllib.request, urllib.parse
from http.server import BaseHTTPRequestHandler

def telegram(token, method, payload=None):
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, headers={"Content-Type":"application/json"} if data else {})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode())

class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        params = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        supplied = params.get("key", [""])[0]
        expected = os.environ.get("TELEGRAM_SETUP_KEY", "")
        if not expected or not hmac.compare_digest(supplied, expected):
            self.send_response(404); self.end_headers(); self.wfile.write(b'{"ok":false}'); return
        token = os.environ.get("TELEGRAM_BOT_TOKEN", "")
        secret = os.environ.get("TELEGRAM_WEBHOOK_SECRET", "")
        allowed = os.environ.get("TELEGRAM_ALLOWED_CHAT_IDS", "")
        if not token or not secret or not allowed:
            self.respond(500, {"ok":False,"error":"required_environment_missing"}); return
        try:
            me = telegram(token, "getMe")
            if not me.get("ok"):
                self.respond(502, {"ok":False,"error":"telegram_getMe_failed"}); return
            info = telegram(token, "getWebhookInfo")
            current = (info.get("result") or {}).get("url", "")
            target = "https://amantex-line209-report.vercel.app/api"
            if current and current != target:
                self.respond(409, {"ok":False,"error":"different_webhook_already_configured","bot":(me.get("result") or {}).get("username")}); return
            if not current:
                result = telegram(token, "setWebhook", {"url":target,"secret_token":secret,"allowed_updates":["message"],"drop_pending_updates":False})
                if not result.get("ok"):
                    self.respond(502, {"ok":False,"error":"telegram_setWebhook_failed"}); return
            verify = telegram(token, "getWebhookInfo")
            webhook = (verify.get("result") or {}).get("url","")
            self.respond(200, {"ok":webhook == target,"bot":(me.get("result") or {}).get("username"),"webhook_configured":webhook == target,"pending_update_count":(verify.get("result") or {}).get("pending_update_count",0)})
        except Exception:
            self.respond(502, {"ok":False,"error":"telegram_request_failed"})
    def respond(self, status, obj):
        body = json.dumps(obj).encode()
        self.send_response(status); self.send_header("Content-Type","application/json"); self.end_headers(); self.wfile.write(body)
