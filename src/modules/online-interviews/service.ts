import "server-only";

import { and, asc, eq, gte, isNotNull, isNull, lte, ne, or } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { bookingSlots, onlineInterviews, onlineInterviewTimes, slotBookings } from "@/db/schema";
import type { SlotBookingStatus } from "@/db/schema/bookings";
import { ActionError, type FieldErrors } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { maskEmail } from "@/lib/format";
import { logger } from "@/lib/logger";
import { audit } from "@/modules/audit";
import { venueNow } from "@/modules/bookings/rules";
import { setBookingStatus } from "@/modules/bookings/service";
import { loadEmailLook } from "@/modules/branding/email-look";
import type { StaffContext } from "@/modules/identity/authz";
import { sendEmail } from "@/modules/messaging";
import { notifyStaff } from "@/modules/notifications";
import { getSetting, getSettings } from "@/modules/settings";

import { buildEmployerEmail } from "./email";
import { assertOnlineStaff, type OnlineInterviewRow } from "./queries";
import { clampSetting, dayStart, dayWindowText, fillMissingTimes, formatIndia, formatInZone, reminderDue, timeFitsDay } from "./rules";
import { ONLINE_PERMISSION, slotAdminPath, TIME_FIELD_PREFIX, WORKER_JOINS_LABELS, type DetailsInput, type TimesInput } from "./schemas";

/**
 * Writes of online interviews: the call details of an interview day, each person's time, the call result and the
 * reminders. Only interview days, never cancelled ones; every change is audited. Attendance and results stay in the
 * bookings module (a call result may set attendance through setBookingStatus); scores stay on the score sheet.
 */

type DaySlot = { id: string; code: string; kind: string; title: string; date: string; startTime: string; endTime: string | null; status: string };

async function interviewDay(slotId: string, tx: DbOrTx): Promise<DaySlot> {
  const [slot] = await tx
    .select({ id: bookingSlots.id, code: bookingSlots.code, kind: bookingSlots.kind, title: bookingSlots.title, date: bookingSlots.date, startTime: bookingSlots.startTime, endTime: bookingSlots.endTime, status: bookingSlots.status })
    .from(bookingSlots)
    .where(eq(bookingSlots.id, slotId))
    .limit(1);
  if (!slot || slot.kind !== "interview") throw new ActionError("This interview day could not be found.", { code: "not_found" });
  if (slot.status === "cancelled") throw new ActionError("This interview day was cancelled, so its online details cannot be changed.");
  return slot;
}

async function interviewOf(slotId: string, tx: DbOrTx): Promise<OnlineInterviewRow> {
  const [row] = await tx.select().from(onlineInterviews).where(eq(onlineInterviews.slotId, slotId)).limit(1);
  if (!row) throw new ActionError("Save the meeting link and the employer's time zone first.");
  return row;
}

/** Bookings that are not cancelled, in the day's S.No order. */
async function activeBookings(slotId: string, tx: DbOrTx): Promise<{ id: string }[]> {
  return tx
    .select({ id: slotBookings.id })
    .from(slotBookings)
    .where(and(eq(slotBookings.slotId, slotId), ne(slotBookings.status, "cancelled")))
    .orderBy(asc(slotBookings.createdAt), asc(slotBookings.code));
}

/** What the employer's reminder email carries: a change to one of these sends it again (while still due). */
const EMAILED_FIELDS = ["meetingUrl", "meetingNote", "employerTimeZone", "employerEmail"] as const;

