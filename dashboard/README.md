# Amantex Production Dashboard — Technical Notes

This document records how the dashboard works, what has been implemented, what the supplied ERP samples proved, and what must be checked before future changes. It is intended both for project maintenance and for a new developer who needs to understand the implementation.

For the overall repository (including the Telegram bot), see the root [README.md](../README.md).

## 1. Purpose and boundaries

The dashboard is a separate, public, read-only Next.js application in this `dashboard/` directory. It reads production data from Amantex ERP and presents it in English.

- No dashboard login is currently required; this follows the project owner's requirement for a public viewing link.
- The browser calls the same-origin Next.js API route, `/api/production`.
- ERP requests are made server-side.
- The dashboard does not write to ERP.
- The existing Telegram bot and its scheduled Line 209 workflow are separate and must not be disrupted by dashboard changes.

## 2. Technology

| Layer | Technology |
|---|---|
| Framework | Next.js 15.5 |
| UI | React 19.2 |
| Language | TypeScript 5.7 |
| Styling | Tailwind CSS 3.4 |
| Charts | Chart.js 4.5, react-chartjs-2 |
| Icons | Lucide React |
| Runtime | Node.js 20 for GitHub Actions CI |

See `package.json` for the exact dependency ranges and scripts.

## 3. Main features

The current dashboard implementation includes:

- Unit and production-line selection, including independent multi-select for multiple active units (U-1–U-6) and multiple lines across the selected units.
- Buyer and job/style search filters.
- Production quantities by job/line, with GWH and OTWH shown separately and as combined achievement.
- Hourly production values from ERP `prods` records (H1–H21 where present).
- Daily target, achievement, achievement rate and remaining target calculations.
- Company overview and filtered production views.
- Previous-day and previous-week comparison.
- Recent history/trend charts and hourly analysis.
- Production alerts/insights.
- PDF and CSV report export.
- A separate Unit Operations Summary for selected-floor metrics.

Company Overview Input/Output totals and filtered Input/Output totals are guarded: a complete total is shown only if every included record has a numeric value. Missing values are not silently treated as zero.

## 4. ERP endpoints and request flow

The API route is `app/api/production/route.ts`.

1. Read the floor list from `/api/common/GetSewingFloorData`.
2. Extract ERP floor IDs and send them to `/api/ie/GmtIeTarget/GetDataForTargetSettingBoard`.
3. Pass the selected date as `pRF_CALENDAR_DATE`, the floor ID list as `pHR_PROD_FLR_LST`, board user ID as `pSC_USER_ID`, and company parameter as `pHR_COMPANY_ID`.
4. Normalize ERP values and return JSON containing `units`, `activeUnits`, `unitMetrics`, `records`, `availableFields` and `mappingStatus`.

The default date is calculated in the `Asia/Dhaka` timezone. The API accepts a date in `YYYY-MM-DD` format and validates that it is a real calendar date.

### Optional environment variables

| Variable | Default | Purpose |
|---|---|---|
| `ERP_BASE_URL` | `https://erp.amantexbd.com` | ERP host |
| `ERP_BOARD_USER_ID` | `11` | Value sent as `pSC_USER_ID` |
| `ERP_COMPANY_ID` | `null` | Value sent as `pHR_COMPANY_ID` |

No Telegram token is used by the dashboard.

## 5. ERP field mapping and aggregation rules

**Do not assume that every numeric field on a job row can be summed.** The same response contains job rows, selected-floor summary values, nested `line` objects, `gdata`, `tdata` and `inchrs`. These are different aggregation layers and are not interchangeable.

### Job/line production records

The dashboard maps the following from each ERP job item:

- Unit and `LINE_CODE`
- `JOB_NO`, buyer, style and order
- `ACHV_QTY_GWH` and `ACHV_QTY_OTWH`; combined achievement is their sum
- Hourly production from `prods[].HOUR_NO` and `prods[].PROD_QTY`
- `DAY_TARGET`, `HRLY_TARGET`, `INPUT_QTY`, `OUTPUT_QTY` and other optional job-level fields where supplied

