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

## Important data-mapping note
The current ERP integration maps job-level `DAY_TARGET`, `HRLY_TARGET`, `INPUT_QTY`, `OUTPUT_QTY`, and GWH/OTWH achieved fields. Mapping a field is not the same as validating its aggregation scope. In the supplied sample, floor `HRLY_TARGET` (2,769) and `gdata` `HRLY_TARGET` (2,773) differ, and the sample's job list is truncated. The dashboard therefore withholds the combined hourly-target KPI until its correct ERP aggregation level is confirmed. Input/output aggregate cards also remain unavailable if any included job row lacks a numeric value; missing values are not silently treated as zero. APM responsibility is not supplied by the current board response and must be configured separately.

The API route returns the discovered field names to support the next mapping/verification step.


## Dashboard verification

The `.github/workflows/dashboard-ci.yml` workflow runs on changes to the dashboard and checks TypeScript with `npx tsc --noEmit`, followed by a production build with `npm run build`. It installs dependencies without committing a lockfile because this project currently has no `package-lock.json`. A committed lockfile should be added in a later dependency-management task for fully reproducible installs.
