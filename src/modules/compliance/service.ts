import "server-only";

import { and, eq, isNull, ne } from "drizzle-orm";

import type { PlatformPermission } from "@/config/permissions";
import { db, type DbOrTx } from "@/db";
import { complianceItems, currencies, emigratePermissions, employerPapers, requirementRequests } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { requireUploadedFile, softDeleteFile } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { assertAssignableStaff } from "@/modules/operations/internal";
import { conflictError, invalidStateError, notFoundError, validationError, withConstraintMessages } from "@/modules/organizations/errors";
import { parseCostAmount } from "@/modules/requirement-costs/rules";

import { COMPLIANCE_MANAGE, COMPLIANCE_VIEW, EMIGRATE_MANAGE } from "./labels";
import { businessToday } from "./queries";
import { nextDueOn, shiftDays } from "./rules";
import type { ComplianceItemDoneInput, ComplianceItemSaveInput, EmigratePermissionSaveInput } from "./schemas";

/**
 * Writes of the compliance tracker. Company dates need settings.manage; eMigrate permissions need requirements.manage.
 * Every write loads the row by id (never trusting ids from the form), runs in one transaction and is audited with
 * kinds, dates, statuses and file ids only (never notes). Removed rows keep their row (deletedAt); their files are
 * soft-deleted, as are files replaced on edit. Nothing here changes a requirement or sends anything outside the office.
 */

