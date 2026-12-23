"use client";

import { Download } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { EXPORT_FORMAT_LABELS, EXPORT_LISTS, exportDownloadHref, type ExportListKey } from "@/modules/exports/centre";

type Props = {
  listKey: ExportListKey;
  /** Column checkboxes (empty while exports.columns is off: every column). */
  columns: { id: string; label: string }[];
  /** CSV offered (exports.csv). */
  csv: boolean;
  /**
   * The staff member's own saved filters of this list (queries already whitelisted on the server), or for a list with a
   * choice (which log, form, reference list or dataset) the values they may open (`preset`).
   */
  savedFilters: { id: string; name: string; query: string; preset?: boolean }[];
  /** A list with a choice: its label ("Log", "Form"); the first value is chosen at first and there is no "All rows". */
  choiceLabel?: string;
  /** A list with a choice: the column checkboxes of each value (by filter id), when its columns depend on it. */
  columnsByFilter?: Record<string, { id: string; label: string }[]>;
};

const SELECT =
  "h-9 w-full max-w-md rounded-md border border-input bg-white px-2 text-sm text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * Columns, file type and filter for one download. The button is a plain link to the list's own download route (which
 * checks the permission, masks for this person and logs the download), updated as the choices change.
 */
export function ExportBuilder({ listKey, columns: allColumns, csv, savedFilters, choiceLabel, columnsByFilter }: Props) {
  const ids = useId();
  const columnsFor = (id: string) => columnsByFilter?.[id] ?? allColumns;
  const [filterId, setFilterId] = useState(() => (choiceLabel ? (savedFilters[0]?.id ?? "") : ""));
  const columns = columnsFor(filterId);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(columns.map((c) => c.id)));
  const [format, setFormat] = useState<"xlsx" | "csv">("xlsx");

  const chooseFilter = (id: string) => {
    setFilterId(id);
    // Another log, list or dataset has other columns: start again from every column.
    if (columnsByFilter) setChosen(new Set(columnsFor(id).map((c) => c.id)));
  };

  const all = chosen.size === columns.length;
  const none = columns.length > 0 && chosen.size === 0;
  const query = savedFilters.find((f) => f.id === filterId)?.query ?? "";
  const href = exportDownloadHref(EXPORT_LISTS[listKey], { query, columns: all ? [] : columns.filter((c) => chosen.has(c.id)).map((c) => c.id), format });

  const toggle = (id: string, on: boolean) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div className="space-y-6" data-testid="export-builder">
      <div className="space-y-2">
        <Label htmlFor={`${ids}-filter`}>{choiceLabel ?? "Rows"}</Label>
        <select id={`${ids}-filter`} value={filterId} onChange={(e) => chooseFilter(e.target.value)} className={SELECT} aria-describedby={`${ids}-filter-hint`}>
          {choiceLabel ? null : <option value="">All rows</option>}
          {savedFilters.map((f) => (
            <option key={f.id} value={f.id}>
              {f.preset ? f.name : `Saved filter: ${f.name}`}
            </option>
          ))}
        </select>
        <p id={`${ids}-filter-hint`} className="text-sm text-muted-foreground">
          {choiceLabel ? "Each one is its own file." : savedFilters.length ? "Your own saved filters of this list are offered here." : "Save a filter on the list page to offer it here."} At most
          5,000 rows per file.
        </p>
      </div>

      {columns.length ? (
        <fieldset className="space-y-3" aria-describedby={none ? `${ids}-cols-error` : undefined}>
          <legend className="text-sm font-medium">Columns</legend>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setChosen(new Set(columns.map((c) => c.id)))} disabled={all}>
              Choose all
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setChosen(new Set())} disabled={none}>
              Clear
            </Button>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {columns.map((c) => {
              const id = `${ids}-col-${c.id}`;
              return (
                <li key={c.id} className="flex items-center gap-2">
                  <Checkbox id={id} checked={chosen.has(c.id)} onCheckedChange={(v) => toggle(c.id, v === true)} />
                  <Label htmlFor={id} className="font-normal">
                    {c.label}
                  </Label>
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-muted-foreground">S.No is always the first column. Masked details stay masked unless your role may see them in full.</p>
          {none ? (
            <p id={`${ids}-cols-error`} role="alert" className="text-sm text-danger-strong">
              Choose at least one column.
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {csv ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">File type</legend>
          <RadioGroup value={format} onValueChange={(v) => setFormat(v === "csv" ? "csv" : "xlsx")} className="space-y-2">
            {(["xlsx", "csv"] as const).map((value) => (
              <div key={value} className="flex items-center gap-2">
                <RadioGroupItem id={`${ids}-format-${value}`} value={value} />
                <Label htmlFor={`${ids}-format-${value}`} className="font-normal">
                  {value === "xlsx" ? "Excel (.xlsx), with the title and filters at the top" : "CSV (.csv), plain rows for other programs"}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>
      ) : null}

      {none ? (
        <Button disabled>
          <Download aria-hidden="true" />
          Download
        </Button>
      ) : (
        <Button asChild>
          <a href={href} data-testid="export-download">
            <Download aria-hidden="true" />
            Download {EXPORT_FORMAT_LABELS[format]}
          </a>
        </Button>
      )}
    </div>
  );
}
