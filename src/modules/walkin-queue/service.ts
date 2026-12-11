import "server-only";

import { and, asc, count, eq, inArray, isNull, lt, ne, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { bookingSlots, slotBookings, walkinQueueDays, walkinQueueTokens } from "@/db/schema";
import type { QueueTokenSource } from "@/db/schema/walkin-queue";
import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logDataAccess, logSecurityEvent } from "@/modules/audit";
import { venueNow } from "@/modules/bookings/rules";
import { createStaffBooking, setBookingStatus } from "@/modules/bookings/service";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { assertFeature, featureOff } from "@/modules/settings/feature-gate";

import { assertQueueStaff, isUniqueViolation, lockDay, type QueueDayRow } from "./internal";
import {
  canTransition,
  clampKeepDays,
  dateMinusDays,
  DOOR_TOKENS_PER_DAY_CAP,
  firstNameOf,
  MAX_CALL_COUNT,
  MAX_TOKEN_NUMBER,
  nextStatus,
  QUEUE_DAYS_AHEAD,
  queueDateWindow,
  sameFirstName,
} from "./rules";
import {
  TOKEN_ACTION_LABELS,
  TOKEN_STATUS_LABELS,
  type CallNextInput,
  type DoorTokenInput,
  type IssueFromBookingInput,
  type IssueWalkinInput,
  type LinkDoorTokenInput,
  type QueueDayInput,
  type QueueDayUpdateInput,
  type QueueLinkKind,
  type TokenActionInput,
} from "./schemas";
import { issueTicketToken, readQueueLink } from "./tokens";

/**
 * Walk-in token queue for interview and trade test days.
 *
 * Numbers are taken in one statement under the day's row lock:
 *   UPDATE walkin_queue_days SET last_number = last_number + 1 WHERE id = … AND status = 'open' AND last_number < 999
 *   RETURNING last_number
 * so two desks (or a desk and the door page) never give the same number; the unique index is the last guard. Every
 * change locks the day row first, then its tokens. Call next takes the first waiting token FOR UPDATE SKIP LOCKED.
 * Queue times use clock_timestamp() after the lock, so queue order follows the order tokens were really given.
 *
 * Bookings are reused, never copied: a walk-in at the desk becomes a staff booking (createStaffBooking) and a booked
 * person who gets a token or is first called is marked attended (setBookingStatus), both through the bookings
 * service's own checks and transactions.
 *
 * Authorisation: staff functions need recruitment.assessments and the switch ops.walkin_queue (internal.ts); the door
 * page is public behind its signed link, the door switch and rate limits. Audit metadata never carries names, phone
 * numbers or link tokens.
 */

const CLOCK = sql`clock_timestamp()`;
const DOOR_CLOSED = "Tokens by QR are not available now. Please ask at the desk.";
const DOOR_DUPLICATE = "This number already has a token today. Please ask at the desk.";
const DAY_EXISTS = "A queue for this date and place already exists. Open it from the token queue list.";

type FieldErrors = Record<string, string[]>;

function invalid(fieldErrors: FieldErrors, message = "Please check the highlighted fields."): never {
  throw new ActionError(message, { fieldErrors });
}

function assertOpen(day: QueueDayRow): void {
  if (day.status !== "open") throw new ActionError("This queue is closed for the day.", { code: "closed" });
}

function assertToday(day: QueueDayRow, now: Date): void {
  if (day.date !== venueNow(now).date) throw new ActionError("Tokens can only be given on the queue's own date.", { code: "not_today" });
}

/** The next number of an open day (the day row is already locked by the caller). */
async function takeNumber(dayId: string, tx: DbOrTx): Promise<number> {
  const [row] = await tx
    .update(walkinQueueDays)
    .set({ lastNumber: sql`${walkinQueueDays.lastNumber} + 1` })
    .where(and(eq(walkinQueueDays.id, dayId), eq(walkinQueueDays.status, "open"), lt(walkinQueueDays.lastNumber, MAX_TOKEN_NUMBER)))
    .returning({ lastNumber: walkinQueueDays.lastNumber });
  if (!row) throw new ActionError(`This queue has given ${MAX_TOKEN_NUMBER} tokens, the most one day can have.`, { code: "full" });
  return row.lastNumber;
}

