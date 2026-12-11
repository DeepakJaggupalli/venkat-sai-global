import "server-only";

import { and, eq, inArray, isNotNull, lt, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { internalNotes, leads, tasks, users } from "@/db/schema";
import { logger } from "@/lib/logger";
import { addDays, localDate } from "@/modules/analytics/range";
import { audit } from "@/modules/audit";
import { notify } from "@/modules/notifications";
import { zonedLocalToUtc } from "@/modules/recruitment/timezone";
import { getSetting, isFeatureEnabled } from "@/modules/settings";

import { OPEN_LEAD_STATUSES } from "./constants";
import { STAFF_TASKS_HREF } from "./links";
import { userZone } from "./task-access";
import { OPEN_TASK_STATUSES } from "./task-rules";

/**
 * Staff tasks background work: the morning summary (staff_tasks.morning_summary, hourly) and the retention cleanup
 * (staff_tasks.cleanup, daily). Both are idempotent.
 */

/** The summary goes out within this many hours of the set hour (catches up when the scheduler missed a run). */
export const SUMMARY_WINDOW_HOURS = 3;
const DAY_MS = 86_400_000;

export type MorningCounts = { overdue: number; dueToday: number; followUps: number };

/** Local hour (0-23) of an instant in a zone. */
function localHour(now: Date, zone: string): number {
  const hour = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(now);
  return Number(hour);
}

/** Is it time for the summary in this zone ([hour, hour + SUMMARY_WINDOW_HOURS))? */
export function inSummaryWindow(now: Date, zone: string, summaryHour: number): boolean {
  const hour = localHour(now, zone);
  return hour >= summaryHour && hour < summaryHour + SUMMARY_WINDOW_HOURS;
}

/**
 * One person's counts: open tasks overdue, open tasks due later today, and their open leads with a follow-up due by
 * tonight. Missed follow-ups are included (they still need a call), so the message says "due today or overdue".
 */
async function morningCounts(userId: string, now: Date, endOfToday: Date): Promise<MorningCounts> {
  const [taskRow] = await db
    .select({
      overdue: sql<number>`count(*) filter (where ${tasks.dueAt} < ${now})::int`,
      dueToday: sql<number>`count(*) filter (where ${tasks.dueAt} >= ${now} and ${tasks.dueAt} < ${endOfToday})::int`,
    })
    .from(tasks)
    .where(and(eq(tasks.assignedToUserId, userId), inArray(tasks.status, [...OPEN_TASK_STATUSES])));
  const [leadRow] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(leads)
    .where(and(eq(leads.assignedToUserId, userId), inArray(leads.status, [...OPEN_LEAD_STATUSES]), lt(leads.nextFollowUpAt, endOfToday)));
  return { overdue: taskRow?.overdue ?? 0, dueToday: taskRow?.dueToday ?? 0, followUps: leadRow?.value ?? 0 };
}

/**
 * One in-app and email message a day per active staff member who has tasks overdue or due today, or lead follow-ups
 * due today or overdue: counts only (never titles, names or record codes, as the email may reach a personal inbox). Sent in each
 * person's own zone inside the summary window; the per-day dedupe key stops a second copy. Needs both switches.
 */
export async function runTaskMorningSummary(now: Date = new Date()): Promise<{ checked: number; sent: number; skipped?: "switched_off" }> {
  if (!(await isFeatureEnabled("ops.staff_tasks")) || !(await isFeatureEnabled("ops.staff_tasks_summary"))) return { checked: 0, sent: 0, skipped: "switched_off" };
  const summaryHour = await getSetting("staff_tasks.summary_hour");
  const people = await db
    .select({ id: users.id, timezone: users.timezone })
    .from(users)
    .where(and(eq(users.isStaff, true), eq(users.status, "active")))
    .limit(2000);
  let checked = 0;
  let sent = 0;
  for (const person of people) {
    const zone = userZone(person.timezone);
    if (!inSummaryWindow(now, zone, summaryHour)) continue;
    checked += 1;
    try {
      const today = localDate(now, zone);
      const counts = await morningCounts(person.id, now, zonedLocalToUtc(`${addDays(today, 1)}T00:00`, zone));
      const total = counts.overdue + counts.dueToday + counts.followUps;
      if (!total) continue;
      // A count of 0 is sent as null so the template leaves its line out.
      const orNull = (n: number) => (n > 0 ? n : null);
      await notify({
        event: "work.daily_summary",
        recipients: [{ userId: person.id }],
        data: { total, overdue: orNull(counts.overdue), dueToday: orNull(counts.dueToday), followUps: orNull(counts.followUps) },
        link: STAFF_TASKS_HREF,
        dedupeKey: `task-summary:${person.id}:${today}`,
      });
      sent += 1;
    } catch (error) {
      logger.error("Task morning summary failed", { userId: person.id, error });
    }
  }
  return { checked, sent };
}

/**
 * Retention: delete finished tasks (done, by completion time) and cancelled tasks (by last change) older than
 * staff_tasks.keep_done_days, with the notes written on them, in one transaction. Open tasks are never deleted.
 * Runs whatever the switches say (keeping data no longer than needed is a privacy duty). One audit row, counts only.
 */
export async function runTaskCleanup(now: Date = new Date()): Promise<{ done: number; cancelled: number; notes: number }> {
  const cutoff = new Date(now.getTime() - (await getSetting("staff_tasks.keep_done_days")) * DAY_MS);
  return db.transaction(async (tx) => {
    const old = await tx
      .select({ id: tasks.id, status: tasks.status })
      .from(tasks)
      .where(
        or(
          and(eq(tasks.status, "done"), isNotNull(tasks.completedAt), lt(tasks.completedAt, cutoff)),
          and(eq(tasks.status, "cancelled"), lt(tasks.updatedAt, cutoff)),
        ),
      )
      .limit(5000);
    if (!old.length) return { done: 0, cancelled: 0, notes: 0 };
    const ids = old.map((t) => t.id);
    const notes = await tx
      .delete(internalNotes)
      .where(and(eq(internalNotes.entityType, "task"), inArray(internalNotes.entityId, ids)))
      .returning({ id: internalNotes.id });
    await tx.delete(tasks).where(inArray(tasks.id, ids));
    const result = { done: old.filter((t) => t.status === "done").length, cancelled: old.filter((t) => t.status === "cancelled").length, notes: notes.length };
    await audit({ action: "task.cleanup", entityType: "task", metadata: { ...result, keepDays: Math.round((now.getTime() - cutoff.getTime()) / DAY_MS) }, actorType: "system", tx });
    return result;
  });
}
