# Import centre (`src/modules/imports`)

Excel imports of **employers and contacts** (to Leads) and **requirements** (to Requirements) at `/admin/imports`.
The CV import stays on its own page (`/admin/cv-submissions/import`, `src/modules/operations/cv-import*.ts`); the
import centre links to it while `ops.cv_import` is on and the viewer has `candidates.manage`.

Switches: `admin.import_centre` (page, nav, routes); `imports.leads`, `imports.requirements` (each kind: tab, template,
check, run, errors download, history rows); `imports.undo` (Undo button and action). Settings (group "Import centre"):
`imports.max_rows` (rows per file), `imports.undo_hours` (undo window). Permissions: `leads.manage` for employers and
contacts, `requirements.manage` for requirements.

## Flow

1. Template: `GET /admin/imports/template?kind=leads|requirements` (header row, one example row that is never
   imported, "How to fill", dropdown lists of trades, countries, currencies).
2. Check: `POST /admin/imports/check` (multipart `file`, `kind`) → `ImportPreview`: rows Ready / Possible duplicates /
   Problems, each with the Excel row number and the reasons. Nothing is written.
3. Import: `POST /admin/imports/run` (`file`, `kind`, `fileHash`, `keepRows`) → `ImportResult`. Ready rows and the
   possible duplicates staff ticked are added in one transaction (advisory lock), with a `data_import_batches` row
   and one `data_import_rows` row per record; audit `import.run` (counts only).
4. Rows to fix: `POST /admin/imports/errors` (`file`, `kind`) → Excel of the problem rows with a Problem column.
5. History and undo: `/admin/imports` (history), `/admin/imports/[id]` (records added); `undoImportAction` removes the
   records nobody changed since the import (leads: status new, never edited, contacted, assigned, noted or linked;
   requirements: submitted, never edited, one unchanged line, nothing linked) and keeps the rest; audit
   `import.undone`.

The uploaded file is never stored: the browser keeps it and posts it again for the import and the rows-to-fix list.

## Rules

- Leads: type employer (default), partner, institution or other; source `import`; `sourceDetail` = file name;
  email lower-case, phone E.164 (the CV import's phone rule), country by name / code; `consentToContact` false;
  `organizationId` set when exactly one organisation of the matching type has the same name (no organisation is
  created). Possible duplicates: same phone, email, or company and contact name as an existing lead or an earlier row.
- Requirements: one requirement + one line per row; source `import`, status `submitted` (never approved or published,
  not sent to the approval inbox, no notifications), `kind` from the sheet or `bulk`, `consentToContact` false,
  `organizationId` when exactly one employer organisation has the company's name. Salary amounts stay in the
  currency typed next to them (a salary without a currency or period is a problem; nothing is converted or added).
  Possible duplicates: same company (or employer), title and country as a requirement that is not cancelled or
  closed from the last 365 days, or an earlier row.

## Public API

| File | Exports |
|---|---|
| `fields.ts` (client-safe) | paths, `IMPORT_KIND_*` maps, `importColumns(kind)`, `ImportPreview`, `ImportResult`, `ImportRowView` |
| `schemas.ts` (client-safe) | `importRequestSchema`, `importTemplateQuerySchema`, `importPageKindSchema`, `undoImportSchema` |
| `service.ts` | `previewImport`, `runImport`, `undoImport`, `importTemplate`, `importProblemsFile` |
| `queries.ts` | `permittedImportKinds`, `listImportBatches`, `getImportBatch`, `undoOpenUntil` |
| `actions.ts` | `undoImportAction` |
