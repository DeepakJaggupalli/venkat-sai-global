import "server-only";

import { and, eq, isNull, lte, inArray, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { internalNotes, organizations, tasks, users } from "@/db/schema";
import type { InternalNoteVisibility, StaffTaskRecurrence, StaffTaskStatus } from "@/db/schema/operations";
import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { audit } from "@/modules/audit";
import { staffCan, type OrgContext, type StaffContext } from "@/modules/identity/authz";
import { notify } from "@/modules/notifications";
import { getSetting, isFeatureEnabled } from "@/modules/settings";

import {
  canTransition,
  NOTE_ENTITY_TYPES,
  ORG_NOTE_ENTITY_TYPES,
  RELATED_ENTITY_TYPES,
  STAFF_TASK_STATUS_LABELS,
  STAFF_TASK_TRANSITIONS,
  type NoteEntityType,
  type RelatedEntityType,
} from "./constants";
import { ENTITY_STAFF_PERMISSION, entityExists, entityLabel, entityOrganizationId, organizationOwnsEntity } from "./entities";
import { leadsWithDueFollowUps } from "./leads";
import { staffLeadHref, staffTaskHref } from "./links";
import type { InternalNoteInput, QuickFollowUpInput, StaffTaskInput, StaffTaskSnoozeInput, StaffTaskSnoozePresetInput, StaffTaskUpdateInput } from "./schemas";
import { officeZone, staffZone } from "./task-access";
import { canEditTask, canSeeTask, followUpTitle, isOpenTask, nextOccurrence, quickFollowUpDue, SNOOZE_MAX_DAYS, snoozeAllowed, snoozePresetUntil } from "./task-rules";

/**
 * Internal staff tasks (any staff member creates them; who sees and changes them: task-rules.ts and task-access.ts),
 * polymorphic internal notes (staff-only or organisation-internal) and the reminder sweep.
 */

export type StaffTaskRow = typeof tasks.$inferSelect;
export type InternalNoteRow = typeof internalNotes.$inferSelect;

async function assertActiveStaffUser(userId: string, tx: DbOrTx = db): Promise<{ id: string; displayName: string }> {
  const [row] = await tx
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.isStaff, true), eq(users.status, "active")))
    .limit(1);
  if (!row) throw new ActionError("Choose an active team member.", { fieldErrors: { assignedToUserId: ["Not an active team member"] } });
  return row;
}

function isNoteEntityType(value: string): value is NoteEntityType {
  return (NOTE_ENTITY_TYPES as readonly string[]).includes(value);
}

function isRelatedEntityType(value: string): value is RelatedEntityType {
  return (RELATED_ENTITY_TYPES as readonly string[]).includes(value);
}

type RelatedLink = { type: RelatedEntityType; id: string };

/** A task link must name a known kind of record that exists and that the staff member can open. */
async function validateRelated(tx: DbOrTx, ctx: StaffContext, relatedType?: string | null, relatedId?: string | null): Promise<RelatedLink | null> {
  if (!relatedType && !relatedId) return null;
  if (!relatedType || !relatedId || !isRelatedEntityType(relatedType)) throw new ActionError("Choose what this is about.", { fieldErrors: { relatedId: ["Invalid record"] } });
  const permission = ENTITY_STAFF_PERMISSION[relatedType];
  if (permission && !staffCan(ctx, permission)) throw new ActionError("You do not have access to that record.", { code: "forbidden" });
  if (!(await entityExists(tx, relatedType, relatedId))) throw new ActionError("The linked record could not be found.", { fieldErrors: { relatedId: ["Not found"] } });
  return { type: relatedType, id: relatedId };
}

async function validateOrganization(tx: DbOrTx, organizationId?: string | null): Promise<void> {
  if (!organizationId) return;
  const [org] = await tx.select({ id: organizations.id }).from(organizations).where(and(eq(organizations.id, organizationId), isNull(organizations.deletedAt))).limit(1);
  if (!org) throw new ActionError("Organisation not found.", { fieldErrors: { organizationId: ["Choose an organisation"] } });
}

