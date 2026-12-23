import "server-only";

import { createHash } from "node:crypto";

import { and, asc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";

import { db, type DbOrTx } from "@/db";
import {
  batches,
  bookingSlots,
  callbackRequests,
  campusDrives,
  countries,
  currencies,
  dataImportBatches,
  dataImportRows,
  documentRequests,
  emigratePermissions,
  employerPapers,
  employerQuotes,
  employerShortlists,
  employerWatchAllowances,
  enquiries,
  internalNotes,
  jobCategories,
  jobs,
  leads,
  partnerAssignments,
  requirementCosts,
  requirementInvoices,
  requirementLines,
  requirementRequests,
  skillAssessments,
  talentLists,
  tasks,
} from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { nextCode } from "@/lib/codes";
import { toMinorUnits } from "@/lib/format";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { assertFeature } from "@/modules/settings/feature-gate";

import { importProblemsWorkbook } from "./errors";
import { IMPORT_KIND_FEATURE, IMPORT_KIND_LABELS, IMPORT_KIND_PERMISSION, IMPORT_MAX_BYTES, IMPORT_PREVIEW_LIMIT, type DataImportKind, type ImportPreview, type ImportResult } from "./fields";
import {
  checkLeadRows,
  checkRequirementRows,
  classifyLeadRows,
  classifyRequirementRows,
  countImportRows,
  readImportWorkbook,
  rowsToImport,
  toImportRowView,
  type CheckedRow,
  type ClassifiedRow,
  type ImportSheet,
  type LeadDraft,
  type RequirementDraft,
} from "./parse";
import { findExistingLeads, findExistingRequirements, importedRecordIds, loadImportLookups } from "./queries";
import { buildImportTemplate } from "./template";

/**
 * Import centre (/admin/imports, admin.import_centre): employers and contacts → Leads (leads.manage, imports.leads)
 * and requirements → Requirements (requirements.manage, imports.requirements).
 *
 *   previewImport — read and check the file: ready rows, possible duplicates, rows with problems. Nothing is written.
 *   runImport     — the same checks again inside one transaction (advisory lock: one import at a time), then insert
 *                   the ready rows and the possible duplicates staff ticked, with a data_import_batches row and one
 *                   data_import_rows row per record; audit "import.run" with counts only.
 *   undoImport    — within imports.undo_hours (imports.undo): delete the records nobody changed since, keep the rest.
 *
 * The workbook lives only in memory for the request: it is never stored. No notifications are sent for imported rows.
 * Imported leads and requirements never get consentToContact (business contacts, legitimate business use).
 */

export type ImportUpload = { data: Uint8Array; name: string };

const INSERT_CHUNK = 250;
/** pg_advisory_xact_lock key for the import centre (the CV import uses its own). */
const IMPORT_LOCK_KEY = 72_310_472;

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** File name for display and as the leads' source detail (no path, no control characters, at most 200 characters). */
function displayFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (clean || "import.xlsx").slice(0, 200);
}

/** Switches (admin.import_centre + the kind's) and the kind's permission, checked by every entry point. */
async function assertKind(ctx: StaffContext, kind: DataImportKind): Promise<void> {
  if (!staffCan(ctx, IMPORT_KIND_PERMISSION[kind])) {
    throw new ActionError(`You do not have permission to import ${IMPORT_KIND_LABELS[kind].toLowerCase()}.`, { code: "forbidden" });
  }
  await assertFeature("admin.import_centre", IMPORT_KIND_FEATURE[kind]);
}

async function limit(key: string, max: number, message: string): Promise<void> {
  const result = await rateLimit(key, max, 60 * 60);
  if (!result.allowed) throw new ActionError(message, { code: "rate_limited" });
}

function assertUpload(upload: ImportUpload): void {
  if (!upload.data.byteLength) throw new ActionError("Choose your Excel file.", { code: "invalid_file", fieldErrors: { file: ["Choose your Excel file"] } });
  if (upload.data.byteLength > IMPORT_MAX_BYTES) {
    throw new ActionError("The file is larger than 4 MB. Split it into smaller files.", { code: "invalid_file", fieldErrors: { file: ["The file is larger than 4 MB"] } });
  }
}

