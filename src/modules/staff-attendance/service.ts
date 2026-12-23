import "server-only";

import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { staffAttendance, staffLeaveRequests, users } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { BRANCHES_FEATURE } from "@/modules/branches/labels";
import { branchOf } from "@/modules/branches/queries";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { officeZone } from "@/modules/office-hours/queries";
import { conflictError, invalidStateError, notFoundError, validationError } from "@/modules/organizations/errors";
import { getSettings, isFeatureEnabled } from "@/modules/settings";
import { dayDifference } from "@/modules/time-converter/zones";

import { TEAM_PERMISSION } from "./labels";
import { notifyLeaveDecided, notifyLeaveRequested } from "./notify";
import { loadOfficeWeek } from "./queries";
import { canCancelLeave, clockTime, dayLabel, earliestStart, instantOn, leaveDaysFor, noticeHint, officeDayOf } from "./rules";
import type { AttendanceNoteInput, CorrectDayInput, LeaveDecisionInput, LeaveRequestInput } from "./schemas";

/**
 * Writes of staff attendance and leave. Check in, check out and the day note touch only the signed-in staff member's
 * row for today (ids from the session, never the form). Corrections and leave decisions need tasks.team and never
 * apply to one's own day or request. Corrections, requests, decisions and cancellations are audited with dates and
 * counts only (never reasons or notes). Nothing here approves leave automatically or refuses it because of the
 * allowance number.
 */

function assertTeam(ctx: StaffContext): void {
  if (!staffCan(ctx, TEAM_PERMISSION)) throw new ActionError("Only managers with the team view can do this.", { code: "forbidden" });
}

function fieldError(field: string, message: string): ActionError {
  return validationError(message, { [field]: [message] });
}

/** The branch for a new row while Branches is on; null otherwise. */
async function branchIdFor(userId: string): Promise<string | null> {
  if (!(await isFeatureEnabled(BRANCHES_FEATURE))) return null;
  return (await branchOf(userId))?.id ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Own day
// ---------------------------------------------------------------------------------------------------------------------

/** Check in for today (office day). Once a day; a second press says when the first one was. */
export async function checkIn(ctx: StaffContext, now: Date = new Date()): Promise<{ at: Date }> {
  const zone = officeZone();
  const day = officeDayOf(now, zone);
  const branchId = await branchIdFor(ctx.user.id);
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: staffAttendance.id, checkInAt: staffAttendance.checkInAt })
      .from(staffAttendance)
      .where(and(eq(staffAttendance.userId, ctx.user.id), eq(staffAttendance.day, day)))
      .for("update")
      .limit(1);
    if (existing?.checkInAt) throw invalidStateError(`You already checked in today at ${clockTime(existing.checkInAt, zone)}.`);
    if (existing) {
      await tx.update(staffAttendance).set({ checkInAt: now, checkOutAt: null, branchId: sql`coalesce(${staffAttendance.branchId}, ${branchId}::uuid)` }).where(eq(staffAttendance.id, existing.id));
      return { at: now };
    }
    const inserted = await tx
      .insert(staffAttendance)
      .values({ userId: ctx.user.id, day, checkInAt: now, branchId, source: "self" })
      .onConflictDoNothing({ target: [staffAttendance.userId, staffAttendance.day] })
      .returning({ id: staffAttendance.id });
    if (!inserted.length) throw invalidStateError("You already checked in today.");
    return { at: now };
  });
}

/** Check out for today; needs today's check in. */
export async function checkOut(ctx: StaffContext, now: Date = new Date()): Promise<{ at: Date }> {
  const zone = officeZone();
  const day = officeDayOf(now, zone);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: staffAttendance.id, checkInAt: staffAttendance.checkInAt, checkOutAt: staffAttendance.checkOutAt })
      .from(staffAttendance)
      .where(and(eq(staffAttendance.userId, ctx.user.id), eq(staffAttendance.day, day)))
      .for("update")
      .limit(1);
    if (!row?.checkInAt) throw invalidStateError("Check in first. If you forgot yesterday's check out, ask a manager to correct that day.");
    if (row.checkOutAt) throw invalidStateError(`You already checked out today at ${clockTime(row.checkOutAt, zone)}.`);
    const at = now < row.checkInAt ? row.checkInAt : now;
    await tx.update(staffAttendance).set({ checkOutAt: at }).where(eq(staffAttendance.id, row.id));
    return { at };
  });
}

