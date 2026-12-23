"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { ScannerConfig } from "@/modules/doc-scanner/types";

const ScannerContext = createContext<ScannerConfig | null>(null);

/** Makes the scanner (or null while it is switched off) available to the FileUpload fields below. */
export function ScannerProvider({ config, children }: { config: ScannerConfig | null; children: ReactNode }) {
  return <ScannerContext.Provider value={config}>{children}</ScannerContext.Provider>;
}

/** The scanner set by the nearest ScannerScope, or null (no scope, or switched off). */
export function useScannerConfig(): ScannerConfig | null {
  return useContext(ScannerContext);
}
