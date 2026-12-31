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

def find_209_rows(page):
    for frame in page.frames:
        try:
            rows = frame.evaluate("""() => {
                const trs = Array.from(document.querySelectorAll('tr'));
                for (let i = 0; i < trs.length; i++) {
                    const firstTd = trs[i].querySelector('td');
                    if (!firstTd) continue;
                    const txt = firstTd.innerText.trim();
                    if (txt === '209' || txt.startsWith('209\\n')) {
                        const span = parseInt(firstTd.getAttribute('rowspan') || '1', 10);
                        const result = [];
                        for (let k = 0; k < span && (i + k) < trs.length; k++) {
                            const cells = Array.from(trs[i + k].querySelectorAll('td')).map(c => c.innerText.trim());
                            if (cells.length >= 25) result.push(cells);
                        }
                        return result;
                    }
                }
                return null;
            }""")
            if rows:
                return rows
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

        rows = find_209_rows(page)

        if not rows:
            for frame in page.frames:
                try:
                    u2_btn = frame.get_by_text("U-2", exact=True).first
                    if u2_btn.is_visible(timeout=3000):
                        u2_btn.click()
                        page.wait_for_timeout(10000)
                        rows = find_209_rows(page)
                        if rows:
                            break
                except Exception:
                    continue

        browser.close()
        return rows

def clean_num(val):
    if not val or not val.strip():
        return "0"
    return val.strip().split()[0]

def send_telegram(message):
    api_url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage"
    resp = requests.post(api_url, json={"chat_id": CHAT_ID, "text": message}, timeout=20)
    resp.raise_for_status()

    try:
        result = resp.json()
    except ValueError as exc:
        raise RuntimeError("Telegram API returned an invalid JSON response.") from exc

    if not isinstance(result, dict) or result.get("ok") is not True:
        description = result.get("description", "Telegram did not accept the message.") if isinstance(result, dict) else "Telegram did not accept the message."
        raise RuntimeError(description)

    print("Telegram API accepted the report message.")

def main():
    bd_now = datetime.now(timezone(timedelta(hours=6)))
    hour_no = HOUR_MAP.get(bd_now.hour)
    rows = fetch_line_209()

    if not rows:
        send_telegram("⚠️ লাইন ২০৯-এর ডেটা পাওয়া যায়নি।")
        return

    lines = []
    for idx, row in enumerate(rows, start=1):
        if idx == 1 or len(row) >= 32:
            job_raw = row[-30] if len(row) >= 30 else ""
            hours = row[-25:-10]
            total_prod = clean_num(row[-6])
        else:
            job_raw = row[-25] if len(row) >= 25 else ""
            hours = row[-20:-5]
            total_prod = clean_num(row[-2])

        job_no = job_raw.strip().splitlines()[0].strip() if job_raw.strip() else "N/A"

        if hour_no and len(hours) >= hour_no:
            h_label = f"{hour_no}ম ঘণ্টা"
            h_val = clean_num(hours[hour_no - 1])
        else:
            filled = [(i + 1, clean_num(h)) for i, h in enumerate(hours) if h.strip()]
            if filled:
                last_h, h_val = filled[-1]
                h_label = f"{last_h}ম ঘণ্টা"
            else:
                h_label = "ঘণ্টা"
                h_val = "0"

        lines.append(f"{idx}. ATL:{job_no}, {h_label}: {h_val}, টোটাল: {total_prod}")

    send_telegram("\n".join(lines))

if __name__ == "__main__":
    main()
