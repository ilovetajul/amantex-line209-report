# Amantex Production Dashboard

A separate, read-only Next.js dashboard for Amantex ERP production data.

## Architecture
- This app lives in `dashboard/` and is deployed separately from the Telegram bot. The repository includes Netlify configuration at its root; use `dashboard/` as the application root when configuring a separate dashboard deployment.
- It does not modify or replace the existing Telegram Bot backend.
- The browser calls the same-origin `/api/production` route. ERP requests are made server-side.
- All dashboard labels and navigation are English.
- Public, no-login viewing is intentional per the project owner's instruction.

## Environment variables
Optional:
- `ERP_BASE_URL` (default: `https://erp.amantexbd.com`)
- `ERP_BOARD_USER_ID` (default: `11`)
- `ERP_COMPANY_ID` (default: `null`)

No Telegram credentials are used by this dashboard.

## Run locally
```bash
npm install
npm run dev
```

## ERP field mapping and aggregation
The API maps job-level `DAY_TARGET`, `HRLY_TARGET`, `INPUT_QTY`, `OUTPUT_QTY`, GWH/OTWH achieved quantities, and hourly production. A field being present on a job row does not by itself prove that summing it is valid at floor or company level.

### Full U-1 response validation
A complete, untrimmed U-1 `GetDataForTargetSettingBoard` response was supplied for validation. It contains 33 job records across 17 production lines. The following checks were calculated from all 33 job rows and compared with the selected-floor summary:

| Measure | Sum of 33 job rows | U-1 floor summary | Result |
|---|---:|---:|---|
| `DAY_TARGET` / `DAILY_TARGET` | 32,200 | 32,200 | Match |
| `INPUT_QTY` | 226,345 | 226,345 | Match |
| `OUTPUT_QTY` | 191,001 | 191,001 | Match |
| `ACHV_QTY_GWH` | 20,021 | 20,021 | Match |
| `ACHV_QTY_OTWH` | 9,484 | 9,484 | Match |
| H1–H21 hourly production | 29,505 | 29,505 | Match |
| `HRLY_TARGET` | 3,711 | 2,769 | Mismatch |

The selected-floor `gdata` also matches U-1 for Input, Output, GWH/OTWH achieved, and the H1–H21 hourly production totals. Its `HRLY_TARGET` is 2,773, which differs from both the job-row sum (3,711) and the floor field (2,769). The hourly-target KPI must therefore remain withheld until ERP aggregation semantics are confirmed.

The floor `PRODUCED_MIN` is 266,216 while `gdata.PRODUCED_MIN` is 263,298, a difference of 2,918. Do not silently choose one value or aggregate job-row `PRODUCED_MIN` (the job rows in this response contain zero there). The supplied response's `tdata` values are substantially larger than U-1 values and appear to represent a broader scope, but that scope has not been independently confirmed from ERP documentation.

**Implementation consequence:** Input/Output and Daily Target job-row aggregation are validated against this U-1 sample. The UI still guards Input/Output totals when any filtered job row lacks a numeric value. Hourly Target and Produced Minutes remain unverified and must not be presented as reconciled totals. This is one U-1 sample, not proof that every unit/date behaves identically.

APM responsibility is not supplied by the current board response and must be configured separately.

## Dashboard verification

The `.github/workflows/dashboard-ci.yml` workflow runs on changes to the dashboard and checks TypeScript with `npx tsc --noEmit`, followed by a production build with `npm run build`. It installs dependencies without committing a lockfile because this project currently has no `package-lock.json`. A committed lockfile should be added in a later dependency-management task for fully reproducible installs.
