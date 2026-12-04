/**
 * Profit maths per currency (pure, client-safe; unit-tested in profit.test.ts).
 *
 * Revenue is what was invoiced to employers before tax: issued invoices count subtotal minus discount, credit notes
 * against them subtract the same, drafts and void documents never count. GST/VAT is left out because it is owed to the
 * government. Payments only feed "collected" and "still to collect", which include tax. Profit is revenue minus costs
 * for each currency on its own: amounts in different currencies are never added, compared or converted.
 */
import type { InvoiceDocumentType, InvoiceStatus } from "@/db/schema/commercial";
import { BASIS_POINTS, roundDiv, sum } from "@/modules/commercial/money";

/**
 * Invoices that can still take payment. Same list as PAYABLE_STATUSES in src/modules/commercial/invoices.ts (server-only,
 * so it cannot be imported here); queries.integration.test.ts checks that the two stay equal.
 */
export const OPEN_INVOICE_STATUSES: readonly InvoiceStatus[] = ["issued", "partially_paid", "overdue"];

export type ProfitDocument = {
  documentType: InvoiceDocumentType;
  status: InvoiceStatus;
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
  amountPaidMinor: number;
  amountRefundedMinor: number;
};

export type CurrencyRevenue = { currency: string; revenueMinor: number; collectedMinor: number; toCollectMinor: number };

export type CostAmount = { currency: string; amountMinor: number };

export type ProfitRow = {
  currency: string;
  /** Invoiced before tax, less credit notes. */
  revenueMinor: number;
  costsMinor: number;
  profitMinor: number;
  /** Profit / revenue in basis points (7500 = 75.0 %); null unless revenue is above zero. */
  marginBasisPoints: number | null;
  /** Paid less refunded, including tax. */
  collectedMinor: number;
  /** Still owed on open invoices, including tax. */
  toCollectMinor: number;
};

export function countsAsRevenue(doc: Pick<ProfitDocument, "status">): boolean {
  return doc.status !== "draft" && doc.status !== "void";
}

/** Net amount of a document before tax: positive for invoices, negative for credit notes. */
export function netBeforeTax(doc: Pick<ProfitDocument, "documentType" | "subtotalMinor" | "discountMinor">): number {
  const net = doc.subtotalMinor - doc.discountMinor;
  return doc.documentType === "credit_note" ? -net : net;
}

function byCurrency<T>(map: Map<string, T>, currency: string, empty: () => T): T {
  let entry = map.get(currency);
  if (!entry) {
    entry = empty();
    map.set(currency, entry);
  }
  return entry;
}

/** Revenue, collected and still-to-collect amounts per currency, sorted by currency code. */
export function revenueByCurrency(docs: readonly ProfitDocument[]): CurrencyRevenue[] {
  const parts = new Map<string, { revenue: number[]; collected: number[]; toCollect: number[] }>();
  for (const doc of docs) {
    if (!countsAsRevenue(doc)) continue;
    const entry = byCurrency(parts, doc.currency, () => ({ revenue: [], collected: [], toCollect: [] }));
    entry.revenue.push(netBeforeTax(doc));
    if (doc.documentType !== "invoice") continue;
    entry.collected.push(doc.amountPaidMinor - doc.amountRefundedMinor);
    if (OPEN_INVOICE_STATUSES.includes(doc.status)) entry.toCollect.push(Math.max(doc.totalMinor - doc.amountPaidMinor, 0));
  }
  return [...parts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, p]) => ({ currency, revenueMinor: sum(p.revenue), collectedMinor: sum(p.collected), toCollectMinor: sum(p.toCollect) }));
}

/** Profit / revenue in basis points, rounded half away from zero; null when revenue is zero or below. */
export function marginBasisPoints(profitMinor: number, revenueMinor: number): number | null {
  if (revenueMinor <= 0) return null;
  return Number(roundDiv(BigInt(profitMinor) * BigInt(BASIS_POINTS), BigInt(revenueMinor)));
}

/** One profit row from the sums of one currency. */
export function toProfitRow(input: { currency: string; revenueMinor: number; costsMinor: number; collectedMinor: number; toCollectMinor: number }): ProfitRow {
  const profitMinor = sum([input.revenueMinor, -input.costsMinor]);
  return { ...input, profitMinor, marginBasisPoints: marginBasisPoints(profitMinor, input.revenueMinor) };
}

/** Costs and revenue side by side, one row per currency that has either, sorted by currency code. */
export function profitByCurrency(costs: readonly CostAmount[], revenue: readonly CurrencyRevenue[]): ProfitRow[] {
  const costParts = new Map<string, number[]>();
  for (const cost of costs) byCurrency(costParts, cost.currency, () => []).push(cost.amountMinor);
  const revenueOf = new Map(revenue.map((r) => [r.currency, r]));
  const currencies = [...new Set([...costParts.keys(), ...revenueOf.keys()])].sort((a, b) => a.localeCompare(b));
  return currencies.map((currency) => {
    const r = revenueOf.get(currency);
    return toProfitRow({
      currency,
      revenueMinor: r?.revenueMinor ?? 0,
      costsMinor: sum(costParts.get(currency) ?? []),
      collectedMinor: r?.collectedMinor ?? 0,
      toCollectMinor: r?.toCollectMinor ?? 0,
    });
  });
}

/** Totals per currency of report rows (never across currencies), sorted by currency code. */
export function totalsByCurrency(rows: readonly ProfitRow[]): ProfitRow[] {
  const parts = new Map<string, { revenue: number[]; costs: number[]; collected: number[]; toCollect: number[] }>();
  for (const row of rows) {
    const entry = byCurrency(parts, row.currency, () => ({ revenue: [], costs: [], collected: [], toCollect: [] }));
    entry.revenue.push(row.revenueMinor);
    entry.costs.push(row.costsMinor);
    entry.collected.push(row.collectedMinor);
    entry.toCollect.push(row.toCollectMinor);
  }
  return [...parts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, p]) => toProfitRow({ currency, revenueMinor: sum(p.revenue), costsMinor: sum(p.costs), collectedMinor: sum(p.collected), toCollectMinor: sum(p.toCollect) }));
}

/** Cost totals per currency, sorted by currency code. */
export function costTotalsByCurrency(costs: readonly CostAmount[]): CostAmount[] {
  const parts = new Map<string, number[]>();
  for (const cost of costs) byCurrency(parts, cost.currency, () => []).push(cost.amountMinor);
  return [...parts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amounts]) => ({ currency, amountMinor: sum(amounts) }));
}

/** Margin as a one-decimal percentage without the sign ("75.0", "-12.5", "33.3"); empty when there is no margin. */
export function formatMarginPercent(basisPoints: number | null): string {
  if (basisPoints === null) return "";
  // Tenths of a percent, rounded half away from zero, in integer maths (no floating-point surprises).
  const tenths = Number(roundDiv(BigInt(basisPoints), BigInt(10)));
  const abs = Math.abs(tenths);
  return `${tenths < 0 ? "-" : ""}${Math.floor(abs / 10)}.${abs % 10}`;
}
