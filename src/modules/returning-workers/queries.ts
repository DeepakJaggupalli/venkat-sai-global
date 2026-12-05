import "server-only";

import { and, asc, count, desc, eq, ilike, inArray, isNotNull, notExists, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { verifiedPhone } from "@/app/talent/_lib/dashboard-queries";
import { db } from "@/db";
import { candidateProfiles, countries, cvSubmissions, employerFeedback, organizations, skillAssessments, users, workerCheckins, workerReturns } from "@/db/schema";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { SkillAssessmentResult } from "@/db/schema/training";
import type { WorkerReturnOutcome, WorkerReturnSource, WorkerReturnStatus } from "@/db/schema/worker-returns";
import { env } from "@/lib/env";
import { maskPhone } from "@/lib/format";
import { ActionError } from "@/lib/actions";
import { escapeLike } from "@/modules/candidates/profile-rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import type { SessionUser } from "@/modules/identity/session";
import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";
import { addDays, todayInZone } from "@/modules/training/rules";

import {
  activeNewJourney,
  CLOSED_LIST_LIMIT,
  compareReturning,
  departedAt,
  latestDeparted,
  newerApplications,
  OPEN_LIST_LIMIT,
  redeploySuggestion,
  REMIND_DAYS_DEFAULT,
  remindDaysFrom,
  returningFlagFor,
  type PhoneCv,
  type ReturningFlag,
} from "./rules";
import type { ReturningFilters } from "./schemas";

/**
 * Returning workers: server-only reads. The People Portal reaches a placement only through the account's VERIFIED
 * phone number; staff reads need candidates.manage (the flags on matched CVs need candidates.view). The worker's
 * history is put together from our own records without new foreign keys: placements (CVs at Departed with the same
 * number), answered employer feedback, safety check-in answers and Venkat Sai assessments of a People Portal account
 * with that verified number (recruitment.assessments only).
 */

const PERMISSION = "candidates.manage" as const;
/** CVs looked at per phone number (a worker rarely has more than a handful). */
const CVS_PER_PHONE = 20;

function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/** Today in the office's time zone (dates on this page are calendar days). */
export function officeToday(now: Date = new Date()): string {
  return todayInZone(env().DEFAULT_TIMEZONE, now);
}

/** The setting as a usable number of days (0 = no reminders). */
export async function remindDaysBefore(): Promise<number> {
  return remindDaysFrom(await getSetting("returning_workers.remind_days_before").catch(() => REMIND_DAYS_DEFAULT));
}

// ---------------------------------------------------------------------------
// CVs of one phone number
// ---------------------------------------------------------------------------

export type PlacementCv = PhoneCv & {
  code: string;
  name: string;
  phone: string;
  trade: string;
  countryCode: string | null;
  countryName: string | null;
  employer: string | null;
};

const employer = alias(organizations, "worker_return_employer");

function cvColumns() {
  return {
    id: cvSubmissions.id,
    code: cvSubmissions.code,
    name: cvSubmissions.name,
    phone: cvSubmissions.phone,
    trade: cvSubmissions.tradeLabel,
    status: cvSubmissions.status,
    createdAt: cvSubmissions.createdAt,
    statusChangedAt: cvSubmissions.statusChangedAt,
    countryCode: cvSubmissions.preferredCountryCode,
    countryName: countries.name,
    employer: employer.name,
  };
}

/** Every CV with these numbers (latest activity first), grouped by number. */
async function cvsByPhone(phones: readonly string[]): Promise<Map<string, PlacementCv[]>> {
  // A blank number must never join unrelated people (the column is required, but stay safe).
  const unique = [...new Set(phones)].filter(Boolean);
  const out = new Map<string, PlacementCv[]>();
  if (!unique.length) return out;
  const rows = await db
    .select(cvColumns())
    .from(cvSubmissions)
    .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
    .leftJoin(employer, eq(employer.id, cvSubmissions.placedOrganizationId))
    .where(inArray(cvSubmissions.phone, unique))
    .orderBy(desc(sql`coalesce(${cvSubmissions.statusChangedAt}, ${cvSubmissions.createdAt})`), desc(cvSubmissions.id))
    .limit(unique.length * CVS_PER_PHONE);
  for (const r of rows) {
    const list = out.get(r.phone) ?? [];
    if (list.length < CVS_PER_PHONE) list.push(r);
    out.set(r.phone, list);
  }
  return out;
}

async function cvById(id: string): Promise<PlacementCv | null> {
  const [row] = await db
    .select(cvColumns())
    .from(cvSubmissions)
    .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
    .leftJoin(employer, eq(employer.id, cvSubmissions.placedOrganizationId))
    .where(eq(cvSubmissions.id, id))
    .limit(1);
  return row ?? null;
}

/** Every CV with one number, latest activity first. */
export async function cvsForPhone(phone: string): Promise<PlacementCv[]> {
  return (await cvsByPhone([phone])).get(phone) ?? [];
}

export type PlacementContext = {
  cv: PlacementCv;
  /** The latest Departed CV of the number (the only one a return may be recorded on). */
  latest: PlacementCv | null;
  /** Every CV of the number, latest activity first. */
  all: PlacementCv[];
};

/** A CV with the other CVs of its number (staff checks: latest placement, same-number redeploy link). */
export async function placementContext(cvSubmissionId: string): Promise<PlacementContext | null> {
  const cv = await cvById(cvSubmissionId);
  if (!cv) return null;
  const all = (await cvsByPhone([cv.phone])).get(cv.phone) ?? [cv];
  return { cv, latest: latestDeparted(all), all };
}

// ---------------------------------------------------------------------------
// People Portal
// ---------------------------------------------------------------------------

export type ReturnRow = typeof workerReturns.$inferSelect;

export type OwnPlacement = { cvSubmissionId: string; code: string; trade: string; countryCode: string | null; countryName: string | null; departedOn: string };

export type OwnReturnState =
  | { kind: "none" }
  /** The worker already applied again (a newer CV journey with the same number). */
  | { kind: "new_journey"; code: string; placement: OwnPlacement }
  | { kind: "linked"; placement: OwnPlacement; row: ReturnRow | null };

function ownPlacement(cv: PlacementCv): OwnPlacement {
  // No employer name: the worker page shows only what is safe if a phone is shared.
  return { cvSubmissionId: cv.id, code: cv.code, trade: cv.trade, countryCode: cv.countryCode, countryName: cv.countryName, departedOn: officeToday(departedAt(cv)) };
}

/**
 * The account's placement: the latest Departed CV with its VERIFIED phone number, and the return saved for it. Never
 * takes a CV id from the client. "none" without a verified number or a Departed CV.
 */
export async function getOwnReturnState(user: Pick<SessionUser, "phone" | "phoneVerifiedAt">): Promise<OwnReturnState> {
  const phone = verifiedPhone(user);
  if (!phone) return { kind: "none" };
  const all = await cvsForPhone(phone);
  const latest = latestDeparted(all);
  if (!latest) return { kind: "none" };
  const placement = ownPlacement(latest);
  const [row] = await db.select().from(workerReturns).where(eq(workerReturns.cvSubmissionId, latest.id)).limit(1);
  // A worker who applied again is in the normal process; an open return still shows until staff close it.
  const journey = activeNewJourney(all, latest);
  if (journey && (!row || row.status === "closed")) return { kind: "new_journey", code: journey.code, placement };
  return { kind: "linked", placement, row: row ?? null };
}

// ---------------------------------------------------------------------------
// Work history (staff)
// ---------------------------------------------------------------------------

export type HistoryFeedback = { cvCode: string; workQuality: number | null; conduct: number | null; wouldRehire: boolean | null; answeredAt: Date | null };
export type HistoryAssessment = {
  code: string;
  accountName: string;
  trade: string;
  process: string | null;
  position: string | null;
  standardReference: string | null;
  result: SkillAssessmentResult;
  completedAt: Date | null;
};

export type WorkHistory = {
  /** CVs at Departed with this number. */
  placements: number;
  /** Answered employer feedback on those placements, latest first. */
  feedback: HistoryFeedback[];
  /** Safety check-ins answered, and answers that said "not safe", "not paid on time" or "not treated well". */
  checkins: { answered: number; problems: number };
  /** Venkat Sai assessments of an account with this verified number; null without recruitment.assessments. */
  assessments: HistoryAssessment[] | null;
};

const EMPTY_HISTORY = (canAssess: boolean): WorkHistory => ({ placements: 0, feedback: [], checkins: { answered: 0, problems: 0 }, assessments: canAssess ? [] : null });

/** History per phone number from our own records. */
async function historyByPhone(ctx: StaffContext, phones: readonly string[], cvs: Map<string, PlacementCv[]>): Promise<Map<string, WorkHistory>> {
  const unique = [...new Set(phones)].filter(Boolean);
  const canAssess = staffCan(ctx, "recruitment.assessments");
  const out = new Map<string, WorkHistory>(unique.map((p) => [p, EMPTY_HISTORY(canAssess)]));
  if (!unique.length) return out;
  for (const [phone, list] of cvs) {
    const h = out.get(phone);
    if (h) h.placements = list.filter((cv) => cv.status === "departed").length;
  }

  const [feedback, checkins, assessments] = await Promise.all([
    db
      .select({
        phone: cvSubmissions.phone,
        cvCode: cvSubmissions.code,
        workQuality: employerFeedback.workQuality,
        conduct: employerFeedback.conduct,
        wouldRehire: employerFeedback.wouldRehire,
        answeredAt: employerFeedback.answeredAt,
      })
      .from(employerFeedback)
      .innerJoin(cvSubmissions, eq(cvSubmissions.id, employerFeedback.cvSubmissionId))
      .where(and(inArray(cvSubmissions.phone, unique), eq(employerFeedback.status, "answered")))
      .orderBy(desc(employerFeedback.answeredAt)),
    db
      .select({
        phone: cvSubmissions.phone,
        answered: sql<number>`count(*) filter (where ${workerCheckins.answeredAt} is not null)`.mapWith(Number),
        problems: sql<number>`count(*) filter (where ${workerCheckins.reachedSafely} = false or ${workerCheckins.paidOnTime} = false or ${workerCheckins.treatedWell} = false)`.mapWith(Number),
      })
      .from(workerCheckins)
      .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
      .where(inArray(cvSubmissions.phone, unique))
      .groupBy(cvSubmissions.phone),
    canAssess
      ? db
          .select({
            phone: users.phone,
            code: skillAssessments.code,
            accountName: users.displayName,
            trade: skillAssessments.trade,
            process: skillAssessments.process,
            position: skillAssessments.position,
            standardReference: skillAssessments.standardReference,
            result: skillAssessments.result,
            completedAt: skillAssessments.completedAt,
          })
          .from(skillAssessments)
          .innerJoin(candidateProfiles, eq(candidateProfiles.id, skillAssessments.candidateId))
          .innerJoin(users, eq(users.id, candidateProfiles.userId))
          // Same rule as the People Portal: a number links an account only once the account has verified it.
          .where(and(inArray(users.phone, unique), isNotNull(users.phoneVerifiedAt), eq(skillAssessments.status, "completed")))
          .orderBy(desc(skillAssessments.completedAt))
          .limit(unique.length * 10)
      : Promise.resolve([]),
  ]);
  for (const f of feedback) out.get(f.phone)?.feedback.push({ cvCode: f.cvCode, workQuality: f.workQuality, conduct: f.conduct, wouldRehire: f.wouldRehire, answeredAt: f.answeredAt });
  for (const c of checkins) {
    const h = out.get(c.phone);
    if (h) h.checkins = { answered: c.answered, problems: c.problems };
  }
  for (const { phone, ...a } of assessments) if (phone) out.get(phone)?.assessments?.push(a);
  return out;
}

/** History for CVs, keyed by CV id (staff with candidates.manage). */
export async function workHistoryForCvs(ctx: StaffContext, cvIds: readonly string[]): Promise<Map<string, WorkHistory>> {
  staffOnly(ctx);
  const ids = [...new Set(cvIds)];
  if (!ids.length) return new Map();
  const rows = await db.select({ id: cvSubmissions.id, phone: cvSubmissions.phone }).from(cvSubmissions).where(inArray(cvSubmissions.id, ids));
  const phones = rows.map((r) => r.phone);
  const history = await historyByPhone(ctx, phones, await cvsByPhone(phones));
  return new Map(rows.map((r) => [r.id, history.get(r.phone) ?? EMPTY_HISTORY(staffCan(ctx, "recruitment.assessments"))]));
}

// ---------------------------------------------------------------------------
// Staff list
// ---------------------------------------------------------------------------

export type ReturningListItem = {
  id: string;
  status: WorkerReturnStatus;
  source: WorkerReturnSource;
  cv: { id: string; code: string; name: string; trade: string; status: CvSubmissionStatus; phoneMasked: string; hasPhone: boolean };
  /** The placement the worker came back from. */
  placement: { countryName: string | null; employer: string | null; departedAt: Date };
  contractEndsOn: string | null;
  returnedOn: string | null;
  availableFrom: string | null;
  availableSince: Date | null;
  countryCodes: string[];
  wantedCountries: string[];
  trades: string[];
  workerNote: string | null;
  staffNote: string | null;
  remindedAt: Date | null;
  outcome: WorkerReturnOutcome | null;
  closedAt: Date | null;
  closedByName: string | null;
  newCv: { id: string; code: string } | null;
  updatedAt: Date;
  updatedByName: string | null;
  /** The later application with the same number to suggest (open rows; see redeploySuggestion): staff may close the row as redeployed. */
  newerApplication: { id: string; code: string; status: CvSubmissionStatus } | null;
  /** Later applications with the same number, newest first (the close dialog's choices). */
  newerApplications: { id: string; code: string; status: CvSubmissionStatus }[];
  /** The row's CV is the latest placement of the number: only then can staff change or reopen it. */
  isLatest: boolean;
  history: WorkHistory;
};

const updater = alias(users, "worker_return_updater");
const closer = alias(users, "worker_return_closer");
const newCv = alias(cvSubmissions, "worker_return_new_cv");

function tabWhere(tab: ReturningFilters["tab"]): SQL {
  if (tab === "available") return eq(workerReturns.status, "available");
  if (tab === "coming") return eq(workerReturns.status, "abroad");
  return eq(workerReturns.status, "closed");
}

function tabOrder(tab: ReturningFilters["tab"]): SQL[] {
  if (tab === "available") return [asc(workerReturns.availableFrom), desc(workerReturns.availableSince), desc(workerReturns.id)];
  if (tab === "coming") return [asc(workerReturns.contractEndsOn), desc(workerReturns.id)];
  return [desc(workerReturns.closedAt), desc(workerReturns.id)];
}

function searchWhere(q: string | undefined): SQL | undefined {
  const term = q?.trim();
  if (!term) return undefined;
  const like = `%${escapeLike(term)}%`;
  const digits = term.replace(/\D+/g, "");
  return or(
    ilike(cvSubmissions.name, like),
    ilike(cvSubmissions.code, like),
    ilike(cvSubmissions.tradeLabel, like),
    sql`array_to_string(${workerReturns.trades}, ' ') ilike ${like}`,
    digits.length >= 4 ? sql`regexp_replace(${cvSubmissions.phone}, '\\D', '', 'g') like ${`%${digits}%`}` : undefined,
  );
}

/**
 * One tab of the Returning workers list (candidates.manage): available (soonest start first), coming back (soonest
 * contract end first) or closed (latest first), with the worker's history. Phone numbers are masked; the full number
 * is only opened through the logged WhatsApp route.
 */
export async function listReturningWorkers(ctx: StaffContext, filters: ReturningFilters): Promise<ReturningListItem[]> {
  staffOnly(ctx);
  const where = and(
    tabWhere(filters.tab),
    searchWhere(filters.q),
    // No wanted countries means "any country", so those workers match every country.
    filters.country ? or(sql`${filters.country} = any(${workerReturns.countryCodes})`, sql`cardinality(${workerReturns.countryCodes}) = 0`) : undefined,
  );
  const rows = await db
    .select({
      r: workerReturns,
      cvCode: cvSubmissions.code,
      name: cvSubmissions.name,
      phone: cvSubmissions.phone,
      trade: cvSubmissions.tradeLabel,
      cvStatus: cvSubmissions.status,
      createdAt: cvSubmissions.createdAt,
      statusChangedAt: cvSubmissions.statusChangedAt,
      countryName: countries.name,
      employer: employer.name,
      updatedByName: updater.displayName,
      closedByName: closer.displayName,
      newCvCode: newCv.code,
    })
    .from(workerReturns)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerReturns.cvSubmissionId))
    .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
    .leftJoin(employer, eq(employer.id, cvSubmissions.placedOrganizationId))
    .leftJoin(updater, eq(updater.id, workerReturns.updatedByUserId))
    .leftJoin(closer, eq(closer.id, workerReturns.closedByUserId))
    .leftJoin(newCv, eq(newCv.id, workerReturns.newCvSubmissionId))
    .where(where)
    .orderBy(...tabOrder(filters.tab))
    .limit(filters.tab === "closed" ? CLOSED_LIST_LIMIT : OPEN_LIST_LIMIT);
  if (!rows.length) return [];

  const phones = rows.map((r) => r.phone);
  const byPhone = await cvsByPhone(phones);
  const [history, names] = await Promise.all([historyByPhone(ctx, phones, byPhone), countryNameMap(rows.flatMap((r) => r.r.countryCodes))]);
  const canAssess = staffCan(ctx, "recruitment.assessments");

  return rows.map(({ r, ...cv }) => {
    const placement: PhoneCv = { id: r.cvSubmissionId, status: cv.cvStatus, createdAt: cv.createdAt, statusChangedAt: cv.statusChangedAt };
    const sameNumber = byPhone.get(cv.phone) ?? [];
    const newer = newerApplications(sameNumber, placement).map((n) => ({ id: n.id, code: n.code, status: n.status }));
    return {
      id: r.id,
      status: r.status,
      source: r.source,
      cv: { id: r.cvSubmissionId, code: cv.cvCode, name: cv.name, trade: cv.trade, status: cv.cvStatus, phoneMasked: maskPhone(cv.phone), hasPhone: Boolean(cv.phone) },
      placement: { countryName: cv.countryName, employer: cv.employer, departedAt: departedAt(cv) },
      contractEndsOn: r.contractEndsOn,
      returnedOn: r.returnedOn,
      availableFrom: r.availableFrom,
      availableSince: r.availableSince,
      countryCodes: r.countryCodes,
      wantedCountries: r.countryCodes.map((code) => names.get(code) ?? code),
      trades: r.trades,
      workerNote: r.workerNote,
      staffNote: r.staffNote,
      remindedAt: r.remindedAt,
      outcome: r.outcome,
      closedAt: r.closedAt,
      closedByName: cv.closedByName,
      newCv: r.newCvSubmissionId && cv.newCvCode ? { id: r.newCvSubmissionId, code: cv.newCvCode } : null,
      updatedAt: r.updatedAt,
      updatedByName: cv.updatedByName,
      newerApplication: r.status === "closed" ? null : redeploySuggestion(newer),
      newerApplications: newer,
      isLatest: latestDeparted(sameNumber)?.id === r.cvSubmissionId,
      history: history.get(cv.phone) ?? EMPTY_HISTORY(canAssess),
    };
  });
}

