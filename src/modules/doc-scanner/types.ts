/**
 * Client-safe types of the document scanner. The server builds a ScannerConfig (switches, settings and the
 * worker-scanner words in the page language) and passes it to the browser, so the scanner needs no client i18n
 * provider and works the same on the People Portal, the private upload links and the Send your CV pages.
 */

/** Every worker-scanner key the dialog shows (flat keys of src/i18n/messages/<locale>/worker-scanner.json). */
export const SCANNER_LABEL_KEYS = [
  "button",
  "title",
  "intro",
  "privacy",
  "close",
  "add.title",
  "add.camera",
  "add.choose",
  "add.tips",
  "add.cameraHelp",
  "add.loading",
  "adjust.title",
  "adjust.help",
  "adjust.preview",
  "adjust.rotate",
  "adjust.brightness",
  "adjust.contrast",
  "adjust.bw",
  "adjust.reset",
  "adjust.save",
  "adjust.back",
  "corner.tl",
  "corner.tr",
  "corner.br",
  "corner.bl",
  "corner.position",
  "pages.title",
  "pages.page",
  "pages.edit",
  "pages.up",
  "pages.down",
  "pages.remove",
  "pages.added",
  "pages.removed",
  "make.button",
  "make.page",
  "make.smaller",
  "chosen",
  "errors.notImage",
  "errors.tooMany",
  "errors.tooLarge",
  "errors.failed",
] as const;

export type ScannerLabelKey = (typeof SCANNER_LABEL_KEYS)[number];
export type ScannerLabels = Record<ScannerLabelKey, string>;

export type ScannerConfig = {
  labels: ScannerLabels;
  /** Most pages in one PDF (setting scanner.max_pages). */
  maxPages: number;
  /** Longest side of each page in pixels before the PDF is made (setting scanner.page_long_side). */
  pageLongSide: number;
};

/** True when an `accept` attribute value allows PDF files (the scanner only ever hands over a PDF). */
export function acceptsPdf(accept: string | null | undefined): boolean {
  if (!accept) return false;
  return accept
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .some((part) => part === "application/pdf" || part === ".pdf");
}
