# employer-shortlists

A private link that shows an employer the people Venkat Sai chose for one of their requirements, and takes their
answer for each person: Interview, Maybe or Not suitable, with an optional note. The employer needs no account: the
signed link is the credential. Staff build the shortlist on the requirement, confirm that every worker agreed to be
shown to this employer, then copy the link (WhatsApp) or email it to the requirement's contact.

Switch `ops.employer_shortlists` (Recruitment). Tables `employer_shortlists`, `employer_shortlist_items` and
`employer_shortlist_events` (`src/db/schema/employer-shortlists.ts`, layer 36). File purpose `shortlist_cv`. Code
prefix `SHL` (`VSG-SHL-000123`). Setting `employer_shortlists.link_days` (default lifetime of a new link, 1 to 90).

## Where it shows

| Route | File | Who |
|---|---|---|
| `/admin/requirements/[id]` (Shortlists card) | `src/components/admin/employer-shortlists/requirement-shortlists-card.tsx` | requirements.view (names need candidates.view; New shortlist needs recruitment.manage) |
| `/admin/requirements/[id]/shortlists/[shortlistId]` | builder page: people, agreement, CV copies, picker, link, activity | requirements.view + candidates.view; changes need recruitment.manage |
| `/admin/requirements/[id]/shortlists/[shortlistId]/preview` | the employer page with the form switched off; `?level=initials\|full` | requirements.view + candidates.view |
| `/admin/requirements/[id]/shortlists/[shortlistId]/pack/[number]` | the employer's PDF of one person, for staff (`?level=`) | requirements.view + recruitment.manage, staff 2FA, 60 an hour |
| `/shortlist/[token]` | `src/app/(public)/shortlist/[token]/page.tsx` | anyone with the link (noindex, no-referrer, not tracked by analytics) |
| `/shortlist/[token]/pack/[number]` | the employer's PDF of one person (404 / 410 / 429) | anyone with the link, 30 an hour per IP |

Guide section `employer-shortlists` in `src/config/portal-guides.ts`. No nav item (the card on the requirement is
the entry point). The `[shortlistId]` layout checks the permissions and the switch before the loading skeleton
streams, so the builder and the preview answer a real 403 or 404.

E2E: `e2e/e2-employer-shortlist.spec.ts` (desktop only).

## Public API

| Function | File | Use |
|---|---|---|
| `createShortlist`, `updateShortlist`, `deleteDraftShortlist` | `service.ts` | Shortlist writes (draft delete only before the first share) |
| `addPeople`, `updateItem`, `confirmConsent`, `setCvCopy`, `clearCvCopy`, `removeItem` | `service.ts` | People and their cards |
| `shareShortlist`, `extendShortlist`, `currentLink`, `emailShortlistLink`, `stopShortlist` | `service.ts` | The link |
| `staffShortlistPack(ctx, …)` | `service.ts` | The staff PDF check (logged) |
| `activeStaffAmong(ids)` | `service.ts` | Recipients of the answered alert |
| `listShortlistsForRequirement`, `getShortlistDetail`, `listPickerMatches`, `searchPickerCvs`, `shortlistPersonKeys`, `linkDays` | `queries.ts` | Staff reads |
| `loadShortlistView`, `loadShortlistRequirement`, `requirementTrust` | `view.ts` | What the employer sees (shared by the public page, the preview and the PDFs) |
| `resolveShortlistLink`, `recordShortlistOpen`, `pageRateLimited`, `answerShortlist`, `employerPack` | `public.ts` | The public page, its answer action and its PDF route |
| `buildShortlistPack({ view, item, level })` | `pack.ts` | One person's PDF (profile sheet, then the CV and certificates for a trusted employer) |
| `drawProfileSheet`, `stampPages`, `finishShortlistPdf` | `pdf.ts` | Pure pdf-lib drawing (watermark, footer, metadata) |
| `issueShortlistTokenWith`, `readShortlistTokenWith`, `shortlistLink`, `shortlistPath` | `tokens.ts` | Signed links (purpose `employer-shortlist`) |
| `*Action` | `actions.ts`, `src/app/(public)/shortlist/[token]/actions.ts` | Server Actions |
| `linkState`, `extendExpiry`, `employerTrust`, `effectiveDetailLevel`, `shareProblems`, `summariseAnswers`, `initialsOf`, `isLinkPreviewBot`, `redactResumeDetails`, `contactDetailIn`, … | `rules.ts` | Pure, client-safe |
| schemas, `answerFormSchema`, `parsePersonKey` | `schemas.ts` | Client-safe zod |

## Rules

- **Numbers.** Each person is "Candidate N" on this shortlist. A number is never given to anyone else on the same
  shortlist, even after removal: the next number is above the highest ever used (current rows and the
  `employer_shortlist.person_removed` audit rows). Up to 25 people per shortlist.
- **Agreement first.** The link cannot be shared (or shared again) while anyone on the shortlist has no confirmed
  agreement (`consentMethod`: applied for this job, said yes on a call, on WhatsApp or at the office). The employer
  never sees a person without it, including people added after sharing.