// ---------------------------------------------------------------------------
// Staff tasks
// ---------------------------------------------------------------------------

/** The task and the record it is linked to (so actions can refresh that record's page). */
export type StaffTaskRef = { id: string; relatedType: string | null; relatedId: string | null };

const REPEAT_NEEDS_DUE = "A repeating task needs a due date and time.";

/** Visible to the viewer (else "not found", so a hidden id tells nothing), locked for the write. */
async function loadTaskForUpdate(tx: DbOrTx, ctx: StaffContext, id: string): Promise<StaffTaskRow> {
  const [row] = await tx.select().from(tasks).where(eq(tasks.id, id)).for("update").limit(1);
  if (!row || !canSeeTask(ctx, row)) throw new ActionError("Task not found.");
  return row;
}

function assertTaskEditor(ctx: StaffContext, task: StaffTaskRow): void {
  if (canEditTask(ctx, task)) return;
  throw new ActionError("Only the person who created or owns this task can change it.", { code: "forbidden" });
}

function refOf(task: Pick<StaffTaskRow, "id" | "relatedType" | "relatedId">): StaffTaskRef {
  return { id: task.id, relatedType: task.relatedType, relatedId: task.relatedId };
}

/** Repeats need the ops.staff_tasks switch and a due time (the database checks the due time as well). */
async function assertRepeatAllowed(recurrence: StaffTaskRecurrence, dueAt: Date | null | undefined): Promise<void> {
  if (recurrence === "none") return;
  if (!(await isFeatureEnabled("ops.staff_tasks"))) {
    throw new ActionError("Repeating tasks are switched off at the moment.", { fieldErrors: { recurrence: ["Repeats are switched off"] } });
  }
  if (!dueAt) throw new ActionError(REPEAT_NEEDS_DUE, { fieldErrors: { dueAt: [REPEAT_NEEDS_DUE] } });
}

/** A linked task concerns the record's organisation (worked out here, never taken from the form). */
async function taskOrganizationId(tx: DbOrTx, link: RelatedLink | null, formValue: string | null | undefined): Promise<string | null> {
  if (link) return entityOrganizationId(tx, link.type, link.id);
  await validateOrganization(tx, formValue);
  return formValue ?? null;
}

/** Same minute (datetime-local fields drop seconds, so an unchanged form must not count as a new due time). */
function sameMinute(a: Date | null, b: Date | null): boolean {
  if (!a || !b) return a === b;
  return Math.floor(a.getTime() / 60_000) === Math.floor(b.getTime() / 60_000);
}

async function notifyTaskAssignee(tx: DbOrTx, ctx: StaffContext, task: Pick<StaffTaskRow, "id" | "title" | "dueAt" | "priority">, assigneeId: string): Promise<void> {
  if (assigneeId === ctx.user.id) return;
  await notify(
    {
      event: "work.assigned",
      recipients: [{ userId: assigneeId }],
      data: { kindLabel: "task", title: task.title, assignedBy: ctx.user.displayName, dueAt: task.dueAt?.toISOString() ?? null, priority: task.priority },
      link: staffTaskHref(task.id),
    },
    { tx },
  );
}

/** Input of createStaffTask: the form's fields, with the due time and the repeat optional for calls from other services. */
export type StaffTaskCreateInput = Omit<StaffTaskInput, "dueAt" | "recurrence"> & { dueAt?: Date | null; recurrence?: StaffTaskRecurrence };

