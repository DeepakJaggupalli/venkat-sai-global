import "server-only";

import { and, asc, count, desc, eq, gte, ilike, isNotNull, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";

import type { FeatureKey } from "@/config/features";
import { db } from "@/db";
import { batches, bookingSlots, cmsEntries, courses, enrolments, interviewScoreSheets, issuedDocuments, slotBookings, walkinQueueDays } from "@/db/schema";
import type { IssuedDocumentKind } from "@/db/schema/issued-documents";
import { venueNow } from "@/modules/bookings/rules";
import { DOCUMENT_KIND_LABELS, ISSUED_DOCUMENT_KINDS } from "@/modules/documents/content";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { likePattern } from "@/modules/operations/internal";
import { addMonths, monthLabel, monthStart, REPORT_HISTORY_MONTHS, weekLabel } from "@/modules/owner-report/periods";
import { POSTER_COLLECTION } from "@/modules/recruitment-posters/service";
import { getSetting } from "@/modules/settings";
import { REGISTER_STATUSES } from "@/modules/training/batch-days-rules";
import { addDays } from "@/modules/training/rules";
import { weekStart } from "@/modules/training/timetable";
import { getGoogleReviewUrl } from "@/modules/worker-reviews/google";

import {
  itemsOfKind,
  PRINT_ITEMS,
  PRINT_ROWS_MAX,
  PRINT_SECTIONS,
  type PrintBatchRow,
  type PrintDocumentKindRow,
  type PrintFilters,
  type PrintItem,
  type PrintItemKind,
  type PrintPeriodRow,
  type PrintPosterRow,
  type PrintQueueDayRow,
  type PrintSection,
  type PrintSingleContext,
  type PrintSlotRow,
} from "./registry";
import type { PrintRangeDefaults } from "./schemas";

/**
 * Print centre reads. Every list is loaded only when the staff member may open at least one of its papers (the paper's
 * permissions and switches), and every row carries ids, codes, titles and dates only (no names, no contacts). Codes
 * and titles are searched with an escaped ILIKE; the certificates-and-letters counts use the bulk print route's own
 * filter, so a count is what that route prints.
 */

export type RowSet<T> = { rows: T[]; capped: boolean };
export type PrintCentreSection = { section: PrintSection; items: PrintItem[] };
export type PrintCentreData = {
  sections: PrintCentreSection[];
  slots: RowSet<PrintSlotRow> | null;
  batches: RowSet<PrintBatchRow> | null;
  queueDays: RowSet<PrintQueueDayRow> | null;
  posters: RowSet<PrintPosterRow> | null;
  documentKinds: PrintDocumentKindRow[] | null;
  periods: PrintPeriodRow[] | null;
  singles: PrintSingleContext;
};

/** The settings print_centre.days_back (0 to 60) and print_centre.days_ahead (1 to 90), clamped. */
export async function printRangeDefaults(now: Date = new Date()): Promise<PrintRangeDefaults> {
  const [back, ahead] = await Promise.all([getSetting("print_centre.days_back"), getSetting("print_centre.days_ahead")]);
  const clamp = (value: unknown, min: number, max: number, fallback: number) => {
    const n = Math.trunc(Number(value));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  return { today: venueNow(now).date, daysBack: clamp(back, 0, 60, 7), daysAhead: clamp(ahead, 1, 90, 14) };
}

/** Papers this staff member may open now: every switch of the paper on and its permissions held. */
export function allowedItems(ctx: StaffContext, on: ReadonlySet<FeatureKey>): PrintItem[] {
  return PRINT_ITEMS.filter((item) => item.features.every((f) => on.has(f)) && staffCan(ctx, [...item.permissions], item.permissionMode ?? "all"));
}

/** The sections to show: switch on, picked in the filter, and with at least one paper the staff member may open. */
export function visibleSections(ctx: StaffContext, on: ReadonlySet<FeatureKey>, filters: Pick<PrintFilters, "section">): PrintCentreSection[] {
  const items = allowedItems(ctx, on);
  return PRINT_SECTIONS.filter((s) => on.has(s.feature) && (!filters.section || filters.section === s.key))
    .map((section) => ({ section, items: items.filter((i) => i.section === section.key) }))
    .filter((s) => s.items.length > 0);
}

function capped<T>(rows: T[]): RowSet<T> {
  return { rows: rows.slice(0, PRINT_ROWS_MAX), capped: rows.length > PRINT_ROWS_MAX };
}

async function loadSlots(filters: PrintFilters, withSheets: boolean): Promise<RowSet<PrintSlotRow>> {
  const pattern = filters.q ? likePattern(filters.q) : null;
  const rows = await db
    .select({
      id: bookingSlots.id,
      code: bookingSlots.code,
      title: bookingSlots.title,
      kind: bookingSlots.kind,
      date: bookingSlots.date,
      startTime: bookingSlots.startTime,
      status: bookingSlots.status,
      booked: sql<number>`(select count(*)::int from ${slotBookings} where ${slotBookings.slotId} = ${bookingSlots.id} and ${slotBookings.status} <> 'cancelled')`,
      hasScoreSheet: withSheets ? sql<boolean>`exists (select 1 from ${interviewScoreSheets} where ${interviewScoreSheets.slotId} = ${bookingSlots.id})` : sql<boolean>`false`,
    })
    .from(bookingSlots)
    .where(and(gte(bookingSlots.date, filters.from), lte(bookingSlots.date, filters.to), pattern ? or(ilike(bookingSlots.code, pattern), ilike(bookingSlots.title, pattern)) : undefined))
    .orderBy(asc(bookingSlots.date), asc(bookingSlots.startTime), asc(bookingSlots.code))
    .limit(PRINT_ROWS_MAX + 1);
  return capped(
    rows.map((r) => ({
      id: r.id,
      code: r.code,
      title: r.title,
      kind: r.kind,
      date: r.date,
      startTime: r.startTime,
      cancelled: r.status === "cancelled",
      booked: Number(r.booked ?? 0),
      hasScoreSheet: Boolean(r.hasScoreSheet),
    })),
  );
}

async function loadBatches(filters: PrintFilters, withCertificates: boolean): Promise<RowSet<PrintBatchRow>> {
  const pattern = filters.q ? likePattern(filters.q) : null;
  const statuses = sql.join(
    REGISTER_STATUSES.map((s) => sql`${s}`),
    sql`, `,
  );
  const rows = await db
    .select({
      id: batches.id,
      code: batches.code,
      title: batches.title,
      courseTitle: courses.title,
      startsOn: batches.startsOn,
      endsOn: batches.endsOn,
      approvedCertificates: withCertificates
        ? sql<number>`(select count(*)::int from ${issuedDocuments} inner join ${enrolments} on ${enrolments.id} = ${issuedDocuments.enrolmentId} where ${enrolments.batchId} = ${batches.id} and ${enrolments.status} in (${statuses}) and ${issuedDocuments.kind} = 'attendance_certificate' and ${issuedDocuments.status} = 'approved')`
        : sql<number>`0`,
    })
    .from(batches)
    .innerJoin(courses, eq(courses.id, batches.courseId))
    .where(
      and(
        ne(batches.status, "cancelled"),
        isNotNull(batches.startsOn),
        lte(batches.startsOn, filters.to),
        sql`coalesce(${batches.endsOn}, ${batches.startsOn}) >= ${filters.from}`,
        pattern ? or(ilike(batches.code, pattern), ilike(batches.title, pattern), ilike(courses.title, pattern)) : undefined,
      ),
    )
    .orderBy(asc(batches.startsOn), asc(batches.code))
    .limit(PRINT_ROWS_MAX + 1);
  return capped(
    rows.flatMap((r) =>
      r.startsOn
        ? [{ id: r.id, code: r.code, title: r.title, courseTitle: r.courseTitle, startsOn: r.startsOn, endsOn: r.endsOn, approvedCertificates: Number(r.approvedCertificates ?? 0) }]
        : [],
    ),
  );
}

async function loadQueueDays(filters: PrintFilters): Promise<RowSet<PrintQueueDayRow>> {
  const pattern = filters.q ? likePattern(filters.q) : null;
  const rows = await db
    .select({ id: walkinQueueDays.id, date: walkinQueueDays.date, title: walkinQueueDays.title, venue: walkinQueueDays.venue, doorOpen: walkinQueueDays.doorOpen })
    .from(walkinQueueDays)
    .where(
      and(
        eq(walkinQueueDays.status, "open"),
        gte(walkinQueueDays.date, filters.from),
        lte(walkinQueueDays.date, filters.to),
        pattern ? or(ilike(walkinQueueDays.title, pattern), ilike(walkinQueueDays.venue, pattern)) : undefined,
      ),
    )
    .orderBy(asc(walkinQueueDays.date), asc(walkinQueueDays.venue))
    .limit(PRINT_ROWS_MAX + 1);
  return capped(rows);
}

/** Live requirement posters (the share kit's rule: published, a published version, not deleted), newest first. */
async function loadPosters(filters: PrintFilters): Promise<RowSet<PrintPosterRow>> {
  const pattern = filters.q ? likePattern(filters.q) : null;
  const rows = await db
    .select({ id: cmsEntries.id, slug: cmsEntries.slug, title: cmsEntries.title, publishedAt: cmsEntries.publishedAt })
    .from(cmsEntries)
    .where(
      and(
        eq(cmsEntries.collection, POSTER_COLLECTION),
        eq(cmsEntries.status, "published"),
        isNull(cmsEntries.deletedAt),
        isNotNull(cmsEntries.publishedVersion),
        pattern ? or(ilike(cmsEntries.title, pattern), ilike(cmsEntries.slug, pattern)) : undefined,
      ),
    )
    .orderBy(desc(cmsEntries.publishedAt), asc(cmsEntries.title))
    .limit(PRINT_ROWS_MAX + 1);
  return capped(rows.map((r) => ({ id: r.id, slug: r.slug, title: r.title, publishedOn: r.publishedAt ? venueNow(r.publishedAt).date : null })));
}

/** Approved documents per kind with the bulk print route's own search (holder name, code or course; counts only). */
async function loadDocumentKinds(filters: PrintFilters): Promise<PrintDocumentKindRow[]> {
  const q = filters.q?.trim().slice(0, 100);
  const where: (SQL | undefined)[] = [
    eq(issuedDocuments.status, "approved"),
    filters.documentKind ? eq(issuedDocuments.kind, filters.documentKind) : undefined,
    q ? or(ilike(issuedDocuments.holderName, `%${q}%`), ilike(issuedDocuments.code, `%${q}%`), sql`${issuedDocuments.content}->>'programme' ilike ${`%${q}%`}`) : undefined,
  ];
  const rows = await db
    .select({ kind: issuedDocuments.kind, approved: count() })
    .from(issuedDocuments)
    .where(and(...where))
    .groupBy(issuedDocuments.kind);
  const byKind = new Map<IssuedDocumentKind, number>(rows.map((r) => [r.kind, Number(r.approved)]));
  const kinds: readonly IssuedDocumentKind[] = filters.documentKind ? [filters.documentKind] : ISSUED_DOCUMENT_KINDS;
  return kinds.map((kind) => ({ kind, label: DOCUMENT_KIND_LABELS[kind], approved: byKind.get(kind) ?? 0 }));
}

/**
 * Weeks (Monday to Sunday) and months that touch the range, up to the current one ("so far"), newest first, never
 * older than the report's history limit (older starts would show the default period instead).
 */
export function reportPeriods(filters: Pick<PrintFilters, "from" | "to">, today: string): PrintPeriodRow[] {
  const end = filters.to < today ? filters.to : today;
  if (end < filters.from) return [];
  const floor = addMonths(monthStart(today), -REPORT_HISTORY_MONTHS);
  const currentWeek = weekStart(today);
  const currentMonth = monthStart(today);
  const out: PrintPeriodRow[] = [];
  for (let start = weekStart(end); start >= weekStart(filters.from); start = addDays(start, -7)) {
    if (start >= floor) out.push({ period: "week", start, label: weekLabel(start), soFar: start === currentWeek });
  }
  for (let start = monthStart(end); start >= monthStart(filters.from); start = addMonths(start, -1)) {
    if (start >= floor) out.push({ period: "month", start, label: monthLabel(start), soFar: start === currentMonth });
  }
  return out;
}

const has = (items: readonly PrintItem[], kind: PrintItemKind) => items.some((i) => i.kind === kind);

/** Everything the print centre page shows for these filters. */
export async function loadPrintCentre(ctx: StaffContext, on: ReadonlySet<FeatureKey>, filters: PrintFilters, today: string): Promise<PrintCentreData> {
  const sections = visibleSections(ctx, on, filters);
  const items = sections.flatMap((s) => s.items);
  const ids = new Set(items.map((i) => i.id));
  const singles = itemsOfKind(items, "single");
  const [slots, batchRows, queueDays, posters, documentKinds, googleReviewUrl] = await Promise.all([
    has(items, "per_slot") ? loadSlots(filters, ids.has("score_sheets_blank") || ids.has("score_sheets_filled")) : null,
    has(items, "per_batch") ? loadBatches(filters, ids.has("attendance_certificates")) : null,
    has(items, "per_queue_day") ? loadQueueDays(filters) : null,
    has(items, "per_poster") ? loadPosters(filters) : null,
    has(items, "per_document_kind") ? loadDocumentKinds(filters) : null,
    singles.some((i) => i.id === "google_review_poster") ? getGoogleReviewUrl() : "",
  ]);
  return {
    sections,
    slots,
    batches: batchRows,
    queueDays,
    posters,
    documentKinds,
    periods: has(items, "per_period") ? reportPeriods(filters, today) : null,
    singles: { googleReviewLinkSaved: Boolean(googleReviewUrl) },
  };
}