/** Record attendance of a booked person through the bookings service. The token stays if this fails. */
async function markAttended(ctx: StaffContext, bookingId: string): Promise<void> {
  try {
    const [booking] = await db.select({ status: slotBookings.status }).from(slotBookings).where(eq(slotBookings.id, bookingId)).limit(1);
    if (booking?.status === "booked") await setBookingStatus(ctx, { id: bookingId, status: "attended" });
  } catch (error) {
    logger.warn("walkin_queue: attendance not recorded", { code: error instanceof ActionError ? error.code : undefined, errorName: error instanceof Error ? error.name : typeof error });
  }
}

// ---------------------------------------------------------------------------
// Queue days
// ---------------------------------------------------------------------------

/** Open a queue for a date (today to QUEUE_DAYS_AHEAD days ahead) and place; one per date and place. */
export async function createQueueDay(ctx: StaffContext, input: QueueDayInput, now: Date = new Date()): Promise<{ id: string }> {
  await assertQueueStaff(ctx);
  const window = queueDateWindow(now);
  if (input.date < window.min) invalid({ date: ["Choose today or a later date"] });
  if (input.date > window.max) invalid({ date: [`Choose a date within the next ${QUEUE_DAYS_AHEAD} days`] });
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(walkinQueueDays)
        .values({ date: input.date, venue: input.venue, title: input.title ?? null, counters: input.counters, createdByUserId: ctx.user.id })
        .returning({ id: walkinQueueDays.id });
      await audit({ action: "walkin_queue.day_created", entityType: "walkin_queue_day", entityId: row!.id, actorUserId: ctx.user.id, metadata: { date: input.date, counters: input.counters.length }, tx });
      return { id: row!.id };
    });
  } catch (error) {
    if (isUniqueViolation(error, "walkin_queue_days_date_venue_uq")) invalid({ venue: [DAY_EXISTS] }, DAY_EXISTS);
    throw error;
  }
}

/** Change the heading or the counters of an open queue. A counter with someone called to it stays. */
export async function updateQueueDay(ctx: StaffContext, input: QueueDayUpdateInput): Promise<void> {
  await assertQueueStaff(ctx);
  await db.transaction(async (tx) => {
    const day = await lockDay(input.id, tx);
    assertOpen(day);
    const busy = await tx
      .selectDistinct({ counter: walkinQueueTokens.counter })
      .from(walkinQueueTokens)
      .where(and(eq(walkinQueueTokens.dayId, day.id), eq(walkinQueueTokens.status, "called")));
    const missing = busy.map((b) => b.counter).find((c) => c && !input.counters.includes(c));
    if (missing) invalid({ counters: [`Someone is called to "${missing}". Finish that token before you remove or rename it.`] });
    await tx.update(walkinQueueDays).set({ title: input.title ?? null, counters: input.counters }).where(eq(walkinQueueDays.id, day.id));
    await audit({ action: "walkin_queue.day_updated", entityType: "walkin_queue_day", entityId: day.id, actorUserId: ctx.user.id, metadata: { counters: input.counters.length }, tx });
  });
}

// ---------------------------------------------------------------------------
// Giving tokens
// ---------------------------------------------------------------------------

type IssuedToken = { tokenId: string; number: number; existing: boolean };