/** Create an internal task (optionally assigned, repeating, and linked to a record the creator can open). */
export async function createStaffTask(ctx: StaffContext, input: StaffTaskCreateInput): Promise<StaffTaskRef> {
  const recurrence = input.recurrence ?? "none";
  await assertRepeatAllowed(recurrence, input.dueAt);
  return db.transaction(async (tx) => {
    const assignee = input.assignedToUserId ? await assertActiveStaffUser(input.assignedToUserId, tx) : null;
    const link = await validateRelated(tx, ctx, input.relatedType, input.relatedId);
    const organizationId = await taskOrganizationId(tx, link, input.organizationId);
    const [task] = await tx
      .insert(tasks)
      .values({
        title: input.title,
        description: input.description ?? null,
        priority: input.priority,
        dueAt: input.dueAt ?? null,
        assignedToUserId: assignee?.id ?? null,
        createdByUserId: ctx.user.id,
        organizationId,
        relatedType: link?.type ?? null,
        relatedId: link?.id ?? null,
        recurrence,
      })
      .returning();
    await audit({ action: "task.created", entityType: "task", entityId: task!.id, organizationId, metadata: { assignedToUserId: assignee?.id ?? null, relatedType: task!.relatedType, recurrence }, actorUserId: ctx.user.id, actorType: "staff", tx });
    if (assignee) await notifyTaskAssignee(tx, ctx, task!, assignee.id);
    return refOf(task!);
  });
}

/**
 * One-click follow-up from a record card: "Follow up: CV VSG-CV-000123", for me, due 1, 3 or 7 days from today at
 * the morning hour (Settings, staff_tasks.summary_hour) in my time zone.
 */
export async function createQuickFollowUp(ctx: StaffContext, input: QuickFollowUpInput, now: Date = new Date()): Promise<StaffTaskRef & { dueAt: Date }> {
  const dueAt = quickFollowUpDue(input.when, now, staffZone(ctx), await getSetting("staff_tasks.summary_hour"));
  return db.transaction(async (tx) => {
    const link = (await validateRelated(tx, ctx, input.relatedType, input.relatedId))!;
    const organizationId = await entityOrganizationId(tx, link.type, link.id);
    const [task] = await tx
      .insert(tasks)
      .values({
        title: followUpTitle(link.type, await entityLabel(tx, link.type, link.id)),
        priority: "normal",
        dueAt,
        assignedToUserId: ctx.user.id,
        createdByUserId: ctx.user.id,
        organizationId,
        relatedType: link.type,
        relatedId: link.id,
      })
      .returning();
    await audit({ action: "task.created", entityType: "task", entityId: task!.id, organizationId, metadata: { assignedToUserId: ctx.user.id, relatedType: link.type, followUp: input.when }, actorUserId: ctx.user.id, actorType: "staff", tx });
    return { ...refOf(task!), dueAt };
  });
}

/**
 * Edit a task (creator, assignee, tasks.team or super admin). A new due time re-arms the reminder and restarts the
 * repeat rhythm from it; a linked task takes its organisation from the record.
 */
export async function updateStaffTask(ctx: StaffContext, input: StaffTaskUpdateInput): Promise<StaffTaskRef> {
  const ref = await db.transaction(async (tx) => {
    const task = await loadTaskForUpdate(tx, ctx, input.id);
    assertTaskEditor(ctx, task);
    const patch: Partial<typeof tasks.$inferInsert> = {};
    if (input.relatedType !== undefined || input.relatedId !== undefined) {
      const link = await validateRelated(tx, ctx, input.relatedType ?? task.relatedType, input.relatedId ?? task.relatedId);
      patch.relatedType = link?.type ?? null;
      patch.relatedId = link?.id ?? null;
      patch.organizationId = await taskOrganizationId(tx, link, input.organizationId === undefined ? task.organizationId : input.organizationId);
    } else if (input.organizationId !== undefined && !task.relatedType) {
      await validateOrganization(tx, input.organizationId);
      patch.organizationId = input.organizationId ?? null;
    }
    if (input.title !== undefined) patch.title = input.title;
    if (input.description !== undefined) patch.description = input.description ?? null;
    if (input.priority !== undefined) patch.priority = input.priority;
    if (input.dueAt !== undefined && !sameMinute(input.dueAt, task.dueAt)) {
      patch.dueAt = input.dueAt;
      patch.reminderSentAt = null;
      patch.firstDueAt = null;
    }
    if (input.recurrence !== undefined && input.recurrence !== task.recurrence) {
      await assertRepeatAllowed(input.recurrence, patch.dueAt === undefined ? task.dueAt : patch.dueAt);
      patch.recurrence = input.recurrence;
    }
    if (!Object.keys(patch).length) return refOf(task);
    const [row] = await tx.update(tasks).set(patch).where(eq(tasks.id, input.id)).returning();
    await audit({ action: "task.updated", entityType: "task", entityId: input.id, metadata: { fields: Object.keys(patch) }, actorUserId: ctx.user.id, actorType: "staff", tx });
    return refOf(row!);
  });
  if (input.assignedToUserId !== undefined) await assignStaffTask(ctx, input.id, input.assignedToUserId ?? null);
  return ref;
}

