"use client";

import { FileDown, Loader2, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { formatLabel } from "@/components/messages/labels";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { makeScanPdf, preloadPdfLib, ScanTooLargeError } from "@/modules/doc-scanner/pdf";
import { loadPhoto, NotAnImageError, renderPageBlob, type ScanPage } from "@/modules/doc-scanner/render";
import type { ScannerConfig } from "@/modules/doc-scanner/types";
import { FULL_QUAD, NO_ADJUSTMENTS } from "@/modules/doc-scanner/warp";

import { AddPhoto } from "./add-photo";
import { PageEditor, type PageUpdate } from "./page-editor";
import { PageList } from "./page-list";

const MB = 1024 * 1024;
/** The kept photo is a little larger than the page so a cropped part stays sharp. */
const PHOTO_MARGIN = 1.25;

let pageSeq = 0;
const nextPageId = () => `scan-${Date.now().toString(36)}-${(pageSeq++).toString(36)}`;
/** Lets the browser paint the progress text between heavy steps. */
const nextFrame = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0));

/**
 * The scanner: add pages (camera or photo), straighten and adjust each one, order them, then make one PDF under
 * `maxBytes` and hand it to the uploader. Everything happens on the phone; closing the dialog throws the pages away.
 */
export function ScannerDialog({ config, maxBytes, onClose, onPdf }: { config: ScannerConfig; maxBytes: number; onClose: () => void; onPdf: (file: File) => void }) {
  const { labels, maxPages, pageLongSide } = config;
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [making, setMaking] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const thumbUrls = useRef(new Set<string>());
  const maxMb = Math.floor(maxBytes / MB);

  // Start loading the PDF maker now, and release the page pictures when the scanner closes.
  useEffect(() => {
    preloadPdfLib();
    const urls = thumbUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const keepUrl = (url: string | null) => {
    if (url) thumbUrls.current.add(url);
    return url;
  };
  const releaseUrl = (url: string | null) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    thumbUrls.current.delete(url);
  };

  const addFiles = async (files: File[]) => {
    setError(null);
    const room = maxPages - pages.length;
    if (files.length > room) setError(formatLabel(labels["errors.tooMany"], { max: maxPages }));
    if (room <= 0) return;
    setLoading(true);
    const added: ScanPage[] = [];
    try {
      for (const file of files.slice(0, room)) {
        const photo = await loadPhoto(file, Math.round(pageLongSide * PHOTO_MARGIN));
        added.push({ id: nextPageId(), photo, corners: FULL_QUAD, turns: 0, adjust: NO_ADJUSTMENTS, thumbUrl: keepUrl(URL.createObjectURL(photo.blob)) });
      }
    } catch (failure) {
      setError(failure instanceof NotAnImageError ? labels["errors.notImage"] : labels["errors.failed"]);
    } finally {
      setLoading(false);
    }
    if (!added.length) return;
    setPages((prev) => [...prev, ...added]);
    setStatus(formatLabel(labels["pages.added"], { count: pages.length + added.length, max: maxPages }));
    setEditing(added[0]!.id);
  };

  const savePage = (id: string, update: PageUpdate) => {
    keepUrl(update.thumbUrl);
    const old = pages.find((p) => p.id === id)?.thumbUrl ?? null;
    if (old !== update.thumbUrl) releaseUrl(old);
    setPages((prev) => prev.map((p) => (p.id === id ? { ...p, ...update } : p)));
    setEditing(null);
  };

  const move = (id: string, by: -1 | 1) =>
    setPages((prev) => {
      const from = prev.findIndex((p) => p.id === id);
      const to = from + by;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[from], next[to]] = [next[to]!, next[from]!];
      return next;
    });

  const remove = (id: string) => {
    const page = pages.find((p) => p.id === id);
    releaseUrl(page?.thumbUrl ?? null);
    setPages((prev) => prev.filter((p) => p.id !== id));
    setStatus(formatLabel(labels["pages.removed"], { count: pages.length - 1, max: maxPages }));
    setError(null);
  };

  const make = async () => {
    if (!pages.length || making) return;
    setMaking(true);
    setError(null);
    try {
      const finished: Blob[] = [];
      for (let i = 0; i < pages.length; i++) {
        setStatus(formatLabel(labels["make.page"], { number: i + 1, total: pages.length }));
        await nextFrame();
        const blob = await renderPageBlob(pages[i]!, pageLongSide);
        if (!blob) throw new Error("page");
        finished.push(blob);
      }
      const file = await makeScanPdf(finished, {
        maxBytes,
        onProgress: (progress) => {
          if (progress.phase === "smaller") setStatus(formatLabel(labels["make.smaller"], { mb: maxMb }));
        },
      });
      setStatus("");
      onPdf(file);
    } catch (failure) {
      setStatus("");
      setError(failure instanceof ScanTooLargeError ? formatLabel(labels["errors.tooLarge"], { mb: maxMb }) : labels["errors.failed"]);
    } finally {
      setMaking(false);
    }
  };

  const editingPage = editing ? pages.find((p) => p.id === editing) : undefined;
  const editingNumber = editingPage ? pages.indexOf(editingPage) + 1 : 0;
  /** A stray tap beside the dialog must not throw the scanned pages away; Close and Escape still close it. */
  const keepOnOutsideTap = (event: Event) => {
    if (pages.length || loading) event.preventDefault();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !making && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl"
        onInteractOutside={keepOnOutsideTap}
        data-testid="scanner-dialog"
      >
        <DialogHeader>
          <DialogTitle className="font-heading text-lg">{labels.title}</DialogTitle>
          <DialogDescription className="text-sm">{labels.intro}</DialogDescription>
        </DialogHeader>
        <p className="flex items-start gap-2 rounded-lg bg-success-soft p-3 text-sm text-success-strong">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {labels.privacy}
        </p>

        {editingPage ? (
          <PageEditor key={editingPage.id} page={editingPage} number={editingNumber} labels={labels} onSave={(update) => savePage(editingPage.id, update)} onBack={() => setEditing(null)} />
        ) : (
          <div className="space-y-4">
            <h3 className="font-heading text-base font-semibold text-foreground">{formatLabel(labels["pages.title"], { count: pages.length, max: maxPages })}</h3>
            {pages.length ? <PageList pages={pages} labels={labels} disabled={making || loading} onEdit={setEditing} onMove={move} onRemove={remove} /> : null}
            {pages.length < maxPages ? <AddPhoto labels={labels} loading={loading} disabled={making} onFiles={addFiles} /> : null}
          </div>
        )}

        {error ? (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-danger-soft p-3 text-sm text-danger-strong">
            {error}
          </p>
        ) : null}
        <p role="status" aria-live="polite" className={status && making ? "flex items-center gap-2 text-sm text-foreground" : "sr-only"}>
          {making ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {status}
        </p>

        {editingPage ? null : (
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-11" disabled={making} onClick={onClose}>
              {labels.close}
            </Button>
            <Button type="button" className="min-h-11" disabled={!pages.length || making || loading} onClick={make} data-testid="scanner-make-pdf">
              {making ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <FileDown aria-hidden="true" />}
              {labels["make.button"]}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
