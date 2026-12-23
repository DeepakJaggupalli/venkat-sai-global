# skill-test-records

Welding and trade test records (wave 15, t2). For each Venkat Sai skill assessment (usually a trade test) staff record
the test piece and its inspection: coupon number, base material, thickness, pipe diameter (empty = plate), filler /
electrode, inspector and date, each check (visual, face / root / side bend, radiography, ultrasonic, macro etch,
fracture, other) with its result (accepted, rejected, not done), report number, inspector, date and remarks, and
private photos of the piece.

Process, position, the procedure reference, material details, evaluation methods, assessor, evidence, result and
score stay on `skill_assessments` and are never stored again; the card only quotes them.

Truthfulness: every printed or shown record says "Venkat Sai test result (Venkat Sai assessment, procedure reference
...); not an outside certification" and the printed page carries the fixed line `TEST_RECORD_DISCLAIMER` from code.
"Accepted" is never printed as "Certified" or "Qualified".

Schema: `src/db/schema/skill-test-records.ts` (migration 0029). Photos are files of purpose `candidate_document`
(staff uploads, like the assessment evidence); photos taken off a record are soft-deleted unless they are also
assessment evidence.

## Where it shows

| Place | What | Switch |
|---|---|---|
| `/admin/assessments/[id]` | `AssessmentTestRecordCard` (main column, above the result form): read view; add / edit dialog for `recruitment.assessments` (not on cancelled assessments) | `assessments.test_records` |
| Trade test certificate PDF | Page 2, A4 landscape (`drawTestRecordAnnex`), only when the record is marked to print; heading from `test_records.page_title`; DRAFT watermark on drafts; verification line and QR like page one | `assessments.test_record_print` |
| Same page | The one photo staff chose (JPEG / PNG; a damaged or missing image is skipped) | `assessments.test_record_photo_print` |
| `/verify-certificate/[code]` | `TestRecordCheck` below the result, for approved trade test certificates and publicly verifiable training certificates (active or expired) of an assessment with a record marked to print. Printed facts only: no photos, notes, scores or inspector names | `site.test_record_check` |

Off = the page, the PDF and the check page exactly as before; records are kept.

Settings (group "Trade test records"): `test_records.max_photos` (1..20, default 6), `test_records.page_title`.

## Public API

| Function | File | Use |
|---|---|---|
| `getTestRecord(staff, assessmentId)` | `queries.ts` | The card: assessment facts, record, checks, photos, approved certificates (recruitment.assessments or recruitment.view) |
| `publicTestRecordByVerificationCode(code)` | `queries.ts` | The public check summary or null |
| `loadAssessmentFacts(id)`, `loadRecord(id)` | `queries.ts` | Unchecked reads for this module's annex |
| `saveTestRecord(staff, input)` | `service.ts` | Upsert record + replace checks in one transaction; audit `test_record.saved` (counts only) |
| `saveTestRecordAction` | `actions.ts` | Server Action (permission, then `assertFeature`) |
| `testRecordAnnexFor(skillAssessmentId)` | `annex.ts` | Page-2 data for the documents module; never throws (logs, returns null) |
| `drawTestRecordAnnex(doc, annex, meta)` | `annex.ts` | Draws page 2 (called by `renderDocumentPdf` for `trade_test_certificate` only) |
| labels, options, limits, `methodName`, `formatMm`, `testRecordLabel`, `TEST_RECORD_DISCLAIMER` | `labels.ts` | Client-safe |
| `testRecordFormSchema` | `schemas.ts` | Client-safe zod; checks post as `inspections:json` |

Words for the public check: namespace `worker-test-record` (en, hi, te).
