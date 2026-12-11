# Document request links (`ops.document_requests`)

Staff ask one worker (a website CV or a People Portal profile) for specific documents. The worker gets one private
link (English, Hindi or Telugu), uploads on a phone without an account, and staff accept each file or ask again with a
reason. People with a People Portal account also see the request in the portal and get reminders.

## Switch

- Feature key `ops.document_requests` (Settings, Features, Recruitment). Off: admin pages and routes 404
  (`requireFeature`), actions refuse (`assertFeature`), the person's page and upload route 404, nav item, portal guide
  section, CV/profile/requirement cards and the portal home card are hidden.
- "Ask everyone on a requirement's shortlists" also needs `ops.employer_shortlists`.
- The daily task always expires links, stops requests of profiles that were closed or found to be under 18, and
  deletes old requests; it only sends reminders while the switch is on.

## Settings (Settings, Document requests)

| Key | Default | Range | Meaning |
| --- | --- | --- | --- |
| `document_requests.link_days` | 14 | 1–60 | How long a link works |
| `document_requests.reminder_days` | 3 | 1–14 | Quiet days before a reminder (since the request, a send, a reminder or an upload) |
| `document_requests.max_reminders` | 2 | 0–5 | Reminders per request (0 = none) |
| `document_requests.keep_days` | 180 | 30–730 | Closed requests are deleted after this |

## Public API

- `rules.ts` (client-safe): limits, labels, tones, `adminRequestHref(id)`, `newRequestHref({ cvSubmissionId } | { candidateId })`,
  item merge planning, counts, `requestState`, `reminderDue`, `nextWhatsappKind`.
- `schemas.ts` (client-safe): zod schemas of the forms and list filters.
- `tokens.ts`: signed link tokens (purpose `document-request`, version = `linkVersion`). The signature lasts
  `LINK_SIGNATURE_DAYS`; the request row (status, `expiresAt`, `linkVersion`) decides whether a link works, so adding
  documents keeps links already sent working until the new end, and only "New link" reopens a closed request.
- `queries.ts`: staff list and detail, person cards, requirement summary, person view by token, People Portal scope,
  `weeklyDocumentRequestStats({ from, to })` (counts only).
- `service.ts`: create (merges into the open request), bulk from requirement shortlists, add items, uploads (link and
  portal), review (accept / ask again / not needed), stop link, new link, copy link, WhatsApp href, daily task.
- `actions.ts`: server actions for the admin UI. `tasks.ts`: `document_requests.daily`.
- `attach.ts`: copies an accepted CV item into `cv_submission_documents`. It repeats the single-kind replace logic of
  `operations/cv-submission-documents.ts` (that file belongs to another feature this wave); merge the two later.

## Routes

- Admin: `/admin/document-requests` (tabs: review, to send, reminder due, open, closed), `/admin/document-requests/[id]`,
  `/admin/document-requests/[id]/whatsapp` (303 to wa.me, logged), `/admin/document-requests/new?requirement=…`
  (whole shortlists) and `/admin/document-requests/new?cv=…` / `?candidate=…` (one person; the target of
  `newRequestHref`).
- Cards with DOM id `document-requests` on CV, candidate and requirement pages.
- Person: `/documents/[token]` (noindex, no referrer), upload `POST /documents/upload?lang=…`.
- People Portal: `/talent/document-requests`, upload `POST /talent/document-requests/upload` (needs the age
  confirmation, `requireConsentedCandidate`), home card.

## Privacy (DPDP)

- The person's page shows the first name and the request only; never phone, CV code, file names or other documents.
- Minors are refused (profiles under 18; minors are skipped in bulk); the portal hides requests from minors. A profile
  that is closed or gets a date of birth under 18 later: its link stops at once, staff cannot accept, ask again, add,
  copy or send, and the daily task stops the request (uploads can still be marked not needed).
- CV requests appear in the portal only for an account with the same VERIFIED phone.
- Uploads are private files; accepted profile files are not shared with employers and start unverified.
- WhatsApp opens are logged with `logDataAccess` and refused for opted-out numbers; the list marks those rows so
  staff copy the link instead.
- Never-accepted uploads are deleted with the request after `keep_days`; returned and replaced files at once.
- Erasure deletes the person's requests (`privacy/erasure.ts`).

## Tests

- Unit: `npx vitest run --project unit src/modules/document-requests`.
- Integration (own database):
  `node scripts/test-db.mjs vsg_test_doc_requests`, then
  `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_doc_requests npx vitest run --project integration src/modules/document-requests`,
  then `node scripts/test-db.mjs vsg_test_doc_requests --drop`.
- E2E (desktop, local database only): `e2e/i1-doc-requests.spec.ts` seeds its own two CVs and removes them, their
  requests, uploaded files and queued notifications afterwards (`e2e/i1-doc-requests-helpers.ts`); it also uses the
  seeded People Portal candidate and switches `ops.document_requests` off and on again.
- E2E seed: `src/server/seed/e2e-document-requests.ts` (`seedDocumentRequestsQa`); not called from `runE2eSeed()`,
  and the spec does not need it.

## Known limits

- Hindi and Telugu texts (`worker-documents.json`) need a review by a native speaker.
- Travel-file pre-ticks from the CV travel checklist are not offered in the item picker yet.
- The personal-data export does not list document requests yet.

## Docs to add

- `docs/ADMIN_GUIDE.md`: "Ask a worker for documents" (CV/profile card, send on WhatsApp, review, ask again, new link,
  ask a whole shortlist), and the four settings above.
- `docs/DATA_MODEL.md`: `document_requests`, `document_request_items` (one open request per CV or profile, item states,
  link versions).
- `docs/DPDP.md`: retention (`keep_days`), minors refused, verified-phone scoping, WhatsApp opt-out and access log.
