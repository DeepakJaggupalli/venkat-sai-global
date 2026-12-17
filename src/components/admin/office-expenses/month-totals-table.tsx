import { CalendarRange } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { monthLabel } from "@/modules/office-expenses/rules";
import type { MonthCurrencyTotals, MonthTotalsRow, MonthTotalsTable as Totals } from "@/modules/office-expenses/totals";

/** Petty cash balance; below zero also says "(short)" so colour is never the only signal. */
function Balance({ amountMinor, currency }: { amountMinor: number; currency: string }) {
  if (amountMinor >= 0) return <MoneyText amountMinor={amountMinor} currency={currency} tabular />;
  return (
    <span className="whitespace-nowrap text-danger-strong">
      <MoneyText amountMinor={amountMinor} currency={currency} tabular /> (short)
    </span>
  );
}

function CurrencyCell({ totals }: { totals: MonthCurrencyTotals }) {
  const { currency } = totals;
  const line = "flex justify-between gap-4";
  return (
    <dl className="min-w-48 space-y-0.5 text-sm">
      <div className={line}>
        <dt className="text-muted-foreground">Spent</dt>
        <dd className="font-medium">
          <MoneyText amountMinor={totals.spentMinor} currency={currency} tabular />
        </dd>
      </div>
      <div className={line}>
        <dt className="text-muted-foreground">Petty cash in</dt>
        <dd>
          <MoneyText amountMinor={totals.pettyInMinor} currency={currency} tabular />
        </dd>
      </div>
      <div className={line}>
        <dt className="text-muted-foreground">Petty cash out</dt>
        <dd>
          <MoneyText amountMinor={totals.pettyOutMinor} currency={currency} tabular />
        </dd>
      </div>
      <div className={line}>
        <dt className="text-muted-foreground">Petty cash balance</dt>
        <dd>
          <Balance amountMinor={totals.pettyBalanceMinor} currency={currency} />
        </dd>
      </div>
    </dl>
  );
}

/** Monthly totals: one row per month, one column per currency used (never added across currencies). */
export function MonthTotalsTable({ table }: { table: Totals }) {
  const columns: DataTableColumn<MonthTotalsRow>[] = [
    { id: "month", header: "Month", primary: true, nowrap: true, cell: (r) => <span className="font-medium">{monthLabel(r.month)}</span> },
    ...table.currencies.map(
      (currency): DataTableColumn<MonthTotalsRow> => ({ id: `currency-${currency}`, header: currency, cell: (r) => <CurrencyCell totals={r.cells[currency]!} /> }),
    ),
  ];
  return (
    <DataTable
      caption="Monthly totals per currency"
      rows={table.currencies.length ? table.rows : []}
      getRowId={(r) => r.month}
      bordered={false}
      columns={columns}
      empty={<EmptyState icon={<CalendarRange />} size="sm" variant="plain" title="No totals yet" description="Totals appear here once you record an expense or cash into petty cash." />}
    />
  );
}