/** A short note on today's row (after checking in), e.g. "Field visit to the ITI in the morning". */
export async function saveTodayNote(ctx: StaffContext, input: AttendanceNoteInput, now: Date = new Date()): Promise<void> {
  const day = officeDayOf(now, officeZone());
  const updated = await db
    .update(staffAttendance)
    .set({ note: input.note ?? null })
    .where(and(eq(staffAttendance.userId, ctx.user.id), eq(staffAttendance.day, day)))
    .returning({ id: staffAttendance.id });
  if (!updated.length) throw invalidStateError("Check in first, then add a note for today.");
}

// ---------------------------------------------------------------------------------------------------------------------
// Corrections (managers)
// ---------------------------------------------------------------------------------------------------------------------

/** Set the check in and check out of one person's day, with a reason. Never one's own day, never a future day. */
export async function correctDay(ctx: StaffContext, input: CorrectDayInput, now: Date = new Date()): Promise<{ id: string }> {
  assertTeam(ctx);
  if (input.userId === ctx.user.id) throw invalidStateError("Another manager corrects your own days.");
  const zone = officeZone();
  if (input.day > officeDayOf(now, zone)) throw fieldError("day", "A future day cannot be corrected.");
  const checkInAt = input.checkIn ? instantOn(input.day, input.checkIn, zone) : null;
  const checkOutAt = input.checkOut ? instantOn(input.day, input.checkOut, zone) : null;
  if (checkInAt && checkInAt > now) throw fieldError("checkIn", "This time has not come yet.");
  if (checkOutAt && checkOutAt > now) throw fieldError("checkOut", "This time has not come yet.");

  const [person] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, input.userId), eq(users.isStaff, true))).limit(1);
  if (!person) throw fieldError("userId", "Choose a staff member from the list.");

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: staffAttendance.id, checkInAt: staffAttendance.checkInAt, checkOutAt: staffAttendance.checkOutAt })
      .from(staffAttendance)
      .where(and(eq(staffAttendance.userId, input.userId), eq(staffAttendance.day, input.day)))
      .for("update")
      .limit(1);
    const correction = { checkInAt, checkOutAt, source: "manager" as const, correctedByUserId: ctx.user.id, correctedAt: now, correctionReason: input.reason };
    let id: string;
    if (existing) {
      await tx.update(staffAttendance).set(correction).where(eq(staffAttendance.id, existing.id));
      id = existing.id;
    } else {
      if (!checkInAt) throw fieldError("checkIn", "Enter the check in time.");
      const [row] = await tx
        .insert(staffAttendance)
        .values({ userId: input.userId, day: input.day, branchId: await branchIdFor(input.userId), ...correction })
        .returning({ id: staffAttendance.id });
      id = row!.id;
    }
    await audit({
      action: "attendance.corrected",
      entityType: "staff_attendance",
      entityId: id,
      actorUserId: ctx.user.id,
      metadata: {
        userId: input.userId,
        day: input.day,
        hadCheckIn: Boolean(existing?.checkInAt),
        hadCheckOut: Boolean(existing?.checkOutAt),
        hasCheckIn: Boolean(checkInAt),
        hasCheckOut: Boolean(checkOutAt),
      },
      tx,
    });
    return { id };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Leave
// ---------------------------------------------------------------------------------------------------------------------

const MAX_SPAN_DAYS = 366;

