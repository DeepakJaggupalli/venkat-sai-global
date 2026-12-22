# Print centre (`src/modules/print-centre`)

One Command Centre page, `/admin/print`, to find and print the papers for a day or a week. It is a hub only: every
paper is still made by its own page or route, which keeps its own switch, permission, two-factor rule, rate limit and
logging. The print centre never renders a PDF and never shows a candidate's name or contact details (rows carry ids,
codes, titles, dates and counts only).

## Files

| File | What |
|---|---|
| `registry.ts` | Client-safe. `PRINT_SECTIONS` (day papers, training papers, posters, letters, reports with their `print.*` switch) and `PRINT_ITEMS` (each paper: section, button label, description, the switches and permissions of its own route, row kind, `available(row)` mirroring the route's "nothing to print" answer, `href(row, filters)`). Row types, `sheetWindow`, `itemsOfKind`, `availableFor`. |
| `schemas.ts` | Client-safe. `printSearchSchema` (section, from, to, q up to 80, document kind) and `resolvePrintFilters` (defaults from the settings; at most 92 days; an upside-down or too long range falls back to the defaults with a message). |
| `queries.ts` | Server. `printRangeDefaults`, `allowedItems`, `visibleSections`, `reportPeriods`, `loadPrintCentre` (each list is read only when the staff member may open one of its papers). |

## Papers

| Section | Paper | Route | Switches | Permission |
|---|---|---|---|---|
| Day papers | Booking list | `/admin/bookings/[id]/print` | none | `recruitment.assessments` |
| Day papers | Day badges | `/admin/bookings/[id]/badges` | `ops.day_badges` | `recruitment.assessments` |
| Day papers | Candidate pack | `/admin/bookings/[id]/pack` | `ops.interview_packs` | `recruitment.assessments`, `candidates.view`, `candidates.view_documents` |
| Day papers | Score sheets (blank, filled) | `/admin/bookings/[id]/scores/print[?blank=1]` | `ops.interview_scores`, `ops.interview_days` | `recruitment.assessments` |
| Day papers | Campus drives (link) | `/admin/campus-drives` | `ops.campus_drives` | `training.view` |
| Training | Attendance sheet (filled, blank) | `/admin/training/batches/[id]/attendance-sheet?from=&to=[&blank=1]` | `training.batch_attendance` | `training.view` or `training.manage` |
| Training | Certificates of attendance | `/admin/training/batches/[id]/attendance-certificates` | `training.batch_attendance`, `documents.enabled` | `training.certificates` |
| Posters | Token queue door poster | `/admin/queue/[id]/poster` | `ops.walkin_queue`, `ops.walkin_queue_self_service` | `recruitment.assessments` |
| Posters | Job cards (link) | `/admin/requirements/posters/[id]/cards` | `site.requirements`, `social.job_cards` | `content.view` |
| Posters | Requirement posters (link) | `/admin/requirements/posters` | `site.requirements` | `content.view` |
| Posters | Google review poster | `/admin/reviews/google/poster` | none | `candidates.manage` |
| Posters | QR campaigns (link) | `/admin/campaigns` | `ops.qr_campaigns_poster` | `content.view` |
| Letters | Approved documents of one kind | `/admin/documents/print?kind=&q=` | `documents.enabled`, `documents.bulk_print` | `training.certificates` |
| Reports | Owner report PDF | `/admin/reports/weekly/pdf?period=&start=` | `reports.owner_weekly` | `dashboard.view` |

When a route's guard changes, change its row in `PRINT_ITEMS` too.

## Switches and settings

- `admin.print_centre` (page and nav link); `print.day_papers`, `print.training_papers`, `print.posters`,
  `print.letters`, `print.reports` (one per section, children of `admin.print_centre`).
- `print_centre.days_back` (7, 0 to 60) and `print_centre.days_ahead` (14, 1 to 90): the default dates.
