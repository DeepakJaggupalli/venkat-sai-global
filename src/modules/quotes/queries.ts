import "server-only";

import { and, asc, count, desc, eq, gte, inArray, lt, ne, notInArray, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db, type DbOrTx } from "@/db";
import { employerContracts, employerQuoteLines, employerQuotes, invoices, organizations, requirementLines, requirementRequests, users } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { env } from "@/lib/env";
import { maskEmail } from "@/lib/format";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { orgCan, staffCan, type OrgContext, type StaffContext } from "@/modules/identity/authz";
import { getSettings } from "@/modules/settings";

import { clampSetting, dateInZone, displayStatus, type QuoteDisplayStatus } from "./rules";
import type { QuoteListFilters } from "./schemas";

/**
 * Reads for quotes. Staff need commercial.view; Employer Portal members need employer.billing.view and see only their
 * organisation's quotes that were sent (never drafts, never the internal note). The employer-facing view (`QuoteView`)
 * is the same for the private link and the portal.
 */

export type QuoteRow = typeof employerQuotes.$inferSelect;
export type QuoteLineRow = typeof employerQuoteLines.$inferSelect;

export type QuoteConfig = { validDays: number; linkDays: number; codeMinutes: number; codeTries: number; standardTerms: string };

/** The Quotes settings, kept inside their bounds (Settings, group "Quotes"). */
export async function quoteConfig(): Promise<QuoteConfig> {
  const s = await getSettings(["quotes.valid_days", "quotes.link_days", "quotes.code_minutes", "quotes.code_tries", "quotes.standard_terms"]);
  return {
    validDays: clampSetting(s["quotes.valid_days"], 1, 180, 30),
    linkDays: clampSetting(s["quotes.link_days"], 7, 365, 90),
    codeMinutes: clampSetting(s["quotes.code_minutes"], 5, 60, 15),
    codeTries: clampSetting(s["quotes.code_tries"], 3, 10, 5),
    standardTerms: typeof s["quotes.standard_terms"] === "string" ? s["quotes.standard_terms"].slice(0, 2000) : "",
  };
}

/** Today at the office (validity dates are calendar days there). */
export function officeToday(now: Date = new Date()): string {
  return dateInZone(env().DEFAULT_TIMEZONE, now);
}

