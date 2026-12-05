# Returning workers (`src/modules/returning-workers`)

A worker we placed abroad tells us in the People Portal (`/talent/next-job`) that they are back and looking for work, or that they are still abroad until a known contract end. Staff can record the same after a call from the CV page. Staff see the list at `/admin/returning-workers` with the worker's history from our own records. Returning workers who are available are listed first among CV matches with the same score, and they carry a badge there. Before a recorded contract end, the worker gets a reminder to tell us about their next job.

Switch: `ops.returning_workers`. Permission: `candidates.manage` (the list, the CV card, all changes). The WhatsApp button also needs `candidates.view_contact`. Matching badges need `candidates.view`. Setting: `returning_workers.remind_days_before` (default 45, 0 to 120, 0 = no reminders). Table: `worker_returns` (schema layer 37). Task: `returning_workers.daily` (every 1440 minutes).

## Files

- `rules.ts` (client-safe) holds the constants and paths. It also holds the English admin labels (`STATUS_LABELS`, `STATUS_TONE`, `SOURCE_LABELS`, `STAFF_OUTCOME_LABELS`, `OUTCOME_LABELS`, `ASSESSMENT_RESULT_LABELS`, `TAB_LABELS`), and these pure rules:
  - placement: `departedAt`, `latestDeparted`, `newerApplications`, `redeploySuggestion`, `activeNewJourney`
  - dates: `dateBounds`, `checkDates`
  - decisions: `decideWorkerReport`, `decideStaffSave`
  - task: `remindDaysFrom`, `dueForReminder`, `staleVerdict` and `staleCutoff` (the expiry query filters with the same rule in SQL), `closedRetentionCutoff`, `retentionDue`
  - display: `shortDate`, `returningFlagFor`, `compareReturning`, `contractEndText`, `placementsText`, `welcomeBackText`
- `schemas.ts` (client-safe) has `workerReturnSchema`, whose messages are `worker-return` catalogue keys. The other schemas use English: `staffReturnSchema`, `closeReturnSchema`, `markRedeployedSchema`, `reopenReturnSchema` and `returningFiltersSchema`. Dates stay `YYYY-MM-DD` strings, because the columns are calendar dates.
- `queries.ts` (server-only) holds reads. See the table below.
- `service.ts` (server-only) holds writes, the WhatsApp link and the daily task.
- `actions.ts` holds the staff server actions: `saveReturnAction`, `closeReturnAction`, `reopenReturnAction` and `markRedeployedAction`. Each runs `assertFeature`, then `requireStaff("candidates.manage")`, then the service.
- `tasks.ts` registers `returning_workers.daily`.
- People Portal:
  - `src/app/talent/next-job/` has the page and the worker actions `reportMyReturnAction` and `withdrawMyReturnAction`. The actions check the switch and require an onboarded candidate who is not a minor.
  - `src/components/returning-workers/` has the form, the withdraw button, the label builders, the home card and the match badge.
- Command Centre: `src/app/admin/returning-workers/` has the list, `layout.tsx` (gate before streaming) and `[id]/whatsapp/route.ts`. `src/components/admin/returning-workers/` has the row, the dialogs, the work history, the CV page card and the matches callout.

## Public API

| Function | Who | What |
|---|---|---|
| `getOwnReturnState(user)` | People Portal | Finds the placement from the account's VERIFIED phone: the latest Departed CV with that number. Results: `none`, `new_journey` (the worker already applied again and has no open return) or `linked` (with the row, or `null`). A CV id from the client is never used. |
| `reportReturnAsWorker(user, input)` | worker action | Upserts the row of that placement. Fails with `not_found` (not linked), `new_journey` or `invalid_date`. Rate limit: `worker-return:user:<id>`, 10 per hour. Returns `{ status, alerted }`. |
| `withdrawReturnAsWorker(user)` | worker action | Closes every open row of the verified number with outcome `not_looking`. Fails with `nothing_open` when there is none. Works while the switch is off, because it only reduces processing. |
| `saveReturnByStaff(ctx, input)` | staff | Only on a Departed CV that is the latest placement of its number. Otherwise fails with `invalid_state`. Sends no alert. |
| `closeReturn(ctx, input)` | staff | Closes once (conditional update; a second close fails with `invalid_state`). `redeployed` may link a newer CV with the same phone. |
| `reopenReturn(ctx, input)` | staff | Opens a closed row again as available from a given day. Latest placement only. |
| `returnWhatsappHref(ctx, id)` | staff route | Needs `candidates.manage` and `candidates.view_contact`. The number is revealed through `logDataAccess` with the reason "Returning worker: WhatsApp". The link holds the welcome-back text: first name and the trade we placed them in (from the CV, never a wished trade) only, plus the requirements page when it is switched on. |
| `runReturningWorkersDaily(now)` | task | Steps 1 and 2 also run while the switch is off. (1) It closes untouched open rows after 365 days with outcome `expired`. (2) It deletes closed rows 365 days after closing. (3) While the switch is on, it sends contract-end reminders and the staff digest. |
| `listReturningWorkers(ctx, filters)` / `countReturningWorkers(ctx)` | staff | Tabs: available, coming back and closed. Search covers name, CV code, trade, wished trades and phone digits. Filters by wished country (a worker who named no country wants any country and matches every filter). The phone is masked. Includes the work history, newer applications, the one `Mark redeployed` suggests (`redeploySuggestion`: one that travelled, else one in progress, never a rejected one) and `isLatest` (only the latest placement of a number shows Edit and Reopen; an older open record can still be closed). |
| `getCvReturnCard(ctx, cvId)` | staff | The CV page card. On the latest placement it shows the row and the editor. On an older CV with the same number it shows "Worked with us before", with the open return of the latest placement only. |
| `returningFlagsForCvs(ctx, cvIds)` / `withReturningOrder(ctx, items)` | matching | Badges come from the open return of the latest placement of the same phone number (an open row left on an older placement is ignored: the worker travelled again). Available returning workers sort first among matches with the same score (stable sort). The result is empty while the switch is off. |
| `workHistoryForCvs(ctx, cvIds)` | staff | Gives placements, employer feedback (scores only), check-in answers and problems. With `recruitment.assessments`, it also gives Venkat Sai assessment results. These are labelled as our own assessments and are never a certification. |

