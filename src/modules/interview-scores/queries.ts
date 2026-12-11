import "server-only";

import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, ne, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { bookingSlots, cvSubmissions, interviewScores, interviewScoreSheets, requirementRequests, slotBookings } from "@/db/schema";
import type { SlotBookingOutcome } from "@/db/schema/bookings";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { InterviewScoreCriterion } from "@/db/schema/interview-scores";
import { packSource } from "@/modules/bookings/pack";
import { listBookingPackLinks } from "@/modules/bookings/queries";
import { sameName, venueNow } from "@/modules/bookings/rules";
import { orgCan, staffCan, type OrgContext, type StaffContext } from "@/modules/identity/authz";
import { forbiddenError } from "@/modules/organizations/errors";
import { getSetting } from "@/modules/settings";

import { PORTAL_PERMISSION, SCORES_PERMISSION, UNAPPLIED_DAYS, type ApplyState, type SheetState } from "./constants";
import {
  addDays,
  applyState,
  averageScore,
  clampDaysAfter,
  criteriaLocked,
  defaultCriteria,
  requirementResults,
  summariseSheet,
  type CriterionResult,
  type SheetSummary,
} from "./rules";
import { employerPeople, loadRequirementRef, loadSheetSlot, loadSheetView, type RequirementRef, type SheetPerson, type SheetSlot, type SheetView } from "./view";

/**
 * Score-sheet reads. Staff reads need recruitment.assessments (the interview day page's permission); which CV or
 * profile stands behind a booking also needs candidates.view (the interview-day pack's rule, by name). Portal reads
 * are scoped to the member's organisation. countScoredBetween and listUnappliedDecisions are for the owner report and
 * staff follow-ups: counts and codes only, no names.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, SCORES_PERMISSION)) throw forbiddenError();
}

/** The setting interview_scores.link_days_after (0 to 14). */
export async function linkDaysAfter(): Promise<number> {
  return clampDaysAfter(await getSetting("interview_scores.link_days_after"));
}

/** Criteria for a new sheet: those of the newest sheet of the same requirement, else the five library criteria. */
export async function defaultCriteriaForSlot(slot: Pick<SheetSlot, "id" | "requirementId">): Promise<InterviewScoreCriterion[]> {
  if (!slot.requirementId) return defaultCriteria();
  const [row] = await db
    .select({ criteria: interviewScoreSheets.criteria })
    .from(interviewScoreSheets)
    .innerJoin(bookingSlots, eq(bookingSlots.id, interviewScoreSheets.slotId))
    .where(and(eq(bookingSlots.requirementId, slot.requirementId), ne(bookingSlots.id, slot.id)))
    .orderBy(desc(interviewScoreSheets.createdAt))
    .limit(1);
  return row?.criteria.length ? row.criteria : defaultCriteria();
}

// ---------------------------------------------------------------------------------------------------------------------
// Who stands behind a booking (staff with candidates.view)
// ---------------------------------------------------------------------------------------------------------------------

export type LinkedCv = { id: string; code: string; status: CvSubmissionStatus; name: string };
/** The People Portal profile or the CV behind a booking (what "Ask for documents" asks), when the booking links to one. */
export type BookedPerson = { candidateId: string } | { cvSubmissionId: string };
export type PersonLinks = { profileHref: string | null; person: BookedPerson | null; cv: LinkedCv | null };

type BookingRef = { id: string; slotId: string; name: string; organizationName: string | null };

/**
 * The CV a Selected decision may move: a CV submission from the booking's number under the booking's own name, never
 * for a group booking or someone under 18 (the interview-day pack's rule). Null without candidates.view.
 */
export async function linkedCvFor(ctx: StaffContext, booking: BookingRef): Promise<LinkedCv | null> {
  if (!staffCan(ctx, [SCORES_PERMISSION, "candidates.view"])) return null;
  const links = await listBookingPackLinks(ctx, booking.slotId);
  const cvId = linkedCvId(booking, links);
  if (!cvId) return null;
  const [cv] = await db.select({ id: cvSubmissions.id, code: cvSubmissions.code, status: cvSubmissions.status, name: cvSubmissions.name }).from(cvSubmissions).where(eq(cvSubmissions.id, cvId)).limit(1);
  return cv ?? null;
}