function assertCanView(ctx: StaffContext): void {
  if (!staffCan(ctx, "commercial.view")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

// ---------------------------------------------------------------------------------------------------------------------
// The employer-facing view
// ---------------------------------------------------------------------------------------------------------------------

export type QuoteLineView = Pick<QuoteLineRow, "id" | "kind" | "label" | "workers" | "unitAmountMinor" | "amountMinor" | "requirementLineId">;

export type QuoteView = {
  id: string;
  code: string;
  title: string;
  status: QuoteRow["status"];
  shownStatus: QuoteDisplayStatus;
  currency: string;
  totalMinor: number;
  validUntil: string;
  paymentTermsDays: number | null;
  advanceBasisPoints: number | null;
  replacementDays: number | null;
  terms: string | null;
  taxNote: string | null;
  recipientName: string | null;
  /** Masked: shown on the link page next to "we send a code to". */
  recipientEmailMasked: string | null;
  hasRecipientEmail: boolean;
  organizationId: string | null;
  organizationName: string | null;
  requirement: { id: string; code: string; title: string };
  lines: QuoteLineView[];
  sentAt: Date | null;
  acceptedVia: QuoteRow["acceptedVia"];
  acceptedName: string | null;
  acceptedDesignation: string | null;
  acceptedAt: Date | null;
  declinedAt: Date | null;
  declineReason: string | null;
  withdrawnAt: Date | null;
};

async function linesOf(quoteIds: string[], tx: DbOrTx = db): Promise<Map<string, QuoteLineView[]>> {
  const out = new Map<string, QuoteLineView[]>();
  if (!quoteIds.length) return out;
  const rows = await tx
    .select({
      quoteId: employerQuoteLines.quoteId,
      id: employerQuoteLines.id,
      kind: employerQuoteLines.kind,
      label: employerQuoteLines.label,
      workers: employerQuoteLines.workers,
      unitAmountMinor: employerQuoteLines.unitAmountMinor,
      amountMinor: employerQuoteLines.amountMinor,
      requirementLineId: employerQuoteLines.requirementLineId,
    })
    .from(employerQuoteLines)
    .where(inArray(employerQuoteLines.quoteId, quoteIds))
    .orderBy(asc(employerQuoteLines.sortOrder), asc(employerQuoteLines.createdAt));
  for (const { quoteId, ...line } of rows) {
    const list = out.get(quoteId) ?? [];
    list.push(line);
    out.set(quoteId, list);
  }
  return out;
}

async function loadQuoteRow(where: SQL, tx: DbOrTx = db) {
  const [row] = await tx
    .select({
      quote: employerQuotes,
      requirement: { id: requirementRequests.id, code: requirementRequests.code, title: requirementRequests.title, status: requirementRequests.status, contactPhone: requirementRequests.contactPhone, organizationName: requirementRequests.organizationName },
      organizationName: organizations.name,
    })
    .from(employerQuotes)
    .innerJoin(requirementRequests, eq(requirementRequests.id, employerQuotes.requirementId))
    .leftJoin(organizations, eq(organizations.id, employerQuotes.organizationId))
    .where(where)
    .limit(1);
  return row ?? null;
}

type LoadedQuote = NonNullable<Awaited<ReturnType<typeof loadQuoteRow>>>;

function toView(row: LoadedQuote, lines: QuoteLineView[], today: string): QuoteView {
  const q = row.quote;
  return {
    id: q.id,
    code: q.code,
    title: q.title,
    status: q.status,
    shownStatus: displayStatus(q, today),
    currency: q.currency,
    totalMinor: q.totalMinor,
    validUntil: q.validUntil,
    paymentTermsDays: q.paymentTermsDays,
    advanceBasisPoints: q.advanceBasisPoints,
    replacementDays: q.replacementDays,
    terms: q.terms,
    taxNote: q.taxNote,
    recipientName: q.recipientName,
    recipientEmailMasked: q.recipientEmail ? maskEmail(q.recipientEmail) : null,
    hasRecipientEmail: Boolean(q.recipientEmail),
    organizationId: q.organizationId,
    organizationName: row.organizationName ?? row.requirement.organizationName ?? null,
    requirement: { id: row.requirement.id, code: row.requirement.code, title: row.requirement.title },
    lines,
    sentAt: q.sentAt,
    acceptedVia: q.acceptedVia,
    acceptedName: q.acceptedName,
    acceptedDesignation: q.acceptedDesignation,
    acceptedAt: q.acceptedAt,
    declinedAt: q.declinedAt,
    declineReason: q.declineReason,
    withdrawnAt: q.withdrawnAt,
  };
}

/** The employer-facing view with the raw row (link checks need linkVersion and the code fields). Internal use. */
export async function loadQuoteForLink(quoteId: string, now: Date = new Date(), tx: DbOrTx = db): Promise<{ row: QuoteRow; view: QuoteView } | null> {
  const loaded = await loadQuoteRow(eq(employerQuotes.id, quoteId), tx);
  if (!loaded) return null;
  const lines = (await linesOf([quoteId], tx)).get(quoteId) ?? [];
  return { row: loaded.quote, view: toView(loaded, lines, officeToday(now)) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------------------------------------------------

export type QuoteListItem = {
  id: string;
  code: string;
  title: string;
  shownStatus: QuoteDisplayStatus;
  currency: string;
  totalMinor: number;
  validUntil: string;
  requirementId: string;
  requirementCode: string;
  organizationName: string | null;
  createdAt: Date;
};

function statusFilter(status: QuoteListFilters["status"], today: string): SQL | undefined {
  if (!status) return undefined;
  if (status === "expired") return and(eq(employerQuotes.status, "sent"), lt(employerQuotes.validUntil, today));
  if (status === "sent") return and(eq(employerQuotes.status, "sent"), gte(employerQuotes.validUntil, today));
  return eq(employerQuotes.status, status);
}

/** Quotes, newest first (commercial.view), filtered by status (incl. derived "expired"), organisation or requirement. */
export async function listQuotes(ctx: StaffContext, filters: QuoteListFilters, page: PageQuery): Promise<Paginated<QuoteListItem>> {
  assertCanView(ctx);
  const today = officeToday();
  const where = and(
    statusFilter(filters.status, today),
    filters.organizationId ? eq(employerQuotes.organizationId, filters.organizationId) : undefined,
    filters.requirementId ? eq(employerQuotes.requirementId, filters.requirementId) : undefined,
  );
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: employerQuotes.id,
        code: employerQuotes.code,
        title: employerQuotes.title,
        status: employerQuotes.status,
        currency: employerQuotes.currency,
        totalMinor: employerQuotes.totalMinor,
        validUntil: employerQuotes.validUntil,
        requirementId: employerQuotes.requirementId,
        requirementCode: requirementRequests.code,
        organizationName: organizations.name,
        fallbackOrganization: requirementRequests.organizationName,
        createdAt: employerQuotes.createdAt,
      })
      .from(employerQuotes)
      .innerJoin(requirementRequests, eq(requirementRequests.id, employerQuotes.requirementId))
      .leftJoin(organizations, eq(organizations.id, employerQuotes.organizationId))
      .where(where)
      .orderBy(desc(employerQuotes.createdAt))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ n: count() }).from(employerQuotes).where(where),
  ]);
  const items = rows.map(({ status, fallbackOrganization, organizationName, ...r }) => ({
    ...r,
    organizationName: organizationName ?? fallbackOrganization,
    shownStatus: displayStatus({ status, validUntil: r.validUntil }, today),
  }));
  return paginated(items, Number(total?.n ?? 0), page);
}

