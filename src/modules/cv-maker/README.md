# Free CV maker (`src/modules/cv-maker`)

A free CV maker for workers: a short form makes a one-to-two page PDF CV in the office layout for Gulf employers.
Public at `/tools/cv-maker` (no account, English / Hindi / Telugu with `?lang=`) and in the People Portal at
`/talent/cv-maker` (filled from the worker's profile, never the passport number). The PDF is always English.

Nothing is stored while a worker only downloads: the details and photo live in the request. A CV is kept only when
the worker:

- **sends it to the office** (public, consent tick): `submitCvSubmission` of the operations module (honeypot, consent,
  rate limits, files, the existing `cv.received` alert); it arrives in Applicants and CVs as a new CV in "Received",
  source page `/tools/cv-maker`, with the PDF attached; or
- **makes it the profile CV** (People Portal, after a confirm dialog): stored as purpose `resume` owned by the worker
  and set with `setCandidateResume` (employers' access to the old file ends).

The paid "Prepare my resume" service (`/resume-service`) is separate and unchanged; the CV maker reuses its
renderer (`renderResumePdf`) and form schema (`resumeDetailsSchema`), never copies them.

| File | Public API |
|---|---|
| `schemas.ts` (client-safe) | `cvMakerDetailsSchema`, `cvMakerSendSchema`, `cvFormToDetailsInput`, `cvRowIndexMap`, `toInputPath`, `cvFileName`, `emptyCvFormValues`, form field lists |
| `types.ts` | `CvMakerLabels`, `CvMakerOption` |
| `i18n.ts` | `getCvMakerT(lang?)` (worker-cv-maker namespace, Website text overrides), `cvMakerLabels(t)`, `cvErrorsFromZod`, `cvErrorsFromSend` |
| `prefill.ts` | `cvFormFromProfile(detail)` |
| `photo.ts` | `photoFromUpload(entry)`, `photoFromProfile(fileId)` (in memory, same conversion as the resume service) |
| `pdf.ts` | `makeCvPdf(details, photoJpeg)` (adds `cv_maker.footer_text` on the last page) |
| `service.ts` | `readCvDetails`, `readCvSendFields`, `sendCvToOffice`, `saveCvToProfile` |
| `http.ts` | route helpers: `cvPdfResponse`, `cvFormResponse`, `cvNotFound`, `declaredTooLarge` |

Switches: `site.cv_maker` (public page, its /pdf and /send routes, tools card, sitemap), `site.cv_maker_send` (send
panel and route), `talent.cv_maker` (portal page, menu link, link on the resume page), `talent.cv_maker_profile_save`
("Use as my profile CV"), `cv_maker.photo` (photo box and photo on the CV). Settings (group "CV maker"):
`cv_maker.pdf_per_hour` (PDFs per network or worker per hour), `cv_maker.footer_text`.
