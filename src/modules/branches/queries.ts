import "server-only";

import { and, asc, eq, gte, inArray, isNull, lt, lte, ne, sql } from "drizzle-orm";

import type { SelectOption } from "@/components/shared/types";
import { db } from "@/db";
import { bookingSlots, branches, branchMembers, cvSubmissions, slotBookings, users, walkinQueueDays, walkinQueueTokens } from "@/db/schema";
import type { BranchRecordKind, BranchRow, BranchStatus } from "@/db/schema/branches";
import { forbidden } from "@/modules/commercial/errors";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { venueNow } from "@/modules/bookings/rules";
import { getSetting } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { dateMinusDays, PAST_DAYS_LISTED } from "@/modules/walkin-queue/rules";

import { BRANCH_CONTACT_FEATURE, BRANCH_FILTERS_FEATURE, BRANCH_SUMMARY_VIEW, BRANCHES_VIEW, branchLabel, DEFAULT_CONTACT_HEADING } from "./labels";
import { formatOfficePhone, type SummaryRange } from "./rules";

/**
 * Reads of Branches. Office details are public business text (they may be shown on the contact page); staff names
 * appear only on the staff pages. The summary is counts only, never names.
 */

export type BranchMember = { userId: string; name: string };
export type BranchListItem = BranchRow & { members: BranchMember[] };
export type BranchRef = Pick<BranchRow, "id" | "code" | "name" | "status" | "address">;

const BRANCH_REF = { id: branches.id, code: branches.code, name: branches.name, status: branches.status, address: branches.address };
/** Active first (main office, then the staff's order and name), closed last. */
const BRANCH_ORDER = [sql`case when ${branches.status} = 'active' then 0 else 1 end`, sql`case when ${branches.isMain} then 0 else 1 end`, asc(branches.sortOrder), asc(branches.name)];

function assertCan(ctx: StaffContext, permission: typeof BRANCHES_VIEW | typeof BRANCH_SUMMARY_VIEW): void {
  if (!staffCan(ctx, permission)) throw forbidden();
}

async function membersOf(branchIds: string[]): Promise<Map<string, BranchMember[]>> {
  const out = new Map<string, BranchMember[]>();
  if (!branchIds.length) return out;
  const rows = await db
    .select({ branchId: branchMembers.branchId, userId: branchMembers.userId, name: users.displayName })
    .from(branchMembers)
    .innerJoin(users, eq(users.id, branchMembers.userId))
    .where(inArray(branchMembers.branchId, branchIds))
    .orderBy(asc(users.displayName));
  for (const r of rows) out.set(r.branchId, [...(out.get(r.branchId) ?? []), { userId: r.userId, name: r.name }]);
  return out;
}

/** Every branch (active first) with its staff (settings.view). */
export async function listBranches(ctx: StaffContext): Promise<BranchListItem[]> {
  assertCan(ctx, BRANCHES_VIEW);
  const rows = await db.select().from(branches).orderBy(...BRANCH_ORDER);
  const members = await membersOf(rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, members: members.get(r.id) ?? [] }));
}

/** One branch with its staff (settings.view), or null. */
export async function getBranch(ctx: StaffContext, id: string): Promise<BranchListItem | null> {
  assertCan(ctx, BRANCHES_VIEW);
  const [row] = await db.select().from(branches).where(eq(branches.id, id)).limit(1);
  if (!row) return null;
  const members = await membersOf([row.id]);
  return { ...row, members: members.get(row.id) ?? [] };
}

/** Active branches for a choice on a new or changed record ("Name (CODE)"). */
export async function activeBranchOptions(): Promise<SelectOption[]> {
  const rows = await db.select(BRANCH_REF).from(branches).where(eq(branches.status, "active")).orderBy(...BRANCH_ORDER);
  return rows.map((b) => ({ value: b.id, label: branchLabel(b), description: b.address }));
}

/**
 * Options of the branch filter on the bookings, token queue and CV lists: empty while ops.branch_filters is off or
 * fewer than two branches are active (a filter with one choice helps nobody). Closed branches stay listed for old
 * records, marked "(closed)".
 */
export async function branchFilterOptions(ctx: StaffContext): Promise<SelectOption[]> {
  if (!ctx.user.isStaff || !(await enabledFeatures()).has(BRANCH_FILTERS_FEATURE)) return [];
  const rows = await db.select(BRANCH_REF).from(branches).orderBy(...BRANCH_ORDER);
  if (rows.filter((b) => b.status === "active").length < 2) return [];
  return rows.map((b) => ({ value: b.id, label: branchLabel(b) }));
}