/** Ask for leave. Days are counted from the office week; no overlap with one's own pending or approved leave. */
export async function requestLeave(ctx: StaffContext, input: LeaveRequestInput, now: Date = new Date()): Promise<{ id: string; days: number }> {
  const today = officeDayOf(now, officeZone());
  const settings = await getSettings(["leave.max_days", "leave.notice_days"]);
  const earliest = earliestStart(today, settings["leave.notice_days"]);
  if (input.kind !== "sick" && earliest && input.fromDate < earliest) {
    throw fieldError("fromDate", noticeHint(today, settings["leave.notice_days"]) ?? `The first day can be ${dayLabel(earliest)} or later.`);
  }
  if (dayDifference(input.fromDate, input.toDate) + 1 > MAX_SPAN_DAYS) throw fieldError("toDate", "Ask for up to a year at a time.");
  const days = leaveDaysFor(input, await loadOfficeWeek());
  if (days === 0) throw fieldError("fromDate", "The office is closed on these dates, so no leave is needed.");
  if (days > settings["leave.max_days"]) throw fieldError("toDate", `One request can ask for up to ${settings["leave.max_days"]} working days. Split a longer leave into more requests.`);

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`staff-leave:${ctx.user.id}`}, 0))`);
    const [clash] = await tx
      .select({ fromDate: staffLeaveRequests.fromDate, toDate: staffLeaveRequests.toDate })
      .from(staffLeaveRequests)
      .where(
        and(
          eq(staffLeaveRequests.userId, ctx.user.id),
          inArray(staffLeaveRequests.status, ["pending", "approved"]),
          lte(staffLeaveRequests.fromDate, input.toDate),
          gte(staffLeaveRequests.toDate, input.fromDate),
        ),
      )
      .limit(1);
    if (clash) throw conflictError("You already have leave asked for or approved on some of these days. Cancel that request first, or choose other dates.", { fromDate: ["These dates overlap another request"] });
    const [row] = await tx
      .insert(staffLeaveRequests)
      .values({ userId: ctx.user.id, kind: input.kind, fromDate: input.fromDate, toDate: input.toDate, part: input.part, days, reason: input.reason ?? null })
      .returning({ id: staffLeaveRequests.id });
    const id = row!.id;
    await audit({ action: "leave.requested", entityType: "staff_leave_request", entityId: id, actorUserId: ctx.user.id, metadata: { fromDate: input.fromDate, toDate: input.toDate, part: input.part, days }, tx });
    await notifyLeaveRequested({ id, name: ctx.user.displayName, fromDate: input.fromDate, toDate: input.toDate, part: input.part, days }, tx);
    return { id, days };
  });
}

/** Approve or decline a pending request (managers; never their own). */
export async function decideLeave(ctx: StaffContext, input: LeaveDecisionInput, now: Date = new Date()): Promise<{ approved: boolean }> {
  assertTeam(ctx);
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(staffLeaveRequests).where(eq(staffLeaveRequests.id, input.id)).for("update").limit(1);
    if (!row) throw notFoundError("This leave request could not be found.");
    if (row.userId === ctx.user.id) throw invalidStateError("Another manager decides your own leave.");
    if (row.status !== "pending") throw invalidStateError("This request was already decided or cancelled. Refresh the page.");
    const approved = input.decision === "approve";
    await tx
      .update(staffLeaveRequests)
      .set({ status: approved ? "approved" : "declined", decidedByUserId: ctx.user.id, decidedAt: now, decisionNote: input.note ?? null })
      .where(eq(staffLeaveRequests.id, row.id));
    await audit({
      action: "leave.decided",
      entityType: "staff_leave_request",
      entityId: row.id,
      actorUserId: ctx.user.id,
      metadata: { userId: row.userId, decision: approved ? "approved" : "declined", fromDate: row.fromDate, toDate: row.toDate, days: row.days },
      tx,
    });
    await notifyLeaveDecided({ id: row.id, userId: row.userId, approved, note: input.note ?? null, fromDate: row.fromDate, toDate: row.toDate, part: row.part, days: row.days }, tx);
    return { approved };
  });
}

/** The requester cancels a pending request, or an approved one that has not started. */
export async function cancelLeave(ctx: StaffContext, id: string, now: Date = new Date()): Promise<void> {
  const today = officeDayOf(now, officeZone());
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: staffLeaveRequests.id, status: staffLeaveRequests.status, fromDate: staffLeaveRequests.fromDate, toDate: staffLeaveRequests.toDate, days: staffLeaveRequests.days })
      .from(staffLeaveRequests)
      .where(and(eq(staffLeaveRequests.id, id), eq(staffLeaveRequests.userId, ctx.user.id)))
      .for("update")
      .limit(1);
    if (!row) throw notFoundError("This leave request could not be found.");
    if (!canCancelLeave(row, today)) {
      throw invalidStateError(row.status === "approved" ? "This leave has started. Ask a manager if the dates need to change." : "This request can no longer be cancelled.");
    }
    await tx.update(staffLeaveRequests).set({ status: "cancelled", cancelledAt: now }).where(eq(staffLeaveRequests.id, row.id));
    await audit({
      action: "leave.cancelled",
      entityType: "staff_leave_request",
      entityId: row.id,
      actorUserId: ctx.user.id,
      metadata: { previousStatus: row.status, fromDate: row.fromDate, toDate: row.toDate, days: row.days },
      tx,
    });
  });
}
