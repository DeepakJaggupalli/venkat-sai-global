import "server-only";

import { aliasedTable, and, asc, count, desc, eq, gt, inArray, isNull, notInArray, sql, type SQL, type SQLWrapper } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { currencies, dataImportBatches, dataImportRows, leads, organizations, requirementRequests, users } from "@/db/schema";
import type { LeadStatus, RequirementStatus } from "@/db/schema/operations";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { loadCvImportLookups } from "@/modules/operations/cv-import";

import { IMPORT_KIND_PERMISSION, REQUIREMENT_DUPLICATE_DAYS, type DataImportKind } from "./fields";
import { companyAndNameKey, nameKey, type ImportLookups, type LeadDraft, type LeadExisting, type OpenRequirement, type OrgMatch, type RequirementDraft, type RequirementExisting } from "./parse";

/**
 * Import centre reads: lookups for checking a file, what the file may duplicate, the history and one import. History
 * and batch reads are scoped to the kinds the viewer may import (leads.manage / requirements.manage).
 */

const CHUNK = 1000;

type LeadMatchRow = { code: string; phone: string | null; email: string | null; name: string; organizationName: string | null };

function chunks<T>(values: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < values.length; i += CHUNK) out.push(values.slice(i, i + CHUNK));
  return out;
}

/** Same rule as nameKey() in parse.ts: trimmed, spaces collapsed, lower-case. */
function sqlNameKey(column: SQLWrapper): SQL<string> {
  return sql<string>`lower(regexp_replace(trim(${column}), '\\s+', ' ', 'g'))`;
}

/** Kinds of import this staff member may run and see (permission only; switches are checked by callers). */
export function permittedImportKinds(ctx: StaffContext): DataImportKind[] {
  return (Object.keys(IMPORT_KIND_PERMISSION) as DataImportKind[]).filter((k) => staffCan(ctx, IMPORT_KIND_PERMISSION[k]));
}

/** Active trades, countries and currencies for matching the file's text. */
export async function loadImportLookups(tx: DbOrTx = db): Promise<ImportLookups> {
  const [base, currencyRows] = await Promise.all([loadCvImportLookups(tx), tx.select({ code: currencies.code, name: currencies.name }).from(currencies).where(eq(currencies.isActive, true))]);
  return { trades: base.trades, countries: base.countries, currencies: currencyRows, today: base.today };
}

/** Organisations (not deleted) whose name matches one of these companies. */
async function findOrganizations(companies: readonly string[], tx: DbOrTx): Promise<Map<string, OrgMatch[]>> {
  const keys = [...new Set(companies.map(nameKey).filter(Boolean))];
  const out = new Map<string, OrgMatch[]>();
  const key = sqlNameKey(organizations.name);
  for (const part of chunks(keys)) {
    const rows = await tx
      .select({ id: organizations.id, name: organizations.name, type: organizations.type, key })
      .from(organizations)
      .where(and(isNull(organizations.deletedAt), inArray(key, part)));
    for (const r of rows) out.set(r.key, [...(out.get(r.key) ?? []), { id: r.id, name: r.name, type: r.type }]);
  }
  return out;
}

/**
 * Leads that a file's rows may repeat: same phone, same email, or same company and contact name (any status; the
 * oldest lead's code is shown), and the organisations named in the file.
 */