/** Set up or change the call details of an interview day. */
export async function saveOnlineDetails(ctx: StaffContext, input: DetailsInput): Promise<{ created: boolean; changed: number }> {
  assertOnlineStaff(ctx);
  return db.transaction(async (tx) => {
    const slot = await interviewDay(input.slotId, tx);
    const values = {
      meetingUrl: input.meetingUrl,
      meetingNote: input.meetingNote || null,
      employerTimeZone: input.employerTimeZone,
      employerContactName: input.employerContactName || null,
      employerEmail: input.employerEmail || null,
      workerJoins: input.workerJoins,
      minutesPerPerson: input.minutesPerPerson ?? null,
    };
    const [existing] = await tx.select().from(onlineInterviews).where(eq(onlineInterviews.slotId, slot.id)).for("update").limit(1);
    if (!existing) {
      const [row] = await tx
        .insert(onlineInterviews)
        .values({ ...values, slotId: slot.id, createdByUserId: ctx.user.id, updatedByUserId: ctx.user.id })
        .returning({ id: onlineInterviews.id });
      await audit({ action: "online_interview.created", entityType: "online_interview", entityId: row!.id, actorUserId: ctx.user.id, metadata: { slotId: slot.id, slotCode: slot.code, workerJoins: values.workerJoins }, tx });
      return { created: true, changed: 0 };
    }
    const changed = (Object.keys(values) as (keyof typeof values)[]).filter((key) => values[key] !== existing[key]);
    if (!changed.length) return { created: false, changed: 0 };
    const emailAgain = existing.employerRemindedAt !== null && changed.some((key) => (EMAILED_FIELDS as readonly string[]).includes(key));
    await tx
      .update(onlineInterviews)
      .set({ ...values, updatedByUserId: ctx.user.id, ...(emailAgain ? { employerRemindedAt: null } : {}) })
      .where(eq(onlineInterviews.id, existing.id));
    await audit({ action: "online_interview.updated", entityType: "online_interview", entityId: existing.id, actorUserId: ctx.user.id, metadata: { slotId: slot.id, slotCode: slot.code, changed, emailAgain }, tx });
    return { created: false, changed: changed.length };
  });
}

/**
 * Save the times typed for the day's people (blank clears a time). Each time must fall within the day; a person whose
 * call result is recorded keeps their time.
 */
export async function saveOnlineTimes(ctx: StaffContext, input: TimesInput): Promise<{ slotId: string; set: number; cleared: number }> {
  assertOnlineStaff(ctx);
  return db.transaction(async (tx) => {
    const slot = await interviewDay(input.slotId, tx);
    const interview = await interviewOf(slot.id, tx);
    const active = new Set((await activeBookings(slot.id, tx)).map((b) => b.id));
    const entries = Object.entries(input.times);
    if (entries.some(([id]) => !active.has(id))) throw new ActionError("The list of people changed. Reload the page and try again.");
    const existing = new Map((await tx.select().from(onlineInterviewTimes).where(eq(onlineInterviewTimes.onlineInterviewId, interview.id))).map((t) => [t.slotBookingId, t]));

    const errors: FieldErrors = {};
    for (const [id, time] of entries) {
      if (time && !timeFitsDay(time, slot)) errors[`${TIME_FIELD_PREFIX}${id}`] = [`${dayWindowText(slot)}.`];
      if (!time && existing.get(id)?.joinResult) errors[`${TIME_FIELD_PREFIX}${id}`] = ["The call result is recorded, so the time stays."];
    }
    if (Object.keys(errors).length) throw new ActionError("Please correct the highlighted times.", { fieldErrors: errors });

    let set = 0;
    let cleared = 0;
    for (const [id, time] of entries) {
      const prev = existing.get(id);
      if (time && prev?.startTime !== time) {
        await tx
          .insert(onlineInterviewTimes)
          .values({ onlineInterviewId: interview.id, slotBookingId: id, startTime: time, updatedByUserId: ctx.user.id })
          .onConflictDoUpdate({ target: onlineInterviewTimes.slotBookingId, set: { startTime: time, updatedByUserId: ctx.user.id } });
        set += 1;
      } else if (!time && prev) {
        await tx.delete(onlineInterviewTimes).where(eq(onlineInterviewTimes.id, prev.id));
        cleared += 1;
      }
    }
    if (set || cleared) {
      await audit({ action: "online_interview.times_saved", entityType: "online_interview", entityId: interview.id, actorUserId: ctx.user.id, metadata: { slotId: slot.id, slotCode: slot.code, set, cleared }, tx });
    }
    return { slotId: slot.id, set, cleared };
  });
}

