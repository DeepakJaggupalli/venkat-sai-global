# Walk-in token queue (`src/modules/walkin-queue`)

Token numbers for interview and trade test days at the centre: the desk gives each person a number (from their
booking, as a walk-in typed at the desk, or by the person scanning a QR code at the door), counters call the next
number, a TV in the waiting room shows who is called where, and each person can follow their own token on their phone.
At the end of the day the desk sees the counts and closes the queue.

Tables (`src/db/schema/walkin-queue.ts`, migration 0018): `walkin_queue_days` (one per date and place) and
`walkin_queue_tokens`. No notification events: nothing is sent by SMS, e-mail or WhatsApp.

## Rules

- **Numbers are taken atomically** under the day's row lock:
  `UPDATE walkin_queue_days SET last_number = last_number + 1 WHERE id = … AND status = 'open' AND last_number < 999 RETURNING`.
  Two desks (or a desk and the door page) never give the same number; the unique index is the last guard. Up to 999
  tokens a day.
- **Lock order:** day row first (`FOR NO KEY UPDATE`), then its tokens. Call next takes the first waiting token
  `FOR UPDATE SKIP LOCKED`. Queue times use `clock_timestamp()` after the lock.
- **One queue per date and place** (venue compared trimmed, ignoring case); dates today to 60 days ahead. Tokens are
  given only on the queue's own date.
- **One live token per booking and per door phone number** (partial unique indexes). Giving a token to a booking
  twice returns the same token.
- **Bookings are reused, never copied:** a walk-in at the desk becomes a staff booking (`createStaffBooking`), a door
  walk-in becomes one when the desk links it, and a booked person is marked attended (`setBookingStatus`) when they get
  a desk token or are first called. If attendance cannot be recorded the token stays (warning logged).
- **Calling:** a counter calls the next waiting person only after its current token is finished (Served, Did not come
  or Skip); optionally only people for one test or interview. Back to waiting puts a token at the end of the queue.
  Transitions are in `rules.ts` (`TOKEN_TRANSITIONS`).
- **Door QR (public):** first name + mobile + consent, honeypot, rate limits (5 per 10 minutes and 20 a day per
  network, 3 an hour per number per queue), at most 300 door tokens a day. A booking of the day with the same number
  AND first name is linked (the token then stores no phone). A number that already has a token gets it back only with
  the same first name; the page never says whether a booking exists.
- **Signed links** (`tokens.ts`, purpose-bound HMAC with `SESSION_SECRET`): display, door and ticket links are valid
  until 23:59:59 IST on the queue's date. Display and door links carry a version; "New link" adds one, so every older
  copy (a photo of the poster) stops at once.
- **Closing:** waiting and called tokens become "not seen", the door closes, the links show "closed". The daily task
  closes queues whose date has passed.

## Privacy (DPDP)

- The TV shows token numbers and counters only: never names, initials or phone numbers. The display JSON has no names.
- The ticket page shows the person only their own first name, booking code and token.
- Door walk-ins: first name and mobile (consent and privacy notice version recorded), `ipHash` only. Staff see masked
  numbers; the full number needs `candidates.view_contact` and is logged in `data_access_logs`.
- `walkin_queue.daily` clears first names, phone numbers and network hashes of tokens older than
  `walkin_queue.keep_days` (default 30, 1–365); numbers, statuses and times stay for the counts.
- Audit metadata never carries names, phone numbers or link tokens.

## Switches, permission, settings

- `ops.walkin_queue`: everything (admin pages, actions, display, ticket, nav item, portal guide section, check-in card,
  slot link). `ops.walkin_queue_self_service`: the door QR page, poster and the door panel on the desk.
- Permission `recruitment.assessments` (same as bookings); revealing a door number also needs `candidates.view_contact`.
- Setting `walkin_queue.keep_days`. Task `walkin_queue.daily` (`tasks.ts`, scheduled in `src/server/tasks/schedule.ts`).

## Public API

