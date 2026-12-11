# WhatsApp templates and send to many (`src/modules/whatsapp-batches`)

A Command Centre tool at `/admin/whatsapp` for an office that recruits on WhatsApp. Staff pick a group of people (a
requirement's matches, a shortlist, a booking slot, returning workers, the filtered Applicants list, one CV or an
earlier batch), pick a template and its language (English, Hindi or Telugu), and get a **queue**: each person's chat
opens in WhatsApp (click to chat) with the message typed in, staff send it from their own WhatsApp and mark it Sent or
Skip. **Nothing is sent automatically** and the WhatsApp Business API is not used.

Switch: `ops.whatsapp_batches` (Operations). While it is off, every page and the open route answer 404, actions refuse,
the nav item and every "WhatsApp many" button are hidden, and the CV page card renders nothing. Opt-outs are still
honoured by the one-tap match button and the daily task still runs (closing and retention).

## Files

| File | What |
| --- | --- |
| `rules.ts` | Client-safe constants, English admin labels, paths, permissions, placeholders, `renderMessage()`, exclusions, the `?from=` URL contract (`newBatchHref`, `fromToSearch`, `parseFromKey`). |
| `schemas.ts` | Zod: `whatsappFromSchema`, `fromSearchParams`, `createBatchSchema`, template, queue and opt-out schemas, search params. |
| `i18n.ts` | Server-only: the standard template texts and the STOP line from the `worker-whatsapp` catalogue (en/hi/te). |
| `guard.ts` | `assertCan()`: permission checks for services (ActionError `forbidden`). |
| `opt-outs.ts` | Server-only reads, imports only `@/db`, `@/db/schema` and `@/lib/*`: `whatsappOptedOut(phone, purpose)`, phone hashing, the opt-out list and People Portal account blocks. |
| `opt-out-service.ts` | Opt-out writes (add, remove, list) with audit. |
| `templates.ts` | The template library: standard templates (code wording, reworded per office) and our own. |
| `sources.ts` | Loads a source's people and facts with that source page's own permission; resolves people to numbers, hashes and exclusion flags. |
| `queries.ts` | Pages: batch list, queue, new-batch form data, the source picker, the CV page card, settings. |
| `service.ts` | `createBatch`, `openRecipientChat`, `markRecipient`, `undoRecipient`, `markOpenedAsSent`, `closeBatch`, `runWhatsappBatchesDaily`. |
| `actions.ts` | Server actions (switch, then permission, then zod, then the service). |
| `tasks.ts` | `whatsapp_batches.daily`. |

UI: `src/components/admin/whatsapp-batches/*` and `src/app/admin/whatsapp/**`.

## Public API (for other modules)

- `whatsappOptedOut(phone: string, purpose: WhatsappTemplatePurpose): Promise<boolean>` from `@/modules/whatsapp-batches/opt-outs`
  (server-only). True when the number is on the opt-out list or a People Portal account with that number turned
  WhatsApp off, for that purpose. Use `"update"` for welfare or application updates (job-alert-only opt-outs do not
  block them) and `"job_alert"` for job offers. Used by `operations/cv-matching.ts` (one-tap match WhatsApp).
- `newBatchHref(from)` from `@/modules/whatsapp-batches/rules` (client-safe): the link that starts a batch from a source,
  for example `newBatchHref({ kind: "slot", id })`.
- `WhatsappManyButton` and `whatsappManyAction(ctx, from, label)` from `@/components/admin/whatsapp-batches/whatsapp-many`:
  the entry-point button (hidden while the switch is off or without `candidates.manage` + `candidates.view`).
- `WhatsappCvCard` from `@/components/admin/whatsapp-batches/cv-whatsapp-card`: the CV page card.

## Routes

| Route | Who |
| --- | --- |
| `/admin/whatsapp` | batches (Open / Closed, search, progress, "Chats you opened today"): `candidates.manage` + `candidates.view` |
| `/admin/whatsapp/new` | the source picker, or with `?from=` the new-batch form; an unknown or out-of-scope source is a 404 |
| `/admin/whatsapp/[id]` | the queue (`?show=to_send|sent|skipped|all`) |
| `GET /admin/whatsapp/[id]/open/[recipientId]` | reveals the current number (logged), fills the message, 303 to `wa.me`: also `candidates.view_contact`, staff 2FA rule, same-site only, burst limit and daily cap |
| `/admin/whatsapp/templates` | the library: `candidates.manage` or `notifications.templates` (read-only without the latter) |
| `/admin/whatsapp/templates/new`, `/admin/whatsapp/templates/[ref]` | `notifications.templates`; `[ref]` is a standard key or a uuid |
| `/admin/whatsapp/opt-outs` | the opt-out list: `candidates.manage` + `candidates.view` |

