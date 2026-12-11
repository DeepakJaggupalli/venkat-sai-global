import "server-only";

import { and, asc, desc, eq, gte, inArray, ne, notInArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { bookingSlots, slotBookings, users, walkinQueueDays, walkinQueueTokens } from "@/db/schema";
import type { BookingSlotKind, BookingSlotStatus, SlotBookingStatus } from "@/db/schema/bookings";
import type { QueueTokenSource, QueueTokenStatus } from "@/db/schema/walkin-queue";
import { maskPhone } from "@/lib/format";
import { venueNow } from "@/modules/bookings/rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureOff } from "@/modules/settings/feature-gate";

import { assertQueueStaff, type QueueDayRow } from "./internal";
import { dateMinusDays, daySummary, displayModel, PAST_DAYS_LISTED, ticketModel, type DaySummary, type DisplayModel, type TicketModel } from "./rules";
import { readQueueLink, readTicketToken } from "./tokens";

/**
 * Reads of the token queue: the staff list and desk (recruitment.assessments, switch ops.walkin_queue), the check-in
 * card and slot button, and the public display and ticket views behind signed links. Staff see first names only;
 * a door walk-in's mobile number is masked (reveal: service.revealDoorPhone, logged).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIVE = ne(walkinQueueTokens.status, "cancelled");

export type QueueDayListItem = {
  id: string;
  date: string;
  venue: string;
  title: string | null;
  status: QueueDayRow["status"];
  issued: number;
  waiting: number;
  served: number;
};

/** Today and later (soonest first), and the closed or past queues of the last PAST_DAYS_LISTED days (latest first). */
export async function listQueueDays(ctx: StaffContext, now: Date = new Date()): Promise<{ current: QueueDayListItem[]; past: QueueDayListItem[] }> {
  await assertQueueStaff(ctx);
  const today = venueNow(now).date;
  const rows = await db
    .select({
      id: walkinQueueDays.id,
      date: walkinQueueDays.date,
      venue: walkinQueueDays.venue,
      title: walkinQueueDays.title,
      status: walkinQueueDays.status,
      issued: sql<number>`count(${walkinQueueTokens.id})::int`,
      waiting: sql<number>`count(${walkinQueueTokens.id}) filter (where ${walkinQueueTokens.status} = 'waiting')::int`,
      served: sql<number>`count(${walkinQueueTokens.id}) filter (where ${walkinQueueTokens.status} = 'served')::int`,
    })
    .from(walkinQueueDays)
    .leftJoin(walkinQueueTokens, eq(walkinQueueTokens.dayId, walkinQueueDays.id))
    .where(gte(walkinQueueDays.date, dateMinusDays(today, PAST_DAYS_LISTED)))
    .groupBy(walkinQueueDays.id)
    .orderBy(asc(walkinQueueDays.date), asc(walkinQueueDays.venue));
  const items = rows.map((r) => ({ ...r, issued: Number(r.issued), waiting: Number(r.waiting), served: Number(r.served) }));
  return {
    current: items.filter((d) => d.date >= today && d.status === "open"),
    past: items.filter((d) => d.date < today || d.status === "closed").reverse(),
  };
}

export type DeskSlot = {
  id: string;
  code: string;
  kind: BookingSlotKind;
  title: string;
  trade: string;
  startTime: string;
  endTime: string | null;
  status: BookingSlotStatus;
  employerName: string | null;
};

export type DeskToken = {
  id: string;
  number: number;
  source: QueueTokenSource;
  status: QueueTokenStatus;
  firstName: string | null;
  /** Door walk-ins without a booking: the masked mobile (the full number only through the logged reveal). */
  phoneMasked: string | null;
  slotId: string | null;
  bookingId: string | null;
  bookingCode: string | null;
  counter: string | null;
  callCount: number;
  queuedAt: Date;
  calledAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
};

export type QueueDesk = {
  day: QueueDayRow;
  createdByName: string | null;
  closedByName: string | null;
  /** The non-cancelled test, training and interview slots of the queue's date, by start time. */
  slots: DeskSlot[];
  /** Every token of the day, in queue order (queued time, then number). */
  tokens: DeskToken[];
  summary: DaySummary;
  /** The queue's date is today (venue time): only then can tokens be given. */
  isToday: boolean;
  /** May the viewer reveal door walk-ins' mobile numbers (candidates.view_contact)? */
  canContact: boolean;
};

const createdBy = alias(users, "queue_created_by");
const closedBy = alias(users, "queue_closed_by");

async function slotsOn(date: string): Promise<DeskSlot[]> {
  return db
    .select({
      id: bookingSlots.id,
      code: bookingSlots.code,
      kind: bookingSlots.kind,
      title: bookingSlots.title,
      trade: bookingSlots.trade,
      startTime: bookingSlots.startTime,
      endTime: bookingSlots.endTime,
      status: bookingSlots.status,
      employerName: bookingSlots.employerName,
    })
    .from(bookingSlots)
    .where(and(eq(bookingSlots.date, date), ne(bookingSlots.status, "cancelled")))
    .orderBy(asc(bookingSlots.startTime), asc(bookingSlots.code));
}

/** The desk page of one queue. Null for an unknown or malformed id. */
export async function getQueueDesk(ctx: StaffContext, id: string, now: Date = new Date()): Promise<QueueDesk | null> {
  await assertQueueStaff(ctx);
  if (!UUID.test(id)) return null;
  const [row] = await db
    .select({ day: walkinQueueDays, createdByName: createdBy.displayName, closedByName: closedBy.displayName })
    .from(walkinQueueDays)
    .leftJoin(createdBy, eq(createdBy.id, walkinQueueDays.createdByUserId))
    .leftJoin(closedBy, eq(closedBy.id, walkinQueueDays.closedByUserId))
    .where(eq(walkinQueueDays.id, id))
    .limit(1);
  if (!row) return null;
  const [slots, tokenRows] = await Promise.all([
    slotsOn(row.day.date),
    db
      .select({ t: walkinQueueTokens, bookingCode: slotBookings.code })
      .from(walkinQueueTokens)
      .leftJoin(slotBookings, eq(slotBookings.id, walkinQueueTokens.slotBookingId))
      .where(eq(walkinQueueTokens.dayId, id))
      .orderBy(asc(walkinQueueTokens.queuedAt), asc(walkinQueueTokens.number)),
  ]);
  const tokens = tokenRows.map(
    ({ t, bookingCode }): DeskToken => ({
      id: t.id,
      number: t.number,
      source: t.source,
      status: t.status,
      firstName: t.firstName,
      phoneMasked: t.phone ? maskPhone(t.phone) : null,
      slotId: t.slotId,
      bookingId: t.slotBookingId,
      bookingCode: bookingCode ?? null,
      counter: t.counter,
      callCount: t.callCount,
      queuedAt: t.queuedAt,
      calledAt: t.calledAt,
      finishedAt: t.finishedAt,
      createdAt: t.createdAt,
    }),
  );
  return {
    day: row.day,
    createdByName: row.createdByName ?? null,
    closedByName: row.closedByName ?? null,
    slots,
    tokens,
    summary: daySummary(tokenRows.map(({ t }) => t)),
    isToday: row.day.date === venueNow(now).date,
    canContact: staffCan(ctx, "candidates.view_contact"),
  };
}

export type IssuableBooking = { id: string; code: string; name: string; trade: string; slotId: string; slotTitle: string; status: SlotBookingStatus };

/**
 * Bookings that can get a token on this queue: on a non-cancelled slot of its date, booked or attended, without a live
 * token today. Names for the desk's searchable list; no phone numbers.
 */
export async function listIssuableBookings(ctx: StaffContext, day: Pick<QueueDayRow, "id" | "date">): Promise<IssuableBooking[]> {
  await assertQueueStaff(ctx);
  const withToken = db
    .select({ id: walkinQueueTokens.slotBookingId })
    .from(walkinQueueTokens)
    .where(and(eq(walkinQueueTokens.dayId, day.id), LIVE, sql`${walkinQueueTokens.slotBookingId} is not null`));
  return db
    .select({ id: slotBookings.id, code: slotBookings.code, name: slotBookings.name, trade: slotBookings.trade, slotId: bookingSlots.id, slotTitle: bookingSlots.title, status: slotBookings.status })
    .from(slotBookings)
    .innerJoin(bookingSlots, eq(bookingSlots.id, slotBookings.slotId))
    .where(and(eq(bookingSlots.date, day.date), ne(bookingSlots.status, "cancelled"), inArray(slotBookings.status, ["booked", "attended"]), notInArray(slotBookings.id, withToken)))
    .orderBy(asc(bookingSlots.startTime), asc(slotBookings.name));
}

/** Open queues of a date (the slot page button and the check-in card). */
export async function openQueuesOn(ctx: StaffContext, date: string): Promise<{ id: string; venue: string; title: string | null }[]> {
  await assertQueueStaff(ctx);
  return db
    .select({ id: walkinQueueDays.id, venue: walkinQueueDays.venue, title: walkinQueueDays.title })
    .from(walkinQueueDays)
    .where(and(eq(walkinQueueDays.date, date), eq(walkinQueueDays.status, "open")))
    .orderBy(asc(walkinQueueDays.venue));
}

/** Date and place of a booking slot, to prefill "Start a queue" from the slot's page (?slot=). Not its title: slot titles may name an employer, which never goes on the screen. */
export async function slotPrefill(ctx: StaffContext, slotId: string | undefined): Promise<{ date: string; venue: string } | null> {
  await assertQueueStaff(ctx);
  if (!slotId || !UUID.test(slotId)) return null;
  const [slot] = await db
    .select({ date: bookingSlots.date, venue: bookingSlots.venue })
    .from(bookingSlots)
    .where(and(eq(bookingSlots.id, slotId), ne(bookingSlots.status, "cancelled")))
    .limit(1);
  return slot ?? null;
}

/** The live token of a booking on a date's queues (check-in card), or null. */
export async function tokenForBooking(ctx: StaffContext, bookingId: string): Promise<{ dayId: string; number: number; status: QueueTokenStatus; venue: string } | null> {
  await assertQueueStaff(ctx);
  const [row] = await db
    .select({ dayId: walkinQueueTokens.dayId, number: walkinQueueTokens.number, status: walkinQueueTokens.status, venue: walkinQueueDays.venue })
    .from(walkinQueueTokens)
    .innerJoin(walkinQueueDays, eq(walkinQueueDays.id, walkinQueueTokens.dayId))
    .where(and(eq(walkinQueueTokens.slotBookingId, bookingId), LIVE))
    .orderBy(desc(walkinQueueDays.date))
    .limit(1);
  return row ?? null;
}

/** Tokens the display and ticket need (no personal data). */
async function queueState(dayId: string) {
  return db
    .select({
      id: walkinQueueTokens.id,
      number: walkinQueueTokens.number,
      status: walkinQueueTokens.status,
      queuedAt: walkinQueueTokens.queuedAt,
      counter: walkinQueueTokens.counter,
      calledAt: walkinQueueTokens.calledAt,
      callCount: walkinQueueTokens.callCount,
    })
    .from(walkinQueueTokens)
    .where(and(eq(walkinQueueTokens.dayId, dayId), inArray(walkinQueueTokens.status, ["waiting", "called"])));
}

/**
 * The waiting-room display behind a signed display link: null when the switch is off or the link is forged, ended or
 * replaced by a newer one (New link). Numbers and counters only.
 */
export async function getDisplayView(raw: string | null | undefined, now: Date = new Date()): Promise<DisplayModel | null> {
  if (await featureOff("ops.walkin_queue")) return null;
  const claims = readQueueLink("display", raw, now);
  if (!claims) return null;
  const [day] = await db.select().from(walkinQueueDays).where(eq(walkinQueueDays.id, claims.dayId)).limit(1);
  if (!day || day.displayLinkVersion !== claims.version) return null;
  return displayModel(day, day.status === "open" ? await queueState(day.id) : []);
}

export type DoorView = { venue: string; title: string | null; date: string; /** Open, door QR on and the queue's date is today. */ accepting: boolean };

/**
 * The door page behind a signed door link: null when a switch is off or the link is forged, ended or replaced (New
 * door link). A closed queue, a door turned off or another day gives `accepting: false` ("please ask at the desk").
 */
export async function getDoorView(raw: string | null | undefined, now: Date = new Date()): Promise<DoorView | null> {
  if (await featureOff("ops.walkin_queue", "ops.walkin_queue_self_service")) return null;
  const claims = readQueueLink("door", raw, now);
  if (!claims) return null;
  const [day] = await db.select().from(walkinQueueDays).where(eq(walkinQueueDays.id, claims.dayId)).limit(1);
  if (!day || day.doorLinkVersion !== claims.version) return null;
  return { venue: day.venue, title: day.title, date: day.date, accepting: day.status === "open" && day.doorOpen && day.date === venueNow(now).date };
}

export type TicketView = {
  ticket: TicketModel;
  /** The person's own first name (they typed it) and booking code (matched with their number and name). */
  firstName: string | null;
  bookingCode: string | null;
  slotKind: BookingSlotKind | null;
  venue: string;
  title: string | null;
  date: string;
};

/** The person's own ticket behind a signed ticket link (switch ops.walkin_queue only), or null. */
export async function getTicketView(raw: string | null | undefined, now: Date = new Date()): Promise<TicketView | null> {
  if (await featureOff("ops.walkin_queue")) return null;
  const claims = readTicketToken(raw, now);
  if (!claims) return null;
  const [row] = await db
    .select({ t: walkinQueueTokens, day: walkinQueueDays, bookingCode: slotBookings.code, slotKind: bookingSlots.kind })
    .from(walkinQueueTokens)
    .innerJoin(walkinQueueDays, eq(walkinQueueDays.id, walkinQueueTokens.dayId))
    .leftJoin(slotBookings, eq(slotBookings.id, walkinQueueTokens.slotBookingId))
    .leftJoin(bookingSlots, eq(bookingSlots.id, walkinQueueTokens.slotId))
    .where(eq(walkinQueueTokens.id, claims.tokenId))
    .limit(1);
  if (!row) return null;
  const waiting = row.t.status === "waiting" ? await queueState(row.day.id) : [];
  return {
    ticket: ticketModel(row.day, row.t, waiting),
    firstName: row.t.firstName,
    bookingCode: row.bookingCode ?? null,
    slotKind: row.slotKind ?? null,
    venue: row.day.venue,
    title: row.day.title,
    date: row.day.date,
  };
}