| File | Exports |
|---|---|
| `schemas.ts` (client-safe) | `QUEUE_PERMISSION`, `QUEUE_ADMIN_PATH`, status/source/action labels and tones, `TOKEN_ACTIONS`, `QUEUE_LINK_KINDS`, zod schemas for every action and the door form |
| `rules.ts` (client-safe, pure) | limits, `TOKEN_TRANSITIONS`, `canTransition`, `nextStatus`, `actionsFor`, `compareQueue`, `peopleAhead`, `displayModel`, `ticketModel`, `daySummary`, `parseCounters`, `queueDateWindow`, `linkEndsAt`, `clampKeepDays`, `firstNameOf`, `sameFirstName` |
| `tokens.ts` | `issueQueueLink`, `readQueueLink`, `issueTicketToken`, `readTicketToken`, `queueLinkPath`, `ticketPath`, `queueLinkUrl`, path prefixes |
| `queries.ts` | `listQueueDays`, `getQueueDesk`, `listIssuableBookings`, `openQueuesOn`, `slotPrefill`, `tokenForBooking`, `getDisplayView`, `getDoorView`, `getTicketView` |
| `service.ts` | `createQueueDay`, `updateQueueDay`, `issueFromBooking`, `issueWalkin`, `issueDoorToken` (public), `linkDoorToken`, `callNext`, `setTokenStatus`, `renewLink`, `setDoorOpen`, `closeQueueDay`, `revealDoorPhone`, `runWalkinQueueDaily` |
| `actions.ts` | one action per service function (staff), `issueFromBookingButtonAction` for the check-in card |
| `i18n.ts` | translators and plain-string label bundles for the door, ticket, display and poster |

## Routes

- `/admin/queue` (list), `/admin/queue/new` (`?slot=<id>` pre-fills date and place), `/admin/queue/<id>` (desk),
  `/admin/queue/<id>/poster` (door QR poster, print).
- `/queue-display/<link>` (TV, full screen, chime via Web Audio API after "Start display"), JSON `/api/v1/queue/display/<link>`.
- `/queue/<link>` (door form, `?lang=en|hi|te`), `/queue/ticket/<link>` (own ticket), JSON `/api/v1/queue/ticket/<link>`.
- Links from bookings: "Token queue" button on a slot page, token card on the check-in page (today's bookings).

## Translations

`src/i18n/messages/{en,hi,te}/walkin-queue.json`. **The Hindi and Telugu texts are pending native-speaker review.**
`i18n.test.ts` checks the three catalogues have the same keys, that every key is used, and that no text promises jobs
or mentions money.

## Tests

- Unit: `rules.test.ts`, `tokens.test.ts`, `schemas.test.ts`, `i18n.test.ts`.
- Integration (`walkin-queue.integration.test.ts`, own database `vsg_test_walkin_queue`): concurrent numbering 1–20,
  idempotent booking tokens and attendance, other-date bookings refused, desk walk-ins, concurrent call next on two
  counters, counter busy, slot filter, transitions, display without names and link renewal, closing, door tokens
  (booking link, walk-in, same/different name, rate limit, closed door, old link, switch off), revealing a number
  (permission and access log), linking a door walk-in, the daily task with `keep_days`, the switch.

## Design notes and deviations

- "Stop link" and "New link" are one action ("New link"): the schema has a version per link, no stopped flag.
- The door form component lives in the route folder (`src/app/(public)/queue/[token]/door-form.tsx`) because it uses
  the route's own server action.
- Wait time in the day summary is measured from getting the token to the latest call.
- Queue pre-fill from a slot copies date and place only (a slot title may name an employer).
- The TV page sits outside the public layout (no header or footer on a waiting-room screen).

## Docs to add (for the docs owner)

- `docs/DATA_MODEL.md`: `walkin_queue_days`, `walkin_queue_tokens` (purpose, retention via `walkin_queue.keep_days`).
- `docs/SCHEMA_NOTES.md`: lock order day → tokens, number allocation statement, partial unique indexes.
- `docs/ADMIN_GUIDE.md`: running a token queue (open, give tokens, call next, TV, door poster, close the day).
- `docs/DPDP.md`: door walk-in data (first name, mobile, consent), masking, reveal logging, clearing after keep days.