function linkedCvId(booking: Pick<BookingRef, "id" | "name" | "organizationName">, links: Awaited<ReturnType<typeof listBookingPackLinks>>): string | null {
  const link = links.get(booking.id);
  const source = packSource(booking, link, "interview");
  if (source.kind === "group" || source.kind === "booking") return null;
  return link?.submissions.find((s) => sameName(booking.name, s.name))?.id ?? null;
}

/**
 * Per booking: the profile or CV page to open (and the person behind it), and the CV a Selected decision may move.
 * Empty without candidates.view.
 */
async function personLinks(ctx: StaffContext, slotId: string, people: readonly SheetPerson[]): Promise<Map<string, PersonLinks>> {
  const out = new Map<string, PersonLinks>();
  if (!staffCan(ctx, [SCORES_PERMISSION, "candidates.view"]) || !people.length) return out;
  const links = await listBookingPackLinks(ctx, slotId);
  const cvIds = new Map<string, string>();
  for (const p of people) {
    const booking = { id: p.bookingId, name: p.name, organizationName: null };
    const source = packSource(booking, links.get(p.bookingId), "interview");
    const cvId = linkedCvId(booking, links);
    if (cvId) cvIds.set(p.bookingId, cvId);
    const person: BookedPerson | null =
      source.kind === "candidate" ? { candidateId: source.candidateId } : source.kind === "cv_submission" ? { cvSubmissionId: source.cvSubmissionId } : null;
    const profileHref = person ? ("candidateId" in person ? `/admin/candidates/${person.candidateId}` : `/admin/cv-submissions/${person.cvSubmissionId}`) : null;
    out.set(p.bookingId, { profileHref, person, cv: null });
  }
  if (cvIds.size) {
    const cvs = await db
      .select({ id: cvSubmissions.id, code: cvSubmissions.code, status: cvSubmissions.status, name: cvSubmissions.name })
      .from(cvSubmissions)
      .where(inArray(cvSubmissions.id, [...new Set(cvIds.values())]));
    const byId = new Map(cvs.map((c) => [c.id, c]));
    for (const [bookingId, cvId] of cvIds) out.get(bookingId)!.cv = byId.get(cvId) ?? null;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Staff pages
// ---------------------------------------------------------------------------------------------------------------------

export type StaffSheetPage = {
  slot: SheetSlot;
  view: SheetView | null;
  /** The criteria the editor starts from (the sheet's, else the requirement's last, else the library). */
  criteria: InterviewScoreCriterion[];
  locked: boolean;
  links: Map<string, PersonLinks>;
  daysAfter: number;
  requirement: RequirementRef | null;
};

/** The staff score-sheet page of an interview day; null when the day is not an interview day. */
export async function getSheetForSlot(ctx: StaffContext, slotId: string, now: Date = new Date()): Promise<StaffSheetPage | null> {
  staffOnly(ctx);
  if (!UUID.test(slotId)) return null;
  const slot = await loadSheetSlot(slotId);
  if (!slot || slot.kind !== "interview") return null;
  const view = await loadSheetView({ slotId }, { now });
  const [criteria, links, daysAfter, requirement] = await Promise.all([
    view ? view.criteria : defaultCriteriaForSlot(slot),
    view ? personLinks(ctx, slot.id, view.people) : new Map<string, PersonLinks>(),
    linkDaysAfter(),
    loadRequirementRef(slot.requirementId),
  ]);
  return { slot, view, criteria, locked: view ? criteriaLocked(view.people) : false, links, daysAfter, requirement };
}

export type SheetCardSummary = { sheetId: string; state: SheetState; summary: SheetSummary; waiting: number; hiddenMinors: number; expiresAt: Date | null };

/** The interview day page's card: link state, counts and decisions waiting to be applied; null without a sheet. */
export async function sheetSummaryForSlot(ctx: StaffContext, slotId: string, now: Date = new Date()): Promise<SheetCardSummary | null> {
  staffOnly(ctx);
  const view = await loadSheetView({ slotId }, { now });
  if (!view) return null;
  const visible = view.people.filter((p) => p.hidden === null);
  return {
    sheetId: view.sheet.id,
    state: view.state,
    summary: summariseSheet(visible),
    waiting: visible.filter((p) => ["apply", "changed"].includes(applyState(p, p.bookingOutcome))).length,
    hiddenMinors: view.people.filter((p) => p.hidden === "minor").length,
    expiresAt: view.sheet.expiresAt,
  };
}

export type RequirementDay = { slot: SheetSlot; sheetId: string | null; state: SheetState | null; summary: SheetSummary | null };
export type RequirementPerson = {
  key: string;
  slotId: string;
  slotCode: string;
  date: string;
  number: number;
  name: string;
  trade: string;
  average: number | null;
  decision: SlotBookingOutcome | null;
  apply: ApplyState;
};
export type RequirementScores = { days: RequirementDay[]; criteria: CriterionResult[]; summary: SheetSummary; people: RequirementPerson[] };

/** Every interview day of a requirement (newest first) with its sheet, and the results across the days. */
export async function listRequirementResults(ctx: StaffContext, requirementId: string, now: Date = new Date()): Promise<RequirementScores> {
  staffOnly(ctx);
  const slots = await db
    .select({ id: bookingSlots.id })
    .from(bookingSlots)
    .where(and(eq(bookingSlots.requirementId, requirementId), eq(bookingSlots.kind, "interview")))
    .orderBy(desc(bookingSlots.date), desc(bookingSlots.startTime));
  const days: RequirementDay[] = [];
  const views: SheetView[] = [];
  for (const { id } of slots) {
    const view = await loadSheetView({ slotId: id }, { now });
    if (view) {
      views.push(view);
      days.push({ slot: view.slot, sheetId: view.sheet.id, state: view.state, summary: summariseSheet(view.people.filter((p) => p.hidden === null)) });
    } else {
      const slot = await loadSheetSlot(id);
      if (slot) days.push({ slot, sheetId: null, state: null, summary: null });
    }
  }
  const visible = (v: SheetView) => v.people.filter((p) => p.hidden === null);
  const { criteria, summary } = requirementResults(views.map((v) => ({ criteria: v.criteria, rows: visible(v) })));
  const people = views.flatMap((v) =>
    visible(v)
      .filter((p) => p.scoredAt)
      .map((p) => ({
        key: p.id,
        slotId: v.slot.id,
        slotCode: v.slot.code,
        date: v.slot.date,
        number: p.number,
        name: p.name,
        trade: p.trade,
        average: averageScore(v.criteria, p.scores),
        decision: p.decision,
        apply: applyState(p, p.bookingOutcome),
      })),
  );
  return { days, criteria, summary, people };
}

// ---------------------------------------------------------------------------------------------------------------------
// Employer Portal
// ---------------------------------------------------------------------------------------------------------------------

/** The requirement when it belongs to the member's organisation, else null. */
async function orgRequirement(ctx: OrgContext<"employer">, requirementId: string): Promise<{ id: string; code: string; title: string } | null> {
  if (!UUID.test(requirementId)) return null;
  const [row] = await db
    .select({ id: requirementRequests.id, code: requirementRequests.code, title: requirementRequests.title })
    .from(requirementRequests)
    .where(and(eq(requirementRequests.id, requirementId), eq(requirementRequests.organizationId, ctx.organization.id)))
    .limit(1);
  return row ?? null;
}

export type PortalSheetRow = { sheetId: string; slot: SheetSlot; expiresAt: Date | null; summary: SheetSummary };

/** The requirement's interview days whose score sheet is shared and open now (members with employer.interviews.manage). */
export async function listPortalSheets(ctx: OrgContext<"employer">, requirementId: string, now: Date = new Date()): Promise<PortalSheetRow[]> {
  if (!orgCan(ctx, PORTAL_PERMISSION) || !(await orgRequirement(ctx, requirementId))) return [];
  const sheets = await db
    .select({ id: interviewScoreSheets.id })
    .from(interviewScoreSheets)
    .innerJoin(bookingSlots, eq(bookingSlots.id, interviewScoreSheets.slotId))
    .where(and(eq(bookingSlots.requirementId, requirementId), eq(bookingSlots.kind, "interview"), eq(interviewScoreSheets.status, "shared")))
    .orderBy(asc(bookingSlots.date), asc(bookingSlots.startTime));
  const out: PortalSheetRow[] = [];
  for (const { id } of sheets) {
    const view = await loadSheetView({ sheetId: id }, { now });
    if (view?.state === "live") out.push({ sheetId: id, slot: view.slot, expiresAt: view.sheet.expiresAt, summary: summariseSheet(employerPeople(view)) });
  }
  return out;
}

/** A sheet for a portal member: the requirement is their organisation's and the sheet is shared and open now. */
export async function loadPortalSheet(ctx: OrgContext<"employer">, requirementId: string, sheetId: string, now: Date = new Date()): Promise<{ view: SheetView; requirement: { id: string; code: string; title: string } } | null> {
  if (!orgCan(ctx, PORTAL_PERMISSION) || !UUID.test(sheetId)) return null;
  const requirement = await orgRequirement(ctx, requirementId);
  if (!requirement) return null;
  const view = await loadSheetView({ sheetId }, { now });
  if (!view || view.slot.kind !== "interview" || view.slot.requirementId !== requirement.id || view.state !== "live") return null;
  return { view, requirement };
}

// ---------------------------------------------------------------------------------------------------------------------
// For the owner report and staff follow-ups (counts and codes only)
// ---------------------------------------------------------------------------------------------------------------------

export type ScoredCounts = { days: number; people: number; selected: number; hold: number; notSelected: number; applied: number };

/** Score sheets saved in [from, to): days with a save, people saved, their decisions, and decisions applied by staff. */
export async function countScoredBetween(from: Date, to: Date): Promise<ScoredCounts> {
  const [saved] = await db
    .select({
      days: sql<number>`count(distinct ${interviewScores.sheetId})::int`,
      people: count(),
      selected: sql<number>`count(*) filter (where ${interviewScores.decision} = 'selected')::int`,
      hold: sql<number>`count(*) filter (where ${interviewScores.decision} = 'waitlisted')::int`,
      notSelected: sql<number>`count(*) filter (where ${interviewScores.decision} = 'not_selected')::int`,
    })
    .from(interviewScores)
    .where(and(gte(interviewScores.scoredAt, from), lt(interviewScores.scoredAt, to)));
  const [applied] = await db
    .select({ value: count() })
    .from(interviewScores)
    .where(and(gte(interviewScores.appliedAt, from), lt(interviewScores.appliedAt, to)));
  return { days: saved?.days ?? 0, people: saved?.people ?? 0, selected: saved?.selected ?? 0, hold: saved?.hold ?? 0, notSelected: saved?.notSelected ?? 0, applied: applied?.value ?? 0 };
}

export type UnappliedDecision = { scoreId: string; slotId: string; slotCode: string; slotTitle: string; date: string; number: number; decision: SlotBookingOutcome; changed: boolean };

/**
 * Employer decisions on interview days of the last UNAPPLIED_DAYS days that staff have not applied (or that the
 * employer changed after they were applied), newest day first. No names: the number and the day's code.
 */
export async function listUnappliedDecisions(ctx: StaffContext, limit: number, now: Date = new Date()): Promise<UnappliedDecision[]> {
  staffOnly(ctx);
  const since = addDays(venueNow(now).date, -UNAPPLIED_DAYS);
  const rows = await db
    .select({
      scoreId: interviewScores.id,
      slotId: bookingSlots.id,
      slotCode: bookingSlots.code,
      slotTitle: bookingSlots.title,
      date: bookingSlots.date,
      number: interviewScores.number,
      decision: interviewScores.decision,
      appliedDecision: interviewScores.appliedDecision,
    })
    .from(interviewScores)
    .innerJoin(interviewScoreSheets, eq(interviewScoreSheets.id, interviewScores.sheetId))
    .innerJoin(bookingSlots, eq(bookingSlots.id, interviewScoreSheets.slotId))
    .innerJoin(slotBookings, eq(slotBookings.id, interviewScores.slotBookingId))
    .where(
      and(
        isNotNull(interviewScores.decision),
        gte(bookingSlots.date, since),
        ne(bookingSlots.status, "cancelled"),
        ne(slotBookings.status, "cancelled"),
        sql`${slotBookings.outcome} is distinct from ${interviewScores.decision}`,
        or(sql`${interviewScores.appliedDecision} is null`, ne(interviewScores.appliedDecision, sql`${interviewScores.decision}`)),
      ),
    )
    .orderBy(desc(bookingSlots.date), asc(interviewScores.number))
    .limit(Math.max(1, Math.min(limit, 200)));
  return rows.map((r) => ({ scoreId: r.scoreId, slotId: r.slotId, slotCode: r.slotCode, slotTitle: r.slotTitle, date: r.date, number: r.number, decision: r.decision!, changed: r.appliedDecision !== null }));
}