type Checked = { kind: "leads"; sheet: ImportSheet; rows: CheckedRow<LeadDraft>[] } | { kind: "requirements"; sheet: ImportSheet; rows: CheckedRow<RequirementDraft>[] };
type Classified = { kind: "leads"; rows: ClassifiedRow<LeadDraft>[] } | { kind: "requirements"; rows: ClassifiedRow<RequirementDraft>[] };

async function checkFile(kind: DataImportKind, upload: ImportUpload): Promise<Checked> {
  const sheet = await readImportWorkbook(upload.data, kind, await getSetting("imports.max_rows"));
  const lookups = await loadImportLookups();
  return kind === "leads" ? { kind, sheet, rows: checkLeadRows(sheet, lookups) } : { kind, sheet, rows: checkRequirementRows(sheet, lookups) };
}

function draftsOf<D>(rows: readonly CheckedRow<D>[]): D[] {
  return rows.flatMap((r) => (r.draft ? [r.draft] : []));
}

async function classify(checked: Checked, tx: DbOrTx = db): Promise<Classified> {
  if (checked.kind === "leads") return { kind: "leads", rows: classifyLeadRows(checked.rows, await findExistingLeads(draftsOf(checked.rows), tx)) };
  return { kind: "requirements", rows: classifyRequirementRows(checked.rows, await findExistingRequirements(draftsOf(checked.rows), tx)) };
}

/** Step 2: read and check the file. Nothing is written. */
export async function previewImport(ctx: StaffContext, kind: DataImportKind, upload: ImportUpload): Promise<ImportPreview> {
  await assertKind(ctx, kind);
  assertUpload(upload);
  await limit(`imports:check:${ctx.user.id}`, 40, "You have checked many files in a short time. Please wait a few minutes and try again.");
  const checked = await checkFile(kind, upload);
  const { rows } = await classify(checked);
  const lists: ImportPreview["rows"] = { ready: [], duplicate: [], problem: [] };
  for (const r of rows as ClassifiedRow<unknown>[]) if (lists[r.status].length < IMPORT_PREVIEW_LIMIT) lists[r.status].push(toImportRowView(r));
  return {
    kind,
    fileName: displayFileName(upload.name),
    fileHash: sha256(upload.data),
    sheetName: checked.sheet.sheetName,
    headerRow: checked.sheet.headerRow,
    columnsUsed: checked.sheet.columns.map((c) => c.header),
    columnsNotUsed: checked.sheet.columnsNotUsed,
    totalRows: rows.length,
    counts: countImportRows(rows),
    rows: lists,
    previewLimit: IMPORT_PREVIEW_LIMIT,
  };
}

/** "Rows to fix" download: the problem rows of the file with a Problem column. Nothing is stored. */
export async function importProblemsFile(ctx: StaffContext, kind: DataImportKind, upload: ImportUpload): Promise<{ bytes: Uint8Array; rows: number }> {
  await assertKind(ctx, kind);
  assertUpload(upload);
  await limit(`imports:errors:${ctx.user.id}`, 40, "You have downloaded many lists in a short time. Please wait a few minutes and try again.");
  const checked = await checkFile(kind, upload);
  const problems = (checked.rows as CheckedRow<unknown>[]).filter((r) => r.problems.length > 0).map((r) => ({ row: r.row, texts: r.texts, problems: r.problems }));
  return { bytes: await importProblemsWorkbook(kind, displayFileName(upload.name), problems), rows: problems.length };
}

async function insertLeads(tx: DbOrTx, ctx: StaffContext, batchId: string, fileName: string, rows: readonly (ClassifiedRow<LeadDraft> & { draft: LeadDraft })[]): Promise<void> {
  const base = Date.now();
  const values: (typeof leads.$inferInsert)[] = [];
  const rowByCode = new Map<string, number>();
  for (const [i, r] of rows.entries()) {
    const d = r.draft;
    // Distinct, descending timestamps keep the file's order on newest-first lists.
    const at = new Date(base - i);
    const code = await nextCode("LEAD", { tx });
    rowByCode.set(code, r.row);
    values.push({
      code,
      type: d.type,
      source: "import",
      sourceDetail: fileName,
      name: d.name,
      designation: d.designation,
      organizationName: d.organizationName,
      email: d.email,
      phone: d.phone,
      countryCode: d.countryCode,
      city: d.city,
      interest: d.interest,
      notes: d.notes,
      consentToContact: false,
      organizationId: r.organizationId,
      createdByUserId: ctx.user.id,
      createdAt: at,
      updatedAt: at,
    });
  }
  for (let i = 0; i < values.length; i += INSERT_CHUNK) {
    const inserted = await tx
      .insert(leads)
      .values(values.slice(i, i + INSERT_CHUNK))
      .returning({ id: leads.id, code: leads.code });
    await tx.insert(dataImportRows).values(inserted.map((l) => ({ batchId, rowNumber: rowByCode.get(l.code)!, leadId: l.id })));
  }
}

