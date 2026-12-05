# Travel documents checklist (`src/modules/travel-documents`)

A selected worker sees, in their own language (en/hi/te), what is still needed before they travel and who acts on
each item, and sends their own documents from one page: **/talent/travel** in the People Portal, plus a home card.
Read-only module: it adds no tables and no new writes. Uploads use the existing `submitChecklistItem` (mobilisation
track) and the signed CV upload route (website CV track).

Two tracks are shown side by side:

- **Mobilisation track**: open mobilisations of the worker's placements (all statuses except completed and
  cancelled, at most 5, soonest travel date first) with their candidate-visible checklist items.
- **Website CV track**: CVs at Selected, Medical, Visa or Ticket linked by the account's VERIFIED phone number (the
  dashboard and family-contacts rule). These have no per-item status, so the page shows the CV stage and the visa
  file (passport cover, first page, last page, photo; certificates and licences counted when sent).

Switch: `ops.travel_documents` (Recruitment, default on). `requireFeature` on /talent/travel; `featureOff` in the
home card (`src/app/talent/_components/travel-documents-card.tsx`) and the staff card
(`src/components/admin/travel-documents/cv-travel-file-summary.tsx`); `featureOn` for the link on
/talent/applications/[id]. Related switches: the CV-track uploader also needs `site.quick_apply` (the upload route is
gated by it; when off, a WhatsApp link to the office is shown instead); the /status link needs `site.cv_status`; the
/before-you-fly link needs `site.before_you_fly`. No settings and no permission keys of its own.

## Public API

