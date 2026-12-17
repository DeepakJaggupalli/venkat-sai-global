import "server-only";

import { and, count, eq, inArray, isNotNull, ne, or, type SQL } from "drizzle-orm";

import { db } from "@/db";
import {
  candidateProfiles,
  certificates,
  cvSubmissions,
  cvTravelSteps,
  enrolments,
  helpRequests,
  invoices,
  issuedDocuments,
  mobilisationRecords,
  payments,
  placements,
  resumeRequests,
  upiPayments,
  users,
  workerContractChecks,
  workerSalaryChecks,
} from "@/db/schema";

import { DELETION_HOLD_KEYS, type DeletionHold, type DeletionHoldKey } from "./constants";

/**
 * What we must keep if a person asks us to delete their data (DPDP Act s.8(7) and s.12(3): erasure unless retention
 * is necessary for a specified purpose or required by law). Counted live from the person's own records: their
 * account, their candidate profile, and website CVs with their phone number ONLY once that number is verified (the
 * People Portal linking rule). Read-only; the caller authorises (the person themselves, or staff with
 * `privacy.requests`). Returns only keys with a count above zero, in a fixed order.
 */

const ACTIVE_PLACEMENT_STATUSES = ["pending_joining", "mobilising", "joined", "replacement_required"] as const;
const ACTIVE_CV_STATUSES = ["selected", "medical", "visa", "ticket", "departed"] as const;

async function countOf(query: Promise<{ value: number }[]>): Promise<number> {
  const [row] = await query;
  return Number(row?.value ?? 0);
}

export async function deletionHolds(userId: string): Promise<DeletionHold[]> {
  const [user] = await db.select({ phone: users.phone, phoneVerifiedAt: users.phoneVerifiedAt }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return [];
  const [candidate] = await db.select({ id: candidateProfiles.id }).from(candidateProfiles).where(eq(candidateProfiles.userId, userId)).limit(1);
  const phone = user.phone && user.phoneVerifiedAt ? user.phone : null;
  const cvIds = phone ? (await db.select({ id: cvSubmissions.id }).from(cvSubmissions).where(eq(cvSubmissions.phone, phone)).limit(200)).map((r) => r.id) : [];
  const candidateId = candidate?.id ?? null;
  const zero = Promise.resolve(0);

  const upiOwner: SQL[] = [];
  if (phone) upiOwner.push(eq(upiPayments.payerPhone, phone));
  if (candidateId) upiOwner.push(inArray(upiPayments.enrolmentId, db.select({ id: enrolments.id }).from(enrolments).where(eq(enrolments.candidateId, candidateId))));

  const helpOwner: SQL[] = [eq(helpRequests.requesterUserId, userId)];
  if (cvIds.length) helpOwner.push(inArray(helpRequests.cvSubmissionId, cvIds));

  const [
    placementsActive,
    cvsActive,
    invoiceCount,
    paymentCount,
    upiCount,
    resumePaid,
    feesPaid,
    certificateCount,
    lettersCount,
    mobilisationCount,
    travelCount,
    helpOpen,
    contractOpen,
    salaryOpen,
  ] = await Promise.all([
    candidateId
      ? countOf(db.select({ value: count() }).from(placements).where(and(eq(placements.candidateId, candidateId), inArray(placements.status, [...ACTIVE_PLACEMENT_STATUSES]))))
      : zero,
    cvIds.length ? countOf(db.select({ value: count() }).from(cvSubmissions).where(and(inArray(cvSubmissions.id, cvIds), inArray(cvSubmissions.status, [...ACTIVE_CV_STATUSES])))) : zero,
    countOf(db.select({ value: count() }).from(invoices).where(and(eq(invoices.buyerUserId, userId), ne(invoices.status, "draft")))),
    countOf(db.select({ value: count() }).from(payments).where(and(eq(payments.payerUserId, userId), inArray(payments.status, ["succeeded", "refunded", "partially_refunded"])))),
    upiOwner.length ? countOf(db.select({ value: count() }).from(upiPayments).where(and(or(...upiOwner), eq(upiPayments.status, "confirmed")))) : zero,
    phone ? countOf(db.select({ value: count() }).from(resumeRequests).where(and(eq(resumeRequests.phone, phone), isNotNull(resumeRequests.paidAt)))) : zero,
    candidateId ? countOf(db.select({ value: count() }).from(enrolments).where(and(eq(enrolments.candidateId, candidateId), inArray(enrolments.feeStatus, ["paid", "refunded"])))) : zero,
    candidateId ? countOf(db.select({ value: count() }).from(certificates).where(eq(certificates.candidateId, candidateId))) : zero,
    candidateId ? countOf(db.select({ value: count() }).from(issuedDocuments).where(and(eq(issuedDocuments.candidateId, candidateId), eq(issuedDocuments.status, "approved")))) : zero,
    candidateId
      ? countOf(db.select({ value: count() }).from(mobilisationRecords).innerJoin(placements, eq(placements.id, mobilisationRecords.placementId)).where(eq(placements.candidateId, candidateId)))
      : zero,
    cvIds.length ? countOf(db.select({ value: count() }).from(cvTravelSteps).where(inArray(cvTravelSteps.cvSubmissionId, cvIds))) : zero,
    countOf(db.select({ value: count() }).from(helpRequests).where(and(or(...helpOwner), ne(helpRequests.status, "resolved")))),
    cvIds.length ? countOf(db.select({ value: count() }).from(workerContractChecks).where(and(inArray(workerContractChecks.cvSubmissionId, cvIds), eq(workerContractChecks.status, "open")))) : zero,
    cvIds.length ? countOf(db.select({ value: count() }).from(workerSalaryChecks).where(and(inArray(workerSalaryChecks.cvSubmissionId, cvIds), eq(workerSalaryChecks.status, "open")))) : zero,
  ]);

  const counts: Record<DeletionHoldKey, number> = {
    active_placement: placementsActive + cvsActive,
    invoices: invoiceCount + paymentCount + upiCount + resumePaid + feesPaid,
    certificates: certificateCount + lettersCount,
    records_by_law: mobilisationCount + travelCount,
    open_help: helpOpen + contractOpen + salaryOpen,
  };
  return DELETION_HOLD_KEYS.filter((key) => counts[key] > 0).map((key) => ({ key, count: counts[key] }));
}
