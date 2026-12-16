"""Telegram command router for Amantex multi-unit production reports."""
from __future__ import annotations

import os
import re
from typing import Any

import requests

from erp_api import fetch_production, normalize_date

TELEGRAM_API = "https://api.telegram.org"


def _send(token: str, chat_id: int | str, text: str) -> None:
    response = requests.post(
        f"{TELEGRAM_API}/bot{token}/sendMessage",
        json={"chat_id": chat_id, "text": text, "disable_web_page_preview": True},
        timeout=20,
    )
    response.raise_for_status()


def _chunks(text: str, limit: int = 3800) -> list[str]:
    lines = text.splitlines()
    result, current = [], ""
    for line in lines:
        candidate = f"{current}\n{line}".strip()
        if len(candidate) > limit and current:
            result.append(current)
            current = line
        else:
            current = candidate
    if current:
        result.append(current)
    return result


def _help() -> str:
    return (
        "Amantex Production Report Bot\n\n"
        "Commands:\n"
        "/units - show available units\n"
        "/lines U-2 - show lines in a unit\n"
        "/report U-2 209 - report for one line\n"
        "/report U-2 - all lines in one unit\n"
        "/report all - all available units and lines\n"
        "/report U-2 209 2026-12-15 - report for a past date\n"
        "/help - show this help\n\n"
        "Date format: YYYY-MM-DD (Bangladesh date)."
    )


def _format_records(records: list[dict], day: str, title: str) -> str:
    if not records:
        return f"{title}\nDate: {day}\nএই তারিখে কোনো উৎপাদন রেকর্ড পাওয়া যায়নি।"
    output = [title, f"Date: {day}", f"Job records: {len(records)}", ""]
    for row in records:
        output.append(
            f"{row['unit']} | Line {row['line']} | Job {row['job']}\n"
            f"Total: {row['total']:,.0f} pcs "
            f"(GWH {row['total_gwh']:,.0f} + OTWH {row['total_otwh']:,.0f})"
        )
        if row["hourly"]:
            hourly_text = ", ".join(
                f"H{x['hour']}: {x['qty']:,.0f}" for x in row["hourly"]
            )
            output.append(f"Hourly: {hourly_text}")
        if not row["hourly_matches_total"]:
            output.append(
                f"WARNING: Hourly sum {row['hourly_total']:,.0f} != "
                f"total {row['total']:,.0f}"
            )
        output.append("")
    return "\n".join(output)


def handle_update(update: dict[str, Any], token: str) -> None:
    message = update.get("message") or update.get("edited_message")
    if not isinstance(message, dict) or not message.get("text"):
        return
    chat = message.get("chat") or {}
    chat_id = chat.get("id")
    if chat_id is None:
        return
    allowed = {
        item.strip()
        for item in os.environ.get("TELEGRAM_ALLOWED_CHAT_IDS", "").split(",")
        if item.strip()
    }
    if not allowed or str(chat_id) not in allowed:
        return
    text = str(message["text"]).strip()
    # Ignore commands addressed to a different bot and remove our own suffix.
    text = re.sub(r"@\w+", "", text.split()[0], count=1) + (
        " " + " ".join(text.split()[1:]) if len(text.split()) > 1 else ""
    )
    parts = text.split()
    command = parts[0].split("@", 1)[0].lower()

    if command in ("/start", "/help"):
        _send(token, chat_id, _help())
        return
    if command == "/units":
        try:
            data = fetch_production()
            units = data["units"]
            _send(token, chat_id, "Available units:\n" + (
                ", ".join(units) if units else "No active units found."
            ))
        except Exception:
            _send(token, chat_id, "ERP data এখন পাওয়া যাচ্ছে না। কিছুক্ষণ পর আবার চেষ্টা করুন।")
        return
    if command == "/lines":
        if len(parts) != 2:
            _send(token, chat_id, "ব্যবহার: /lines U-2")
            return
        try:
            data = fetch_production()
            unit = parts[1].upper()
            lines = sorted({r["line"] for r in data["records"] if r["unit"].upper() == unit})
            _send(token, chat_id, f"{unit} lines:\n" + (", ".join(lines) if lines else "No lines found."))
        except Exception:
            _send(token, chat_id, "ERP data এখন পাওয়া যাচ্ছে না। কিছুক্ষণ পর আবার চেষ্টা করুন।")
        return
    if command != "/report":
        _send(token, chat_id, "অজানা কমান্ড। /help লিখে ব্যবহারবিধি দেখুন।")
        return

    if len(parts) < 2 or len(parts) > 4:
        _send(token, chat_id, "ব্যবহার: /report U-2 209 [YYYY-MM-DD] অথবা /report U-2")
        return
    unit_arg = parts[1].upper()
    line_arg = None
    date_arg = None
    if len(parts) >= 3:
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", parts[2]):
            date_arg = parts[2]
        else:
            line_arg = parts[2]
    if len(parts) == 4:
        date_arg = parts[3]
    try:
        day = normalize_date(date_arg)
    except ValueError:
        _send(token, chat_id, "তারিখ সঠিক নয়। YYYY-MM-DD ব্যবহার করুন।")
        return
    try:
        data = fetch_production(day)
        if unit_arg == "ALL":
            selected = data["records"]
            title = "All units production report"
        else:
            selected = [r for r in data["records"] if r["unit"].upper() == unit_arg]
            title = f"{unit_arg} production report"
        if line_arg:
            selected = [r for r in selected if r["line"] == line_arg]
            title += f" | Line {line_arg}"
        if unit_arg != "ALL" and not any(r["unit"].upper() == unit_arg for r in data["records"]):
            title += " (no active data)"
        response_text = _format_records(selected, day, title)
        for chunk in _chunks(response_text):
            _send(token, chat_id, chunk)
    except Exception:
        _send(token, chat_id, "ERP রিপোর্ট আনা যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।")


def handle_webhook(payload: dict[str, Any]) -> None:
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "")
    if not token:
        raise RuntimeError("TELEGRAM_BOT_TOKEN is not configured")
    handle_update(payload, token)
