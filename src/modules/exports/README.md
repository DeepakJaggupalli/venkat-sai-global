# Exports (`src/modules/exports`)

Staff Excel (.xlsx) downloads of lists of people. The workbook layout lives in `src/lib/xlsx-export.ts`
(`buildXlsx`: company row, title/filters/generated-time row, header row with S.No, formula neutralising, 5,000-row cap).

| File | Public API |
|---|---|
| `http.ts` | `staffExport({ permission, list, slug, build })` — GET handler body: authorise (same permission as the list page), rate limit, build, log (`logDataAccess` accessType `export` + `audit("export.downloaded")` with list, filters, row count and whether full phone/passport numbers were included); `queryObject(url)` |
| `people.ts` | `candidatePeople(ctx, candidateIds)` (name, trade, passport, phone, candidate notes, staff remarks), `applicationRemarks(ids)`, `exportVisibility(ctx)`, `formatPassport`, `formatPhone`, `formatEmail` |
| `cv-submissions.ts` | `cvSubmissionExportColumns(visibility)` and `CV_SUBMISSION_EXPORT_HEADERS`: the CV submissions / poster applicants sheet (S.No, Name, Trade, Passport No, Exp Abroad (yrs), Exp India (yrs), Email, Phone, Applied for, Applied on, Status, Preferred country, Passport expiry, Candidate notes, Staff remarks, then Total exp (yrs) and Reference so older single-figure experience and the VSG-CV reference are kept) |

Masking: full phone numbers and emails need `candidates.view_contact`; full passport numbers need
`candidates.view_documents` (otherwise `XXXX1234`). Routes: `/admin/cv-submissions/export` (also `?requirement=<poster id>`
for one poster's applicants), `/admin/candidates/export`, `/admin/pipeline/export`
(also `?job=` per job), `/admin/training/batches/[id]/export`, `/admin/partners/submissions/export`,
`/admin/resume-requests/export`; employers: `/employer/reports/export/xlsx` (aggregates only).

## Export centre (`/admin/exports`, switch `admin.export_centre`)

| File | Public API |
|---|---|
| `centre.ts` (client-safe) | `EXPORT_LISTS` / `exportList(key)` (8 lists: label, download route, list page, permission + mode, own switch `exports.list_*`, whitelisted filter keys, table-tools key, "every row" query), `cleanListQuery`, `exportDownloadHref(def, { query, columns, format })`, paths |
| `columns.ts` | `columnId(header)` (slug of the header), `exportColumnOptions(key)`, `cleanColumnIds`, `parseColumnParam(url)`, `pickColumns(columns, ids)`; the header lists mirror the routes: keep them in step |
| `csv.ts` | `buildCsv`, `csvFilename`, `csvResponse` (UTF-8 with BOM, CRLF, formula neutralising, row cap, no title rows) |
| `http.ts` | `staffExport({ ..., url })`: with the request URL, `cols=<id,id>` keeps those columns (exports.columns) and `format=csv` returns CSV (exports.csv); without it the file is exactly as before. Logs gain `format` and `columns` |
| `lists/call-backs.ts`, `lists/requirements.ts` | sheets for `/admin/exports/download/call-backs` (candidates.manage; phone masked without candidates.view_contact; no staff notes) and `/admin/exports/download/requirements` (requirements.view; no internal notes or contact details) |
| `schedule-schemas.ts` | `exportScheduleSchema`, weekday and hour labels, `KEEP_FILTER` |
| `schedule-queries.ts` | `availableExportLists(ctx)`, `listExportSchedules(ctx)`, `getExportSchedule(ctx, id)`, `canEditSchedule`, `exportRecipientOptions(def)`, `savedFilterOptions(ctx, def)` |
| `schedules.ts` | `saveExportSchedule`, `setExportScheduleEnabled`, `deleteExportSchedule` (audited `export.schedule_*`), `resolveScheduleDownload(ctx, id)`, `runWeeklyExports(now)` |
| `actions.ts` | `saveExportScheduleAction`, `toggleExportScheduleAction`, `deleteExportScheduleAction` |
| `tasks.ts` | `exports.weekly` (hourly; switch `exports.schedules`) |

Weekly exports store settings only (`export_schedules`). On the weekday and hour set (India time) each recipient who
still holds the list's permission gets `export.schedule_ready` (email + in-app; a link, never rows or names; dedupe
`export:{scheduleId}:{weekStart}:{userId}`). The link `/admin/exports/schedules/<id>/download` checks recipient,
permission and switches again and redirects to the list's own download, which builds the file with the clicker's
masking and logs it. Editing someone else's schedule needs `settings.manage`. Limits: settings `exports.max_schedules`,
`exports.max_recipients`. A list's switch off: not offered in the centre and its schedules pause; the list's own
Excel button is unchanged.