/** Assign / unassign a task; the new assignee is notified. */
export async function assignStaffTask(ctx: StaffContext, id: string, assigneeUserId: string | null): Promise<StaffTaskRef> {
  return db.transaction(async (tx) => {
    const task = await loadTaskForUpdate(tx, ctx, id);
    assertTaskEditor(ctx, task);
    const assignee = assigneeUserId ? await assertActiveStaffUser(assigneeUserId, tx) : null;
    if (task.assignedToUserId === (assignee?.id ?? null)) return refOf(task);
    await tx.update(tasks).set({ assignedToUserId: assignee?.id ?? null, reminderSentAt: null }).where(eq(tasks.id, id));
    await audit({ action: "task.assigned", entityType: "task", entityId: id, metadata: { from: task.assignedToUserId, to: assignee?.id ?? null }, actorUserId: ctx.user.id, actorType: "staff", tx });
    if (assignee) await notifyTaskAssignee(tx, ctx, task, assignee.id);
    return refOf(task);
  });
}

/**
 * Move a task (STAFF_TASK_TRANSITIONS); "done" stamps who completed it and when. Finishing a repeating task makes the
 * next one in the same transaction (at most one per task, so a retry or reopen-and-finish never makes two), due on
 * the series rhythm in the office zone. Cancelling ends the series. While ops.staff_tasks is off no next task is made.
 */
export async function setStaffTaskStatus(ctx: StaffContext, id: string, status: StaffTaskStatus, now: Date = new Date()): Promise<StaffTaskRef & { nextDueAt: Date | null }> {
  const repeatsOn = status === "done" && (await isFeatureEnabled("ops.staff_tasks"));
  return db.transaction(async (tx) => {
    const task = await loadTaskForUpdate(tx, ctx, id);
    assertTaskEditor(ctx, task);
    if (!canTransition(STAFF_TASK_TRANSITIONS, task.status, status)) {
      throw new ActionError(`A task cannot move from ${STAFF_TASK_STATUS_LABELS[task.status]} to ${STAFF_TASK_STATUS_LABELS[status]}.`);
    }
    const done = status === "done";
    await tx
      .update(tasks)
      .set({ status, completedAt: done ? now : null, completedByUserId: done ? ctx.user.id : null })
      .where(eq(tasks.id, id));
    await audit({ action: "task.status_changed", entityType: "task", entityId: id, metadata: { from: task.status, to: status }, actorUserId: ctx.user.id, actorType: "staff", tx });

    const base = task.firstDueAt ?? task.dueAt;
    const nextDueAt = repeatsOn && base ? nextOccurrence(base, task.recurrence, officeZone(), now) : null;
    if (!nextDueAt) return { ...refOf(task), nextDueAt: null };
    const [next] = await tx
      .insert(tasks)
      .values({
        title: task.title,
        description: task.description,
        priority: task.priority,
        dueAt: nextDueAt,
        assignedToUserId: task.assignedToUserId,
        createdByUserId: task.createdByUserId,
        organizationId: task.organizationId,
        relatedType: task.relatedType,
        relatedId: task.relatedId,
        recurrence: task.recurrence,
        repeatedFromTaskId: task.id,
      })
      .onConflictDoNothing({ target: tasks.repeatedFromTaskId })
      .returning({ id: tasks.id });
    if (!next) return { ...refOf(task), nextDueAt: null };
    await audit({ action: "task.repeat_created", entityType: "task", entityId: next.id, organizationId: task.organizationId, metadata: { fromTaskId: task.id }, actorUserId: ctx.user.id, actorType: "staff", tx });
    return { ...refOf(task), nextDueAt };
  });
}