/** Token for a booking of the queue's date (also after a walk-in booking). Idempotent: a live token is returned. */
async function issueForBooking(ctx: StaffContext, input: IssueFromBookingInput, source: Extract<QueueTokenSource, "booking" | "desk">, now: Date): Promise<IssuedToken> {
  const existingFor = async (tx: DbOrTx) => {
    const [token] = await tx
      .select({ tokenId: walkinQueueTokens.id, number: walkinQueueTokens.number })
      .from(walkinQueueTokens)
      .where(and(eq(walkinQueueTokens.dayId, input.dayId), eq(walkinQueueTokens.slotBookingId, input.bookingId), ne(walkinQueueTokens.status, "cancelled")))
      .limit(1);
    return token ? { ...token, existing: true } : null;
  };
  try {
    return await db.transaction(async (tx) => {
      const day = await lockDay(input.dayId, tx);
      assertOpen(day);
      assertToday(day, now);
      const [booking] = await tx
        .select({ name: slotBookings.name, status: slotBookings.status, slotId: bookingSlots.id, slotDate: bookingSlots.date, slotStatus: bookingSlots.status })
        .from(slotBookings)
        .innerJoin(bookingSlots, eq(bookingSlots.id, slotBookings.slotId))
        .where(eq(slotBookings.id, input.bookingId))
        .limit(1);
      if (!booking || booking.slotDate !== day.date) invalid({ bookingId: ["This booking is not for this queue's date."] }, "This booking is not for this queue's date.");
      if (booking.slotStatus === "cancelled" || booking.status === "cancelled") invalid({ bookingId: ["This booking was cancelled."] }, "This booking was cancelled.");
      const existing = await existingFor(tx);
      if (existing) return existing;
      const number = await takeNumber(day.id, tx);
      const [token] = await tx
        .insert(walkinQueueTokens)
        .values({ dayId: day.id, number, source, slotBookingId: input.bookingId, slotId: booking.slotId, firstName: firstNameOf(booking.name) || null, queuedAt: CLOCK, issuedByUserId: ctx.user.id })
        .returning({ id: walkinQueueTokens.id });
      return { tokenId: token!.id, number, existing: false };
    });
  } catch (error) {
    // Two desks gave the same booking a token at once: the second gets the first one's token.
    if (isUniqueViolation(error, "walkin_queue_tokens_booking_uq")) {
      const existing = await existingFor(db);
      if (existing) return existing;
    }
    throw error;
  }
}

/** The desk gives a token to someone with a booking of the queue's date; a booked person is marked attended. */
export async function issueFromBooking(ctx: StaffContext, input: IssueFromBookingInput, now: Date = new Date()): Promise<IssuedToken> {
  await assertQueueStaff(ctx);
  const token = await issueForBooking(ctx, input, "booking", now);
  if (!token.existing) await markAttended(ctx, input.bookingId);
  return token;
}

async function slotOfDay(dayId: string, slotId: string): Promise<{ day: QueueDayRow; slotDate: string } | null> {
  const [row] = await db
    .select({ day: walkinQueueDays, slotDate: bookingSlots.date, slotStatus: bookingSlots.status })
    .from(walkinQueueDays)
    .innerJoin(bookingSlots, eq(bookingSlots.id, slotId))
    .where(eq(walkinQueueDays.id, dayId))
    .limit(1);
  if (!row || row.slotStatus === "cancelled" || row.slotDate !== row.day.date) return null;
  return row;
}

/**
 * A walk-in typed at the desk: a staff booking first (the bookings module's own checks: seats, one booking per
 * number), then the token. Two steps, because the bookings service runs its own transaction: when the token step
 * fails the booking stays and the desk gives the token from the booking list.
 */