## States

There are three states: `(none)`, `abroad` and `available`. Either open state can be reported again. From either one, staff or the worker can close the row. `closed` becomes `available` when the worker reports "back", or when staff reopen it.

The writes all run in one transaction:
- `insert … on conflict (cv_submission_id) do nothing`
- then `select … for update`
- then the pure decision.

A new contract end clears `remindedAt`, so the reminder goes out again. Database CHECKs enforce the following:
- an available row needs `availableFrom` and `availableSince`
- an abroad row needs `contractEndsOn`
- a row is closed exactly when `closedAt` and `outcome` are set
- a new CV may be linked only with `redeployed`
- at most 5 countries and 3 trades
- note length limits

## Alerts

- `returning.worker_back` goes to staff with `candidates.manage` (in-app, deduplicated per row and per `availableSince`), with a copy to the business inbox email. It is sent only when a worker's own report makes the row available. Staff saves never alert. The data holds the CV code, name, trade, placement country, start date and the wished countries and trades. It never holds the phone number or the worker's note.
- `returning.contract_ending` goes to the worker's own account. Category `account`, in-app and email. It is deduplicated per row and per date. It is sent only to an active account with a verified phone, and never to a minor. WhatsApp is never automated: staff message the others from the list.
- `returning.contracts_ending` is a staff digest (in-app). At most one goes out per office day.

## Privacy (DPDP)

- The worker's link to a placement is only their verified phone number. The worker page never shows the employer name.
- The worker's note and staff notes are visible to staff only, and are never in a notification.
- The phone number appears in the list masked. The full number is used only by the logged WhatsApp route.
- Retention:
  - open rows nobody touched for a year are closed as `expired`
  - closed rows are deleted a year after closing (audit `worker_return.removed`, reason `retention`)
  - deleting a CV deletes its rows (cascade)
- The People Portal copy (`src/i18n/messages/{en,hi,te}/worker-return.json`) promises nothing and says that we never charge workers for a job. **The hi and te texts need review by a native speaker before launch.**

## Tests

- `rules.test.ts`: decisions, date edges, reminder window, the 365-day expiry and retention edges, sort stability, labels, and that the label maps equal the schema enums.
- `schemas.test.ts`: the form schemas and the filter fallback.
- `i18n.test.ts`: parity, placeholders and wording of the en/hi/te catalogue; checks that label builders use existing keys and that every result code is translated.
- `src/components/returning-workers/returning-badge.test.tsx`.
- `service.integration.test.ts` (worker reports and alerts, verified-phone linking, dates, rate limit, reminders and the digest, setting 0, withdraw, staff writes, list, flags and ordering, work history and assessments, the CV page card, WhatsApp logging, expiry and retention) needs an isolated database:
  ```
  node scripts/test-db.mjs vsg_test_returning
  DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_returning npx vitest run --project integration src/modules/returning-workers
  node scripts/test-db.mjs vsg_test_returning --drop
  ```

## Docs to add

For the docs owner. This module does not edit `docs/*.md`.

- **Feature list / switches:** add `ops.returning_workers`, with its permission, the page `/admin/returning-workers` and the People Portal page `/talent/next-job` (reached from the home card; there is no menu item).
- **Settings:** add `returning_workers.remind_days_before` (default 45, 0 = off).
- **Scheduled tasks:** add `returning_workers.daily`, which does the expiry and retention (also while the switch is off) and the reminders and digest.
- **Notifications:** add `returning.worker_back`, `returning.contract_ending` (category account) and `returning.contracts_ending`.
- **Data map / retention (DPDP):** add the table `worker_returns`, what it holds, the one-year expiry and deletion, and the logged WhatsApp reveal.
- **Staff guide:** the portal guide already has a "Returning workers" section (`src/config/portal-guides.ts`).

## Follow-ups

- The People Portal home still shows `UrgentHelpCard` and `ContractCheckPrompt` for a worker who has said they are back. They should hide once a return row is `available`. Those components belong to other modules.
- `worker_returns` still has to be added to the privacy data export and erasure flows. Its rows are deleted with their CV (cascade), but neither flow lists the table yet.
- Native-speaker review of the hi and te copy.