export async function completeStaffTask(ctx: StaffContext, id: string): Promise<StaffTaskRef & { nextDueAt: Date | null }> {
  return setStaffTaskStatus(ctx, id, "done");
}

/**
 * Snooze an open task to a time the staff member picked, or to a preset (in 1 hour, tomorrow morning, next Monday
 * morning) worked out here from `now` in their zone. The due time moves (lists, reminders and the calendar follow),
 * the first due time is kept for the repeat rhythm, the count goes up (the team sees it) and the reminder is re-armed.
 */
export async function snoozeStaffTask(ctx: StaffContext, input: StaffTaskSnoozeInput | StaffTaskSnoozePresetInput, now: Date = new Date()): Promise<StaffTaskRef & { until: Date }> {
  const until = "preset" in input ? snoozePresetUntil(input.preset, now, staffZone(ctx), await getSetting("staff_tasks.summary_hour")) : input.until;
  if (!snoozeAllowed(until, now)) {
    const message = `Choose a time in the future, at most ${SNOOZE_MAX_DAYS} days ahead.`;
    throw new ActionError(message, { fieldErrors: { until: [message] } });
  }
  return db.transaction(async (tx) => {
    const task = await loadTaskForUpdate(tx, ctx, input.id);
    assertTaskEditor(ctx, task);
    if (!isOpenTask(task.status)) throw new ActionError("Only open tasks can be snoozed.");
    await tx
      .update(tasks)
      .set({ dueAt: until, firstDueAt: task.firstDueAt ?? task.dueAt, snoozeCount: sql`${tasks.snoozeCount} + 1`, reminderSentAt: null })
      .where(eq(tasks.id, task.id));
    await audit({ action: "task.snoozed", entityType: "task", entityId: task.id, metadata: { from: task.dueAt?.toISOString() ?? null, to: until.toISOString() }, actorUserId: ctx.user.id, actorType: "staff", tx });
    return { ...refOf(task), until };
  });
}

// ---------------------------------------------------------------------------
// Internal notes
// ---------------------------------------------------------------------------

export type NoteActor = { kind: "staff"; ctx: StaffContext } | { kind: "org"; ctx: OrgContext };

async function assertNoteAccess(tx: DbOrTx, actor: NoteActor, entityType: NoteEntityType, entityId: string): Promise<void> {
  if (actor.kind === "staff") {
    const permission = ENTITY_STAFF_PERMISSION[entityType];
    if (permission && !staffCan(actor.ctx, permission)) throw new ActionError("You do not have access to this record.", { code: "forbidden" });
    if (!(await entityExists(tx, entityType, entityId))) throw new ActionError("Record not found.");
    return;
  }
  if (!ORG_NOTE_ENTITY_TYPES.includes(entityType)) throw new ActionError("Notes cannot be added to this record.", { code: "forbidden" });
  if (!(await organizationOwnsEntity(tx, entityType, entityId, actor.ctx.organization.id))) throw new ActionError("Record not found.");
}

/**
 * Add a note. Staff notes default to "staff" visibility; staff may also write organisation-internal notes
 * (organizationId required). Organisation members always write "org_internal" notes for their own
 * organisation, only on records their organisation is party to. Notes never reach candidates.
 */
export async function addInternalNote(actor: NoteActor, input: InternalNoteInput): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    await assertNoteAccess(tx, actor, input.entityType, input.entityId);
    let visibility: InternalNoteVisibility = input.visibility;
    let organizationId: string | null = input.organizationId ?? null;
    if (actor.kind === "org") {
      visibility = "org_internal";
      organizationId = actor.ctx.organization.id;
    } else if (visibility === "org_internal") {
      if (!organizationId) throw new ActionError("Choose the organisation this note belongs to.", { fieldErrors: { organizationId: ["Required for organisation notes"] } });
      await validateOrganization(tx, organizationId);
    }
    const authorUserId = actor.ctx.user.id;
    const [note] = await tx
      .insert(internalNotes)
      .values({ entityType: input.entityType, entityId: input.entityId, organizationId, authorUserId, body: input.body, visibility, pinned: input.pinned })
      .returning({ id: internalNotes.id });
    await audit({
      action: "note.created",
      entityType: input.entityType,
      entityId: input.entityId,
      organizationId,
      metadata: { noteId: note!.id, visibility },
      actorUserId: authorUserId,
      actorType: actor.kind === "staff" ? "staff" : "user",
      tx,
    });
    return { id: note!.id };
  });
}