export async function issueWalkin(ctx: StaffContext, input: IssueWalkinInput, now: Date = new Date()): Promise<{ bookingCode: string; number: number }> {
  await assertQueueStaff(ctx);
  const found = await slotOfDay(input.dayId, input.slotId);
  if (!found) invalid({ slotId: ["Choose a test or interview of this queue's date"] });
  assertOpen(found.day);
  assertToday(found.day, now);
  const booking = await createStaffBooking(
    ctx,
    { slotId: input.slotId, name: input.name, phone: input.phone, trade: input.trade, notes: input.notes, seats: 1, consentToContact: input.consentToContact },
    now,
  );
  try {
    const token = await issueForBooking(ctx, { dayId: input.dayId, bookingId: booking.id }, "desk", now);
    await markAttended(ctx, booking.id);
    return { bookingCode: booking.code, number: token.number };
  } catch (error) {
    logger.warn("walkin_queue: walk-in booked without a token", { code: error instanceof ActionError ? error.code : undefined });
    throw new ActionError(`Booking ${booking.code} is made, but the token was not given. Give it from "From a booking".`, { code: "booked_without_token" });
  }
}

async function enforceDoorLimits(dayId: string, phone: string, ipHash: string | null): Promise<void> {
  const limits = [
    ...(ipHash
      ? [
          { key: `queue-door:ip:${ipHash}`, limit: 5, windowSeconds: 10 * 60 },
          { key: `queue-door:ip-day:${ipHash}`, limit: 20, windowSeconds: 24 * 60 * 60 },
        ]
      : []),
    { key: `queue-door:phone:${dayId}:${phone}`, limit: 3, windowSeconds: 60 * 60 },
  ];
  for (const l of limits) {
    if (!(await rateLimit(l.key, l.limit, l.windowSeconds)).allowed) throw new ActionError("Too many tries. Please ask at the desk.", { code: "rate_limited" });
  }
}

/**
 * The door QR page (public): the person types a first name and mobile number. A booking of the day with the same
 * number AND first name is linked (the token then holds no phone: the booking has it); otherwise the token is a door
 * walk-in the desk turns into a booking. A number that already has a token gets it back only with the same first
 * name; the answer never says whether a booking exists. Returns the signed ticket link token.
 */