export async function findExistingLeads(drafts: readonly LeadDraft[], tx: DbOrTx = db): Promise<LeadExisting> {
  const phones = [...new Set(drafts.flatMap((d) => (d.phone ? [d.phone] : [])))];
  const emails = [...new Set(drafts.flatMap((d) => (d.email ? [d.email] : [])))];
  const companies = [...new Set(drafts.flatMap((d) => (d.organizationName ? [nameKey(d.organizationName)] : [])))];
  const byPhone = new Map<string, string>();
  const byEmail = new Map<string, string>();
  const byCompanyAndName = new Map<string, string>();
  const columns = { code: leads.code, phone: leads.phone, email: leads.email, name: leads.name, organizationName: leads.organizationName };
  const companyKey = sqlNameKey(leads.organizationName);
  const lookups: Promise<LeadMatchRow[]>[] = [
    ...chunks(phones).map((part) => tx.select(columns).from(leads).where(inArray(leads.phone, part)).orderBy(asc(leads.createdAt))),
    ...chunks(emails).map((part) => tx.select(columns).from(leads).where(inArray(leads.email, part)).orderBy(asc(leads.createdAt))),
    ...chunks(companies).map((part) => tx.select(columns).from(leads).where(inArray(companyKey, part)).orderBy(asc(leads.createdAt))),
  ];
  const [results, orgs] = await Promise.all([Promise.all(lookups), findOrganizations(companies, tx)]);
  const wantedPhones = new Set(phones);
  const wantedEmails = new Set(emails);
  for (const r of results.flat()) {
    if (r.phone && wantedPhones.has(r.phone) && !byPhone.has(r.phone)) byPhone.set(r.phone, r.code);
    if (r.email && wantedEmails.has(r.email) && !byEmail.has(r.email)) byEmail.set(r.email, r.code);
    if (r.organizationName) {
      const pair = companyAndNameKey(r.organizationName, r.name);
      if (!byCompanyAndName.has(pair)) byCompanyAndName.set(pair, r.code);
    }
  }
  return { byPhone, byEmail, byCompanyAndName, orgs };
}

const NOT_OPEN: RequirementStatus[] = ["cancelled", "closed"];

/** Requirements a file's rows may repeat (not cancelled or closed, created in the last year) and the employers named. */
export async function findExistingRequirements(drafts: readonly RequirementDraft[], tx: DbOrTx = db): Promise<RequirementExisting> {
  const companies = [...new Set(drafts.map((d) => nameKey(d.organizationName)).filter(Boolean))];
  const orgs = await findOrganizations(companies, tx);
  const orgIds = [...new Set([...orgs.values()].flat().filter((o) => o.type === "employer").map((o) => o.id))];
  const since = new Date(Date.now() - REQUIREMENT_DUPLICATE_DAYS * 24 * 60 * 60 * 1000);
  const companyKey = sqlNameKey(requirementRequests.organizationName);
  const columns = { code: requirementRequests.code, companyKey, organizationId: requirementRequests.organizationId, titleKey: sqlNameKey(requirementRequests.title), countryCode: requirementRequests.countryCode };
  const open = and(notInArray(requirementRequests.status, NOT_OPEN), gt(requirementRequests.createdAt, since));
  const results = await Promise.all([
    ...chunks(companies).map((part) => tx.select(columns).from(requirementRequests).where(and(open, inArray(companyKey, part))).orderBy(asc(requirementRequests.createdAt))),
    ...chunks(orgIds).map((part) => tx.select(columns).from(requirementRequests).where(and(open, inArray(requirementRequests.organizationId, part))).orderBy(asc(requirementRequests.createdAt))),
  ]);
  const rows: OpenRequirement[] = results.flat().map((r) => ({ code: r.code, companyKey: r.companyKey ?? "", organizationId: r.organizationId, titleKey: r.titleKey, countryCode: r.countryCode }));
  return { open: rows, orgs };
}

// ---------------------------------------------------------------------------
// History and one import
// ---------------------------------------------------------------------------

export type ImportBatchItem = {
  id: string;
  kind: DataImportKind;
  fileName: string;
  totalRows: number;
  createdCount: number;
  skippedCount: number;
  errorCount: number;
  createdByName: string | null;
  createdAt: Date;
  undoneAt: Date | null;
  undoneByName: string | null;
  undoneCount: number | null;
};

const createdBy = aliasedTable(users, "import_created_by");
const undoneBy = aliasedTable(users, "import_undone_by");

const batchColumns = {
  b: dataImportBatches,
  createdByName: createdBy.displayName,
  undoneByName: undoneBy.displayName,
};

function toItem(row: { b: typeof dataImportBatches.$inferSelect; createdByName: string | null; undoneByName: string | null }): ImportBatchItem {
  const { b } = row;
  return {
    id: b.id,
    kind: b.kind,
    fileName: b.fileName,
    totalRows: b.totalRows,
    createdCount: b.createdCount,
    skippedCount: b.skippedCount,
    errorCount: b.errorCount,
    createdByName: row.createdByName,
    createdAt: b.createdAt,
    undoneAt: b.undoneAt,
    undoneByName: row.undoneByName,
    undoneCount: b.undoneCount,
  };
}

