import "server-only";

import { and, asc, desc, eq, inArray, ne, or, type SQL } from "drizzle-orm";

import { db } from "@/db";
import {
  bookingSlots,
  callbackRequests,
  cvSubmissions,
  cvTravelSteps,
  documentRequestItems,
  documentRequests,
  interviewScores,
  interviewScoreSheets,
  slotBookings,
} from "@/db/schema";

import { linkedRecords, type LinkedRecords } from "./linked-records";

/**
 * Four more kinds of a person's own records for the data downloads: document requests, interview scores, call-back
 * requests and the medical and visa tracker steps. Found with the People Portal linking rule (linked-records.ts):
 * the account, the candidate profile, and website CVs / bookings / call-backs by the account phone only once it is
 * verified. Read-only; callers authorise (staff with privacy.requests through the request bundle, or the person
 * themselves through the self-service download while privacy.download_more is on).
 *
 * Never included: link tokens or versions, staff notes and remarks, who on the staff called, reviewed or updated,
 * the interviewer's name or note, the employer of an interview day, visa numbers, eMigrate references, flight details
 * and the medical centre. Timestamps are ISO strings; calendar dates stay YYYY-MM-DD.
 */

export const iso = (v: Date | null | undefined): string | null => (v ? v.toISOString() : null);

export type MoreRecords = {
  documentRequests: Record<string, unknown>[];
  interviewScores: Record<string, unknown>[];
  callBacks: Record<string, unknown>[];
  travelSteps: Record<string, unknown>[];
};

/** Rows read per kind (a person has a handful; the cap keeps one download small). */
const LIMIT = 200;

const EMPTY: MoreRecords = { documentRequests: [], interviewScores: [], callBacks: [], travelSteps: [] };

async function documentRequestsOf(p: LinkedRecords): Promise<Record<string, unknown>[]> {
  const owner: SQL[] = [];
  if (p.candidateId) owner.push(eq(documentRequests.candidateId, p.candidateId));
  if (p.cvIds.length) owner.push(inArray(documentRequests.cvSubmissionId, p.cvIds));
  if (!owner.length) return [];
  const requests = await db
    .select({
      id: documentRequests.id,
      code: documentRequests.code,
      status: documentRequests.status,
      language: documentRequests.language,
      noteToYou: documentRequests.noteToPerson,
      createdAt: documentRequests.createdAt,
      linkWorksUntil: documentRequests.expiresAt,
      closedAt: documentRequests.closedAt,
    })
    .from(documentRequests)
    .where(or(...owner))
    .orderBy(desc(documentRequests.createdAt))
    .limit(LIMIT);
  if (!requests.length) return [];
  const items = await db
    .select({
      requestId: documentRequestItems.requestId,
      kind: documentRequestItems.kind,
      title: documentRequestItems.title,
      status: documentRequestItems.status,
      askAgainReason: documentRequestItems.askAgainReason,
      uploadedAt: documentRequestItems.uploadedAt,
      reviewedAt: documentRequestItems.reviewedAt,
    })
    .from(documentRequestItems)
    .where(
      inArray(
        documentRequestItems.requestId,
        requests.map((r) => r.id),
      ),
    )
    .orderBy(asc(documentRequestItems.requestId), asc(documentRequestItems.position));
  return requests.map(({ id, ...r }) => ({
    ...r,
    createdAt: iso(r.createdAt),
    linkWorksUntil: iso(r.linkWorksUntil),
    closedAt: iso(r.closedAt),
    itemsAsked: items
      .filter((i) => i.requestId === id)
      .map((i) => ({ kind: i.kind, title: i.title, status: i.status, askAgainReason: i.askAgainReason, uploadedAt: iso(i.uploadedAt), reviewedAt: iso(i.reviewedAt) })),
  }));
}