The supplied U-1 to U-6 samples showed that job-row sums for Daily Target, Input, Output, GWH, OTWH and hourly production reconcile with the selected-floor summary. The hourly `prods` quantities also reconcile with the H1–H21 job-row totals in the checked samples.

### Incomplete Input/Output protection

A missing, empty or non-numeric Input/Output field must not be counted as zero in a summary. The dashboard uses a complete-field rule: a total is available only when there is at least one included row and every included row has a numeric value.

This rule is also applied to report-export summaries.

### Unit-level operational metrics

The API now returns a `unitMetrics` entry for each active unit. The UI shows these separately from line/job-filtered KPIs:

| Dashboard metric | ERP source | Display scope |
|---|---|---|
| Daily Target | Floor `DAILY_TARGET` | Unit |
| Hourly Target | Sum of nested `items[].line.HRLY_TARGET` values, only if all are numeric | Unit only |
| Input Minutes | Floor `INPUT_MIN` | Unit |
| Produced Minutes | Floor `PRODUCED_MIN` | Unit |
| Achievement | Floor `ACHV_QTY_GWH` + `ACHV_QTY_OTWH`, only when both exist | Unit |

These values intentionally ignore line, buyer and job filters. If a value is missing, it remains unavailable rather than being shown as zero.

**Why Hourly Target is unit-only:** Direct job-row `HRLY_TARGET` sums did not match the selected-floor summary. The nested `items[].line.HRLY_TARGET` sum matched the floor summary in all six supplied unit samples, but the nested objects had `HR_PROD_LINE_ID=0` and `LINE_CODE=null`. Therefore, the nested values cannot safely be assigned to a specific line or job.

### Supplied sample validation: U-1 to U-6

One complete response sample per unit was supplied and checked. These are sample-level results, not proof of every production date.

| Unit | Job rows | Lines | Daily Target | Input Qty | Output Qty | GWH | OTWH | Total Achievement | Floor Hourly Target |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| U-1 | 33 | 17 | 32,200 | 226,345 | 191,001 | 20,021 | 9,484 | 29,505 | 2,769 |
| U-2 | 31 | 18 | 18,183 | 130,010 | 97,694 | 9,433 | 7,582 | 17,015 | 1,713 |
| U-3 | 34 | 20 | 37,614 | 213,101 | 172,225 | 18,662 | 15,238 | 33,900 | 3,330 |
| U-4 | 30 | 16 | 26,769 | 239,719 | 223,688 | 16,944 | 9,135 | 26,079 | 2,112 |
| U-5 | 22 | 17 | 42,030 | 442,692 | 412,220 | 22,819 | 17,196 | 40,015 | 3,361 |
| U-6 | 16 | 12 | 19,791 | 253,769 | 221,115 | 10,812 | 7,224 | 18,036 | 1,735 |

For these six supplied samples:
- Daily Target, Input Qty, Output Qty, GWH and OTWH job-row totals reconciled with the selected-floor summary.
- Hourly production reconciled with the checked job-row totals and `prods[].PROD_QTY`.
- Direct job-row `HRLY_TARGET` totals did not match the floor summary: U-1 3,711 vs 2,769; U-2 1,951 vs 1,713; U-3 5,305 vs 3,330; U-4 2,652 vs 2,112; U-5 3,550 vs 3,361; U-6 2,176 vs 1,735.
- Nested `items[].line.HRLY_TARGET` sums matched the floor values for all six samples.
- Nested `items[].line.INPUT_MIN` and `PRODUCED_MIN` sums also matched the floor summary in all six samples.


### Additional two-date U-1 validation (2026-12-24 and 2026-12-26)