async function loadNoteForActor(tx: DbOrTx, actor: NoteActor, id: string): Promise<InternalNoteRow & { entityType: NoteEntityType }> {
  const [note] = await tx.select().from(internalNotes).where(and(eq(internalNotes.id, id), isNull(internalNotes.deletedAt))).for("update").limit(1);
  if (!note) throw new ActionError("Note not found.");
  if (actor.kind === "org" && (note.visibility !== "org_internal" || note.organizationId !== actor.ctx.organization.id)) throw new ActionError("Note not found.");
  const entityType = note.entityType;
  if (!isNoteEntityType(entityType)) throw new ActionError("Note not found.");
  await assertNoteAccess(tx, actor, entityType, note.entityId);
  return { ...note, entityType };
}

/** Edit (author only) or pin / unpin (anyone who can see the note) an internal note. */
export async function updateInternalNote(actor: NoteActor, id: string, input: { body?: string; pinned?: boolean }): Promise<NoteEntityRef> {
  return db.transaction(async (tx) => {
    const note = await loadNoteForActor(tx, actor, id);
    const ref: NoteEntityRef = { entityType: note.entityType, entityId: note.entityId };
    if (input.body !== undefined && note.authorUserId !== actor.ctx.user.id) throw new ActionError("Only the author can edit this note.", { code: "forbidden" });
    const patch: Partial<typeof internalNotes.$inferInsert> = {};
    if (input.body !== undefined) patch.body = input.body;
    if (input.pinned !== undefined) patch.pinned = input.pinned;
    if (!Object.keys(patch).length) return ref;
    await tx.update(internalNotes).set(patch).where(eq(internalNotes.id, id));
    await audit({ action: "note.updated", entityType: note.entityType, entityId: note.entityId, organizationId: note.organizationId, metadata: { noteId: id, fields: Object.keys(patch) }, actorUserId: actor.ctx.user.id, actorType: actor.kind === "staff" ? "staff" : "user", tx });
    return ref;
  });
}

/** Soft-delete a note (its author, a super admin, or an organisation owner for their organisation's notes). */
export async function deleteInternalNote(actor: NoteActor, id: string): Promise<NoteEntityRef> {
  return db.transaction(async (tx) => {
    const note = await loadNoteForActor(tx, actor, id);
    const allowed =
      note.authorUserId === actor.ctx.user.id || (actor.kind === "staff" && actor.ctx.isSuperAdmin) || (actor.kind === "org" && actor.ctx.isOwner);
    if (!allowed) throw new ActionError("Only the author can delete this note.", { code: "forbidden" });
    await tx.update(internalNotes).set({ deletedAt: new Date() }).where(eq(internalNotes.id, id));
    await audit({ action: "note.deleted", entityType: note.entityType, entityId: note.entityId, organizationId: note.organizationId, metadata: { noteId: id }, actorUserId: actor.ctx.user.id, actorType: actor.kind === "staff" ? "staff" : "user", tx });
    return { entityType: note.entityType, entityId: note.entityId };
  });
}

/** The entity a note belongs to (returned by note writes so callers can refresh the page it is shown on). */
export type NoteEntityRef = { entityType: NoteEntityType; entityId: string };

export type InternalNoteView = {
  id: string;
  body: string;
  visibility: InternalNoteVisibility;
  organizationId: string | null;
  pinned: boolean;
  authorUserId: string | null;
  authorName: string | null;
  isOwn: boolean;
  createdAt: Date;
  updatedAt: Date;
};

