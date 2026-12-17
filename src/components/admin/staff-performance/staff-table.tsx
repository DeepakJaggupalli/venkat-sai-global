import Link from "next/link";

import { barPercent } from "@/components/analytics-dashboard/format";
import { widthClass } from "@/components/analytics-dashboard/ranked-list";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { cn } from "@/lib/utils";
import { changeLabel, changeText } from "@/modules/owner-report/sections";
import type { ReportRange } from "@/modules/owner-report/types";
import {
  columnMax,
  periodSearchParams,
  STAFF_PERFORMANCE_PATH,
  type StaffMetricDef,
  type StaffMetricKey,
  type StaffPerformanceRow,
  type StaffSortKey,
} from "@/modules/staff-performance/metrics";

type Props = {
  range: ReportRange;
  metrics: readonly StaffMetricDef[];
  rows: StaffPerformanceRow[];
  linked: ReadonlySet<StaffMetricKey>;
  sort: { by: StaffSortKey; dir: "asc" | "desc" };
};

/** A plain CSS bar against the column's largest number. Decoration only: the number is always printed next to it. */
function Bar({ value, max }: { value: number; max: number }) {
  return (
    <span aria-hidden="true" className="block h-1.5 w-full min-w-16 rounded-full bg-surface-subtle">
      <span className={cn("block h-1.5 rounded-full bg-teal", widthClass(barPercent(value, max)))} />
    </span>
  );
}

function MetricCell({ metric, row, max, href, prevLabel }: { metric: StaffMetricDef; row: StaffPerformanceRow; max: number; href: string | null; prevLabel: string }) {
  const { current, previous } = row.values[metric.key];
  const number = href ? (
    <Link href={href} className="font-semibold text-accent-text underline-offset-4 hover:underline print:text-foreground print:no-underline">
      {current}
      <span className="sr-only"> (open the list)</span>
    </Link>
  ) : (
    <span className="font-semibold text-foreground">{current}</span>
  );
  return (
    <span className="flex flex-col items-end gap-1" data-metric={metric.key}>
      <span>
        {number}
        {metric.kind === "count" ? (
          <span className="text-xs text-muted-foreground">
            {" "}
            ({previous})<span className="sr-only"> {prevLabel}</span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground"> now</span>
        )}
      </span>
      {metric.kind === "count" ? (
        <span className="text-xs text-muted-foreground">
          <span aria-hidden="true">{changeText(current, previous)}</span>
          <span className="sr-only">{changeLabel(current, previous, prevLabel)}</span>
        </span>
      ) : null}
      <Bar value={current} max={max} />
    </span>
  );
}

/**
 * One row per active staff member, one column per number: this period, the period before in brackets, the change and
 * a bar. Sorted by the URL (name or a column). Neutral on purpose: no ranks, no targets, no colours that judge anyone.
 * Server component.
 */
export function StaffPerformanceTable({ range, metrics, rows, linked, sort }: Props) {
  const maxima = new Map(metrics.map((m) => [m.key, columnMax(rows, m.key)]));
  const columns: DataTableColumn<StaffPerformanceRow>[] = [
    {
      id: "name",
      header: "Staff member",
      sortKey: true,
      primary: true,
      nowrap: true,
      cell: (r) => <span className="font-medium text-foreground">{r.name}</span>,
    },
    ...metrics.map(
      (m): DataTableColumn<StaffPerformanceRow> => ({
        id: m.key,
        header: m.label,
        sortKey: true,
        align: "right",
        nowrap: false,
        headerClassName: "min-w-28 whitespace-normal align-bottom",
        cell: (r) => <MetricCell metric={m} row={r} max={maxima.get(m.key) ?? 0} href={linked.has(m.key) && m.href ? m.href(r.userId) : null} prevLabel={range.prevLabel} />,
      }),
    ),
  ];
  return (
    <DataTable
      caption={`Staff activity, ${range.label}${range.partial ? " (so far)" : ""}`}
      columns={columns}
      rows={rows}
      getRowId={(r) => r.userId}
      mobile="scroll"
      sort={{ by: sort.by, dir: sort.dir, pathname: STAFF_PERFORMANCE_PATH, searchParams: periodSearchParams(range.kind, range.isDefault ? null : range.startDay) }}
      className="print:rounded-none print:border-0 print:shadow-none"
    />
  );
}
