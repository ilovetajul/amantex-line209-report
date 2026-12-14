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

def find_209_in_frames(page):
    for frame in page.frames:
        try:
            row = frame.evaluate("""() => {
                const rows = Array.from(document.querySelectorAll('tr'));
                for (const r of rows) {
                    const cells = Array.from(r.querySelectorAll('td')).map(c => c.innerText.trim());
                    if (cells.length > 10 && (cells[0] === '209' || cells[0].startsWith('209\\n'))) {
                        return cells;
                    }
                }
                return null;
            }""")
            if row:
                return row
        except Exception:
            continue
    return None

def fetch_line_209():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            ignore_https_errors=True,
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            viewport={"width": 1920, "height": 1080},
        )
        page = context.new_page()
        page.goto(URL, wait_until="networkidle", timeout=60000)
        page.wait_for_timeout(5000)

        target_row = find_209_in_frames(page)

        # যদি U-2 এর ডেটা লোড না হয়ে থাকে, তবে U-2 বাটনে ক্লিক করে আবার চেষ্টা করা
        if not target_row:
            for frame in page.frames:
                try:
                    u2_btn = frame.get_by_text("U-2", exact=True).first
                    if u2_btn.is_visible(timeout=3000):
                        u2_btn.click()
                        page.wait_for_timeout(10000)
                        target_row = find_209_in_frames(page)
                        if target_row:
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

    # টেবিলের কলাম অনুযায়ী ঘণ্টা (১ থেকে ১৫) ও টোটাল বের করা
    # সাধারণত কলাম ০..১২ পর্যন্ত লাইন/বায়ার/টার্গেট তথ্য, ১৩..২৭ পর্যন্ত ১ম–১৫শ ঘণ্টা
    # তবে কলাম সংখ্যা সামান্য কমবেশি হলেও যেন সঠিক তথ্য দেখায় তাই সব ঘণ্টার মান দেখানো হচ্ছে
    cleaned = [c.replace("\n", " / ") for c in row]
    time_label = bd_now.strftime("%d-%m-%Y %I:%M %p")
    header_label = f"{hour_no}ম ঘণ্টা" if hour_no else "সর্বশেষ অবস্থা"

    # ১-১৫ ঘণ্টার অংশটি সাধারণত মোট কলামের মাঝামাঝি থাকে; পুরো রো-এর সংখ্যাগুলো পরিষ্কারভাবে সাজানো
    details = " | ".join([c for c in cleaned if c])
    msg = (
        f"📊 লাইন ২০৯ প্রোডাকশন রিপোর্ট\n"
        f"🕒 সময়: {time_label} ({header_label})\n\n"
        f"{details}"
    )
    send_telegram(msg)

if __name__ == "__main__":
    main()
    