async function countryNameMap(codes: readonly string[]): Promise<Map<string, string>> {
  const unique = [...new Set(codes)];
  if (!unique.length) return new Map();
  const rows = await db.select({ code: countries.code, name: countries.name }).from(countries).where(inArray(countries.code, unique));
  return new Map(rows.map((r) => [r.code, r.name]));
}

export type ReturningCounts = { available: number; coming: number; closed: number; endingSoon: number };

/** Tab counts, and contracts that end within the reminder window (45 days when reminders are off). */
export async function countReturningWorkers(ctx: StaffContext): Promise<ReturningCounts> {
  staffOnly(ctx);
  const days = (await remindDaysBefore()) || REMIND_DAYS_DEFAULT;
  const today = officeToday();
  const rows = await db.select({ status: workerReturns.status, n: count() }).from(workerReturns).groupBy(workerReturns.status);
  const [soon] = await db
    .select({ n: count() })
    .from(workerReturns)
    .where(and(eq(workerReturns.status, "abroad"), sql`${workerReturns.contractEndsOn} between ${today} and ${addDays(today, days)}`));
  const by = new Map(rows.map((r) => [r.status, r.n]));
  return { available: by.get("available") ?? 0, coming: by.get("abroad") ?? 0, closed: by.get("closed") ?? 0, endingSoon: soon?.n ?? 0 };
}

