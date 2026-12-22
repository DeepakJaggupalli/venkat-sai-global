import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import type { PlatformPermission } from "@/config/permissions";
import { db, type DbOrTx } from "@/db";
import { bookingSlots, branches, branchMembers, cvSubmissions, users, walkinQueueDays } from "@/db/schema";
import type { BranchRecordKind, BranchRow } from "@/db/schema/branches";
import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { audit } from "@/modules/audit";
import { forbidden, isUniqueViolation, notFound } from "@/modules/commercial/errors";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { BRANCH_RECORD_LABELS, BRANCH_RECORD_PERMISSIONS, BRANCH_RECORDS_FEATURE, BRANCHES_ASSIGN, BRANCHES_EDIT } from "./labels";
import { branchForRecord, branchOf } from "./queries";
import type { AssignStaffInput, BranchFormInput, VenueRecordKind } from "./schemas";

/**
 * Writes of Branches: office details (add, edit, close, reopen, main office), the branch of each staff member, and the
 * branch (and, on request, the venue) of a date, token queue or CV. Branches are closed, never deleted, so old records
 * keep their branch; a closed branch is not offered for new ones. Nothing is ever seeded or guessed.
 */

function assertCan(ctx: StaffContext, permission: PlatformPermission): void {
  if (!staffCan(ctx, permission)) throw forbidden();
}

function fieldError(field: string, message: string): ActionError {
  return new ActionError(message, { fieldErrors: { [field]: [message] } });
}

async function lockBranch(tx: DbOrTx, id: string): Promise<BranchRow> {
  const [row] = await tx.select().from(branches).where(eq(branches.id, id)).for("update").limit(1);
  if (!row) throw notFound("Branch");
  return row;
}

async function activeBranch(tx: DbOrTx, id: string, field: string): Promise<BranchRow> {
  const [row] = await tx.select().from(branches).where(eq(branches.id, id)).limit(1);
  if (!row) throw fieldError(field, "Choose a branch from the list");
  if (row.status !== "active") throw fieldError(field, "This branch is closed. Choose an active branch.");
  return row;
}

function details(input: BranchFormInput) {
  return {
    code: input.code,
    name: input.name,
    city: input.city ?? null,
    address: input.address,
    phoneE164: input.phone ?? null,
    whatsappE164: input.whatsapp ?? null,
    email: input.email ?? null,
    mapUrl: input.mapUrl ?? null,
    showOnContact: input.showOnContact,
    sortOrder: input.sortOrder ?? 0,
    notes: input.notes ?? null,
  };
}

/** New branch (active), or an edit when `id` is sent (settings.manage). Codes are unique. */
export async function saveBranch(ctx: StaffContext, input: BranchFormInput): Promise<{ id: string }> {
  assertCan(ctx, BRANCHES_EDIT);
  try {
    return await db.transaction(async (tx) => {
      if (input.id) {
        await lockBranch(tx, input.id);
        await tx
          .update(branches)
          .set({ ...details(input), updatedByUserId: ctx.user.id })
          .where(eq(branches.id, input.id));
        await audit({ action: "branch.saved", entityType: "branch", entityId: input.id, metadata: { code: input.code, created: false }, tx });
        return { id: input.id };
      }
      const [created] = await tx
        .insert(branches)
        .values({ ...details(input), createdByUserId: ctx.user.id, updatedByUserId: ctx.user.id })
        .returning({ id: branches.id });
      await audit({ action: "branch.saved", entityType: "branch", entityId: created!.id, metadata: { code: input.code, created: true }, tx });
      return { id: created!.id };
    });
  } catch (error) {
    if (isUniqueViolation(error, "branches_code_uq")) throw fieldError("code", "Another branch already uses this code. Choose another.");
    throw error;
  }
}

