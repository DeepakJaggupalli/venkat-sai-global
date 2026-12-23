import "server-only";

import { and, asc, between, desc, eq, inArray, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import {
  candidateProfiles,
  countries,
  cvSubmissions,
  cvTravelSteps,
  emergencyCases,
  emergencyCaseUpdates,
  helpRequests,
  mobilisationRecords,
  organizations,
  placements,
  users,
  workerWelfare,
} from "@/db/schema";
import type { EmigrationCheckStatus } from "@/db/schema/candidates";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { EmigrationClearanceStatus, MobilisationStatus } from "@/db/schema/recruitment";
import type { EmergencyCaseStatus, PdotStatus, WorkerInsuranceScheme } from "@/db/schema/worker-welfare";
import { ActionError } from "@/lib/actions";
import { env } from "@/lib/env";
import { logDataAccess } from "@/modules/audit";
import { helpContactsFor, type HelpContacts } from "@/modules/help-requests/help-lines";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { todayInZone } from "@/modules/training/rules";

import { checklistProgress } from "./checklists";
import {
  addDaysIso,
  caseDataCategory,
  clampSetting,
  EMERGENCY_PERMISSION,
  ENDED_LOOKBACK_DAYS,
  isWelfareCvStatus,
  LIST_LIMIT,
  maskPolicyNumber,
  POLICY_EXPECTED_CV_STATUSES,
  POLICY_EXPECTED_MOBILISATION_STATUSES,
  STALE_HOURS,
  STALE_HOURS_SETTING,
  WARNING_DAYS,
  WARNING_DAYS_SETTING,
  WELFARE_CV_STATUSES,
  WELFARE_PERMISSION,
} from "./rules";
import type { WelfareView } from "./schemas";

/**
 * Read model of worker insurance, PDOT and emergency cases. Staff reads re-check the permission (welfare:
 * recruitment.mobilisation, CVs also candidates.view; emergencies: candidates.manage) and every case read is written to
 * the data access log. The worker read (getWorkerWelfare) takes ids that MUST come from getTravelOverview (already
 * scoped to the signed-in worker) and never returns notes or the full policy number.
 */

type WelfareRow = typeof workerWelfare.$inferSelect;

function assertCan(ctx: StaffContext, permission: "recruitment.mobilisation" | "candidates.manage" | "candidates.view"): void {
  if (!staffCan(ctx, permission)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/** Today in the business time zone (YYYY-MM-DD). */
export function businessToday(now: Date = new Date()): string {
  return todayInZone(env().DEFAULT_TIMEZONE, now);
}

/** Settings, Worker welfare: remind this many days before a policy ends (1 to 120; 30 by default). */
export async function welfareWarningDays(): Promise<number> {
  return clampSetting(await getSetting(WARNING_DAYS_SETTING).catch(() => WARNING_DAYS.default), WARNING_DAYS);
}

/** Settings, Worker welfare: an open case with no update for this many hours is stale (2 to 168; 24 by default). */
export async function emergencyStaleHours(): Promise<number> {
  return clampSetting(await getSetting(STALE_HOURS_SETTING).catch(() => STALE_HOURS.default), STALE_HOURS);
}

// ---------------------------------------------------------------------------------------------------------------------
// Staff cards
// ---------------------------------------------------------------------------------------------------------------------

export type WelfareCardRow = WelfareRow & { updatedByName: string | null };

async function welfareRow(where: SQL): Promise<WelfareCardRow | null> {
  const [row] = await db
    .select({ w: workerWelfare, updatedByName: users.displayName })
    .from(workerWelfare)
    .leftJoin(users, eq(users.id, workerWelfare.updatedByUserId))
    .where(where)
    .limit(1);
  return row ? { ...row.w, updatedByName: row.updatedByName } : null;
}

export type CvWelfareCardData = {
  cv: { id: string; code: string; name: string; status: CvSubmissionStatus };
  row: WelfareCardRow | null;
  /** The medical and visa tracker's emigration step, when saved (ECR passports need clearance). */
  emigrationStatus: EmigrationClearanceStatus | null;
  today: string;
  warningDays: number;
};

/** The CV card (recruitment.mobilisation + candidates.view): null for a missing CV, or before Selected without a row. */
export async function getCvWelfareCard(ctx: StaffContext, cvSubmissionId: string): Promise<CvWelfareCardData | null> {
  assertCan(ctx, WELFARE_PERMISSION);
  assertCan(ctx, "candidates.view");
  const [cv] = await db
    .select({ id: cvSubmissions.id, code: cvSubmissions.code, name: cvSubmissions.name, status: cvSubmissions.status, emigrationStatus: cvTravelSteps.emigrationStatus })
    .from(cvSubmissions)
    .leftJoin(cvTravelSteps, eq(cvTravelSteps.cvSubmissionId, cvSubmissions.id))
    .where(eq(cvSubmissions.id, cvSubmissionId))
    .limit(1);
  if (!cv) return null;
  const [row, warningDays] = await Promise.all([welfareRow(eq(workerWelfare.cvSubmissionId, cv.id)), welfareWarningDays()]);
  if (!row && !isWelfareCvStatus(cv.status)) return null;
  return { cv: { id: cv.id, code: cv.code, name: cv.name, status: cv.status }, row, emigrationStatus: cv.emigrationStatus ?? null, today: businessToday(), warningDays };
}

export type MobilisationWelfareCardData = {
  mobilisation: { id: string; code: string; status: MobilisationStatus; pdosCompleted: boolean; pdosCompletedOn: string | null };
  /** As recorded on the candidate profile. */
  emigrationCheck: EmigrationCheckStatus | null;
  row: WelfareCardRow | null;
  today: string;
  warningDays: number;
};

export async function getMobilisationWelfareCard(ctx: StaffContext, mobilisationId: string): Promise<MobilisationWelfareCardData | null> {
  assertCan(ctx, WELFARE_PERMISSION);
  const [m] = await db
    .select({
      id: mobilisationRecords.id,
      code: mobilisationRecords.code,
      status: mobilisationRecords.status,
      pdosCompleted: mobilisationRecords.pdosCompleted,
      pdosCompletedOn: mobilisationRecords.pdosCompletedOn,
      emigrationCheck: candidateProfiles.emigrationCheckStatus,
    })
    .from(mobilisationRecords)
    .innerJoin(placements, eq(placements.id, mobilisationRecords.placementId))
    .leftJoin(candidateProfiles, eq(candidateProfiles.id, placements.candidateId))
    .where(eq(mobilisationRecords.id, mobilisationId))
    .limit(1);
  if (!m) return null;
  const [row, warningDays] = await Promise.all([welfareRow(eq(workerWelfare.mobilisationId, m.id)), welfareWarningDays()]);
  const { emigrationCheck, ...mobilisation } = m;
  return { mobilisation, emigrationCheck: emigrationCheck ?? null, row, today: businessToday(), warningDays };
}

// ---------------------------------------------------------------------------------------------------------------------
// Worker card (People Portal)
// ---------------------------------------------------------------------------------------------------------------------

export type WorkerWelfareItem = {
  /** CV or mobilisation code the card is about. */
  code: string;
  scheme: WorkerInsuranceScheme | null;
  /** "•••• 1234" (never the full number). */
  policyNumberMasked: string | null;
  insurerName: string | null;
  insurerHelpline: string | null;
  policyStartsOn: string | null;
  policyEndsOn: string | null;
  /** CV track: from the welfare row; placements: PDOT completed on the mobilisation record (shown as attended). */
  pdot: { status: PdotStatus | null; on: string | null; centre: string | null } | null;
};

/**
 * The worker's own policies and PDOT. `cvs` and `mobilisations` MUST come from getTravelOverview (scoped to the
 * signed-in worker). Journeys with nothing for the worker to see are left out.
 */
export async function getWorkerWelfare(input: { cvs: readonly { id: string; code: string }[]; mobilisations: readonly { id: string; code: string }[] }): Promise<WorkerWelfareItem[]> {
  const cvIds = input.cvs.map((c) => c.id);
  const mobIds = input.mobilisations.map((m) => m.id);
  if (!cvIds.length && !mobIds.length) return [];
  const conditions: SQL[] = [];
  if (cvIds.length) conditions.push(inArray(workerWelfare.cvSubmissionId, cvIds));
  if (mobIds.length) conditions.push(inArray(workerWelfare.mobilisationId, mobIds));
  const [rows, pdos] = await Promise.all([
    db
      .select()
      .from(workerWelfare)
      .where(or(...conditions)),
    mobIds.length
      ? db.select({ id: mobilisationRecords.id, completed: mobilisationRecords.pdosCompleted, on: mobilisationRecords.pdosCompletedOn }).from(mobilisationRecords).where(inArray(mobilisationRecords.id, mobIds))
      : Promise.resolve([] as { id: string; completed: boolean; on: string | null }[]),
  ]);
  const byKey = new Map(rows.map((r) => [r.cvSubmissionId ?? r.mobilisationId ?? "", r]));
  const pdosOf = new Map(pdos.map((p) => [p.id, p]));
  const journeys = [...input.cvs.map((c) => ({ ...c, track: "cv" as const })), ...input.mobilisations.map((m) => ({ ...m, track: "placement" as const }))];
  const items: WorkerWelfareItem[] = [];
  for (const j of journeys) {
    const r = byKey.get(j.id);
    const placementPdos = j.track === "placement" ? pdosOf.get(j.id) : undefined;
    let pdot: WorkerWelfareItem["pdot"] = null;
    if (j.track === "cv" && r && (r.pdotStatus || r.pdotOn)) pdot = { status: r.pdotStatus, on: r.pdotOn, centre: r.pdotCentre };
    if (placementPdos?.completed) pdot = { status: "attended", on: placementPdos.on, centre: null };
    const hasPolicy = Boolean(r && (r.policyNumber || r.insurerName || r.insurerHelpline || r.policyEndsOn));
    if (!hasPolicy && !pdot) continue;
    items.push({
      code: j.code,
      scheme: r?.insuranceScheme ?? null,
      policyNumberMasked: maskPolicyNumber(r?.policyNumber ?? null),
      insurerName: r?.insurerName ?? null,
      insurerHelpline: r?.insurerHelpline ?? null,
      policyStartsOn: r?.policyStartsOn ?? null,
      policyEndsOn: r?.policyEndsOn ?? null,
      pdot,
    });
  }
  return items;
}

// ---------------------------------------------------------------------------------------------------------------------
// The welfare list (/admin/welfare)
// ---------------------------------------------------------------------------------------------------------------------

export type WelfareListItem = {
  track: "cv" | "placement";
  /** CV id or mobilisation id. */
  id: string;
  code: string;
  name: string;
  countryName: string | null;
  stage: string;
  scheme: WorkerInsuranceScheme | null;
  insurerName: string | null;
  policyEndsOn: string | null;
  pdotStatus: PdotStatus | null;
  pdotOn: string | null;
  href: string;
};

const placementUser = alias(users, "placement_user");

function cvItem(r: { id: string; code: string; name: string; countryName: string | null; status: CvSubmissionStatus; w: WelfareRow | null }): WelfareListItem {
  return {
    track: "cv",
    id: r.id,
    code: r.code,
    name: r.name,
    countryName: r.countryName,
    stage: r.status,
    scheme: r.w?.insuranceScheme ?? null,
    insurerName: r.w?.insurerName ?? null,
    policyEndsOn: r.w?.policyEndsOn ?? null,
    pdotStatus: r.w?.pdotStatus ?? null,
    pdotOn: r.w?.pdotOn ?? null,
    href: `/admin/cv-submissions/${r.id}`,
  };
}

function placementItem(r: { id: string; code: string; name: string; countryName: string | null; status: MobilisationStatus; w: WelfareRow | null }): WelfareListItem {
  return {
    track: "placement",
    id: r.id,
    code: r.code,
    name: r.name,
    countryName: r.countryName,
    stage: r.status,
    scheme: r.w?.insuranceScheme ?? null,
    insurerName: r.w?.insurerName ?? null,
    policyEndsOn: r.w?.policyEndsOn ?? null,
    pdotStatus: null,
    pdotOn: null,
    href: `/admin/mobilisation/${r.id}`,
  };
}

async function cvRows(where: SQL, order: SQL[]) {
  const rows = await db
    .select({ id: cvSubmissions.id, code: cvSubmissions.code, name: cvSubmissions.name, countryName: countries.name, status: cvSubmissions.status, w: workerWelfare })
    .from(cvSubmissions)
    .leftJoin(workerWelfare, eq(workerWelfare.cvSubmissionId, cvSubmissions.id))
    .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
    .where(where)
    .orderBy(...order)
    .limit(LIST_LIMIT);
  return rows.map(cvItem);
}

async function placementRows(where: SQL, order: SQL[]) {
  const rows = await db
    .select({ id: mobilisationRecords.id, code: mobilisationRecords.code, name: placementUser.displayName, countryName: countries.name, status: mobilisationRecords.status, w: workerWelfare })
    .from(mobilisationRecords)
    .innerJoin(placements, eq(placements.id, mobilisationRecords.placementId))
    .innerJoin(candidateProfiles, eq(candidateProfiles.id, placements.candidateId))
    .innerJoin(placementUser, eq(placementUser.id, candidateProfiles.userId))
    .leftJoin(workerWelfare, eq(workerWelfare.mobilisationId, mobilisationRecords.id))
    .leftJoin(countries, eq(countries.code, mobilisationRecords.destinationCountryCode))
    .where(where)
    .orderBy(...order)
    .limit(LIST_LIMIT);
  return rows.map(placementItem);
}

/** Mobilisation stages where PDOT is still useful (before departure, not stopped). */
const PDOT_OPEN_MOBILISATION_STATUSES = ["not_started", "documents_pending", "medical", "visa_processing", "emigration_clearance", "travel_booked"] as const satisfies readonly MobilisationStatus[];

/**
 * One tab of /admin/welfare (recruitment.mobilisation; CV rows also need candidates.view):
 *  - ending: policies ending within the warning days or ended in the last 30 days, soonest first;
 *  - missing: CVs at Ticket or Departed and placements from emigration clearance to arrival with no policy number;
 *  - pdot: CVs at Selected to Ticket whose PDOT is not attended or marked not needed, and placements before departure
 *    with PDOT not completed (read here; saved on the mobilisation page).
 */
export async function listWelfare(ctx: StaffContext, view: WelfareView, today: string, warningDays: number): Promise<WelfareListItem[]> {
  assertCan(ctx, WELFARE_PERMISSION);
  const withCvs = staffCan(ctx, "candidates.view");
  const none = Promise.resolve([] as WelfareListItem[]);
  let cvs: Promise<WelfareListItem[]> = none;
  let mobs: Promise<WelfareListItem[]>;
  if (view === "ending") {
    const window = between(workerWelfare.policyEndsOn, addDaysIso(today, -ENDED_LOOKBACK_DAYS), addDaysIso(today, warningDays));
    if (withCvs) cvs = cvRows(window, [asc(workerWelfare.policyEndsOn)]);
    mobs = placementRows(window, [asc(workerWelfare.policyEndsOn)]);
  } else if (view === "missing") {
    const noPolicy = or(isNull(workerWelfare.id), isNull(workerWelfare.policyNumber))!;
    if (withCvs) cvs = cvRows(and(inArray(cvSubmissions.status, [...POLICY_EXPECTED_CV_STATUSES]), noPolicy)!, [desc(sql`coalesce(${cvSubmissions.statusChangedAt}, ${cvSubmissions.createdAt})`)]);
    mobs = placementRows(and(inArray(mobilisationRecords.status, [...POLICY_EXPECTED_MOBILISATION_STATUSES]), noPolicy)!, [asc(sql`coalesce(${mobilisationRecords.travelDate}, '9999-12-31')`)]);
  } else {
    const pdotOpen = or(isNull(workerWelfare.pdotStatus), notInArray(workerWelfare.pdotStatus, ["attended", "not_needed"]))!;
    const travelling = WELFARE_CV_STATUSES.filter((s) => s !== "departed");
    if (withCvs) cvs = cvRows(and(inArray(cvSubmissions.status, travelling), pdotOpen)!, [asc(sql`coalesce(${workerWelfare.pdotOn}, '9999-12-31')`), desc(cvSubmissions.createdAt)]);
    mobs = placementRows(and(inArray(mobilisationRecords.status, [...PDOT_OPEN_MOBILISATION_STATUSES]), eq(mobilisationRecords.pdosCompleted, false))!, [asc(sql`coalesce(${mobilisationRecords.travelDate}, '9999-12-31')`)]);
  }
  const [a, b] = await Promise.all([cvs, mobs]);
  const all = [...a, ...b];
  if (view === "ending") all.sort((x, y) => (x.policyEndsOn ?? "").localeCompare(y.policyEndsOn ?? ""));
  return all;
}

// ---------------------------------------------------------------------------------------------------------------------
// Emergency cases
// ---------------------------------------------------------------------------------------------------------------------

const owner = alias(users, "case_owner");

export type EmergencyCaseListItem = {
  id: string;
  code: string;
  kind: (typeof emergencyCases.$inferSelect)["kind"];
  status: EmergencyCaseStatus;
  personName: string;
  countryName: string | null;
  ownerName: string | null;
  lastUpdateAt: Date;
  createdAt: Date;
  closedAt: Date | null;
  progress: { done: number; total: number };
};

/** Cases of one status (candidates.manage): open and in progress by the oldest update first, closed newest first. */
export async function listEmergencyCases(ctx: StaffContext, status: EmergencyCaseStatus): Promise<EmergencyCaseListItem[]> {
  assertCan(ctx, EMERGENCY_PERMISSION);
  const rows = await db
    .select({
      id: emergencyCases.id,
      code: emergencyCases.code,
      kind: emergencyCases.kind,
      status: emergencyCases.status,
      personName: emergencyCases.personName,
      countryName: countries.name,
      ownerName: owner.displayName,
      checklist: emergencyCases.checklist,
      lastUpdateAt: emergencyCases.lastUpdateAt,
      createdAt: emergencyCases.createdAt,
      closedAt: emergencyCases.closedAt,
    })
    .from(emergencyCases)
    .leftJoin(countries, eq(countries.code, emergencyCases.countryCode))
    .leftJoin(owner, eq(owner.id, emergencyCases.ownerUserId))
    .where(eq(emergencyCases.status, status))
    .orderBy(status === "closed" ? desc(emergencyCases.closedAt) : asc(emergencyCases.lastUpdateAt))
    .limit(LIST_LIMIT);
  return rows.map(({ checklist, ...r }) => ({ ...r, progress: checklistProgress(r.kind, checklist) }));
}

export async function countEmergencyCases(ctx: StaffContext): Promise<Record<EmergencyCaseStatus, number>> {
  assertCan(ctx, EMERGENCY_PERMISSION);
  const rows = await db.select({ status: emergencyCases.status, n: sql<number>`count(*)::int` }).from(emergencyCases).groupBy(emergencyCases.status);
  const counts: Record<EmergencyCaseStatus, number> = { open: 0, in_progress: 0, closed: 0 };
  for (const r of rows) counts[r.status] = r.n;
  return counts;
}

export type EmergencyCaseUpdateItem = {
  id: string;
  kind: (typeof emergencyCaseUpdates.$inferSelect)["kind"];
  stepKey: string | null;
  body: string | null;
  authorName: string | null;
  createdAt: Date;
};

export type EmergencyCaseDetail = {
  case: typeof emergencyCases.$inferSelect;
  countryName: string | null;
  ownerName: string | null;
  cv: { id: string; code: string } | null;
  mobilisation: { id: string; code: string } | null;
  helpRequest: { id: string; code: string } | null;
  /** The insurer and helpline from the worker's policy (CV or placement), as typed by staff. */
  insurer: { name: string | null; helpline: string | null; policyEndsOn: string | null } | null;
  contacts: HelpContacts;
  updates: EmergencyCaseUpdateItem[];
  /** Names of the staff who ticked checklist steps, by user id. */
  stepPeople: Record<string, string>;
};

/** One case with its links, official contacts and timeline (candidates.manage). The read is logged. */
export async function getEmergencyCase(ctx: StaffContext, id: string): Promise<EmergencyCaseDetail | null> {
  assertCan(ctx, EMERGENCY_PERMISSION);
  const [row] = await db
    .select({ c: emergencyCases, countryName: countries.name, ownerName: owner.displayName, cvCode: cvSubmissions.code, helpCode: helpRequests.code, mobilisationId: mobilisationRecords.id, mobilisationCode: mobilisationRecords.code })
    .from(emergencyCases)
    .leftJoin(countries, eq(countries.code, emergencyCases.countryCode))
    .leftJoin(owner, eq(owner.id, emergencyCases.ownerUserId))
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, emergencyCases.cvSubmissionId))
    .leftJoin(helpRequests, eq(helpRequests.id, emergencyCases.helpRequestId))
    .leftJoin(mobilisationRecords, eq(mobilisationRecords.placementId, emergencyCases.placementId))
    .where(eq(emergencyCases.id, id))
    .limit(1);
  if (!row) return null;
  const c = row.c;
  const policyWhere = c.cvSubmissionId ? eq(workerWelfare.cvSubmissionId, c.cvSubmissionId) : row.mobilisationId ? eq(workerWelfare.mobilisationId, row.mobilisationId) : null;
  const tickedBy = [...new Set(Object.values(c.checklist).flatMap((s) => (s.byUserId ? [s.byUserId] : [])))];
  const [policy, updates, people] = await Promise.all([
    policyWhere ? db.select({ name: workerWelfare.insurerName, helpline: workerWelfare.insurerHelpline, policyEndsOn: workerWelfare.policyEndsOn }).from(workerWelfare).where(policyWhere).limit(1) : Promise.resolve([]),
    db
      .select({ id: emergencyCaseUpdates.id, kind: emergencyCaseUpdates.kind, stepKey: emergencyCaseUpdates.stepKey, body: emergencyCaseUpdates.body, authorName: users.displayName, createdAt: emergencyCaseUpdates.createdAt })
      .from(emergencyCaseUpdates)
      .leftJoin(users, eq(users.id, emergencyCaseUpdates.createdByUserId))
      .where(eq(emergencyCaseUpdates.caseId, c.id))
      .orderBy(desc(emergencyCaseUpdates.createdAt), desc(emergencyCaseUpdates.id))
      .limit(300),
    tickedBy.length ? db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, tickedBy)) : Promise.resolve([] as { id: string; name: string }[]),
  ]);
  await logDataAccess({
    actorUserId: ctx.user.id,
    subjectType: "emergency_case",
    subjectId: c.id,
    dataCategory: caseDataCategory(c.kind),
    accessType: "view",
    reason: "Emergency case opened in the Command Centre",
  });
  const p = policy[0];
  return {
    case: c,
    countryName: row.countryName,
    ownerName: row.ownerName,
    cv: c.cvSubmissionId && row.cvCode ? { id: c.cvSubmissionId, code: row.cvCode } : null,
    mobilisation: row.mobilisationId && row.mobilisationCode ? { id: row.mobilisationId, code: row.mobilisationCode } : null,
    helpRequest: c.helpRequestId && row.helpCode ? { id: c.helpRequestId, code: row.helpCode } : null,
    insurer: p && (p.name || p.helpline) ? p : null,
    contacts: helpContactsFor(c.countryCode),
    updates,
    stepPeople: Object.fromEntries(people.map((u) => [u.id, u.name])),
  };
}