export async function issueDoorToken(input: DoorTokenInput, meta: { ipHash: string | null }, now: Date = new Date()): Promise<{ ticketToken: string; number: number; existing: boolean }> {
  if (await featureOff("ops.walkin_queue", "ops.walkin_queue_self_service")) throw new ActionError(DOOR_CLOSED, { code: "feature_off" });
  const claims = readQueueLink("door", input.link, now);
  if (!claims) throw new ActionError(DOOR_CLOSED, { code: "door_closed" });
  if (input.website?.trim()) {
    await logSecurityEvent({ type: "form_honeypot_triggered", severity: "info", metadata: { form: "walkin_queue_door" } });
    throw new ActionError(DOOR_CLOSED, { code: "door_closed" });
  }
  await enforceDoorLimits(claims.dayId, input.phone, meta.ipHash);
  const policyVersion = await getSetting("privacy.policy_version").catch(() => null);

  try {
    const result = await db.transaction(async (tx) => {
      const day = await lockDay(claims.dayId, tx).catch(() => null);
      if (!day || day.status !== "open" || !day.doorOpen || day.doorLinkVersion !== claims.version || day.date !== venueNow(now).date) {
        throw new ActionError(DOOR_CLOSED, { code: "door_closed" });
      }

      const [own] = await tx
        .select({ id: walkinQueueTokens.id, number: walkinQueueTokens.number, firstName: walkinQueueTokens.firstName })
        .from(walkinQueueTokens)
        .where(and(eq(walkinQueueTokens.dayId, day.id), eq(walkinQueueTokens.phone, input.phone), ne(walkinQueueTokens.status, "cancelled")))
        .limit(1);
      if (own) {
        if (own.firstName && sameFirstName(own.firstName, input.firstName)) return { tokenId: own.id, number: own.number, existing: true, date: day.date };
        throw new ActionError(DOOR_DUPLICATE, { code: "duplicate" });
      }

      const bookings = await tx
        .select({ id: slotBookings.id, name: slotBookings.name, slotId: slotBookings.slotId })
        .from(slotBookings)
        .innerJoin(bookingSlots, eq(bookingSlots.id, slotBookings.slotId))
        .where(and(eq(bookingSlots.date, day.date), ne(bookingSlots.status, "cancelled"), eq(slotBookings.phone, input.phone), inArray(slotBookings.status, ["booked", "attended"])))
        .orderBy(asc(bookingSlots.startTime));
      const booking = bookings.find((b) => sameFirstName(b.name, input.firstName));
      if (booking) {
        const [live] = await tx
          .select({ id: walkinQueueTokens.id, number: walkinQueueTokens.number })
          .from(walkinQueueTokens)
          .where(and(eq(walkinQueueTokens.dayId, day.id), eq(walkinQueueTokens.slotBookingId, booking.id), ne(walkinQueueTokens.status, "cancelled")))
          .limit(1);
        if (live) return { tokenId: live.id, number: live.number, existing: true, date: day.date };
      }

      const [door] = await tx
        .select({ value: count() })
        .from(walkinQueueTokens)
        .where(and(eq(walkinQueueTokens.dayId, day.id), eq(walkinQueueTokens.source, "door")));
      if (Number(door?.value ?? 0) >= DOOR_TOKENS_PER_DAY_CAP) throw new ActionError(DOOR_CLOSED, { code: "door_closed" });

      const number = await takeNumber(day.id, tx);
      const [token] = await tx
        .insert(walkinQueueTokens)
        .values({
          dayId: day.id,
          number,
          source: "door",
          slotBookingId: booking?.id ?? null,
          slotId: booking?.slotId ?? null,
          firstName: firstNameOf(input.firstName),
          phone: booking ? null : input.phone,
          consentToContact: true,
          privacyNoticeVersion: policyVersion,
          ipHash: meta.ipHash,
          queuedAt: CLOCK,
        })
        .returning({ id: walkinQueueTokens.id });
      return { tokenId: token!.id, number, existing: false, date: day.date };
    });
    return { ticketToken: issueTicketToken(result.tokenId, result.date), number: result.number, existing: result.existing };
  } catch (error) {
    if (isUniqueViolation(error, "walkin_queue_tokens_phone_uq") || isUniqueViolation(error, "walkin_queue_tokens_booking_uq")) throw new ActionError(DOOR_DUPLICATE, { code: "duplicate" });
    throw error;
  }
}

/**
 * Turn a door walk-in into a booking: the desk picks the slot and trade; the booking is made from the token's first
 * name and number (an existing booking of that number on the slot is used instead), then the token points to it and
 * forgets the number. Staff never see the full number for this.
 */
export async function linkDoorToken(ctx: StaffContext, input: LinkDoorTokenInput, now: Date = new Date()): Promise<{ bookingCode: string }> {
  await assertQueueStaff(ctx);
  const found = await slotOfDay(input.dayId, input.slotId);
  if (!found) invalid({ slotId: ["Choose a test or interview of this queue's date"] });
  assertOpen(found.day);
  const [token] = await db
    .select()
    .from(walkinQueueTokens)
    .where(and(eq(walkinQueueTokens.id, input.tokenId), eq(walkinQueueTokens.dayId, input.dayId)))
    .limit(1);
  if (!token || token.status === "cancelled" || !token.phone || token.slotBookingId) throw new ActionError("This token has no walk-in details to book.", { code: "not_linkable" });
  const phone = token.phone;

  const [active] = await db
    .select({ id: slotBookings.id, code: slotBookings.code })
    .from(slotBookings)
    .where(and(eq(slotBookings.slotId, input.slotId), eq(slotBookings.phone, phone), ne(slotBookings.status, "cancelled")))
    .limit(1);
  const booking =
    active ??
    (await createStaffBooking(
      ctx,
      { slotId: input.slotId, name: token.firstName ?? `Token ${token.number}`, phone, trade: input.trade, notes: `Walk-in, door token ${token.number}`, seats: 1, consentToContact: true },
      now,
    ));

  try {
    await db.transaction(async (tx) => {
      await lockDay(input.dayId, tx);
      const [current] = await tx.select().from(walkinQueueTokens).where(eq(walkinQueueTokens.id, token.id)).for("update").limit(1);
      if (!current || current.status === "cancelled" || current.phone !== phone || current.slotBookingId) throw new ActionError("This token changed meanwhile. Reload the page.", { code: "conflict" });
      await tx.update(walkinQueueTokens).set({ slotBookingId: booking.id, slotId: input.slotId, phone: null, statusChangedByUserId: ctx.user.id }).where(eq(walkinQueueTokens.id, token.id));
      await audit({ action: "walkin_queue.door_token_linked", entityType: "walkin_queue_token", entityId: token.id, actorUserId: ctx.user.id, metadata: { dayId: input.dayId, number: token.number, bookingCode: booking.code }, tx });
    });
  } catch (error) {
    if (isUniqueViolation(error, "walkin_queue_tokens_booking_uq")) {
      throw new ActionError(`Booking ${booking.code} already has a token today. Cancel one of the two tokens.`, { code: "booking_has_token" });
    }
    throw error;
  }
  if (token.status !== "waiting") await markAttended(ctx, booking.id);
  return { bookingCode: booking.code };
}