/**
 * Give everyone without a time one, in the day's order: the start time, then every "minutes per person" (the day's
 * own number or the setting), skipping times already given. People who do not fit before the end are counted.
 */
export async function fillOnlineTimes(ctx: StaffContext, slotId: string): Promise<{ slotId: string; filled: number; left: number }> {
  assertOnlineStaff(ctx);
  const fallbackMinutes = clampSetting(await getSetting("online_interviews.default_minutes"), 5, 120, 15);
  return db.transaction(async (tx) => {
    const slot = await interviewDay(slotId, tx);
    const interview = await interviewOf(slot.id, tx);
    const [bookings, times] = await Promise.all([
      activeBookings(slot.id, tx),
      tx.select({ bookingId: onlineInterviewTimes.slotBookingId, time: onlineInterviewTimes.startTime }).from(onlineInterviewTimes).where(eq(onlineInterviewTimes.onlineInterviewId, interview.id)),
    ]);
    const given = new Map(times.map((t) => [t.bookingId, t.time]));
    const { assigned, left } = fillMissingTimes(
      bookings.map((b) => ({ id: b.id, time: given.get(b.id) ?? null })),
      { startTime: slot.startTime, endTime: slot.endTime, minutes: interview.minutesPerPerson ?? fallbackMinutes },
    );
    if (assigned.size) {
      await tx
        .insert(onlineInterviewTimes)
        .values([...assigned].map(([bookingId, time]) => ({ onlineInterviewId: interview.id, slotBookingId: bookingId, startTime: time, updatedByUserId: ctx.user.id })))
        .onConflictDoNothing({ target: onlineInterviewTimes.slotBookingId });
      await audit({ action: "online_interview.times_filled", entityType: "online_interview", entityId: interview.id, actorUserId: ctx.user.id, metadata: { slotId: slot.id, slotCode: slot.code, filled: assigned.size, left }, tx });
    }
    return { slotId: slot.id, filled: assigned.size, left };
  });
}

/** The booking's time row with its day, for the per-person buttons. */
async function personRef(bookingId: string, tx: DbOrTx) {
  const [row] = await tx
    .select({ timeId: onlineInterviewTimes.id, joinResult: onlineInterviewTimes.joinResult, bookingCode: slotBookings.code, bookingStatus: slotBookings.status, slotId: bookingSlots.id, slotCode: bookingSlots.code, slotStatus: bookingSlots.status })
    .from(onlineInterviewTimes)
    .innerJoin(slotBookings, eq(slotBookings.id, onlineInterviewTimes.slotBookingId))
    .innerJoin(onlineInterviews, eq(onlineInterviews.id, onlineInterviewTimes.onlineInterviewId))
    .innerJoin(bookingSlots, eq(bookingSlots.id, onlineInterviews.slotId))
    .where(eq(onlineInterviewTimes.slotBookingId, bookingId))
    .limit(1);
  if (!row) throw new ActionError("Give this person an interview time first.", { code: "not_found" });
  if (row.slotStatus === "cancelled") throw new ActionError("This interview day was cancelled.");
  if (row.bookingStatus === "cancelled") throw new ActionError("This booking was cancelled.");
  return row;
}

/** Joined marks the person attended, No answer marks them did not come; Connection problem leaves attendance alone. */
const ATTENDANCE: Record<NonNullable<typeof onlineInterviewTimes.$inferSelect.joinResult>, SlotBookingStatus | null> = { joined: "attended", no_answer: "no_show", connection_problem: null };

