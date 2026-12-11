import { describe, expect, it } from "vitest";

import { staffBookingSchema } from "@/modules/bookings/schemas";

import { callNextSchema, doorTokenSchema, issueWalkinSchema, queueDaySchema, queueDayUpdateSchema, tokenActionSchema } from "./schemas";

const ID = "0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d30";
const LINK = "eyJzIjoiMCJ9.signature-part";

describe("queueDaySchema", () => {
  it("parses the date, place, optional title and counters typed one per line", () => {
    expect(queueDaySchema.parse({ date: "2026-12-11", venue: "  Main office ", title: "", counters: "Desk 1\nRoom A\n" })).toEqual({ date: "2026-12-11", venue: "Main office", title: undefined, counters: ["Desk 1", "Room A"] });
    expect(queueDaySchema.parse({ date: "2026-12-11", venue: "Yard", title: " 6G test day ", counters: "Bay 1" }).title).toBe("6G test day");
  });

  it("refuses impossible dates, a long place or title and bad counters", () => {
    const base = { date: "2026-12-11", venue: "Main office", counters: "Desk 1" };
    expect(queueDaySchema.safeParse({ ...base, date: "2026-02-31" }).success).toBe(false);
    expect(queueDaySchema.safeParse({ ...base, venue: "x".repeat(301) }).success).toBe(false);
    expect(queueDaySchema.safeParse({ ...base, venue: "x".repeat(300) }).success).toBe(true);
    expect(queueDaySchema.safeParse({ ...base, title: "x".repeat(81) }).success).toBe(false);
    const dup = queueDaySchema.safeParse({ ...base, counters: "Desk 1\nDESK 1" });
    expect(dup.success).toBe(false);
    expect(dup.error?.issues[0]?.path).toEqual(["counters"]);
    expect(queueDaySchema.safeParse({ ...base, counters: undefined }).success).toBe(false);
    expect(queueDayUpdateSchema.safeParse({ id: ID, counters: "Desk 1" }).success).toBe(true);
  });
});

describe("doorTokenSchema", () => {
  const ok = { link: LINK, firstName: "  Ravi  ", phone: "98765 43210", consent: "on" };

  it("needs consent and gives an E.164 phone and a trimmed first name", () => {
    expect(doorTokenSchema.parse(ok)).toMatchObject({ firstName: "Ravi", phone: "+919876543210", consent: true });
    expect(doorTokenSchema.parse({ ...ok, firstName: "రవి  కుమార్" }).firstName).toBe("రవి కుమార్");
    expect(doorTokenSchema.safeParse({ ...ok, consent: undefined }).success).toBe(false);
    expect(doorTokenSchema.safeParse({ ...ok, phone: "12345" }).success).toBe(false);
  });

  it("refuses names that are not letters and over 40 characters; the honeypot is never a field error", () => {
    expect(doorTokenSchema.safeParse({ ...ok, firstName: "1234" }).success).toBe(false);
    expect(doorTokenSchema.safeParse({ ...ok, firstName: "<b>" }).success).toBe(false);
    expect(doorTokenSchema.safeParse({ ...ok, firstName: "A".repeat(41) }).success).toBe(false);
    expect(doorTokenSchema.safeParse({ ...ok, firstName: "D'Souza" }).success).toBe(true);
    expect(doorTokenSchema.parse({ ...ok, website: "http://spam" }).website).toBe("http://spam");
    expect(doorTokenSchema.safeParse({ ...ok, link: "x" }).success).toBe(false);
  });
});

describe("desk schemas", () => {
  it("accepts only the known token actions", () => {
    expect(tokenActionSchema.safeParse({ dayId: ID, tokenId: ID, action: "served" }).success).toBe(true);
    expect(tokenActionSchema.safeParse({ dayId: ID, tokenId: ID, action: "not_seen" }).success).toBe(false);
  });

  it("treats a blank slot filter as all slots", () => {
    expect(callNextSchema.parse({ dayId: ID, counter: " Desk 1 ", slotId: "" })).toEqual({ dayId: ID, counter: "Desk 1", slotId: undefined });
    expect(callNextSchema.safeParse({ dayId: ID, counter: "x".repeat(31) }).success).toBe(false);
  });

  it("walk-ins keep the staff booking limits (name, phone, trade, notes, consent)", () => {
    const input = { dayId: ID, slotId: ID, name: "Ravi Kumar", phone: "9876543210", trade: "Pipe welder", consentToContact: "true" };
    const walkin = issueWalkinSchema.parse(input);
    const booking = staffBookingSchema.parse({ ...input, seats: "1" });
    expect({ name: walkin.name, phone: walkin.phone, trade: walkin.trade }).toEqual({ name: booking.name, phone: booking.phone, trade: booking.trade });
    for (const [field, value] of [
      ["name", "x".repeat(121)],
      ["trade", "x".repeat(81)],
      ["notes", "x".repeat(1001)],
      ["consentToContact", undefined],
    ] as const) {
      expect(issueWalkinSchema.safeParse({ ...input, [field]: value }).success, field).toBe(false);
      expect(staffBookingSchema.safeParse({ ...input, seats: "1", [field]: value }).success, field).toBe(false);
    }
  });
});