function need(ctx: StaffContext, permission: PlatformPermission): void {
  if (!staffCan(ctx, permission)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

function fieldError(field: string, message: string): ActionError {
  return validationError(message, { [field]: [message] });
}

// ---------------------------------------------------------------------------------------------------------------------
// Company compliance calendar
// ---------------------------------------------------------------------------------------------------------------------

const itemConstraints = (): Record<string, ActionError> => ({
  compliance_items_title_chk: fieldError("title", "Use up to 160 characters"),
  compliance_items_text_chk: validationError("A reference, issuing office or note is too long."),
  compliance_items_remind_chk: fieldError("remindDaysBefore", "Enter 0 to 365 days"),
  compliance_items_amount_chk: fieldError("amount", "Enter the amount with its currency, or clear both"),
  compliance_items_url_chk: fieldError("officialUrl", "Enter the full address of the official page, starting with https://"),
});

async function itemAmount(tx: DbOrTx, input: Pick<ComplianceItemSaveInput, "amount" | "currency">): Promise<{ amountMinor: number | null; currency: string | null }> {
  if (!input.amount || !input.currency) return { amountMinor: null, currency: null };
  const [currency] = await tx.select({ code: currencies.code, minorUnits: currencies.minorUnits, isActive: currencies.isActive }).from(currencies).where(eq(currencies.code, input.currency)).limit(1);
  if (!currency?.isActive) throw fieldError("currency", "Choose a currency from the list");
  const parsed = parseCostAmount(input.amount, currency.minorUnits);
  if (!parsed.ok) throw fieldError("amount", parsed.error);
  return { amountMinor: parsed.minor, currency: currency.code };
}

async function itemOwner(tx: DbOrTx, ownerUserId: string | undefined): Promise<string | null> {
  if (!ownerUserId) return null;
  try {
    return (await assertAssignableStaff(ownerUserId, COMPLIANCE_VIEW, tx)).id;
  } catch {
    throw fieldError("ownerUserId", "Choose an active team member who can open the compliance calendar");
  }
}

async function loadLiveItem(tx: DbOrTx, id: string) {
  const [item] = await tx
    .select()
    .from(complianceItems)
    .where(and(eq(complianceItems.id, id), isNull(complianceItems.deletedAt)))
    .for("update")
    .limit(1);
  if (!item) throw notFoundError("This date could not be found. It may have been removed.");
  return item;
}

const TRACKED_ITEM = ["kind", "title", "reference", "authority", "dueOn", "remindDaysBefore", "repeat", "amountMinor", "currency", "officialUrl", "ownerUserId", "notes", "fileId"] as const;

/** Add a compliance date, or edit one (`id`). Its status changes only through done, not needed and remove. */
export async function saveComplianceItem(ctx: StaffContext, input: ComplianceItemSaveInput): Promise<{ id: string }> {
  need(ctx, COMPLIANCE_MANAGE);
  return withConstraintMessages(
    () =>
      db.transaction(async (tx) => {
        const existing = input.id ? await loadLiveItem(tx, input.id) : null;
        const fileId = input.fileId ?? null;
        if (fileId && fileId !== existing?.fileId) {
          await requireUploadedFile(fileId, { purposes: ["compliance_document"], ownerUserId: ctx.user.id }, tx);
          const [used] = await tx.select({ id: complianceItems.id }).from(complianceItems).where(eq(complianceItems.fileId, fileId)).limit(1);
          if (used) throw conflictError("This file is already used for another date. Upload it again.", { fileId: ["Upload the file again"] });
        }
        const values = {
          kind: input.kind,
          title: input.title,
          reference: input.reference ?? null,
          authority: input.authority ?? null,
          dueOn: input.dueOn,
          remindDaysBefore: input.remindDaysBefore ?? null,
          repeat: input.repeat,
          ...(await itemAmount(tx, input)),
          officialUrl: input.officialUrl ?? null,
          ownerUserId: await itemOwner(tx, input.ownerUserId),
          notes: input.notes ?? null,
          fileId,
        };
        const facts = { kind: values.kind, dueOn: values.dueOn, repeat: values.repeat, ownerUserId: values.ownerUserId, fileId };

        if (existing) {
          const changed = TRACKED_ITEM.filter((k) => values[k] !== existing[k]);
          if (changed.length) await tx.update(complianceItems).set({ ...values, updatedByUserId: ctx.user.id, updatedAt: new Date() }).where(eq(complianceItems.id, existing.id));
          if (existing.fileId && existing.fileId !== fileId) await softDeleteFile(existing.fileId, { actorUserId: ctx.user.id, reason: "Compliance document replaced", tx });
          await audit({ action: "compliance_item.updated", entityType: "compliance_item", entityId: existing.id, actorUserId: ctx.user.id, metadata: { ...facts, status: existing.status, changed }, tx });
          return { id: existing.id };
        }
        const [created] = await tx
          .insert(complianceItems)
          .values({ ...values, createdByUserId: ctx.user.id, updatedByUserId: ctx.user.id })
          .returning({ id: complianceItems.id });
        await audit({ action: "compliance_item.created", entityType: "compliance_item", entityId: created!.id, actorUserId: ctx.user.id, metadata: facts, tx });
        return { id: created!.id };
      }),
    itemConstraints(),
  );
}

/**
 * Mark an open date done on `doneOn` (not later than tomorrow in the business time zone). A repeating item makes its
 * next date once (same details, no file, no notes, reminders watched afresh); the owner can change that date.
 */
export async function markComplianceItemDone(ctx: StaffContext, input: ComplianceItemDoneInput): Promise<{ nextId: string | null; nextDueOn: string | null }> {
  need(ctx, COMPLIANCE_MANAGE);
  if (input.doneOn > shiftDays(businessToday(), 1)) throw fieldError("doneOn", "The date it was done cannot be in the future");
  return db.transaction(async (tx) => {
    const item = await loadLiveItem(tx, input.id);
    if (item.status !== "open") throw invalidStateError("This date is already closed.");
    await tx
      .update(complianceItems)
      .set({ status: "done", doneOn: input.doneOn, doneByUserId: ctx.user.id, updatedByUserId: ctx.user.id, updatedAt: new Date() })
      .where(eq(complianceItems.id, item.id));

    const next = nextDueOn(item.dueOn, item.repeat);
    let nextId: string | null = null;
    if (next) {
      const [already] = await tx
        .select({ id: complianceItems.id })
        .from(complianceItems)
        .where(and(eq(complianceItems.previousItemId, item.id), isNull(complianceItems.deletedAt)))
        .limit(1);
      if (!already) {
        const [created] = await tx
          .insert(complianceItems)
          .values({
            kind: item.kind,
            title: item.title,
            reference: item.reference,
            authority: item.authority,
            dueOn: next,
            remindDaysBefore: item.remindDaysBefore,
            repeat: item.repeat,
            amountMinor: item.amountMinor,
            currency: item.currency,
            officialUrl: item.officialUrl,
            ownerUserId: item.ownerUserId,
            previousItemId: item.id,
            createdByUserId: ctx.user.id,
            updatedByUserId: ctx.user.id,
          })
          .returning({ id: complianceItems.id });
        nextId = created!.id;
      }
    }
    await audit({
      action: "compliance_item.done",
      entityType: "compliance_item",
      entityId: item.id,
      actorUserId: ctx.user.id,
      metadata: { kind: item.kind, dueOn: item.dueOn, doneOn: input.doneOn, repeat: item.repeat, nextItemId: nextId, nextDueOn: nextId ? next : null },
      tx,
    });
    return { nextId, nextDueOn: nextId ? next : null };
  });
}

/** Staff decided an open date does not apply this time (no next date is made). */
export async function markComplianceItemNotNeeded(ctx: StaffContext, id: string): Promise<void> {
  need(ctx, COMPLIANCE_MANAGE);
  await db.transaction(async (tx) => {
    const item = await loadLiveItem(tx, id);
    if (item.status !== "open") throw invalidStateError("This date is already closed.");
    await tx.update(complianceItems).set({ status: "not_needed", updatedByUserId: ctx.user.id, updatedAt: new Date() }).where(eq(complianceItems.id, item.id));
    await audit({ action: "compliance_item.not_needed", entityType: "compliance_item", entityId: item.id, actorUserId: ctx.user.id, metadata: { kind: item.kind, dueOn: item.dueOn }, tx });
  });
}

/** Remove a date entered by mistake: it leaves the calendar and the reminders; the row stays for the audit trail. */
export async function removeComplianceItem(ctx: StaffContext, id: string): Promise<void> {
  need(ctx, COMPLIANCE_MANAGE);
  await db.transaction(async (tx) => {
    const item = await loadLiveItem(tx, id);
    const now = new Date();
    await tx.update(complianceItems).set({ deletedAt: now, updatedAt: now, updatedByUserId: ctx.user.id }).where(eq(complianceItems.id, item.id));
    if (item.fileId) await softDeleteFile(item.fileId, { actorUserId: ctx.user.id, reason: "Compliance date removed", tx });
    await audit({
      action: "compliance_item.removed",
      entityType: "compliance_item",
      entityId: item.id,
      actorUserId: ctx.user.id,
      metadata: { kind: item.kind, dueOn: item.dueOn, status: item.status, fileId: item.fileId },
      tx,
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// eMigrate permissions
// ---------------------------------------------------------------------------------------------------------------------

const permissionConstraints = (): Record<string, ActionError> => ({
  emigrate_permissions_demand_chk: fieldError("demandReference", "Use up to 80 characters"),
  emigrate_permissions_number_chk: fieldError("permissionNumber", "Use up to 80 characters"),
  emigrate_permissions_workers_chk: fieldError("approvedWorkers", "Enter 1 to 10000"),
  emigrate_permissions_dates_chk: fieldError("approvedOn", "The approval date cannot be before the date applied"),
  emigrate_permissions_valid_chk: fieldError("validUntil", "The validity cannot end before the approval date"),
  emigrate_permissions_notes_chk: fieldError("notes", "Use up to 1000 characters"),
});

async function loadRequirement(tx: DbOrTx, id: string): Promise<{ id: string; organizationId: string | null }> {
  const [row] = await tx.select({ id: requirementRequests.id, organizationId: requirementRequests.organizationId }).from(requirementRequests).where(eq(requirementRequests.id, id)).limit(1);
  if (!row) throw notFoundError("This requirement could not be found.");
  return row;
}

/** A scan the caller uploaded as an employer paper, not linked to an employer paper or another permission. */
async function claimPermissionFile(tx: DbOrTx, ctx: StaffContext, fileId: string, permissionId: string | null): Promise<void> {
  await requireUploadedFile(fileId, { purposes: ["employer_paper"], ownerUserId: ctx.user.id }, tx);
  const [paper] = await tx.select({ id: employerPapers.id }).from(employerPapers).where(eq(employerPapers.fileId, fileId)).limit(1);
  const [other] = await tx
    .select({ id: emigratePermissions.id })
    .from(emigratePermissions)
    .where(permissionId ? and(eq(emigratePermissions.fileId, fileId), ne(emigratePermissions.id, permissionId)) : eq(emigratePermissions.fileId, fileId))
    .limit(1);
  if (paper || other) throw conflictError("This file is already used for another paper or permission. Upload it again.", { fileId: ["Upload the file again"] });
}

const TRACKED_PERMISSION = ["demandReference", "permissionNumber", "status", "appliedOn", "approvedOn", "validUntil", "approvedWorkers", "employerPaperId", "fileId", "notes"] as const;

/** Add an eMigrate permission to a requirement, or edit one (`id`, on the same requirement). */
export async function saveEmigratePermission(ctx: StaffContext, input: EmigratePermissionSaveInput): Promise<{ id: string; requirementId: string }> {
  need(ctx, EMIGRATE_MANAGE);
  return withConstraintMessages(
    () =>
      db.transaction(async (tx) => {
        const requirement = await loadRequirement(tx, input.requirementId);
        const existing = input.id
          ? ((
              await tx
                .select()
                .from(emigratePermissions)
                .where(and(eq(emigratePermissions.id, input.id), eq(emigratePermissions.requirementId, requirement.id), isNull(emigratePermissions.deletedAt)))
                .for("update")
                .limit(1)
            )[0] ?? null)
          : null;
        if (input.id && !existing) throw notFoundError("This permission could not be found. It may have been removed.");

        if (input.employerPaperId && input.employerPaperId !== existing?.employerPaperId) {
          const [paper] = await tx
            .select({ id: employerPapers.id })
            .from(employerPapers)
            .where(and(eq(employerPapers.id, input.employerPaperId), eq(employerPapers.requirementId, requirement.id), eq(employerPapers.kind, "demand_letter")))
            .limit(1);
          if (!paper) throw fieldError("employerPaperId", "Choose a demand letter of this requirement");
        }
        const fileId = input.fileId ?? null;
        if (fileId && fileId !== existing?.fileId) await claimPermissionFile(tx, ctx, fileId, existing?.id ?? null);

        const values = {
          demandReference: input.demandReference,
          permissionNumber: input.permissionNumber ?? null,
          status: input.status,
          appliedOn: input.appliedOn ?? null,
          approvedOn: input.approvedOn ?? null,
          validUntil: input.validUntil ?? null,
          approvedWorkers: input.approvedWorkers ?? null,
          employerPaperId: input.employerPaperId ?? null,
          fileId,
          notes: input.notes ?? null,
        };
        const facts = { requirementId: requirement.id, status: values.status, validUntil: values.validUntil, approvedWorkers: values.approvedWorkers, employerPaperId: values.employerPaperId, fileId };

        if (existing) {
          const changed = TRACKED_PERMISSION.filter((k) => values[k] !== existing[k]);
          if (changed.length) await tx.update(emigratePermissions).set({ ...values, updatedByUserId: ctx.user.id, updatedAt: new Date() }).where(eq(emigratePermissions.id, existing.id));
          if (existing.fileId && existing.fileId !== fileId) await softDeleteFile(existing.fileId, { actorUserId: ctx.user.id, reason: "eMigrate permission scan replaced", tx });
          await audit({
            action: "emigrate_permission.updated",
            entityType: "emigrate_permission",
            entityId: existing.id,
            organizationId: requirement.organizationId,
            actorUserId: ctx.user.id,
            metadata: { ...facts, changed },
            tx,
          });
          return { id: existing.id, requirementId: requirement.id };
        }
        const [created] = await tx
          .insert(emigratePermissions)
          .values({ ...values, requirementId: requirement.id, createdByUserId: ctx.user.id, updatedByUserId: ctx.user.id })
          .returning({ id: emigratePermissions.id });
        await audit({ action: "emigrate_permission.created", entityType: "emigrate_permission", entityId: created!.id, organizationId: requirement.organizationId, actorUserId: ctx.user.id, metadata: facts, tx });
        return { id: created!.id, requirementId: requirement.id };
      }),
    permissionConstraints(),
  );
}

/** Remove a permission recorded by mistake; the row stays for the audit trail and its scan stops opening. */
export async function removeEmigratePermission(ctx: StaffContext, id: string): Promise<{ requirementId: string }> {
  need(ctx, EMIGRATE_MANAGE);
  return db.transaction(async (tx) => {
    const now = new Date();
    const [removed] = await tx
      .update(emigratePermissions)
      .set({ deletedAt: now, updatedAt: now, updatedByUserId: ctx.user.id })
      .where(and(eq(emigratePermissions.id, id), isNull(emigratePermissions.deletedAt)))
      .returning();
    if (!removed) throw notFoundError("This permission could not be found. It may have been removed already.");
    const requirement = await loadRequirement(tx, removed.requirementId);
    if (removed.fileId) await softDeleteFile(removed.fileId, { actorUserId: ctx.user.id, reason: "eMigrate permission removed", tx });
    await audit({
      action: "emigrate_permission.removed",
      entityType: "emigrate_permission",
      entityId: removed.id,
      organizationId: requirement.organizationId,
      actorUserId: ctx.user.id,
      metadata: { requirementId: requirement.id, status: removed.status, validUntil: removed.validUntil, fileId: removed.fileId },
      tx,
    });
    return { requirementId: requirement.id };
  });
}
