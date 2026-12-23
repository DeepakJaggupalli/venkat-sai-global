import "server-only";

import { and, asc, count, desc, eq, gte, lt, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { bookingSlots, onlineInterviews, onlineInterviewTimes, slotBookings, users } from "@/db/schema";
import type { BookingSlotStatus } from "@/db/schema/bookings";
import type { OnlineInterviewWorkerJoins } from "@/db/schema/online-interviews";
import { isLocale, type Locale } from "@/i18n/config";
import { ActionError } from "@/lib/actions";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { venueNow } from "@/modules/bookings/rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { loadSheetView } from "@/modules/interview-scores/view";

import { ONLINE_PERMISSION, type ListWhen } from "./schemas";

/**
 * Reads of online interview days. Staff reads need recruitment.assessments. The entry pass read is by booking code
 * (the pass page has already checked its signed token) and gives the link only when workers join on their own phone;
 * the score sheet read gives numbers and times only (never names, phones or emails).
 */

export type OnlineInterviewRow = typeof onlineInterviews.$inferSelect;
export type OnlineTimeRow = typeof onlineInterviewTimes.$inferSelect;

export function assertOnlineStaff(ctx: StaffContext): void {
  if (!staffCan(ctx, ONLINE_PERMISSION)) throw new ActionError("You do not have permission to manage interview days.", { code: "forbidden" });
}

export type SlotOnlineModel = {
  interview: OnlineInterviewRow | null;
  /** Per booking id. */
  times: Map<string, OnlineTimeRow>;
  /** The language of the account a booking was made from (en, hi or te), per booking id. */
  locales: Map<string, Locale>;
};

/** The online details of one interview day for its page (nothing when the day has none). */
export async function loadSlotOnline(ctx: StaffContext, slotId: string): Promise<SlotOnlineModel> {
  assertOnlineStaff(ctx);
  const [interview] = await db.select().from(onlineInterviews).where(eq(onlineInterviews.slotId, slotId)).limit(1);
  if (!interview) return { interview: null, times: new Map(), locales: new Map() };
  const [times, accounts] = await Promise.all([
    db.select().from(onlineInterviewTimes).where(eq(onlineInterviewTimes.onlineInterviewId, interview.id)),
    db.select({ bookingId: slotBookings.id, locale: users.locale }).from(slotBookings).innerJoin(users, eq(users.id, slotBookings.userId)).where(eq(slotBookings.slotId, slotId)),
  ]);
  const locales = new Map<string, Locale>();
  for (const a of accounts) if (isLocale(a.locale)) locales.set(a.bookingId, a.locale);
  return { interview, times: new Map(times.map((t) => [t.slotBookingId, t])), locales };
}

export type OnlineDayListItem = {
  slotId: string;
  code: string;
  title: string;
  employerName: string | null;
  date: string;
  startTime: string;
  endTime: string | null;
  slotStatus: BookingSlotStatus;
  employerTimeZone: string;
  workerJoins: OnlineInterviewWorkerJoins;
  hasEmployerEmail: boolean;
  employerRemindedAt: Date | null;
  staffRemindedAt: Date | null;
  /** Bookings that are not cancelled. */
  people: number;
  /** Of them, with a time. */
  timed: number;
  joined: number;
};

const activePeopleSql = sql<number>`(select count(*)::int from ${slotBookings} where ${slotBookings.slotId} = ${bookingSlots.id} and ${slotBookings.status} <> 'cancelled')`;
const timedSql = sql<number>`(select count(*)::int from ${onlineInterviewTimes} t join ${slotBookings} b on b.id = t.slot_booking_id where t.online_interview_id = ${onlineInterviews.id} and b.status <> 'cancelled')`;
const joinedSql = sql<number>`(select count(*)::int from ${onlineInterviewTimes} t join ${slotBookings} b on b.id = t.slot_booking_id where t.online_interview_id = ${onlineInterviews.id} and b.status <> 'cancelled' and t.join_result = 'joined')`;

/** Online interview days: upcoming (today on, soonest first) or past (latest first), every slot status. */
export async function listOnlineDays(ctx: StaffContext, when: ListWhen, page: PageQuery, now: Date = new Date()): Promise<Paginated<OnlineDayListItem>> {
  assertOnlineStaff(ctx);
  const today = venueNow(now).date;
  const condition = and(eq(bookingSlots.kind, "interview"), when === "past" ? lt(bookingSlots.date, today) : gte(bookingSlots.date, today));
  const order = when === "past" ? [desc(bookingSlots.date), desc(bookingSlots.startTime)] : [asc(bookingSlots.date), asc(bookingSlots.startTime)];
  const [rows, totals] = await Promise.all([
    db
      .select({ oi: onlineInterviews, slot: bookingSlots, people: activePeopleSql, timed: timedSql, joined: joinedSql })
      .from(onlineInterviews)
      .innerJoin(bookingSlots, eq(bookingSlots.id, onlineInterviews.slotId))
      .where(condition)
      .orderBy(...order, asc(bookingSlots.code))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ value: count() }).from(onlineInterviews).innerJoin(bookingSlots, eq(bookingSlots.id, onlineInterviews.slotId)).where(condition),
  ]);
  const items = rows.map(
    ({ oi, slot, people, timed, joined }): OnlineDayListItem => ({
      slotId: slot.id,
      code: slot.code,
      title: slot.title,
      employerName: slot.employerName,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      slotStatus: slot.status,
      employerTimeZone: oi.employerTimeZone,
      workerJoins: oi.workerJoins,
      hasEmployerEmail: Boolean(oi.employerEmail),
      employerRemindedAt: oi.employerRemindedAt,
      staffRemindedAt: oi.staffRemindedAt,
      people: Number(people ?? 0),
      timed: Number(timed ?? 0),
      joined: Number(joined ?? 0),
    }),
  );
  return paginated(items, totals[0]?.value ?? 0, page);
}