// ---------------------------------------------------------------------------
// CV page card
// ---------------------------------------------------------------------------

export type CvReturnCard =
  /** A Departed CV: record or manage the return (only the latest placement of the number may get a new row). */
  | {
      kind: "placement";
      cv: { id: string; code: string; trade: string; departedOn: string };
      row: ReturnRow | null;
      isLatest: boolean;
      latest: { id: string; code: string } | null;
      newerApplications: { id: string; code: string; status: CvSubmissionStatus }[];
    }
  /** Another CV whose number we placed before: "Worked with us before". */
  | {
      kind: "earlier";
      placements: { id: string; code: string; trade: string; countryName: string | null; employer: string | null; departedAt: Date }[];
      history: WorkHistory;
      open: { id: string; status: WorkerReturnStatus; cvCode: string } | null;
    };

/** Everything the CV page card needs; null when there is nothing to show (or the CV does not exist). */
export async function getCvReturnCard(ctx: StaffContext, cvSubmissionId: string): Promise<CvReturnCard | null> {
  staffOnly(ctx);
  const context = await placementContext(cvSubmissionId);
  if (!context) return null;
  const { cv, latest, all } = context;
  if (cv.status === "departed") {
    const [row] = await db.select().from(workerReturns).where(eq(workerReturns.cvSubmissionId, cv.id)).limit(1);
    return {
      kind: "placement",
      cv: { id: cv.id, code: cv.code, trade: cv.trade, departedOn: officeToday(departedAt(cv)) },
      row: row ?? null,
      isLatest: latest?.id === cv.id,
      latest: latest ? { id: latest.id, code: latest.code } : null,
      newerApplications: newerApplications(all, cv).map((n) => ({ id: n.id, code: n.code, status: n.status })),
    };
  }
  const earlier = all.filter((c) => c.status === "departed" && c.id !== cv.id);
  if (!earlier.length || !latest) return null;
  const [history, open] = await Promise.all([
    historyByPhone(ctx, [cv.phone], new Map([[cv.phone, all]])),
    db
      .select({ id: workerReturns.id, status: workerReturns.status, cvCode: cvSubmissions.code })
      .from(workerReturns)
      .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerReturns.cvSubmissionId))
      // Only the latest placement's return is current (the same rule as the matching badge).
      .where(and(eq(workerReturns.cvSubmissionId, latest.id), inArray(workerReturns.status, ["available", "abroad"])))
      .limit(1),
  ]);
  return {
    kind: "earlier",
    placements: earlier.map((c) => ({ id: c.id, code: c.code, trade: c.trade, countryName: c.countryName, employer: c.employer, departedAt: departedAt(c) })),
    history: history.get(cv.phone) ?? EMPTY_HISTORY(staffCan(ctx, "recruitment.assessments")),
    open: open[0] ?? null,
  };
}

