# Verify our staff and Report a fake job or agent (`site.staff_check`)

A public page, `/verify-staff` (English, Hindi, Telugu), where a worker types the phone number, email or staff ID
card number that contacted them and learns whether it belongs to our team, and where they can report a fake job or
agent. Reports become support tickets with the category `fraud_report`. Staff choose in the Command Centre
(`/admin/staff-check`) which team members the check may confirm.

## Files

| File | What it holds |
| --- | --- |
| `rules.ts` | Pure, client-safe rules: limits, evidence types (4 MB), report kinds, `normalizeStaffId`, `normalizeIdentifier`, `parseStaffCheckQuery`, `parseIdentifierLines`, `matchOfficeContact`, `composeFraudReport`, `suspectMatchNote`. |
| `schemas.ts` | zod: `staffCheckQuerySchema`, `fraudReportSchema`, `staffVerificationFormSchema` (one textarea per identifier kind), id and show/hide schemas. |
| `types.ts` | `StaffCheckResult`, `FraudReportResult`, `StaffVerificationState`, list and detail rows. |
| `links.ts` | `/verify-staff`, `/verify-staff/report`, `/admin/staff-check`, `verifyStaffHref(locale, hash?)`, `staffCheckAdminHref(id?)`, the fraud report queue link. |
| `labels.ts` | English Command Centre labels, tones and hints for the Shown / Hidden / Not active staff states. |
| `queries.ts` | Server-only reads: `findConfirmingStaff`, `findIdentifierOwner`, `officeContacts`, `reportKeepDays`, `listStaffVerifications`, `getStaffVerification`, `staffUserOptions`, `countOpenFraudReports`. |
| `service.ts` | Server-only writes: `checkStaffIdentifier`, `submitFraudReport`, `purgeClosedFraudReports`, `saveStaffVerification`, `setStaffVerificationListed`, `removeStaffVerification`. |
| `tasks.ts` | `staff_check.purge_reports` (daily, see `src/server/tasks/schedule.ts`). |

Ticket creation and the purge live in `src/modules/operations/fraud-reports.ts`. UI: `src/app/(public)/verify-staff/`
(page, Server Action, report route handler, components), `src/components/public/staff-check-callout.tsx` (on
`/safe-recruitment`) and `src/app/admin/staff-check/` (list, `/new`, `/[id]`).

## Public API

```ts
checkStaffIdentifier(query, { ipHash }): Promise<StaffCheckResult>                // assertFeature, rate limited per IP hash
submitFraudReport(input, upload | null, { ipHash, user }): Promise<FraudReportResult>
purgeClosedFraudReports(now?): Promise<{ keepDays; tickets; files }>
saveStaffVerification(ctx, input): Promise<{ id }>                               // users.manage
setStaffVerificationListed(ctx, id, listed), removeStaffVerification(ctx, id)    // users.manage
```

- Routes: `GET /verify-staff` (`?lang=en|hi|te`, `#check`, `#report`; no-JS outcome flags `reported`
  (with `paid=1` for the cyber-crime advice), `report_error`), Server Action `checkStaffAction`, `POST /verify-staff/report` (multipart, optional `evidence`
  file; 404 while switched off, same-origin only, body at most 4 MB + 256 KB; JSON with `Accept: application/json`,
  otherwise a 303 back to the page).
- Command Centre: `/admin/staff-check` (users.view; open report count with support.view), `/admin/staff-check/new`
  and edit / hide / show / remove on `/admin/staff-check/[id]` (users.manage).

## Rules

- **The check answers only three ways.** A listed team member (public name and role only, and which kind of contact
  matched), an office contact (from the site contact settings), or "Not found. Be careful." The not-found answer is
  the same for never listed, hidden, suspended, closed or former staff, so nobody learns who used to work here.
- **Exact match only.** Phones are normalised to E.164 (Indian numbers without +91 are accepted), emails are
  lower-cased, staff ID card numbers lose spaces and hyphens and are upper-cased. A number that is also a valid
  staff ID is checked as both. Nothing is searched by prefix and contacts are never listed.
- **Confirmed only while it is true:** the entry is shown, the account is staff and the account is active.
- **Office contacts confirm the office, not a person.** They cannot be added to a team member, and a contact can
  belong to one team member only (unique index plus a friendly check).
- **Agreement:** a team member is added only after ticking that they agreed (audited as `agreed: true`).
- **Reports:** kind, whether money was already paid (urgent priority if yes, high otherwise), the suspect's
  number, email or name, details (10 to 5,000 characters), one optional screenshot or PDF (4 MB; images are shrunk
  in the browser first), optional contact details with consent. Signed-in workers report with their account
  details. Honeypot, rate limits per IP hash, per account and per guest contact. Candidates never pay anything:
  the sent panel says so and links the national cybercrime portal for money already paid.
- **Staff note:** when the reported number or email belongs to a listed team member (shown or not), the ticket gets
  a staff-only note saying so. The reporter never sees it.

## Privacy (DPDP)

- Lookups are never stored. Only rate-limit counters keyed by the IP hash exist, for minutes.
- Reports keep only what the worker typed. Screenshots are `ticket_attachment` files with no owner and
  `metadata.source = "fraud_report"`, visible to support staff only.
- Retention: `staff_check.report_keep_days` (Support group; default 365, 90 to 1095). The daily task clears the
  reporter's name, email, phone and IP hash and the author name on their messages, and soft-deletes the screenshots,
  of resolved or closed reports older than that. The ticket and its code stay for the record.
- Erasure: deleting a staff member's account (privacy erasure) also deletes their entry and its contacts.

## Language

Worker-facing text is in `src/i18n/messages/{en,hi,te}/staff-check.json` (server-only namespace), with the safety
promise and signs reused from `public-safety`. Odia and Arabic visitors get English with the right `lang`. The
page keeps its own language links (always `?lang=`) so a saved language cannot override the one chosen. The Hindi
and Telugu copy needs a native speaker's review before launch.

## Footer link

The footer link is in the code fallback and the navigation seed. Sites whose footer was already saved in Content
show the link only after staff add "Verify our staff" (`/verify-staff`) there.

## Sourcing partners (ops.partner_trust)

While `ops.partner_trust` is on, the check also answers for listed, verified sourcing partners (staff matches
win, then partners, then office contacts), the report form offers "A Venkat Sai sourcing partner or agent asked
for money" (`partner_asked_money`) and a signed-in candidate can pick a partner that submitted them. Such reports
stay `fraud_report` tickets, linked to the partner organisation. Staff entries cannot use a listed partner's
contact and the other way round. See `src/modules/partner-trust/README.md`.

## Docs to add

- Staff guide: how to add, hide and remove team members, and why office numbers are not added to one person.
- Support guide: the Fake job or agent report category, urgent reports where money was paid, the staff-only note,
  and the purge after `staff_check.report_keep_days`.
- Privacy notice: the report form, what is kept and for how long.
- Settings reference: `site.staff_check` switch and `staff_check.report_keep_days`.
