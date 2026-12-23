import "server-only";

import { audit, logDataAccess } from "@/modules/audit";
import type { StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";

import { tallyCsv } from "./csv";
import { accountsSummary, listExpenseRows, listInvoiceRows, listPaymentRows } from "./queries";
import { partsForSheets, rowCap, totalsLines, voucherRows, type AccountsParts, type AccountsPeriod, type AccountsSheet } from "./rules";
import { accountsAmount, accountsWorkbook } from "./workbook";

/**
 * Builds the accountant's file for a period: reads only, never stores the file, and records the download in the audit
 * trail (`accounts.exported`) and the data-access log (payer and payee names). The caller (the download route) has
 * already checked the permission, the two-factor rule, the switches and the sheets the viewer may have.
 */
export async function buildAccountsExport(
  ctx: StaffContext,
  input: { period: AccountsPeriod; sheets: readonly AccountsSheet[]; parts: AccountsParts; format: "xlsx" | "csv" },
): Promise<{ bytes: Uint8Array; rows: number }> {
  const { period, sheets, format } = input;
  const parts = partsForSheets(input.parts, sheets);
  const maxRows = rowCap(await getSetting("accounts.max_rows"));
  const [invoices, payments, expenses] = await Promise.all([
    parts.invoices ? listInvoiceRows(ctx, period, maxRows) : null,
    parts.payments ? listPaymentRows(ctx, period, parts.payments, maxRows) : null,
    parts.expenses ? listExpenseRows(ctx, period, parts.expenses, maxRows) : null,
  ]);

  let bytes: Uint8Array;
  let rows: number;
  if (format === "csv") {
    const [sales, receipt, expense] = await Promise.all([getSetting("accounts.sales_ledger"), getSetting("accounts.receipt_ledger"), getSetting("accounts.expense_ledger")]);
    const vouchers = voucherRows({
      invoices: invoices?.items ?? [],
      payments: payments?.items ?? [],
      expenses: expenses?.items ?? [],
      ledgers: { sales: sales.trim(), receipt: receipt.trim(), expense: expense.trim() },
      amount: accountsAmount,
    });
    bytes = tallyCsv(vouchers);
    rows = vouchers.length;
  } else {
    const summary = await accountsSummary(ctx, period, parts);
    bytes = await accountsWorkbook({ period, sheets, invoices, payments, expenses, totals: totalsLines(summary, sheets), maxRows });
    rows = (invoices?.items.length ?? 0) + (payments?.items.length ?? 0) + (expenses?.items.length ?? 0);
  }

  const truncated = [invoices, payments, expenses].some((r) => r && r.total > r.items.length);
  const metadata = { from: period.from, to: period.to, sheets: [...sheets], format, rows, truncated };
  await logDataAccess({ actorUserId: ctx.user.id, subjectType: "export", subjectId: "accounts", dataCategory: "business", accessType: "export", reason: `${format === "csv" ? "Tally CSV" : "Excel"} download: accounts, ${period.label}`, metadata });
  await audit({ action: "accounts.exported", entityType: "export", entityId: null, actorUserId: ctx.user.id, metadata });
  return { bytes, rows };
}
