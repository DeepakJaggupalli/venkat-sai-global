# Privacy module (`src/modules/privacy`)

Data principal requests under India's Digital Personal Data Protection Act, 2023 (access / export s.11,
correction and erasure s.12, consent withdrawal, objection, nomination): intake (signed-in or guest with
email verification), staff processing with identity verification, the JSON export, the account erasure
workflow with documented retention exceptions, and the SLA watch. Server-only except `constants.ts` and
`schemas.ts` (client-safe).

| File | Contents |
|---|---|
| `constants.ts` | Labels, state machine (`DATA_REQUEST_TRANSITIONS`), `computeDataRequestDueAt`, `dataRequestSlaState`, export window (`EXPORT_LINK_DAYS` = 7), `RETENTION_EXCEPTIONS`, `ERASABLE_FILE_PURPOSES`, `parseCloseAccountMarker`, correction fields (`CORRECTION_FIELD_MARKER`, `CORRECTION_FIELDS`, `CORRECTION_FIELD_LABELS`, `correctionMarkerLine`, `parseCorrectionMarker`), deletion holds (`DELETION_HOLD_KEYS`, `DELETION_HOLD_REASONS`, `retentionTextForHolds`), `daysLeft` |
| `holds.ts` | `deletionHolds(userId)` → `{ key, count }[]`: what we must keep if the person is erased (server-only, read-only; callers authorise) |
| `schemas.ts` | Zod schemas for every form / action |
| `service.ts` | Requester + staff writes (`createDataRequest`, `createGuestDataRequest`, `verifyGuestDataRequest`, `cancelMyDataRequest`, `assignDataRequest`, `requestIdentityVerification`, `verifyDataRequestIdentity`, `startDataRequest`, `queueDataExport`, `queueAccountErasure`, `completeDataRequest`, `rejectDataRequest`, `finishDataRequest`) |
| `queries.ts` | `listMyDataRequests(userId)`, `listDataRequests(ctx, filters, page)`, `dataRequestCounts(ctx)`, `getDataRequest(ctx, id)`, `openRequestsNearDeadline()`, `expiredExportFiles()` |
| `linked-records.ts` | `linkedRecords(userId)` → `{ userId, phone, candidateId, cvIds }`: the People Portal linking rule (account, profile, website CVs by the verified phone only), shared by `holds.ts` and `export-more.ts` |
| `export.ts` | `buildPersonalDataBundle(ctx, userId, request)` |
| `export-more.ts` | `moreRecordsForExport(userId)` → `{ documentRequests, interviewScores, callBacks, travelSteps }` (server-only, read-only; callers authorise), `iso()` |
| `data-map.ts` | `DATA_MAP` (what each feature keeps, where, for how long, the cleanup task, the switch) and `loadDataMap()` (current setting values and switch states) for `/admin/privacy/data-map` |
| `erasure.ts` | `eraseAccount(ctx, { userId, requestId, requestCode })` |
| `staff-context.ts` | `loadStaffContextForUser(userId)` — staff context for background tasks |
| `actions.ts` | Server Actions (below) |
| `tasks.ts` | `privacy.export`, `privacy.erase`, `privacy.sla_watch` |

## Rules

- **Deadline** = creation + `privacy.data_request_sla_days` (setting; never hardcoded).
- **Identity.** Signed-in requests count as verified when the account has a verified email or phone; otherwise
  they start in `identity_verification` and staff confirm identity (the method is written to the audit trail).
  Guest requests are not linked to any account until the emailed 6-digit code is confirmed
  (`verifyGuestDataRequest`), so nobody can attach a request to someone else's account.
- **State machine:** received → (identity_verification) → in_progress → completed | rejected; requesters may
  cancel while received / identity_verification. Staff must start a request (identity verified) before
  completing it. A staff member cannot process their own request; staff accounts are not erased through a
  request (offboarding instead).
- **One open request per type** per account; 5 requests per account per day; guests 5 / hour per IP hash and
  3 / day per email, honeypot `website`.
