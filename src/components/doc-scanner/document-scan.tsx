"use client";

import { FileCheck2 } from "lucide-react";
import { useState } from "react";

import { formatLabel } from "@/components/messages/labels";
import { formatFileSize } from "@/lib/format";
import type { ScannerConfig } from "@/modules/doc-scanner/types";

import { ScanButton } from "./scan-button";

/**
 * The Scan pages button inside DocumentUploader, plus the name of the scanned PDF while it is the chosen file (the
 * native file input cannot show a file made on the page). The worker still presses the uploader's own button.
 */
export function DocumentScan({
  config,
  maxBytes,
  disabled,
  current,
  onPdf,
}: {
  config: ScannerConfig;
  maxBytes: number;
  disabled?: boolean;
  /** The uploader's chosen file, to know whether the scanned PDF is still the one that will be sent. */
  current: File | null;
  onPdf: (file: File) => void;
}) {
  const [made, setMade] = useState<File | null>(null);
  return (
    <div className="space-y-2">
      <ScanButton
        config={config}
        maxBytes={maxBytes}
        disabled={disabled}
        className="min-h-12 w-full text-base sm:w-auto"
        onPdf={(file) => {
          setMade(file);
          onPdf(file);
        }}
      />
      <div role="status" aria-live="polite">
        {made && made === current ? (
          <p className="flex items-start gap-2 rounded-lg border border-success/40 bg-success-soft p-3 text-sm text-foreground" data-testid="scanned-file">
            <FileCheck2 className="mt-0.5 size-4 shrink-0 text-success-strong" aria-hidden="true" />
            <span className="min-w-0 break-words">{formatLabel(config.labels.chosen, { file: made.name, size: formatFileSize(made.size) })}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
