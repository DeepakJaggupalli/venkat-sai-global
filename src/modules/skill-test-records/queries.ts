import "server-only";

import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";

import { db } from "@/db";
import { certificates, issuedDocuments, skillAssessments, skillTestInspections, skillTestRecords, users } from "@/db/schema";
import { getFiles, toFileSummary, type FileSummary } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { forbiddenError } from "@/modules/organizations/errors";
import { normalizeVerificationCode } from "@/modules/training/rules";

import type { SkillTestMethod, SkillTestResult } from "./labels";

export type TestRecordRow = typeof skillTestRecords.$inferSelect;
export type TestInspectionRow = typeof skillTestInspections.$inferSelect;

/** What the assessment already holds (shown read-only on the card; never stored twice). */
export type AssessmentFacts = {
  id: string;
  code: string;
  trade: string;
  status: (typeof skillAssessments.$inferSelect)["status"];
  process: string | null;
  position: string | null;
  standardReference: string | null;
  materialDetails: string | null;
  assessorName: string | null;
  assessorUserId: string | null;
  evidenceFileIds: string[];
};

export type TestRecordView = {
  assessment: AssessmentFacts;
  record: (TestRecordRow & { updatedByName: string | null }) | null;
  inspections: TestInspectionRow[];
  /** The record's photos that still exist, in the stored order. */
  photos: FileSummary[];
  /** Approved trade test certificates of this assessment (the record prints on them while printing is on). */
  approvedCertificates: { id: string; code: string }[];
};

const assessmentFacts = {
  id: skillAssessments.id,
  code: skillAssessments.code,
  trade: skillAssessments.trade,
  status: skillAssessments.status,
  process: skillAssessments.process,
  position: skillAssessments.position,
  standardReference: skillAssessments.standardReference,
  materialDetails: skillAssessments.materialDetails,
  assessorName: skillAssessments.assessorName,
  assessorUserId: skillAssessments.assessorUserId,
  evidenceFileIds: skillAssessments.evidenceFileIds,
};

/** The assessment's facts, or null when it does not exist. No permission check: callers authorise. */
export async function loadAssessmentFacts(assessmentId: string): Promise<AssessmentFacts | null> {
  const [row] = await db.select(assessmentFacts).from(skillAssessments).where(eq(skillAssessments.id, assessmentId)).limit(1);
  return row ?? null;
}

/** The record with its checks, ordered as entered. No permission check: callers authorise. */
export async function loadRecord(assessmentId: string): Promise<{ record: TestRecordRow; inspections: TestInspectionRow[] } | null> {
  const [record] = await db.select().from(skillTestRecords).where(eq(skillTestRecords.skillAssessmentId, assessmentId)).limit(1);
  if (!record) return null;
  const inspections = await db.select().from(skillTestInspections).where(eq(skillTestInspections.recordId, record.id)).orderBy(asc(skillTestInspections.position), asc(skillTestInspections.createdAt));
  return { record, inspections };
}

/**
 * The assessment's test record for the card (staff with recruitment.assessments or recruitment.view). Null when the
 * assessment does not exist; `record` is null when nothing was recorded yet.
 */
export async function getTestRecord(staff: StaffContext, assessmentId: string): Promise<TestRecordView | null> {
  if (!staffCan(staff, ["recruitment.assessments", "recruitment.view"], "any")) throw forbiddenError();
  const assessment = await loadAssessmentFacts(assessmentId);
  if (!assessment) return null;
  const [loaded, approved] = await Promise.all([
    loadRecord(assessmentId),
    db
      .select({ id: issuedDocuments.id, code: issuedDocuments.code })
      .from(issuedDocuments)
      .where(and(eq(issuedDocuments.skillAssessmentId, assessmentId), eq(issuedDocuments.kind, "trade_test_certificate"), eq(issuedDocuments.status, "approved")))
      .orderBy(desc(issuedDocuments.createdAt)),
  ]);
  if (!loaded) return { assessment, record: null, inspections: [], photos: [], approvedCertificates: approved };
  const { record, inspections } = loaded;
  const [files, updatedBy] = await Promise.all([
    getFiles(record.photoFileIds),
    record.updatedByUserId ? db.select({ name: users.displayName }).from(users).where(eq(users.id, record.updatedByUserId)).limit(1) : Promise.resolve([]),
  ]);
  const byId = new Map(files.map((f) => [f.id, f]));
  const photos = record.photoFileIds.flatMap((id) => {
    const file = byId.get(id);
    return file ? [toFileSummary(file)] : [];
  });
  return { assessment, record: { ...record, updatedByName: updatedBy[0]?.name ?? null }, inspections, photos, approvedCertificates: approved };
}

/** Printed facts only: no photos, notes, scores, inspector names or user ids. */
export type PublicTestRecord = {
  assessmentCode: string;
  trade: string;
  process: string | null;
  position: string | null;
  procedureReference: string | null;
  couponNumber: string | null;
  baseMaterial: string | null;
  thicknessMm: number | null;
  pipeDiameterMm: number | null;
  fillerMaterial: string | null;
  inspectedOn: string | null;
  checks: { method: SkillTestMethod; methodOther: string | null; result: SkillTestResult; reportNumber: string | null; inspectedOn: string | null }[];
};

/** The assessment behind a public verification code: an approved trade test certificate, or an active / expired training certificate that is publicly verifiable. */
async function assessmentIdForCode(code: string): Promise<string | null> {
  const [doc] = await db
    .select({ assessmentId: issuedDocuments.skillAssessmentId })
    .from(issuedDocuments)
    .where(and(eq(issuedDocuments.verificationCode, code), eq(issuedDocuments.kind, "trade_test_certificate"), eq(issuedDocuments.status, "approved"), isNotNull(issuedDocuments.approvedAt), isNotNull(issuedDocuments.skillAssessmentId)))
    .limit(1);
  if (doc?.assessmentId) return doc.assessmentId;
  const [cert] = await db
    .select({ assessmentId: certificates.skillAssessmentId })
    .from(certificates)
    .where(and(eq(certificates.verificationCode, code), eq(certificates.publicVerificationEnabled, true), inArray(certificates.status, ["active", "expired"]), isNotNull(certificates.skillAssessmentId)))
    .limit(1);
  return cert?.assessmentId ?? null;
}

/**
 * The public certificate check summary (site.test_record_check; the page checks the switch through the component).
 * Null unless the code belongs to a trade test certificate whose assessment has a record marked to print.
 */
export async function publicTestRecordByVerificationCode(rawCode: string): Promise<PublicTestRecord | null> {
  const code = normalizeVerificationCode(rawCode);
  if (!code) return null;
  const assessmentId = await assessmentIdForCode(code);
  if (!assessmentId) return null;
  const [assessment, loaded] = await Promise.all([loadAssessmentFacts(assessmentId), loadRecord(assessmentId)]);
  if (!assessment || !loaded || !loaded.record.printOnCertificate) return null;
  const { record, inspections } = loaded;
  return {
    assessmentCode: assessment.code,
    trade: assessment.trade,
    process: assessment.process,
    position: assessment.position,
    procedureReference: assessment.standardReference,
    couponNumber: record.couponNumber,
    baseMaterial: record.baseMaterial,
    thicknessMm: record.thicknessMm,
    pipeDiameterMm: record.pipeDiameterMm,
    fillerMaterial: record.fillerMaterial,
    inspectedOn: record.inspectedOn,
    checks: inspections.map((i) => ({ method: i.method, methodOther: i.methodOther, result: i.result, reportNumber: i.reportNumber, inspectedOn: i.inspectedOn })),
  };
}
