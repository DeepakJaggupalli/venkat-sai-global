# Accounts export for the accountant (`src/modules/accounts-export`)

One page where finance picks a month (or a date range of at most 12 months) and downloads, for the accountant, the
invoices, payments received and expenses as one Excel workbook (a sheet each plus "Totals per currency") or a
Tally-friendly voucher CSV. Read-only: nothing is written except the audit and data-access entries; files are never
stored. Command Centre only, English only.

## Sources (read only, extend never duplicate)

| Sheet | Rows | Date used |
|---|---|---|
| Invoices | `invoices` not draft, with a code: invoices and credit notes (`documentType`); void documents listed with their reason, never counted | `issuedAt` (platform time zone) |
| Payments received | `payments` with status succeeded / partially_refunded (amount received, refunded so far, gateway fee) and `upi_payments` confirmed (while `payments.upi` is on) | `receivedAt` / `confirmedAt` |
| Expenses | `office_expenses` not removed (while `commercial.office_expenses` is on and the viewer holds `commercial.office_expenses`; petty cash top-ups listed as transfers, not expenses) and `requirement_costs` not removed (while `commercial.requirement_costs` is on) | `spentOn` |

Tax is only what is recorded: `taxTreatment`, `placeOfSupply`, `subtotalMinor`, `discountMinor`, `taxMinor`,
`totalMinor`, the buyer's tax ID from `buyerSnapshot`, and per tax kind (CGST, SGST, IGST, VAT, sales tax) summed from
`invoice_lines.taxes` of that invoice. No rate is computed or assumed; a blank cell means none was recorded.

## Money rules

- Amounts are written in the currency's own decimals (`formatMinorPlain` + `minorUnitsFor`) next to a Currency column.
- Totals: one row per (sheet, what, currency). Currencies are never added together or converted. Void documents and
  petty cash top-ups never count as invoiced or spent.
- Row lists are ordered by date and capped at `accounts.max_rows` per sheet; the cut sheet says "Showing the first N of
  M rows" in its description row, and the page warns before the download. Totals are never capped.

## Tally CSV

Columns (S.No first, from the exports CSV helper): Date (DD-MM-YYYY), Voucher Type (Sales / Credit Note / Receipt /
Payment), Voucher No (invoice code, payment code or UPI receipt number, `EXP-` / `COST-` + the first 8 characters of
the id for expenses), Party, Ledger (settings `accounts.sales_ledger` for Sales and Credit Note,
`accounts.receipt_ledger` for Receipt, `accounts.expense_ledger` for Payment; blank when not set), Amount, Currency,
Narration. Void documents and petty cash top-ups are left out.

## Switches, settings, permissions

| Key | Off |
|---|---|
| `commercial.accounts_export` | Page and nav item 404/hidden, download route 404 |
| `accounts.invoices` / `accounts.payments` / `accounts.expenses` (parent above) | That sheet is not offered and not in the file |
| `accounts.tally_csv` (parent above) | No CSV button; `format=csv` answers 404 |

Settings (group "Accounts export", edited on the page with `settings.manage`): `accounts.sales_ledger`,
`accounts.receipt_ledger`, `accounts.expense_ledger` (<= 60), `accounts.max_rows` (100..20,000; clamped by `rowCap`).

Permissions: `commercial.reports` for the page and the file; office expense rows also need `commercial.office_expenses`.
The route also applies the staff two-factor rule and the shared staff download rate limit (30 per hour).

## Public API

| File | Exports |
|---|---|
| `rules.ts` (pure) | switch and permission constants, `ACCOUNTS_SHEETS`, `resolvePeriod`, `monthsInRange`, `availableParts`, `availableSheets`, `chooseSheets`, `partsForSheets`, `totalsLines`, `sheetCounts`, `voucherRows`, `tallyDate`, `shortId`, `rowCap` |
| `schemas.ts` (client-safe) | `accountsPeriodSchema`, `accountsDownloadSchema` |
| `types.ts` | `InvoiceRow`, `PaymentRow`, `ExpenseRow`, `AccountsSummary`, `CappedRows`, `TaxByKind` |
| `queries.ts` (server) | `listInvoiceRows`, `listPaymentRows`, `listExpenseRows`, `accountsSummary` |
| `workbook.ts` (server) | `accountsWorkbook`, `accountsAmount` |
| `csv.ts` (server) | `tallyCsv` |
| `service.ts` (server) | `buildAccountsExport` (reads, builds the file, records `accounts.exported` in the audit trail and the data-access log) |

UI: `src/components/admin/accounts-export` (`AccountsPeriodForm`, `AccountsTotalsTable`, `AccountsDownloadForm`).

## Routes

- `/admin/commercial/accounts-export?month=YYYY-MM` or `?from=YYYY-MM-DD&to=YYYY-MM-DD` — period picker, totals per
  currency preview, sheet ticks with counts, Download Excel / Download Tally CSV, the settings card.
- `/admin/commercial/accounts-export/download?month=...|from=...&to=...&sheets=invoices&sheets=payments&format=xlsx|csv`
  — 401/403 (permission, two-factor)/400 (range over 12 months)/404 (switches, nothing open)/429, `private, no-store`.

Audit: `accounts.exported` (entity `export`; metadata `from`, `to`, `sheets`, `format`, `rows`, `truncated`).
No notifications, scheduled tasks or translations.