/** Organisations that have quotes (list filter). */
export async function quoteOrganizationOptions(ctx: StaffContext): Promise<{ value: string; label: string }[]> {
  assertCanView(ctx);
  const rows = await db
    .selectDistinct({ id: organizations.id, name: organizations.name })
    .from(employerQuotes)
    .innerJoin(organizations, eq(organizations.id, employerQuotes.organizationId))
    .orderBy(asc(organizations.name))
    .limit(300);
  return rows.map((r) => ({ value: r.id, label: r.name }));
}

export type QuoteDetail = {
  view: QuoteView;
  row: QuoteRow;
  requirementStatus: string;
  requirementContactPhone: string | null;
  replaces: { id: string; code: string } | null;
  revisions: { id: string; code: string; status: QuoteRow["status"] }[];
  contract: { id: string; title: string; status: string; startsOn: string | null; reference: string | null } | null;
  invoice: { id: string; code: string | null; status: string; totalMinor: number; currency: string } | null;
  people: { createdBy: string | null; sentBy: string | null; withdrawnBy: string | null };
};

/** One quote for the staff page (commercial.view), or null. */
export async function getQuoteDetail(ctx: StaffContext, quoteId: string): Promise<QuoteDetail | null> {
  assertCanView(ctx);
  const loaded = await loadQuoteRow(eq(employerQuotes.id, quoteId));
  if (!loaded) return null;
  const q = loaded.quote;
  const replacedQuote = alias(employerQuotes, "replaced_quote");
  const [lines, replaces, revisions, contract, invoice, names] = await Promise.all([
    linesOf([q.id]).then((m) => m.get(q.id) ?? []),
    q.replacesQuoteId
      ? db
          .select({ id: replacedQuote.id, code: replacedQuote.code })
          .from(replacedQuote)
          .where(eq(replacedQuote.id, q.replacesQuoteId))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    db.select({ id: employerQuotes.id, code: employerQuotes.code, status: employerQuotes.status }).from(employerQuotes).where(eq(employerQuotes.replacesQuoteId, q.id)).orderBy(asc(employerQuotes.createdAt)),
    q.contractId
      ? db
          .select({ id: employerContracts.id, title: employerContracts.title, status: employerContracts.status, startsOn: employerContracts.startsOn, reference: employerContracts.reference })
          .from(employerContracts)
          .where(eq(employerContracts.id, q.contractId))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    q.advanceInvoiceId
      ? db
          .select({ id: invoices.id, code: invoices.code, status: invoices.status, totalMinor: invoices.totalMinor, currency: invoices.currency })
          .from(invoices)
          .where(eq(invoices.id, q.advanceInvoiceId))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    userNames([q.createdByUserId, q.sentByUserId, q.withdrawnByUserId]),
  ]);
  return {
    view: toView(loaded, lines, officeToday()),
    row: q,
    requirementStatus: loaded.requirement.status,
    requirementContactPhone: loaded.requirement.contactPhone,
    replaces,
    revisions,
    contract,
    invoice,
    people: {
      createdBy: q.createdByUserId ? (names.get(q.createdByUserId) ?? null) : null,
      sentBy: q.sentByUserId ? (names.get(q.sentByUserId) ?? null) : null,
      withdrawnBy: q.withdrawnByUserId ? (names.get(q.withdrawnByUserId) ?? null) : null,
    },
  };
}

async function userNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const list = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!list.length) return new Map();
  const rows = await db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, list));
  return new Map(rows.map((r) => [r.id, r.name]));
}

export type RequirementQuoteItem = { id: string; code: string; title: string; shownStatus: QuoteDisplayStatus; currency: string; totalMinor: number; validUntil: string };

/** The quotes of one requirement, newest first (commercial.view). */
export async function listRequirementQuotes(ctx: StaffContext, requirementId: string): Promise<RequirementQuoteItem[]> {
  assertCanView(ctx);
  const today = officeToday();
  const rows = await db
    .select({ id: employerQuotes.id, code: employerQuotes.code, title: employerQuotes.title, status: employerQuotes.status, currency: employerQuotes.currency, totalMinor: employerQuotes.totalMinor, validUntil: employerQuotes.validUntil })
    .from(employerQuotes)
    .where(eq(employerQuotes.requirementId, requirementId))
    .orderBy(desc(employerQuotes.createdAt))
    .limit(20);
  return rows.map(({ status, ...r }) => ({ ...r, shownStatus: displayStatus({ status, validUntil: r.validUntil }, today) }));
}

