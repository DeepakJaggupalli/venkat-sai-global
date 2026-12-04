# Family contacts of workers abroad (`src/modules/family-contacts`)

A travelling worker (CV at Visa, Ticket or Departed) names up to two family members. Each gets a welcome message
with a private signed page (`/family/<token>`), then a short message whenever the worker answers a safety check-in
"reached safely: yes". The family page shows only the worker's first name, the country and the date of the last
safe check-in, and offers "We cannot reach them" (the single staff help queue), WhatsApp, the Government of India help
lines and "Stop messages".

Switch: `ops.family_contacts` (Recruitment). Every entry point also needs `ops.worker_checkins`; the family report
also needs `ops.help_requests`. Setting: `family_contacts.keep_days` (Recruitment, default 730, 90 to 1095).

## Tables (src/db/schema/worker-family-contacts.ts, layer 29)

- `worker_family_contacts`: owned by a CV (`cv_submission_id`, cascade). Slot 1 or 2, unique per CV; one number once
  per CV. Consent evidence on the row: `consent_version` (FAMILY_CONSENT_VERSION), `consented_at`, `consent_source`
  (talent_portal, checkin_page, staff), `added_by_user_id`. `messages_stopped_at` when the family stopped messages.
- `worker_family_messages`: one row per (contact, event): one `welcome`, one `checkin_safe` per safe check-in
  (partial unique indexes, insert with `onConflictDoNothing()` without a target). Route `sms_auto` or
  `staff_whatsapp`; status `to_send`, `sent`, `cancelled`. No message text or link is stored: the text is rebuilt
  in the family's language with a fresh signed link when it is sent.

## Public API

| File | Exports |
|---|---|
| `rules.ts` (client-safe) | constants (MAX_FAMILY_CONTACTS, FAMILY_CONTACT_CV_STATUSES, FAMILY_CONSENT_VERSION, SYNC_WINDOW_DAYS, REPORT_COOLDOWN_HOURS, NOT_TRAVELLING_GRACE_DAYS, HELP_QUEUE_PATH, FAMILY_QUEUE_PATH), enum copies, `displayFirstName`, `isFamilyStatus`, `nextFreeSlot`, `chooseRoute`, `autoSmsAllowed`, `retentionVerdict`, `familyMessageText`, `countryLabel`, `familyReporterLabel` (help queue may use it), `isoDateIn` |
| `schemas.ts` (client-safe) | `familyContactInputSchema`, `checkinFamilyFormSchema`, `staffFamilyFormSchema`, `removeFamilyContactSchema`, `removeCheckinFamilyContactSchema`, `familyMessageIdSchema`, `familyReportSchema`, `familyMessagesSwitchSchema` (messages are worker-family keys) |
| `tokens.ts` | `FAMILY_LINK_PURPOSE` ("family-contact"), `issueFamilyLink(contactId, keepDays)`, `readFamilyToken`, `familyPath`, pure `signFamilyTokenWith` / `readFamilyTokenWith` |
| `i18n.ts` | `familyT(locale)` (worker-family catalogue in an explicit language), `staffFamilyT()` (English with staff wording for the keys that address the worker), `familyLocale(value, fallback)` |
| `form-action.ts` | `familyFormAction(schema, handler, localeOf)`, `familyAction(...)`: createFormAction/createAction plus translation (`localeOf` = a function, or `"staff"` for staff actions) |
| `queries.ts` | `checkinStillSafe` (SQL: a joined check-in still says safe and no later answer contradicts it), `getFamilyCard(ctx, cvId)` (candidates.view; full numbers with candidates.view_contact, logged), `listFamilyMessages(ctx, tab)` (candidates.manage), `countFamilyMessagesByStatus`, `countFamilyMessagesToSend`, `findTravellingCvs(user)` and `linkedCvIds(user)` (verified phone only), `listOwnFamilyContacts(cvIds)`, `checkinCv(code)`, `getCheckinFamily(code)` (masked), `getFamilyPage(token)`, `lastFamilyReportAt` |
| `service.ts` | `addFamilyContact(input, actor)`, `removeFamilyContact(id, actor)`, `syncSafeCheckinMessages(now)`, `syncFamilyMessagesQuietly()`, `sendFamilyMessage(ctx, id)` (returns the wa.me link), `markFamilyMessageDone(ctx, id)`, `setFamilyMessagesStopped(token, stop, meta)`, `openFamilyReport(token, input, meta)`, `cleanupFamilyContacts(now)`, `autoSmsAvailable()`, `familyKeepDays()`, `assertFamilyOn()` |

