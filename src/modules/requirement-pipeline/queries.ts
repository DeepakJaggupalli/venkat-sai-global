import "server-only";

import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  applications,
  applicationStageHistory,
  bookingSlots,
  candidateProfiles,
  cvSubmissions,
  cvSubmissionStageEvents,
  cvTravelSteps,
  employerShortlistItems,
  employerShortlists,
  jobs,
  mobilisationRecords,
  placements,
  requirementRequests,
  slotBookings,
  users,
  workflowStages,
} from "@/db/schema";
import type { SlotBookingOutcome, SlotBookingStatus } from "@/db/schema/bookings";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { WorkflowStageCategory } from "@/db/schema/recruitment";
import type { TravelTrackStep } from "@/db/schema/travel-steps";
import { ActionError } from "@/lib/actions";
import { packRowName, packSource } from "@/modules/bookings/pack";
import { listBookingPackLinks, type BookingPackLink } from "@/modules/bookings/queries";
import { BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { CV_SUBMISSION_STATUS_LABELS } from "@/modules/operations/cv-submission-schemas";
import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";
import { CV_TRAVEL_STATUSES } from "@/modules/travel-documents/rules";
import { stuckDaysSetting } from "@/modules/travel-steps/queries";
import { blockOf, currentStepOf, daysSince, isStuck, MEDICAL_VISA_FEATURE, placementBlockOf, placementStepOf, TRAVEL_STEP_DEFAULTS, type TravelBlock } from "@/modules/travel-steps/rules";

import type { PipelineFilters } from "./schemas";
import {
  applicationNextMove,
  applicationStage,
  bookingStage,
  clampMaxCards,
  cvNextMove,
  cvStatusStage,
  furthestStage,
  isClosedApplicationCategory,
  isClosedCvStatus,
  MAX_CARDS_SETTING,
  PIPELINE_STAGES,
  PIPELINE_VIEW_PERMISSIONS,
  placementStage,
  stageRank,
  type PipelineCardKind,
  type PipelineStage,
} from "./stages";

/**
 * The board's read model: everyone attached to ONE requirement, one card per person in the furthest column their
 * records reach. Sources (read only): the requirement's employer shortlists, the bookings on its interview days
 * (matched to a CV or profile with the interview-day pack's rule), applications to its jobs and their placement
 * and mobilisation, the CV stage and the medical and visa tracker. Cards carry no contact detail.
 */

export type PipelineMove =
  | { kind: "cv"; id: string; to: PipelineStage; status: CvSubmissionStatus }
  | { kind: "application"; id: string; to: PipelineStage; stageKey: string; category: WorkflowStageCategory };

export type PipelineTravel = { step: TravelTrackStep; block: TravelBlock | null; stuck: boolean; daysOnStep: number };

export type PipelineBookingRef = { slotId: string; date: string; status: SlotBookingStatus; outcome: SlotBookingOutcome | null };

export type PipelineCard = {
  key: string;
  kind: PipelineCardKind;
  name: string;
  /** CV code for website CVs, application code for profiles with an application. */
  code: string | null;
  trade: string;
  /** The record page: CV, candidate, or the interview day for a booking without a person. */
  href: string;
  stage: PipelineStage;
  /** When the record behind the column got there (a date-only string for interview days). */
  since: Date | string | null;
  /** Why the person is not going ahead (only shown with the filter), else null. */
  closed: string | null;
  onShortlist: boolean;
  /** The latest interview-day booking on this requirement. */
  booking: PipelineBookingRef | null;
  /** A website CV at the Ticket stage (Visa column). */
  ticket: boolean;
  /** Medical and visa tracker step (Medical and Visa columns, while ops.medical_visa_tracker is on). */
  travel: PipelineTravel | null;
  /** Further records: the application and the mobilisation record. */
  links: { label: string; href: string }[];
  /** The one forward move this card allows (the page checks the switch and the permission). */
  move: PipelineMove | null;
  /** The interview day where a missing result is recorded (Interviewed column only). */
  recordResultHref: string | null;
};

export type RequirementPipeline = {
  requirement: { id: string; code: string; title: string; organizationName: string | null };
  columns: Record<PipelineStage, PipelineCard[]>;
  /** Cards on the board after the filters (and the cap). */
  shown: number;
  /** Cards before the filters (not going ahead excluded unless the filter asks). */
  total: number;
  trades: { value: string; label: string }[];
  stuckCount: number;
  closedCount: number;
  /** A source had more rows than the cap, or the filtered cards were more than the cap. */
  truncated: boolean;
  maxCards: number;
  stuckDays: number;
  trackerOn: boolean;
  /** Interview days need recruitment.assessments (the bookings permission). */
  bookingsShown: boolean;
};

type Evidence = { stage: PipelineStage; at: Date | string | null };

type Acc = Omit<PipelineCard, "stage" | "since" | "closed"> & {
  evidence: Evidence[];
  closed: string | null;
  /** Latest booking result was Not selected. */
  bookingNotSelected: boolean;
  /** Set once the record behind the key is loaded (deleted records are dropped). */
  found: boolean;
  /** Profile cards: the furthest active application. */
  appRank: number;
  /** Profile cards: at least one application, and whether every one is closed. */
  apps: number;
  closedApps: number;
};

function timeOf(at: Date | string | null): number {
  if (!at) return 0;
  return typeof at === "string" ? Date.parse(`${at}T00:00:00Z`) || 0 : at.getTime();
}

const cvHref = (id: string) => `/admin/cv-submissions/${id}`;
const candidateHref = (id: string) => `/admin/candidates/${id}`;
const slotHref = (id: string) => `/admin/bookings/${id}`;

const CLOSED_APPLICATION_LABELS: Record<string, string> = { closed: "Application closed", rejected: "Application rejected", withdrawn: "Application withdrawn" };

/** Application categories that may put a card on the board (new and screening only once shortlisted). */
const BOARD_CATEGORIES = ["assessment", "interview", "decision", "offer", "pre_joining", "joined", "closed", "rejected", "withdrawn"] as const satisfies readonly WorkflowStageCategory[];

export async function maxCardsSetting(): Promise<number> {
  return clampMaxCards(await getSetting(MAX_CARDS_SETTING));
}

/** Every card of the board before the filters and the display cap (the sources are still capped). */
type PipelineCards = Pick<RequirementPipeline, "requirement" | "truncated" | "maxCards" | "stuckDays" | "trackerOn" | "bookingsShown"> & { all: PipelineCard[] };

/** requirements.view + candidates.view. Null when the requirement does not exist. */
async function collectPipelineCards(ctx: StaffContext, requirementId: string, now: Date): Promise<PipelineCards | null> {
  if (!staffCan(ctx, [...PIPELINE_VIEW_PERMISSIONS])) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const [requirement] = await db
    .select({ id: requirementRequests.id, code: requirementRequests.code, title: requirementRequests.title, organizationName: requirementRequests.organizationName })
    .from(requirementRequests)
    .where(eq(requirementRequests.id, requirementId))
    .limit(1);
  if (!requirement) return null;

  const bookingsShown = staffCan(ctx, BOOKINGS_PERMISSION);
  const [maxCards, stuckDays, trackerOn] = await Promise.all([maxCardsSetting(), stuckDaysSetting(), featureOn(MEDICAL_VISA_FEATURE)]);
  const limit = maxCards + 1;

  const [shortlisted, bookings, apps] = await Promise.all([
    db
      .select({ cvSubmissionId: employerShortlistItems.cvSubmissionId, candidateId: employerShortlistItems.candidateId, trade: employerShortlistItems.trade, createdAt: employerShortlistItems.createdAt })
      .from(employerShortlistItems)
      .innerJoin(employerShortlists, and(eq(employerShortlists.id, employerShortlistItems.shortlistId), eq(employerShortlists.requirementId, requirementId)))
      .orderBy(desc(employerShortlistItems.createdAt), asc(employerShortlistItems.id))
      .limit(limit),
    bookingsShown
      ? db
          .select({
            id: slotBookings.id,
            slotId: slotBookings.slotId,
            name: slotBookings.name,
            trade: slotBookings.trade,
            organizationName: slotBookings.organizationName,
            seats: slotBookings.seats,
            status: slotBookings.status,
            outcome: slotBookings.outcome,
            date: bookingSlots.date,
          })
          .from(slotBookings)
          .innerJoin(bookingSlots, and(eq(bookingSlots.id, slotBookings.slotId), eq(bookingSlots.requirementId, requirementId), eq(bookingSlots.kind, "interview")))
          .where(ne(slotBookings.status, "cancelled"))
          .orderBy(desc(bookingSlots.date), asc(slotBookings.createdAt))
          .limit(limit)
      : Promise.resolve([]),
    db
      .select({
        id: applications.id,
        code: applications.code,
        candidateId: applications.candidateId,
        isShortlisted: applications.isShortlisted,
        lastStageChangedAt: applications.lastStageChangedAt,
        jobTitle: jobs.title,
        stageKey: workflowStages.key,
        category: workflowStages.category,
        name: sql<string>`coalesce(nullif(btrim(${candidateProfiles.legalName}), ''), ${users.displayName}, '')`,
        placementStatus: placements.status,
        mobilisationId: mobilisationRecords.id,
        mobilisationStatus: mobilisationRecords.status,
        medicalStatus: mobilisationRecords.medicalStatus,
        visaStatus: mobilisationRecords.visaStatus,
        emigrationClearanceStatus: mobilisationRecords.emigrationClearanceStatus,
        travelDate: mobilisationRecords.travelDate,
        mobilisationUpdatedAt: mobilisationRecords.updatedAt,
      })
      .from(applications)
      .innerJoin(jobs, and(eq(jobs.id, applications.jobId), eq(jobs.requirementId, requirementId)))
      .innerJoin(workflowStages, eq(workflowStages.id, applications.currentStageId))
      .innerJoin(candidateProfiles, and(eq(candidateProfiles.id, applications.candidateId), isNull(candidateProfiles.deletedAt)))
      .innerJoin(users, eq(users.id, candidateProfiles.userId))
      .leftJoin(placements, eq(placements.applicationId, applications.id))
      .leftJoin(mobilisationRecords, eq(mobilisationRecords.placementId, placements.id))
      .where(
        or(
          inArray(workflowStages.category, [...BOARD_CATEGORIES]),
          and(inArray(workflowStages.category, ["applied", "screening"]), or(eq(applications.isShortlisted, true), eq(workflowStages.key, "shortlisted"))),
        ),
      )
      .orderBy(desc(applications.lastStageChangedAt), asc(applications.id))
      .limit(limit),
  ]);
  const truncated = shortlisted.length > maxCards || bookings.length > maxCards || apps.length > maxCards;

  const cards = new Map<string, Acc>();
  const accFor = (key: string, kind: PipelineCardKind, href: string, trade: string): Acc => {
    let acc = cards.get(key);
    if (!acc) {
      acc = {
        key,
        kind,
        name: "",
        code: null,
        trade,
        href,
        evidence: [],
        closed: null,
        onShortlist: false,
        booking: null,
        bookingNotSelected: false,
        ticket: false,
        travel: null,
        links: [],
        move: null,
        recordResultHref: null,
        found: kind === "booking",
        appRank: -1,
        apps: 0,
        closedApps: 0,
      };
      cards.set(key, acc);
    }
    return acc;
  };

  // Employer shortlists of this requirement.
  for (const item of shortlisted.slice(0, maxCards)) {
    const acc = item.cvSubmissionId
      ? accFor(`cv:${item.cvSubmissionId}`, "cv", cvHref(item.cvSubmissionId), item.trade)
      : item.candidateId
        ? accFor(`candidate:${item.candidateId}`, "profile", candidateHref(item.candidateId), item.trade)
        : null;
    if (!acc) continue;
    acc.onShortlist = true;
    acc.evidence.push({ stage: "shortlisted", at: item.createdAt });
  }

  // Interview days of this requirement (newest first, so the first booking seen per person is the latest).
  const bookingRows = bookings.slice(0, maxCards);
  const links = new Map<string, BookingPackLink>();
  for (const slotId of new Set(bookingRows.map((b) => b.slotId))) for (const [id, link] of await listBookingPackLinks(ctx, slotId)) links.set(id, link);
  for (const b of bookingRows) {
    const source = packSource(b, links.get(b.id), "interview");
    const acc =
      source.kind === "cv_submission"
        ? accFor(`cv:${source.cvSubmissionId}`, "cv", cvHref(source.cvSubmissionId), b.trade)
        : source.kind === "candidate"
          ? accFor(`candidate:${source.candidateId}`, "profile", candidateHref(source.candidateId), b.trade)
          : accFor(`booking:${b.id}`, "booking", slotHref(b.slotId), b.trade);
    if (acc.kind === "booking") acc.name = packRowName(b);
    acc.evidence.push({ stage: bookingStage(b.outcome), at: b.date });
    if (!acc.booking) {
      acc.booking = { slotId: b.slotId, date: b.date, status: b.status, outcome: b.outcome };
      acc.bookingNotSelected = b.outcome === "not_selected";
    }
    if (!b.outcome && !acc.recordResultHref) acc.recordResultHref = slotHref(b.slotId);
  }

  // Applications to this requirement's jobs (with their placement and mobilisation).
  const closedAppIds = apps.filter((a) => isClosedApplicationCategory(a.category)).map((a) => a.id);
  const cvIds = [...cards.values()].filter((c) => c.kind === "cv").map((c) => c.key.slice(3));
  const [cvRows, appHistory] = await Promise.all([
    cvIds.length
      ? db
          .select({
            id: cvSubmissions.id,
            code: cvSubmissions.code,
            name: cvSubmissions.name,
            trade: cvSubmissions.tradeLabel,
            status: cvSubmissions.status,
            statusChangedAt: cvSubmissions.statusChangedAt,
            createdAt: cvSubmissions.createdAt,
            step: cvTravelSteps.currentStep,
            stepChangedAt: cvTravelSteps.stepChangedAt,
            medicalStatus: cvTravelSteps.medicalStatus,
            visaStatus: cvTravelSteps.visaStatus,
          })
          .from(cvSubmissions)
          .leftJoin(cvTravelSteps, eq(cvTravelSteps.cvSubmissionId, cvSubmissions.id))
          .where(inArray(cvSubmissions.id, cvIds))
      : Promise.resolve([]),
    closedAppIds.length
      ? db
          .selectDistinctOn([applicationStageHistory.applicationId], { applicationId: applicationStageHistory.applicationId, category: workflowStages.category, key: workflowStages.key })
          .from(applicationStageHistory)
          .innerJoin(workflowStages, eq(workflowStages.id, applicationStageHistory.fromStageId))
          .where(inArray(applicationStageHistory.applicationId, closedAppIds))
          .orderBy(applicationStageHistory.applicationId, desc(applicationStageHistory.createdAt))
      : Promise.resolve([]),
  ]);
  const lastAppStage = new Map(appHistory.map((h) => [h.applicationId, h]));

  for (const a of apps.slice(0, maxCards)) {
    const closed = isClosedApplicationCategory(a.category);
    const before = closed ? lastAppStage.get(a.id) : null;
    let stage = closed ? (before ? applicationStage(before, a.isShortlisted) : null) : applicationStage({ category: a.category, key: a.stageKey }, a.isShortlisted);
    // Closed before it was ever shortlisted: it never reached this board.
    if (!stage) continue;
    let travel: PipelineTravel | null = null;
    if (!closed && a.placementStatus) {
      const step =
        a.mobilisationStatus && a.medicalStatus && a.visaStatus && a.emigrationClearanceStatus
          ? placementStepOf({ status: a.mobilisationStatus, medicalStatus: a.medicalStatus, visaStatus: a.visaStatus, emigrationClearanceStatus: a.emigrationClearanceStatus, travelDate: a.travelDate })
          : null;
      const fromPlacement = placementStage(a.placementStatus, a.mobilisationStatus, step);
      if (fromPlacement) stage = furthestStage([stage, fromPlacement]) ?? stage;
      if (step && trackerOn && a.medicalStatus && a.visaStatus && a.mobilisationUpdatedAt && (stage === "medical" || stage === "visa")) {
        travel = {
          step,
          block: placementBlockOf({ medicalStatus: a.medicalStatus, visaStatus: a.visaStatus }),
          stuck: isStuck(step, a.mobilisationUpdatedAt, now, stuckDays),
          daysOnStep: daysSince(a.mobilisationUpdatedAt, now),
        };
      }
    }
    const acc = accFor(`candidate:${a.candidateId}`, "profile", candidateHref(a.candidateId), a.jobTitle);
    acc.found = true;
    acc.name = a.name;
    acc.apps += 1;
    acc.links.push({ label: `Application ${a.code}`, href: `/admin/pipeline/${a.id}` });
    if (a.mobilisationId) acc.links.push({ label: "Mobilisation record", href: `/admin/mobilisation/${a.mobilisationId}` });
    if (closed) {
      acc.closedApps += 1;
      acc.code ??= a.code;
      acc.closed ??= CLOSED_APPLICATION_LABELS[a.category] ?? "Application closed";
      acc.evidence.push({ stage, at: a.lastStageChangedAt });
      continue;
    }
    acc.evidence.push({ stage, at: a.placementStatus && a.mobilisationUpdatedAt ? a.mobilisationUpdatedAt : a.lastStageChangedAt });
    // The furthest active application gives the card its code, trade, tracker step and move.
    if (stageRank(stage) > acc.appRank) {
      acc.appRank = stageRank(stage);
      acc.code = a.code;
      acc.trade = a.jobTitle;
      acc.travel = travel;
      const next = a.placementStatus ? null : applicationNextMove(stage);
      acc.move = next ? { kind: "application", id: a.id, to: next.to, stageKey: next.stageKey, category: next.category } : null;
    }
  }

  // Website CVs: their own stage, the tracker step and the CV move.
  const closedCvIds = cvRows.filter((cv) => isClosedCvStatus(cv.status)).map((cv) => cv.id);
  const cvHistory = closedCvIds.length
    ? await db
        .selectDistinctOn([cvSubmissionStageEvents.submissionId], { submissionId: cvSubmissionStageEvents.submissionId, fromStatus: cvSubmissionStageEvents.fromStatus })
        .from(cvSubmissionStageEvents)
        .where(inArray(cvSubmissionStageEvents.submissionId, closedCvIds))
        .orderBy(cvSubmissionStageEvents.submissionId, desc(cvSubmissionStageEvents.createdAt))
    : [];
  const lastCvStatus = new Map(cvHistory.map((h) => [h.submissionId, h.fromStatus]));
  for (const cv of cvRows) {
    const acc = cards.get(`cv:${cv.id}`);
    if (!acc) continue;
    acc.found = true;
    acc.name = cv.name;
    acc.code = cv.code;
    acc.trade = cv.trade;
    const changedAt = cv.statusChangedAt ?? cv.createdAt;
    if (isClosedCvStatus(cv.status)) {
      acc.closed = CV_SUBMISSION_STATUS_LABELS[cv.status];
      const before = lastCvStatus.get(cv.id);
      const stage = before ? cvStatusStage(before) : null;
      if (stage) acc.evidence.push({ stage, at: changedAt });
      continue;
    }
    const stage = cvStatusStage(cv.status);
    if (stage) acc.evidence.push({ stage, at: changedAt });
    acc.ticket = cv.status === "ticket";
    const next = cvNextMove(cv.status);
    acc.move = next ? { kind: "cv", id: cv.id, to: next.to, status: next.status } : null;
    if (trackerOn && (stage === "medical" || stage === "visa") && (CV_TRAVEL_STATUSES as readonly CvSubmissionStatus[]).includes(cv.status)) {
      const statuses = cv.medicalStatus && cv.visaStatus ? { medicalStatus: cv.medicalStatus, visaStatus: cv.visaStatus } : TRAVEL_STEP_DEFAULTS;
      const step = cv.step ?? currentStepOf(TRAVEL_STEP_DEFAULTS);
      const since = cv.step && cv.stepChangedAt ? cv.stepChangedAt : changedAt;
      acc.travel = { step, block: blockOf(statuses), stuck: isStuck(step, since, now, stuckDays), daysOnStep: daysSince(since, now) };
    }
  }

  // Profiles known only from a shortlist or an interview day: their name (erased profiles are dropped).
  const nameless = [...cards.values()].filter((c) => c.kind === "profile" && !c.found).map((c) => c.key.slice(10));
  if (nameless.length) {
    const profiles = await db
      .select({ id: candidateProfiles.id, name: sql<string>`coalesce(nullif(btrim(${candidateProfiles.legalName}), ''), ${users.displayName}, '')` })
      .from(candidateProfiles)
      .innerJoin(users, eq(users.id, candidateProfiles.userId))
      .where(and(inArray(candidateProfiles.id, nameless), isNull(candidateProfiles.deletedAt)));
    for (const p of profiles) {
      const acc = cards.get(`candidate:${p.id}`);
      if (!acc) continue;
      acc.found = true;
      acc.name = p.name;
    }
  }

  // One card per person in the furthest column; not going ahead and its reason.
  const all: PipelineCard[] = [];
  for (const acc of cards.values()) {
    if (!acc.found) continue;
    const stage = furthestStage(acc.evidence.map((e) => e.stage)) ?? "shortlisted";
    const since = acc.evidence.filter((e) => e.stage === stage).reduce<Date | string | null>((latest, e) => (timeOf(e.at) > timeOf(latest) ? e.at : latest), null);
    let closed = acc.kind === "profile" ? (acc.apps > 0 && acc.closedApps === acc.apps ? acc.closed : null) : acc.closed;
    if (!closed && acc.bookingNotSelected && stageRank(stage) <= stageRank("interviewed")) closed = "Interview result: Not selected";
    all.push({
      key: acc.key,
      kind: acc.kind,
      name: acc.name || "Name not given",
      code: acc.code,
      trade: acc.trade,
      href: acc.href,
      stage,
      since,
      closed,
      onShortlist: acc.onShortlist,
      booking: acc.booking,
      ticket: acc.ticket,
      travel: stage === "medical" || stage === "visa" ? acc.travel : null,
      links: acc.links,
      // No move from a card whose column is already past the move's target (the record page has the stage).
      move: closed || (acc.move && stageRank(acc.move.to) < stageRank(stage)) ? null : acc.move,
      recordResultHref: stage === "interviewed" && !closed ? acc.recordResultHref : null,
    });
  }
  return { requirement, all, truncated, maxCards, stuckDays, trackerOn, bookingsShown };
}

/** requirements.view + candidates.view. Null when the requirement does not exist. */
export async function loadRequirementPipeline(ctx: StaffContext, requirementId: string, filters: PipelineFilters, now: Date = new Date()): Promise<RequirementPipeline | null> {
  const data = await collectPipelineCards(ctx, requirementId, now);
  if (!data) return null;
  const { all, maxCards, trackerOn } = data;
  let truncated = data.truncated;
  const visible = all.filter((c) => !c.closed || filters.closed);
  const trades = [...new Set(visible.map((c) => c.trade).filter(Boolean))].sort((a, b) => a.localeCompare(b)).map((t) => ({ value: t, label: t }));
  const q = filters.q?.toLowerCase();
  const filtered = visible
    .filter(
      (c) =>
        (!q || c.name.toLowerCase().includes(q) || (c.code?.toLowerCase().includes(q) ?? false)) &&
        (!filters.trade || c.trade === filters.trade) &&
        (!filters.source || c.kind === filters.source) &&
        (!filters.stage || c.stage === filters.stage) &&
        (!filters.stuck || !trackerOn || c.travel?.stuck),
    )
    .sort((a, b) => timeOf(b.since) - timeOf(a.since) || a.name.localeCompare(b.name));
  if (filtered.length > maxCards) truncated = true;
  const shownCards = filtered.slice(0, maxCards);
  const columns = Object.fromEntries(PIPELINE_STAGES.map((s) => [s, shownCards.filter((c) => c.stage === s)])) as Record<PipelineStage, PipelineCard[]>;

  return {
    requirement: data.requirement,
    columns,
    shown: shownCards.length,
    total: visible.length,
    trades,
    stuckCount: visible.filter((c) => c.travel?.stuck).length,
    closedCount: all.filter((c) => c.closed).length,
    truncated,
    maxCards,
    stuckDays: data.stuckDays,
    trackerOn,
    bookingsShown: data.bookingsShown,
  };
}

/**
 * The card for a move, read again from the board as this viewer sees it now (null when it moved or left). Every card
 * counts, not only the newest the unfiltered board shows, so a card found through the filters can still move.
 */
export async function findPipelineMove(ctx: StaffContext, requirementId: string, kind: PipelineMove["kind"], id: string): Promise<PipelineMove | null> {
  const data = await collectPipelineCards(ctx, requirementId, new Date());
  return data?.all.find((c) => c.move?.kind === kind && c.move.id === id)?.move ?? null;
}