- **Notifications:** `privacy.request_received` (requester; account or email), `privacy.request_completed`
  (completion and decline), staff `work.assigned` on new verified requests (`privacy.requests`), and
  `work.reminder` from the SLA watch. Links: requester `/account/privacy#requests`, staff `/admin/privacy/[id]`.
- **Audit:** `privacy.request_created`, `privacy.identity_verified`, `privacy.identity_requested`,
  `privacy.request_started`, `privacy.request_assigned`, `privacy.export_queued`, `privacy.erasure_queued`,
  `privacy.request_completed`, `privacy.request_rejected`, `privacy.request_cancelled`, `privacy.account_erased`.
  Metadata never contains request details.

## Export (`privacy.export { requestId, staffUserId }`)

Runs as the staff member who queued it (permissions re-checked). Bundle (`format: venkat-sai-global.personal-data`,
version 1): account, candidate profile and sections (candidates `buildCandidateDataExport`, audited there),
candidate-visible applications (no ratings, shortlist flags, knockout flags or rejection reasons),
organisation memberships, consent history, notification preferences, notifications, support requests with
**public** messages only, worker stories and questions, analytics summary (`summarizeAnalyticsForUser`), the list
of owned files, and always (a legal duty, no switch; `moreRecordsForExport`): `documentRequests` (code, status,
language, the note shown to the person, dates, items asked with kind, title, status, ask-again reason and dates),
`interviewScores` (booking code, interview day title, trade, date, scores per criterion label, the employer's decision,
the result on the booking, scored date), `callBacks` (code, topic, language, preferred time, status, dates) and
`travelSteps` (CV code, current step and the step dates). Never link tokens or versions, staff notes, who called /
reviewed / scored, the interview employer, visa numbers, eMigrate references, flight details or the medical centre.
Version stays 1 (keys were only added). Stored as a private `data_export` file owned by the person (files module: owner-only, never shareable);
download `GET /api/v1/files/<id>?download=1` for `EXPORT_LINK_DAYS`; `privacy.sla_watch` soft-deletes it afterwards.
Idempotent: a request that is no longer `in_progress` is skipped.

## Erasure (`privacy.erase { requestId, staffUserId }`)

The `users` row is kept (foreign keys) but closed and anonymised (`Deleted user`, no email / phone / password /
avatar, `statusReason` with the request code); sessions revoked; OAuth links, 2FA and verification tokens
deleted; candidate profile anonymised (`deletedAt`, hidden, identity numbers removed) and its sections deleted
(rows still referenced by retained records are kept — savepoint per table); saved jobs, job alerts,
notifications and notification preferences deleted; memberships disabled; thread participation ended;
contact copies on support tickets removed; files of `ERASABLE_FILE_PURPOSES` soft-deleted (purged by
`files.purge`); analytics erased (`eraseAnalyticsForUser`). Kept (`RETENTION_EXCEPTIONS`, written to
`retentionExceptions`): invoices and payments, placement / mobilisation / emigration records, issued
certificates and assessment results, the grievance register, consent records, audit / security / access logs.
The confirmation goes by email to the address captured on the request (the account has none left).

## Server Actions (`actions.ts`)

Requesters: `createMyDataRequestAction` (form: `type`, `details`, `confirmDeletion`), `cancelMyDataRequestAction({ id })`,
`createGuestDataRequestAction` (form: `name`, `email`, `phone?`, `type`, `details`, `website`),
`verifyGuestDataRequestAction` (form: `code`, `email`, `otp`).
Staff (`privacy.requests`): `assignDataRequestAction`, `requestIdentityVerificationAction`,
`verifyDataRequestIdentityAction`, `startDataRequestAction`, `queueDataExportAction`,
`queueAccountErasureAction` (form, `confirm` = `ERASE`), `completeDataRequestAction`, `rejectDataRequestAction`.

## Privacy self-service (switch `privacy.self_service`, People Portal, default on)

