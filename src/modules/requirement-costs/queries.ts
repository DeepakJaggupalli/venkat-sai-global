import "server-only";

import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lte, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { invoices, organizations, requirementCosts, requirementInvoices, requirementRequests, users } from "@/db/schema";
import type { SelectOption } from "@/components/shared/types";
import { formatDate, formatMoney } from "@/lib/format";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { escapeLike } from "@/modules/candidates/profile-rules";
import { getFiles, toFileSummary, type FileSummary } from "@/modules/files";
import type { StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";

import { assertCostsStaff, platformZone } from "./access";
import { NO_EMPLOYER_LABEL } from "./labels";
import { costTotalsByCurrency, netBeforeTax, OPEN_INVOICE_STATUSES, profitByCurrency, revenueByCurrency, toProfitRow, type CostAmount, type ProfitRow } from "./profit";
import { REQUIREMENT_COSTS_READ, REQUIREMENT_COSTS_WRITE, requirementEmployerId } from "./rules";
import type { ProfitReportFilters } from "./schemas";
import type { CostLine, CountedInvoice, EmployerProfitRow, ProfitReport, RequirementCostItem, RequirementMoney, RequirementProfitRow } from "./types";

/**
 * Reads for costs and profit per requirement. Everything needs commercial.reports, the pickers commercial.payments.
 * Every amount is grouped by currency; currencies are never added together or converted.
 */

/** Report rows shown at most (totals are computed separately and are never capped). */
export const PROFIT_REPORT_ROW_LIMIT = 1000;
/** Cost lines in one CSV file. */
export const COST_LINES_EXPORT_LIMIT = 10_000;

const isUuid = (value: string) => z.uuid().safeParse(value).success;

function nonNull<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

async function receiptsById(ids: readonly (string | null)[]): Promise<Map<string, FileSummary>> {
  const files = await getFiles(ids.filter(nonNull));
  return new Map(files.map((file) => [file.id, toFileSummary(file)]));
}

// ---------------------------------------------------------------------------
// One requirement
// ---------------------------------------------------------------------------

const documentColumns = {
  id: invoices.id,
  code: invoices.code,
  documentType: invoices.documentType,
  status: invoices.status,
  currency: invoices.currency,
  issuedAt: invoices.issuedAt,
  organizationId: invoices.organizationId,
  subtotalMinor: invoices.subtotalMinor,
  discountMinor: invoices.discountMinor,
  totalMinor: invoices.totalMinor,
  amountPaidMinor: invoices.amountPaidMinor,
  amountRefundedMinor: invoices.amountRefundedMinor,
};

/** Costs, counted invoices and profit of one requirement; null when it does not exist. */
export async function getRequirementMoney(ctx: StaffContext, requirementId: string): Promise<RequirementMoney | null> {
  assertCostsStaff(ctx, REQUIREMENT_COSTS_READ);
  if (!isUuid(requirementId)) return null;
  const [r] = await db
    .select({
      id: requirementRequests.id,
      code: requirementRequests.code,
      title: requirementRequests.title,
      status: requirementRequests.status,
      organizationId: requirementRequests.organizationId,
      typedOrganizationName: requirementRequests.organizationName,
      organizationName: organizations.name,
      quotedFeeMinor: requirementRequests.quotedFeeMinor,
      quotedFeeCurrency: requirementRequests.quotedFeeCurrency,
    })
    .from(requirementRequests)
    .leftJoin(organizations, eq(organizations.id, requirementRequests.organizationId))
    .where(eq(requirementRequests.id, requirementId))
    .limit(1);
  if (!r) return null;

  const [costRows, linked] = await Promise.all([
    db
      .select({ cost: requirementCosts, createdByName: users.displayName })
      .from(requirementCosts)
      .leftJoin(users, eq(users.id, requirementCosts.createdByUserId))
      .where(and(eq(requirementCosts.requirementId, r.id), isNull(requirementCosts.deletedAt)))
      .orderBy(desc(requirementCosts.spentOn), desc(requirementCosts.createdAt), desc(requirementCosts.id)),
    db
      .select({ ...documentColumns, organizationName: organizations.name })
      .from(requirementInvoices)
      .innerJoin(invoices, eq(invoices.id, requirementInvoices.invoiceId))
      .leftJoin(organizations, eq(organizations.id, invoices.organizationId))
      .where(eq(requirementInvoices.requirementId, r.id))
      .orderBy(asc(requirementInvoices.createdAt), asc(requirementInvoices.id)),
  ]);
  const [creditNotes, receipts] = await Promise.all([
    linked.length
      ? db
          .select({ ...documentColumns, originalInvoiceId: invoices.originalInvoiceId })
          .from(invoices)
          .where(and(eq(invoices.documentType, "credit_note"), inArray(invoices.originalInvoiceId, linked.map((l) => l.id)), notInArray(invoices.status, ["draft", "void"])))
      : Promise.resolve([]),
    receiptsById(costRows.map((c) => c.cost.receiptFileId)),
  ]);

  const costs: RequirementCostItem[] = costRows.map(({ cost, createdByName }) => ({
    id: cost.id,
    category: cost.category,
    amountMinor: cost.amountMinor,
    currency: cost.currency,
    spentOn: cost.spentOn,
    paidTo: cost.paidTo,
    note: cost.note,
    receipt: cost.receiptFileId ? (receipts.get(cost.receiptFileId) ?? null) : null,
    createdByName,
    createdAt: cost.createdAt,
  }));
  const countedInvoices: CountedInvoice[] = linked.map((inv) => ({
    id: inv.id,
    code: inv.code,
    documentType: inv.documentType,
    status: inv.status,
    currency: inv.currency,
    issuedAt: inv.issuedAt,
    organizationName: inv.organizationName,
    netMinor: netBeforeTax(inv),
    creditedMinor: creditNotes.filter((c) => c.originalInvoiceId === inv.id).reduce((total, c) => total + c.subtotalMinor - c.discountMinor, 0),
    totalMinor: inv.totalMinor,
    amountPaidMinor: inv.amountPaidMinor,
    amountRefundedMinor: inv.amountRefundedMinor,
  }));
  const invoiceOrganizationId = requirementEmployerId(r.organizationId, linked.map((l) => l.organizationId));
  const firstInvoiceOrganizationName = linked.find((l) => l.organizationId === invoiceOrganizationId)?.organizationName ?? null;

  return {
    requirement: { id: r.id, code: r.code, title: r.title, status: r.status, organizationId: r.organizationId, quotedFeeMinor: r.quotedFeeMinor, quotedFeeCurrency: r.quotedFeeCurrency },
    employerName: r.organizationName ?? firstInvoiceOrganizationName ?? r.typedOrganizationName,
    invoiceOrganizationId,
    costs,
    invoices: countedInvoices,
    profit: profitByCurrency(costs, revenueByCurrency([...linked, ...creditNotes])),
    costTotals: costTotalsByCurrency(costs),
  };
}

// ---------------------------------------------------------------------------
// Pickers (writers only)
// ---------------------------------------------------------------------------

/**
 * Issued invoices (not drafts, void invoices or credit notes) to live employer organisations that no requirement
 * counts yet, newest first. `organizationId` limits them to the requirement's employer once it is known.
 */
export async function listLinkableInvoiceOptions(ctx: StaffContext, organizationId: string | null): Promise<SelectOption[]> {
  assertCostsStaff(ctx, REQUIREMENT_COSTS_WRITE);
  const zone = platformZone();
  const rows = await db
    .select({ ...documentColumns, organizationName: organizations.name })
    .from(invoices)
    .innerJoin(organizations, eq(organizations.id, invoices.organizationId))
    .where(
      and(
        eq(invoices.documentType, "invoice"),
        notInArray(invoices.status, ["draft", "void"]),
        eq(organizations.type, "employer"),
        isNull(organizations.deletedAt),
        organizationId ? eq(invoices.organizationId, organizationId) : undefined,
        sql`not exists (select 1 from ${requirementInvoices} where ${requirementInvoices.invoiceId} = ${invoices.id})`,
      ),
    )
    .orderBy(desc(invoices.issuedAt), desc(invoices.id))
    .limit(200);
  return rows.map((inv) => ({
    value: inv.id,
    label: [inv.code ?? "Invoice", inv.organizationName, formatDate(inv.issuedAt, { timeZone: zone }), `${formatMoney(netBeforeTax(inv), inv.currency)} before tax`].join(" · "),
  }));
}

/** Requirements a cost can be recorded against (every one except drafts), newest first. */
export async function listCostRequirementOptions(ctx: StaffContext): Promise<SelectOption[]> {
  assertCostsStaff(ctx, REQUIREMENT_COSTS_WRITE);
  const rows = await db
    .select({ id: requirementRequests.id, code: requirementRequests.code, title: requirementRequests.title, employer: sql<string | null>`coalesce(${organizations.name}, ${requirementRequests.organizationName})` })
    .from(requirementRequests)
    .leftJoin(organizations, eq(organizations.id, requirementRequests.organizationId))
    .where(ne(requirementRequests.status, "draft"))
    .orderBy(desc(requirementRequests.createdAt), desc(requirementRequests.id))
    .limit(500);
  return rows.map((r) => ({ value: r.id, label: `${r.code} · ${r.title} · ${r.employer ?? NO_EMPLOYER_LABEL}`, keywords: [r.code] }));
}

/** Currency to preselect: the last one used on this requirement (or anywhere), else the default billing currency. */
export async function defaultCostCurrency(requirementId: string | null): Promise<string> {
  const [last] = await db
    .select({ currency: requirementCosts.currency })
    .from(requirementCosts)
    .where(and(isNull(requirementCosts.deletedAt), requirementId ? eq(requirementCosts.requirementId, requirementId) : undefined))
    .orderBy(desc(requirementCosts.createdAt))
    .limit(1);
  return last?.currency ?? (await getSetting("commercial.default_currency"));
}

// ---------------------------------------------------------------------------
// Profit report (by requirement / by employer)
// ---------------------------------------------------------------------------

type ReportInput = Pick<ProfitReportFilters, "from" | "to" | "org">;

type MoneySums = { revenue: string; costs: string; collected: string; to_collect: string };

const OPEN_STATUSES_SQL = sql.join(
  OPEN_INVOICE_STATUSES.map((s) => sql`${s}`),
  sql`, `,
);
/** Before tax: invoices add, credit notes subtract. */
const REVENUE_SQL = sql`case when i.document_type = 'invoice' then i.subtotal_minor - i.discount_minor else i.discount_minor - i.subtotal_minor end`;
const COLLECTED_SQL = sql`case when i.document_type = 'invoice' then i.amount_paid_minor - i.amount_refunded_minor else 0 end`;
const TO_COLLECT_SQL = sql`case when i.document_type = 'invoice' and i.status in (${OPEN_STATUSES_SQL}) then greatest(i.total_minor - i.amount_paid_minor, 0) else 0 end`;
const DOC_SUMS_SQL = sql`sum(${REVENUE_SQL}) as revenue, sum(${COLLECTED_SQL}) as collected, sum(${TO_COLLECT_SQL}) as to_collect`;
/** Organisation of the first invoice counted for requirement `r` (the employer of a public-form request). */
const FIRST_COUNTED_ORG_SQL = sql`(select fi.organization_id from requirement_invoices fl join invoices fi on fi.id = fl.invoice_id where fl.requirement_id = r.id order by fl.created_at, fl.id limit 1)`;

/** Documents in the period (issue date in the platform time zone); drafts and void documents never count. */
function documentsWhere(input: ReportInput, zone: string): SQL {
  const parts = [sql`i.status not in ('draft', 'void')`];
  if (input.from) parts.push(sql`(i.issued_at at time zone ${zone})::date >= ${input.from}::date`);
  if (input.to) parts.push(sql`(i.issued_at at time zone ${zone})::date <= ${input.to}::date`);
  return sql.join(parts, sql` and `);
}

/** Costs in the period (date paid), removed costs excluded. */
function costsWhere(input: ReportInput): SQL {
  const parts = [sql`c.deleted_at is null`];
  if (input.from) parts.push(sql`c.spent_on >= ${input.from}::date`);
  if (input.to) parts.push(sql`c.spent_on <= ${input.to}::date`);
  return sql.join(parts, sql` and `);
}

function sumsToRow(currency: string, r: MoneySums): ProfitRow {
  return toProfitRow({ currency, revenueMinor: Number(r.revenue), costsMinor: Number(r.costs), collectedMinor: Number(r.collected), toCollectMinor: Number(r.to_collect) });
}

/** Totals per currency of costs and employer documents for the period and employer (not capped by the row limit). */
async function reportTotals(input: ReportInput, zone: string): Promise<ProfitRow[]> {
  const costOrg = input.org ? sql`and coalesce(r.organization_id, ${FIRST_COUNTED_ORG_SQL}) = ${input.org}::uuid` : sql``;
  const docOrg = input.org ? sql`and i.organization_id = ${input.org}::uuid` : sql``;
  const result = await db.execute<MoneySums & { currency: string }>(sql`
    with cost as (
      select c.currency, sum(c.amount_minor) as costs
      from requirement_costs c join requirement_requests r on r.id = c.requirement_id
      where ${costsWhere(input)} ${costOrg}
      group by c.currency
    ), docs as (
      select i.currency, ${DOC_SUMS_SQL}
      from invoices i join organizations o on o.id = i.organization_id
      where o.type = 'employer' and ${documentsWhere(input, zone)} ${docOrg}
      group by i.currency
    )
    select coalesce(c.currency, d.currency) as currency,
      coalesce(d.revenue, 0)::text as revenue, coalesce(c.costs, 0)::text as costs,
      coalesce(d.collected, 0)::text as collected, coalesce(d.to_collect, 0)::text as to_collect
    from cost c full outer join docs d on d.currency = c.currency
    order by 1
  `);
  return result.rows.map((r) => sumsToRow(r.currency, r));
}

/**
 * Profit per requirement and currency in the period, newest requirement first, plus one row per currency for employer
 * invoices that are not counted to any requirement (so the rows add up to the totals).
 */
export async function getRequirementProfitReport(ctx: StaffContext, input: ReportInput): Promise<ProfitReport<RequirementProfitRow>> {
  assertCostsStaff(ctx, REQUIREMENT_COSTS_READ);
  const zone = platformZone();
  const orgFilter = input.org ? sql`where coalesce(r.organization_id, lo.organization_id) = ${input.org}::uuid` : sql``;
  const uncountedOrg = input.org ? sql`and i.organization_id = ${input.org}::uuid` : sql``;
  const [result, uncounted, totals] = await Promise.all([
    db.execute<MoneySums & { requirement_id: string; code: string; title: string; status: RequirementProfitRow["status"]; organization_id: string | null; employer_name: string | null; currency: string }>(sql`
      with cost as (
        select c.requirement_id, c.currency, sum(c.amount_minor) as costs
        from requirement_costs c
        where ${costsWhere(input)}
        group by 1, 2
      ), docs as (
        select l.requirement_id, i.currency, ${DOC_SUMS_SQL}
        from invoices i join requirement_invoices l on l.invoice_id = coalesce(i.original_invoice_id, i.id)
        where ${documentsWhere(input, zone)}
        group by 1, 2
      ), keys as (
        select requirement_id, currency from cost union select requirement_id, currency from docs
      )
      select r.id as requirement_id, r.code, r.title, r.status,
        coalesce(r.organization_id, lo.organization_id) as organization_id,
        coalesce(o.name, lo.name, r.organization_name) as employer_name,
        k.currency,
        coalesce(d.revenue, 0)::text as revenue, coalesce(c.costs, 0)::text as costs,
        coalesce(d.collected, 0)::text as collected, coalesce(d.to_collect, 0)::text as to_collect
      from keys k
      join requirement_requests r on r.id = k.requirement_id
      left join organizations o on o.id = r.organization_id
      left join lateral (
        select fi.organization_id, fo.name
        from requirement_invoices fl join invoices fi on fi.id = fl.invoice_id left join organizations fo on fo.id = fi.organization_id
        where fl.requirement_id = r.id
        order by fl.created_at, fl.id limit 1
      ) lo on true
      left join cost c on c.requirement_id = k.requirement_id and c.currency = k.currency
      left join docs d on d.requirement_id = k.requirement_id and d.currency = k.currency
      ${orgFilter}
      order by r.created_at desc, r.id, k.currency
      limit ${PROFIT_REPORT_ROW_LIMIT + 1}
    `),
    db.execute<MoneySums & { currency: string }>(sql`
      select i.currency, ${DOC_SUMS_SQL}, '0' as costs
      from invoices i join organizations o on o.id = i.organization_id
      where o.type = 'employer' and ${documentsWhere(input, zone)} ${uncountedOrg}
        and not exists (select 1 from requirement_invoices l where l.invoice_id = coalesce(i.original_invoice_id, i.id))
      group by i.currency
      order by i.currency
    `),
    reportTotals(input, zone),
  ]);
  const truncated = result.rows.length > PROFIT_REPORT_ROW_LIMIT;
  const rows: RequirementProfitRow[] = result.rows.slice(0, PROFIT_REPORT_ROW_LIMIT).map((r) => ({
    ...sumsToRow(r.currency, r),
    requirementId: r.requirement_id,
    code: r.code,
    title: r.title,
    status: r.status,
    organizationId: r.organization_id,
    employerName: r.employer_name,
  }));
  for (const u of uncounted.rows) {
    rows.push({ ...sumsToRow(u.currency, u), requirementId: null, code: null, title: null, status: null, organizationId: null, employerName: null });
  }
  return { rows, totals, truncated };
}

/**
 * Profit per employer and currency in the period: every employer invoice, and the costs of each requirement under its
 * employer (own organisation, else the organisation of its first counted invoice, else "No employer account").
 */
export async function getEmployerProfitReport(ctx: StaffContext, input: ReportInput): Promise<ProfitReport<EmployerProfitRow>> {
  assertCostsStaff(ctx, REQUIREMENT_COSTS_READ);
  const zone = platformZone();
  const orgFilter = input.org ? sql`where k.organization_id = ${input.org}::uuid` : sql``;
  const [result, totals] = await Promise.all([
    db.execute<MoneySums & { organization_id: string | null; employer_name: string | null; currency: string; requirements: string }>(sql`
      with req_org as (
        select r.id as requirement_id, coalesce(r.organization_id, ${FIRST_COUNTED_ORG_SQL}) as organization_id
        from requirement_requests r
        where exists (select 1 from requirement_costs rc where rc.requirement_id = r.id and rc.deleted_at is null)
      ), cost as (
        select ro.organization_id, c.currency, sum(c.amount_minor) as costs, count(distinct c.requirement_id) as requirements
        from requirement_costs c join req_org ro on ro.requirement_id = c.requirement_id
        where ${costsWhere(input)}
        group by 1, 2
      ), docs as (
        select i.organization_id, i.currency, ${DOC_SUMS_SQL}
        from invoices i join organizations o on o.id = i.organization_id
        where o.type = 'employer' and ${documentsWhere(input, zone)}
        group by 1, 2
      ), keys as (
        select organization_id, currency from cost union select organization_id, currency from docs
      )
      select k.organization_id, o.name as employer_name, k.currency,
        coalesce(d.revenue, 0)::text as revenue, coalesce(c.costs, 0)::text as costs,
        coalesce(d.collected, 0)::text as collected, coalesce(d.to_collect, 0)::text as to_collect,
        coalesce(c.requirements, 0)::text as requirements
      from keys k
      left join organizations o on o.id = k.organization_id
      left join cost c on c.organization_id is not distinct from k.organization_id and c.currency = k.currency
      left join docs d on d.organization_id = k.organization_id and d.currency = k.currency
      ${orgFilter}
      order by k.organization_id is null, o.name, k.organization_id, k.currency
      limit ${PROFIT_REPORT_ROW_LIMIT + 1}
    `),
    reportTotals(input, zone),
  ]);
  const truncated = result.rows.length > PROFIT_REPORT_ROW_LIMIT;
  const rows = result.rows.slice(0, PROFIT_REPORT_ROW_LIMIT).map((r) => ({
    ...sumsToRow(r.currency, r),
    organizationId: r.organization_id,
    employerName: r.employer_name,
    requirementsWithCosts: Number(r.requirements),
  }));
  return { rows, totals, truncated };
}

// ---------------------------------------------------------------------------
// Cost lines ("All costs" view and CSV)
// ---------------------------------------------------------------------------

type CostLineFilters = Pick<ProfitReportFilters, "from" | "to" | "org" | "category" | "q">;

const firstCountedOrgOf = (requirementId: typeof requirementRequests.id) =>
  sql`(select fi.organization_id from requirement_invoices fl join invoices fi on fi.id = fl.invoice_id where fl.requirement_id = ${requirementId} order by fl.created_at, fl.id limit 1)`;

const employerNameSql = sql<string | null>`coalesce(${organizations.name}, (select fo.name from requirement_invoices fl join invoices fi on fi.id = fl.invoice_id join organizations fo on fo.id = fi.organization_id where fl.requirement_id = ${requirementRequests.id} order by fl.created_at, fl.id limit 1), ${requirementRequests.organizationName})`;

function costLineWhere(filters: CostLineFilters): SQL | undefined {
  const pattern = filters.q ? `%${escapeLike(filters.q)}%` : null;
  return and(
    isNull(requirementCosts.deletedAt),
    filters.from ? gte(requirementCosts.spentOn, filters.from) : undefined,
    filters.to ? lte(requirementCosts.spentOn, filters.to) : undefined,
    filters.category ? eq(requirementCosts.category, filters.category) : undefined,
    filters.org ? sql`coalesce(${requirementRequests.organizationId}, ${firstCountedOrgOf(requirementRequests.id)}) = ${filters.org}::uuid` : undefined,
    pattern ? or(ilike(requirementCosts.paidTo, pattern), ilike(requirementRequests.code, pattern), ilike(requirementRequests.title, pattern)) : undefined,
  );
}

async function selectCostLines(filters: CostLineFilters, limit: number, offset: number): Promise<CostLine[]> {
  const rows = await db
    .select({
      cost: requirementCosts,
      requirementCode: requirementRequests.code,
      requirementTitle: requirementRequests.title,
      employerName: employerNameSql,
      createdByName: users.displayName,
    })
    .from(requirementCosts)
    .innerJoin(requirementRequests, eq(requirementRequests.id, requirementCosts.requirementId))
    .leftJoin(organizations, eq(organizations.id, requirementRequests.organizationId))
    .leftJoin(users, eq(users.id, requirementCosts.createdByUserId))
    .where(costLineWhere(filters))
    .orderBy(desc(requirementCosts.spentOn), desc(requirementCosts.createdAt), desc(requirementCosts.id))
    .limit(limit)
    .offset(offset);
  const receipts = await receiptsById(rows.map((r) => r.cost.receiptFileId));
  return rows.map(({ cost, ...r }) => ({
    id: cost.id,
    requirementId: cost.requirementId,
    requirementCode: r.requirementCode,
    requirementTitle: r.requirementTitle,
    employerName: r.employerName,
    category: cost.category,
    amountMinor: cost.amountMinor,
    currency: cost.currency,
    spentOn: cost.spentOn,
    paidTo: cost.paidTo,
    note: cost.note,
    receipt: cost.receiptFileId ? (receipts.get(cost.receiptFileId) ?? null) : null,
    createdByName: r.createdByName,
    createdAt: cost.createdAt,
  }));
}

/** One page of cost lines (newest date paid first) with the per-currency totals of everything the filters match. */
export async function listCostLines(ctx: StaffContext, filters: CostLineFilters, page: PageQuery): Promise<Paginated<CostLine> & { totals: CostAmount[] }> {
  assertCostsStaff(ctx, REQUIREMENT_COSTS_READ);
  const [items, totalsRows] = await Promise.all([
    selectCostLines(filters, page.pageSize, page.offset),
    db
      .select({ currency: requirementCosts.currency, amount: sql<string>`sum(${requirementCosts.amountMinor})::text`, lines: count() })
      .from(requirementCosts)
      .innerJoin(requirementRequests, eq(requirementRequests.id, requirementCosts.requirementId))
      .leftJoin(organizations, eq(organizations.id, requirementRequests.organizationId))
      .where(costLineWhere(filters))
      .groupBy(requirementCosts.currency)
      .orderBy(asc(requirementCosts.currency)),
  ]);
  const total = totalsRows.reduce((n, t) => n + t.lines, 0);
  return { ...paginated(items, total, page), totals: totalsRows.map((t) => ({ currency: t.currency, amountMinor: Number(t.amount) })) };
}

/** Cost lines for the CSV, capped at `limit`. */
export async function listCostLinesForExport(ctx: StaffContext, filters: CostLineFilters, limit = COST_LINES_EXPORT_LIMIT): Promise<{ items: CostLine[]; truncated: boolean }> {
  assertCostsStaff(ctx, REQUIREMENT_COSTS_READ);
  const rows = await selectCostLines(filters, limit + 1, 0);
  return { items: rows.slice(0, limit), truncated: rows.length > limit };
}
