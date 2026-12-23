"use client";

import { Camera, ImagePlus, Loader2 } from "lucide-react";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import type { ScannerLabels } from "@/modules/doc-scanner/types";

/**
 * "Take a photo" (opens the back camera on phones) and "Choose a photo" (gallery or files, several at once).
 * The photos are read on the phone only; nothing is sent until the worker uploads the finished PDF.
 */
export function AddPhoto({ labels, loading, disabled, onFiles }: { labels: ScannerLabels; loading: boolean; disabled: boolean; onFiles: (files: File[]) => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const pick = (input: HTMLInputElement) => {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length) onFiles(files);
  };
  return (
    <div className="space-y-2 rounded-lg border border-dashed border-border bg-surface-subtle p-4">
      <p className="font-medium text-foreground">{labels["add.title"]}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" className="min-h-12" disabled={disabled || loading} onClick={() => camera.current?.click()} data-testid="scanner-camera">
          {loading ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Camera aria-hidden="true" />}
          {labels["add.camera"]}
        </Button>
        <Button type="button" variant="outline" className="min-h-12" disabled={disabled || loading} onClick={() => gallery.current?.click()} data-testid="scanner-choose">
          <ImagePlus aria-hidden="true" />
          {labels["add.choose"]}
        </Button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => pick(e.currentTarget)} />
      <input ref={gallery} type="file" accept="image/*" multiple className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => pick(e.currentTarget)} />
      <p className="text-sm text-muted-foreground">{labels["add.tips"]}</p>
      <p className="text-xs text-muted-foreground">{labels["add.cameraHelp"]}</p>
    </div>
  );
}