`?from=` values: `requirement:<id>`, `poster:<id>`, `shortlist:<id>[&decision=interview]`, `slot:<id>[&all=1]`,
`batch:<id>[&all=1]`, `cv:<id>`, `returning[&country=XX]`, `cv_filter&<Applicants filter keys>` (at least one filter).
The shortlist and returning sources follow their own switches (`ops.employer_shortlists`, `ops.returning_workers`).

Booking holders (people from a slot) also need `recruitment.assessments`, however they are reached: the slot source,
an earlier batch of them, its queue, opening their chats and marking them. Staff without it do not see such batches in
the list or the picker.

Entry points: "WhatsApp many" on requirement and poster matches, "WhatsApp these people" on a shortlist, "WhatsApp
everyone booked" on a booking slot, "WhatsApp available workers" on Returning workers (Available tab), "WhatsApp
these" on a filtered Applicants list, and "Message with a template" on the CV page card.

## Settings (Recruitment group)

| Key | Default | Bounds | Use |
| --- | --- | --- | --- |
| `whatsapp_batches.max_recipients` | 100 | 1 to 200 | people in one batch after exclusions |
| `whatsapp_batches.daily_opens_per_staff` | 150 | 10 to 500 | first chat openings per staff member per office day (Asia/Kolkata) |
| `whatsapp_batches.repeat_gap_days` | 3 | 0 to 30 (0 = off) | the same template is not sent to a number again within this many days |
| `whatsapp_batches.keep_days` | 365 | 90 to 730 | batches and their contact history are deleted after this |

Code constants (`rules.ts`): batches close after 14 days, 40 chat openings per 10 minutes and 30 new batches per hour
per staff member, text limits.

## Tables (layer 38, `src/db/schema/whatsapp-messages.ts`)

- `whatsapp_templates`: our own templates (title, purpose, en/hi/te text) and one office row per standard template
  (rewording per language, archived flag).
- `whatsapp_batches`: title, a copy of the template's text and title, purpose, language, `sharedValues` (job, country,
  date, time, venue, link, note), source kind, id and label (never a name or a search text), excluded counts, status.
- `whatsapp_batch_recipients`: one row per person (CV, profile or booking reference, HMAC hash of the number,
  position, status, skip reason, opened and done by and at). No phone numbers, messages or links are stored.
- `whatsapp_opt_outs`: HMAC hash of the number, masked number, scope (`all` or `job_alerts`), reason.

## Exclusions

At creation over the whole source, shown with the reason on the form and counted on the batch, in this order:
no usable number, opted out of everything, opted out of job alerts (job alerts only), under 18 (job alerts only), the
same number earlier in the list, the same template within the repeat gap. Opt-outs are checked again for the
person's **current** number when each chat opens; a blocked or missing number marks the row skipped.

## Messages

- Standard templates: `interview_invite`, `trade_test_reminder`, `documents_needed`, `medical_visa_update`,
  `ticket_ready` (updates) and `job_alert`. Texts are in `src/i18n/messages/{en,hi,te}/worker-whatsapp.json`.
  **The Hindi and Telugu texts are pending native-speaker review.**
- Placeholders: person (`{name}`, `{trade}`, `{ref}`, `{upload_link}`, `{pass_link}`), batch (`{job}`, `{country}`,
  `{date}`, `{time}`, `{venue}`, `{link}`, `{note}`) and fixed (`{status_link}`, `{office_phone}`). A line whose
  placeholder has no value for a person is left out (a profile never gets "Your reference:").
- `{upload_link}` is a fresh 7-day private upload link made when the chat opens (CV people only, audited, never
  stored). `{pass_link}` is the signed entry pass (bookings, while QR check-in is on). `{status_link}` is the public
  status page (CV people only, while it is on). `{link}` must be a page on our own website (the `APP_URL` origin, https in production).
- Job alerts end with a fixed STOP line in the message language. No template asks for money or promises a job, visa
  or salary; the editor shows that rule.

## Privacy (DPDP)

- Numbers never reach HTML, client props or action results (masked only). The only full use is the open route's
  Location header, logged in `data_access_logs` (access type share, reason "WhatsApp: <template>", batch id).
- Consent: People Portal accounts whose latest `whatsapp_updates` consent is a withdrawal are left out of every batch;
  accounts that turned off WhatsApp job alerts are left out of job alerts; under-18 profiles never get job alerts.
- STOP is one action (Skip > Replied STOP) and puts the number on the opt-out list; Wrong number blocks it for all
  messages. Opt-outs stay until staff remove them at the person's request.
- Audit (no names, numbers or text): `whatsapp_batch.created`, `.closed`, `.removed` (retention, system),
  `whatsapp_template.saved`, `.archived`, `.restored`, `whatsapp_opt_out.added`, `.removed`. Marking a row is recorded
  on the row (done by, done at), not in the audit log.
- Retention: the daily task deletes batches (and their recipients) older than `keep_days`. Recipient rows cascade
  with the CV, profile or booking.

## Task

