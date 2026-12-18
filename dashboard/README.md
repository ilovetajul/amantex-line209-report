# Amantex Production Dashboard

A separate, read-only Next.js dashboard for Amantex ERP production data.

## Architecture
- This app lives in `dashboard/` and is intended for a separate Vercel project with Root Directory set to `dashboard`.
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
The current ERP integration confirms hourly production quantity and GWH/OTWH achieved fields from the existing read-only client. Daily/hourly target, input, output, APM, and historical target fields must be mapped from verified ERP response fields before those metrics are displayed. The UI deliberately shows unavailable values as a dash rather than inventing numbers.

The API route returns the discovered field names to support the next mapping/verification step.
