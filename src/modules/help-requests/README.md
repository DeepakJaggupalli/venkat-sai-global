# help-requests

The "I need help" button for workers abroad and the staff urgent help queue (feature switch `ops.help_requests`).

## Where workers press it

- `/checkin/<code>`: the red "I need help" section above the check-in questions (`CheckinHelpSection`). The 12-character
  check-in code is the credential; no sign-in. Also needs `ops.worker_checkins`.
- `/talent/need-help` (People Portal, nav "Urgent help"), plus the `UrgentHelpCard` on the People Portal home when the
  account has an open request or its linked CV is departed (never for minors).
- Family members raise `lost_contact` requests from the family contacts feature (`src/modules/family-contacts`): that
  module inserts its own rows with `source = family` and the `family_report` event. This module only shows and works
  them.

A worker has at most one open (not resolved) request: a second press adds a `worker_update` event to it. The partial
unique indexes `help_requests_open_cv_uq` / `help_requests_open_user_uq` make concurrent presses safe; the insert uses
`onConflictDoNothing()` and the loser adds to the winner in the same transaction.

## Public API

- `service.ts` (server-only): `raiseFromCheckinLink(code, input, meta)`, `raiseFromPortal(user, input, meta)` (callers
  check the switch and, for the portal, `requireConsentedCandidate`); staff `takeHelpRequest`, `assignHelpRequest`,
  `addHelpRequestNote`, `resolveHelpRequest` (all `candidates.manage`); task `remindIfUnattended(id)`.
- `queries.ts` (server-only): `listHelpRequests`, `countHelpRequests`, `getHelpRequestDetail` (logged in
  `data_access_logs`), `getCheckinHelpContext`, `getPortalHelpContext`, `findLinkedCv`.
- `rules.ts`, `labels.ts`, `schemas.ts`, `help-lines.ts`: pure and client-safe.
- Actions: `actions.ts` (check-in link), `src/app/talent/need-help/actions.ts`, `src/app/admin/help-requests/actions.ts`.

## Alerts

- Event `help.requested` (staff, mandatory). Its default channels are in-app and email; the staff alerts add SMS and
  WhatsApp per call (`channels` override), so the "recruitment" preference defaults of other users stay unchanged.
  New request: every `candidates.manage` holder
  plus the business inbox copy (the only copy with phone numbers). Worker's message is never in an alert.
- Another press alerts again only when the problem changed or 10 minutes passed (`shouldRealert`); after someone took
  the request only the assignee is alerted.
- Alerts are queued on the `urgent` task queue and processed right after the response with `after()`; the cron tick
  and the worker pick them up if that run fails.
- One-off task `help_requests.remind`, queued at creation for `help_requests.remind_after_minutes` (setting, default
  30, 5 to 720): reminds every holder and the inbox once if the request is still waiting.

## Limits and privacy

- Rate limits per hour: `help:ip:<ipHash>` 30, `help:link:<code>` 6, `help:user:<userId>` 6.
- A People Portal account is linked to a CV ONLY by its verified phone number.
- Worker pages show only the last 4 digits of the number we will call.
- No analytics for this flow: `/checkin` is never tracked; `/talent/need-help` and the home card carry
  `data-analytics-ignore` (no clicks, form events, heatmaps or session insights), and `/talent/need-help` is in
  `EXCLUDED_PATH_PREFIXES` (`src/modules/analytics/privacy-rules.ts`), so not even its page view is recorded.
- The office phone and WhatsApp come from the CMS site settings over `src/config/contact.ts` (`office-contact.ts`),
  as on the rest of the public site.
- Retention of resolved requests is not automated yet (privacy follow-up: add to the retention task).

## Adding a source or a kind

Kinds and sources are text enums (`src/db/schema/help-requests.ts` constants), so no migration is needed for new
values, but the schema constants, `labels.ts`, `KIND_URGENCY` in `rules.ts`, and (for worker kinds) `kind.<kind>` in
`worker-help.json` for en, hi and te must all be updated; the unit tests check the last two.

## Translations

Worker texts live in `src/i18n/messages/{en,hi,te}/worker-help.json`. The Hindi and Telugu texts still need review by
a native speaker before launch.