async function insertRequirements(tx: DbOrTx, batchId: string, rows: readonly (ClassifiedRow<RequirementDraft> & { draft: RequirementDraft })[]): Promise<void> {
  const base = Date.now();
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    const part = rows.slice(i, i + INSERT_CHUNK);
    const values: (typeof requirementRequests.$inferInsert)[] = [];
    const byCode = new Map<string, (typeof part)[number]>();
    for (const [j, r] of part.entries()) {
      const d = r.draft;
      const at = new Date(base - i - j);
      const code = await nextCode("REQ", { tx });
      byCode.set(code, r);
      values.push({
        code,
        organizationId: r.organizationId,
        leadId: null,
        // Not the staff member: status changes would otherwise notify them as the requester of every imported row.
        submittedByUserId: null,
        source: "import",
        kind: d.kind,
        title: d.title,
        description: d.description,
        organizationName: d.organizationName,
        contactName: d.contactName,
        contactDesignation: d.contactDesignation,
        contactEmail: d.contactEmail,
        contactPhone: d.contactPhone,
        consentToContact: false,
        countryCode: d.countryCode,
        locations: d.locations,
        totalPositions: d.line.positions,
        joiningBy: d.joiningBy,
        status: "submitted",
        submittedAt: at,
        createdAt: at,
        updatedAt: at,
      });
    }
    const inserted = await tx.insert(requirementRequests).values(values).returning({ id: requirementRequests.id, code: requirementRequests.code, createdAt: requirementRequests.createdAt });
    await tx.insert(requirementLines).values(
      inserted.map((req) => {
        const line = byCode.get(req.code)!.draft.line;
        const currency = line.salaryCurrency;
        return {
          requirementId: req.id,
          sortOrder: 0,
          jobCategoryId: line.jobCategoryId,
          roleTitle: line.roleTitle,
          positions: line.positions,
          experienceMinYears: line.experienceMinYears,
          experienceMaxYears: line.experienceMaxYears,
          // Kept in the currency typed next to it: converted to that currency's minor units only.
          salaryMinMinor: currency && line.salaryMin !== null ? toMinorUnits(line.salaryMin, currency) : null,
          salaryMaxMinor: currency && line.salaryMax !== null ? toMinorUnits(line.salaryMax, currency) : null,
          salaryCurrency: currency,
          salaryPeriod: currency ? line.salaryPeriod : null,
          createdAt: req.createdAt,
          updatedAt: req.createdAt,
        };
      }),
    );
    await tx.insert(dataImportRows).values(inserted.map((req) => ({ batchId, rowNumber: byCode.get(req.code)!.row, requirementId: req.id })));
  }
}

/**
 * Step 3: import the ready rows and the ticked possible duplicates, all or nothing. `expectedFileHash` (from the
 * check) makes sure the file imported is the file that was checked.
 */
