import os, json, hmac, urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler

BOT_TOKEN=os.environ.get("TELEGRAM_BOT_TOKEN","").strip()
ALLOWED=os.environ.get("TELEGRAM_ALLOWED_CHAT_IDS","").strip()
WEBHOOK_SECRET=os.environ.get("TELEGRAM_WEBHOOK_SECRET","").strip()
SETUP_KEY=os.environ.get("TELEGRAM_SETUP_KEY","").strip()
WEBHOOK_URL="https://amantex-line209-report.vercel.app/api"

def tg(method,payload=None):
    req=urllib.request.Request(
        f"https://api.telegram.org/bot{BOT_TOKEN}/{method}",
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=20) as r: return json.loads(r.read())

class handler(BaseHTTPRequestHandler):
    def out(self,status,data):
        b=json.dumps(data).encode()
        self.send_response(status); self.send_header("Content-Type","application/json")
        self.send_header("Cache-Control","no-store"); self.send_header("Content-Length",str(len(b)))
        self.end_headers(); self.wfile.write(b)
    def do_GET(self): self.out(405,{"ok":False,"error":"method_not_allowed"})
    def do_POST(self):
        if not SETUP_KEY or not hmac.compare_digest(self.headers.get("X-Setup-Key",""),SETUP_KEY):
            return self.out(401,{"ok":False,"error":"unauthorized"})
        if not all((BOT_TOKEN,ALLOWED,WEBHOOK_SECRET)):
            return self.out(409,{"ok":False,"error":"required_environment_missing"})
        try:
            me=tg("getMe")
            info=tg("getWebhookInfo").get("result",{})
            current=(info.get("url") or "").strip()
            if current and current!=WEBHOOK_URL:
                return self.out(409,{"ok":False,"error":"different_webhook_already_configured",
                    "webhook_host":current.split("/")[2] if "://" in current else "unknown"})
            if not current:
                result=tg("setWebhook",{"url":WEBHOOK_URL,"secret_token":WEBHOOK_SECRET,
                    "allowed_updates":["message"],"drop_pending_updates":False})
                if not result.get("ok"): return self.out(502,{"ok":False,"error":"telegram_set_webhook_failed"})
            check=tg("getWebhookInfo").get("result",{})
            final=(check.get("url") or "").strip()
            return self.out(200,{"ok":final==WEBHOOK_URL,"bot_username":me.get("result",{}).get("username"),
                "webhook_configured":final==WEBHOOK_URL,"pending_update_count":check.get("pending_update_count",0),
                "last_error_date":check.get("last_error_date"),"last_error_message":check.get("last_error_message")})
        except urllib.error.HTTPError as e: return self.out(502,{"ok":False,"error":"telegram_api_http_error","status":e.code})
        except Exception: return self.out(502,{"ok":False,"error":"setup_check_failed"})