The project owner supplied two full U-1 response captures. Their filenames identify the requested dates, but the ERP response fields `obList[0].RF_CALENDAR_DATE`, `gdata.RF_CALENDAR_DATE` and `tdata.RF_CALENDAR_DATE` all contain `0001-01-01T00:00:00`. Therefore these samples allow cross-layer aggregation checks for two different requested captures, but they do **not** prove that ERP honored the requested date.

| Capture filename date | Job rows | Floor Daily Target | Job Daily Target sum | Input Qty sum | Output Qty sum | GWH + OTWH | Floor Input Minutes | Nested line Input Minutes | Floor Produced Minutes | Nested line Produced Minutes | gdata Produced Minutes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2026-12-24 | 23 | 31,863 | 31,863 | 248,361 | 218,983 | 30,021 | 432,900 | 432,900 | 264,680 | 264,680 | 262,063 |
| 2026-12-26 | 28 | 32,554 | 32,554 | 239,587 | 203,385 | 31,026 | 454,650 | 454,650 | 280,212 | 280,212 | 280,213 |

Findings:
- For both captures, job-level Daily Target, Input Qty, Output Qty, GWH and OTWH totals reconcile with the selected-floor values where the corresponding floor fields exist.
- For both captures, nested `items[].line.INPUT_MIN` and `items[].line.PRODUCED_MIN` sums reconcile exactly with the selected-floor summary.
- The `gdata.PRODUCED_MIN` value does not reconcile: it is 2,617 lower than the floor on the 24 December capture and 1 higher on the 26 December capture. The dashboard should continue using the selected-floor `PRODUCED_MIN` for the unit metric, not silently replace it with `gdata`.
- H1–H13 `HR`, `INSP` and `DP` totals match the selected-floor `gdata` values in both captures.
- The top-level `tdata` values are much larger than the U-1 floor values and their aggregation scope is still not established. Do not treat them as U-1 totals.
- `HR_PROD_LINE_ID` and `LINE_CODE` inside the nested `line` objects are zero/null in these responses, so nested operational-minute values remain unit-level only.

Automated regression coverage for these supplied sample values is in `tests/erp-live-sample-regression.test.ts`. These tests lock in the observed cross-layer relationships and known `gdata` discrepancy; they do not simulate a live ERP request or validate the date parameter.

### Date parameter status

The route currently sends `pRF_CALENDAR_DATE=${date}T12:00:00.000Z`. The two supplied payloads do not contain a usable returned calendar date, so this request format remains **unverified**. Do not change it to another timezone or timestamp format without a controlled comparison against the ERP board for the same selected dates. A conclusive date test still requires either a response field that reflects the selected date or independently captured board evidence for each request.

### Selected-floor summary versus gdata

Some selected-floor values differ from `gdata`. The difference is not explained by the supplied evidence, so do not silently substitute one aggregation layer for another.

| Unit | Metric | Floor summary | gdata | gdata − floor |
|---|---|---:|---:|---:|
| U-1 | HRLY_TARGET | 2,769 | 2,773 | +4 |
| U-1 | INPUT_MIN | 429,120 | 429,120 | 0 |
| U-1 | PRODUCED_MIN | 266,216 | 263,298 | −2,918 |
| U-2 | HRLY_TARGET | 1,713 | 1,724 | +11 |
| U-2 | INPUT_MIN | 353,280 | 348,984 | −4,296 |
| U-2 | PRODUCED_MIN | 166,176 | 145,590 | −20,586 |
| U-3 | HRLY_TARGET | 3,330 | 3,337 | +7 |
| U-3 | INPUT_MIN | 440,340 | 440,340 | 0 |
| U-3 | PRODUCED_MIN | 267,564 | 267,566 | +2 |
| U-4 | HRLY_TARGET | 2,112 | 2,114 | +2 |
| U-4 | INPUT_MIN | Floor higher by 7,620 | — | −7,620 |
| U-4 | PRODUCED_MIN | Floor higher by 46,600 | — | −46,600 |
| U-5 | HRLY_TARGET | 3,361 | 3,361 | 0 |
| U-5 | INPUT_MIN | Floor higher by 3,840 | — | −3,840 |
| U-5 | PRODUCED_MIN | Floor higher by 21,001 | — | −21,001 |
| U-6 | HRLY_TARGET | 1,735 | 1,737 | +2 |
| U-6 | INPUT_MIN | 290,580 | 290,580 | 0 |
| U-6 | PRODUCED_MIN | 160,009 | 160,010 | +1 |