export type PassNoteView = {
  date: string;
  /** The person's time (venue clock), or null while staff have not given one. */
  time: string | null;
  workerJoins: OnlineInterviewWorkerJoins;
  /** Only when the worker joins on their own phone. */
  meetingUrl: string | null;
  meetingNote: string | null;
};

/** The entry pass note of a booking on an online interview day (null: not online, cancelled or unknown). */
export async function passNoteView(bookingCode: string): Promise<PassNoteView | null> {
  const [row] = await db
    .select({ date: bookingSlots.date, time: onlineInterviewTimes.startTime, workerJoins: onlineInterviews.workerJoins, meetingUrl: onlineInterviews.meetingUrl, meetingNote: onlineInterviews.meetingNote })
    .from(slotBookings)
    .innerJoin(bookingSlots, eq(bookingSlots.id, slotBookings.slotId))
    .innerJoin(onlineInterviews, eq(onlineInterviews.slotId, bookingSlots.id))
    .leftJoin(onlineInterviewTimes, and(eq(onlineInterviewTimes.slotBookingId, slotBookings.id), eq(onlineInterviewTimes.onlineInterviewId, onlineInterviews.id)))
    .where(and(eq(slotBookings.code, bookingCode), ne(slotBookings.status, "cancelled"), ne(bookingSlots.status, "cancelled"), eq(bookingSlots.kind, "interview")))
    .limit(1);
  if (!row) return null;
  const ownPhone = row.workerJoins === "own_phone";
  return { date: row.date, time: row.time ?? null, workerJoins: row.workerJoins, meetingUrl: ownPhone ? row.meetingUrl : null, meetingNote: ownPhone ? row.meetingNote : null };
}

export type SheetNoteView = {
  date: string;
  meetingUrl: string;
  meetingNote: string | null;
  employerTimeZone: string;
  /** "Candidate N" numbers the employer sees on the sheet, with their time (venue clock), in time order. */
  times: { number: number; time: string }[];
};

/**
 * The employer's score sheet note: the link, the note and each sheet number's time. People the sheet hides from the
 * employer (cancelled, under 18) are left out, as on the sheet; no names.
 */
export async function sheetNoteView(slotId: string): Promise<SheetNoteView | null> {
  const [interview] = await db
    .select({ id: onlineInterviews.id, meetingUrl: onlineInterviews.meetingUrl, meetingNote: onlineInterviews.meetingNote, employerTimeZone: onlineInterviews.employerTimeZone, date: bookingSlots.date })
    .from(onlineInterviews)
    .innerJoin(bookingSlots, eq(bookingSlots.id, onlineInterviews.slotId))
    .where(and(eq(onlineInterviews.slotId, slotId), eq(bookingSlots.kind, "interview")))
    .limit(1);
  if (!interview) return null;
  const [times, view] = await Promise.all([
    db.select({ bookingId: onlineInterviewTimes.slotBookingId, time: onlineInterviewTimes.startTime }).from(onlineInterviewTimes).where(eq(onlineInterviewTimes.onlineInterviewId, interview.id)),
    loadSheetView({ slotId }),
  ]);
  const byBooking = new Map(times.map((t) => [t.bookingId, t.time]));
  const numbered = (view?.people ?? [])
    .filter((p) => p.hidden === null && byBooking.has(p.bookingId))
    .map((p) => ({ number: p.number, time: byBooking.get(p.bookingId)! }))
    .sort((a, b) => a.time.localeCompare(b.time) || a.number - b.number);
  return { date: interview.date, meetingUrl: interview.meetingUrl, meetingNote: interview.meetingNote, employerTimeZone: interview.employerTimeZone, times: numbered };
}