/** Close a branch: kept on old records, not offered for new ones, off the contact page. The main office stays open. */
export async function closeBranch(ctx: StaffContext, id: string): Promise<void> {
  assertCan(ctx, BRANCHES_EDIT);
  await db.transaction(async (tx) => {
    const row = await lockBranch(tx, id);
    if (row.status === "closed") return;
    if (row.isMain) throw new ActionError("The main office cannot be closed. Make another branch the main office first.");
    await tx.update(branches).set({ status: "closed", closedAt: new Date(), updatedByUserId: ctx.user.id }).where(eq(branches.id, id));
    await audit({ action: "branch.closed", entityType: "branch", entityId: id, metadata: { code: row.code }, tx });
  });
}

export async function reopenBranch(ctx: StaffContext, id: string): Promise<void> {
  assertCan(ctx, BRANCHES_EDIT);
  await db.transaction(async (tx) => {
    const row = await lockBranch(tx, id);
    if (row.status === "active") return;
    await tx.update(branches).set({ status: "active", closedAt: null, updatedByUserId: ctx.user.id }).where(eq(branches.id, id));
    await audit({ action: "branch.reopened", entityType: "branch", entityId: id, metadata: { code: row.code }, tx });
  });
}

/** Make an active branch the main office (the one before it stops being main). */
export async function setMainBranch(ctx: StaffContext, id: string): Promise<void> {
  assertCan(ctx, BRANCHES_EDIT);
  await db.transaction(async (tx) => {
    const row = await lockBranch(tx, id);
    if (row.isMain) return;
    if (row.status !== "active") throw new ActionError("Reopen this branch before making it the main office.");
    const [previous] = await tx.select({ id: branches.id }).from(branches).where(eq(branches.isMain, true)).for("update").limit(1);
    if (previous) await tx.update(branches).set({ isMain: false, updatedByUserId: ctx.user.id }).where(eq(branches.id, previous.id));
    await tx.update(branches).set({ isMain: true, updatedByUserId: ctx.user.id }).where(eq(branches.id, id));
    await audit({ action: "branch.main_set", entityType: "branch", entityId: id, metadata: { code: row.code, previousMainId: previous?.id ?? null }, tx });
  });
}

/** Put a staff member in an active branch, or take them out of theirs (users.manage). One branch per person. */
export async function assignStaff(ctx: StaffContext, input: AssignStaffInput): Promise<{ name: string }> {
  assertCan(ctx, BRANCHES_ASSIGN);
  return db.transaction(async (tx) => {
    const [person] = await tx.select({ id: users.id, name: users.displayName, isStaff: users.isStaff }).from(users).where(eq(users.id, input.userId)).limit(1);
    if (!person?.isStaff) throw fieldError("userId", "Choose a staff member from the list");
    const [before] = await tx.select({ branchId: branchMembers.branchId }).from(branchMembers).where(eq(branchMembers.userId, person.id)).limit(1);
    if (input.branchId) {
      await activeBranch(tx, input.branchId, "userId");
      await tx
        .insert(branchMembers)
        .values({ userId: person.id, branchId: input.branchId, assignedByUserId: ctx.user.id })
        .onConflictDoUpdate({ target: branchMembers.userId, set: { branchId: input.branchId, assignedByUserId: ctx.user.id, updatedAt: new Date() } });
    } else {
      await tx.delete(branchMembers).where(eq(branchMembers.userId, person.id));
    }
    await audit({ action: "branch.staff_assigned", entityType: "user", entityId: person.id, metadata: { branchId: input.branchId ?? null, previousBranchId: before?.branchId ?? null }, tx });
    return { name: person.name };
  });
}

async function writeRecordBranch(tx: DbOrTx, kind: BranchRecordKind, id: string, branchId: string | null, onlyIfBlank = false): Promise<number> {
  if (kind === "booking_slot") {
    const rows = await tx.update(bookingSlots).set({ branchId }).where(and(eq(bookingSlots.id, id), onlyIfBlank ? isNull(bookingSlots.branchId) : undefined)).returning({ id: bookingSlots.id });
    return rows.length;
  }
  if (kind === "queue_day") {
    const rows = await tx.update(walkinQueueDays).set({ branchId }).where(and(eq(walkinQueueDays.id, id), onlyIfBlank ? isNull(walkinQueueDays.branchId) : undefined)).returning({ id: walkinQueueDays.id });
    return rows.length;
  }
  const rows = await tx.update(cvSubmissions).set({ branchId }).where(and(eq(cvSubmissions.id, id), onlyIfBlank ? isNull(cvSubmissions.branchId) : undefined)).returning({ id: cvSubmissions.id });
  return rows.length;
}