// ---------------------------------------------------------------------------
// Calling
// ---------------------------------------------------------------------------

/** Send the next waiting person (optionally only people for one slot) to a counter. Null when nobody is waiting. */
export async function callNext(ctx: StaffContext, input: CallNextInput): Promise<{ tokenId: string; number: number } | null> {
  await assertQueueStaff(ctx);
  const called = await db.transaction(async (tx) => {
    const day = await lockDay(input.dayId, tx);
    assertOpen(day);
    if (!day.counters.includes(input.counter)) throw new ActionError("Choose one of this queue's counters.", { code: "bad_counter" });
    const [busy] = await tx
      .select({ number: walkinQueueTokens.number })
      .from(walkinQueueTokens)
      .where(and(eq(walkinQueueTokens.dayId, day.id), eq(walkinQueueTokens.status, "called"), eq(walkinQueueTokens.counter, input.counter)))
      .limit(1);
    if (busy) throw new ActionError(`Token ${busy.number} is still called to ${input.counter}. Mark it Served, Did not come or Skip first.`, { code: "counter_busy" });
    const [next] = await tx
      .select({ id: walkinQueueTokens.id, number: walkinQueueTokens.number, bookingId: walkinQueueTokens.slotBookingId })
      .from(walkinQueueTokens)
      .where(and(eq(walkinQueueTokens.dayId, day.id), eq(walkinQueueTokens.status, "waiting"), input.slotId ? eq(walkinQueueTokens.slotId, input.slotId) : undefined))
      .orderBy(asc(walkinQueueTokens.queuedAt), asc(walkinQueueTokens.number))
      .for("update", { skipLocked: true })
      .limit(1);
    if (!next) return null;
    await tx
      .update(walkinQueueTokens)
      .set({ status: "called", counter: input.counter, callCount: sql`least(${walkinQueueTokens.callCount} + 1, ${MAX_CALL_COUNT})`, calledAt: CLOCK, finishedAt: null, statusChangedByUserId: ctx.user.id })
      .where(eq(walkinQueueTokens.id, next.id));
    return next;
  });
  if (!called) return null;
  if (called.bookingId) await markAttended(ctx, called.bookingId);
  return { tokenId: called.id, number: called.number };
}