For U-4 and U-5, the supplied notes establish the floor-to-`gdata` differences shown above; the exact `gdata` minute totals were not recorded in the compact validation table. The differences remain unresolved.

The `tdata` object contains larger totals and has not been independently confirmed as the selected-floor or company-wide scope. The `inchrs` employee-summary array also differs slightly from the floor summary in some samples. Do not use `tdata`, `gdata` or `inchrs` as replacements for the selected-floor summary without a controlled ERP test or authoritative ERP definition.

### Date limitation

The supplied U-1 to U-6 response files have `RF_CALENDAR_DATE = 0001-01-01T00:00:00`, so their response payloads do not identify the actual production date. An earlier live schema capture records a request using `pRF_CALENDAR_DATE=2026-12-23T17:17:07.316Z`, matching that capture's timestamp, but its returned `RF_CALENDAR_DATE` is still the year-0001 placeholder. This does not prove which production date ERP selected.

The current API route sends the selected date at `12:00:00.000Z`. That serialization remains unverified; do not change it based on assumptions. Confirm the behavior with at least two controlled requests for different selected dates and compare the returned job rows and totals with the ERP board for those same dates. Until then, the API's `date` field represents the requested date, not an independently verified date from ERP.

The API response now includes `dateVerification: "requested_unverified"`, and the dashboard displays a visible warning while this status is present. This is deliberate: the selected/requested date is shown for traceability, but the UI must not imply that ERP independently confirmed it. Remove or revise this warning only after controlled same-date board/API comparisons establish the ERP date behavior.

The project owner supplied mobile ERP board screenshots with U-1 selected for 24 December 2026 and 26 December 2026. These confirm that the board UI displayed those selected dates. They do not expose the underlying request parameters or a machine-readable totals breakdown sufficient to prove that the supplied API JSON is the exact response for each screenshot. Keep the API date-verification warning until those values can be reconciled numerically or a request/response capture is provided.

## 6. Unit availability: U-7

The project owner confirmed U-7 is currently not operational. The dashboard excludes U-7 from active unit metrics and displayed production records. This is a dashboard rule only; it does not delete ERP data or change the Telegram bot.

The inactive-unit rule is in `app/api/production/route.ts` (`INACTIVE_UNITS`). If U-7 becomes operational, review and remove that exclusion deliberately, then test the unit selector and API output.

## 7. Manager, APM and Line Chief mapping

The current ERP board response does not provide APM responsibility ownership. The dashboard now includes a responsibility filter and a separate configuration file:

- Configuration: `config/responsibility-mapping.json`
- Matching logic: `lib/responsibility-mapping.ts`
- Regression tests: `tests/responsibility-mapping.test.ts`

The configuration starts empty intentionally. Do not invent staff names or line assignments. The UI supports selecting more than one unit at a time; line choices are then limited to the selected units. A selected Manager/APM/Line Chief assignment filters the report rows by the configured unit and line coverage. After the project owner confirms the assignments, add entries in this format:

```json
[
  {
    "id": "manager-u1",
    "role": "manager",
    "name": "Confirmed manager name",
    "units": ["U-1"],
    "lines": []
  },
  {
    "id": "apm-multi-unit",
    "role": "apm",
    "name": "Confirmed APM name",
    "units": ["U-1", "U-2"],
    "lines": [
      { "unit": "U-1", "line": "101" },
      { "unit": "U-1", "line": "102" },
      { "unit": "U-2", "line": "201" }
    ]
  },
  {
    "id": "line-chief-u1-group-a",
    "role": "line-chief",
    "name": "Confirmed Line Chief name",
    "units": ["U-1"],
    "lines": [
      { "unit": "U-1", "line": "101" },
      { "unit": "U-1", "line": "102" }
    ]
  }
]
```

