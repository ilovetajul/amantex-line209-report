import os
import re
from datetime import datetime, timezone, timedelta
import requests
from playwright.sync_api import sync_playwright

URL = "https://erp.amantexbd.com/Home/GmtProductionBoard?a=164/#/GmtProductionBoard?u=11"
BOT_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"]
CHAT_ID = os.environ["TELEGRAM_CHAT_ID"]

# বাংলাদেশ সময় (UTC+6) অনুযায়ী ঘণ্টার ম্যাপিং
HOUR_MAP = {
    9: 1,   # ১ম ঘণ্টা (৯:০৫ AM)
    10: 2,  # ২য় ঘণ্টা (১০:০৫ AM)
    11: 3,  # ৩য় ঘণ্টা (১১:০৫ AM)
    12: 4,  # ৪র্থ ঘণ্টা (১২:০৫ PM)
    14: 5,  # ৫ম ঘণ্টা (২:০৫ PM)
    15: 6,  # ৬ষ্ঠ ঘণ্টা (৩:০৫ PM)
    16: 7,  # ৭ম ঘণ্টা (৪:০৫ PM)
    17: 8,  # ৮ম ঘণ্টা (৫:০৫ PM)
    18: 9,  # ৯ম ঘণ্টা (৬:০৫ PM)
    19: 10, # ১০ম ঘণ্টা (৭:০৫ PM)
    20: 11, # ১১শ ঘণ্টা (৮:০৫ PM)
}

def fetch_line_209():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()
        page.goto(URL, wait_until="networkidle", timeout=60000)
        page.wait_for_selector("text=209", timeout=30000)
        page.wait_for_timeout(3000)

        # ২০৯ নম্বর লাইনের রো এবং টেবিলের হেডার সংগ্রহ করা
        data = page.evaluate("""() => {
            const rows = Array.from(document.querySelectorAll('tr'));
            let targetRow = null;
            for (const r of rows) {
                const cells = Array.from(r.querySelectorAll('td, th')).map(c => c.innerText.trim());
                if (cells.some(c => c === '209' || c.startsWith('209\\n'))) {
                    targetRow = cells;
                    break;
                }
            }
            const headers = Array.from(document.querySelectorAll('thead tr')).map(tr =>
                Array.from(tr.querySelectorAll('th, td')).map(c => c.innerText.trim())
            );
            return { targetRow, headers };
        }""")
        browser.close()
        return data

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
        send_telegram("⚠️ লাইন ২০৯-এর ডেটা বোর্ডে পাওয়া যায়নি।")
        return

    # সংখ্যাগুলো পরিষ্কারভাবে বের করা (যদি টেবিলের কলামের গঠন বদলায়, সব ডেটাও ব্যাকআপ হিসেবে থাকবে)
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
