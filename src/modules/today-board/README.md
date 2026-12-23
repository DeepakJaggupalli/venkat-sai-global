# Today board (`src/modules/today-board`)

Switch: `ops.today_board` (Recruitment, default on). Setting: `today_board.item_limit` (group Command Centre, default
5, 3..20). No table, no permission of its own. English only (Command Centre).

The Command Centre home (`/admin`) opens with a **Today** board: one card per kind of work waiting today, then a quick
actions row, then the old home tiles as compact **Numbers**, the shortcuts grid, the CV charts and the lists. Switched
off, the home is the tiles-first page it was before.

The module is a read-only aggregator: it owns no data and writes nothing. Each block calls the public query of the
module that owns the page it links to, and runs only when that page's switch is on **and** the viewer passes that
page's `requireStaff()` rule. A hidden block runs no query. A failing block shows "This list did not load" (logged by
block name, error name and database code only); the rest of the board still renders.

## Blocks (most urgent first)

| Block | Shown when | Source | Links |
|---|---|---|---|
| Help requests | `ops.help_requests` + `candidates.manage` | `countHelpRequests`, `listHelpRequests` (open, then in progress) | `/admin/help-requests/<id>`, `?status=open` / `in_progress` |
| My tasks | `ops.staff_tasks` (My tasks is open to all staff) | `taskViewCounts`, `listStaffTasks({ view: "today" })` (today holds overdue and no-due-time tasks) | `/admin/tasks?task=<id>`, `?view=overdue` |
| Today's interviews, tests and training | `ops.today_board_schedule`, then `ops.office_calendar`: the calendar kinds the viewer may see; else `recruitment.assessments` | `loadCalendarItems` for today (viewer's zone); else `listSlotsForStaff` filtered to today (venue date) | item `href` from the calendar source / `/admin/bookings/<id>`; "Badges" `/admin/bookings/<id>/badges` on interview and trade test days when `ops.day_badges` + `recruitment.assessments` |
| Token queue | `ops.walkin_queue` + `recruitment.assessments` | `listQueueDays` (today's open queues, venue date) | `/admin/queue/<id>`, start: `/admin/queue/new` |
| Call-backs | `site.callbacks` + `candidates.manage` | `countCallbackTabs`, `listCallbacks` (overdue, due now, new) | `/admin/call-backs/<id>`, `?tab=overdue` / `due` / `new` |
| Salary and contract problems | `ops.worker_checkins` + (`ops.salary_checks` or `ops.contract_checks`) + `candidates.manage` | `countSalaryChecks().open`, `countOpenContractChecks` | `/admin/checkins/salary`, `/admin/checkins/contracts` |
| Documents to review | `ops.today_board_documents`, then `ops.document_requests` + `candidates.view` + `candidates.manage`, and/or `approvals.view` | `listRequestsForStaff({ show: "review" })`, `listApprovals({ status: "open", type: "candidate_document" })` | `/admin/document-requests/<id>`, `?show=review`, `/admin/approvals/<id>`, `?type=candidate_document` |
| Stuck medical and visa steps | `ops.medical_visa_tracker` + `recruitment.mobilisation` | `listTravelBoard({ stuck: "1" })` (`medical_visa.stuck_days`) | row `href` (CV page or mobilisation record), `/admin/medical-visa?stuck=1` |

Each card: title, the count in words ("3 to call"), count chips that open the filtered list, up to
`today_board.item_limit` rows (read once per request, kept within 3..20), "Showing 5 of N", "Open all", and a friendly empty state. The header line says
"N things need you today" (the sum of the block counts).

Quick actions row (`src/components/admin/today/config.ts`, by permission and switch): Add CVs (Excel import),
Book a trade test date, New task, New requirement (poster), WhatsApp batch (`ops.whatsapp_batches`). Add CVs follows
`ops.cv_import`, New task `ops.staff_tasks`, New requirement `site.requirements`.

## Public API

- `getTodayBoard(ctx, on, now?)` → `{ blocks, needsYou }`; `on` is `enabledFeatures()`. The caller checks
  `ops.today_board` and `requireStaff()`.
- Types: `TodayBoard`, `TodayBlock`, `TodayItem`, `TodayChip`, `TodayBlockKey`.

UI: `src/components/admin/today/{today-board,today-quick-actions,number-tiles}.tsx`, `config.ts`. Page:
`src/app/admin/(dashboard)/page.tsx` and its `loading.tsx`.
