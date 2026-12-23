# Document scanner for workers (`src/modules/doc-scanner`)

Next to the worker document uploads, **Scan pages** opens a scanner: take a photo with the phone camera or choose
photos, move the four corners to the page edges (straighten and crop), turn, brighten, add contrast or black and
white, add more pages and order them, then make ONE PDF under the upload size limit. The PDF is handed to the
existing uploader as the chosen file; the scanner never uploads anything itself and never changes endpoints, file
policies or size checks.

Everything runs in the browser: canvas for the pictures, `pdf-lib` (already a dependency, loaded with a dynamic
`import()` when the scanner opens) for the PDF. No outside service, no AI, no network call while scanning, no
analytics of images. The photos stay on the phone until the worker uploads the PDF (DPDP: nothing is stored or sent
before that; closing the scanner throws the pages away and releases the object URLs). The dialog code is part of the
uploader's bundle, so on a page saved for offline use only pdf-lib is fetched, at the moment the scanner opens.

## Switches and settings (Command Centre → Settings → Modules / Document scanner)

| Key | Parents | Off |
|---|---|---|
| `files.doc_scanner` | | No Scan button anywhere |
| `talent.doc_scanner` | files.doc_scanner, portal.talent | No Scan button in the People Portal (travel documents, document requests, profile papers) |
| `site.doc_scanner` | files.doc_scanner | No Scan button on /documents/<link> and /send-cv/documents |

Settings: `scanner.max_pages` (10, 1..20), `scanner.page_long_side` (1600 px, 1000..2400). Off = every uploader
renders exactly as before (the config is null and nothing is drawn).

## Where it is offered

- `DocumentUploader` (`scanner` prop): /talent/travel (CV upload card), /talent/document-requests,
  /documents/<signed link>, /send-cv/documents. Shown only when `accept` allows PDF. The worker still presses Upload;
  the scanned file name is shown because the native file input cannot hold it.
- `FileUpload` (`scan` prop, needs a `ScannerScope` above): People Portal profile papers (education supporting
  document, experience evidence, certificate or licence copy, other documents). Shown only when the purpose's
  client policy accepts PDF; the PDF goes through FileUpload's own pre-check and upload.

## Public API

| File | Exports |
|---|---|
| `types.ts` (client-safe) | `SCANNER_LABEL_KEYS`, `ScannerLabels`, `ScannerConfig` ({ labels, maxPages, pageLongSide }), `acceptsPdf(accept)` |
| `config.ts` (server-only) | `scannerFor(area: "talent" \| "site", locale?)` → `ScannerConfig \| null` (switches with parents, clamped settings, worker-scanner words, English when no locale), `scannerLabels(locale)`, `ScannerArea` |
| `warp.ts` (pure) | `Point`, `Quad`, `Pixels`, `Adjustments`, `FULL_QUAD`, `NO_ADJUSTMENTS`, `clampPoint`, `scaleQuad`, `turnQuad`, `quadSize`, `targetSize`, `rectToQuad` (homography), `warpQuad` (inverse mapping, bilinear), `adjustPixels` (brightness, contrast, grey) |
| `render.ts` (browser) | `ScanPhoto`, `ScanPage`, `NotAnImageError`, `loadPhoto(file, longSide)` (EXIF orientation, JPEG copy), `photoPixels`, `renderPage`, `renderPageBlob`, `canvasToBlob`, `drawOnCanvas`, `fitLongSide` |
| `pdf.ts` (browser) | `makeScanPdf(pages, { maxBytes, onProgress })` (JPEG quality 0.85 → 0.5, then 0.85× smaller, up to 6 rounds; A4-fit pages; bytes ≤ maxBytes − 64 KB; throws `ScanTooLargeError`), `preloadPdfLib()`, `scanFileName()` (`scan-YYYYMMDD-HHmm.pdf`) |

Components (`src/components/doc-scanner`): `ScanButton`, `ScannerDialog`, `PageEditor`, `CornerHandles`,
`PageList`, `AddPhoto`, `DocumentScan` (DocumentUploader hook), `FileUploadScan` (FileUpload hook), `ScannerScope`
(server) and `ScannerProvider` / `useScannerConfig` (client context).

Accessibility: Radix dialog (focus trap, Escape), every control labelled; corner handles are focusable and move with
the arrow keys (1%, Shift 5%) and announce their position; progress and page changes in a status region; errors in
an alert; spinners stop with reduced motion.

## i18n

Namespace `worker-scanner` (en, hi, te), resolved on the server into `ScannerConfig.labels`, so the scanner needs no
client i18n provider. Odia and Arabic visitors of the public pages see English. **The Hindi and Telugu texts need a
native-speaker review.**