Rules:
- A manager with an empty `lines` array covers every line in the listed unit(s).
- APM and Line Chief entries must list their explicitly assigned unit/line pairs.
- A responsibility group can span multiple units, but each listed line is tied to its unit so line numbers cannot accidentally match across units.
- The filter narrows the current report; it does not create ERP assignments or send notifications.
- Keep the list empty until the actual names, unit and line responsibilities are confirmed.

## 8. Local development

Requirements: Node.js 20+ and npm.

```bash
cd dashboard
npm install
npm run dev
```

Open the local URL shown by Next.js (normally `http://localhost:3000`).

For a production build:

```bash
npm run build
npm run start
```

The dashboard `package-lock.json` is generated by GitHub Actions from the package manifest and committed to this feature branch. CI installs dependencies with `npm ci`, so dependency resolution is reproducible from the committed lockfile.

## 9. GitHub Actions CI

Workflow: `.github/workflows/dashboard-ci.yml`

It runs for dashboard changes on the configured feature branch and for pull requests. Steps:
1. Checkout repository.
2. Set up Node.js 20.
3. Install dependencies.
4. Run `npx tsc --noEmit`.
5. Run `npm test` (Node.js test runner with `tsx`).
6. Run `npm run build`.

### Automated ERP aggregation tests

The test suite covers both the pure aggregation helpers and the API response normalization layer.

Test files:
- `tests/erp-aggregation.test.ts` — numeric parsing, complete totals, and floor-level metric mapping.
- `tests/erp-response.test.ts` — ERP response envelopes, floor IDs, unit/line/job normalization, U-7 exclusion, hourly production, missing optional quantities, invalid numeric values, and empty job-row responses.\n- `tests/responsibility-mapping.test.ts` — manager, APM and Line Chief matching, including assignments spanning multiple units.
- `tests/filter-selection.test.ts` — multi-unit selection and unit-scoped multi-line selection.

The API route delegates response transformation to `lib/erp-response.ts`. This keeps the transformation logic independent of Next.js request/response objects, so it can be tested with representative ERP payloads without calling the live ERP.


Test file: `tests/erp-aggregation.test.ts`.

The tests cover:
- Missing, empty and null ERP values remain unavailable (`null`), not zero.
- Valid numeric strings and comma-formatted quantities are parsed.
- Invalid and non-finite quantities are rejected.
- Complete totals are summed only when every value is present and finite.
- Unit-level metrics are mapped from floor summary fields.
- Nested `HRLY_TARGET` is withheld when any nested value is missing.
- GWH + OTWH achievement is available only when both components exist.

The same tested `sumComplete` helper is used by the API's unit metric mapper, dashboard KPI totals and report-export totals. This keeps the missing-value rule consistent across the application.