export async function runImport(ctx: StaffContext, kind: DataImportKind, upload: ImportUpload, opts: { keepRows: readonly number[]; expectedFileHash?: string | null }): Promise<ImportResult> {
  await assertKind(ctx, kind);
  assertUpload(upload);
  if (opts.expectedFileHash && opts.expectedFileHash !== sha256(upload.data)) {
    throw new ActionError("This file changed after you checked it. Choose it again and press Check file.", { code: "file_changed" });
  }
  await limit(`imports:run:${ctx.user.id}`, 15, "You have imported many files in a short time. Please wait a few minutes and try again.");
  const checked = await checkFile(kind, upload);
  const fileName = displayFileName(upload.name);
  const keep = new Set(opts.keepRows);

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${IMPORT_LOCK_KEY})`);
    const classified = await classify(checked, tx);
    const counts = countImportRows(classified.rows);
    const total = classified.rows.length;
    const plan = classified.kind === "leads" ? { kind: "leads" as const, rows: rowsToImport(classified.rows, keep) } : { kind: "requirements" as const, rows: rowsToImport(classified.rows, keep) };
    const created = plan.rows.length;
    const keptDuplicates = (plan.rows as { status: string }[]).filter((r) => r.status === "duplicate").length;

    const [batch] = await tx
      .insert(dataImportBatches)
      .values({ kind, fileName, totalRows: total, createdCount: created, skippedCount: total - created, errorCount: counts.problem, createdByUserId: ctx.user.id })
      .returning({ id: dataImportBatches.id });
    if (plan.kind === "leads") await insertLeads(tx, ctx, batch!.id, fileName, plan.rows);
    else await insertRequirements(tx, batch!.id, plan.rows);

    // Counts only: no names, phones or file name in the audit trail.
    await audit({
      action: "import.run",
      entityType: "data_import_batch",
      entityId: batch!.id,
      actorUserId: ctx.user.id,
      metadata: { kind, totalRows: total, created, keptDuplicates, skipped: total - created, problems: counts.problem, possibleDuplicates: counts.duplicate },
      tx,
    });
    return { batchId: batch!.id, kind, fileName, totalRows: total, created, skipped: total - created, keptDuplicates, counts };
  });
}

// ---------------------------------------------------------------------------
// Undo
// ---------------------------------------------------------------------------

/** "no row of `table` points at `target`" (a record linked to anything since the import is kept). */
function notLinked(table: PgTable, column: AnyPgColumn, target: AnyPgColumn): SQL {
  return sql`not exists (select 1 from ${table} where ${column} = ${target})`;
}

/** Leads still exactly as imported: status new, never edited, contacted, assigned, converted, noted or linked. */
function untouchedLead(): SQL {
  return and(
    eq(leads.status, "new"),
    sql`${leads.updatedAt} = ${leads.createdAt}`,
    isNull(leads.assignedToUserId),
    isNull(leads.lastContactedAt),
    isNull(leads.convertedAt),
    notLinked(requirementRequests, requirementRequests.leadId, leads.id),
    notLinked(enquiries, enquiries.leadId, leads.id),
    notLinked(callbackRequests, callbackRequests.leadId, leads.id),
    notLinked(internalNotes, internalNotes.entityId, leads.id),
    notLinked(tasks, tasks.relatedId, leads.id),
  )!;
}

/** Requirements still exactly as imported: submitted, never edited, one unchanged line, nothing linked to them. */
function untouchedRequirement(): SQL {
  const id = requirementRequests.id;
  return and(
    eq(requirementRequests.status, "submitted"),
    sql`${requirementRequests.updatedAt} = ${requirementRequests.createdAt}`,
    isNull(requirementRequests.approvalRequestId),
    isNull(requirementRequests.assignedToUserId),
    isNull(requirementRequests.quotedFeeMinor),
    isNull(requirementRequests.internalNotes),
    sql`(select count(*) from ${requirementLines} where ${requirementLines.requirementId} = ${id}) = 1`,
    sql`not exists (select 1 from ${requirementLines} where ${requirementLines.requirementId} = ${id} and (${requirementLines.updatedAt} <> ${requirementLines.createdAt} or ${requirementLines.jobId} is not null or ${requirementLines.filledCount} > 0))`,
    notLinked(jobs, jobs.requirementId, id),
    notLinked(bookingSlots, bookingSlots.requirementId, id),
    notLinked(emigratePermissions, emigratePermissions.requirementId, id),
    notLinked(documentRequests, documentRequests.requirementId, id),
    notLinked(employerPapers, employerPapers.requirementId, id),
    notLinked(employerQuotes, employerQuotes.requirementId, id),
    notLinked(employerShortlists, employerShortlists.requirementId, id),
    notLinked(employerWatchAllowances, employerWatchAllowances.requirementId, id),
    notLinked(talentLists, talentLists.requirementId, id),
    notLinked(partnerAssignments, partnerAssignments.requirementId, id),
    notLinked(requirementCosts, requirementCosts.requirementId, id),
    notLinked(requirementInvoices, requirementInvoices.requirementId, id),
    notLinked(batches, batches.requirementId, id),
    notLinked(skillAssessments, skillAssessments.requirementId, id),
    notLinked(campusDrives, campusDrives.requirementId, id),
    notLinked(internalNotes, internalNotes.entityId, id),
    notLinked(tasks, tasks.relatedId, id),
  )!;
}

export type UndoImportResult = { removed: number; kept: number; kind: DataImportKind };

/**
 * Undo an import within imports.undo_hours (imports.undo): deletes only the records nobody has changed since the
 * import (see untouchedLead / untouchedRequirement) and reports the ones kept. One undo per import.
 */
export async function undoImport(ctx: StaffContext, batchId: string): Promise<UndoImportResult> {
  await assertFeature("admin.import_centre", "imports.undo");
  const undoHours = await getSetting("imports.undo_hours");
  return db.transaction(async (tx) => {
    const [batch] = await tx.select().from(dataImportBatches).where(eq(dataImportBatches.id, batchId)).for("update").limit(1);
    if (!batch) throw new ActionError("Import not found.", { code: "not_found" });
    await assertKind(ctx, batch.kind);
    if (batch.undoneAt) throw new ActionError("This import was already undone.", { code: "already_undone" });
    if (Date.now() > batch.createdAt.getTime() + undoHours * 60 * 60 * 1000) {
      throw new ActionError(`An import can be undone for ${undoHours} ${undoHours === 1 ? "hour" : "hours"} only. Remove the records one by one instead.`, { code: "undo_closed" });
    }
    const { leadIds, requirementIds } = await importedRecordIds(batchId, tx);
    let removed = 0;
    if (batch.kind === "leads") {
      for (let i = 0; i < leadIds.length; i += INSERT_CHUNK) {
        const gone = await tx
          .delete(leads)
          .where(and(inArray(leads.id, leadIds.slice(i, i + INSERT_CHUNK)), untouchedLead()))
          .returning({ id: leads.id });
        removed += gone.length;
      }
    } else {
      for (let i = 0; i < requirementIds.length; i += INSERT_CHUNK) {
        const gone = await tx
          .delete(requirementRequests)
          .where(and(inArray(requirementRequests.id, requirementIds.slice(i, i + INSERT_CHUNK)), untouchedRequirement()))
          .returning({ id: requirementRequests.id });
        removed += gone.length;
      }
    }
    const kept = (batch.kind === "leads" ? leadIds.length : requirementIds.length) - removed;
    await tx.update(dataImportBatches).set({ undoneAt: new Date(), undoneByUserId: ctx.user.id, undoneCount: removed }).where(eq(dataImportBatches.id, batchId));
    await audit({ action: "import.undone", entityType: "data_import_batch", entityId: batchId, actorUserId: ctx.user.id, metadata: { kind: batch.kind, removed, kept }, tx });
    return { removed, kept, kind: batch.kind };
  });
}

// ---------------------------------------------------------------------------
// Template
// ---------------------------------------------------------------------------

/** Step 1: the blank template of one kind with today's trades, destination countries and currencies. */
export async function importTemplate(ctx: StaffContext, kind: DataImportKind): Promise<Uint8Array> {
  await assertKind(ctx, kind);
  const [trades, destinations, currencyRows, maxRows] = await Promise.all([
    db.select({ name: jobCategories.name }).from(jobCategories).where(eq(jobCategories.isActive, true)).orderBy(asc(jobCategories.sortOrder), asc(jobCategories.name)),
    db
      .select({ name: countries.name })
      .from(countries)
      .where(and(eq(countries.isActive, true), eq(countries.isDestination, true)))
      .orderBy(asc(countries.sortOrder), asc(countries.name)),
    db.select({ code: currencies.code }).from(currencies).where(eq(currencies.isActive, true)).orderBy(asc(currencies.code)),
    getSetting("imports.max_rows"),
  ]);
  return buildImportTemplate(kind, { trades: trades.map((t) => t.name), countries: destinations.map((c) => c.name), currencies: currencyRows.map((c) => c.code) }, maxRows);
}
