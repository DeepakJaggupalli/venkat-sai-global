"use client";

import { useMemo } from "react";

import type { FilePurpose } from "@/db/schema/_constants";
import { getClientFilePolicy } from "@/modules/files/policies";
import { acceptsPdf } from "@/modules/doc-scanner/types";

import { ScanButton } from "./scan-button";
import { useScannerConfig } from "./scanner-context";

/**
 * The Scan pages button inside `<FileUpload scan>`: nothing without a ScannerScope (or while switched off) or when
 * the purpose does not accept PDF. The PDF goes through FileUpload's own checks and upload.
 */
export function FileUploadScan({ purpose, disabled, onPdf }: { purpose: FilePurpose; disabled?: boolean; onPdf: (file: File) => void }) {
  const config = useScannerConfig();
  const policy = useMemo(() => getClientFilePolicy(purpose), [purpose]);
  if (!config || !acceptsPdf(policy.accept)) return null;
  return <ScanButton config={config} maxBytes={policy.maxBytes} disabled={disabled} onPdf={onPdf} />;
}
