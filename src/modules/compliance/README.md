# compliance

Two staff-only registers (wave 14, s2). Nothing is seeded, assumed or fetched: every date, reference and link is typed
by the owner or staff from the papers they hold. The system never states a legal rule or due date.

- **Compliance calendar** (`compliance_items`, `/admin/compliance`): the company's own dates (registration renewal,
  GST, trade licence, insurance, bank guarantee, other) with the date, reminder days, repeat, reference, issuing
  office, optional amount with its currency, official https link, person in charge, notes and a proof file
  (purpose `compliance_document`). Tabs: Upcoming, Overdue, Done and not needed.
- **eMigrate permissions** (`emigrate_permissions`): per requirement, the demand reference, permission number, status
  (applied, approved, rejected, cancelled; "validity ended" is derived from `validUntil`), dates, workers approved, an
  optional link to the demand letter in Employer papers and a scan (purpose `employer_paper`, same rules as employer
  papers). Card on `/admin/requirements/[id]` (main column, under document requests) and the list
  `/admin/emigrate-permissions`.

Schema: `src/db/schema/compliance.ts` (migration 0028). Removed rows keep their row (`deletedAt`, audited); their files
are soft-deleted, as are files replaced on edit.

## Workers cleared

Counted, never stored (`clearedCounts` in `queries.ts`): CVs on the requirement's employer shortlists (merged CVs left
out) whose medical and visa tracker step says emigration `granted`, plus placements (not cancelled) on the
requirement's jobs whose mobilisation says emigration clearance `granted`. Compared with the workers approved on the
requirement's approved permissions that are still valid or have no date (`clearedSummary`).

## Public API

| Function | File | Use |
|---|---|---|
| `listComplianceItems(ctx, tab)` | `queries.ts` | One tab with counts, effective reminder days and due state |
| `getRequirementEmigratePanel(ctx, requirementId)` | `queries.ts` | The requirement card: permissions, cleared summary, demand letter options |
| `listEmigratePermissions(ctx, filter)` | `queries.ts` | The list page (in use, ending soon, validity ended, rejected or cancelled, all) |
| `clearedCounts(requirementIds)`, `businessToday()`, `complianceRemindDays()`, `emigrateWarningDays()` | `queries.ts` | Shared reads |
| `saveComplianceItem`, `markComplianceItemDone`, `markComplianceItemNotNeeded`, `removeComplianceItem` | `service.ts` | Writes (settings.manage); done makes the next date of a repeating item once |
| `saveEmigratePermission`, `removeEmigratePermission` | `service.ts` | Writes (requirements.manage) |
| `*Action` | `actions.ts` | Server Actions (permission, then `assertFeature`) |
| `runComplianceDigest(now?)`, `runEmigrateExpiryDigest(now?)` | `alerts.ts` | The two parts of `compliance.daily` |
| `dueState`, `dueBadge`, `nextDueOn`, `permissionValidity`, `validityBadge`, `clearedSummary`, `clearedLabel`, alert lines | `rules.ts` | Pure, client-safe |
| labels, options, paths, switches, limits | `labels.ts` | Client-safe |

## Authorisation

| Who | Can |
|---|---|
| `settings.view` | Open the compliance calendar and its files; see compliance dates on the office calendar; be the person in charge |
| `settings.manage` | Add, edit, mark done or not needed, remove dates; upload `compliance_document` files |
| `requirements.view` | See the requirement card and the permissions list, open the scans |
| `requirements.manage` | Add, edit and remove permissions; upload `employer_paper` scans |

A file can be linked only by the staff member who uploaded it, with the right purpose, when it is not infected and not
already linked elsewhere. The person in charge must be an active staff member whose roles grant `settings.view`.
Audit actions: `compliance_item.created|updated|done|not_needed|removed`, `emigrate_permission.created|updated|removed`
(kinds, dates, statuses, file ids and changed field names; never notes).

## Reminders (task `compliance.daily`, daily, switch `ops.compliance`)

- Compliance digest (`compliance.due_digest`, switch `ops.compliance_reminders`): open dates that entered their
  reminder window (the date's own days, else `compliance.remind_days`) or are overdue. Each date alerts once per stage
  and date (`alertedFor`, `overdueAlertedFor`), so a changed date is watched again. Sent to staff with `settings.view`,
  plus the person in charge if they no longer hold it. Kinds, titles, references and dates only.
- eMigrate digest (`emigrate_permissions.expiry_digest`, switch `ops.emigrate_reminders`): approved permissions of open
  requirements whose validity ends within `emigrate.warning_days` (`expiryAlertedFor`). Sent to `requirements.view`.
  Requirement codes, demand and permission references and dates only. While `ops.compliance` is off the whole task is
  not scheduled, so this digest pauses too.

Claims and notifications share one transaction; a failure rolls back and the task retries. At most 500 rows per part.

## Switches and settings

`ops.compliance` (page, menu, task), `ops.compliance_reminders`, `ops.compliance_calendar_dates` (office calendar
source `compliance_item`, kind Follow-ups, link `/admin/compliance`; the calendar link says only the kind),
`ops.emigrate_permissions` (card, list, menu), `ops.emigrate_reminders`. Settings group Compliance:
`compliance.remind_days` (30, 1 to 180; card on the compliance page) and `emigrate.warning_days` (30, 1 to 120; card on
the permissions page). Off: the page, card or digest disappears; stored data is kept.
