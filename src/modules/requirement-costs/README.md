# Costs and profit per requirement (`src/modules/requirement-costs`)

Finance staff record what each client requirement (job opening, `requirement_requests`, VSG-REQ-…) cost, count the
invoices sent for it, and see profit per currency by requirement and by employer, with CSV export. Command Centre
only, English only. Switch: `commercial.requirement_costs` (Settings, Modules; default on).

## Money rules

- **Revenue comes only from invoices.** Issued invoices (any status except draft and void) to **employer**
  organisations count before tax: `subtotal − discount`. Credit notes against them subtract the same. GST/VAT is left
  out because it is owed to the government.
- **Collected** (paid − refunded) and **Still to collect** (`max(total − paid, 0)` on open invoices) include tax; they
  never change revenue or profit.
- **Never counted:** payments from workers (UPI training or trade-test fees, resume service), invoices to recruitment
  partners, institutions or individuals, and quotations (`quotedFeeMinor` is shown on the finance page for comparison
  only).
- **Per currency, always.** Profit = revenue − costs for each currency on its own. Different currencies are never
  added, compared or converted. Margin = profit / revenue in basis points, shown only when revenue is above zero.
- **Counting an invoice** (`requirement_invoices`): an invoice counts for one requirement at most
  (`requirement_invoices_invoice_uq`), and its credit notes follow it. Only issued invoices (not drafts, void
  invoices or credit notes) to the requirement's employer can be counted. A requirement from the public form has no
  organisation: the first invoice counted sets its employer and later ones must be to the same employer.
- **Costs** (`requirement_costs`): category, amount in exact minor units of an active currency, date paid (not in the
  future, one day of time-zone slack; not before 2000), who was paid, optional note and receipt (`cost_receipt`
  file purpose: private, sensitive, PDF/JPEG/PNG/WebP, 10 MB). Edits and removals are audited; removal is soft
  (`deletedAt`), and a requirement with costs cannot be deleted.
- **Report periods:** costs count on the date paid, documents on their issue date in the platform time zone
  (`DEFAULT_TIMEZONE`). The default is "Any time".

## Permissions

| Action | Permission |
|---|---|
| See the cards, the report, the finance page and the CSV | `commercial.reports` (Finance, Administrator); the report, finance page and CSV also need the Revenue & billing area (`commercial.view` or `partners.settlements`) |
| Add, edit, remove costs; upload receipts; count and uncount invoices; the pickers | `commercial.payments` (Finance, Administrator) |

The cards on `/admin/requirements/[id]` also need that page's `requirements.view`. Finance has no
`requirements.view`, so the same cards live on `/admin/commercial/profit/requirements/[id]`. Links are
permission-aware: invoice numbers need `commercial.view`, employer names `orgs.view`, "Open requirement"
`requirements.view`. Services and queries re-check permissions (`access.ts → assertCostsStaff`).

The Analyst role holds `commercial.reports` but not the Revenue & billing area, so it never sees the report: the
area layout refuses the pages, the CSV route checks `COMMERCIAL_AREA_PERMISSIONS` itself (route handlers skip
layouts), and the sidebar item needs `commercial.view`.

## Public API

| File | Exports |
|---|---|
| `labels.ts` (client-safe) | `COST_CATEGORY_LABELS`, `COST_CATEGORY_VALUES`, `COST_CATEGORY_OPTIONS`, `PROFIT_VIEW_LABELS`, `PROFIT_VIEWS`, `ProfitView`, `UNCOUNTED_INVOICES_LABEL`, `NO_EMPLOYER_LABEL` |
| `rules.ts` (pure) | `REQUIREMENT_COSTS_FEATURE`, `REQUIREMENT_COSTS_READ`, `REQUIREMENT_COSTS_WRITE`, `parseCostAmount`, `checkSpentOn`, `invoiceLinkProblem`, `requirementEmployerId` |
| `profit.ts` (pure) | `revenueByCurrency`, `profitByCurrency`, `marginBasisPoints`, `toProfitRow`, `totalsByCurrency`, `costTotalsByCurrency`, `formatMarginPercent`, `netBeforeTax`, `OPEN_INVOICE_STATUSES`, `ProfitRow` |
| `schemas.ts` (client-safe) | `requirementCostFormSchema`, `requirementCostRemoveSchema`, `requirementInvoiceLinkSchema`, `profitReportFiltersSchema` |
| `csv.ts` (pure) | `requirementProfitCsv`, `employerProfitCsv`, `costLinesCsv` |
| `types.ts` | `RequirementMoney`, `RequirementCostItem`, `CountedInvoice`, `RequirementProfitRow`, `EmployerProfitRow`, `ProfitReport`, `CostLine` |
| `queries.ts` (server) | `getRequirementMoney(ctx, requirementId)`, `listLinkableInvoiceOptions(ctx, organizationId)`, `listCostRequirementOptions(ctx)`, `defaultCostCurrency(requirementId)`, `getRequirementProfitReport(ctx, filters)`, `getEmployerProfitReport(ctx, filters)`, `listCostLines(ctx, filters, page)`, `listCostLinesForExport(ctx, filters, limit)` |
| `service.ts` (server) | `saveRequirementCost(ctx, input)`, `removeRequirementCost(ctx, { id, requirementId })`, `linkRequirementInvoice(ctx, { requirementId, invoiceId })`, `unlinkRequirementInvoice(ctx, { requirementId, invoiceId })` |
| `actions.ts` | `saveRequirementCostAction`, `removeRequirementCostAction`, `linkRequirementInvoiceAction`, `unlinkRequirementInvoiceAction` |

UI: `src/components/admin/requirement-costs` (`RequirementMoneySection` gate for the requirement page,
`RequirementMoneyCards`, `ProfitCard`, `CostsCard`, `CostForm`, `CountInvoiceForm`, `ProfitAmount`, `MarginText`).

## Routes

- `/admin/requirements/[id]` — Profit and Costs cards above Internal notes.
- `/admin/commercial/profit` — report: `view=requirements|employers|costs`, `from`/`to` (inclusive days), `org`
  (employer drill-down), `category` and `q` (All costs), `page`. "By requirement" ends with an "Invoices not counted to
  a requirement" row so the rows add up to the totals; rows are capped at 1,000 (totals never are). Writers get "Add
  a cost" and "Count an invoice" (both with a requirement picker), so Finance can start a requirement's figures here.
- `/admin/commercial/profit/requirements/[id]` — finance view of one requirement.
- `/admin/commercial/profit/export` — CSV of the current view (401/403/2FA/404 switch/429 after 20 an hour), BOM,
  `private, no-store`, audited as `requirement_costs.exported` (without the search text). All costs is capped at
  10,000 lines. A file cut at its limit ends with a "Cut at … rows" row and carries `X-Export-Truncated: 1`.

Audit actions: `requirement_cost.created|updated|removed` (entity `requirement_cost`; ids, category, amount,
currency, date, `hasReceipt`, changed fields; never the payee or the note) and `requirement_invoice.linked|unlinked`
(entity `requirement_request`; invoice id and number).

No notifications, settings, scheduled tasks or translations: the tool is internal, used on demand, and English-only.

## Tests

Unit: `labels`, `rules`, `profit`, `schemas`, `csv`, `receipt-policy`, and the card gate in
`src/components/admin/requirement-costs/requirement-money-section.test.tsx`. Integration (isolated database):

```
node scripts/test-db.mjs vsg_test_costs
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_costs npx vitest run --project integration src/modules/requirement-costs
node scripts/test-db.mjs vsg_test_costs --drop
```