/** Notes on an entity visible to the actor (staff: all; organisation members: their organisation's notes). */
export async function listInternalNotes(actor: NoteActor, entityType: NoteEntityType, entityId: string): Promise<InternalNoteView[]> {
  await assertNoteAccess(db, actor, entityType, entityId);
  const conditions = [eq(internalNotes.entityType, entityType), eq(internalNotes.entityId, entityId), isNull(internalNotes.deletedAt)];
  if (actor.kind === "org") conditions.push(eq(internalNotes.visibility, "org_internal"), eq(internalNotes.organizationId, actor.ctx.organization.id));
  const rows = await db
    .select({
      id: internalNotes.id,
      body: internalNotes.body,
      visibility: internalNotes.visibility,
      organizationId: internalNotes.organizationId,
      pinned: internalNotes.pinned,
      authorUserId: internalNotes.authorUserId,
      authorName: users.displayName,
      createdAt: internalNotes.createdAt,
      updatedAt: internalNotes.updatedAt,
    })
    .from(internalNotes)
    .leftJoin(users, eq(users.id, internalNotes.authorUserId))
    .where(and(...conditions))
    .orderBy(sql`${internalNotes.pinned} desc`, sql`${internalNotes.createdAt} desc`)
    .limit(200);
  return rows.map((r) => ({ ...r, authorName: r.authorName ?? null, isOwn: r.authorUserId === actor.ctx.user.id }));
}

// ---------------------------------------------------------------------------
// Reminders (background task "operations.reminders")
// ---------------------------------------------------------------------------

/**
 * Remind assignees of tasks due within the lead time set in Settings (staff_tasks.remind_minutes_before; once per
 * due time, so a snooze or a new due time re-arms it) and of lead follow-ups that are due.
 */
export async function runOperationsReminders(now: Date = new Date()): Promise<{ tasks: number; leads: number }> {
  const horizon = new Date(now.getTime() + (await getSetting("staff_tasks.remind_minutes_before")) * 60_000);
  const dueTasks = await db
    .select()
    .from(tasks)
    .where(and(inArray(tasks.status, ["todo", "in_progress"]), isNull(tasks.reminderSentAt), lte(tasks.dueAt, horizon), sql`${tasks.assignedToUserId} is not null`))
    .limit(500);
  let taskCount = 0;
  for (const task of dueTasks) {
    try {
      await db.transaction(async (tx) => {
        const claimed = await tx
          .update(tasks)
          .set({ reminderSentAt: now })
          .where(and(eq(tasks.id, task.id), isNull(tasks.reminderSentAt)))
          .returning({ id: tasks.id });
        if (!claimed.length || !task.assignedToUserId || !task.dueAt) return;
        await notify(
          {
            event: "work.reminder",
            recipients: [{ userId: task.assignedToUserId }],
            data: { kindLabel: "task", title: task.title, dueAt: task.dueAt.toISOString(), overdue: task.dueAt.getTime() < now.getTime() },
            link: staffTaskHref(task.id),
            dedupeKey: `task-reminder:${task.id}:${task.dueAt.toISOString()}`,
          },
          { tx },
        );
        taskCount += 1;
      });
    } catch (error) {
      logger.error("Task reminder failed", { taskId: task.id, error });
    }
  }

  const followUps = await leadsWithDueFollowUps(now);
  let leadCount = 0;
  for (const lead of followUps) {
    if (!lead.assignedToUserId || !lead.nextFollowUpAt) continue;
    await notify({
      event: "work.reminder",
      recipients: [{ userId: lead.assignedToUserId }],
      data: { kindLabel: "lead follow-up", title: lead.organizationName ? `${lead.name} (${lead.organizationName})` : lead.name, code: lead.code, dueAt: lead.nextFollowUpAt.toISOString(), overdue: lead.nextFollowUpAt.getTime() < now.getTime() },
      link: staffLeadHref(lead.id),
      dedupeKey: `lead-follow-up:${lead.id}:${lead.nextFollowUpAt.toISOString()}`,
    });
    leadCount += 1;
  }
  return { tasks: taskCount, leads: leadCount };
}
