# Branding (Wave 9 m5): one letterhead and the refreshed notification email

The look of what we print and send. Each output keeps its own layout; this module only supplies the letterhead and
the email look, and returns null while a switch is off so the output is exactly as before.

## Public API

| Export | File | What it does |
|---|---|---|
| `loadLetterhead(family)` | `letterhead.ts` (server-only) | `LetterheadInput` for `"documents"`, `"packs"` or `"reports"`, or null while `brand.look` or the family switch is off. |
| `currentLetterhead()` | `letterhead.ts` | The letterhead as set now, whatever the family switches say (sample letter only). |
| `loadEmailLook()` | `email-look.ts` (server-only) | `EmailLook` for `buildEmail({ look })`, or null while `brand.look` / `brand.email_refresh` is off. No cache across requests: dispatch loads it once per dispatch. |
| `sampleEmail(look)`, `renderSampleLetter(letterhead, printedOn)` | `samples.ts` (server-only) | The preview and the sample PDF on the branding page. |
| `printedPhone`, `letterheadContactLine`, `emailContactLine`, `websiteHost` | `contact-line.ts` (pure) | Contact lines from the website contact details (`loadSiteContact`). |

Drawing lives in `src/server/pdf/letterhead.ts`: `drawLetterhead(page | null, { regular, bold }, input, { x, top, width,
orientation, align?, aside? })` returns the y the page content starts at (page null only measures);
`drawLetterheadFooter(page, fonts, input, { x, width, orientation, bottom? })` and `letterheadFooterHeight(input,
orientation)` place the footer (address, footer line, registration line; 8pt grey; landscape joins them on one line).
The logo mark is drawn as vectors from `MARK` / `TILE` in `src/components/brand/logo-geometry.ts`; text goes through
`makeWinAnsiSanitizer`.

The email look is a branch of `buildEmail()` in `src/modules/notifications/email-layout.ts` (`look` null or absent =
the previous HTML and text, byte for byte).

## Where it is used

| Family / switch | Renderer (optional `letterhead` argument) | Call site |
|---|---|---|
| documents, `brand.letterhead_documents` (+ `documents.enabled`) | `documents/render-pdf.ts` `renderDocumentPdf({ letterhead })`: letters (header + footer; the QR footer moves up), certificates (top brand line inside the frame) | `documents/service.ts` `renderDocument` |
| packs, `brand.letterhead_packs` | `bookings/pack.ts` `renderPackSummary(row, lh)`, `addPackCover(..., lh)` (via `drawTop`); `employer-shortlists/pdf.ts` `finishShortlistPdf({ letterhead })` (profile sheet header; footer on our own pages above the stamp) | `admin/bookings/[id]/pack/route.ts`, `employer-shortlists/pack.ts` |
| reports, `brand.letterhead_reports` | `owner-report/pdf.ts` `renderOwnerReportPdf(model, lh)`, `training/attendance-sheet-pdf.ts` `renderAttendanceSheetPdf(model, lh)` | `owner-report/service.ts`, `training/attendance-sheet.ts` |
| email, `brand.email_refresh` | `buildEmail({ look })` | `notifications/dispatch.ts` (send and retry), `notifications/service.ts` (template preview) |

Not branded this wave: identity emails (`identity/messages.ts`), the backup email (`backup/email.ts`), invoices (GST
layout), ID cards and badges, merged CV and visa packs (`src/server/pdf/pack.ts`).

## Switches and settings

- `brand.look` (master; the page `/admin/settings/branding` and its nav item "Letterhead and emails"), children
  `brand.letterhead_documents`, `brand.letterhead_packs`, `brand.letterhead_reports`, `brand.email_refresh`.
- Group "Letterhead": `letterhead.tagline`, `letterhead.registration_line`, `letterhead.footer_line`,
  `letterhead.show_contact`. Group "Email look": `email_look.footer_line`, `email_look.show_contact`. All edited on
  the branding page (settings.view to see, settings.manage to change, audited by the settings action).

## Rules

- Truthfulness: blank settings print nothing; no registration or licence number unless the owner types one we hold.
- Privacy: the letterhead and email lines hold office details only, never personal data.
- Contrast: ink, grey #5C5C66 and accent text tealStrong #0369A1 only (AA on white); the email button is tealStrong
  with white text.
- Email chrome is English (template bodies keep their locale); no i18n namespace.
