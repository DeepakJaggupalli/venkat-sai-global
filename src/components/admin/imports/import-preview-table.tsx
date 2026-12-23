"use client";

import { AlertCircle, CheckCircle2, Copy } from "lucide-react";

import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { IMPORT_STATUS_LABELS, type ImportRowStatus, type ImportRowView } from "@/modules/imports/fields";

const STATUS_STYLE: Record<ImportRowStatus, { icon: typeof CheckCircle2; className: string }> = {
  ready: { icon: CheckCircle2, className: "text-success-strong" },
  duplicate: { icon: Copy, className: "text-warning-strong" },
  problem: { icon: AlertCircle, className: "text-danger-strong" },
};

/**
 * One group of checked rows as a real table (header cells, caption). Status is text with an icon, never colour only.
 * Possible duplicates get a labelled "Add anyway" checkbox per row (`keep` / `onKeepChange`).
 */
export function ImportPreviewTable({
  caption,
  rows,
  total,
  firstColumn,
  keep,
  onKeepChange,
  disabled,
}: {
  caption: string;
  rows: readonly ImportRowView[];
  /** All rows of this group (the list may be capped). */
  total: number;
  /** "Company and contact" or "Company and role". */
  firstColumn: string;
  /** Row numbers ticked to add anyway (possible duplicates only). */
  keep?: ReadonlySet<number>;
  onKeepChange?: (row: number, checked: boolean) => void;
  disabled?: boolean;
}) {
  const selectable = Boolean(keep && onKeepChange);
  if (!rows.length) return <p className="py-4 text-sm text-muted-foreground">No rows in this group.</p>;
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableCaption className="sr-only">{caption}</TableCaption>
          <TableHeader>
            <TableRow>
              {selectable ? <TableHead scope="col">Add anyway</TableHead> : null}
              <TableHead scope="col">Row</TableHead>
              <TableHead scope="col">{firstColumn}</TableHead>
              <TableHead scope="col">Details</TableHead>
              <TableHead scope="col">Status</TableHead>
              <TableHead scope="col">Why</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const style = STATUS_STYLE[r.status];
              const Icon = style.icon;
              const checkboxId = `import-keep-${r.row}`;
              return (
                <TableRow key={r.row} data-state={keep?.has(r.row) ? "selected" : undefined}>
                  {selectable ? (
                    <TableCell className="align-top">
                      <input
                        id={checkboxId}
                        type="checkbox"
                        checked={keep!.has(r.row)}
                        disabled={disabled}
                        onChange={(e) => onKeepChange!(r.row, e.target.checked)}
                        className="mt-0.5 size-5 accent-[var(--foreground)]"
                      />
                      <label htmlFor={checkboxId} className="sr-only">
                        Add row {r.row} ({r.title}) anyway
                      </label>
                    </TableCell>
                  ) : null}
                  <TableCell className="align-top tabular-nums">{r.row}</TableCell>
                  <TableCell className="max-w-64 align-top whitespace-normal">
                    <span className="block font-medium break-words text-foreground">{r.title}</span>
                    <span className="block break-words text-muted-foreground">{r.subtitle}</span>
                  </TableCell>
                  <TableCell className="max-w-72 align-top text-sm whitespace-normal break-words text-muted-foreground">{r.details.length ? r.details.join(" · ") : "None"}</TableCell>
                  <TableCell className="align-top">
                    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${style.className}`}>
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      {IMPORT_STATUS_LABELS[r.status]}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-96 align-top text-sm whitespace-normal">
                    {r.reasons.length || r.notes.length ? (
                      <ul className="list-disc space-y-0.5 pl-4">
                        {r.reasons.map((reason) => (
                          <li key={`r-${reason}`} className={r.status === "problem" ? "text-danger-strong" : "text-foreground"}>
                            {reason}
                          </li>
                        ))}
                        {r.notes.map((note) => (
                          <li key={`n-${note}`} className="text-muted-foreground">
                            {note}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-muted-foreground">Nothing to note</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {total > rows.length ? (
        <p className="text-sm text-muted-foreground">
          Showing the first {rows.length.toLocaleString("en-IN")} of {total.toLocaleString("en-IN")}.
        </p>
      ) : null}
    </div>
  );
}