Latest verified CI run:
- Tested commit: `6e6a4174869dfbad0e39877e1ead095285a2a57f`
- Run: [Dashboard CI #113](https://github.com/ilovetajul/amantex-line209-report/actions/runs/52082370459)
- TypeScript check: success
- ERP aggregation and supplied-sample regression test step: success
- Python Telegram Line 209 selector regression guard: success
- Next.js production build: success

Earlier CI #104 is retained as historical evidence; CI #113 is the latest verified run. The CI result does not verify the live ERP selected-date parameter, live Telegram delivery, or production deployment.

The workflow uses the committed `package-lock.json` with `npm ci`. The latest workflow-only change restricts its token permissions back to read-only; it does not change application code.

A successful CI run checks TypeScript, the aggregation regression tests and build output; it does not prove live ERP correctness, visual behavior on every device, or production deployment.

## 10. Deployment

The repository's root `netlify.toml` uses `dashboard` as the build base and `npm run build` as the build command. It includes the official `@netlify/plugin-nextjs` adapter so Next.js server routes and API endpoints can be packaged for Netlify.

A Netlify deploy preview for this branch completed with the adapter successful and one `Next.js Server Handler` function deployed. This confirms that the adapter packaged a server handler; it does **not** prove that the ERP API request returns live data. The preview's `/api/production` endpoint and multiple real dates still require direct HTTP verification. Hosting credits/quotas are limited; do not start production deploys or spend credits without approval.

No production deployment or merge to `main` is authorized by this documentation.

## 11. Current branch and PR

- Working branch: `fix/priority-1-erp-aggregation-validation`
- Pull request: [PR #4](https://github.com/ilovetajul/amantex-line209-report/pull/4)
- Base branch: `main`
- The PR is open and unmerged at the time of this documentation update.

Continue development on the feature branch. Do not merge to `main` or deploy production unless the project owner explicitly approves it.

## 12. Next tasks

1. Validate `/api/production` against live ERP responses for at least two actual production dates.
2. Confirm the correct ERP date parameter and actual production-date behavior.
3. Investigate selected-floor versus `gdata` discrepancies for `HRLY_TARGET`, `INPUT_MIN` and `PRODUCED_MIN`.
4. Populate Manager/APM/Line Chief names and unit/line assignments only after the project owner supplies the confirmed roster.
5. Perform visual and functional regression checks on the updated UI without starting a paid or credit-consuming deploy.
6. Recheck the Telegram bot and scheduled workflow after any shared repository/configuration changes.

## 13. Maintenance rules

- Keep the Telegram bot and dashboard isolated.
- Never turn missing values into zero unless the ERP contract explicitly defines that behavior.
- Keep unit-level metrics out of line/job-filtered calculations unless ERP identity and aggregation scope are proven.
- Document the exact units, dates and samples used for every data validation claim.
- Never commit tokens, passwords, cookies or secrets.
- Do not merge or deploy production without explicit approval.

### Production-date validation tests

The shared date helper in `lib/production-date.ts` validates real calendar dates and derives the default date in the `Asia/Dhaka` timezone. Regression coverage is in `tests/production-date.test.ts`, including leap days and UTC-to-Dhaka day-boundary behavior. This validates local date handling only; it does not prove which date the ERP endpoint applies to its request parameter.


## 14. Bounded ERP request concurrency (29 Dec 2026)

The dashboard loads the selected production date plus seven comparison dates. These are separate API requests, and each API request currently makes two upstream ERP calls (floor list + board data). To avoid launching all eight dates at once, the UI uses `lib/async-pool.ts` to limit date requests to three concurrent tasks. The helper preserves result order and is covered by `tests/async-pool.test.ts`.

This is a concurrency limit, not a reduction in the total number of requested dates. Each refresh still requests eight dates; therefore the ERP date-filter behavior must be confirmed before treating previous-day, previous-week or seven-day history as accurate. Until that validation is complete, the UI's `dateVerification: requested_unverified` warning remains required.

Latest verified branch HEAD: `caf7ecef60d544e0633efc51584bdcc23b10bf65`.
- Push CI #52436773683: success.
- Pull Request CI #52436778560: success.
- Netlify deploy preview: Ready at https://6b3320ff23084a36985fd498--amantex-line209-report.netlify.app/ . This confirms preview packaging only; it does not confirm live ERP API success.

### Evidence still required for ERP date verification

For two different selected production dates, provide either (a) a sanitized browser Network request/response capture showing the request's `pRF_CALENDAR_DATE` and the corresponding response's job rows/floor totals, or (b) clear ERP board screenshots with the selected date and the same totals that can be compared to the API response. Remove all Cookie, Authorization, Set-Cookie, session IDs and other tokens before sharing. Never share ERP passwords or login credentials.

The request timestamp format must not be changed until the two-date comparison establishes which format the ERP endpoint actually honors.
