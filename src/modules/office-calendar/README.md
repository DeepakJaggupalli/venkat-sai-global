# Office calendar (`src/modules/office-calendar`)

One month, week or 30-day agenda of every dated thing the office already tracks, for each staff member, plus an
optional private calendar link (`.ics`) that Google Calendar, Outlook or an iPhone can subscribe to.

The calendar **owns no business data**. At request time it reads 13 sources with small read-only queries, turns each row
into a `CalendarItem` of one of 10 kinds, and links every item to the Command Centre page where it is worked. It
sends no messages, creates no tasks and changes nothing in other modules. Its one table, `staff_calendar_feeds`
(`src/db/schema/staff-calendar-feeds.ts`, migration 0017, layer 40), holds the calendar links.

Pages: `/admin/calendar` (views, kind filter, "Still open from earlier") and `/admin/calendar/link` (your link; the
list of links in use for `users.security`). Feed: `GET /api/v1/calendar/<token>.ics`.

## Switches

| Switch                    | What it gates                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| `ops.office_calendar`     | Both pages, the nav item, the guide section, every action and the feed route (404 when off).        |
| `ops.office_calendar_feed`| `/admin/calendar/link`, the "Calendar link" button, the link actions and the feed route (404 when off). |
| `ops.employer_papers`     | Employer paper expiry items.                                                                        |
| `ops.returning_workers`   | Contract end items.                                                                                 |
| `content.events`          | CMS event items.                                                                                    |

A source whose switch is off is not queried and its kind disappears from the filter and from links.

## Sources, kinds and permissions

Each source is shown only to people who can open the page its items link to. `CALENDAR_SOURCES` in `rules.ts`
mirrors that page's `requireStaff()` rule, and `source-permissions.test.ts` reads every layout and page on the way
(and their `requireFeature()` calls) so a page that tightens its rule fails the test until the calendar follows.

