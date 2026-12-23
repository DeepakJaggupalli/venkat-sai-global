import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { skillAssessments, skillTestInspections, skillTestRecords } from "@/db/schema";
import { audit } from "@/modules/audit";
import { requireUploadedFile, softDeleteFile } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { forbiddenError, invalidStateError, notFoundError, validationError } from "@/modules/organizations/errors";
import { getSetting } from "@/modules/settings";

import { TEST_RECORD_LIMITS, TEST_RECORD_PERMISSION } from "./labels";
import type { TestRecordFormInput } from "./schemas";

/** test_records.max_photos, kept inside the schema's hard limit. */
async function maxPhotos(): Promise<number> {
  const value = Number(await getSetting("test_records.max_photos"));
  return Number.isInteger(value) && value >= 1 ? Math.min(value, TEST_RECORD_LIMITS.photosHard) : 6;
}

/**
 * Saves the assessment's test record (recruitment.assessments): upserts the record and replaces its checks in one
 * transaction. New photos must be this staff member's own candidate_document uploads; photos already on the record
 * stay valid; photos taken off the record are deleted (soft) unless they are also assessment evidence. The audit
 * entry holds counts only, never the typed text.
 */
export async function saveTestRecord(staff: StaffContext, input: TestRecordFormInput): Promise<{ created: boolean }> {
  if (!staffCan(staff, TEST_RECORD_PERMISSION)) throw forbiddenError();
  const limit = await maxPhotos();
  if (input.photoFileIds.length > limit) throw validationError(`Keep at most ${limit} photos.`, { photoFileIds: [`At most ${limit} photos`] });
  const photoIds = [...new Set(input.photoFileIds)];

  return db.transaction(async (tx) => {
    const [assessment] = await tx
      .select({ id: skillAssessments.id, status: skillAssessments.status, assessorName: skillAssessments.assessorName, assessorUserId: skillAssessments.assessorUserId, evidenceFileIds: skillAssessments.evidenceFileIds })
      .from(skillAssessments)
      .where(eq(skillAssessments.id, input.assessmentId))
      .limit(1);
    if (!assessment) throw notFoundError("This assessment could not be found.");
    if (assessment.status === "cancelled") throw invalidStateError("This assessment was cancelled, so its test record cannot change.");

    const [existing] = await tx.select({ id: skillTestRecords.id, photoFileIds: skillTestRecords.photoFileIds }).from(skillTestRecords).where(eq(skillTestRecords.skillAssessmentId, assessment.id)).limit(1);
    const kept = new Set(existing?.photoFileIds ?? []);
    for (const fileId of photoIds) {
      if (!kept.has(fileId)) await requireUploadedFile(fileId, { purposes: ["candidate_document"], ownerUserId: staff.user.id }, tx);
    }

    const inspectorName = input.inspectorName || null;
    // The assessor's account is linked when the inspector is the assessor (same name as on the assessment).
    const inspectorUserId = inspectorName && assessment.assessorUserId && inspectorName === assessment.assessorName?.trim() ? assessment.assessorUserId : null;
    const values = {
      couponNumber: input.couponNumber || null,
      baseMaterial: input.baseMaterial || null,
      thicknessMm: input.thicknessMm ?? null,
      pipeDiameterMm: input.pipeDiameterMm ?? null,
      fillerMaterial: input.fillerMaterial || null,
      inspectorName,
      inspectorUserId,
      inspectedOn: input.inspectedOn ?? null,
      photoFileIds: photoIds,
      printPhotoFileId: input.printPhotoFileId && photoIds.includes(input.printPhotoFileId) ? input.printPhotoFileId : null,
      printOnCertificate: input.printOnCertificate,
      internalNotes: input.internalNotes || null,
      updatedByUserId: staff.user.id,
    };
    const [saved] = await tx
      .insert(skillTestRecords)
      .values({ skillAssessmentId: assessment.id, ...values })
      .onConflictDoUpdate({ target: skillTestRecords.skillAssessmentId, set: { ...values, updatedAt: new Date() } })
      .returning({ id: skillTestRecords.id });

    await tx.delete(skillTestInspections).where(eq(skillTestInspections.recordId, saved!.id));
    if (input.inspections.length) {
      await tx.insert(skillTestInspections).values(
        input.inspections.map((i, position) => ({
          recordId: saved!.id,
          method: i.method,
          methodOther: i.method === "other" ? i.methodOther || null : null,
          result: i.result,
          reportNumber: i.reportNumber || null,
          inspectorName: i.inspectorName || null,
          inspectedOn: i.inspectedOn ?? null,
          remarks: i.remarks || null,
          position,
        })),
      );
    }

    const evidence = new Set(assessment.evidenceFileIds);
    const removed = [...kept].filter((id) => !photoIds.includes(id) && !evidence.has(id));
    for (const fileId of removed) await softDeleteFile(fileId, { actorUserId: staff.user.id, reason: "Removed from a trade test record", tx });

    await audit({
      action: "test_record.saved",
      entityType: "skill_assessment",
      entityId: assessment.id,
      metadata: { created: !existing, checks: input.inspections.length, photos: photoIds.length, photosRemoved: removed.length, printOnCertificate: input.printOnCertificate, printPhoto: values.printPhotoFileId !== null },
      tx,
    });
    return { created: !existing };
  });
}
