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
| Direct job-row `HRLY_TARGET` | 3,711 | 2,769 | Mismatch |

The selected-floor `gdata` also matches U-1 for Input, Output, GWH/OTWH achieved, and the H1–H21 hourly production totals. Its `HRLY_TARGET` is 2,773, which differs from both the direct job-row sum (3,711) and the floor field (2,769).

### Full U-2 response validation
A complete, untrimmed U-2 response contains 31 job records across 18 production lines. The main production quantities reconcile with both the selected-floor summary and `gdata`:

| Measure | Sum of 31 job rows | U-2 floor summary | U-2 `gdata` | Result |
|---|---:|---:|---:|---|
| `DAY_TARGET` / `DAILY_TARGET` | 18,183 | 18,183 | 18,183 | Match |
| `INPUT_QTY` | 130,010 | 130,010 | 130,010 | Match |
| `OUTPUT_QTY` | 97,694 | 97,694 | 97,694 | Match |
| `ACHV_QTY_GWH` | 9,433 | 9,433 | 9,433 | Match |
| `ACHV_QTY_OTWH` | 7,582 | 7,582 | 7,582 | Match |
| H1–H21 hourly production | 17,015 | 17,015 | 17,015 | Match |
| Direct job-row `HRLY_TARGET` | 1,951 | 1,713 | 1,724 | Mismatch |

For both U-1 and U-2, every job row has a nested `line` object. Its `HRLY_TARGET`, `INPUT_MIN`, and `PRODUCED_MIN` values are numeric on every supplied job row. Summing these nested values across the job rows exactly reproduces the selected-floor summary:

| Unit | Nested `line.HRLY_TARGET` sum | Floor `HRLY_TARGET` | Nested `line.INPUT_MIN` sum | Floor `INPUT_MIN` | Nested `line.PRODUCED_MIN` sum | Floor `PRODUCED_MIN` |
|---|---:|---:|---:|---:|---:|---:|
| U-1 | 2,769 | 2,769 | 429,120 | 429,120 | 266,216 | 266,216 |
| U-2 | 1,713 | 1,713 | 353,280 | 353,280 | 166,176 | 166,176 |

This corrects the earlier assumption that the minute values were absent from the response: the direct job-row `INPUT_MIN` and `PRODUCED_MIN` fields are zero, but the nested `line` object carries the values that reconcile to the selected-floor summary.

### Remaining floor-summary versus gdata discrepancy
The nested `line` sums match the selected-floor summary, but the selected-floor summary does not always match `gdata`:

| Unit | Measure | Floor summary / nested sum | `gdata` | Difference (`gdata` − floor) |
|---|---|---:|---:|---:|
| U-1 | `HRLY_TARGET` | 2,769 | 2,773 | +4 |
| U-1 | `INPUT_MIN` | 429,120 | 429,120 | 0 |
| U-1 | `PRODUCED_MIN` | 266,216 | 263,298 | −2,918 |
| U-2 | `HRLY_TARGET` | 1,713 | 1,724 | +11 |
| U-2 | `INPUT_MIN` | 353,280 | 348,984 | −4,296 |
| U-2 | `PRODUCED_MIN` | 166,176 | 145,590 | −20,586 |

The nested object is not safely attributable to a production line from these samples: its `HR_PROD_LINE_ID` is 0 and `LINE_CODE` is null on every supplied row. Do not use it as a per-line KPI or sum it after grouping by production line without further ERP evidence.

**What is established:** the embedded `line` metrics reconcile to each selected-floor summary for both supplied units. The discrepancy is specifically between that selected-floor result and the response's `gdata` grand-total object for some fields. The underlying ERP rule that causes those `gdata` differences is not established by these two snapshots; do not assume it is a date, filter, or company-scope issue without a controlled ERP test or vendor confirmation.

The `tdata` object contains much larger totals and has not been independently confirmed as the selected-floor or company-wide scope for dashboard use. Do not substitute `tdata` for either the floor summary or `gdata`.

### Dashboard implementation decision
- Keep validated job-row totals for Daily Target, Input, Output, GWH/OTWH Achievement, and hourly production.
- Do not sum direct job-row `HRLY_TARGET` to produce a dashboard total.
- Floor-level `HRLY_TARGET`, `INPUT_MIN`, and `PRODUCED_MIN` can be read from the floor summary (and are reproduced by the nested `line` sums in these two samples). The current dashboard API does not yet expose these floor-summary values as dedicated unit-level metrics.
- Keep these metrics withheld from filtered line-level views. The nested `line` object has no usable line identity in the supplied samples.
- Before enabling company-wide minute or hourly-target KPIs, investigate the floor-versus-`gdata` discrepancy across more units/dates and confirm the ERP's intended aggregation scope.
- The UI still guards Input/Output totals when any filtered job row lacks a numeric value.
- These are two unit snapshots, not proof that every unit/date behaves identically.

