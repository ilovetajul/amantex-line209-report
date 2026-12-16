"""Read-only client for Amantex ERP production-board data."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any
from zoneinfo import ZoneInfo

import requests

BASE_URL = "https://erp.amantexbd.com"
USER_ID = "11"
COMPANY_ID = "null"
TIMEOUT_SECONDS = 30


def _get_json(session: requests.Session, path: str, params: dict | None = None) -> Any:
    response = session.get(f"{BASE_URL}{path}", params=params, timeout=TIMEOUT_SECONDS)
    response.raise_for_status()
    return response.json()


def _as_list(payload: Any, keys: tuple[str, ...], label: str) -> list:
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in keys:
            if isinstance(payload.get(key), list):
                return payload[key]
    raise ValueError(f"Unexpected {label} response format")


def _qty(value: Any) -> float:
    if value in (None, ""):
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    return float(str(value).replace(",", "").strip())


def dhaka_today() -> str:
    return datetime.now(ZoneInfo("Asia/Dhaka")).date().isoformat()


def normalize_date(value: str | None) -> str:
    chosen = value or dhaka_today()
    return date.fromisoformat(chosen).isoformat()


def fetch_production(report_date: str | None = None) -> dict:
    """Return all unit/line/job rows for a Bangladesh calendar date."""
    day = normalize_date(report_date)
    with requests.Session() as session:
        session.headers.update({
            "Accept": "application/json",
            "User-Agent": "Amantex-Telegram-Production-Bot/1.0",
        })
        floors_payload = _get_json(session, "/api/common/GetSewingFloorData")
        floors = _as_list(floors_payload, ("data", "obList", "items", "rows"), "unit list")
        floor_ids = []
        floor_codes = []
        for floor in floors:
            if isinstance(floor, dict):
                if floor.get("HR_PROD_FLR_ID") is not None:
                    floor_ids.append(str(floor["HR_PROD_FLR_ID"]))
                if floor.get("FLOOR_CODE"):
                    floor_codes.append(str(floor["FLOOR_CODE"]))
        if not floor_ids:
            raise ValueError("ERP unit list is empty")

        board_payload = _get_json(
            session,
            "/api/ie/GmtIeTarget/GetDataForTargetSettingBoard",
            params={
                "pRF_CALENDAR_DATE": f"{day}T12:00:00.000Z",
                "pHR_PROD_FLR_LST": ",".join(floor_ids),
                "pSC_USER_ID": USER_ID,
                "pHR_COMPANY_ID": COMPANY_ID,
            },
        )
        board = _as_list(board_payload, ("obList", "data", "items"), "production board")

    records = []
    units = []
    for floor in board:
        if not isinstance(floor, dict):
            continue
        unit = str(floor.get("FLOOR_CODE") or "")
        if unit and unit not in units:
            units.append(unit)
        items = floor.get("items") or []
        if not isinstance(items, list):
            raise ValueError(f"Invalid line/job data for {unit or 'unknown unit'}")
        for item in items:
            if not isinstance(item, dict):
                continue
            line = str(item.get("LINE_CODE") or "")
            if not line:
                continue
            hourly = []
            for row in item.get("prods") or []:
                if isinstance(row, dict):
                    hourly.append({
                        "hour": row.get("HOUR_NO"),
                        "qty": _qty(row.get("PROD_QTY")),
                    })
            gwh = _qty(item.get("ACHV_QTY_GWH"))
            otwh = _qty(item.get("ACHV_QTY_OTWH"))
            total = gwh + otwh
            hourly_total = sum(x["qty"] for x in hourly)
            records.append({
                "unit": unit,
                "line": line,
                "job": str(item.get("JOB_NO") or "N/A"),
                "buyer": str(item.get("BYR_ACC_GRP_NAME_EN") or ""),
                "hourly": hourly,
                "total_gwh": gwh,
                "total_otwh": otwh,
                "total": total,
                "hourly_total": hourly_total,
                "hourly_matches_total": abs(hourly_total - total) < 0.0001,
            })
    return {
        "date": day,
        "units": sorted(set(floor_codes)),
        "active_units": sorted(units),
        "records": records,
    }
