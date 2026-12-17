import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type SpecRow = { key: string; label: string; value: ReactNode; hint?: ReactNode };

/**
 * Spec-sheet rows (label left, value right, a hairline between rows, tabular figures), the Employer Portal version
 * of the public `.pub-spec` rows. Empty values read "Not given" so a missing answer is never mistaken for "No".
 */
export function SpecRows({ rows, emptyText = "Not given", className }: { rows: SpecRow[]; emptyText?: string; className?: string }) {
  return (
    <dl className={cn("divide-y divide-border", className)}>
      {rows.map((row) => {
        const empty = row.value === null || row.value === undefined || row.value === "";
        return (
          <div key={row.key} className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(9rem,14rem)_1fr] sm:gap-4">
            <dt className="text-sm text-muted-foreground">{row.label}</dt>
            <dd className={cn("min-w-0 text-sm break-words tabular-nums sm:text-right", empty ? "text-muted-foreground" : "font-medium text-foreground")}>
              {empty ? emptyText : row.value}
              {row.hint ? <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{row.hint}</span> : null}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
