/**
 * CSV files of the profit report (pure; unit-tested in csv.test.ts). Amounts are plain decimals with the currency's
 * own decimals next to a Currency column, so the file opens cleanly in Excel and accounting tools; losses stay
 * negative numbers. Receipts are never linked from the file (it only says whether one is attached). A file cut at its
 * export limit ends with a row saying so, so it never looks complete.
 */
import { toCsv } from "@/lib/http";
import { formatMinorPlain, minorUnitsFor } from "@/modules/commercial/money";
import { REQUIREMENT_STATUS_LABELS } from "@/modules/operations/constants";
import { todayInZone } from "@/modules/training/rules";

import { COST_CATEGORY_LABELS, NO_EMPLOYER_LABEL, UNCOUNTED_INVOICES_LABEL } from "./labels";
import { formatMarginPercent, type ProfitRow } from "./profit";
import type { CostLine, EmployerProfitRow, ReportPeriod, RequirementProfitRow } from "./types";

const money = (amountMinor: number, currency: string) => formatMinorPlain(amountMinor, minorUnitsFor(currency));

function moneyCells(row: ProfitRow) {
  return {
    currency: row.currency,
    revenue: money(row.revenueMinor, row.currency),
    costs: money(row.costsMinor, row.currency),
    profit: money(row.profitMinor, row.currency),
    margin: formatMarginPercent(row.marginBasisPoints),
    collected: money(row.collectedMinor, row.currency),
    toCollect: money(row.toCollectMinor, row.currency),
  };
}

const MONEY_COLUMNS = [
  { key: "currency", header: "Currency" },
  { key: "revenue", header: "Invoiced before tax" },
  { key: "costs", header: "Costs" },
  { key: "profit", header: "Profit" },
  { key: "margin", header: "Margin %" },
  { key: "collected", header: "Collected (incl. tax)" },
  { key: "toCollect", header: "Still to collect (incl. tax)" },
] as const;

type CsvColumn<K extends string> = { readonly key: K; readonly header: string };

/** Text of the last row of a cut file. */
export function cutNote(limit: number): string {
  return `Cut at ${limit.toLocaleString("en-IN")} rows. Choose a shorter period or one employer to export the rest.`;
}

/**
 * toCsv plus, when the export stopped at its row limit (`cutAt`), a last row with cutNote in the first column. The
 * note goes through the same escaping as every other cell.
 */
function csvWithCutNote<K extends string>(data: Partial<Record<K, unknown>>[], columns: readonly CsvColumn<K>[], cutAt: number | null): string {
  const first = columns[0];
  const rows = [...data];
  if (cutAt !== null && first) {
    const note: Partial<Record<K, unknown>> = {};
    note[first.key] = cutNote(cutAt);
    rows.push(note);
  }
  return toCsv(rows, [...columns]);
}

const PERIOD_COLUMNS = [
  { key: "periodFrom", header: "Period from" },
  { key: "periodTo", header: "Period to" },
] as const;

/** `cutAt`: the export's row limit when the rows were cut at it, else null (as for the other two files). */
export function requirementProfitCsv(rows: readonly RequirementProfitRow[], period: ReportPeriod, cutAt: number | null = null): string {
  const data = rows.map((r) => ({
    requirement: r.requirementId ? (r.code ?? "") : "",
    title: r.requirementId ? (r.title ?? "") : UNCOUNTED_INVOICES_LABEL,
    employer: r.employerName ?? "",
    status: r.status ? REQUIREMENT_STATUS_LABELS[r.status] : "",
    ...moneyCells(r),
    periodFrom: period.from ?? "",
    periodTo: period.to ?? "",
  }));
  return csvWithCutNote(
    data,
    [
      { key: "requirement", header: "Requirement" },
      { key: "title", header: "Title" },
      { key: "employer", header: "Employer" },
      { key: "status", header: "Requirement status" },
      ...MONEY_COLUMNS,
      ...PERIOD_COLUMNS,
    ],
    cutAt,
  );
}

export function employerProfitCsv(rows: readonly EmployerProfitRow[], period: ReportPeriod, cutAt: number | null = null): string {
  const data = rows.map((r) => ({
    employer: r.organizationId ? (r.employerName ?? "") : NO_EMPLOYER_LABEL,
    ...moneyCells(r),
    requirements: r.requirementsWithCosts,
    periodFrom: period.from ?? "",
    periodTo: period.to ?? "",
  }));
  return csvWithCutNote(data, [{ key: "employer", header: "Employer" }, ...MONEY_COLUMNS, { key: "requirements", header: "Requirements with costs" }, ...PERIOD_COLUMNS], cutAt);
}

/** Cost lines; "Added on" is the calendar day in `timeZone` (the platform zone). */
export function costLinesCsv(rows: readonly CostLine[], timeZone: string, cutAt: number | null = null): string {
  const data = rows.map((r) => ({
    spentOn: r.spentOn,
    requirement: r.requirementCode,
    title: r.requirementTitle,
    employer: r.employerName ?? "",
    category: COST_CATEGORY_LABELS[r.category],
    paidTo: r.paidTo,
    amount: money(r.amountMinor, r.currency),
    currency: r.currency,
    note: r.note ?? "",
    receipt: r.receipt ? "Yes" : "No",
    addedBy: r.createdByName ?? "",
    addedOn: todayInZone(timeZone, r.createdAt),
  }));
  return csvWithCutNote(
    data,
    [
      { key: "spentOn", header: "Date paid" },
      { key: "requirement", header: "Requirement" },
      { key: "title", header: "Title" },
      { key: "employer", header: "Employer" },
      { key: "category", header: "What for" },
      { key: "paidTo", header: "Paid to" },
      { key: "amount", header: "Amount" },
      { key: "currency", header: "Currency" },
      { key: "note", header: "Note" },
      { key: "receipt", header: "Receipt attached" },
      { key: "addedBy", header: "Added by" },
      { key: "addedOn", header: "Added on" },
    ],
    cutAt,
  );
}