/** Record how a person's call went, and the attendance it means (bookings service). */
export async function setJoinResult(ctx: StaffContext, input: { bookingId: string; result: keyof typeof ATTENDANCE }): Promise<{ slotId: string; attendance: boolean }> {
  assertOnlineStaff(ctx);
  const ref = await db.transaction(async (tx) => {
    const row = await personRef(input.bookingId, tx);
    if (row.joinResult !== input.result) {
      await tx.update(onlineInterviewTimes).set({ joinResult: input.result, updatedByUserId: ctx.user.id }).where(eq(onlineInterviewTimes.id, row.timeId));
      await audit({ action: "online_interview.join_result", entityType: "slot_booking", entityId: input.bookingId, actorUserId: ctx.user.id, metadata: { slotId: row.slotId, bookingCode: row.bookingCode, from: row.joinResult, to: input.result }, tx });
    }
    return row;
  });
  const status = ATTENDANCE[input.result];
  const attendance = status ? (await setBookingStatus(ctx, { id: input.bookingId, status })).changed : false;
  return { slotId: ref.slotId, attendance };
}

/** Staff pressed "Reminded" after sending the WhatsApp reminder. */
export async function markWorkerReminded(ctx: StaffContext, bookingId: string): Promise<{ slotId: string }> {
  assertOnlineStaff(ctx);
  return db.transaction(async (tx) => {
    const row = await personRef(bookingId, tx);
    await tx.update(onlineInterviewTimes).set({ workerRemindedAt: new Date(), updatedByUserId: ctx.user.id }).where(eq(onlineInterviewTimes.id, row.timeId));
    await audit({ action: "online_interview.worker_reminded", entityType: "slot_booking", entityId: bookingId, actorUserId: ctx.user.id, metadata: { slotId: row.slotId, bookingCode: row.bookingCode }, tx });
    return { slotId: row.slotId };
  });
}

// ---------------------------------------------------------------------------
// Reminders (task online_interviews.reminders)
// ---------------------------------------------------------------------------

type DueRow = { oi: OnlineInterviewRow; slot: { id: string; code: string; title: string; date: string; startTime: string } };

/** Venue clock times of the people with a time (cancelled bookings left out). */
async function dayTimes(interviewId: string): Promise<string[]> {
  const rows = await db
    .select({ time: onlineInterviewTimes.startTime })
    .from(onlineInterviewTimes)
    .innerJoin(slotBookings, eq(slotBookings.id, onlineInterviewTimes.slotBookingId))
    .where(and(eq(onlineInterviewTimes.onlineInterviewId, interviewId), ne(slotBookings.status, "cancelled")));
  return rows.map((r) => r.time);
}

/** One in-app reminder to the staff with recruitment.assessments, claimed by staffRemindedAt (sent once). */
async function remindStaff({ oi, slot }: DueRow, now: Date): Promise<boolean> {
  const [people, times] = await Promise.all([activeBookings(slot.id, db), dayTimes(oi.id)]);
  return db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(onlineInterviews)
      .set({ staffRemindedAt: now })
      .where(and(eq(onlineInterviews.id, oi.id), isNull(onlineInterviews.staffRemindedAt)))
      .returning({ id: onlineInterviews.id });
    if (!claimed) return false;
    await notifyStaff(
      {
        event: "online_interview.starting",
        permission: ONLINE_PERMISSION,
        data: { title: slot.title, code: slot.code, time: formatIndia(slot.startTime), employerTime: formatInZone(slot.date, slot.startTime, oi.employerTimeZone), people: people.length, timed: times.length, joins: WORKER_JOINS_LABELS[oi.workerJoins] },
        link: slotAdminPath(slot.id),
        channels: ["in_app"],
        dedupeKey: `online-interview-start:${oi.id}`,
      },
      { tx },
    );
    return true;
  });
}

/**
 * The one email to the employer, claimed by employerRemindedAt before sending; a failed send releases the claim so
 * the next run tries again.
 */
