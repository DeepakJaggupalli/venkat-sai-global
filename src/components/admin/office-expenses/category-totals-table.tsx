import { PieChart } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { OFFICE_EXPENSE_CATEGORY_LABELS } from "@/modules/office-expenses/labels";
import type { CategoryTotalsRow, CategoryTotalsTable as Totals } from "@/modules/office-expenses/totals";

const NONE = (
  <span className="text-muted-foreground">
    <span aria-hidden="true">—</span>
    <span className="sr-only">Nothing</span>
  </span>
);

/** What one month's expenses were for: one row per category, one column per currency, totals per currency below. */
export function CategoryTotalsTable({ table, monthName }: { table: Totals; monthName: string }) {
  const columns: DataTableColumn<CategoryTotalsRow>[] = [
    { id: "category", header: "What for", primary: true, cell: (r) => OFFICE_EXPENSE_CATEGORY_LABELS[r.category] },
    ...table.currencies.map(
      (currency): DataTableColumn<CategoryTotalsRow> => ({
        id: `currency-${currency}`,
        header: currency,
        align: "right",
        cell: (r) => (r.amounts[currency] ? <MoneyText amountMinor={r.amounts[currency]} currency={currency} tabular /> : NONE),
      }),
    ),
  ];
  return (
    <DataTable
      caption={`Spending by category, ${monthName}`}
      rows={table.rows}
      getRowId={(r) => r.category}
      bordered={false}
      columns={columns}
      empty={<EmptyState icon={<PieChart />} size="sm" variant="plain" title={`No expenses in ${monthName}`} description="Cash put into petty cash is not spending, so it is not listed here." />}
      footer={
        table.currencies.length ? (
          <p className="text-sm">
            <span className="font-medium">Spent in {monthName}: </span>
            {table.currencies.map((currency, i) => (
              <span key={currency}>
                {i ? <span className="text-muted-foreground"> · </span> : null}
                <MoneyText amountMinor={table.totals[currency] ?? 0} currency={currency} tabular />
              </span>
            ))}
          </p>
        ) : undefined
      }
    />
  );
}