/** Import history, newest first, only of the kinds given (the caller passes the kinds the viewer may see). */
export async function listImportBatches(kinds: readonly DataImportKind[], page: PageQuery): Promise<Paginated<ImportBatchItem>> {
  if (!kinds.length) return paginated([], 0, page);
  const where = inArray(dataImportBatches.kind, [...kinds]);
  const [rows, totals] = await Promise.all([
    db
      .select(batchColumns)
      .from(dataImportBatches)
      .leftJoin(createdBy, eq(createdBy.id, dataImportBatches.createdByUserId))
      .leftJoin(undoneBy, eq(undoneBy.id, dataImportBatches.undoneByUserId))
      .where(where)
      .orderBy(desc(dataImportBatches.createdAt), desc(dataImportBatches.id))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ value: count() }).from(dataImportBatches).where(where),
  ]);
  return paginated(rows.map(toItem), totals[0]?.value ?? 0, page);
}

export type ImportedRecord = {
  rowNumber: number;
  id: string;
  code: string;
  /** Lead: contact name; requirement: title. */
  name: string;
  organizationName: string | null;
  status: LeadStatus | RequirementStatus;
};

export type ImportBatchDetail = ImportBatchItem & { records: ImportedRecord[] };

/** One import with the records it created that still exist (records deleted since, or undone, drop out). */
export async function getImportBatch(ctx: StaffContext, id: string): Promise<ImportBatchDetail | null> {
  const kinds = permittedImportKinds(ctx);
  if (!kinds.length) return null;
  const [row] = await db
    .select(batchColumns)
    .from(dataImportBatches)
    .leftJoin(createdBy, eq(createdBy.id, dataImportBatches.createdByUserId))
    .leftJoin(undoneBy, eq(undoneBy.id, dataImportBatches.undoneByUserId))
    .where(and(eq(dataImportBatches.id, id), inArray(dataImportBatches.kind, kinds)))
    .limit(1);
  if (!row) return null;
  const batch = toItem(row);
  const records: ImportedRecord[] =
    batch.kind === "leads"
      ? await db
          .select({ rowNumber: dataImportRows.rowNumber, id: leads.id, code: leads.code, name: leads.name, organizationName: leads.organizationName, status: leads.status })
          .from(dataImportRows)
          .innerJoin(leads, eq(leads.id, dataImportRows.leadId))
          .where(eq(dataImportRows.batchId, id))
          .orderBy(asc(dataImportRows.rowNumber))
      : await db
          .select({
            rowNumber: dataImportRows.rowNumber,
            id: requirementRequests.id,
            code: requirementRequests.code,
            name: requirementRequests.title,
            organizationName: requirementRequests.organizationName,
            status: requirementRequests.status,
          })
          .from(dataImportRows)
          .innerJoin(requirementRequests, eq(requirementRequests.id, dataImportRows.requirementId))
          .where(eq(dataImportRows.batchId, id))
          .orderBy(asc(dataImportRows.rowNumber));
  return { ...batch, records };
}

/** Record ids an import created that still exist (for undo). */
export async function importedRecordIds(batchId: string, tx: DbOrTx = db): Promise<{ leadIds: string[]; requirementIds: string[] }> {
  const rows = await tx.select({ leadId: dataImportRows.leadId, requirementId: dataImportRows.requirementId }).from(dataImportRows).where(eq(dataImportRows.batchId, batchId));
  return {
    leadIds: rows.flatMap((r) => (r.leadId ? [r.leadId] : [])),
    requirementIds: rows.flatMap((r) => (r.requirementId ? [r.requirementId] : [])),
  };
}

/** Used by the page: is this import still inside the undo window? (The service checks again.) */
export function undoOpenUntil(createdAt: Date, undoHours: number): Date {
  return new Date(createdAt.getTime() + undoHours * 60 * 60 * 1000);
}

