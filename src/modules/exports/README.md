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
| `centre.ts` (client-safe) | `EXPORT_LISTS` / `exportList(key)` (16 lists: label, download route, list page, permission + mode, own switch `exports.list_*`, whitelisted filter keys, table-tools key, "every row" query, and for lists that are several sheets a `choice`: the parameter and its values, each with an optional own permission and switch), `cleanListQuery`, `exportDownloadHref(def, { query, columns, format })`, `exportChoiceValue` / `exportChoiceLabel` / `exportChoiceOption`, paths |
| `columns.ts` | `columnId(header)` (slug of the header), `exportColumnOptions(key, query?)` (per choice value for audit_log, taxonomies and analytics when the query names one, else every value's columns once), `cleanColumnIds`, `parseColumnParam(url)`, `pickColumns(columns, ids)`; the header lists mirror the routes: keep them in step |
| `csv.ts` | `buildCsv`, `csvFilename`, `csvResponse` (UTF-8 with BOM, CRLF, formula neutralising, row cap, no title rows) |
| `http.ts` | `staffExport({ ..., url })`: with the request URL, `cols=<id,id>` keeps those columns (exports.columns) and `format=csv` returns CSV (exports.csv); without it the file is exactly as before. Logs gain `format` and `columns` |
| `lists/call-backs.ts`, `lists/requirements.ts` | sheets for `/admin/exports/download/call-backs` (candidates.manage; phone masked without candidates.view_contact; no staff notes) and `/admin/exports/download/requirements` (requirements.view; no internal notes or contact details) |
| `lists/filters.ts` | `parseExportFilters(schema, params, keys)` (whitelisted keys only; a bad value answers 400 text), `optionalDay`, `optionalSearch`, `filterLabels`, `likeText` |
| `lists/bookings.ts` | `/admin/exports/download/bookings` (BOOKINGS_PERMISSION; every booking of every date or `slot`/`kind`/`status`/`from`/`to`/`q`; phone and email masked without candidates.view_contact; no staff or outcome notes) |
| `lists/pipeline.ts` | `/admin/exports/download/pipeline` (requirements.view + candidates.view; one row per board card through `loadRequirementPipeline`, people not going ahead included with the reason; every open requirement, at most 100 boards, or `requirement`; `column`, `q`) |
| `lists/training-batches.ts` | `/admin/exports/download/training-batches` (training.view or .manage; every enrolment or `batch`/`course`/`status`; person columns as the other candidate lists) |
| `lists/audit-log.ts` | `/admin/exports/download/audit-log` (audit.view; `log` (audit, security or data-access) and the log page's own filter schemas; details as JSON text) |
| `lists/office-expenses.ts` | `/admin/exports/download/office-expenses` (owner only, OFFICE_EXPENSES_PERMISSION; `from`/`to`, this month by default; amounts next to their currency, never added) |
| `lists/form-entries.ts` | `/admin/exports/download/form-entries` (`form` (requirement or callback); the form's records' permission checked again, call-back answers also need site.callbacks; question columns added at run time, kept only when no column is chosen) |
| `lists/taxonomies.ts` | `/admin/exports/download/taxonomies` (settings.view; `kind=<reference list>`; the import file's headers and values, so a CSV can be imported again) |
| `lists/analytics.ts` | `/admin/exports/download/analytics` (analytics.export; `dataset` (daily_metrics, events or sessions), the dashboards' `range`/`from`/`to`; pseudonymous, the analytics CSV's columns, newest first) |
| `schedule-schemas.ts` | `exportScheduleSchema`, weekday and hour labels, `KEEP_FILTER` |
| `schedule-queries.ts` | `availableExportLists(ctx)`, `listExportSchedules(ctx)`, `getExportSchedule(ctx, id)`, `canEditSchedule`, `exportRecipientOptions(def, extra?)` (`extra`: the chosen value's own permission), `savedFilterOptions(ctx, def)` (for a list with a choice: its values the person may open, `preset`) |
| `schedules.ts` | `saveExportSchedule`, `setExportScheduleEnabled`, `deleteExportSchedule` (audited `export.schedule_*`), `resolveScheduleDownload(ctx, id)`, `runWeeklyExports(now)` (a list with a choice: the saved value's own switch pauses the schedule and its own permission is needed at save, send and open) |
| `actions.ts` | `saveExportScheduleAction`, `toggleExportScheduleAction`, `deleteExportScheduleAction` |
| `tasks.ts` | `exports.weekly` (hourly; switch `exports.schedules`) |

Weekly exports store settings only (`export_schedules`). On the weekday and hour set (India time) each recipient who
still holds the list's permission gets `export.schedule_ready` (email + in-app; a link, never rows or names; dedupe
`export:{scheduleId}:{weekStart}:{userId}`). The link `/admin/exports/schedules/<id>/download` checks recipient,
permission and switches again and redirects to the list's own download, which builds the file with the clicker's
masking and logs it. Editing someone else's schedule needs `settings.manage`. Limits: settings `exports.max_schedules`,
`exports.max_recipients`. A list's switch off: not offered in the centre and its schedules pause; the list's own
Excel button is unchanged.