APM responsibility is not supplied by the current board response and must be configured separately.

## Dashboard verification

The `.github/workflows/dashboard-ci.yml` workflow runs on changes to the dashboard and checks TypeScript with `npx tsc --noEmit`, followed by a production build with `npm run build`. It installs dependencies without committing a lockfile because this project currently has no `package-lock.json`. A committed lockfile should be added in a later dependency-management task for fully reproducible installs.


### Additional cross-check: `inchrs` employee-summary array
The selected-floor object also contains an `inchrs` array. Summing its minute fields does not consistently reproduce the floor summary, which confirms that these response substructures must not be treated as interchangeable totals:

| Unit | `inchrs` Input Minutes sum | Floor Input Minutes | `inchrs` Produced Minutes sum | Floor Produced Minutes |
|---|---:|---:|---:|---:|
| U-1 | 429,120 | 429,120 | 266,217 | 266,216 |
| U-2 | 353,484 | 353,280 | 166,177 | 166,176 |

The U-1/U-2 `inchrs` Produced Minutes totals are each one minute above the floor value; U-2 `inchrs` Input Minutes is 204 above the floor value. The selected-floor summary is the only supplied aggregation layer that exactly matches the nested `line` sums for all three fields in both samples. The reason `gdata` differs from the selected-floor summary remains unverified.


### Additional unit-sample validation (U-3 to U-6)

The owner supplied one complete response sample for each of U-3, U-4, U-5, and U-6. The following figures reconcile between job-row sums and the selected-floor summary unless noted:

| Unit | Job records | Lines | Daily Target | Input | Output | GWH | OTWH | Achieved | Floor HRLY_TARGET | gdata HRLY_TARGET |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| U-3 | 34 | 20 | 37,614 | 213,101 | 172,225 | 18,662 | 15,238 | 33,900 | 3,330 | 3,337 |
| U-4 | 30 | 16 | 26,769 | 239,719 | 223,688 | 16,944 | 9,135 | 26,079 | 2,112 | 2,114 |
| U-5 | 22 | 17 | 42,030 | 442,692 | 412,220 | 22,819 | 17,196 | 40,015 | 3,361 | 3,361 |
| U-6 | 16 | 12 | 19,791 | 253,769 | 221,115 | 10,812 | 7,224 | 18,036 | 1,735 | 1,737 |

For all four samples, job-row sums for Daily Target, Input, Output, GWH and OTWH reconcile with the selected-floor summary. Hourly production also reconciles with prods[].PROD_QTY in every checked row. Do not sum direct job-row HRLY_TARGET: those totals differ from the floor summary (U-3 5,305; U-4 2,652; U-5 3,550; U-6 2,176). Nested items[].line HRLY_TARGET sums match the floor summary in all four samples.

For U-3 and U-6, nested items[].line Input/Produced Minutes also match the floor summary exactly. For U-4 and U-5, the same nested-line-to-floor match was observed, while gdata minute totals are lower than the floor summary (U-4 Input −7,620 and Produced −46,600; U-5 Input −3,840 and Produced −21,001, where differences are gdata minus floor). The gdata minute fields must not be substituted for floor-summary values.

### Operational unit status

U-7 is currently not operational, as confirmed by the project owner. The dashboard unit filter therefore excludes U-7 while retaining the ERP-provided list for the other units. This is a UI availability rule, not a deletion of ERP data or a change to the Telegram bot. If U-7 resumes operation, remove the exclusion in dashboard/components/production-dashboard.tsx.

The supplied U-1 through U-6 files are one sample per unit. Their response date field did not establish the actual production date, so these checks do not prove behavior for every date or every ERP response.


### Unit-level operations metrics exposed by the dashboard API
The production API now returns a `unitMetrics` collection sourced from each selected-floor object in `GetDataForTargetSettingBoard`:

- Daily Target: floor-level `DAILY_TARGET`.
- Input Minutes: floor-level `INPUT_MIN`.
- Produced Minutes: floor-level `PRODUCED_MIN`.
- Hourly Target: sum of nested `items[].line.HRLY_TARGET`, only when every returned job row has a numeric nested value. This total is displayed at unit scope only. In the supplied U-1 to U-6 samples, the nested `line` object has no usable production-line identity (`HR_PROD_LINE_ID` is 0 and `LINE_CODE` is null), so the value is not assigned to individual lines/jobs.

The Unit Operations Summary displays the selected unit's values, or complete totals across the active units U-1 to U-6. These floor-level figures are intentionally independent of line, buyer, and job filters. Missing values remain unavailable rather than being converted to zero. U-7 is excluded from the API's active unit metrics and production records while it is non-operational; the ERP floor lookup itself remains unchanged.

The API also reports these mappings in `mappingStatus`. This implementation is based on one supplied sample for each active unit and does not establish that every future ERP date will contain complete fields. Continue monitoring real responses before treating the metrics as universally guaranteed.
