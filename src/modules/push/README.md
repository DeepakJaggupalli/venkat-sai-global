# push (Web Push phone alerts)

Free browser notifications for new requirement posters. Off unless `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` are set (the UI hides itself).

- `schemas.ts` (client-safe): `pushSubscribeSchema`, `pushUnsubscribeSchema`, `isAllowedPushEndpoint` (known push services only, no SSRF).
- `alerts.ts` (pure): `requirementAlert(poster)`, `posterMatchesFilters(poster, { trades, countryCodes })`.
- `service.ts`: `pushPublicKey()`, `savePushSubscription(input, userId)`, `removePushSubscription(endpoint)`, `sendRequirementAlert(entryId)`.
- `queue.ts`: `queueRequirementAlert(entryId, tx)`, called by `publishVersionInTx` (content) on the first publication of a `requirement_posts` entry. Queued in a savepoint (never blocks publishing) on queue `push`, then run right after the response with `after()`; the task queue retries.
- `tasks.ts`: `push.requirement_published`.

Routes: `GET|POST /api/v1/push/subscribe`, `POST /api/v1/push/unsubscribe`. Service worker: `public/sw.js` (push + notificationclick, no caching). UI: `src/components/public/push/*`.

## Staff phone alerts (staff-alerts.ts, staff-alerts-actions.ts)

Switch `notifications.staff_push` (+ the VAPID keys). Page `/admin/phone-alerts` (any active staff, own phones only).

- A staff phone is a `push_subscriptions` row with topic `staff_alerts` and the staff member's `userId`; turning alerts
  on adds the topic (public job alerts on the same phone stay, and a public re-subscribe keeps `staff_alerts`). Over
  `staff_push.max_devices` the phone turned on longest ago loses the topic (or the row when it has no other topic).
- `staff_push_choices`: the events each person picked (`STAFF_PUSH_EVENTS`), filtered by permission when picked and
  again when sent (`STAFF_PUSH_PERMISSIONS`: candidates.manage, requirements.view for requirement.received).
- `queueStaffAlert()` (queue.ts) → task `push.staff_alert` { userIds, event, code, link } on queue `push`, run right
  after the response when due now. `sendStaffAlert()` re-checks the switches, the event's own switch and the rule's
  phone push choice. Text: event title + reference code only (lock screens), never a name or phone number.
- Known limit: the public "Turn off" job alerts route deletes the whole subscription row, so it also stops staff alerts
  on that browser (turn them on again on /admin/phone-alerts).
