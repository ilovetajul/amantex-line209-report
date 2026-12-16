#!/usr/bin/env python3
"""Read-only diagnostic for the Amantex ERP production-board API."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date, datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import requests

BASE_URL = "https://erp.amantexbd.com"
TIMEOUT_SECONDS = 30
USER_ID = "11"
COMPANY_ID = "null"


def number(value: Any) -> float:
    if value is None or value == "":
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    try:
        return float(str(value).replace(",", "").strip())
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Expected numeric production quantity, got {value!r}") from exc


def get_json(session: requests.Session, path: str, params: dict | None = None) -> Any:
    response = session.get(f"{BASE_URL}{path}", params=params, timeout=TIMEOUT_SECONDS)
    response.raise_for_status()
    try:
        return response.json()
    except requests.exceptions.JSONDecodeError as exc:
        raise RuntimeError(
            f"ERP returned non-JSON content from {path} (HTTP {response.status_code})"
        ) from exc


def unwrap_list(payload: Any, keys: tuple[str, ...], label: str) -> list:
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in keys:
            value = payload.get(key)
            if isinstance(value, list):
                return value
    raise RuntimeError(
        f"Unexpected {label} response shape: {type(payload).__name__}; "
        f"top-level keys={list(payload)[:20] if isinstance(payload, dict) else 'n/a'}"
    )


def fetch_report(unit: str | None, line: str | None, report_date: str) -> dict:
    with requests.Session() as session:
        session.headers.update({
            "Accept": "application/json",
            "User-Agent": "Amantex-ERP-API-Diagnostic/1.1",
        })

        print("1/2 Fetching sewing-floor list...")
        floor_payload = get_json(session, "/api/common/GetSewingFloorData")
        floors = unwrap_list(
            floor_payload, ("data", "obList", "items", "rows"), "unit-list"
        )

        floor_ids: list[str] = []
        floor_names: dict[str, str] = {}
        for floor in floors:
            if not isinstance(floor, dict):
                continue
            floor_id = floor.get("HR_PROD_FLR_ID")
            floor_code = floor.get("FLOOR_CODE")
            if floor_id is not None:
                floor_ids.append(str(floor_id))
                if floor_code:
                    floor_names[str(floor_id)] = str(floor_code)
        if not floor_ids:
            raise RuntimeError("Unit endpoint returned no HR_PROD_FLR_ID values")

        print(f"   Unit IDs discovered: {', '.join(floor_ids)}")
        board_date = f"{report_date}T12:00:00.000Z"

        print("2/2 Fetching production board...")
        board_payload = get_json(
            session,
            "/api/ie/GmtIeTarget/GetDataForTargetSettingBoard",
            params={
                "pRF_CALENDAR_DATE": board_date,
                "pHR_PROD_FLR_LST": ",".join(floor_ids),
                "pSC_USER_ID": USER_ID,
                "pHR_COMPANY_ID": COMPANY_ID,
            },
        )
        board = unwrap_list(
            board_payload, ("obList", "data", "items"), "production-board"
        )

        # Keep a compact structural trace to diagnose mismatched ERP field names
        # or filters without exporting job, buyer, style, or quantity details.
        board_summary = []
        available_units: list[str] = []
        available_lines_by_unit: dict[str, list[str]] = {}
        for floor in board:
            if not isinstance(floor, dict):
                board_summary.append({"entry_type": type(floor).__name__})
                continue
            unit_code = str(floor.get("FLOOR_CODE") or "")
            if unit_code and unit_code not in available_units:
                available_units.append(unit_code)
            items = floor.get("items") or []
            if not isinstance(items, list):
                board_summary.append({
                    "unit_code": unit_code,
                    "entry_keys": sorted(floor.keys()),
                    "items_type": type(items).__name__,
                })
                continue
            line_codes = sorted({
                str(item.get("LINE_CODE") or "")
                for item in items if isinstance(item, dict)
            } - {""})
            available_lines_by_unit[unit_code or "(missing FLOOR_CODE)"] = line_codes
            board_summary.append({
                "unit_code": unit_code,
                "entry_keys": sorted(floor.keys()),
                "item_count": len(items),
                "line_codes": line_codes,
                "first_item_keys": sorted(items[0].keys())
                    if items and isinstance(items[0], dict) else [],
            })

        records = []
        for floor in board:
            if not isinstance(floor, dict):
                continue
            unit_code = str(floor.get("FLOOR_CODE") or "")
            if unit and unit_code.casefold() != unit.casefold():
                continue
            items = floor.get("items") or []
            if not isinstance(items, list):
                raise RuntimeError(f"Invalid items list for unit {unit_code!r}")

            for item in items:
                if not isinstance(item, dict):
                    continue
                line_code = str(item.get("LINE_CODE") or "")
                if line and line_code != str(line):
                    continue

                hourly = []
                for production in item.get("prods") or []:
                    if isinstance(production, dict):
                        hourly.append({
                            "hour_no": production.get("HOUR_NO"),
                            "production_qty": number(production.get("PROD_QTY")),
                        })
                total_gwh = number(item.get("ACHV_QTY_GWH"))
                total_otwh = number(item.get("ACHV_QTY_OTWH"))
                total = total_gwh + total_otwh
                hourly_sum = sum(row["production_qty"] for row in hourly)
                records.append({
                    "unit": unit_code,
                    "line": line_code,
                    "line_id": item.get("HR_PROD_LINE_ID"),
                    "job_no": item.get("JOB_NO"),
                    "buyer": item.get("BYR_ACC_GRP_NAME_EN"),
                    "style": item.get("STYLE_NO"),
                    "order": item.get("ORDER_NO"),
                    "total_gwh": total_gwh,
                    "total_otwh": total_otwh,
                    "total_prod": total,
                    "hourly": hourly,
                    "hourly_sum": hourly_sum,
                    "hourly_matches_total": abs(hourly_sum - total) < 0.0001,
                })

        return {
            "report_date": report_date,
            "board_date_sent": board_date,
            "units_requested": floor_ids,
            "unit_codes_from_unit_endpoint": sorted(floor_names.values()),
            "unit_count": len(floors),
            "board_entry_count": len(board),
            "available_board_units": available_units,
            "available_lines_by_unit": available_lines_by_unit,
            "board_structure": board_summary,
            "record_count": len(records),
            "filters": {"unit": unit, "line": line},
            "records": records,
        }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Read-only Amantex ERP production API diagnostic"
    )
    parser.add_argument("--unit", help="Optional unit filter, e.g. U-2")
    parser.add_argument("--line", help="Optional line filter, e.g. 209")
    parser.add_argument(
        "--date",
        default=datetime.now(ZoneInfo("Asia/Dhaka")).date().isoformat(),
        help="Bangladesh report date in YYYY-MM-DD format (default: today)",
    )
    parser.add_argument(
        "--output", default="api_test_result.json",
        help="JSON output file (default: api_test_result.json)",
    )
    args = parser.parse_args()

    try:
        date.fromisoformat(args.date)
        result = fetch_report(args.unit, args.line, args.date)
        print("\n========== API TEST SUMMARY ==========")
        print(f"Date: {result['report_date']}")
        print(f"Unit endpoint count: {result['unit_count']}")
        print(f"Board entries: {result['board_entry_count']}")
        print(f"Available board units: {result['available_board_units']}")
        print(f"Matched production records: {result['record_count']}")
        if not result["record_count"]:
            print("Available lines by unit:")
            print(json.dumps(result["available_lines_by_unit"], ensure_ascii=False))

        for row in result["records"]:
            print("\n--------------------------------------")
            print(f"Unit {row['unit']} | Line {row['line']} | Job {row['job_no'] or 'N/A'}")
            print(
                f"Total: {row['total_prod']:g} "
                f"(GWH {row['total_gwh']:g} + OTWH {row['total_otwh']:g})"
            )
            print(
                f"Hourly sum: {row['hourly_sum']:g} | "
                f"Matches total: {row['hourly_matches_total']}"
            )
            print("Hourly: " + ", ".join(
                f"{hour['hour_no']}={hour['production_qty']:g}"
                for hour in row["hourly"]
            ))

        Path(args.output).write_text(
            json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        print(f"\nJSON saved: {args.output}")
        if not result["records"]:
            print("WARNING: API responded, but no records matched the filters.")
            return 2
        print("API response parsed; business-data accuracy is NOT yet certified.")
        return 0

    except requests.exceptions.SSLError as exc:
        print(f"SSL ERROR: {exc}", file=sys.stderr)
    except requests.exceptions.RequestException as exc:
        print(f"HTTP/API ERROR: {exc}", file=sys.stderr)
    except (RuntimeError, ValueError) as exc:
        print(f"VALIDATION ERROR: {exc}", file=sys.stderr)
    except Exception as exc:
        print(f"UNEXPECTED ERROR: {type(exc).__name__}: {exc}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