Extras on top of the legal request flow; with the switch off the request forms, consent dashboard and staff queue
work exactly as before (legal duties are never switched off).

- **What we hold** `/talent/privacy/my-data`: readable summary built by `src/app/talent/privacy/_lib/my-data.ts`
  (`buildMyDataSummary(session)`): account (email and phone masked), profile completeness and whether legal name /
  date of birth / passport are on file, CVs (profile CV and website CVs linked by the verified phone), applications
  (candidate-facing stage only), bookings, documents and credentials (name, type, status, date; never numbers),
  consents (latest per purpose), message and notification counts (never message text). Printable.
- **Download** `/talent/privacy/download`: with the switch on, `format: venkat-sai-global.my-data`, `version: 2`:
  `profile` (the candidates export, audited there) plus `cvs`, `applications`, `bookings`, `documents`, `consents`,
  `messages` (metadata), `notifications`. Same rate limit (5 an hour). Switch off: the profile export only (as before).
  With `privacy.download_more` also on (parent `privacy.self_service`), the same four lists as the staff bundle:
  `documentRequests`, `interviewScores`, `callBacks`, `travelSteps` (still version 2: keys only added). Off: the file
  exactly as before.
- **Data map** `/admin/privacy/data-map` (`privacy.requests`, switch `privacy.data_map`; "Data map" button on
  `/admin/privacy`): `DATA_MAP` in `data-map.ts` lists each feature's data (plain words + table names), its period (a
  setting read live, a named code constant, or a rule: while the account is open, kept by law, kept until staff delete
  it) and the cleanup task from `src/server/tasks/schedule.ts`. Add a row when a feature starts keeping personal data.
  The Telegram periods are written as numbers because `SENDS_KEEP_DAYS` / `STOPPED_KEEP_DAYS` are private to
  `telegram-alerts/tasks.ts`: change both together.
- **Correction**: the form adds a picker of details people cannot change themselves (`CORRECTION_FIELDS`); the keys
  are stored as one marker line in `details` (`[correction_fields] legal_name,passport`) and shown to staff as chips.
- **What we must keep**: `deletionHolds(userId)` counts active placements / selected CVs, invoices and payments
  (invoices, payments, confirmed UPI, paid resume service, paid course fees), certificates and approved letters,
  mobilisation and travel-step records, open help requests and open contract / salary problems. The worker sees the
  matching plain-language list (`worker-privacy` `holds.*`) before sending a deletion request; staff see it on the
  request page and the erase form's records-kept text is prefilled from it (`retentionTextForHolds`, still editable).
  Erasure still goes through `queueAccountErasure` → `privacy.erase`.
- **Days left** on the worker's open deletion requests; **grievance officer** card (site settings
  `grievanceOfficer`, honest "not published yet" text) on `/talent/privacy#grievance`.

## Pages using this module

`/account/privacy` (every signed-in user), `/admin/privacy`, `/admin/privacy/[id]`, and the People Portal's
`/talent/privacy` (thin adapter `_lib/data-requests.ts` over `createDataRequest`) and `/talent/privacy/my-data`.

## Translations

Native review needed: every Hindi and Telugu string in `src/i18n/messages/{hi,te}/worker-privacy.json` (especially
`holds.*`, `correction.*`, `grievance.officer.notPublished` and the consent purpose names).

## Open items

- No public guest form page yet: `createGuestDataRequestAction` + `verifyGuestDataRequestAction` are ready for
  `/legal/data-rights` (public content owner).
- Guest identity codes reuse the `email_verification` OTP purpose (the code email says "verify your email").
- Erasure does not transfer organisation ownership; a sole owner's organisation keeps no active owner.
- `EXPORT_LINK_DAYS` is a constant; a `privacy.export_link_days` setting would make it configurable.

## Tests

```powershell
npx vitest run src/modules/privacy                     # pure rules (constants.test.ts)
node scripts/test-db.mjs vsg_test_privacy
$env:DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5433/vsg_test_privacy'; npx vitest run src/modules/privacy
```