| Source                | Kind(s)                          | Date used                                         | Permission (page)                                      | Links to                                   |
| --------------------- | -------------------------------- | ------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------ |
| `booking_slot`        | interview, trade_test, training  | slot date + venue times (Asia/Kolkata)            | `recruitment.assessments` (`BOOKINGS_PERMISSION`)      | `/admin/bookings/<id>`                     |
| `interview`           | interview                        | `interviews.scheduledAt`                          | any of `recruitment.view`, `recruitment.manage`        | `/admin/interviews/<id>`                   |
| `skill_assessment`    | trade_test                       | `skill_assessments.scheduledAt`                   | any of `recruitment.assessments`, `recruitment.view`   | `/admin/assessments/<id>`                  |
| `mobilisation`        | travel                           | travel date, or departed time                     | any of `recruitment.mobilisation`, `recruitment.view`  | `/admin/mobilisation/<id>`                 |
| `cv_departure`        | travel                           | last move to "departed" (CV still departed)       | `candidates.view`                                      | `/admin/cv-submissions/<id>`               |
| `cv_travel_step`      | travel                           | tracker medical appointment and planned travel date (`cv_travel_steps`; departed CVs left to `cv_departure`) | `candidates.view` + `ops.medical_visa_tracker` | `/admin/cv-submissions/<id>`               |
| `requirement_joining` | requirement                      | expected joining date (watched statuses)          | `requirements.view`                                    | `/admin/requirements/<id>`                 |
| `employer_paper`      | requirement                      | paper expiry date                                 | `requirements.view` + switch                           | `/admin/requirements/<id>`                 |
| `contract_end`        | contract_end                     | worker contract end                               | `candidates.manage` + switch                           | `/admin/returning-workers?tab=coming&q=<CV code>` |
| `cv_passport`         | passport                         | CV passport expiry (active CV stages)             | `candidates.view`                                      | `/admin/cv-submissions/<id>`               |
| `help_request`        | help_request                     | day the request came in (open or in progress)     | `candidates.manage`                                    | `/admin/help-requests/<id>` (web only)     |
| `lead_follow_up`      | follow_up                        | `leads.nextFollowUpAt` (open leads)               | `leads.view`                                           | `/admin/leads/<id>`                        |
| `staff_task`          | follow_up                        | `tasks.dueAt` (the viewer's own open tasks)       | none (every staff member has My tasks)                 | `/admin/tasks?task=<id>`                   |
| `cms_event`           | event                            | event `startsAt`/`endsAt`                         | `content.view` + `content.events`                      | `/admin/content/events/<entryId>`          |

Why each is in: these are the dates the office already acts on (interviews and tests to staff, people travelling,
papers and passports running out, contracts ending, people asking for help, promised follow-ups, public events). The
calendar adds the overview; the alert tasks and digests that already exist stay the way staff are told.

Times: every timed item is placed on the **viewer's** day (account time zone, else `DEFAULT_TIMEZONE`). Range edges
are worked out in SQL (`(from::date)::timestamp at time zone <zone>`), so daylight saving is right. Booking slots are
read a day wider and filtered after the venue-time conversion. Items arranged in another zone show that zone too.

Linked interviews: an interview that belongs to a skill assessment is skipped while the `skill_assessment` source runs
for "Trade tests", so one test never shows twice.

## Files

- `rules.ts` — client-safe: kinds, labels, `CALENDAR_SOURCES`, visibility, URL building, ranges, date words, feed limits.
- `schemas.ts` — URL params (never fail; fall back), the link form, the admin stop form.
- `types.ts` — `CalendarItem`, `SourceQuery`, page and link state types.
- `sources/` — one read-only loader per source (`recruitment.ts`, `workers.ts`, `office.ts`), `shared.ts` (range SQL,
  limit + 1 truncation) and `index.ts` (`SOURCE_LOADERS`, `loadCalendarItems`).
- `queries.ts` — `getCalendarPage`, `getStillOpen`, `getOwnFeed`, `listActiveFeeds`, `viewerZone`.
- `service.ts` — `saveOwnFeed`, `renewOwnFeed`, `stopOwnFeed`, `stopStaffFeed`, `buildFeed`.
- `tokens.ts` — signed link tokens (`readFeedToken`, `feedLinks`).
- `ics.ts` — `buildCalendarFeed` (RFC 5545).
- `actions.ts` — server actions for the link page.
- UI: `src/components/admin/office-calendar/*`; pages: `src/app/admin/calendar/**`; route: `src/app/api/v1/calendar/[token]/route.ts`.

## Public API

- `getCalendarPage(ctx, params, now?)` — everything `/admin/calendar` shows.
- `loadCalendarItems(ctx, { from, to, zone, selected, limit, now, forFeed, enabled })` — visible ∩ selected sources in
  parallel (`Promise.allSettled`). A failing source is logged by its key and reported in `failed`; others still show.
  Each source reads `limit + 1` rows and reports `truncated` (the page shows a notice; web 300, feed 500 per source).
- `getStillOpen(ctx, now?)` — open help requests (`candidates.manage`), the viewer's overdue tasks, overdue lead
  follow-ups (`leads.view`); reuses `countHelpRequests` and `myTaskCounts`.
- `getOwnFeed(ctx, now?)` — `none | active | expired | stopped` with the link when active.
- `listActiveFeeds(ctx, now?)` — working links of all staff (`users.security`).
- `saveOwnFeed`, `renewOwnFeed`, `stopOwnFeed`, `stopStaffFeed` — link writes, each in one transaction with an audit
  row (`office_calendar.link_saved | link_renewed | link_stopped`) that never holds the token or URL.
- `buildFeed(claims, now?)` / `readFeedToken(raw, now?)` — the route's two calls.

## The calendar link (feed)

- Opt-in per person; the person picks the kinds (`CALENDAR_FEED_TYPES`: every kind except help requests, which stay
  in the Command Centre). Only kinds the person may still see are sent, checked again on every read.
- **Codes and kinds only**: `SUMMARY` is `feedTitle` (for example "Passport expires: CV VSG-CV-000456"), never a name,
  phone number, note or task title. `DESCRIPTION` is the kind and a Command Centre link; `LOCATION` is only a venue,
  an assessment centre or a public event venue. The web-only `title` and `detail` are never written.
- Window: 30 days back to 180 days ahead. All-day items are `VALUE=DATE` and `TRANSPARENT`; timed ones UTC and
  `OPAQUE` (an hour long without an end). UIDs are `<source>-<id>@venkatsaiglobal`, stable across reads.
- Token: HMAC with the app secret, purpose `office-calendar-feed`, deterministic for (row id, issued second, version).
  Saving other kinds keeps the link; **New link** and **Stop link** raise the version, so every older copy stops.
  A link works for 365 days; from 14 days before the end the file carries an all-day "Your office calendar link stops
  on …" item. An expired or stopped link comes back as a new link when the person saves or asks for a new one.
- The route answers 404 for every refusal (switch off, bad token, replaced, stopped, past 365 days, account no longer
  active staff, staff two-factor required but missing) so it is no oracle; 429 with `Retry-After` past 60 reads an
  hour per link or 600 an hour per network. Each issued link (row and version) has its own count, so reads of a
  replaced or stopped copy never use up the new link's reads; a link past its 365 days is refused before any count. Headers: `text/calendar`, `Cache-Control: private, no-store`,
  `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`. `lastReadAt` is written at most once an hour; reads are
  not audited.
- An admin with `users.security` sees every working link (name, kinds, made, last read, works until) and can stop one.
  No message is sent; the person's link page says who stopped it.

## Privacy (DPDP)

- `staff_calendar_feeds` holds only the account id, the kinds, versions and timestamps. No new personal data, no new
  consent. Deleted by `eraseAccount` (`src/modules/privacy/erasure.ts`) and cascades with the user.
- A subscribed calendar app (Google, Microsoft, Apple) stores what the file holds, which is why it holds codes only.
- Web items show names exactly as the linked page shows them to the same permission; contact details and notes are
  never read.

## Local read-only queries

Following CONVENTIONS section 2, each loader is a small read-only query in this module instead of a new export in the
owning module. Labels and rules are imported (`BOOKING_KIND_LABELS`, `INTERVIEW_MODE_LABELS`, `MOBILISATION_STATUS_LABELS`,
`PAPER_ALERT_STATUSES`, `EMPLOYER_PAPER_KIND_LABELS`, `HELP_STATUS_LABELS`, `LEAD_STATUS_LABELS`, `OPEN_LEAD_STATUSES`,
`STAFF_TASK_PRIORITY_LABELS`, `CV_SUBMISSION_STATUS_LABELS`, `EVENT_TYPE_OPTIONS`, `RETURNING_PATH`). The CMS event
start and end are the guarded jsonb expression copied from `content/public-queries.ts` (private there):
`case when data->>'startsAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (data->>'startsAt')::timestamptz end`. If the content
module changes how events store dates, change `sources/office.ts` too.

## Adding a source

1. Add the key to `CALENDAR_SOURCE_KEYS` and an entry to `CALENDAR_SOURCES` (kinds, the target page's permissions and
   mode, its switch, `inFeed`, the page path and any query keys). A new kind also needs its labels, icon and tone.
2. Write the loader in `sources/` (read `limit + 1`, place items on the viewer's day, `feedTitle` with codes only) and
   register it in `SOURCE_LOADERS`.
3. The target page must exist: `source-permissions.test.ts` reads its `requireStaff()`/`requireFeature()` calls.

## Tests

- Unit: `npx vitest run --project unit src/modules/office-calendar src/components/admin/office-calendar`
  (rules, schemas, ICS, tokens, source permissions, month grid markup).
- Integration (counts are compared with a baseline taken before the fixtures, so other rows in the database do not
  matter):

  ```sh
  node scripts/test-db.mjs vsg_test_calendar
  DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_calendar npx vitest run --project integration src/modules/office-calendar
  node scripts/test-db.mjs vsg_test_calendar --drop
  ```

## Design notes (differences from the design)

- `OwnFeedState` has an `expired` state (a link past its 365 days that nobody stopped); saving or New link makes a new link.
- The design's "two-factor missing" notice on the link page is not built: `requireStaff()` already sends staff without
  required two-factor set-up away, so the notice could never show. The feed still refuses them.
- CV departures count only while the CV is still "departed" (a move made by mistake and undone is not a travel date),
  on the day of the CV's latest move to Departed overall (an earlier move that a later one replaced is not shown).
- Help request items show the owner's status label ("Waiting", "In progress") in the badge and "Taken by …" or
  "Not taken yet" as detail, so the status is not said twice.

## Docs to add

- **ADMIN_GUIDE**: an "Office calendar" section: what it shows, the kind filter, Month/Week/Agenda, "Still open from
  earlier", times in your own time zone (Account security), and "Calendar link": make, copy, add to Google Calendar
  (Other calendars → From URL), Outlook (Add calendar → Subscribe from web), iPhone (Open in calendar app on the
  phone, or Settings → Calendar (Settings → Apps → Calendar on newer iPhones) → Calendar Accounts → Add Account →
  Other → Add Subscribed Calendar); keep the link private; New link and Stop link; links stop after 365 days; calendar
  apps refresh every few hours; admins with Security can stop anyone's link.
- **Feature list / switches**: `ops.office_calendar` (Office calendar) and `ops.office_calendar_feed` (private calendar
  links), both under Recruitment.
- **DATA_MODEL**: layer 40 `staff_calendar_feeds` (one row per staff member: kinds, link version, issued, stopped,
  last read).
- **SCHEMA_NOTES**: `types` has no default on purpose (the service always writes at least one kind; the CHECK refuses
  an empty array); one link per user (unique index); a version bump ends every copy.
- **DPDP data map / privacy notice**: purpose "staff calendar subscription", data: account id, chosen kinds, link
  times; retention "while the account exists"; third-party: the calendar app the staff member subscribes with
  receives reference codes and kinds only.
