import "server-only";

import { and, count, eq, sql } from "drizzle-orm";

import type { DbOrTx } from "@/db";
import { cvSubmissionDocuments, cvSubmissions } from "@/db/schema";
import type { CvSubmissionDocumentKind } from "@/db/schema/cv-submissions";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { softDeleteFile } from "@/modules/files";
import { CV_DOCUMENT_MAX_PER_SUBMISSION, CV_DOCUMENT_SINGLE_KINDS } from "@/modules/operations/cv-submission-schemas";

/**
 * Attach an already stored file to a CV submission as one of its documents, with the same rules as
 * addCvSubmissionDocument in src/modules/operations/cv-submission-documents.ts: single kinds (passport pages, photo,
 * medical report, police clearance) replace the previous file, the others accumulate, at most 40 documents, sort order
 * at the end of the kind, the submission's updatedAt and the `cv_submission.document_added` audit. Kept here because the
 * operations file has another owner this wave (see the README, "Known limits": the two should become one helper).
 * Runs inside the caller's transaction; returns the new cv_submission_documents id.
 */
export async function attachCvSubmissionDocumentFile(
  tx: DbOrTx,
  input: { submissionId: string; kind: CvSubmissionDocumentKind; fileId: string; actorUserId: string | null; via: "document_request" },
): Promise<string> {
  const [submission] = await tx.select({ id: cvSubmissions.id }).from(cvSubmissions).where(eq(cvSubmissions.id, input.submissionId)).for("update").limit(1);
  if (!submission) throw new ActionError("This CV submission could not be found.", { code: "not_found" });
  const [{ value: existing } = { value: 0 }] = await tx.select({ value: count() }).from(cvSubmissionDocuments).where(eq(cvSubmissionDocuments.submissionId, submission.id));
  const previous = CV_DOCUMENT_SINGLE_KINDS.includes(input.kind)
    ? await tx
        .select({ id: cvSubmissionDocuments.id, fileId: cvSubmissionDocuments.fileId })
        .from(cvSubmissionDocuments)
        .where(and(eq(cvSubmissionDocuments.submissionId, submission.id), eq(cvSubmissionDocuments.kind, input.kind)))
    : [];
  if (existing - previous.length >= CV_DOCUMENT_MAX_PER_SUBMISSION) {
    throw new ActionError(`This CV already has ${CV_DOCUMENT_MAX_PER_SUBMISSION} documents. Remove one on the CV page first.`, { code: "limit" });
  }
  for (const p of previous) {
    await tx.delete(cvSubmissionDocuments).where(eq(cvSubmissionDocuments.id, p.id));
    if (p.fileId !== input.fileId) await softDeleteFile(p.fileId, { actorUserId: input.actorUserId, reason: "Replaced by a newer upload", tx });
  }
  const [{ next } = { next: 0 }] = await tx
    .select({ next: sql<number>`coalesce(max(${cvSubmissionDocuments.sortOrder}) + 1, 0)::int` })
    .from(cvSubmissionDocuments)
    .where(and(eq(cvSubmissionDocuments.submissionId, submission.id), eq(cvSubmissionDocuments.kind, input.kind)));
  const [row] = await tx
    .insert(cvSubmissionDocuments)
    .values({ submissionId: submission.id, kind: input.kind, fileId: input.fileId, sortOrder: next, uploadedByUserId: null })
    .returning({ id: cvSubmissionDocuments.id });
  await tx.update(cvSubmissions).set({ updatedAt: new Date() }).where(eq(cvSubmissions.id, submission.id));
  await audit({
    action: "cv_submission.document_added",
    entityType: "cv_submission",
    entityId: submission.id,
    actorUserId: input.actorUserId,
    metadata: { kind: input.kind, fileId: input.fileId, via: input.via, replaced: previous.length },
    tx,
  });
  return row!.id;
}