/**
 * Set (or clear) the branch of a date, token queue or CV, with that record's own permission. A new choice must be an
 * active branch; keeping a closed branch already on the record is allowed (nothing changes).
 */
export async function setRecordBranch(ctx: StaffContext, kind: BranchRecordKind, id: string, branchId: string | null): Promise<{ changed: boolean }> {
  assertCan(ctx, BRANCH_RECORD_PERMISSIONS[kind]);
  const current = await branchForRecord(kind, id);
  if (!current) throw notFound("Record");
  if ((current.branch?.id ?? null) === branchId) return { changed: false };
  await db.transaction(async (tx) => {
    if (branchId) await activeBranch(tx, branchId, "branchId");
    if (!(await writeRecordBranch(tx, kind, id, branchId))) throw notFound("Record");
    await audit({ action: "branch.record_set", entityType: kind, entityId: id, metadata: { branchId, previousBranchId: current.branch?.id ?? null }, tx });
  });
  return { changed: true };
}

/**
 * A new date or token queue gets the branch of the staff member who opened it, while ops.branch_records is on and
 * their branch is active (no-op otherwise). Never fails the creation it follows: errors are logged by name only.
 */
export async function setDefaultBranch(kind: BranchRecordKind, id: string, ctx: StaffContext): Promise<void> {
  try {
    if (!(await enabledFeatures()).has(BRANCH_RECORDS_FEATURE)) return;
    const branch = await branchOf(ctx.user.id);
    if (!branch || branch.status !== "active") return;
    await writeRecordBranch(db, kind, id, branch.id, true);
  } catch (error) {
    logger.error("Default branch could not be set", { kind, error: error instanceof Error ? error.name : "unknown" });
  }
}

/**
 * Staff action "Use this branch's address as the venue" on a date or token queue (never done silently). Only an
 * upcoming date nobody has booked yet (people who booked are told of a venue change through the edit form) or an open
 * queue; the branch must be active.
 */
export async function applyBranchAddressAsVenue(ctx: StaffContext, kind: VenueRecordKind, id: string): Promise<{ venue: string }> {
  assertCan(ctx, BRANCH_RECORD_PERMISSIONS[kind]);
  const current = await branchForRecord(kind, id);
  if (!current) throw notFound("Record");
  const branch = current.branch;
  if (!branch) throw new ActionError(`Choose the branch of this ${BRANCH_RECORD_LABELS[kind]} first.`);
  if (branch.status !== "active") throw new ActionError("This branch is closed. Choose an active branch first.");
  if (current.venue === branch.address) return { venue: branch.address };
  if (!current.editableVenue) {
    throw new ActionError(
      kind === "booking_slot"
        ? "People have booked this date, or it has passed or been cancelled. Change the venue with Edit, so the people who booked can be told."
        : "This queue is closed. Its venue stays as it was.",
    );
  }
  try {
    await db.transaction(async (tx) => {
      if (kind === "booking_slot") await tx.update(bookingSlots).set({ venue: branch.address }).where(eq(bookingSlots.id, id));
      else await tx.update(walkinQueueDays).set({ venue: branch.address }).where(eq(walkinQueueDays.id, id));
      await audit({ action: "branch.venue_set", entityType: kind, entityId: id, metadata: { branchId: branch.id }, tx });
    });
  } catch (error) {
    if (isUniqueViolation(error, "walkin_queue_days_date_venue_uq")) throw new ActionError("Another queue on this date already uses this address as its venue.");
    throw error;
  }
  return { venue: branch.address };
}