/** The branch a staff member works at, or null. */
export async function branchOf(userId: string): Promise<BranchRef | null> {
  const [row] = await db.select(BRANCH_REF).from(branchMembers).innerJoin(branches, eq(branches.id, branchMembers.branchId)).where(eq(branchMembers.userId, userId)).limit(1);
  return row ?? null;
}

export type RecordBranch = { branch: BranchRef | null; venue: string | null; editableVenue: boolean };

/**
 * The branch of a date, token queue or CV (null when the record does not exist). `venue` is the printed venue of a
 * date or queue; `editableVenue` says whether it may take the branch address now (an upcoming date nobody has booked
 * yet, or an open queue).
 */
export async function branchForRecord(kind: BranchRecordKind, id: string): Promise<RecordBranch | null> {
  const today = venueNow().date;
  if (kind === "booking_slot") {
    const [row] = await db
      .select({ branchId: bookingSlots.branchId, venue: bookingSlots.venue, status: bookingSlots.status, date: bookingSlots.date, bookedSeats: bookingSlots.bookedSeats })
      .from(bookingSlots)
      .where(eq(bookingSlots.id, id))
      .limit(1);
    if (!row) return null;
    return { branch: await branchRef(row.branchId), venue: row.venue, editableVenue: row.status !== "cancelled" && row.date >= today && row.bookedSeats === 0 };
  }
  if (kind === "queue_day") {
    const [row] = await db.select({ branchId: walkinQueueDays.branchId, venue: walkinQueueDays.venue, status: walkinQueueDays.status }).from(walkinQueueDays).where(eq(walkinQueueDays.id, id)).limit(1);
    if (!row) return null;
    return { branch: await branchRef(row.branchId), venue: row.venue, editableVenue: row.status === "open" };
  }
  const [row] = await db.select({ branchId: cvSubmissions.branchId }).from(cvSubmissions).where(eq(cvSubmissions.id, id)).limit(1);
  if (!row) return null;
  return { branch: await branchRef(row.branchId), venue: null, editableVenue: false };
}

async function branchRef(id: string | null): Promise<BranchRef | null> {
  if (!id) return null;
  const [row] = await db.select(BRANCH_REF).from(branches).where(eq(branches.id, id)).limit(1);
  return row ?? null;
}

/** Ids of the token queues of one branch within the queue list's window (today and the last PAST_DAYS_LISTED days on). */
export async function queueDayIdsForBranch(branchId: string): Promise<Set<string>> {
  const since = dateMinusDays(venueNow().date, PAST_DAYS_LISTED);
  const rows = await db
    .select({ id: walkinQueueDays.id })
    .from(walkinQueueDays)
    .where(and(eq(walkinQueueDays.branchId, branchId), gte(walkinQueueDays.date, since)));
  return new Set(rows.map((r) => r.id));
}

export type ContactBranch = {
  id: string;
  name: string;
  city: string | null;
  address: string;
  phone: { e164: string; display: string } | null;
  whatsapp: { e164: string; display: string } | null;
  email: string | null;
  mapUrl: string | null;
  isMain: boolean;
};

/**
 * Branches for /contact: active ones marked "show on contact page", in the staff's order. Null while
 * site.branch_contact (or ops.branches) is off or none is listed, so the page stays as before.
 */
export async function loadContactBranches(): Promise<{ heading: string; branches: ContactBranch[] } | null> {
  if (!(await enabledFeatures()).has(BRANCH_CONTACT_FEATURE)) return null;
  const rows = await db
    .select()
    .from(branches)
    .where(and(eq(branches.status, "active"), eq(branches.showOnContact, true)))
    .orderBy(...BRANCH_ORDER);
  if (!rows.length) return null;
  const heading = (await getSetting("branches.contact_heading")).trim() || DEFAULT_CONTACT_HEADING;
  return {
    heading,
    branches: rows.map((b) => ({
      id: b.id,
      name: b.name,
      city: b.city,
      address: b.address,
      phone: b.phoneE164 ? { e164: b.phoneE164, display: formatOfficePhone(b.phoneE164) } : null,
      whatsapp: b.whatsappE164 ? { e164: b.whatsappE164, display: formatOfficePhone(b.whatsappE164) } : null,
      email: b.email,
      mapUrl: b.mapUrl,
      isMain: b.isMain,
    })),
  };
}

