# Office expense book (`src/modules/office-expenses`)

The owner's book of the office's own running costs (rent, electricity and water, internet and phone, staff travel,
printing, repairs, advertising, government fees, bank charges, refreshments, other) and the petty cash box, with
monthly totals per currency, receipts and an Excel download. Command Centre only, English only, owner only.

**Spent for one requirement? Record it on the requirement (Costs and profit) so it counts once.** Money spent for one
client requirement belongs in `requirement_costs` (`src/modules/requirement-costs`, `/admin/commercial/profit`), which
feeds profit per requirement. The two books are separate: no foreign key, no copying. The expense form says so and
links to Costs and profit while `commercial.requirement_costs` is on and the viewer holds `commercial.reports`.

## Switches and setting

| Key | What it controls | Off |
|---|---|---|
| `commercial.office_expenses` | Page, sidebar item (Business), Revenue & billing tab, actions | Page 404, links hidden, actions refused; entries kept |
| `commercial.office_expenses_receipts` (parent above) | Receipt field and new uploads | No upload field; an edit keeps the receipt already on the entry; earlier receipts still open |
| `commercial.office_expenses_export` (parent above) | "Download Excel" button and the export route | Button hidden, route 404 |
| `office_expenses.months_shown` (12, 1..36; group "Office expenses", edited on the page) | Months in the monthly totals table | — |

## Permission

`commercial.office_expenses` (sensitive) for everything: page, actions, export route, receipt upload and viewing
(file purpose `office_expense_receipt`). No standard role holds it (excluded from Administrator); Super Admin (the
owner) has it; the owner can grant it in Roles. Queries and services check it again (`access.ts`). Editing the months
setting also needs `settings.manage`; without it the setting is shown read-only.

## Money rules

- Kinds: `expense` (needs what for, how paid and paid to) and `petty_cash_in` (cash put into the petty cash box; no
  category, method or payee). The zod schema mirrors the database CHECK.
- Amounts are exact minor units of an active currency (`parseCostAmount` from requirement-costs: no rounding, above
  zero). Dates may not be in the future (one day of slack) or before 2000 (`checkSpentOn`).
- **Per currency, always.** Spent, petty cash in, petty cash out (expenses paid from petty cash) and the petty cash
  balance (all in minus all out up to the end of the month, carried forward) are worked out per currency
  (`totals.ts`). Currencies are never added, compared or converted.
- The forms start with the home country's currency (`platform.home_country`) when it is an active currency, else the
  first active currency. Never assumed.
- Payments from workers never appear here (candidates never pay placement fees).
- Business records: removal is soft (`deletedAt`) and audited; removed entries stop counting everywhere.

## Public API

| File | Exports |
|---|---|
| `rules.ts` (pure) | `OFFICE_EXPENSES_FEATURE`, `OFFICE_EXPENSES_RECEIPTS_FEATURE`, `OFFICE_EXPENSES_EXPORT_FEATURE`, `OFFICE_EXPENSES_PERMISSION`, `OFFICE_EXPENSES_PATH`, `MONTH_ENTRY_LIMIT`, `MONTH_PICKER_LIMIT`, `isMonth`, `monthOf`, `shiftMonth`, `monthRange`, `monthLabel`, `monthsBack`, `monthsBetween` |
| `labels.ts` (client-safe) | kind, category and method labels, values and options; `REQUIREMENT_COST_RULE`, `PER_CURRENCY_RULE` |
| `schemas.ts` (client-safe) | `officeExpenseFormSchema`, `officeExpenseRemoveSchema`, `monthParamSchema`, `officeExpenseExportSchema` |
| `totals.ts` (pure) | `monthlyTotals`, `pettyCashBalance`, `categoryTotals` and their types |
| `types.ts` | `OfficeExpenseItem`, `CategoryAmount` |
| `queries.ts` (server) | `listMonthExpenses`, `listExpensesForExport`, `getMonthlySums`, `getCategoryAmounts`, `earliestExpenseMonth`, `defaultExpenseCurrency`, `OFFICE_EXPENSES_EXPORT_LIMIT` |
| `service.ts` (server) | `saveOfficeExpense(ctx, input)`, `removeOfficeExpense(ctx, { id })` |
| `actions.ts` | `saveOfficeExpenseAction`, `removeOfficeExpenseAction` |
| `export.ts` (server) | `officeExpensesWorkbook` (two sheets through `src/modules/backup/workbook.ts`) |

UI: `src/components/admin/office-expenses` (`ExpenseForm`, `PettyCashForm`, `ReceiptField`, `ExpenseEntriesTable`,
`MonthTotalsTable`, `CategoryTotalsTable`, `OfficeExpenseExportForm`).

## Routes

- `/admin/commercial/expenses?month=YYYY-MM` — month picker (previous / next / list back to the first entry), the
  month's entries (cards on phones), "Add expense", "Cash into petty cash", "Download Excel", spending by category
  for the month per currency, monthly totals for the last `office_expenses.months_shown` months, and the setting.
- `/admin/commercial/expenses/export?from=YYYY-MM-DD&to=YYYY-MM-DD` — Excel: sheet "Entries" (at most 5,000; the
  description row says when cut) and sheet "Monthly totals" (one row per month and currency). Default: this month.
  401/403 (permission, two-factor rule)/404 (switches)/429 (shared staff download limit), `private, no-store`,
  recorded as `export.downloaded` in the audit trail and in the data-access log.

Audit actions: `office_expense.created|updated|removed` (entity `office_expense`; kind, category, method, amount,
currency, date, `hasReceipt`, changed fields; never the payee or the note).

No notifications, scheduled tasks or translations: the tool is internal, used on demand, and English-only.
