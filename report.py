import os
from datetime import datetime, timezone, timedelta
import requests
from playwright.sync_api import sync_playwright

URL = "https://erp.amantexbd.com/Home/GmtProductionBoard?a=164/#/GmtProductionBoard?u=11"
BOT_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"]
CHAT_ID = os.environ["TELEGRAM_CHAT_ID"]

HOUR_MAP = {
    9: 1, 10: 2, 11: 3, 12: 4,
    14: 5, 15: 6, 16: 7, 17: 8, 18: 9, 19: 10, 20: 11,
}

def fetch_line_209():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            ignore_https_errors=True,
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            viewport={"width": 1920, "height": 1080},
        )
        page = context.new_page()
        page.goto(URL, wait_until="domcontentloaded", timeout=60000)
        page.wait_for_timeout(12000)

        target_row = None
        for frame in page.frames:
            try:
                row = frame.evaluate("""() => {
                    const rows = Array.from(document.querySelectorAll('tr'));
                    for (const r of rows) {
                        const cells = Array.from(r.querySelectorAll('td, th')).map(c => c.innerText.trim());
                        if (cells.some(c => c === '209' || c.includes('209'))) {
                            return cells;
                        }
                    }
                    return null;
                }""")
                if row:
                    target_row = row
                    break
            except Exception:
                continue

        debug_text = ""
        if not target_row:
            try:
                debug_text = page.evaluate("() => document.body ? document.body.innerText.slice(0, 400) : 'Empty body'")
            except Exception as e:
                debug_text = str(e)

        title = page.title()
        browser.close()
        return {"targetRow": target_row, "title": title, "debugText": debug_text}

def send_telegram(message):
    api_url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage"
    resp = requests.post(api_url, json={"chat_id": CHAT_ID, "text": message}, timeout=20)
    resp.raise_for_status()

def main():
    bd_now = datetime.now(timezone(timedelta(hours=6)))
    hour_no = HOUR_MAP.get(bd_now.hour)
    result = fetch_line_209()
    row = result.get("targetRow")

    if not row:
        send_telegram(
            f"⚠️ লাইন ২০৯ পাওয়া যায়নি।\n"
            f"পেজ টাইটেল: {result.get('title')}\n"
            f"পেজের লেখা:\n{result.get('debugText')}"
        )
        return

    row_text = " | ".join([c.replace("\n", " ") for c in row if c])
    time_label = bd_now.strftime("%d-%m-%Y %I:%M %p")
    header_label = f"{hour_no}ম ঘণ্টা" if hour_no else "চলমান ঘণ্টা"

    msg = (
        f"📊 লাইন ২০৯ প্রোডাকশন রিপোর্ট\n"
        f"🕒 সময়: {time_label} ({header_label})\n\n"
        f"পূর্ণাঙ্গ সারি:\n{row_text}"
    )
    send_telegram(msg)

if __name__ == "__main__":
    main()
