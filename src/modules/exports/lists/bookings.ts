import "server-only";

import { and, asc, count, desc, eq, gte, ilike, lte, or, type SQL } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { bookingSlots, slotBookings } from "@/db/schema";
import type { BookingSlotKind, SlotBookingOutcome, SlotBookingSource, SlotBookingStatus } from "@/db/schema/bookings";
import { formatExportDate, formatExportDateTime, type XlsxColumn } from "@/lib/xlsx-export";
import { formatTimeRange } from "@/modules/bookings/rules";
import { BOOKING_CODE_PATTERN, BOOKING_KIND_LABELS, BOOKING_KIND_VALUES, BOOKING_OUTCOME_LABELS, BOOKING_STATUS_LABELS, BOOKING_STATUS_VALUES, SLOT_CODE_PATTERN } from "@/modules/bookings/schemas";
import type { StaffContext } from "@/modules/identity/authz";

import { EXPORT_FETCH_LIMIT, type ExportSheet } from "../http";
import { exportVisibility, formatEmail, formatPhone } from "../people";

import { filterLabels, likeText, optionalDay, optionalSearch } from "./filters";
import { BOOKING_EXPORT_HEADERS } from "./headers";

/**
 * Test, training and interview day bookings as an export centre list (exports.list_bookings; BOOKINGS_PERMISSION, the
 * bookings pages' permission). Every booking of every date, newest date first; `slot` narrows to one date (its
 * VSG-SLT code), `from`/`to` to dates in a range. Phone numbers and emails in full only with candidates.view_contact
 * (masked otherwise); staff notes and the outcome note are never included.
 */

export const bookingExportFiltersSchema = z
  .object({
    slot: z.string().regex(SLOT_CODE_PATTERN).optional(),
    kind: z.enum(BOOKING_KIND_VALUES).optional(),
    status: z.enum(BOOKING_STATUS_VALUES).optional(),
    from: optionalDay,
    to: optionalDay,
    q: optionalSearch(60),
  })
  .transform((v) => (v.from && v.to && v.from > v.to ? { ...v, from: v.to, to: v.from } : v));
export type BookingExportFilters = z.output<typeof bookingExportFiltersSchema>;

type Row = {
  code: string;
  name: string;
  phone: string;
  email: string | null;
  trade: string;
  organizationName: string | null;
  seats: number;
  status: SlotBookingStatus;
  outcome: SlotBookingOutcome | null;
  source: SlotBookingSource;
  createdAt: Date;
  slotCode: string;
  slotTitle: string;
  kind: BookingSlotKind;
  date: string;
  startTime: string;
  endTime: string | null;
  venue: string;
};

export async function bookingExportSheet(ctx: StaffContext, filters: BookingExportFilters): Promise<ExportSheet<Row>> {
  const where: SQL[] = [];
  if (filters.slot) where.push(eq(bookingSlots.code, filters.slot));
  if (filters.kind) where.push(eq(bookingSlots.kind, filters.kind));
  if (filters.status) where.push(eq(slotBookings.status, filters.status));
  if (filters.from) where.push(gte(bookingSlots.date, filters.from));
  if (filters.to) where.push(lte(bookingSlots.date, filters.to));
  if (filters.q) {
    // Name or booking code only: a phone number is never a search key of a download.
    where.push(BOOKING_CODE_PATTERN.test(filters.q.toUpperCase()) ? eq(slotBookings.code, filters.q.toUpperCase()) : or(ilike(slotBookings.name, likeText(filters.q)), ilike(slotBookings.trade, likeText(filters.q)))!);
  }
  const condition = where.length ? and(...where) : undefined;
  const [rows, [total]] = await Promise.all([
    db
      .select({
        code: slotBookings.code,
        name: slotBookings.name,
        phone: slotBookings.phone,
        email: slotBookings.email,
        trade: slotBookings.trade,
        organizationName: slotBookings.organizationName,
        seats: slotBookings.seats,
        status: slotBookings.status,
        outcome: slotBookings.outcome,
        source: slotBookings.source,
        createdAt: slotBookings.createdAt,
        slotCode: bookingSlots.code,
        slotTitle: bookingSlots.title,
        kind: bookingSlots.kind,
        date: bookingSlots.date,
        startTime: bookingSlots.startTime,
        endTime: bookingSlots.endTime,
        venue: bookingSlots.venue,
      })
      .from(slotBookings)
      .innerJoin(bookingSlots, eq(bookingSlots.id, slotBookings.slotId))
      .where(condition)
      .orderBy(desc(bookingSlots.date), asc(bookingSlots.startTime), asc(slotBookings.createdAt), asc(slotBookings.code))
      .limit(EXPORT_FETCH_LIMIT),
    db.select({ n: count() }).from(slotBookings).innerJoin(bookingSlots, eq(bookingSlots.id, slotBookings.slotId)).where(condition),
  ]);
  const visibility = exportVisibility(ctx);
  const byHeader: Record<(typeof BOOKING_EXPORT_HEADERS)[number], XlsxColumn<Row>["value"]> = {
    "Booking code": (r) => r.code,
    Name: (r) => r.name,
    "Phone number": (r) => formatPhone(visibility, r.phone),
    Email: (r) => formatEmail(visibility, r.email),
    Trade: (r) => r.trade,
    "Company / agency": (r) => r.organizationName ?? "",
    Seats: (r) => r.seats,
    Status: (r) => BOOKING_STATUS_LABELS[r.status],
    "Interview result": (r) => (r.outcome ? BOOKING_OUTCOME_LABELS[r.outcome] : ""),
    Day: (r) => `${r.slotTitle} (${r.slotCode})`,
    Kind: (r) => BOOKING_KIND_LABELS[r.kind],
    Date: (r) => formatExportDate(r.date),
    Time: (r) => formatTimeRange(r.startTime, r.endTime),
    Venue: (r) => r.venue,
    "Booked by": (r) => (r.source === "staff" ? "Staff" : "Website"),
    Booked: (r) => formatExportDateTime(r.createdAt),
  };
  return {
    title: "Test and training bookings",
    filters: filterLabels([
      filters.slot && `Date: ${filters.slot}`,
      filters.kind && `Kind: ${BOOKING_KIND_LABELS[filters.kind]}`,
      filters.status && `Status: ${BOOKING_STATUS_LABELS[filters.status]}`,
      filters.from && `From ${formatExportDate(filters.from)}`,
      filters.to && `To ${formatExportDate(filters.to)}`,
      filters.q && `Search: "${filters.q}"`,
    ]),
    filterValues: filters,
    rows,
    total: total?.n ?? 0,
    columns: BOOKING_EXPORT_HEADERS.map((header) => ({ header, value: byHeader[header] })),
  };
}