export type RequirementForQuote = {
  id: string;
  code: string;
  title: string;
  organizationId: string | null;
  organizationName: string | null;
  contactName: string;
  contactEmail: string | null;
  quotedFeeCurrency: string | null;
  lines: { id: string; roleTitle: string; positions: number }[];
};

/** What a new quote starts from: the requirement, its contact and its trade lines (commercial.view). */
export async function getRequirementForQuote(ctx: StaffContext, requirementId: string): Promise<RequirementForQuote | null> {
  assertCanView(ctx);
  const [r] = await db
    .select({
      id: requirementRequests.id,
      code: requirementRequests.code,
      title: requirementRequests.title,
      organizationId: requirementRequests.organizationId,
      organizationName: organizations.name,
      fallbackOrganization: requirementRequests.organizationName,
      contactName: requirementRequests.contactName,
      contactEmail: requirementRequests.contactEmail,
      quotedFeeCurrency: requirementRequests.quotedFeeCurrency,
    })
    .from(requirementRequests)
    .leftJoin(organizations, eq(organizations.id, requirementRequests.organizationId))
    .where(eq(requirementRequests.id, requirementId))
    .limit(1);
  if (!r) return null;
  const lines = await db
    .select({ id: requirementLines.id, roleTitle: requirementLines.roleTitle, positions: requirementLines.positions })
    .from(requirementLines)
    .where(eq(requirementLines.requirementId, r.id))
    .orderBy(asc(requirementLines.sortOrder));
  const { fallbackOrganization, ...rest } = r;
  return { ...rest, organizationName: r.organizationName ?? fallbackOrganization, lines };
}

/** Open requirements to start a quote from (newest first). */
export async function listRequirementsForNewQuote(ctx: StaffContext, limit = 40): Promise<{ id: string; code: string; title: string; organizationName: string | null; status: string }[]> {
  assertCanView(ctx);
  const rows = await db
    .select({ id: requirementRequests.id, code: requirementRequests.code, title: requirementRequests.title, organizationName: organizations.name, fallbackOrganization: requirementRequests.organizationName, status: requirementRequests.status })
    .from(requirementRequests)
    .leftJoin(organizations, eq(organizations.id, requirementRequests.organizationId))
    .where(notInArray(requirementRequests.status, ["draft", "cancelled", "closed", "filled"]))
    .orderBy(desc(requirementRequests.createdAt))
    .limit(limit);
  return rows.map(({ fallbackOrganization, organizationName, ...r }) => ({ ...r, organizationName: organizationName ?? fallbackOrganization }));
}

// ---------------------------------------------------------------------------------------------------------------------
// Employer Portal
// ---------------------------------------------------------------------------------------------------------------------

function assertMember(ctx: OrgContext<"employer">): void {
  if (!orgCan(ctx, "employer.billing.view")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/** The organisation's quotes that were sent to it (never drafts), newest first. */
export async function listOrgQuotes(ctx: OrgContext<"employer">, page: PageQuery): Promise<Paginated<QuoteListItem>> {
  assertMember(ctx);
  const today = officeToday();
  const where = and(eq(employerQuotes.organizationId, ctx.organization.id), ne(employerQuotes.status, "draft"));
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: employerQuotes.id,
        code: employerQuotes.code,
        title: employerQuotes.title,
        status: employerQuotes.status,
        currency: employerQuotes.currency,
        totalMinor: employerQuotes.totalMinor,
        validUntil: employerQuotes.validUntil,
        requirementId: employerQuotes.requirementId,
        requirementCode: requirementRequests.code,
        createdAt: employerQuotes.createdAt,
      })
      .from(employerQuotes)
      .innerJoin(requirementRequests, eq(requirementRequests.id, employerQuotes.requirementId))
      .where(where)
      .orderBy(desc(employerQuotes.sentAt), desc(employerQuotes.createdAt))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ n: count() }).from(employerQuotes).where(where),
  ]);
  const items = rows.map(({ status, ...r }) => ({ ...r, organizationName: ctx.organization.name, shownStatus: displayStatus({ status, validUntil: r.validUntil }, today) }));
  return paginated(items, Number(total?.n ?? 0), page);
}

/** One of the organisation's sent quotes, or null (another organisation's, a draft or unknown). */
export async function getOrgQuote(ctx: OrgContext<"employer">, quoteId: string): Promise<QuoteView | null> {
  assertMember(ctx);
  const loaded = await loadQuoteRow(and(eq(employerQuotes.id, quoteId), eq(employerQuotes.organizationId, ctx.organization.id), ne(employerQuotes.status, "draft"))!);
  if (!loaded) return null;
  const lines = (await linesOf([quoteId])).get(quoteId) ?? [];
  return toView(loaded, lines, officeToday());
}