| File | Exports |
|---|---|
| `rules.ts` (pure, client-safe) | `TRAVEL_ITEM_KEYS` (the 8 template keys of `defaultMobilisationChecklist`), `isTravelItemKey`, `OPEN_MOBILISATION_STATUSES`, `PRE_DEPARTURE_STATUSES` (not_started to travel_booked, plus on_hold), `isPreDepartureStatus`, `isOpenMobilisationStatus` (the application page links to /talent/travel only while the journey is listed there), `mobilisationTone(status)`, `CV_TRAVEL_STATUSES`, `isCvTravelStatus`, `CV_FILE_REQUIRED_KINDS`, `CV_FILE_HELPFUL_KINDS`, `TRAVEL_PROFILE_DOCUMENT_TYPES`, `needsWorker(item)`, `travelProgress(items)` → `{ done, total, yourTurn, beingChecked }` (done and total over required items, done = verified or not applicable; yourTurn and beingChecked over all items, so an optional item the worker was asked for is never "nothing needed"), `checklistTone(status)`, `cvTravelFile(documents)` (kinds with optional received dates) |
| `sources.ts` | `PASSPORT_SEVA`, `TRAVEL_ITEM_SOURCES` / `travelItemSources(key)` (employment visa and emigration clearance → eMigrate, PDOT → MSDE, insurance → PBBY; passport → Passport Seva as a renewal link, not a legal source), `TRAVEL_INFO_LINKS`, `TRAVEL_SOURCES_REVIEWED_ON`. All official links come from `BEFORE_YOU_FLY_SOURCES` (seo-landing), so the page and /before-you-fly cite the same pages and review date. |
| `labels.ts` | worker-travel wording: `travelItemName` / `travelItemText` (standard items by key; items staff add by hand keep staff's words), `partyLabel`, `mobilisationStatusLabel`, `visaStatusLabel`, `medicalStatusLabel`, `emigrationStatusLabel`, `cvKindName`, `cvKindOptions(t, { first })`, `uploaderLabels(t)` (DocumentUploader text) |
| `types.ts` | `TravelMobilisation`, `TravelCv`, `TravelProfileDocument`, `TravelOverview`, `TravelHomeSummary` |
| `queries.ts` (server-only) | `getTravelOverview(session, { uploadTokens })` (mobilisations through `getApplicationForCandidate`, file summaries the worker may open, travelling CVs with kinds and dates of usable documents and, when `uploadTokens`, a 2-hour upload token each, travel-related profile documents), `getTravelHomeSummary(session)` (counts over pre-departure mobilisations and travelling CVs; null when nothing is being prepared), `getCvTravelFileForStaff(ctx, submissionId)` (candidates.view; the staff "Travel file" card, counted with the same usable-file rule as the worker view, so a quarantined upload is never "received") |

UI: `src/app/talent/travel/` (page, loading state, `_components/` cards, `_lib/passport.ts` with the six-month
passport check that reuses `PASSPORT_WARNING_MONTHS`), the home card in `src/app/talent/_components/`, and the staff
"Travel file" card on /admin/cv-submissions/[id] (English, kinds only, no files; loads its own counts through `getCvTravelFileForStaff`).

Messages: namespace `worker-travel` (en/hi/te; server-only, labels go to client components as props). Reused
read-only: `talent-jobs` (checklist statuses, due date, return reason, send dialog), `talent-profile` (document types,
verification), `talent-dashboard` (CV stages), `worker-help` (help numbers). Hindi and Telugu, especially the legal
item texts, still need a native-speaker and compliance review. Proper names (eMigrate, PBBY, PDOT, ECR/ECNR) stay in
Latin script; PDOT is always written with its full name.

## Notification

`mobilisation.document_submitted` (recruitment, in-app only; template in `src/modules/notifications/templates.ts`):
sent from `submitChecklistItem` when a worker or a partner sends an item, to the mobilisation coordinator, else to
holders of `recruitment.mobilisation`. Payload: mobilisation code, item name, job title and `by` (worker / partner);
no worker name, phone number or file name. Every send of an item that is not waiting for review yet notifies (it is
pending, returned or not applicable again only after a staff step); sending again while it waits notifies at most once
per item per hour (dedupe key). Staff submissions send none.

## Privacy and security

- Every read is scoped by the session: mobilisations by `placements.candidate_id` (and re-checked by
  `getApplicationForCandidate`), CVs only through the verified phone, profile documents by candidate id. No id from
  the client reaches a query.
- Only candidate-visible items; internal notes, visa number, emigration reference, coordinator and status reason are
  never loaded into the worker view.
- A worker can send only their own items: `submitChecklistItem` refuses a candidate submit on an item Venkat Sai, the
  employer or the partner arranges (`not_your_item`), so a copy staff shared is never replaced from the People Portal.
- File links only when `canAccessFile(loadFileViewer(user), file)` is true (own uploads, or staff/partner uploads
  granted to the worker). CV track: kinds and received dates only, never files or file names; deleted and infected
  files are not counted.
- Minors see a short callout only: no overseas data, no home card, no uploader (CONVENTIONS 15.6).
- No new personal data, so nothing new to retain or erase. Medical items show the outcome only.
- Product rules on the page: the "never charges candidates" line with a /safe-recruitment link; every legal statement
  links to its official source with the review date; no salaries, statistics or guarantees.

## Known limits

- The CV track has no per-step status for medical, visa, emigration, insurance or ticket; merging it into
  mobilisation is a separate change.
- Server-side upload errors other than an expired link (HTTP 410) come back in English from the operations module.
- A recycled, verified phone number links the previous owner's travel-stage CV (same accepted risk as the dashboard
  and family contacts); files are never shown.

## Tests

- Unit: `rules.test.ts`, `i18n.test.ts`, `src/app/talent/travel/_lib/passport.test.ts`,
  `src/app/talent/_components/travel-documents-card.test.tsx`, `src/components/documents/document-uploader.test.tsx`.
- Integration: `queries.integration.test.ts`:
  - `node scripts/test-db.mjs vsg_test_travel_docs`
  - `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_travel_docs npx vitest run --project integration src/modules/travel-documents`
  - `node scripts/test-db.mjs vsg_test_travel_docs --drop`
- E2E seed: `src/server/seed/e2e-travel-documents.ts` (`seedTravelDocumentsQa`; env `E2E_TRAVEL_WORKER_EMAIL` /
  `_PASSWORD`, `E2E_TRAVEL_APPLICATION_ID`, `E2E_TRAVEL_MOBILISATION_ID`, `E2E_TRAVEL_CV_ID`). Each run resets the
  worker's items to pending, re-sends the visa item if needed and puts the CV back at Visa with the photo only.

## Docs to add (docs/*.md is edited separately)

- docs/ADMIN_GUIDE.md §7, Mobilisation bullet: "Workers see the candidate-visible items under Travel documents in the
  People Portal, standard items in their language and items you add in your words; you get a notification when a
  worker or partner sends one."
- docs/ADMIN_GUIDE.md §2 point 5 (Documents): "From Selected to Ticket a Travel file card shows which visa-file
  documents are still needed; the worker sees the same list in the People Portal."
