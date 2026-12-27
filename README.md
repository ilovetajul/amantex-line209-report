# Amantex Production Reporting & Dashboard

A production-reporting project for **Amantex garments manufacturing**. The repository combines an existing Telegram production-reporting bot with a separate, read-only web dashboard that reads production data from Amantex ERP.

The main purpose is to make production information easier to monitor by unit, line, job and working hour, while keeping the existing Telegram reporting workflow intact.

> **Important:** The dashboard and Telegram bot are separate parts of this repository. Dashboard changes must not break the existing bot. The current dashboard work is being developed on a feature branch and has not been merged into `main`.

## What this project contains

| Part | Purpose | Main technology |
|---|---|---|
| Telegram production bot | Delivers scheduled and command-based production reports | Python, Telegram Bot API, GitHub Actions |
| ERP data client | Reads unit, line, job and hourly production information | Python, Requests, Amantex ERP API |
| Production dashboard | Public, read-only web dashboard for production monitoring | Next.js, React, TypeScript, Tailwind CSS, Chart.js |
| Dashboard API | Fetches ERP data server-side and returns dashboard-ready JSON | Next.js Route Handler |
| CI checks | Checks dashboard TypeScript and production build | GitHub Actions |

## Dashboard: Amantex Production Dashboard

The dashboard is a separate web application inside `dashboard/`. It is intended for public, read-only viewing and does not require a user login, as requested for this project.

### Main capabilities

- View production information for active units and production lines.
- Review job-level production by unit, line, buyer, style, order and job.
- Show GWH and OTWH achievement and combined production.
- Review hourly production values (H1–H21 when returned by ERP).
- Compare the selected date with the previous day and the same weekday from the previous week.
- Review recent production history and performance trends.
- Filter the dashboard by unit, selected lines, buyer and job/style search.
- Export reports, including PDF and CSV features implemented in the dashboard.
- Display production alerts/insights based on the loaded data.
- Show selected-floor operational metrics separately from line/job-filtered KPIs.

### Data source and request flow

The dashboard reads from the Amantex ERP endpoints:

- `/api/common/GetSewingFloorData` — obtains the ERP production-floor list and floor IDs.
- `/api/ie/GmtIeTarget/GetDataForTargetSettingBoard` — obtains the selected-date production-board response.

The browser calls the dashboard's same-origin endpoint:

```text
GET /api/production?date=YYYY-MM-DD
```

The Next.js server calls the ERP. The browser does not need direct ERP credentials. The dashboard API is read-only; it does not write production data back to ERP.

### Important ERP data rules

The dashboard must not treat every field found in a job row as safely additive. The supplied complete ERP samples for U-1 through U-6 were checked against their selected-floor summaries.

- Job-row Daily Target, Input Qty, Output Qty, GWH/OTWH achievement and hourly production reconciled with the selected-floor summary in the supplied samples.
- A missing or non-numeric Input/Output value must not silently become zero in a total. The dashboard/export logic only displays a complete total when all included rows have numeric values.
- Direct job-row `HRLY_TARGET` sums did **not** match the selected-floor `HRLY_TARGET` in the supplied samples. Do not use the direct job-row sum as a floor or company total.
- The nested `items[].line.HRLY_TARGET` values summed to the selected-floor total in the six supplied samples. They are used only for a **unit-level** hourly target because the nested objects had no usable line identity (`HR_PROD_LINE_ID=0`, `LINE_CODE=null`).
- Input Minutes and Produced Minutes are sourced from the selected-floor summary (`INPUT_MIN`, `PRODUCED_MIN`) and shown at unit scope. They are not attributed to a line, buyer or job.
- Some selected-floor minute/hourly totals differ from the response's `gdata` totals. The ERP rule behind those differences has not been established. Do not replace floor-summary metrics with `gdata` or `tdata` without further verification.
- The uploaded samples represent one response per unit, not every production date. Their date field did not establish the actual production date; date-wide behavior still needs live validation.

More detailed validation figures and implementation notes are maintained in [Dashboard technical documentation](dashboard/README.md).

### Active unit status

The project owner confirmed that **U-7 is currently non-operational**. The dashboard excludes U-7 from its active unit list and displayed production records. This is a dashboard availability rule, not deletion of ERP data. The ERP floor lookup is unchanged. If U-7 becomes operational, review the inactive-unit rule in `dashboard/app/api/production/route.ts` and the unit selector before re-enabling it.

### Dashboard technology

- Next.js 15
- React 19
- TypeScript
- Tailwind CSS 3
- Chart.js and react-chartjs-2
- Lucide React icons
- Node.js 20 in the GitHub Actions dashboard CI workflow

Dashboard package scripts are defined in `dashboard/package.json`.

### Run the dashboard locally

Requirements: Node.js 20 or later and npm.

```bash
cd dashboard
npm install
npm run dev
```

Open the local URL printed by Next.js (normally `http://localhost:3000`).

Production build:

```bash
npm run build
npm run start
```

Optional server environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `ERP_BASE_URL` | `https://erp.amantexbd.com` | ERP base URL |
| `ERP_BOARD_USER_ID` | `11` | ERP board user parameter |
| `ERP_COMPANY_ID` | `null` | ERP company parameter |

The dashboard currently does not use Telegram credentials.

## Telegram production reporting

The Telegram reporting code is separate from the dashboard.

### Main files

