"use client";

import { ScanLine } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { ScannerConfig } from "@/modules/doc-scanner/types";
import { cn } from "@/lib/utils";

import { ScannerDialog } from "./scanner-dialog";

/**
 * "Scan pages": opens the document scanner and hands the finished PDF (at most `maxBytes`) to the uploader. The
 * uploader keeps its own checks and endpoint; the scanner never uploads anything itself.
 */
export function ScanButton({
  config,
  maxBytes,
  disabled,
  onPdf,
  className,
}: {
  config: ScannerConfig;
  maxBytes: number;
  disabled?: boolean;
  onPdf: (file: File) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" className={cn("min-h-8", className)} disabled={disabled} aria-haspopup="dialog" onClick={() => setOpen(true)} data-testid="scan-pages">
        <ScanLine aria-hidden="true" />
        {config.labels.button}
      </Button>
      {open ? (
        <ScannerDialog
          config={config}
          maxBytes={maxBytes}
          onClose={() => setOpen(false)}
          onPdf={(file) => {
            setOpen(false);
            onPdf(file);
          }}
        />
      ) : null}
    </>
  );
}
