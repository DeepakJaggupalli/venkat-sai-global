import type { ReactNode } from "react";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { availableFor, type PrintFilters, type PrintItemFor, type PrintItemKind, type PrintRowFor } from "@/modules/print-centre/registry";

import { PaperLinks } from "./paper-links";

/** What a row shows: its date, code and title only (never a person's name or contact details); `name` names it for screen readers. */
export type PrintRowFacts = { id: string; name: string; when: ReactNode; code: string | null; title: ReactNode; detail?: ReactNode };

type PrintRowsTableProps<K extends PrintItemKind> = {
  caption: string;
  rows: readonly PrintRowFor<K>[];
  items: readonly PrintItemFor<K>[];
  filters: PrintFilters;
  facts: (row: PrintRowFor<K>) => PrintRowFacts;
  /** Shown in the papers column when none of the row's papers can be printed yet. */
  nothingYet: string;
  empty: { title: string; description: string };
  whenHeader?: string;
  /** Rows without codes (document kinds, report periods) hide the code column. */
  showCode?: boolean;
};

/** A table of rows (days, batches, posters, periods) with one button per paper the row can print. */
export function PrintRowsTable<K extends PrintItemKind>({ caption, rows, items, filters, facts, nothingYet, empty, whenHeader = "Date", showCode = true }: PrintRowsTableProps<K>) {
  type Shaped = { row: PrintRowFor<K>; facts: PrintRowFacts; papers: PrintItemFor<K>[] };
  const shaped: Shaped[] = rows.map((row) => ({ row, facts: facts(row), papers: availableFor(items, row) }));
  return (
    <DataTable<Shaped>
      caption={caption}
      bordered={false}
      rows={shaped}
      getRowId={(r) => r.facts.id}
      columns={[
        { id: "when", header: whenHeader, nowrap: true, cell: (r) => r.facts.when },
        ...(showCode ? [{ id: "code", header: "Code", cell: (r: Shaped) => (r.facts.code ? <span className="font-mono text-xs">{r.facts.code}</span> : "—") }] : []),
        {
          id: "title",
          header: "Title",
          primary: true,
          cell: (r) => (
            <div className="min-w-0">
              <p className="font-medium">{r.facts.title}</p>
              {r.facts.detail ? <p className="text-xs text-muted-foreground">{r.facts.detail}</p> : null}
            </div>
          ),
        },
        {
          id: "papers",
          header: "Papers",
          cell: (r) =>
            r.papers.length ? <PaperLinks items={r.papers} row={r.row} filters={filters} forName={r.facts.name} /> : <p className="text-sm text-muted-foreground">{nothingYet}</p>,
        },
      ]}
      empty={<EmptyState title={empty.title} description={empty.description} size="sm" variant="plain" />}
    />
  );
}