- `bot.py` — Telegram command router and report formatting.
- `erp_api.py` — read-only ERP API client used by the command-based bot.
- `report.py` — existing scheduled Line 209 report script using Playwright to read the ERP production board.
- `api/index.py` — serverless webhook entry point.
- `tests/test_bot.py` — bot tests.\n- `tests/test_report_line_selector.py` — regression guard that the scheduled report continues to target Line 209.
- `requirements.txt` — Python dependencies.

### Bot commands

The command-based bot supports:

```text
/help
/units
/lines U-2
/report U-2 209
/report U-2
/report all
/report U-2 209 2026-12-15
```

Dates use `YYYY-MM-DD` and Bangladesh calendar dates.

The bot restricts responses to the configured Telegram chat IDs. Required deployment secrets/environment variables include:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_ALLOWED_CHAT_IDS` for the command-based bot
- `TELEGRAM_CHAT_ID` for the scheduled Line 209 report workflow

Do not commit real tokens, chat IDs, cookies or other secrets to the repository.

### Scheduled Line 209 report

The workflow `.github/workflows/production_report.yml` runs the existing Line 209 reporting script on a schedule. Its cron expressions are UTC; the comments in the workflow explain the intended Bangladesh-time schedule. This workflow is independent of the dashboard CI workflow. Dashboard CI also runs a small regression guard to prevent the scheduled report selector from drifting away from Line 209.

## Repository layout

```text
.
├── .github/
│   └── workflows/
│       ├── api-diagnostic.yml
│       ├── dashboard-ci.yml
│       ├── production_report.yml
│       └── telegram-bot-ci.yml
├── api/
│   └── index.py
├── dashboard/
│   ├── app/
│   │   ├── api/production/route.ts
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── historical-analysis.tsx
│   │   ├── production-alerts.tsx
│   │   ├── production-dashboard.tsx
│   │   └── report-export.tsx
│   ├── README.md
│   ├── package.json
│   ├── package-lock.json
│   └── next.config.mjs
├── tests/
│   └── test_bot.py
├── bot.py
├── erp_api.py
├── report.py
├── requirements.txt
├── netlify.toml
└── vercel.json
```

## GitHub Actions and verification

### Dashboard CI

`.github/workflows/dashboard-ci.yml` runs TypeScript validation and a Next.js production build for dashboard changes and pull requests:

1. Install Node.js 20.
2. Install dashboard dependencies.
3. Install dependencies with `npm ci` using the committed lockfile.
4. Run `npx tsc --noEmit`.
5. Run `npm test` for ERP aggregation regression tests, including supplied U-1 sample regressions.
6. Run `npm run build`.

The dashboard aggregation tests cover missing/null/invalid quantities, complete-total guards and unit-level metric mapping. A committed `dashboard/package-lock.json` is used by CI with `npm ci` so dependency installation is reproducible. When changing dashboard dependencies, update `package.json` and regenerate/commit the lockfile together.

### Telegram workflows

The repository also contains separate Telegram bot CI and scheduled report workflows. Keep these workflows independent when changing the dashboard.

## Deployment notes

- The Netlify configuration is at the repository root in `netlify.toml`; its build base is `dashboard` and the official `@netlify/plugin-nextjs` adapter is enabled for server routes/API functions.
- For a separate dashboard site, configure the dashboard application root/build base consistently with that file.
- A previous Netlify preview deployment was created during development, but a successful GitHub build does not by itself prove that the latest code is deployed to production.
- Hosting credits/quotas have been a constraint. Prefer a free/no-cost workflow and do not trigger paid deployment services or spend credits without the project owner's approval.
- Do not merge the feature branch into `main`, change the production site, or alter the existing Telegram bot deployment without explicit approval.

## Current development status

**Current working branch:** `fix/priority-1-erp-aggregation-validation`

**Pull request:** [PR #4 — prevent partial ERP input/output aggregation](https://github.com/ilovetajul/amantex-line209-report/pull/4)

**Latest verified dashboard CI after adding ERP aggregation regression tests:** commit `b15e786f88e40441fd03a1a64e350dee453e5eb5`, [GitHub Actions run](https://github.com/ilovetajul/amantex-line209-report/actions/runs/51967774331). TypeScript check, all 7 aggregation tests and the Next.js production build succeeded.

The feature branch is separate from `main`. The PR is open and unmerged. No production deployment is implied by the CI result.

## Known limitations and next work

1. Extend automated tests to cover full API response normalization and additional ERP edge cases.
2. Validate the API response against live ERP data for multiple real production dates, not only the six supplied unit snapshots.
3. Establish why selected-floor `HRLY_TARGET`, `INPUT_MIN` and `PRODUCED_MIN` can differ from `gdata`; do not guess the ERP scope.
4. Confirm how ERP date parameters map to the actual production date. The supplied files did not establish this.
5. Add a committed npm lockfile and use reproducible dependency installation.
6. Define a safe, configurable APM/Line Chief-to-line responsibility mapping; the current ERP board response does not provide APM ownership.
7. Continue regression checks to ensure dashboard changes do not affect the Telegram bot.

## Project maintenance rules

- Protect the existing Telegram bot and its scheduled reporting workflow.
- Keep dashboard work isolated from bot changes whenever possible.
- Treat missing ERP data as unavailable, not as zero, unless the ERP contract explicitly defines zero.
- Do not claim a metric is validated beyond the units, samples and dates actually checked.
- Never commit credentials or personal access tokens.
- Do not merge to `main` or deploy production without the project owner's explicit approval.

---

For dashboard-specific field mappings and sample-by-sample validation, start with [dashboard/README.md](dashboard/README.md).