async function interviewScoresOf(p: LinkedRecords): Promise<Record<string, unknown>[]> {
  const owner: SQL = p.phone ? or(eq(slotBookings.userId, p.userId), eq(slotBookings.phone, p.phone))! : eq(slotBookings.userId, p.userId);
  const rows = await db
    .select({
      bookingCode: slotBookings.code,
      interviewDay: bookingSlots.title,
      trade: bookingSlots.trade,
      date: bookingSlots.date,
      criteria: interviewScoreSheets.criteria,
      scores: interviewScores.scores,
      decision: interviewScores.decision,
      scoredAt: interviewScores.scoredAt,
      result: slotBookings.outcome,
    })
    .from(interviewScores)
    .innerJoin(slotBookings, eq(slotBookings.id, interviewScores.slotBookingId))
    .innerJoin(interviewScoreSheets, eq(interviewScoreSheets.id, interviewScores.sheetId))
    .innerJoin(bookingSlots, eq(bookingSlots.id, interviewScoreSheets.slotId))
    .where(and(owner, ne(slotBookings.status, "cancelled")))
    .orderBy(desc(bookingSlots.date))
    .limit(LIMIT);
  return rows
    .filter((r) => r.scoredAt)
    .map(({ criteria, scores, scoredAt, ...r }) => ({
      ...r,
      scores: criteria.filter((c) => typeof scores[c.key] === "number").map((c) => ({ criterion: c.label, score: scores[c.key] })),
      scoredAt: iso(scoredAt),
    }));
}

async function callBacksOf(p: LinkedRecords): Promise<Record<string, unknown>[]> {
  const owner: SQL[] = [];
  if (p.phone) owner.push(eq(callbackRequests.phone, p.phone));
  if (p.cvIds.length) owner.push(inArray(callbackRequests.cvSubmissionId, p.cvIds));
  if (!owner.length) return [];
  const rows = await db
    .select({
      code: callbackRequests.code,
      topic: callbackRequests.topic,
      language: callbackRequests.language,
      preferredTime: callbackRequests.timeWindow,
      status: callbackRequests.status,
      askedAt: callbackRequests.createdAt,
      closedAt: callbackRequests.closedAt,
    })
    .from(callbackRequests)
    .where(or(...owner))
    .orderBy(desc(callbackRequests.createdAt))
    .limit(LIMIT);
  return rows.map((r) => ({ ...r, askedAt: iso(r.askedAt), closedAt: iso(r.closedAt) }));
}

async function travelStepsOf(p: LinkedRecords): Promise<Record<string, unknown>[]> {
  if (!p.cvIds.length) return [];
  const rows = await db
    .select({
      cvCode: cvSubmissions.code,
      currentStep: cvTravelSteps.currentStep,
      stepChangedAt: cvTravelSteps.stepChangedAt,
      medicalAppointmentOn: cvTravelSteps.medicalAppointmentOn,
      medicalResultOn: cvTravelSteps.medicalResultOn,
      visaAppliedOn: cvTravelSteps.visaAppliedOn,
      visaDecidedOn: cvTravelSteps.visaDecidedOn,
      stampingSubmittedOn: cvTravelSteps.stampingSubmittedOn,
      stampedOn: cvTravelSteps.stampedOn,
      emigrationClearedOn: cvTravelSteps.emigrationClearedOn,
      travelOn: cvTravelSteps.travelOn,
    })
    .from(cvTravelSteps)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, cvTravelSteps.cvSubmissionId))
    .where(inArray(cvTravelSteps.cvSubmissionId, p.cvIds))
    .orderBy(desc(cvTravelSteps.updatedAt))
    .limit(LIMIT);
  return rows.map((r) => ({ ...r, stepChangedAt: iso(r.stepChangedAt) }));
}

/** The four kinds for one account (empty lists when the account is gone). */
export async function moreRecordsForExport(userId: string): Promise<MoreRecords> {
  const linked = await linkedRecords(userId);
  if (!linked) return EMPTY;
  const [docs, scores, callBacks, travelSteps] = await Promise.all([documentRequestsOf(linked), interviewScoresOf(linked), callBacksOf(linked), travelStepsOf(linked)]);
  return { documentRequests: docs, interviewScores: scores, callBacks, travelSteps };
}
