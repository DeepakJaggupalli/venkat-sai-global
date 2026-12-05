import "server-only";

import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { candidateDocuments, cvSubmissionDocuments, cvSubmissions, files, mobilisationChecklistItems, mobilisationRecords, placements } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import type { CandidateSession } from "@/modules/candidates/types";
import { canAccessFile, getFiles, loadFileViewer, toFileSummary, type FileSummary } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { issueCvDocumentUploadToken } from "@/modules/operations/cv-document-tokens";
import { getApplicationForCandidate } from "@/modules/recruitment/queries";
import { asCandidate } from "@/modules/recruitment/service";

import { CV_TRAVEL_STATUSES, cvTravelFile, OPEN_MOBILISATION_STATUSES, PRE_DEPARTURE_STATUSES, TRAVEL_PROFILE_DOCUMENT_TYPES, travelProgress, type CvTravelFile } from "./rules";
import type { TravelCv, TravelHomeSummary, TravelMobilisation, TravelOverview, TravelProfileDocument } from "./types";

/**
 * Read model of the People Portal travel checklist. Every read is scoped to the signed-in worker: mobilisations by the
 * session's candidate id (getApplicationForCandidate checks again and returns only candidate-visible items, without
 * notes or identifiers), website CVs only through the account's VERIFIED phone number (the rule of the dashboard and
 * family contacts), profile documents by the candidate id. No id from the client reaches a query. Read-only. The staff
 * travel file of a website CV (getCvTravelFileForStaff) counts documents with the same rule as the worker view.
 */

const MAX_JOURNEYS = 5;

/** The verified phone number of the account, or null (an unverified number links nothing). */
function verifiedPhone(user: CandidateSession["user"]): string | null {
  return user.phone && user.phoneVerifiedAt ? user.phone : null;
}

/**
 * Usable CV documents: the file is not deleted and was not quarantined by the malware scan. A pending or failed scan
 * still counts: the scan is retried, and staff cannot open the file until it passes.
 */
const usableCvFile = and(isNull(files.deletedAt), ne(files.scanStatus, "infected"));

async function openMobilisations(session: CandidateSession): Promise<TravelMobilisation[]> {
  const rows = await db
    .select({ applicationId: placements.applicationId })
    .from(mobilisationRecords)
    .innerJoin(placements, eq(placements.id, mobilisationRecords.placementId))
    .where(and(eq(placements.candidateId, session.candidate.id), inArray(mobilisationRecords.status, [...OPEN_MOBILISATION_STATUSES])))
    .orderBy(asc(sql`coalesce(${mobilisationRecords.travelDate}, '9999-12-31')`), desc(mobilisationRecords.createdAt))
    .limit(MAX_JOURNEYS);
  const actor = asCandidate(session);
  const loaded = await Promise.all(
    rows.map(async ({ applicationId }) => {
      try {
        return await getApplicationForCandidate(actor, applicationId);
      } catch (error) {
        if (error instanceof ActionError && error.code === "not_found") return null;
        throw error;
      }
    }),
  );
  const journeys = loaded.filter((app) => app?.mobilisation);
  const fileIds = journeys.flatMap((app) => app!.mobilisation!.checklist.map((i) => i.fileId)).filter((id): id is string => !!id);
  const allowed = await accessibleFiles(session.user.id, fileIds);
  return journeys.map((app) => {
    const mobilisation = app!.mobilisation!;
    const own: Record<string, FileSummary> = {};
    for (const item of mobilisation.checklist) {
      const file = item.fileId ? allowed.get(item.fileId) : undefined;
      if (file) own[file.id] = file;
    }
    return {
      applicationId: app!.id,
      jobTitle: app!.job.title,
      employerName: app!.job.employerName,
      destinationCountryCode: mobilisation.destinationCountryCode,
      mobilisation,
      files: own,
    };
  });
}

/** Files the worker may open (their own uploads, and staff or partner uploads granted to them), as summaries. */
async function accessibleFiles(userId: string, ids: readonly string[]): Promise<Map<string, FileSummary>> {
  if (!ids.length) return new Map();
  const [rows, viewer] = await Promise.all([getFiles(ids), loadFileViewer(userId)]);
  const allowed = await Promise.all(rows.map(async (file) => ((await canAccessFile(viewer, file)) ? toFileSummary(file) : null)));
  return new Map(allowed.filter((f): f is FileSummary => !!f).map((f) => [f.id, f]));
}

async function travellingCvs(phone: string, opts: { uploadTokens: boolean }): Promise<TravelCv[]> {
  const rows = await db
    .select({
      id: cvSubmissions.id,
      code: cvSubmissions.code,
      trade: cvSubmissions.tradeLabel,
      requirementTitle: cvSubmissions.requirementTitle,
      status: cvSubmissions.status,
      countryCode: cvSubmissions.preferredCountryCode,
      passportExpiry: cvSubmissions.passportExpiry,
    })
    .from(cvSubmissions)
    .where(and(eq(cvSubmissions.phone, phone), inArray(cvSubmissions.status, [...CV_TRAVEL_STATUSES])))
    .orderBy(desc(sql`coalesce(${cvSubmissions.statusChangedAt}, ${cvSubmissions.createdAt})`), desc(cvSubmissions.id))
    .limit(MAX_JOURNEYS);
  const documents = await cvDocuments(rows.map((r) => r.id));
  return rows.map((r) => ({
    ...r,
    documents: documents.get(r.id) ?? [],
    uploadToken: opts.uploadTokens ? issueCvDocumentUploadToken(r.id, "candidate").token : null,
  }));
}

