import type { ReactNode } from "react";

import { getLocale } from "@/i18n/server";
import { scannerFor, type ScannerArea } from "@/modules/doc-scanner/config";

import { ScannerProvider } from "./scanner-context";

/**
 * Server wrapper: offers the document scanner to every `<FileUpload scan>` inside it, in the visitor's language.
 * While files.doc_scanner or the area's switch is off the config is null and the uploads render as before.
 */
export async function ScannerScope({ area, children }: { area: ScannerArea; children: ReactNode }) {
  const config = await scannerFor(area, await getLocale());
  return <ScannerProvider config={config}>{children}</ScannerProvider>;
}
