import "server-only";

import { and, asc, desc, eq, ilike, isNull, like, ne, or, sql, type AnyColumn, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { bookingSlots, candidateProfiles, cvSubmissions, organizations, requirementRequests, slotBookings, tasks, users } from "@/db/schema";
import { formatDate, formatDateTime, humanize } from "@/lib/format";
import { BOOKING_KIND_LABELS, BOOKING_STATUS_LABELS, SLOT_STATUS_LABELS } from "@/modules/bookings/schemas";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { REQUIREMENT_STATUS_LABELS, STAFF_TASK_STATUS_LABELS } from "@/modules/operations/constants";
import { CV_SUBMISSION_STATUS_LABELS } from "@/modules/operations/cv-submission-schemas";
import { staffZone, visibleTaskCondition } from "@/modules/operations/task-access";
import { ORG_TYPE_LABELS } from "@/modules/organizations/constants";
import { getSettings } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { makeGroup, phoneDigits, RECORD_SOURCES, searchLimits, SOURCE_META, type RecordSource, type StaffSearchGroup, type StaffSearchHit, type StaffSearchSource } from "./sources";

/**
 * Staff search reads: small read-only queries (ids, codes, names, titles, dates and status words only), each scoped
 * exactly like its own list page. A source is searched only while its switch is on and the staff member holds its
 * permission; tasks keep the task visibility rule. The search text is never logged.
 */

/** ILIKE "contains" pattern with %, _ and \ escaped. */
function contains(q: string): string {
  return `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

/** Exact reference first (case-insensitive), then the caller's order. */
function exactFirst(column: AnyColumn, q: string): SQL {
  return sql`case when upper(${column}) = ${q.toUpperCase()} then 0 else 1 end`;
}

const day = (value: string) => formatDate(value, { timeZone: "UTC" });

/** Finds up to `take` hits for one kind of record (the caller asks for one more than it shows, to know if there are more). */
type Finder = (ctx: StaffContext, q: string, take: number) => Promise<StaffSearchHit[]>;

/** Settings "Staff search": results per group and characters before searching (clamped to their bounds). */
export async function loadSearchLimits(): Promise<{ perGroup: number; minChars: number }> {
  const s = await getSettings(["global_search.per_group", "global_search.min_chars"]);
  return searchLimits(Number(s["global_search.per_group"]), Number(s["global_search.min_chars"]));
}

/** Sources this staff member may search right now (switch on and permission held), in display order. */
export async function availableSources(ctx: StaffContext): Promise<StaffSearchSource[]> {
  const on = await enabledFeatures();
  if (!on.has("admin.global_search")) return [];
  return (Object.keys(SOURCE_META) as StaffSearchSource[]).filter((s) => {
    const meta = SOURCE_META[s];
    return on.has(meta.feature) && (!meta.permission || staffCan(ctx, meta.permission));
  });
}

// ---------------------------------------------------------------------------
// One finder per kind of record
// ---------------------------------------------------------------------------

/** CVs: name or reference; a phone number of 6+ digits matches the end of the stored number (never shown). Merged CVs are left out. */
const findCvs: Finder = async (_ctx, q, take) => {
  const p = contains(q);
  const digits = phoneDigits(q);
  const match: SQL[] = [ilike(cvSubmissions.name, p), ilike(cvSubmissions.code, p)];
  // Stored as E.164 (+919876543210): the typed digits match its end.
  if (digits) match.push(like(cvSubmissions.phone, `%${digits}`));
  const rows = await db
    .select({ id: cvSubmissions.id, code: cvSubmissions.code, name: cvSubmissions.name, trade: cvSubmissions.tradeLabel, status: cvSubmissions.status, createdAt: cvSubmissions.createdAt })
    .from(cvSubmissions)
    .where(and(isNull(cvSubmissions.mergedIntoId), or(...match)))
    .orderBy(exactFirst(cvSubmissions.code, q), desc(cvSubmissions.createdAt))
    .limit(take);
  return rows.map((r) => ({
    id: r.id,
    title: r.name,
    code: r.code,
    detail: `${r.trade} · sent ${formatDate(r.createdAt)}`,
    status: CV_SUBMISSION_STATUS_LABELS[r.status],
    href: `/admin/cv-submissions/${r.id}`,
  }));
};

/** People Portal candidates: name (email too, only for staff who may see contact details). Hidden profiles need candidates.manage, as on the list. */
const findCandidates: Finder = async (ctx, q, take) => {
  const p = contains(q);
  const match: SQL[] = [ilike(users.displayName, p), ilike(candidateProfiles.legalName, p)];
  if (staffCan(ctx, "candidates.view_contact")) match.push(ilike(users.email, p));
  const where: SQL[] = [isNull(candidateProfiles.deletedAt), eq(users.status, "active"), or(...match)!];
  if (!staffCan(ctx, "candidates.manage")) where.push(ne(candidateProfiles.visibility, "hidden"));
  const rows = await db
    .select({ id: candidateProfiles.id, name: users.displayName, jobTitle: candidateProfiles.currentJobTitle, createdAt: candidateProfiles.createdAt })
    .from(candidateProfiles)
    .innerJoin(users, eq(users.id, candidateProfiles.userId))
    .where(and(...where))
    .orderBy(sql`${candidateProfiles.lastActiveAt} desc nulls last`, desc(candidateProfiles.createdAt))
    .limit(take);
  return rows.map((r) => ({
    id: r.id,
    title: r.name,
    detail: `${r.jobTitle ? `${r.jobTitle} · ` : ""}joined ${formatDate(r.createdAt)}`,
    href: `/admin/candidates/${r.id}`,
  }));
};

/** Employers, recruitment partners and institutions: name or legal name. */
const findOrganisations: Finder = async (_ctx, q, take) => {
  const p = contains(q);
  const rows = await db
    .select({ id: organizations.id, name: organizations.name, type: organizations.type, status: organizations.status })
    .from(organizations)
    .where(and(isNull(organizations.deletedAt), or(ilike(organizations.name, p), ilike(organizations.legalName, p))))
    .orderBy(sql`case when lower(${organizations.name}) = ${q.toLowerCase()} then 0 else 1 end`, desc(organizations.createdAt))
    .limit(take);
  return rows.map((r) => ({ id: r.id, title: r.name, detail: ORG_TYPE_LABELS[r.type], status: humanize(r.status), href: `/admin/organizations/${r.id}` }));
};

/** Workforce requirements: reference, title or company name. */
const findRequirements: Finder = async (_ctx, q, take) => {
  const p = contains(q);
  const rows = await db
    .select({
      id: requirementRequests.id,
      code: requirementRequests.code,
      title: requirementRequests.title,
      company: requirementRequests.organizationName,
      status: requirementRequests.status,
      createdAt: requirementRequests.createdAt,
    })
    .from(requirementRequests)
    .where(or(ilike(requirementRequests.code, p), ilike(requirementRequests.title, p), ilike(requirementRequests.organizationName, p)))
    .orderBy(exactFirst(requirementRequests.code, q), desc(requirementRequests.createdAt))
    .limit(take);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    code: r.code,
    detail: `${r.company ? `${r.company} · ` : ""}received ${formatDate(r.createdAt)}`,
    status: REQUIREMENT_STATUS_LABELS[r.status],
    href: `/admin/requirements/${r.id}`,
  }));
};

/** Test, training and interview dates (reference or title) and their bookings (reference or name), each opening the date's page. */
const findBookings: Finder = async (_ctx, q, take) => {
  const p = contains(q);
  const [slots, bookings] = await Promise.all([
    db
      .select({ id: bookingSlots.id, code: bookingSlots.code, title: bookingSlots.title, kind: bookingSlots.kind, date: bookingSlots.date, status: bookingSlots.status })
      .from(bookingSlots)
      .where(or(ilike(bookingSlots.code, p), ilike(bookingSlots.title, p)))
      .orderBy(exactFirst(bookingSlots.code, q), desc(bookingSlots.date))
      .limit(take),
    db
      .select({
        id: slotBookings.id,
        code: slotBookings.code,
        name: slotBookings.name,
        status: slotBookings.status,
        slotId: bookingSlots.id,
        slotTitle: bookingSlots.title,
        date: bookingSlots.date,
      })
      .from(slotBookings)
      .innerJoin(bookingSlots, eq(bookingSlots.id, slotBookings.slotId))
      .where(or(ilike(slotBookings.code, p), ilike(slotBookings.name, p)))
      .orderBy(exactFirst(slotBookings.code, q), desc(bookingSlots.date), asc(slotBookings.createdAt))
      .limit(take),
  ]);
  const upper = q.toUpperCase();
  const merged = [
    ...slots.map((s) => ({
      exact: s.code.toUpperCase() === upper,
      date: s.date,
      hit: { id: s.id, title: s.title, code: s.code, detail: `${BOOKING_KIND_LABELS[s.kind]} · ${day(s.date)}`, status: SLOT_STATUS_LABELS[s.status], href: `/admin/bookings/${s.id}` },
    })),
    ...bookings.map((b) => ({
      exact: b.code.toUpperCase() === upper,
      date: b.date,
      hit: { id: b.id, title: b.name, code: b.code, detail: `Booking for ${b.slotTitle} · ${day(b.date)}`, status: BOOKING_STATUS_LABELS[b.status], href: `/admin/bookings/${b.slotId}` },
    })),
  ];
  merged.sort((a, b) => Number(b.exact) - Number(a.exact) || b.date.localeCompare(a.date));
  return merged.map((m) => m.hit);
};

/** Staff tasks by title, only those the staff member can see (never another person's private tasks). Open tasks first. */
const findTasks: Finder = async (ctx, q, take) => {
  const rows = await db
    .select({ id: tasks.id, title: tasks.title, status: tasks.status, dueAt: tasks.dueAt })
    .from(tasks)
    .where(and(ilike(tasks.title, contains(q)), visibleTaskCondition(ctx)))
    .orderBy(sql`case when ${tasks.status} in ('todo', 'in_progress') then 0 else 1 end`, desc(tasks.createdAt))
    .limit(take);
  const zone = staffZone(ctx);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    detail: r.dueAt ? `Due ${formatDateTime(r.dueAt, { timeZone: zone })}` : "No due time",
    status: STAFF_TASK_STATUS_LABELS[r.status],
    href: `/admin/tasks?task=${r.id}`,
  }));
};

const FINDERS: Record<RecordSource, Finder> = {
  cvs: findCvs,
  candidates: findCandidates,
  employers: findOrganisations,
  requirements: findRequirements,
  bookings: findBookings,
  tasks: findTasks,
};

/**
 * Search every record source the staff member may use (or only `sources`), `perGroup` results each. Groups with no
 * match are left out. The Command Centre pages group is not here: it comes from the menu (matchPages).
 */
export async function searchStaff(ctx: StaffContext, q: string, opts: { perGroup: number; sources?: readonly RecordSource[] }): Promise<StaffSearchGroup[]> {
  const text = q.trim();
  if (!text) return [];
  const allowed = new Set(await availableSources(ctx));
  const wanted = RECORD_SOURCES.filter((s) => allowed.has(s) && (!opts.sources || opts.sources.includes(s)));
  const results = await Promise.all(wanted.map((s) => FINDERS[s](ctx, text, opts.perGroup + 1)));
  return wanted
    .map((source, i) => {
      const hits = results[i] ?? [];
      return makeGroup(source, text, hits.slice(0, opts.perGroup), hits.length > opts.perGroup);
    })
    .filter((g) => g.hits.length > 0);
}