/** Served, did not come, skip, call again, back to waiting (to the end of the queue) or cancel one token. */
export async function setTokenStatus(ctx: StaffContext, input: TokenActionInput): Promise<{ number: number }> {
  await assertQueueStaff(ctx);
  return db.transaction(async (tx) => {
    const day = await lockDay(input.dayId, tx);
    assertOpen(day);
    const [token] = await tx
      .select()
      .from(walkinQueueTokens)
      .where(and(eq(walkinQueueTokens.id, input.tokenId), eq(walkinQueueTokens.dayId, day.id)))
      .for("update")
      .limit(1);
    if (!token) throw new ActionError("This token could not be found.", { code: "not_found" });
    if (!canTransition(token.status, input.action)) {
      throw new ActionError(`Token ${token.number} is ${TOKEN_STATUS_LABELS[token.status].toLowerCase()}: "${TOKEN_ACTION_LABELS[input.action]}" is not possible now.`, { code: "bad_transition" });
    }
    const by = { statusChangedByUserId: ctx.user.id };
    const changes =
      input.action === "call_again"
        ? { callCount: sql`least(${walkinQueueTokens.callCount} + 1, ${MAX_CALL_COUNT})`, calledAt: CLOCK, ...by }
        : input.action === "back_to_waiting"
          ? { status: "waiting" as const, counter: null, finishedAt: null, queuedAt: CLOCK, ...by }
          : { status: nextStatus(input.action), finishedAt: CLOCK, ...by };
    await tx.update(walkinQueueTokens).set(changes).where(eq(walkinQueueTokens.id, token.id));
    if (input.action === "cancel") {
      await audit({ action: "walkin_queue.token_cancelled", entityType: "walkin_queue_token", entityId: token.id, actorUserId: ctx.user.id, metadata: { dayId: day.id, number: token.number, from: token.status }, tx });
    }
    return { number: token.number };
  });
}

// ---------------------------------------------------------------------------
// Links, door, closing
// ---------------------------------------------------------------------------

/** A new display or door link: the version goes up, so every older copy (a photo of the poster) stops at once. */
export async function renewLink(ctx: StaffContext, input: { dayId: string; link: QueueLinkKind }): Promise<void> {
  await assertQueueStaff(ctx);
  await db.transaction(async (tx) => {
    const day = await lockDay(input.dayId, tx);
    assertOpen(day);
    const set = input.link === "display" ? { displayLinkVersion: sql`${walkinQueueDays.displayLinkVersion} + 1` } : { doorLinkVersion: sql`${walkinQueueDays.doorLinkVersion} + 1` };
    await tx.update(walkinQueueDays).set(set).where(eq(walkinQueueDays.id, day.id));
    await audit({ action: "walkin_queue.link_renewed", entityType: "walkin_queue_day", entityId: day.id, actorUserId: ctx.user.id, metadata: { link: input.link }, tx });
  });
}

/** Let people take tokens with the door QR, or stop it. Opening also needs ops.walkin_queue_self_service. */
export async function setDoorOpen(ctx: StaffContext, input: { dayId: string; open: boolean }): Promise<void> {
  await assertQueueStaff(ctx);
  if (input.open) await assertFeature("ops.walkin_queue_self_service");
  await db.transaction(async (tx) => {
    const day = await lockDay(input.dayId, tx);
    assertOpen(day);
    if (day.doorOpen === input.open) return;
    await tx.update(walkinQueueDays).set({ doorOpen: input.open }).where(eq(walkinQueueDays.id, day.id));
    await audit({ action: input.open ? "walkin_queue.door_opened" : "walkin_queue.door_closed", entityType: "walkin_queue_day", entityId: day.id, actorUserId: ctx.user.id, tx });
  });
}