`whatsapp_batches.daily` (every 1440 minutes, runs while the switch is off): closes batches open for 14 days, then
deletes batches older than `keep_days` in chunks of 200.

## Tests

- `rules.test.ts`: label maps against the schema enums, placeholders and braces, `renderMessage` (line drop, STOP line,
  cap), exclusions and their order, `?from=` round trips, dates and titles, progress.
- `schemas.test.ts`: sources, the new-batch form, templates, marking, opt-outs, search-param fallbacks.
- `i18n.test.ts`: en/hi/te parity, the same placeholders in every language, built-in keys equal the schema list, the
  STOP line has no placeholder, no fee wording or currency in the English texts.
- `service.integration.test.ts` (sources and exclusions, create, the open route service, marking and opt-outs, undo,
  close, templates, the CV card, the daily task, `whatsappOptedOut`) needs an isolated database:
  ```
  node scripts/test-db.mjs vsg_test_whatsapp
  DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_whatsapp npx vitest run --project integration src/modules/whatsapp-batches
  node scripts/test-db.mjs vsg_test_whatsapp --drop
  ```

## Docs to add

For the docs owner. This module does not edit `docs/*.md`.

- **ADMIN_GUIDE §3f. WhatsApp messages to many people (`/admin/whatsapp`)**

  > Send the same message to a group from your own WhatsApp, one chat at a time. Nothing is sent automatically. Needs
  > `candidates.manage` and `candidates.view` (switch `ops.whatsapp_batches`); opening chats also needs
  > `candidates.view_contact` and every opened chat is logged.
  >
  > - Start a batch with **WhatsApp many** on a requirement's or poster's matches, **WhatsApp these people** on a
  >   shortlist, **WhatsApp everyone booked** on a booking slot, **WhatsApp available workers** on Returning workers,
  >   **WhatsApp these** on a filtered Applicants list, **Message with a template** on a CV page, or **New batch**.
  > - Tick the people (at most `whatsapp_batches.max_recipients`, default 100), choose a template and its language and
  >   fill in the values it asks for. People who opted out, have no usable number, share a number with someone above,
  >   got the same template in the last `whatsapp_batches.repeat_gap_days` days (default 3), or are under 18 (job
  >   alerts) are left out with the reason.
  > - In the queue press **Open WhatsApp**: the chat opens with the message typed in. Send it, then press **Sent**, or
  >   **Skip** with a reason. **Replied STOP** and **Wrong number** put the number on the opt-out list. Each staff
  >   member can open `whatsapp_batches.daily_opens_per_staff` chats a day (default 150).
  > - **Close batch** when you are done; batches close by themselves after 14 days and are deleted after
  >   `whatsapp_batches.keep_days` (default 365).
  > - **Templates**: six standard templates (Hindi and Telugu pending native-speaker review) can be reworded per
  >   language; staff with `notifications.templates` add, edit and archive templates. Never ask workers for money for
  >   a job; never promise a visa, a salary or a job. **Opt-outs** lists numbers that asked us to stop.

- **DATA_MODEL row 38:** `| 38 | `whatsapp-messages.ts` | feature | whatsapp_templates, whatsapp_batches, whatsapp_batch_recipients, whatsapp_opt_outs |`
  and a brief under Domain briefs: "Office messaging (WhatsApp send to many): templates (standard keys plus our own),
  batches with a copy of the text and shared values, recipients referencing a CV, profile or booking with an HMAC
  hash of the number (no numbers, messages or links stored), and an opt-out list keyed by that hash. Batches and
  recipients are deleted after `whatsapp_batches.keep_days`; opt-outs stay until removed."
- **OPERATIONS (next to `SESSION_SECRET`):** "Rotating `SESSION_SECRET` also changes the HMAC hashes of phone numbers,
  so every WhatsApp opt-out and the repeat-gap and duplicate checks of WhatsApp batches stop matching. Do not rotate it
  while `whatsapp_opt_outs` has rows unless the opt-outs are re-keyed first: hash every number on file (CVs, People
  Portal accounts, bookings) with the old secret, match the opt-outs, and rewrite them with the new secret in the same
  maintenance window. There is no tool for this yet; it needs a one-off script. An opt-out whose number is no longer on
  file cannot be re-keyed (only a masked copy is kept) and stops working after a rotation, so rotate only when you must
  (for example after the secret leaked). Opted-out people must not be messaged again."
- **Feature list / switches:** `ops.whatsapp_batches` with its pages and permissions (see Routes).
- **Scheduled tasks:** `whatsapp_batches.daily`.
- **DPDP data map:** the four `whatsapp_*` tables, the data-access log on every chat opening, the retention above.

## Follow-ups

- Native-speaker review of the hi and te texts in `worker-whatsapp.json`.
- The optional `{guide_link}` placeholder for interview and trade-test preparation (contract §8.3), once that feature
  exports its path.
- Salary checks "To send" as a source (contract §8.4).