export type BranchSummaryRow = {
  /** null = records without a branch ("Not set"). */
  branchId: string | null;
  label: string;
  status: BranchStatus | null;
  datesHeld: number;
  seatsBooked: number;
  seatsAttended: number;
  tokensServed: number;
  cvs: number;
};

type SummaryCounts = Omit<BranchSummaryRow, "branchId" | "label" | "status">;
const EMPTY_COUNTS: SummaryCounts = { datesHeld: 0, seatsBooked: 0, seatsAttended: 0, tokensServed: 0, cvs: 0 };

/** India midnight of a calendar day as an instant (IST has no daylight saving). */
function indiaMidnight(day: string): Date {
  return new Date(`${day}T00:00:00.000+05:30`);
}

/**
 * Counts per branch for a period (dashboard.view): test and training dates held (not cancelled) and their seats
 * booked and attended, token queue people served, and CVs received (merged CVs left out). One scan per table with
 * `count(*) filter`. Every active branch gets a row; a closed branch and "Not set" only when they have counts.
 */
export async function branchSummary(ctx: StaffContext, range: Pick<SummaryRange, "from" | "to">): Promise<BranchSummaryRow[]> {
  assertCan(ctx, BRANCH_SUMMARY_VIEW);
  const inSlotRange = and(gte(bookingSlots.date, range.from), lte(bookingSlots.date, range.to));
  const nextDay = new Date(Date.parse(`${range.to}T00:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10);
  const [list, slots, seats, tokens, cvs] = await Promise.all([
    db.select(BRANCH_REF).from(branches).orderBy(...BRANCH_ORDER),
    db
      .select({ branchId: bookingSlots.branchId, n: sql<number>`(count(*) filter (where ${bookingSlots.status} <> 'cancelled'))::int` })
      .from(bookingSlots)
      .where(inSlotRange)
      .groupBy(bookingSlots.branchId),
    db
      .select({
        branchId: bookingSlots.branchId,
        booked: sql<number>`coalesce(sum(${slotBookings.seats}) filter (where ${slotBookings.status} <> 'cancelled'), 0)::int`,
        attended: sql<number>`coalesce(sum(${slotBookings.seats}) filter (where ${slotBookings.status} = 'attended'), 0)::int`,
      })
      .from(slotBookings)
      .innerJoin(bookingSlots, eq(bookingSlots.id, slotBookings.slotId))
      .where(and(inSlotRange, ne(bookingSlots.status, "cancelled")))
      .groupBy(bookingSlots.branchId),
    db
      .select({ branchId: walkinQueueDays.branchId, n: sql<number>`(count(*) filter (where ${walkinQueueTokens.status} = 'served'))::int` })
      .from(walkinQueueTokens)
      .innerJoin(walkinQueueDays, eq(walkinQueueDays.id, walkinQueueTokens.dayId))
      .where(and(gte(walkinQueueDays.date, range.from), lte(walkinQueueDays.date, range.to)))
      .groupBy(walkinQueueDays.branchId),
    db
      .select({ branchId: cvSubmissions.branchId, n: sql<number>`count(*)::int` })
      .from(cvSubmissions)
      .where(and(gte(cvSubmissions.createdAt, indiaMidnight(range.from)), lt(cvSubmissions.createdAt, indiaMidnight(nextDay)), isNull(cvSubmissions.mergedIntoId)))
      .groupBy(cvSubmissions.branchId),
  ]);

  const key = (id: string | null) => id ?? "";
  const counts = new Map<string, SummaryCounts>();
  const bump = (id: string | null, patch: Partial<SummaryCounts>) => counts.set(key(id), { ...(counts.get(key(id)) ?? EMPTY_COUNTS), ...patch });
  for (const r of slots) bump(r.branchId, { datesHeld: Number(r.n) });
  for (const r of seats) bump(r.branchId, { seatsBooked: Number(r.booked), seatsAttended: Number(r.attended) });
  for (const r of tokens) bump(r.branchId, { tokensServed: Number(r.n) });
  for (const r of cvs) bump(r.branchId, { cvs: Number(r.n) });

  const countsOf = (id: string | null): SummaryCounts => counts.get(key(id)) ?? EMPTY_COUNTS;
  const hasCounts = (id: string | null) => Object.values(countsOf(id)).some((n) => n > 0);
  const rows: BranchSummaryRow[] = list
    .filter((b) => b.status === "active" || hasCounts(b.id))
    .map((b) => ({ branchId: b.id, label: branchLabel(b), status: b.status, ...countsOf(b.id) }));
  if (hasCounts(null)) rows.push({ branchId: null, label: "Not set", status: null, ...countsOf(null) });
  return rows;
}
