"use client";

import { ArrowDown, ArrowUp, FileImage, SlidersHorizontal, Trash2 } from "lucide-react";

import { formatLabel } from "@/components/messages/labels";
import { Button } from "@/components/ui/button";
import type { ScanPage } from "@/modules/doc-scanner/render";
import type { ScannerLabels } from "@/modules/doc-scanner/types";

/** The pages in PDF order, each with a small picture and buttons to adjust, move and remove it. */
export function PageList({
  pages,
  labels,
  disabled,
  onEdit,
  onMove,
  onRemove,
}: {
  pages: ScanPage[];
  labels: ScannerLabels;
  disabled: boolean;
  onEdit: (id: string) => void;
  onMove: (id: string, by: -1 | 1) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="scanner-pages">
      {pages.map((page, index) => {
        const number = index + 1;
        return (
          <li key={page.id} className="flex flex-col gap-2 rounded-lg border border-border bg-white p-2">
            <div className="flex h-32 items-center justify-center overflow-hidden rounded bg-surface-subtle">
              {page.thumbUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- a picture made on this phone (blob: URL), never sent anywhere
                <img src={page.thumbUrl} alt={formatLabel(labels["pages.page"], { number })} className="max-h-full max-w-full object-contain" />
              ) : (
                <FileImage className="size-8 text-muted-foreground" aria-label={formatLabel(labels["pages.page"], { number })} />
              )}
            </div>
            <p className="text-center text-sm font-medium text-foreground" aria-hidden="true">
              {number}
            </p>
            <div className="flex flex-wrap justify-center gap-1">
              <Button type="button" variant="outline" size="icon-lg" disabled={disabled} onClick={() => onEdit(page.id)} aria-label={formatLabel(labels["pages.edit"], { number })}>
                <SlidersHorizontal aria-hidden="true" />
              </Button>
              <Button type="button" variant="outline" size="icon-lg" disabled={disabled || index === 0} onClick={() => onMove(page.id, -1)} aria-label={formatLabel(labels["pages.up"], { number })}>
                <ArrowUp aria-hidden="true" />
              </Button>
              <Button type="button" variant="outline" size="icon-lg" disabled={disabled || index === pages.length - 1} onClick={() => onMove(page.id, 1)} aria-label={formatLabel(labels["pages.down"], { number })}>
                <ArrowDown aria-hidden="true" />
              </Button>
              <Button type="button" variant="outline" size="icon-lg" disabled={disabled} onClick={() => onRemove(page.id)} aria-label={formatLabel(labels["pages.remove"], { number })}>
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
