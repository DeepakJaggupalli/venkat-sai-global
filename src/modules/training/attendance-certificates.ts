import "server-only";

import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";

import { db } from "@/db";
import { issuedDocuments } from "@/db/schema";
import type { IssuedDocumentStatus } from "@/db/schema/issued-documents";
import type { EnrolmentStatus } from "@/db/schema/training";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { approveDocuments, createDocumentByStaff, documentRenderExtras, documentVerifyPath, renderDocument } from "@/modules/documents/service";
import type { StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";

import { assertStaffPermission, loadBatchForActor } from "./access";
import { listRegisterLearners, loadBatchRegister, statusesByEnrolment } from "./batch-days";
import { attendanceCertificateCheck, attendanceSentence, attendanceSummary, clampMinPercent, type AttendanceSummary, type CertificateCheck } from "./batch-days-rules";
import type { AttendanceCertificatesInput } from "./batch-days-schemas";

/**
 * Certificates of attendance for a Venkat Sai batch: issued_documents of kind attendance_certificate, made per
 * enrolment through the documents module (training.certificates), so they share its approval queue, wording editor,
 * public check page and People Portal list. The printed attendance is the real figure ("18 of 20 class days (90%)");
 * the PDF always adds that it records attendance only (documents/render-pdf.ts). The lowest percentage is the
 * office's own setting (default 0, no minimum).
 */

const READ_RULE = { member: "institution.certificates.issue", staff: ["training.view", "training.manage", "training.certificates"] } as const;
const CERTIFY_RULE = { member: "institution.certificates.issue", staff: "training.certificates" } as const;
/** At most this many certificates in one print. */
export const ATTENDANCE_PRINT_MAX = 100;

export type AttendanceCertificateRow = {
  enrolmentId: string;
  name: string;
  enrolmentStatus: EnrolmentStatus;
  summary: AttendanceSummary;
  sentence: string | null;
  check: CertificateCheck;
  document: { id: string; code: string; status: IssuedDocumentStatus; verifyPath: string | null } | null;
};

export async function attendanceCertificateMinPercent(): Promise<number> {
  return clampMinPercent(await getSetting("training.attendance_certificate_min_percent").catch(() => 0));
}

/** Each trainee's attendance, whether a certificate may be made, and the live certificate if there is one. */
export async function listAttendanceCertificateRows(staff: StaffContext, batchId: string): Promise<{ rows: AttendanceCertificateRow[]; minPercent: number }> {
  const { batch } = await loadBatchForActor(staff, batchId, READ_RULE);
  const [learners, register, minPercent] = await Promise.all([listRegisterLearners(batch.id), loadBatchRegister(batch.id), attendanceCertificateMinPercent()]);
  const byEnrolment = statusesByEnrolment(register.records);
  const docs = learners.length
    ? await db
        .select({ id: issuedDocuments.id, code: issuedDocuments.code, status: issuedDocuments.status, enrolmentId: issuedDocuments.enrolmentId, verificationCode: issuedDocuments.verificationCode })
        .from(issuedDocuments)
        .where(and(eq(issuedDocuments.kind, "attendance_certificate"), inArray(issuedDocuments.enrolmentId, learners.map((l) => l.enrolmentId)), inArray(issuedDocuments.status, ["pending", "approved"])))
        .orderBy(desc(issuedDocuments.createdAt))
    : [];
  const docByEnrolment = new Map<string, (typeof docs)[number]>();
  for (const d of docs) if (d.enrolmentId && !docByEnrolment.has(d.enrolmentId)) docByEnrolment.set(d.enrolmentId, d);
  return {
    minPercent,
    rows: learners.map((l) => {
      const summary = attendanceSummary(byEnrolment.get(l.enrolmentId) ?? []);
      const doc = docByEnrolment.get(l.enrolmentId);
      return {
        enrolmentId: l.enrolmentId,
        name: l.name,
        enrolmentStatus: l.status,
        summary,
        sentence: attendanceSentence(summary),
        check: attendanceCertificateCheck({ enrolmentStatus: l.status, batchStatus: batch.status, summary, minPercent }),
        document: doc ? { id: doc.id, code: doc.code, status: doc.status, verifyPath: doc.status === "approved" ? documentVerifyPath(doc.verificationCode) : null } : null,
      };
    }),
  };
}

export type MakeCertificatesOutcome = { made: number; skipped: number; notEligible: { name: string; reason: string }[]; approved: number };

/**
 * Make certificates of attendance for the chosen trainees of a Venkat Sai batch (training.certificates). Trainees who
 * are not eligible are reported; one who already has a live certificate is skipped (the documents module keeps one
 * live document per kind and enrolment). With `approveNow` the new ones are approved at once (the holder is notified).
 */
export async function makeAttendanceCertificates(staff: StaffContext, input: AttendanceCertificatesInput): Promise<MakeCertificatesOutcome> {
  assertStaffPermission(staff, "training.certificates");
  const { batch } = await loadBatchForActor(staff, input.batchId, CERTIFY_RULE);
  if (batch.organizationId !== null) throw new ActionError("Institutions issue their own certificates.", { code: "forbidden" });
  const { rows } = await listAttendanceCertificateRows(staff, batch.id);
  const byId = new Map(rows.map((r) => [r.enrolmentId, r]));
  if (input.enrolmentIds.some((id) => !byId.has(id))) throw new ActionError("Some trainees are not in this batch any more. Refresh the page and try again.", { code: "validation" });
  const outcome: MakeCertificatesOutcome = { made: 0, skipped: 0, notEligible: [], approved: 0 };
  const madeIds: string[] = [];
  for (const id of input.enrolmentIds) {
    const row = byId.get(id)!;
    if (!row.check.ok) {
      outcome.notEligible.push({ name: row.name, reason: row.check.message });
      continue;
    }
    if (row.document) {
      outcome.skipped += 1;
      continue;
    }
    try {
      const doc = await createDocumentByStaff(staff, { source: "enrolment", enrolmentId: id, kind: "attendance_certificate", attendance: row.sentence ?? undefined, role: batch.trade ?? undefined });
      madeIds.push(doc.id);
      outcome.made += 1;
    } catch (error) {
      // A live certificate made meanwhile (e.g. by a colleague) counts as skipped.
      if (error instanceof ActionError && error.code === "conflict") outcome.skipped += 1;
      else throw error;
    }
  }
  if (input.approveNow && madeIds.length) outcome.approved = (await approveDocuments(staff, madeIds)).approved;
  return outcome;
}

/** The batch's approved certificates of attendance in one PDF (training.certificates); null when there are none. */
export async function renderBatchAttendanceCertificates(staff: StaffContext, batchId: string): Promise<{ bytes: Uint8Array; count: number; code: string } | null> {
  assertStaffPermission(staff, "training.certificates");
  const { batch } = await loadBatchForActor(staff, batchId, CERTIFY_RULE);
  const learners = await listRegisterLearners(batch.id);
  if (!learners.length) return null;
  const rows = await db
    .select()
    .from(issuedDocuments)
    .where(and(eq(issuedDocuments.kind, "attendance_certificate"), eq(issuedDocuments.status, "approved"), inArray(issuedDocuments.enrolmentId, learners.map((l) => l.enrolmentId))))
    .orderBy(asc(issuedDocuments.holderName))
    .limit(ATTENDANCE_PRINT_MAX);
  if (!rows.length) return null;
  const extras = await documentRenderExtras();
  const out = await PDFDocument.create();
  out.setTitle(`Certificates of attendance - ${batch.code}`);
  for (const row of rows) {
    const { bytes } = await renderDocument(row, new Date(), extras);
    const src = await PDFDocument.load(bytes);
    for (const page of await out.copyPages(src, src.getPageIndices())) out.addPage(page);
  }
  await audit({ action: "document.bulk_printed", entityType: "batch", entityId: batch.id, actorUserId: staff.user.id, actorType: "staff", metadata: { count: rows.length, kind: "attendance_certificate" } });
  return { bytes: await out.save(), count: rows.length, code: batch.code };
}
