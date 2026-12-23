import "server-only";

import { and, asc, count, eq, inArray, isNotNull, isNull, ne, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { METHOD_LABELS, PROVIDER_LABELS, TAX_ID_TYPE_LABELS } from "@/components/billing/labels";
import { db } from "@/db";
import { invoiceLines, invoices, officeExpenses, organizations, payments, requirementCosts, requirementRequests, upiPayments, users } from "@/db/schema";
import { humanize } from "@/lib/format";
import { forbidden } from "@/modules/commercial/errors";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { OFFICE_EXPENSE_CATEGORY_LABELS, OFFICE_EXPENSE_METHOD_LABELS } from "@/modules/office-expenses/labels";
import { platformZone } from "@/modules/requirement-costs/access";
import { COST_CATEGORY_LABELS } from "@/modules/requirement-costs/labels";
import { UPI_PURPOSE_LABELS } from "@/modules/upi/content";

import { ACCOUNTS_EXPORT_PERMISSION, OFFICE_BOOK_PERMISSION, shortId, type AccountsParts, type AccountsPeriod } from "./rules";
import type { AccountsSummary, CappedRows, ExpenseRow, InvoiceRow, PaymentRow, TaxByKind } from "./types";

/**
 * Read-only queries of the accounts export (commercial.reports; office expense rows also need
 * commercial.office_expenses). Days are calendar days in the platform time zone. Row lists are ordered by date and
 * capped at `limit` (the caller passes accounts.max_rows) with the full count beside them; sums are never capped and
 * always grouped by currency (never added across currencies or converted). Nothing here writes.
 */

const RECEIVED_STATUSES = ["succeeded", "partially_refunded"] as const;

function assertAccountsStaff(ctx: StaffContext, officeBook = false): void {
  if (!staffCan(ctx, ACCOUNTS_EXPORT_PERMISSION)) throw forbidden();
  if (officeBook && !staffCan(ctx, OFFICE_BOOK_PERMISSION)) throw forbidden();
}

const day = (column: AnyColumn, zone: string) => sql<string>`to_char(${column} at time zone ${zone}, 'YYYY-MM-DD')`;
const inPeriod = (column: AnyColumn, zone: string, period: AccountsPeriod) =>
  sql`(${column} at time zone ${zone})::date between ${period.from}::date and ${period.to}::date`;
const sumOf = (expr: SQL) => sql<number>`coalesce(sum(${expr}), 0)::bigint`.mapWith(Number);
const amountSum = (column: AnyColumn) => sumOf(sql`${column}`);

/** Tax per kind summed from the invoice's lines, as recorded (null when the invoice has no tax component). */
const lineTaxes = sql<TaxByKind | null>`(
  select jsonb_object_agg(x.kind, x.amount) from (
    select t->>'kind' as kind, sum((t->>'amountMinor')::bigint) as amount
    from ${invoiceLines} l cross join lateral jsonb_array_elements(l.taxes) t
    where l.invoice_id = ${invoices.id} and t->>'kind' <> 'none'
    group by 1
  ) x
)`;

const cleanTaxes = (value: TaxByKind | null): TaxByKind => {
  const out: TaxByKind = {};
  for (const [kind, amount] of Object.entries(value ?? {})) out[kind as keyof TaxByKind] = Number(amount);
  return out;
};

// ---------------------------------------------------------------------------
// Invoices and credit notes
// ---------------------------------------------------------------------------

function invoicesWhere(zone: string, period: AccountsPeriod): SQL | undefined {
  return and(ne(invoices.status, "draft"), isNotNull(invoices.issuedAt), isNotNull(invoices.code), inPeriod(invoices.issuedAt, zone, period));
}

/** Issued documents of the period (void ones included and marked), oldest first. */
export async function listInvoiceRows(ctx: StaffContext, period: AccountsPeriod, limit: number): Promise<CappedRows<InvoiceRow>> {
  assertAccountsStaff(ctx);
  const zone = platformZone();
  const original = alias(invoices, "original_invoice");
  const where = invoicesWhere(zone, period);
  const [rows, [counted]] = await Promise.all([
    db
      .select({ inv: invoices, date: day(invoices.issuedAt, zone), originalCode: original.code, taxes: lineTaxes })
      .from(invoices)
      .leftJoin(original, eq(original.id, invoices.originalInvoiceId))
      .where(where)
      .orderBy(asc(invoices.issuedAt), asc(invoices.code))
      .limit(limit),
    db.select({ total: count() }).from(invoices).where(where),
  ]);
  return {
    total: counted?.total ?? rows.length,
    items: rows.map(({ inv, date, originalCode, taxes }) => {
      const buyer = inv.buyerSnapshot;
      const taxIdType = buyer?.taxId ? (buyer.taxIdType ? TAX_ID_TYPE_LABELS[buyer.taxIdType] : "Tax ID") : null;
      return {
        id: inv.id,
        date,
        documentType: inv.documentType,
        code: inv.code ?? "",
        originalCode,
        status: inv.status,
        buyerName: buyer?.legalName ?? "",
        buyerTaxId: buyer?.taxId ? `${taxIdType} ${buyer.taxId}` : null,
        buyerTaxIdType: taxIdType,
        buyerTaxIdNumber: buyer?.taxId ?? null,
        placeOfSupply: inv.placeOfSupply,
        taxTreatment: inv.taxTreatment,
        purchaseOrder: inv.purchaseOrderReference,
        currency: inv.currency,
        subtotalMinor: inv.subtotalMinor,
        discountMinor: inv.discountMinor,
        taxMinor: inv.taxMinor,
        totalMinor: inv.totalMinor,
        taxByKind: cleanTaxes(taxes),
        voidReason: inv.status === "void" ? inv.voidReason : null,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Payments received
// ---------------------------------------------------------------------------

function paymentsWhere(zone: string, period: AccountsPeriod): SQL | undefined {
  return and(inArray(payments.status, [...RECEIVED_STATUSES]), isNotNull(payments.receivedAt), inPeriod(payments.receivedAt, zone, period));
}

function upiWhere(zone: string, period: AccountsPeriod): SQL | undefined {
  return and(eq(upiPayments.status, "confirmed"), isNotNull(upiPayments.confirmedAt), inPeriod(upiPayments.confirmedAt, zone, period));
}

function howPaid(provider: keyof typeof PROVIDER_LABELS, method: keyof typeof METHOD_LABELS | null): string {
  if (!method) return PROVIDER_LABELS[provider];
  return provider === "razorpay" || provider === "stripe" ? `${METHOD_LABELS[method]} (${PROVIDER_LABELS[provider]})` : METHOD_LABELS[method];
}

/** Invoice payments (succeeded or partly refunded) and confirmed UPI payments of the period, oldest first. */
export async function listPaymentRows(ctx: StaffContext, period: AccountsPeriod, parts: NonNullable<AccountsParts["payments"]>, limit: number): Promise<CappedRows<PaymentRow>> {
  assertAccountsStaff(ctx);
  const zone = platformZone();
  const payWhere = paymentsWhere(zone, period);
  const upWhere = upiWhere(zone, period);
  const [paid, [paidCount], upi, [upiCount]] = await Promise.all([
    db
      .select({ pay: payments, date: day(payments.receivedAt, zone), invoiceCode: invoices.code, orgName: organizations.name, payerName: users.displayName })
      .from(payments)
      .leftJoin(invoices, eq(invoices.id, payments.invoiceId))
      .leftJoin(organizations, eq(organizations.id, payments.organizationId))
      .leftJoin(users, eq(users.id, payments.payerUserId))
      .where(payWhere)
      .orderBy(asc(payments.receivedAt), asc(payments.code))
      .limit(limit),
    db.select({ total: count() }).from(payments).where(payWhere),
    parts.upi
      ? db
          .select({ upi: upiPayments, date: day(upiPayments.confirmedAt, zone) })
          .from(upiPayments)
          .where(upWhere)
          .orderBy(asc(upiPayments.confirmedAt), asc(upiPayments.receiptNumber))
          .limit(limit)
      : Promise.resolve([]),
    parts.upi ? db.select({ total: count() }).from(upiPayments).where(upWhere) : Promise.resolve([{ total: 0 }]),
  ]);
  const items: PaymentRow[] = [
    ...paid.map(({ pay, date, invoiceCode, orgName, payerName }): PaymentRow => ({
      id: pay.id,
      source: "invoice_payment",
      date,
      number: pay.code,
      party: orgName ?? payerName ?? "",
      invoiceCode,
      purpose: null,
      howPaid: howPaid(pay.provider, pay.method),
      reference: pay.externalReference,
      currency: pay.currency,
      amountMinor: pay.amountMinor,
      refundedMinor: pay.amountRefundedMinor,
      feeMinor: pay.providerFeeMinor,
      status: humanize(pay.status),
    })),
    ...upi.map(({ upi: u, date }): PaymentRow => ({
      id: u.id,
      source: "upi",
      date,
      number: u.receiptNumber ?? "",
      party: u.payerName,
      invoiceCode: null,
      purpose: UPI_PURPOSE_LABELS[u.purpose],
      howPaid: "UPI",
      reference: u.utr,
      currency: u.currency,
      amountMinor: u.amountMinor,
      refundedMinor: 0,
      feeMinor: null,
      status: "Confirmed",
    })),
  ];
  items.sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
  return { items: items.slice(0, limit), total: (paidCount?.total ?? 0) + (upiCount?.total ?? 0) };
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

const officeWhere = (period: AccountsPeriod) => and(isNull(officeExpenses.deletedAt), sql`${officeExpenses.spentOn} between ${period.from}::date and ${period.to}::date`);
const costsWhere = (period: AccountsPeriod) => and(isNull(requirementCosts.deletedAt), sql`${requirementCosts.spentOn} between ${period.from}::date and ${period.to}::date`);

/** Office expense book entries (expenses and petty cash top-ups) and requirement costs of the period, oldest first. */
export async function listExpenseRows(ctx: StaffContext, period: AccountsPeriod, parts: NonNullable<AccountsParts["expenses"]>, limit: number): Promise<CappedRows<ExpenseRow>> {
  assertAccountsStaff(ctx, parts.office);
  const [office, [officeCount], costs, [costsCount]] = await Promise.all([
    parts.office
      ? db
          .select({ e: officeExpenses })
          .from(officeExpenses)
          .where(officeWhere(period))
          .orderBy(asc(officeExpenses.spentOn), asc(officeExpenses.createdAt), asc(officeExpenses.id))
          .limit(limit)
      : Promise.resolve([]),
    parts.office ? db.select({ total: count() }).from(officeExpenses).where(officeWhere(period)) : Promise.resolve([{ total: 0 }]),
    parts.costs
      ? db
          .select({ c: requirementCosts, requirementCode: requirementRequests.code })
          .from(requirementCosts)
          .innerJoin(requirementRequests, eq(requirementRequests.id, requirementCosts.requirementId))
          .where(costsWhere(period))
          .orderBy(asc(requirementCosts.spentOn), asc(requirementCosts.createdAt), asc(requirementCosts.id))
          .limit(limit)
      : Promise.resolve([]),
    parts.costs ? db.select({ total: count() }).from(requirementCosts).where(costsWhere(period)) : Promise.resolve([{ total: 0 }]),
  ]);
  const items: ExpenseRow[] = [
    ...office.map(({ e }): ExpenseRow => {
      const transfer = e.kind === "petty_cash_in";
      return {
        id: e.id,
        source: "office",
        date: e.spentOn,
        number: `EXP-${shortId(e.id)}`,
        transfer,
        whatFor: transfer ? "Cash put into petty cash" : e.category ? OFFICE_EXPENSE_CATEGORY_LABELS[e.category] : "",
        paidTo: e.paidTo ?? "",
        howPaid: e.method ? OFFICE_EXPENSE_METHOD_LABELS[e.method] : null,
        requirementCode: null,
        currency: e.currency,
        amountMinor: e.amountMinor,
        note: e.note,
        hasReceipt: Boolean(e.receiptFileId),
      };
    }),
    ...costs.map(({ c, requirementCode }): ExpenseRow => ({
      id: c.id,
      source: "requirement",
      date: c.spentOn,
      number: `COST-${shortId(c.id)}`,
      transfer: false,
      whatFor: COST_CATEGORY_LABELS[c.category],
      paidTo: c.paidTo,
      howPaid: null,
      requirementCode,
      currency: c.currency,
      amountMinor: c.amountMinor,
      note: c.note,
      hasReceipt: Boolean(c.receiptFileId),
    })),
  ];
  items.sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
  return { items: items.slice(0, limit), total: (officeCount?.total ?? 0) + (costsCount?.total ?? 0) };
}

// ---------------------------------------------------------------------------
// Sums per currency (preview and the "Totals per currency" sheet)
// ---------------------------------------------------------------------------

const empty = <T>() => Promise.resolve([] as T[]);

/** Entries and amounts per currency for every part the viewer may have. Never capped. */
export async function accountsSummary(ctx: StaffContext, period: AccountsPeriod, parts: AccountsParts): Promise<AccountsSummary> {
  assertAccountsStaff(ctx, Boolean(parts.expenses?.office));
  const zone = platformZone();
  const counted = and(invoicesWhere(zone, period), ne(invoices.status, "void"));
  const [docs, docTaxes, [voided], paid, upi, office, costs] = await Promise.all([
    parts.invoices
      ? db
          .select({
            documentType: invoices.documentType,
            currency: invoices.currency,
            entries: count(),
            beforeTaxMinor: sumOf(sql`${invoices.subtotalMinor} - ${invoices.discountMinor}`),
            taxMinor: sumOf(sql`${invoices.taxMinor}`),
            totalMinor: sumOf(sql`${invoices.totalMinor}`),
          })
          .from(invoices)
          .where(counted)
          .groupBy(invoices.documentType, invoices.currency)
      : empty<{ documentType: "invoice" | "credit_note"; currency: string; entries: number; beforeTaxMinor: number; taxMinor: number; totalMinor: number }>(),
    parts.invoices
      ? db.execute<{ document_type: "invoice" | "credit_note"; currency: string; kind: string; amount: string }>(sql`
          select i.document_type, i.currency, t->>'kind' as kind, sum((t->>'amountMinor')::bigint)::text as amount
          from ${invoiceLines} l
          join ${invoices} i on i.id = l.invoice_id
          cross join lateral jsonb_array_elements(l.taxes) t
          where i.status not in ('draft', 'void') and i.code is not null and i.issued_at is not null
            and (i.issued_at at time zone ${zone})::date between ${period.from}::date and ${period.to}::date
            and t->>'kind' <> 'none'
          group by 1, 2, 3
        `)
      : Promise.resolve({ rows: [] as { document_type: "invoice" | "credit_note"; currency: string; kind: string; amount: string }[] }),
    parts.invoices ? db.select({ total: count() }).from(invoices).where(and(invoicesWhere(zone, period), eq(invoices.status, "void"))) : Promise.resolve([{ total: 0 }]),
    parts.payments
      ? db.select({ currency: payments.currency, entries: count(), amountMinor: amountSum(payments.amountMinor) }).from(payments).where(paymentsWhere(zone, period)).groupBy(payments.currency)
      : empty<{ currency: string; entries: number; amountMinor: number }>(),
    parts.payments?.upi
      ? db.select({ currency: upiPayments.currency, entries: count(), amountMinor: amountSum(upiPayments.amountMinor) }).from(upiPayments).where(upiWhere(zone, period)).groupBy(upiPayments.currency)
      : empty<{ currency: string; entries: number; amountMinor: number }>(),
    parts.expenses?.office
      ? db
          .select({ kind: officeExpenses.kind, currency: officeExpenses.currency, entries: count(), amountMinor: amountSum(officeExpenses.amountMinor) })
          .from(officeExpenses)
          .where(officeWhere(period))
          .groupBy(officeExpenses.kind, officeExpenses.currency)
      : empty<{ kind: "expense" | "petty_cash_in"; currency: string; entries: number; amountMinor: number }>(),
    parts.expenses?.costs
      ? db.select({ currency: requirementCosts.currency, entries: count(), amountMinor: amountSum(requirementCosts.amountMinor) }).from(requirementCosts).where(costsWhere(period)).groupBy(requirementCosts.currency)
      : empty<{ currency: string; entries: number; amountMinor: number }>(),
  ]);

  return {
    invoices: docs.map((d) => {
      const taxByKind: TaxByKind = {};
      for (const t of docTaxes.rows) if (t.document_type === d.documentType && t.currency === d.currency) taxByKind[t.kind as keyof TaxByKind] = Number(t.amount);
      return { ...d, taxByKind };
    }),
    voidInvoices: voided?.total ?? 0,
    payments: [...paid.map((p) => ({ source: "invoice_payment" as const, ...p })), ...upi.map((p) => ({ source: "upi" as const, ...p }))],
    expenses: [
      ...office.map(({ kind, ...rest }) => ({ group: kind === "petty_cash_in" ? ("petty_cash_in" as const) : ("office" as const), ...rest })),
      ...costs.map((c) => ({ group: "requirement" as const, ...c })),
    ],
  };
}