- **Detail level.** `initials` (default): initials and a one-page profile sheet. `full`: full names and the CV pack
  (the CV copy staff uploaded, else the resume-service resume of that CV with contact details removed, else a "CV on
  request" note page, which is what candidate profiles get without a copy; the builder says which; then
  certificates and licences when "Add the certificates" is ticked). Full only while the employer is trusted: the
  organisation is verified, or the requirement has a current demand letter or power of attorney (with
  `ops.employer_papers` on). Checked again on every view and download; it falls back to initials, never up.
- **Link.** Signed token `{ shortlistId, version }`, hard limit 90 days after it was issued. Share again bumps the
  version (older copies stop working); Stop bumps it too; Extend moves `expiresAt` without changing the link, up to
  the 90-day limit. The link stops when the requirement is filled, cancelled or closed. A genuine link past its
  90-day limit shows the "expired" message (410 for the PDF); only forged or unknown tokens give 404.
- **In delivery.** Share, Extend, Copy link and Email need the requirement approved, sourcing, in progress or
  partially filled. While it is on hold the existing link still works for the employer, but staff cannot send it.
- **Employer watch.** Share, Share again, Extend, Copy link and Email run `assertCanSendWorkers` for the
  requirement's organisation.
- **Answers.** The employer can change answers while the link works. Each send updates only the people whose
  answer changed, records an `answered` event and an anonymous audit row with counts, and alerts the shortlist's
  owner, creator and sharer (active staff only; else staff with recruitment.manage). The alert carries counts only,
  never names, and is deduplicated per 10 minutes.
- **Texts the employer reads** (title, message, trade, experience, assessment) refuse an email address or a phone
  number. A new card's trade comes from what the worker typed, skipping any text with contact details ("Trade not
  given" then), and sharing is refused while any of these texts has one.
- **Assessment.** The card shows the trade-test disclaimer only next to a written Venkat Sai assessment; staff write
  the trade test result there, not interview impressions.
- **Shared email** says "1 candidate" / "N candidates", counting only the people the employer sees, and gives the end
  date in the business time zone, as the page does.
- **Candidates never pay.** The public page and the profile sheet say Venkat Sai never charges workers a placement fee.

## Privacy

- The public page has generic metadata (no names in link previews), `noindex`, `no-referrer`, and is excluded from
  analytics (`/shortlist` in `EXCLUDED_PATH_PREFIXES`). Link-preview bots (WhatsApp, Telegram, Slack, …) and empty user
  agents get a page without data and are not counted as opens.
- Opens are counted once per IP hash every 30 minutes. Events keep only the salted IP hash (as the rest of the app
  does), never the IP address or the user agent.
- Every open writes a data-access log row per person (`view`, `profile`); every PDF download writes one
  (`download`, `documents` for full, `profile` for initials), for the employer and for staff.
- Hidden from the employer: people whose profile was erased or closed, or who are under 18.
- PDFs are watermarked "Confidential · <employer>" with a footer naming the requirement, shortlist and date. CV
  copies are scanned before use and must be confirmed free of contact details.
- The redacted CV drops the phone, alternate phone, email, permanent address, religion, father's name, passport and
  declaration. Experience letters are never included (they carry employer contact details).

## Tests

- `rules.test.ts`, `schemas.test.ts`, `tokens.test.ts`, `pdf.test.ts` (unit).
- `service.integration.test.ts` (own database; `node scripts/test-db.mjs vsg_test_shortlists`).

## Docs to add (the orchestrator consolidates)

- `docs/DATA_MODEL.md` layer table: `| 36 | \`employer-shortlists.ts\` | feature | employer_shortlists, employer_shortlist_items, employer_shortlist_events |`
- `docs/DATA_MODEL.md` entity notes: **employer_shortlists** (layer 36, `src/modules/employer-shortlists`): requirementId
  (cascade), code (VSG-SHL-…), title, messageToEmployer, status (draft|shared|stopped), detailLevel (initials|full),
  linkVersion (0 = never shared), linkIssuedAt, expiresAt, sharedAt/By, stoppedAt/By, respondentName/Role,
  lastOpenedAt, lastAnsweredAt, createdByUserId. **employer_shortlist_items**: shortlistId (cascade), number (unique per
  shortlist), exactly one of cvSubmissionId / candidateId, trade, experienceSummary, assessmentNote, includeDocuments,
  cvCopyFileId (purpose `shortlist_cv`), consentMethod/At/ByUserId, decision (interview|maybe|not_suitable),
  employerNote, decidedAt. **employer_shortlist_events**: shortlistId, itemId, kind (opened|pack_downloaded|answered),
  ipHash (dedupe only), createdAt.
- `docs/ADMIN_GUIDE.md` (Recruitment): "Shortlist links: open a requirement, New shortlist, add people, confirm each
  person agreed, Share link, then Copy link or Email. The employer's answers show on the shortlist."

## Follow-ups

- Privacy erasure and export of shortlist rows (contract follow-up; `src/modules/privacy/erasure.ts` is owned by e1
  this wave). Until then an erased profile is hidden from the employer at once (view filter) and staff see it marked.
- The signed link stays in the `employer_shortlist.shared` email task payload until `SECRET_LINK_EVENTS` in the
  notifications channels lists it (not editable this wave).
