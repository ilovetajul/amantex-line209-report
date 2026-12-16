#!/usr/bin/env python3
"""Read-only, privacy-minimized full-unit ERP API validation."""
from __future__ import annotations
import json
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
import requests

BASE = "https://erp.amantexbd.com"
REPORT_DATE = "2026-12-15"
USER_ID = "11"
COMPANY_ID = "null"
TIMEOUT = 30

def get_json(session, path, params=None):
    response = session.get(BASE + path, params=params, timeout=TIMEOUT)
    response.raise_for_status()
    return response.json()

def as_number(value):
    if value is None or value == "":
        return 0.0
    return float(str(value).replace(",", "").strip())

def unwrap(payload, keys, label):
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in keys:
            if isinstance(payload.get(key), list):
                return payload[key]
    raise RuntimeError(f"Unexpected {label} response structure")

def main():
    date.fromisoformat(REPORT_DATE)
    with requests.Session() as session:
        session.headers.update({"Accept": "application/json",
                                "User-Agent": "Amantex-ERP-Full-Validation/1.0"})
        floors = unwrap(get_json(session, "/api/common/GetSewingFloorData"),
                        ("data", "obList", "items", "rows"), "unit list")
        floor_ids = [str(x["HR_PROD_FLR_ID"]) for x in floors
                     if isinstance(x, dict) and x.get("HR_PROD_FLR_ID") is not None]
        if not floor_ids:
            raise RuntimeError("No unit IDs returned")
        board = unwrap(get_json(
            session, "/api/ie/GmtIeTarget/GetDataForTargetSettingBoard",
            {"pRF_CALENDAR_DATE": REPORT_DATE + "T12:00:00.000Z",
             "pHR_PROD_FLR_LST": ",".join(floor_ids),
             "pSC_USER_ID": USER_ID, "pHR_COMPANY_ID": COMPANY_ID}),
            ("obList", "data", "items"), "production board")

    units = {}
    mismatch_count = 0
    total_jobs = 0
    total_lines = 0
    duplicate_line_groups = 0
    for unit in board:
        if not isinstance(unit, dict):
            continue
        unit_code = str(unit.get("FLOOR_CODE") or "UNKNOWN")
        items = unit.get("items") or []
        if not isinstance(items, list):
            raise RuntimeError(f"Invalid items list for {unit_code}")
        line_jobs = Counter()
        line_totals = defaultdict(float)
        line_mismatches = defaultdict(int)
        for item in items:
            if not isinstance(item, dict):
                continue
            line = str(item.get("LINE_CODE") or "UNKNOWN")
            line_jobs[line] += 1
            total_jobs += 1
            gwh = as_number(item.get("ACHV_QTY_GWH"))
            otwh = as_number(item.get("ACHV_QTY_OTWH"))
            total = gwh + otwh
            prods = item.get("prods") or []
            if not isinstance(prods, list):
                raise RuntimeError(f"Invalid hourly list for {unit_code}/{line}")
            hourly_sum = sum(as_number(p.get("PROD_QTY"))
                             for p in prods if isinstance(p, dict))
            line_totals[line] += total
            if abs(hourly_sum - total) >= 0.0001:
                mismatch_count += 1
                line_mismatches[line] += 1
        lines = []
        for line in sorted(line_jobs, key=lambda x: (not x.isdigit(), int(x) if x.isdigit() else x)):
            jobs = line_jobs[line]
            if jobs > 1:
                duplicate_line_groups += 1
            lines.append({"line": line, "job_records": jobs,
                          "multiple_jobs_on_line": jobs > 1,
                          "hourly_total_mismatches": line_mismatches[line]})
        total_lines += len(line_jobs)
        units[unit_code] = {"line_count": len(line_jobs),
                            "job_record_count": sum(line_jobs.values()),
                            "multi_job_line_count": sum(1 for n in line_jobs.values() if n > 1),
                            "hourly_total_mismatch_count": sum(line_mismatches.values()),
                            "lines": lines}
    result = {
        "report_date": REPORT_DATE,
        "units_requested": len(floor_ids),
        "board_unit_count": len(units),
        "board_entry_count": len(board),
        "total_line_count": total_lines,
        "total_job_records": total_jobs,
        "multi_job_line_groups": duplicate_line_groups,
        "hourly_total_mismatch_records": mismatch_count,
        "units": units,
        "privacy_note": "No job numbers, buyer, style, order, or per-line production quantities are included."
    }
    Path("api_full_validation_summary.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in result.items() if k != "units"},
                     ensure_ascii=False, indent=2))
    for unit_code, details in units.items():
        print(f"{unit_code}: lines={details['line_count']}, "
              f"job_records={details['job_record_count']}, "
              f"multi_job_lines={details['multi_job_line_count']}, "
              f"hourly_mismatches={details['hourly_total_mismatch_count']}")
        for row in details["lines"]:
            if row["multiple_jobs_on_line"] or row["hourly_total_mismatches"]:
                print(f"  Line {row['line']}: jobs={row['job_records']}, "
                      f"hourly_mismatches={row['hourly_total_mismatches']}")
    if not units or mismatch_count:
        raise SystemExit(2)

if __name__ == "__main__":
    main()