export type HelpRequestCasePrefill = {
  helpRequest: { id: string; code: string };
  personName: string | null;
  countryCode: string | null;
  employerName: string | null;
  cvCode: string | null;
};

/** What a case opened from this help request starts with (candidates.manage). Null when the request does not exist. */
export async function getHelpRequestCasePrefill(ctx: StaffContext, helpRequestId: string): Promise<HelpRequestCasePrefill | null> {
  assertCan(ctx, EMERGENCY_PERMISSION);
  const requester = alias(users, "requester");
  const [row] = await db
    .select({ id: helpRequests.id, code: helpRequests.code, countryCode: helpRequests.countryCode, cvName: cvSubmissions.name, cvCode: cvSubmissions.code, cvCountry: cvSubmissions.preferredCountryCode, requesterName: requester.displayName, employerName: organizations.name })
    .from(helpRequests)
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, helpRequests.cvSubmissionId))
    .leftJoin(requester, eq(requester.id, helpRequests.requesterUserId))
    .leftJoin(organizations, eq(organizations.id, cvSubmissions.placedOrganizationId))
    .where(eq(helpRequests.id, helpRequestId))
    .limit(1);
  if (!row) return null;
  return {
    helpRequest: { id: row.id, code: row.code },
    personName: row.cvName ?? row.requesterName ?? null,
    countryCode: row.countryCode ?? row.cvCountry ?? null,
    employerName: row.employerName ?? null,
    cvCode: row.cvCode ?? null,
  };
}

/** Cases already opened from a help request (newest first). */
export async function casesForHelpRequest(ctx: StaffContext, helpRequestId: string): Promise<{ id: string; code: string; status: EmergencyCaseStatus }[]> {
  assertCan(ctx, EMERGENCY_PERMISSION);
  return db
    .select({ id: emergencyCases.id, code: emergencyCases.code, status: emergencyCases.status })
    .from(emergencyCases)
    .where(eq(emergencyCases.helpRequestId, helpRequestId))
    .orderBy(desc(emergencyCases.createdAt))
    .limit(10);
}
