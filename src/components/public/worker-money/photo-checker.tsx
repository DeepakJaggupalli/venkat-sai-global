"use client";

import { AlertTriangle, CheckCircle2, ImageUp, Lock, XCircle } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { formatLabel } from "@/components/messages/labels";
import { AnswerChoice } from "@/components/public/offer-check/answer-choice";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { acceptFor, checkPhotoFile, formatFileSize, limitsFor, PHOTO_CHECK_MODES, type PhotoCheckMode, type PhotoCheckStatus, type PhotoFileFacts, type PhotoLimits } from "@/modules/worker-money/photo-rules";
import type { PhotoCheckerLabels } from "@/modules/worker-money/types";

const STATUS_STYLE: Record<PhotoCheckStatus, { icon: typeof CheckCircle2; tone: string }> = {
  ok: { icon: CheckCircle2, tone: "text-success-strong" },
  warn: { icon: AlertTriangle, tone: "text-warning-strong" },
  problem: { icon: XCircle, tone: "text-danger-strong" },
};

type Chosen = PhotoFileFacts & { name: string };

/** Width and height of a JPEG or PNG as the browser shows it (EXIF rotation applied); null when it cannot be opened. */
async function readPixels(file: File, url: string): Promise<{ width: number; height: number } | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      const size = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return size;
    } catch {
      // Fall back to an <img> decode below (older browsers, unusual colour profiles).
    }
  }
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
    return { width: img.naturalWidth, height: img.naturalHeight };
  } catch {
    return null;
  }
}

/**
 * Passport photo / document scan checker. The chosen file is read in the browser only (createImageBitmap, a blob:
 * preview that is released when the file changes or the page closes): nothing is uploaded, stored or sent. Limits are
 * the office's own guidance from the photo_check.* settings; the scan mode is offered only while its switch is on.
 */
export function PhotoChecker({ limits, scansOn, labels, intlLocale }: { limits: PhotoLimits; scansOn: boolean; labels: PhotoCheckerLabels; intlLocale: string }) {
  const id = useId();
  const [mode, setMode] = useState<PhotoCheckMode>("photo");
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const previewUrl = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const request = useRef(0);

  useEffect(
    () => () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );

  const release = () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    setPreview(null);
  };

  const clear = () => {
    request.current += 1;
    release();
    setChosen(null);
    setReading(false);
    if (fileInput.current) fileInput.current.value = "";
  };

  const choose = async (file: File | undefined) => {
    const ticket = ++request.current;
    release();
    if (!file) {
      setChosen(null);
      setReading(false);
      return;
    }
    const isImage = file.type === "image/jpeg" || file.type === "image/png";
    let pixels: { width: number; height: number } | null = null;
    if (isImage) {
      setReading(true);
      const url = URL.createObjectURL(file);
      pixels = await readPixels(file, url);
      if (ticket !== request.current) {
        URL.revokeObjectURL(url);
        return;
      }
      if (pixels) {
        previewUrl.current = url;
        setPreview(url);
      } else {
        URL.revokeObjectURL(url);
      }
    }
    setReading(false);
    setChosen({ name: file.name, type: file.type, sizeBytes: file.size, width: pixels?.width ?? null, height: pixels?.height ?? null, unreadable: isImage && !pixels });
  };

  const activeMode: PhotoCheckMode = scansOn ? mode : "photo";
  const { minPx, maxKb } = limitsFor(activeMode, limits);
  const result = chosen ? checkPhotoFile(activeMode, chosen, limits) : null;
  const vars = { min: minPx, max: formatFileSize(maxKb * 1024, intlLocale) };
  const OverallIcon = result ? STATUS_STYLE[result.overall].icon : null;

  return (
    <div className="space-y-6 rounded-3xl border border-border bg-white p-5 sm:p-8" data-testid="photo-checker">
      {scansOn ? (
        <AnswerChoice
          name="mode"
          legend={labels.modeLegend}
          hint={formatLabel(labels.modeHints[activeMode], vars)}
          options={PHOTO_CHECK_MODES.map((m) => ({ value: m, label: labels.modes[m] }))}
          value={activeMode}
          onChange={setMode}
          testId="photo-mode"
        />
      ) : (
        <p className="text-sm text-muted-foreground">{formatLabel(labels.modeHints.photo, vars)}</p>
      )}

      <div className="space-y-2">
        <input
          ref={fileInput}
          id={`${id}-file`}
          type="file"
          accept={acceptFor(activeMode)}
          className="peer sr-only"
          aria-describedby={`${id}-file-hint`}
          onChange={(e) => void choose(e.target.files?.[0])}
          data-testid="photo-file"
        />
        <label
          htmlFor={`${id}-file`}
          className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full bg-foreground px-5 text-base font-semibold text-white transition-colors hover:bg-foreground/90 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
        >
          <ImageUp aria-hidden="true" className="size-5" />
          {labels.choose}
        </label>
        <p id={`${id}-file-hint`} className="text-sm text-muted-foreground">
          {labels.chooseHint[activeMode]}
        </p>
        <p className="flex items-start gap-2 text-sm font-medium text-foreground">
          <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-teal-strong" />
          {labels.nothingUploaded}
        </p>
      </div>

      <div aria-live="polite" data-testid="photo-result">
        {reading ? (
          <p className="text-sm text-muted-foreground">{labels.reading}</p>
        ) : result && chosen && OverallIcon ? (
          <div className="space-y-4 rounded-xl bg-surface-subtle p-4 sm:p-5">
            <h2 className="font-heading text-lg font-semibold text-foreground">{labels.resultTitle}</h2>
            <p className={cn("flex items-start gap-2 font-semibold", STATUS_STYLE[result.overall].tone)} data-testid="photo-overall">
              <OverallIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              {labels.overall[result.overall]}
            </p>
            <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- local preview (blob:), never uploaded
                <img src={preview} alt={labels.previewAlt} className="max-h-56 w-auto max-w-full rounded-lg border border-border bg-white object-contain" />
              ) : null}
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] content-start gap-x-4 gap-y-1 text-sm" aria-label={labels.fileFacts}>
                <dt className="text-muted-foreground">{labels.fileType}</dt>
                <dd className="break-all text-foreground">{chosen.type || chosen.name}</dd>
                <dt className="text-muted-foreground">{labels.fileSize}</dt>
                <dd className="text-foreground">{formatFileSize(chosen.sizeBytes, intlLocale)}</dd>
                {chosen.width !== null && chosen.height !== null ? (
                  <>
                    <dt className="text-muted-foreground">{labels.dimensions}</dt>
                    <dd className="text-foreground">{formatLabel(labels.pixels, { width: chosen.width, height: chosen.height })}</dd>
                  </>
                ) : null}
              </dl>
            </div>
            <ul className="space-y-2">
              {result.checks.map((check) => {
                const { icon: Icon, tone } = STATUS_STYLE[check.status];
                return (
                  <li key={check.key} className="flex items-start gap-3 rounded-lg bg-white p-3 text-sm" data-testid={`photo-check-${check.key}`}>
                    <Icon aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0", tone)} />
                    <span>
                      <span className="font-semibold text-foreground">
                        {labels.checkNames[check.key]}: <span className={tone}>{labels.status[check.status]}</span>
                      </span>
                      <span className="block text-muted-foreground">{formatLabel(labels.reasons[check.reason], vars)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <Button type="button" variant="outline" onClick={clear} data-print="hide">
              {labels.clear}
            </Button>
          </div>
        ) : (
          <p className="rounded-xl bg-surface-subtle p-4 text-sm text-muted-foreground">{labels.empty}</p>
        )}
      </div>
    </div>
  );
}