/** Kinds and dates of the usable documents of these CVs (never file names or files). */
async function cvDocuments(ids: readonly string[]): Promise<Map<string, TravelCv["documents"]>> {
  const map = new Map<string, TravelCv["documents"]>();
  if (!ids.length) return map;
  const rows = await db
    .select({ submissionId: cvSubmissionDocuments.submissionId, kind: cvSubmissionDocuments.kind, receivedAt: cvSubmissionDocuments.createdAt })
    .from(cvSubmissionDocuments)
    .innerJoin(files, eq(files.id, cvSubmissionDocuments.fileId))
    .where(and(inArray(cvSubmissionDocuments.submissionId, [...ids]), usableCvFile))
    .orderBy(asc(cvSubmissionDocuments.createdAt));
  for (const r of rows) map.set(r.submissionId, [...(map.get(r.submissionId) ?? []), { kind: r.kind, receivedAt: r.receivedAt }]);
  return map;
}

/**
 * The visa file of one website CV for the Command Centre (candidates.view), counted exactly like the worker's view:
 * a quarantined or deleted file is never "received".
 */
export async function getCvTravelFileForStaff(ctx: StaffContext, submissionId: string): Promise<CvTravelFile> {
  if (!staffCan(ctx, "candidates.view")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const documents = await cvDocuments([submissionId]);
  return cvTravelFile(documents.get(submissionId) ?? []);
}

async function travelProfileDocuments(candidateId: string): Promise<TravelProfileDocument[]> {
  return db
    .select({ id: candidateDocuments.id, type: candidateDocuments.documentType, title: candidateDocuments.title, status: candidateDocuments.verificationStatus, expiresOn: candidateDocuments.expiresAt })
    .from(candidateDocuments)
    .where(and(eq(candidateDocuments.candidateId, candidateId), isNull(candidateDocuments.deletedAt), inArray(candidateDocuments.documentType, [...TRAVEL_PROFILE_DOCUMENT_TYPES])))
    .orderBy(asc(candidateDocuments.documentType), desc(candidateDocuments.createdAt))
    .limit(20);
}

/**
 * Everything the travel page shows. `uploadTokens`: sign a short-lived CV upload token for each travelling CV (only
 * when the upload route is switched on).
 */
export async function getTravelOverview(session: CandidateSession, opts: { uploadTokens: boolean }): Promise<TravelOverview> {
  const phone = verifiedPhone(session.user);
  const [mobilisations, cvs, profileDocuments] = await Promise.all([
    openMobilisations(session),
    phone ? travellingCvs(phone, opts) : Promise.resolve([]),
    travelProfileDocuments(session.candidate.id),
  ]);
  return { mobilisations, cvs, profileDocuments, phoneVerified: Boolean(phone) };
}

/**
 * Numbers for the home card, over trips still being prepared: candidate-visible items of pre-departure mobilisations
 * (travelProgress) and the visa files of travelling CVs (a missing required kind is the worker's turn). Null when
 * nothing is being prepared.
 */
export async function getTravelHomeSummary(session: CandidateSession): Promise<TravelHomeSummary | null> {
  const phone = verifiedPhone(session.user);
  const [rows, cvs] = await Promise.all([
    db
      .select({
        mobilisationId: mobilisationRecords.id,
        isRequired: mobilisationChecklistItems.isRequired,
        status: mobilisationChecklistItems.status,
        responsibleParty: mobilisationChecklistItems.responsibleParty,
      })
      .from(mobilisationRecords)
      .innerJoin(placements, eq(placements.id, mobilisationRecords.placementId))
      .leftJoin(mobilisationChecklistItems, and(eq(mobilisationChecklistItems.mobilisationId, mobilisationRecords.id), eq(mobilisationChecklistItems.isCandidateVisible, true)))
      .where(and(eq(placements.candidateId, session.candidate.id), inArray(mobilisationRecords.status, [...PRE_DEPARTURE_STATUSES]))),
    phone ? travellingCvs(phone, { uploadTokens: false }) : Promise.resolve([]),
  ]);
  const journeys = new Set(rows.map((r) => r.mobilisationId)).size + cvs.length;
  if (!journeys) return null;
  const items = rows.flatMap((r) => (r.isRequired !== null && r.status && r.responsibleParty ? [{ isRequired: r.isRequired, status: r.status, responsibleParty: r.responsibleParty }] : []));
  const progress = travelProgress(items);
  const summary: TravelHomeSummary = { yourTurn: progress.yourTurn, done: progress.done, total: progress.total, journeys };
  for (const cv of cvs) {
    const file = cvTravelFile(cv.documents);
    summary.yourTurn += file.total - file.done;
    summary.done += file.done;
    summary.total += file.total;
  }
  return summary;
}