Actors: `{ source: "staff", ctx }` (candidates.manage, re-checked), `{ source: "talent_portal", user }` (the newest
travelling CV with the account's VERIFIED phone; removal limited to CVs with that phone), `{ source: "checkin_page",
code, ipHash }` (the check-in's CV only; 10 changes per hour per IP hash).

## Messages

- Automatic SMS only when `notifications.sms` is on and, in production, `SMS_PROVIDER` is not `dev`
  (`autoSmsAvailable`). Events `family.contact_added` and `family.checkin_safe` (category account, SMS, raw phone
  recipient in the contact's language, dedupe `family-msg:<messageId>`, link removed from task payloads after dispatch:
  SECRET_LINK_EVENTS).
- Otherwise, and always for WhatsApp, messages wait under To send at `/admin/family-contacts`; "Send on WhatsApp"
  (`GET /admin/family-contacts/messages/<id>/whatsapp`) marks them sent and opens wa.me. WhatsApp is never automated:
  the family did not opt in themselves.
- `family_contacts.sync` (every 15 minutes, and on the queue page): check-ins answered "reached safely: yes" in the
  last 3 days get one message per contact whose messages are not stopped. A newer safe message cancels an unsent
  older one. No edit to the check-ins module: the task polls `worker_checkins`.
- Workers can change an answer later. A safe message is only made, sent or sent again while its check-in still says
  "yes" and no later answered check-in of the CV says otherwise (`checkinStillSafe`): the sync first cancels waiting
  ones that were contradicted, and Send on WhatsApp refuses (and cancels) them. The queue shows why instead of a button.

## Help queue contract (`src/modules/help-requests`, table help_requests)

`openFamilyReport` inserts the queue row itself, in one transaction with the timeline event, the staff alert
(`family.cannot_reach` to candidates.manage, mandatory, no family number or message text) and an anonymous audit row:
`source "family"`, `kind "lost_contact"`, `cvSubmissionId`, `familyContactId`, `message` (up to 1000), `locale`,
`contactPhone` = the worker's CV number. When the worker already has an open request (`help_requests_open_cv_uq`),
a `family_report` event is added to it instead (savepoint). A new row also queues the help queue's one-off
`help_requests.remind` task (`help_requests.remind_after_minutes`), like every other new request. At most one report
per contact per 24 hours; 5 per hour per IP hash. Alert link: `/admin/help-requests/<id>`. The family page shows
"You told us on …" instead of the form while a report is within those 24 hours.

## Privacy and retention

- Consent wording is versioned (`form.consent` in en/hi/te, FAMILY_CONSENT_VERSION); change both together. Audit
  `family_contact.added` keeps source, version, relation, channel and language, never the name or number.
- Removal is a hard delete (messages cascade, the help request keeps no link, old family links stop at once).
  Withdrawing consent always works: while a switch is off the CV card, the check-in section, the People Portal page
  and its home card stay for workers with contacts stored, with Remove only (no add form, no sending). The People
  Portal page lists the contacts of every CV linked by the verified number, whatever its stage.
- `family_contacts.cleanup` (daily, runs while the switch is off): deletes contacts `keep_days` after the CV's last
  travel stage (Visa, Ticket or Departed, so a plan that stalls is bounded too) and 30 days after a CV leaves those
  stages (stage date = statusChangedAt, else createdAt). Audit `family_contact.removed` with reason retention.
- Family links: purpose-bound HMAC, subject = contact id, TTL = keep_days, valid only while the row exists. The page
  is noindex and no-referrer; `/family` and `/checkin` are excluded from first-party analytics.
- Never shared with employers or partners; not in exports or the daily backup.

Audit actions: `family_contact.added`, `family_contact.removed`, `family_contact.messages_stopped`,
`family_contact.messages_resumed`, `family_message.sent` (via whatsapp or other), `family_report.created`.

Tests: `rules.test.ts`, `schemas.test.ts`, `tokens.test.ts`, `i18n.test.ts` (unit);
`family-contacts.integration.test.ts` (PostgreSQL, `node scripts/test-db.mjs vsg_test_family`).
