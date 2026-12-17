import "server-only";

import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/db";
import { candidateProfiles, countries, cvSubmissions, cvTravelSteps, jobs, mobilisationRecords, organizations, placements, users } from "@/db/schema";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { TravelMedicalStatus, TravelTrackStep } from "@/db/schema/travel-steps";
import { ActionError } from "@/lib/actions";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { CV_TRAVEL_STATUSES, PRE_DEPARTURE_STATUSES } from "@/modules/travel-documents/rules";

import {
  blockOf,
  BOARD_LIMIT,
  clampStuckDays,
  currentStepOf,
  daysSince,
  doneSteps,
  isStuck,
  isTrackedCvStatus,
  placementBlockOf,
  placementStepOf,
  requirementKey,
  STUCK_DAYS_SETTING,
  suggestedCvMove,
  TRAVEL_STEP_DEFAULTS,
  TRAVEL_STEP_VALUES,
  TRAVEL_STEPS_PERMISSION,
  type BoardTrack,
  type SuggestedCvStatus,
  type TravelBlock,
  type TravelWorkStep,
} from "./rules";
import type { BoardFilters } from "./schemas";

/**
 * Medical and visa tracker reads. Staff reads check the permission again; the worker read takes CV ids that the
 * caller already scoped (getTravelOverview, by the verified phone) and returns no staff field.
 */

export async function stuckDaysSetting(): Promise<number> {
  return clampStuckDays(await getSetting(STUCK_DAYS_SETTING));
}

// ---------------------------------------------------------------------------------------------------------------------
// CV card (Command Centre CV page)
// ---------------------------------------------------------------------------------------------------------------------

export type CvTravelStepsRow = {
  medicalStatus: TravelMedicalStatus;
  medicalCentre: string | null;
  medicalAppointmentOn: string | null;
  medicalResultOn: string | null;
  visaStatus: (typeof cvTravelSteps.$inferSelect)["visaStatus"];
  visaAppliedOn: string | null;
  visaDecidedOn: string | null;
  /** Never the full number: a logged reveal fetches it. */
  visaNumberLast4: string | null;
  stampingStatus: (typeof cvTravelSteps.$inferSelect)["stampingStatus"];
  stampingSubmittedOn: string | null;
  stampedOn: string | null;
  emigrationStatus: (typeof cvTravelSteps.$inferSelect)["emigrationStatus"];
  emigrationReference: string | null;
  emigrationClearedOn: string | null;
  ticketStatus: (typeof cvTravelSteps.$inferSelect)["ticketStatus"];
  travelOn: string | null;
  flightDetails: string | null;
  notes: string | null;
};

export type CvTravelStepsCardData = {
  cv: { id: string; code: string; status: CvSubmissionStatus };
  /** Null until the first save (the form then shows the defaults). */
  row: (CvTravelStepsRow & { updatedAt: Date; updatedByName: string | null }) | null;
  step: TravelTrackStep;
  since: Date;
  daysOnStep: number;
  stuck: boolean;
  stuckDays: number;
  block: TravelBlock | null;
  suggestion: SuggestedCvStatus | null;
};

