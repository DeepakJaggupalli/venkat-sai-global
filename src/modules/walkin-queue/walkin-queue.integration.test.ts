/**
 * Integration tests for the walk-in token queue against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_walkin_queue
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_walkin_queue npx vitest run --project integration src/modules/walkin-queue
 *   node scripts/test-db.mjs vsg_test_walkin_queue --drop
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /\/vsg_(?:t|test|r)_[a-z0-9_]+(\?|$)/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("walk-in token queue (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { and, eq } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { ActionError } = await import("@/lib/actions");
  const { setFeatureFlag, setSetting } = await import("@/modules/settings");
  const bookings = await import("@/modules/bookings/service");
  const { venueNow } = await import("@/modules/bookings/rules");
  const { bookingSlotSchema } = await import("@/modules/bookings/schemas");
  const service = await import("./service");
  const queries = await import("./queries");
  const { dateMinusDays } = await import("./rules");
  const { doorTokenSchema, queueDaySchema } = await import("./schemas");
  const { issueQueueLink } = await import("./tokens");
  type StaffContext = import("@/modules/identity/authz").StaffContext;

  let staff: StaffContext;
  let deskOnly: StaffContext;
  let nobody: StaffContext;
  const today = venueNow().date;

  async function makeStaff(permissions: string[]): Promise<StaffContext> {
    const [u] = await db.insert(s.users).values({ displayName: "Queue test", email: `q-${randomUUID()}@vsg-test.invalid`, emailVerifiedAt: new Date(), isStaff: true }).returning();
    const [role] = await db.insert(s.roles).values({ scope: "platform", key: `q-${randomUUID().slice(0, 12)}`, name: "Test role", permissions }).returning();
    await db.insert(s.userRoles).values({ userId: u!.id, roleId: role!.id });
    return {
      user: {
        id: u!.id,
        email: u!.email,
        phone: null,
        emailVerifiedAt: u!.emailVerifiedAt,
        phoneVerifiedAt: null,
        displayName: u!.displayName,
        avatarFileId: null,
        status: u!.status,
        isStaff: true,
        locale: "en",
        timezone: null,
        hasPassword: false,
        twoFactorEnabled: false,
      },
      roleKeys: [role!.key],
      permissions: new Set(permissions),
      isSuperAdmin: false,
    };
  }

  function phone(): string {
    return `+9197${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  }

  async function openDay(counters = "Desk 1\nDesk 2", date = today) {
    const input = queueDaySchema.parse({ date, venue: `Test hall ${randomUUID().slice(0, 8)}`, counters });
    const { id } = await service.createQueueDay(staff, input);
    return dayRow(id);
  }

  async function dayRow(id: string) {
    const [row] = await db.select().from(s.walkinQueueDays).where(eq(s.walkinQueueDays.id, id)).limit(1);
    return row!;
  }

  async function tokenRow(id: string) {
    const [row] = await db.select().from(s.walkinQueueTokens).where(eq(s.walkinQueueTokens.id, id)).limit(1);
    return row!;
  }

  async function openSlot(date = today) {
    const input = bookingSlotSchema.parse({ kind: "trade_test", title: "6G pipe welding test", trade: "Pipe welder 6G", date, startTime: "09:00", endTime: "17:00", capacity: "60" });
    return bookings.createSlot(staff, input);
  }

  async function book(slotId: string, name = "Ravi Kumar", number = phone()) {
    return bookings.createStaffBooking(staff, { slotId, name, phone: number, trade: "Pipe welder", seats: 1, consentToContact: true });
  }

  async function bookingStatus(id: string) {
    const [row] = await db.select({ status: s.slotBookings.status }).from(s.slotBookings).where(eq(s.slotBookings.id, id)).limit(1);
    return row?.status;
  }

  function door(link: string, firstName: string, number: string) {
    return service.issueDoorToken(doorTokenSchema.parse({ link, firstName, phone: number, consent: "true" }), { ipHash: null });
  }

  async function rejectsWith(promise: Promise<unknown>, code: string) {
    const error = await promise.then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ActionError);
    expect((error as InstanceType<typeof ActionError>).code).toBe(code);
  }

  beforeAll(async () => {
    await setFeatureFlag("ops.walkin_queue", true, null);
    await setFeatureFlag("ops.walkin_queue_self_service", true, null);
    staff = await makeStaff(["recruitment.assessments", "candidates.view_contact"]);
    deskOnly = await makeStaff(["recruitment.assessments"]);
    nobody = await makeStaff([]);
  });

  afterAll(async () => {
    await setFeatureFlag("ops.walkin_queue", true, null);
    await setFeatureFlag("ops.walkin_queue_self_service", true, null);
    await db.delete(s.platformSettings).where(eq(s.platformSettings.key, "walkin_queue.keep_days"));
    await pool.end();
  });

  it("opens one queue per date and place, and only for staff with the permission", async () => {
    const day = await openDay();
    expect(day).toMatchObject({ status: "open", lastNumber: 0, doorOpen: false, counters: ["Desk 1", "Desk 2"] });
    const again = queueDaySchema.parse({ date: today, venue: `  ${day.venue.toUpperCase()} `, counters: "Desk 1" });
    await expect(service.createQueueDay(staff, again)).rejects.toThrow(/already exists/);
    await rejectsWith(service.createQueueDay(nobody, queueDaySchema.parse({ date: today, venue: "Elsewhere", counters: "Desk 1" })), "forbidden");
    await expect(service.createQueueDay(staff, queueDaySchema.parse({ date: dateMinusDays(today, 1), venue: "Past hall", counters: "Desk 1" }))).rejects.toBeInstanceOf(ActionError);
  });

  it("gives numbers 1 to 20 without gaps when many desks give tokens at once, and marks bookings attended", async () => {
    const day = await openDay();
    const slot = await openSlot();
    const made = await Promise.all(Array.from({ length: 20 }, (_, i) => book(slot.id, `Person ${String.fromCharCode(65 + i)}`)));
    const tokens = await Promise.all(made.map((b) => service.issueFromBooking(staff, { dayId: day.id, bookingId: b.id })));
    expect(tokens.map((t) => t.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect((await dayRow(day.id)).lastNumber).toBe(20);
    expect(await bookingStatus(made[0]!.id)).toBe("attended");

    // Same booking again: the same token back, no new number.
    const again = await service.issueFromBooking(staff, { dayId: day.id, bookingId: made[0]!.id });
    expect(again).toMatchObject({ tokenId: tokens[0]!.tokenId, number: tokens[0]!.number, existing: true });
    expect((await dayRow(day.id)).lastNumber).toBe(20);
    expect(await queries.tokenForBooking(staff, made[0]!.id)).toMatchObject({ dayId: day.id, number: tokens[0]!.number, status: "waiting" });
    expect((await queries.listIssuableBookings(staff, day)).some((b) => made.some((m) => m.id === b.id))).toBe(false);
  });

  it("refuses bookings of another date", async () => {
    const day = await openDay();
    const later = await openSlot(venueNow(new Date(Date.now() + 2 * 86_400_000)).date);
    const booking = await book(later.id);
    await expect(service.issueFromBooking(staff, { dayId: day.id, bookingId: booking.id })).rejects.toThrow(/not for this queue's date/);
  });

  it("makes a staff booking for a walk-in typed at the desk", async () => {
    const day = await openDay();
    const slot = await openSlot();
    const result = await service.issueWalkin(staff, { dayId: day.id, slotId: slot.id, name: "Sita Devi", phone: phone(), trade: "Electrician", notes: undefined, consentToContact: true });
    expect(result.bookingCode).toMatch(/^VSG-BKG-/);
    expect(result.number).toBe(1);
    const [token] = await db.select().from(s.walkinQueueTokens).where(eq(s.walkinQueueTokens.dayId, day.id));
    expect(token).toMatchObject({ source: "desk", slotId: slot.id, firstName: "Sita", phone: null });
    expect(await bookingStatus(token!.slotBookingId!)).toBe("attended");
  });

  it("calls the next people to different counters at the same moment, one counter at a time", async () => {
    const day = await openDay();
    const slotA = await openSlot();
    const slotB = await openSlot();
    for (const slotId of [slotA.id, slotA.id, slotB.id]) {
      const b = await book(slotId);
      await service.issueFromBooking(staff, { dayId: day.id, bookingId: b.id });
    }
    const [one, two] = await Promise.all([service.callNext(staff, { dayId: day.id, counter: "Desk 1" }), service.callNext(staff, { dayId: day.id, counter: "Desk 2" })]);
    expect([one!.number, two!.number].sort()).toEqual([1, 2]);
    await rejectsWith(service.callNext(staff, { dayId: day.id, counter: "Desk 1" }), "counter_busy");
    await rejectsWith(service.callNext(staff, { dayId: day.id, counter: "Desk 9" }), "bad_counter");

    await service.setTokenStatus(staff, { dayId: day.id, tokenId: one!.tokenId, action: "served" });
    await rejectsWith(service.setTokenStatus(staff, { dayId: day.id, tokenId: one!.tokenId, action: "skip" }), "bad_transition");
    // Only slot A's people for Desk 1: both of slot A's tokens are taken, so nobody.
    expect(await service.callNext(staff, { dayId: day.id, counter: "Desk 1", slotId: slotA.id })).toBeNull();
    const three = await service.callNext(staff, { dayId: day.id, counter: "Desk 1", slotId: slotB.id });
    expect(three!.number).toBe(3);

    // Back to waiting goes to the end of the queue; call again counts calls.
    await service.setTokenStatus(staff, { dayId: day.id, tokenId: two!.tokenId, action: "call_again" });
    expect((await tokenRow(two!.tokenId)).callCount).toBe(2);
    await service.setTokenStatus(staff, { dayId: day.id, tokenId: two!.tokenId, action: "back_to_waiting" });
    expect(await tokenRow(two!.tokenId)).toMatchObject({ status: "waiting", counter: null });

    // The TV shows numbers and counters only.
    const display = await queries.getDisplayView(issueQueueLink("display", day.id, day.date, day.displayLinkVersion));
    expect(display!.nowServing).toEqual([expect.objectContaining({ number: 3, counter: "Desk 1" })]);
    expect(display!.next).toEqual([2]);
    expect(JSON.stringify(display)).not.toMatch(/Ravi|Kumar|\+91/);

    // A new display link stops the old one.
    await service.renewLink(staff, { dayId: day.id, link: "display" });
    expect(await queries.getDisplayView(issueQueueLink("display", day.id, day.date, day.displayLinkVersion))).toBeNull();
    expect(await queries.getDisplayView(issueQueueLink("display", day.id, day.date, day.displayLinkVersion + 1))).not.toBeNull();

    // Closing the day: the people still waiting or called become "not seen".
    await service.closeQueueDay(staff, { dayId: day.id });
    expect(await tokenRow(two!.tokenId)).toMatchObject({ status: "not_seen" });
    expect((await dayRow(day.id)).status).toBe("closed");
    await rejectsWith(service.callNext(staff, { dayId: day.id, counter: "Desk 1" }), "closed");
    const desk = await queries.getQueueDesk(staff, day.id);
    expect(desk!.summary).toMatchObject({ issued: 3, bySource: { booking: 3 }, byStatus: { served: 1, not_seen: 2 } });
  });

  it("gives door tokens: linked to a matching booking, a walk-in otherwise, never twice for a number", async () => {
    const day = await openDay();
    const slot = await openSlot();
    const link = issueQueueLink("door", day.id, day.date, day.doorLinkVersion);
    const bookedPhone = phone();
    const booked = await book(slot.id, "Anil Kumar", bookedPhone);

    await rejectsWith(door(link, "Anil", bookedPhone), "door_closed");
    await service.setDoorOpen(staff, { dayId: day.id, open: true });

    const linked = await door(link, "anil", bookedPhone);
    expect(linked.existing).toBe(false);
    const [linkedRow] = await db.select().from(s.walkinQueueTokens).where(and(eq(s.walkinQueueTokens.dayId, day.id), eq(s.walkinQueueTokens.number, linked.number)));
    expect(linkedRow).toMatchObject({ source: "door", slotBookingId: booked.id, phone: null });
    const ticket = await queries.getTicketView(linked.ticketToken);
    expect(ticket).toMatchObject({ bookingCode: booked.code, ticket: { number: linked.number, status: "waiting", peopleAhead: 0 } });

    const walkinPhone = phone();
    // Only the first word of a typed full name is kept.
    const walkin = await door(link, "Meena Devi Rao", walkinPhone);
    expect(await door(link, "Meena", walkinPhone)).toMatchObject({ number: walkin.number, existing: true });
    await rejectsWith(door(link, "Someone", walkinPhone), "duplicate");
    await rejectsWith(door(link, "Meena", walkinPhone), "rate_limited");
    const [walkinRow] = await db.select().from(s.walkinQueueTokens).where(and(eq(s.walkinQueueTokens.dayId, day.id), eq(s.walkinQueueTokens.number, walkin.number)));
    expect(walkinRow).toMatchObject({ source: "door", slotBookingId: null, phone: walkinPhone, firstName: "Meena", consentToContact: true });

    // A booked number with another first name is not linked (the page never says whether a booking exists).
    const other = await door(link, "Gopal", phone());
    expect(other.existing).toBe(false);

    // Seeing the full number needs candidates.view_contact and is logged.
    await rejectsWith(service.revealDoorPhone(deskOnly, { dayId: day.id, tokenId: walkinRow!.id }), "forbidden");
    expect(await service.revealDoorPhone(staff, { dayId: day.id, tokenId: walkinRow!.id })).toBe(walkinPhone);
    const logs = await db.select().from(s.dataAccessLogs).where(eq(s.dataAccessLogs.subjectId, walkinRow!.id));
    expect(logs).toHaveLength(1);

    // The desk turns the door walk-in into a booking; the token forgets the number.
    const { bookingCode } = await service.linkDoorToken(staff, { dayId: day.id, tokenId: walkinRow!.id, slotId: slot.id, trade: "Mason" });
    expect(bookingCode).toMatch(/^VSG-BKG-/);
    expect(await tokenRow(walkinRow!.id)).toMatchObject({ phone: null, slotId: slot.id });
    await rejectsWith(service.linkDoorToken(staff, { dayId: day.id, tokenId: walkinRow!.id, slotId: slot.id, trade: "Mason" }), "not_linkable");

    // A new door link stops the old poster; the switch stops the door page.
    await service.renewLink(staff, { dayId: day.id, link: "door" });
    await rejectsWith(door(link, "Ravi", phone()), "door_closed");
    const fresh = issueQueueLink("door", day.id, day.date, day.doorLinkVersion + 1);
    await setFeatureFlag("ops.walkin_queue_self_service", false, null);
    try {
      await rejectsWith(door(fresh, "Ravi", phone()), "feature_off");
      await rejectsWith(service.setDoorOpen(staff, { dayId: day.id, open: true }), "feature_off");
    } finally {
      await setFeatureFlag("ops.walkin_queue_self_service", true, null);
    }
    expect((await door(fresh, "Ravi", phone())).existing).toBe(false);
  });

  it("closes past queues and clears names and numbers after walkin_queue.keep_days", async () => {
    const date = dateMinusDays(today, 40);
    const [day] = await db.insert(s.walkinQueueDays).values({ date, venue: `Old hall ${randomUUID().slice(0, 8)}`, counters: ["Desk 1"], lastNumber: 2 }).returning();
    const [waiting, served] = await db
      .insert(s.walkinQueueTokens)
      .values([
        { dayId: day!.id, number: 1, source: "door", firstName: "Asha", phone: phone(), consentToContact: true, ipHash: "abc" },
        { dayId: day!.id, number: 2, source: "door", firstName: "Babu", phone: phone(), consentToContact: true, status: "served", counter: "Desk 1", callCount: 1, calledAt: new Date(), finishedAt: new Date() },
      ])
      .returning();

    await setSetting("walkin_queue.keep_days", 60, null);
    const first = await service.runWalkinQueueDaily();
    expect(first.closed).toBeGreaterThanOrEqual(1);
    expect((await dayRow(day!.id)).status).toBe("closed");
    expect(await tokenRow(waiting!.id)).toMatchObject({ status: "not_seen", firstName: "Asha", personalDataClearedAt: null });

    await setSetting("walkin_queue.keep_days", 30, null);
    const second = await service.runWalkinQueueDaily();
    expect(second.closed).toBe(0);
    expect(second.cleared).toBeGreaterThanOrEqual(2);
    for (const id of [waiting!.id, served!.id]) {
      const row = await tokenRow(id);
      expect(row).toMatchObject({ firstName: null, phone: null, ipHash: null });
      expect(row.personalDataClearedAt).not.toBeNull();
    }
    expect((await tokenRow(served!.id)).status).toBe("served");
    expect((await service.runWalkinQueueDaily()).cleared).toBe(0);
  });

  it("stops staff functions while the switch is off", async () => {
    const day = await openDay();
    await setFeatureFlag("ops.walkin_queue", false, null);
    try {
      await rejectsWith(service.callNext(staff, { dayId: day.id, counter: "Desk 1" }), "feature_off");
      expect(await queries.getDisplayView(issueQueueLink("display", day.id, day.date, day.displayLinkVersion))).toBeNull();
    } finally {
      await setFeatureFlag("ops.walkin_queue", true, null);
    }
  });
});
