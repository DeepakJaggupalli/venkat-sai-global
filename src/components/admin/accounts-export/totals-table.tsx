import { Calculator } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { ACCOUNTS_SHEET_LABELS, TAX_COLUMNS, taxColumnLabel, type TotalsLine } from "@/modules/accounts-export/rules";

const NONE = (
  <span className="text-muted-foreground">
    <span aria-hidden="true">—</span>
    <span className="sr-only">None recorded</span>
  </span>
);

const money = (amountMinor: number | null | undefined, currency: string) => (amountMinor === null || amountMinor === undefined ? NONE : <MoneyText amountMinor={amountMinor} currency={currency} tabular />);

/**
 * Preview of the "Totals per currency" sheet: one row per part and currency (never added across currencies). Tax
 * columns appear only for tax kinds recorded in the period, so the table stays short.
 */
export function AccountsTotalsTable({ lines, periodLabel }: { lines: readonly TotalsLine[]; periodLabel: string }) {
  const kinds = TAX_COLUMNS.filter((kind) => lines.some((l) => l.taxByKind?.[kind] !== undefined));
  const columns: DataTableColumn<TotalsLine>[] = [
    { id: "what", header: "What", primary: true, cell: (r) => (r.transfer ? <span className="text-muted-foreground">{r.what}</span> : r.what) },
    { id: "sheet", header: "Sheet", hideOnMobile: true, cell: (r) => ACCOUNTS_SHEET_LABELS[r.sheet] },
    { id: "currency", header: "Currency", cell: (r) => r.currency },
    { id: "entries", header: "Entries", align: "right", cell: (r) => r.entries.toLocaleString("en-IN") },
    { id: "taxable", header: "Taxable value", align: "right", hideOnMobile: true, cell: (r) => money(r.beforeTaxMinor, r.currency) },
    ...kinds.map((kind): DataTableColumn<TotalsLine> => ({ id: `tax-${kind}`, header: taxColumnLabel(kind), align: "right", hideOnMobile: true, cell: (r) => money(r.taxByKind?.[kind], r.currency) })),
    { id: "tax", header: "Tax total", align: "right", hideOnMobile: true, cell: (r) => money(r.taxMinor, r.currency) },
    { id: "amount", header: "Amount", align: "right", cell: (r) => money(r.amountMinor, r.currency) },
  ];
  return (
    <DataTable
      caption={`Totals per currency, ${periodLabel}`}
      rows={[...lines]}
      getRowId={(r) => `${r.sheet}-${r.what}-${r.currency}`}
      bordered={false}
      columns={columns}
      empty={<EmptyState icon={<Calculator />} size="sm" variant="plain" title={`Nothing recorded in ${periodLabel}`} description="No invoices, payments or expenses fall in this period for the parts you can download." />}
    />
  );
}
