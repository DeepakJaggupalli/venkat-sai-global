"use client";

import { ArrowLeft, Check, Loader2, RotateCw, Undo2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { formatLabel } from "@/components/messages/labels";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { ScannerLabels } from "@/modules/doc-scanner/types";
import { canvasToBlob, photoPixels, renderPage, type ScanPage } from "@/modules/doc-scanner/render";
import { FULL_QUAD, NO_ADJUSTMENTS, type Adjustments, type Quad } from "@/modules/doc-scanner/warp";

import { CornerHandles } from "./corner-handles";

/** The editor works on a small copy of the photo; the PDF is made later from the full photo. */
const EDITOR_LONG_SIDE = 900;
const PREVIEW_LONG_SIDE = 360;
const THUMB_LONG_SIDE = 200;

export type PageUpdate = Pick<ScanPage, "corners" | "turns" | "adjust" | "thumbUrl">;

const RANGE = "h-10 w-full cursor-pointer accent-teal disabled:cursor-not-allowed";

/** Straighten (four corners), turn, brighten and black and white for one page, with a live picture of the result. */
export function PageEditor({ page, number, labels, onSave, onBack }: { page: ScanPage; number: number; labels: ScannerLabels; onSave: (update: PageUpdate) => void; onBack: () => void }) {
  const id = useId();
  const photoCanvas = useRef<HTMLCanvasElement>(null);
  const previewCanvas = useRef<HTMLCanvasElement>(null);
  const [pixels, setPixels] = useState<ImageData | null>(null);
  const [corners, setCorners] = useState<Quad>(page.corners);
  const [turns, setTurns] = useState(page.turns);
  const [adjust, setAdjust] = useState<Adjustments>(page.adjust);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    photoPixels(page.photo, EDITOR_LONG_SIDE).then(
      (data) => {
        if (live) setPixels(data);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [page.photo]);

  useEffect(() => {
    const canvas = photoCanvas.current;
    if (!pixels || !canvas) return;
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    canvas.getContext("2d")?.putImageData(pixels, 0, 0);
  }, [pixels]);

  // Redraw the small result shortly after the last change, so dragging a corner stays smooth on slow phones.
  useEffect(() => {
    if (!pixels) return;
    const timer = window.setTimeout(() => {
      const result = renderPage(pixels, { corners, turns, adjust }, PREVIEW_LONG_SIDE);
      const canvas = previewCanvas.current;
      if (!result || !canvas) return;
      canvas.width = result.width;
      canvas.height = result.height;
      canvas.getContext("2d")?.drawImage(result, 0, 0);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [pixels, corners, turns, adjust]);

  const save = async () => {
    if (!pixels) return;
    setSaving(true);
    let thumbUrl: string | null = null;
    try {
      const thumb = renderPage(pixels, { corners, turns, adjust }, THUMB_LONG_SIDE);
      if (thumb) thumbUrl = URL.createObjectURL(await canvasToBlob(thumb, "image/jpeg", 0.8));
    } catch {
      // The small picture is only for the page list; the page itself is still saved.
    }
    onSave({ corners, turns, adjust, thumbUrl });
  };

  const reset = () => {
    setCorners(FULL_QUAD);
    setTurns(0);
    setAdjust(NO_ADJUSTMENTS);
  };

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-4" data-testid="scanner-editor">
      <h3 id={`${id}-title`} className="font-heading text-base font-semibold text-foreground">
        {formatLabel(labels["adjust.title"], { number })}
      </h3>
      <p id={`${id}-help`} className="text-sm text-muted-foreground">
        {labels["adjust.help"]}
      </p>
      <div className="rounded-lg bg-surface-subtle p-4">
        {pixels ? (
          <div className="relative mx-auto w-fit">
            <canvas ref={photoCanvas} className="block h-auto max-h-[50vh] w-auto max-w-full" aria-hidden="true" />
            <CornerHandles
              width={pixels.width}
              height={pixels.height}
              corners={corners}
              labels={labels}
              describedBy={`${id}-help`}
              onChange={(index, point) => setCorners((prev) => prev.map((p, i) => (i === index ? point : p)) as Quad)}
            />
          </div>
        ) : failed ? (
          <p role="alert" className="py-10 text-center text-sm text-danger-strong">
            {labels["errors.notImage"]}
          </p>
        ) : (
          <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            {labels["add.loading"]}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <div className="space-y-3">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setTurns((t) => (t + 1) % 4)} disabled={!pixels}>
            <RotateCw aria-hidden="true" />
            {labels["adjust.rotate"]}
          </Button>
          <div className="space-y-1">
            <Label htmlFor={`${id}-brightness`}>{labels["adjust.brightness"]}</Label>
            <input id={`${id}-brightness`} type="range" min={-60} max={60} step={5} value={adjust.brightness} disabled={!pixels} className={RANGE} onChange={(e) => setAdjust((a) => ({ ...a, brightness: Number(e.target.value) }))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-contrast`}>{labels["adjust.contrast"]}</Label>
            <input id={`${id}-contrast`} type="range" min={-50} max={80} step={5} value={adjust.contrast} disabled={!pixels} className={RANGE} onChange={(e) => setAdjust((a) => ({ ...a, contrast: Number(e.target.value) }))} />
          </div>
          <div className="flex min-h-11 items-center gap-3">
            <Switch id={`${id}-bw`} checked={adjust.grayscale} disabled={!pixels} onCheckedChange={(grayscale) => setAdjust((a) => ({ ...a, grayscale }))} />
            <Label htmlFor={`${id}-bw`}>{labels["adjust.bw"]}</Label>
          </div>
        </div>
        <figure className="space-y-1">
          <canvas ref={previewCanvas} width={1} height={1} className="mx-auto block h-auto max-h-56 w-auto max-w-full rounded border border-border bg-white" aria-hidden="true" />
          <figcaption className="text-center text-xs text-muted-foreground">{labels["adjust.preview"]}</figcaption>
        </figure>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="button" variant="outline" className="min-h-11" onClick={onBack} disabled={saving} data-testid="scanner-back">
            <ArrowLeft aria-hidden="true" />
            {labels["adjust.back"]}
          </Button>
          <Button type="button" variant="ghost" className="min-h-11" onClick={reset} disabled={!pixels || saving}>
            <Undo2 aria-hidden="true" />
            {labels["adjust.reset"]}
          </Button>
        </div>
        <Button type="button" className="min-h-11" onClick={save} disabled={!pixels || saving} data-testid="scanner-save-page">
          {saving ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Check aria-hidden="true" />}
          {labels["adjust.save"]}
        </Button>
      </div>
    </section>
  );
}