// ---------------------------------------------------------------------------
// CV matching
// ---------------------------------------------------------------------------

/**
 * The badge per matched CV: an open return (available or abroad) of the LATEST placement with the same number
 * (candidates.view; flags carry only the state and dates). An open row left on an older placement is ignored: the
 * worker travelled again through us, so they are not back. Empty while the switch is off.
 */
export async function returningFlagsForCvs(ctx: StaffContext, cvIds: readonly string[]): Promise<Map<string, ReturningFlag>> {
  const ids = [...new Set(cvIds)];
  if (!ids.length || !staffCan(ctx, "candidates.view") || !(await featureOn("ops.returning_workers"))) return new Map();
  const placed = alias(cvSubmissions, "worker_return_placement");
  const later = alias(cvSubmissions, "worker_return_later_placement");
  // latestDeparted in SQL: no other Departed CV of the number travelled later (ties broken by id).
  const laterPlacement = db
    .select({ id: later.id })
    .from(later)
    .where(
      and(
        eq(later.phone, placed.phone),
        eq(later.status, "departed"),
        sql`(coalesce(${later.statusChangedAt}, ${later.createdAt}), ${later.id}) > (coalesce(${placed.statusChangedAt}, ${placed.createdAt}), ${placed.id})`,
      ),
    );
  const rows = await db
    .select({ cvId: cvSubmissions.id, id: workerReturns.id, status: workerReturns.status, availableFrom: workerReturns.availableFrom, contractEndsOn: workerReturns.contractEndsOn })
    .from(cvSubmissions)
    .innerJoin(placed, eq(placed.phone, cvSubmissions.phone))
    .innerJoin(workerReturns, eq(workerReturns.cvSubmissionId, placed.id))
    .where(and(inArray(cvSubmissions.id, ids), inArray(workerReturns.status, ["available", "abroad"]), notExists(laterPlacement)));
  const today = officeToday();
  const out = new Map<string, ReturningFlag>();
  for (const r of rows) {
    const flag = returningFlagFor(r, today);
    const current = out.get(r.cvId);
    if (flag && (!current || compareReturning(flag, current) < 0)) out.set(r.cvId, flag);
  }
  return out;
}

/**
 * Matched people with their returning flag, available returning workers first within the same score. The order is
 * otherwise unchanged (a stable sort on the scoring order), so nothing moves while the switch is off.
 */
export async function withReturningOrder<T extends { kind: "cv" | "profile"; id: string; score: number }>(
  ctx: StaffContext,
  items: readonly T[],
): Promise<{ items: (T & { returning: ReturningFlag | null })[]; availableCount: number }> {
  const flags = await returningFlagsForCvs(
    ctx,
    items.filter((m) => m.kind === "cv").map((m) => m.id),
  );
  const flagged = items.map((m) => ({ ...m, returning: m.kind === "cv" ? (flags.get(m.id) ?? null) : null }));
  flagged.sort((a, b) => b.score - a.score || compareReturning(a.returning, b.returning));
  const available = new Set(flagged.flatMap((m) => (m.returning?.status === "available" ? [m.returning.returnId] : [])));
  return { items: flagged, availableCount: available.size };
}