/** Close a day (locked): waiting and called tokens become not seen, the door closes. False when already closed. */
async function closeDayTx(dayId: string, actorUserId: string | null, tx: DbOrTx): Promise<boolean> {
  const day = await lockDay(dayId, tx);
  if (day.status === "closed") return false;
  const notSeen = await tx
    .update(walkinQueueTokens)
    .set({ status: "not_seen", finishedAt: CLOCK, statusChangedByUserId: actorUserId })
    .where(and(eq(walkinQueueTokens.dayId, day.id), inArray(walkinQueueTokens.status, ["waiting", "called"])))
    .returning({ id: walkinQueueTokens.id });
  await tx.update(walkinQueueDays).set({ status: "closed", closedAt: new Date(), closedByUserId: actorUserId, doorOpen: false }).where(eq(walkinQueueDays.id, day.id));
  await audit({
    action: "walkin_queue.day_closed",
    entityType: "walkin_queue_day",
    entityId: day.id,
    actorUserId,
    actorType: actorUserId ? "staff" : "system",
    metadata: { date: day.date, notSeen: notSeen.length },
    tx,
  });
  return true;
}

/** End of day: the people still waiting become "not seen" and the links show "closed for today". */
export async function closeQueueDay(ctx: StaffContext, input: { dayId: string }): Promise<void> {
  await assertQueueStaff(ctx);
  await db.transaction((tx) => closeDayTx(input.dayId, ctx.user.id, tx));
}

/** A door walk-in's full mobile number (candidates.view_contact), logged in the data access log. */
export async function revealDoorPhone(ctx: StaffContext, input: { dayId: string; tokenId: string }): Promise<string> {
  await assertQueueStaff(ctx);
  if (!staffCan(ctx, "candidates.view_contact")) throw new ActionError("You do not have permission to see contact details.", { code: "forbidden" });
  const [token] = await db
    .select({ phone: walkinQueueTokens.phone })
    .from(walkinQueueTokens)
    .where(and(eq(walkinQueueTokens.id, input.tokenId), eq(walkinQueueTokens.dayId, input.dayId)))
    .limit(1);
  if (!token?.phone) throw new ActionError("This token has no mobile number.", { code: "not_found" });
  await logDataAccess({ actorUserId: ctx.user.id, subjectType: "walkin_queue_token", subjectId: input.tokenId, dataCategory: "contact", accessType: "reveal", reason: "token queue: walk-in contact" });
  return token.phone;
}

// ---------------------------------------------------------------------------
// Daily task
// ---------------------------------------------------------------------------

const BATCH = 1000;

/**
 * walkin_queue.daily (also while the switch is off): closes open queues whose date has passed, then clears first
 * names, phone numbers and network hashes of tokens older than walkin_queue.keep_days (numbers, statuses and times
 * stay for the counts). Batched and idempotent. Counts only.
 */
export async function runWalkinQueueDaily(now: Date = new Date()): Promise<{ closed: number; cleared: number }> {
  const today = venueNow(now).date;
  let closed = 0;
  for (;;) {
    const stale = await db
      .select({ id: walkinQueueDays.id })
      .from(walkinQueueDays)
      .where(and(eq(walkinQueueDays.status, "open"), lt(walkinQueueDays.date, today)))
      .orderBy(asc(walkinQueueDays.date))
      .limit(100);
    if (!stale.length) break;
    for (const { id } of stale) if (await db.transaction((tx) => closeDayTx(id, null, tx))) closed += 1;
  }

  const keepDays = clampKeepDays(await getSetting("walkin_queue.keep_days"));
  const cutoff = dateMinusDays(today, keepDays);
  let cleared = 0;
  for (;;) {
    const batch = db
      .select({ id: walkinQueueTokens.id })
      .from(walkinQueueTokens)
      .innerJoin(walkinQueueDays, eq(walkinQueueDays.id, walkinQueueTokens.dayId))
      .where(and(isNull(walkinQueueTokens.personalDataClearedAt), lt(walkinQueueDays.date, cutoff)))
      .limit(BATCH);
    const rows = await db
      .update(walkinQueueTokens)
      .set({ firstName: null, phone: null, ipHash: null, personalDataClearedAt: new Date() })
      .where(inArray(walkinQueueTokens.id, batch))
      .returning({ id: walkinQueueTokens.id });
    cleared += rows.length;
    if (rows.length < BATCH) break;
  }
  return { closed, cleared };
}