/** Staff with candidates.view (the CV page's guard). Null for a CV that is not found or before Selected without a row. */
export async function getCvTravelStepsCard(ctx: StaffContext, cvSubmissionId: string, now = new Date()): Promise<CvTravelStepsCardData | null> {
  if (!staffCan(ctx, "candidates.view")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const [found, stuckDays] = await Promise.all([
    db
      .select({
        cv: { id: cvSubmissions.id, code: cvSubmissions.code, status: cvSubmissions.status, statusChangedAt: cvSubmissions.statusChangedAt, createdAt: cvSubmissions.createdAt },
        steps: cvTravelSteps,
        updatedByName: users.displayName,
      })
      .from(cvSubmissions)
      .leftJoin(cvTravelSteps, eq(cvTravelSteps.cvSubmissionId, cvSubmissions.id))
      .leftJoin(users, eq(users.id, cvTravelSteps.updatedByUserId))
      .where(eq(cvSubmissions.id, cvSubmissionId))
      .limit(1),
    stuckDaysSetting(),
  ]);
  const hit = found[0];
  if (!hit || (!hit.steps && !isTrackedCvStatus(hit.cv.status))) return null;
  const s = hit.steps;
  const statuses = s ?? TRAVEL_STEP_DEFAULTS;
  const step = s ? s.currentStep : currentStepOf(statuses);
  const since = s ? s.stepChangedAt : (hit.cv.statusChangedAt ?? hit.cv.createdAt);
  return {
    cv: { id: hit.cv.id, code: hit.cv.code, status: hit.cv.status },
    row: s
      ? {
          medicalStatus: s.medicalStatus,
          medicalCentre: s.medicalCentre,
          medicalAppointmentOn: s.medicalAppointmentOn,
          medicalResultOn: s.medicalResultOn,
          visaStatus: s.visaStatus,
          visaAppliedOn: s.visaAppliedOn,
          visaDecidedOn: s.visaDecidedOn,
          visaNumberLast4: s.visaNumberLast4,
          stampingStatus: s.stampingStatus,
          stampingSubmittedOn: s.stampingSubmittedOn,
          stampedOn: s.stampedOn,
          emigrationStatus: s.emigrationStatus,
          emigrationReference: s.emigrationReference,
          emigrationClearedOn: s.emigrationClearedOn,
          ticketStatus: s.ticketStatus,
          travelOn: s.travelOn,
          flightDetails: s.flightDetails,
          notes: s.notes,
          updatedAt: s.updatedAt,
          updatedByName: hit.updatedByName,
        }
      : null,
    step,
    since,
    daysOnStep: daysSince(since, now),
    // Only while the CV is between Selected and Ticket (not after travel, on hold or not suitable), as on the board.
    stuck: (CV_TRAVEL_STATUSES as readonly CvSubmissionStatus[]).includes(hit.cv.status) && isStuck(step, since, now, stuckDays),
    stuckDays,
    block: blockOf(statuses),
    suggestion: s ? suggestedCvMove(hit.cv.status, s) : null,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Staff board
// ---------------------------------------------------------------------------------------------------------------------

export type BoardRow = {
  key: string;
  track: BoardTrack;
  /** Page where the row is edited: the CV page, or the mobilisation record for a placement. */
  href: string;
  name: string;
  code: string;
  trade: string;
  countryCode: string | null;
  countryName: string | null;
  step: TravelTrackStep;
  block: TravelBlock | null;
  /** When the current step started (CV rows), or the record's last change (placements). */
  since: Date;
  daysOnStep: number;
  stuck: boolean;
  medicalAppointmentOn: string | null;
  visaAppliedOn: string | null;
  visaDecidedOn: string | null;
  travelOn: string | null;
  updatedAt: Date | null;
  updatedByName: string | null;
  employerId: string | null;
  employerName: string | null;
  requirement: string | null;
  requirementTitle: string | null;
};

export type BoardOption = { value: string; label: string };

export type TravelBoard = {
  rows: BoardRow[];
  /** Rows before the filters, per step (for the step filter labels). */
  stepCounts: Record<TravelTrackStep, number>;
  stuckCount: number;
  employers: BoardOption[];
  requirements: BoardOption[];
  stuckDays: number;
  /** A track had more than BOARD_LIMIT open rows. */
  truncated: boolean;
  /** CV rows need candidates.view (the CV page's guard). */
  showsCvs: boolean;
};

function sortedOptions(map: Map<string, string>): BoardOption[] {
  return [...map].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Every CV at Selected to Ticket (with or without tracker steps) and every placement still being prepared (open
 * pre-departure mobilisations), filtered by employer, requirement, step and "stuck only". Stuck: the step has not
 * moved for medical_visa.stuck_days (CV rows), or the mobilisation record has not changed for as long (placements).
 */
export async function listTravelBoard(ctx: StaffContext, filters: BoardFilters, now = new Date()): Promise<TravelBoard> {
  if (!staffCan(ctx, TRAVEL_STEPS_PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const showsCvs = staffCan(ctx, "candidates.view");
  const [cvFound, placementFound, stuckDays] = await Promise.all([
    showsCvs
      ? db
          .select({
            id: cvSubmissions.id,
            code: cvSubmissions.code,
            name: cvSubmissions.name,
            trade: cvSubmissions.tradeLabel,
            cvStatusChangedAt: cvSubmissions.statusChangedAt,
            cvCreatedAt: cvSubmissions.createdAt,
            countryCode: cvSubmissions.preferredCountryCode,
            countryName: countries.name,
            employerId: cvSubmissions.placedOrganizationId,
            employerName: organizations.name,
            posterId: cvSubmissions.requirementEntryId,
            posterTitle: cvSubmissions.requirementTitle,
            steps: cvTravelSteps,
            updatedByName: users.displayName,
          })
          .from(cvSubmissions)
          .leftJoin(cvTravelSteps, eq(cvTravelSteps.cvSubmissionId, cvSubmissions.id))
          .leftJoin(users, eq(users.id, cvTravelSteps.updatedByUserId))
          .leftJoin(organizations, eq(organizations.id, cvSubmissions.placedOrganizationId))
          .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
          .where(inArray(cvSubmissions.status, [...CV_TRAVEL_STATUSES]))
          .orderBy(desc(cvSubmissions.statusChangedAt), asc(cvSubmissions.id))
          .limit(BOARD_LIMIT + 1)
      : Promise.resolve([]),
    db
      .select({
        id: mobilisationRecords.id,
        code: mobilisationRecords.code,
        status: mobilisationRecords.status,
        medicalStatus: mobilisationRecords.medicalStatus,
        visaStatus: mobilisationRecords.visaStatus,
        visaIssuedOn: mobilisationRecords.visaIssuedOn,
        emigrationClearanceStatus: mobilisationRecords.emigrationClearanceStatus,
        travelDate: mobilisationRecords.travelDate,
        updatedAt: mobilisationRecords.updatedAt,
        countryCode: mobilisationRecords.destinationCountryCode,
        countryName: countries.name,
        name: users.displayName,
        jobId: jobs.id,
        jobTitle: jobs.title,
        employerId: placements.organizationId,
        employerName: organizations.name,
      })
      .from(mobilisationRecords)
      .innerJoin(placements, eq(placements.id, mobilisationRecords.placementId))
      .innerJoin(jobs, eq(jobs.id, placements.jobId))
      .innerJoin(candidateProfiles, eq(candidateProfiles.id, placements.candidateId))
      .innerJoin(users, eq(users.id, candidateProfiles.userId))
      .leftJoin(organizations, eq(organizations.id, placements.organizationId))
      .leftJoin(countries, eq(countries.code, mobilisationRecords.destinationCountryCode))
      .where(and(inArray(mobilisationRecords.status, [...PRE_DEPARTURE_STATUSES]), isNull(candidateProfiles.deletedAt)))
      .orderBy(desc(mobilisationRecords.updatedAt), asc(mobilisationRecords.id))
      .limit(BOARD_LIMIT + 1),
    stuckDaysSetting(),
  ]);

  const cvRows: BoardRow[] = cvFound.slice(0, BOARD_LIMIT).map((r) => {
    const s = r.steps;
    const statuses = s ?? TRAVEL_STEP_DEFAULTS;
    const step = s ? s.currentStep : currentStepOf(statuses);
    const since = s ? s.stepChangedAt : (r.cvStatusChangedAt ?? r.cvCreatedAt);
    return {
      key: `cv:${r.id}`,
      track: "cv",
      href: `/admin/cv-submissions/${r.id}`,
      name: r.name,
      code: r.code,
      trade: r.trade,
      countryCode: r.countryCode,
      countryName: r.countryName,
      step,
      block: blockOf(statuses),
      since,
      daysOnStep: daysSince(since, now),
      stuck: isStuck(step, since, now, stuckDays),
      medicalAppointmentOn: s?.medicalAppointmentOn ?? null,
      visaAppliedOn: s?.visaAppliedOn ?? null,
      visaDecidedOn: s?.visaDecidedOn ?? null,
      travelOn: s?.travelOn ?? null,
      updatedAt: s?.updatedAt ?? null,
      updatedByName: r.updatedByName,
      employerId: r.employerId,
      employerName: r.employerName,
      requirement: r.posterId ? requirementKey("poster", r.posterId) : null,
      requirementTitle: r.posterTitle,
    };
  });
  const placementRows: BoardRow[] = placementFound.slice(0, BOARD_LIMIT).map((m) => {
    const step = placementStepOf(m);
    return {
      key: `placement:${m.id}`,
      track: "placement",
      href: `/admin/mobilisation/${m.id}`,
      name: m.name,
      code: m.code,
      trade: m.jobTitle,
      countryCode: m.countryCode,
      countryName: m.countryName,
      step,
      block: placementBlockOf(m),
      since: m.updatedAt,
      daysOnStep: daysSince(m.updatedAt, now),
      stuck: isStuck(step, m.updatedAt, now, stuckDays),
      medicalAppointmentOn: null,
      visaAppliedOn: null,
      visaDecidedOn: m.visaIssuedOn,
      travelOn: m.travelDate,
      updatedAt: m.updatedAt,
      updatedByName: null,
      employerId: m.employerId,
      employerName: m.employerName,
      requirement: requirementKey("job", m.jobId),
      requirementTitle: m.jobTitle,
    };
  });

  const all = [...cvRows, ...placementRows];
  const stepCounts = Object.fromEntries(TRAVEL_STEP_VALUES.map((s) => [s, 0])) as Record<TravelTrackStep, number>;
  const employers = new Map<string, string>();
  const requirements = new Map<string, string>();
  for (const row of all) {
    stepCounts[row.step] += 1;
    if (row.employerId && row.employerName) employers.set(row.employerId, row.employerName);
    if (row.requirement && row.requirementTitle) requirements.set(row.requirement, `${row.requirementTitle}${row.track === "placement" ? " (job)" : ""}`);
  }
  const rows = all
    .filter((r) => (!filters.employer || r.employerId === filters.employer) && (!filters.requirement || r.requirement === filters.requirement.toLowerCase()) && (!filters.step || r.step === filters.step) && (!filters.stuck || r.stuck))
    // Blocked first, then stuck, then the longest on their step.
    .sort((a, b) => Number(!!b.block) - Number(!!a.block) || Number(b.stuck) - Number(a.stuck) || a.since.getTime() - b.since.getTime());

  return {
    rows,
    stepCounts,
    stuckCount: all.filter((r) => r.stuck).length,
    employers: sortedOptions(employers),
    requirements: sortedOptions(requirements),
    stuckDays,
    truncated: cvFound.length > BOARD_LIMIT || placementFound.length > BOARD_LIMIT,
    showsCvs,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// People Portal (worker's own CVs)
// ---------------------------------------------------------------------------------------------------------------------

/** What the worker sees: the step and its dates. Never notes, centre notes, visa number, eMigrate reference or flight. */
export type WorkerTravelStep = {
  cvSubmissionId: string;
  step: TravelTrackStep;
  done: Record<TravelWorkStep, boolean>;
  block: TravelBlock | null;
  medicalStatus: TravelMedicalStatus;
  medicalCentre: string | null;
  medicalAppointmentOn: string | null;
  travelOn: string | null;
  updatedAt: Date;
};

/**
 * Tracker steps of the given CVs. The ids MUST come from a scoped read (getTravelOverview: the worker's own CVs by the
 * verified phone, Selected to Ticket); never pass ids from the client.
 */
export async function getWorkerTravelSteps(cvSubmissionIds: readonly string[]): Promise<Map<string, WorkerTravelStep>> {
  if (!cvSubmissionIds.length) return new Map();
  const found = await db
    .select({
      cvSubmissionId: cvTravelSteps.cvSubmissionId,
      currentStep: cvTravelSteps.currentStep,
      medicalStatus: cvTravelSteps.medicalStatus,
      medicalCentre: cvTravelSteps.medicalCentre,
      medicalAppointmentOn: cvTravelSteps.medicalAppointmentOn,
      visaStatus: cvTravelSteps.visaStatus,
      stampingStatus: cvTravelSteps.stampingStatus,
      emigrationStatus: cvTravelSteps.emigrationStatus,
      ticketStatus: cvTravelSteps.ticketStatus,
      travelOn: cvTravelSteps.travelOn,
      updatedAt: cvTravelSteps.updatedAt,
    })
    .from(cvTravelSteps)
    .where(inArray(cvTravelSteps.cvSubmissionId, [...cvSubmissionIds]));
  return new Map(
    found.map((r): [string, WorkerTravelStep] => [
      r.cvSubmissionId,
      {
        cvSubmissionId: r.cvSubmissionId,
        step: r.currentStep,
        done: doneSteps(r),
        block: blockOf(r),
        medicalStatus: r.medicalStatus,
        medicalCentre: r.medicalCentre,
        medicalAppointmentOn: r.medicalAppointmentOn,
        travelOn: r.travelOn,
        updatedAt: r.updatedAt,
      },
    ]),
  );
}