async function emailEmployer({ oi, slot }: DueRow, now: Date): Promise<"sent" | "failed" | "skipped"> {
  const [claimed] = await db
    .update(onlineInterviews)
    .set({ employerRemindedAt: now })
    .where(and(eq(onlineInterviews.id, oi.id), isNull(onlineInterviews.employerRemindedAt), isNotNull(onlineInterviews.employerEmail)))
    .returning();
  if (!claimed?.employerEmail) return "skipped";
  const email = buildEmployerEmail({
    contactName: claimed.employerContactName,
    title: slot.title,
    code: slot.code,
    date: slot.date,
    startTime: slot.startTime,
    employerTimeZone: claimed.employerTimeZone,
    meetingUrl: claimed.meetingUrl,
    meetingNote: claimed.meetingNote,
    ownPhone: claimed.workerJoins === "own_phone",
    times: await dayTimes(claimed.id),
    appUrl: absoluteUrl("/").replace(/\/+$/, ""),
    look: await loadEmailLook(),
  });
  const result = await sendEmail({ to: claimed.employerEmail, subject: email.subject, html: email.html, text: email.text, tags: ["online-interview"] });
  if (result.ok) {
    await audit({ action: "online_interview.employer_emailed", entityType: "online_interview", entityId: claimed.id, actorType: "system", metadata: { slotId: slot.id, slotCode: slot.code, to: maskEmail(claimed.employerEmail) } });
    return "sent";
  }
  await db.update(onlineInterviews).set({ employerRemindedAt: null }).where(and(eq(onlineInterviews.id, claimed.id), eq(onlineInterviews.employerRemindedAt, now)));
  logger.warn("online_interviews: employer reminder email failed", { slotCode: slot.code, provider: result.provider, error: result.error });
  return "failed";
}

/**
 * Reminders due now: staff `online_interviews.staff_remind_minutes` before the day starts, the employer
 * `online_interviews.employer_remind_hours` before (only with an email). Each once; never after the start. The task
 * handler checks the switches first.
 */
export async function sendDueReminders(now: Date = new Date()): Promise<{ staff: number; employer: number; failed: number }> {
  const settings = await getSettings(["online_interviews.staff_remind_minutes", "online_interviews.employer_remind_hours"]);
  const staffLead = clampSetting(settings["online_interviews.staff_remind_minutes"], 10, 1440, 60);
  const employerLead = clampSetting(settings["online_interviews.employer_remind_hours"], 1, 72, 24) * 60;
  const today = venueNow(now).date;
  const until = venueNow(new Date(now.getTime() + Math.max(staffLead, employerLead) * 60_000)).date;
  const rows: DueRow[] = await db
    .select({ oi: onlineInterviews, slot: { id: bookingSlots.id, code: bookingSlots.code, title: bookingSlots.title, date: bookingSlots.date, startTime: bookingSlots.startTime } })
    .from(onlineInterviews)
    .innerJoin(bookingSlots, eq(bookingSlots.id, onlineInterviews.slotId))
    .where(
      and(
        eq(bookingSlots.kind, "interview"),
        ne(bookingSlots.status, "cancelled"),
        gte(bookingSlots.date, today),
        lte(bookingSlots.date, until),
        or(isNull(onlineInterviews.staffRemindedAt), and(isNull(onlineInterviews.employerRemindedAt), isNotNull(onlineInterviews.employerEmail))),
      ),
    )
    .orderBy(asc(bookingSlots.date), asc(bookingSlots.startTime))
    .limit(200);

  const summary = { staff: 0, employer: 0, failed: 0 };
  for (const row of rows) {
    const start = dayStart(row.slot);
    if (!row.oi.staffRemindedAt && reminderDue(start, staffLead, now) && (await remindStaff(row, now))) summary.staff += 1;
    if (row.oi.employerEmail && !row.oi.employerRemindedAt && reminderDue(start, employerLead, now)) {
      const outcome = await emailEmployer(row, now);
      if (outcome === "sent") summary.employer += 1;
      else if (outcome === "failed") summary.failed += 1;
    }
  }
  return summary;
}
