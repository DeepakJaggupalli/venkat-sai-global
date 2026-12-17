import "server-only";

import { and, asc, desc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { candidateCredentials, candidateDocuments, cvSubmissionDocuments, files, resumeRequests } from "@/db/schema";
import type { EmployerShortlistDetailLevel } from "@/db/schema/employer-shortlists";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { logger } from "@/lib/logger";
import { loadLetterhead } from "@/modules/branding/letterhead";
import type { FileRow } from "@/modules/files";
import { renderResumePdf } from "@/modules/resume-service/render/pdf";
import { resumeDetailsSchema } from "@/modules/resume-service/schemas";
import { buildDocumentPack, type PackItem } from "@/server/pdf/pack";

import { UNUSED_RESUME_STATUSES } from "./constants";
import { finishShortlistPdf, type PdfPart, type ProfileSheet } from "./pdf";
import { packFilename, redactResumeDetails } from "./rules";
import type { ShortlistView, ShortlistViewItem } from "./view";

/**
 * The employer's PDF for one person (the caller authorises; see public.ts and the staff route):
 *  - initials: the one-page profile sheet only (no documents: they carry the full name);
 *  - full: the profile sheet as a cover, then the CV copy staff made without contact details (purpose shortlist_cv),
 *    else the resume-service resume of this CV submission rendered again without contact fields and without the
 *    photo, else a note page; then certificates and licences when the card includes documents.
 * Never the original CV, passport pages, the photo, phone numbers, emails or CV codes. Files are used only when not
 * deleted, scanned clean (or not scanned where scanning is off) and a PDF or an image. Every page is watermarked.
 */

const MERGEABLE = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
const USABLE_SCAN = ["clean", "not_scanned"] as const;
const CERTIFICATE_CREDENTIALS = ["certificate", "qualification", "training_completion", "skill_test"] as const;

export type ShortlistPack = { bytes: Uint8Array; filename: string; fileIds: string[]; pageCount: number };

const usable = and(isNull(files.deletedAt), inArray(files.scanStatus, [...USABLE_SCAN]), inArray(files.mimeType, [...MERGEABLE]));

/**
 * Merge files into one PDF. A file that cannot be read is left out entirely: the pack's note pages name the file, and
 * a file name can carry a phone number, so the merge runs again without it.
 */
async function mergeFiles(list: readonly FileRow[]): Promise<{ bytes: Uint8Array; fileIds: string[] } | null> {
  if (!list.length) return null;
  const items: PackItem[] = list.map((file, i) => ({ kind: "file", label: `part-${i}`, file }));
  let result = await buildDocumentPack({ title: "Shortlist documents", items });
  if (result.skipped.length) {
    const kept = items.filter((item) => result.included.includes(item.label));
    if (!kept.length) return null;
    result = await buildDocumentPack({ title: "Shortlist documents", items: kept });
  }
  const fileIds = items.filter((item) => result.included.includes(item.label)).flatMap((item) => (item.kind === "file" ? [item.file.id] : []));
  return fileIds.length ? { bytes: result.bytes, fileIds } : null;
}

async function cvCopyFile(fileId: string | null): Promise<FileRow | null> {
  if (!fileId) return null;
  const [file] = await db.select().from(files).where(and(eq(files.id, fileId), eq(files.purpose, "shortlist_cv"), usable)).limit(1);
  return file ?? null;
}

/** The resume-service resume of this CV submission (linked by its id, never by phone), without contact fields. */
async function redactedResume(cvSubmissionId: string): Promise<Uint8Array | null> {
  const [row] = await db
    .select({ details: resumeRequests.details })
    .from(resumeRequests)
    .where(and(eq(resumeRequests.cvSubmissionId, cvSubmissionId), notInArray(resumeRequests.status, [...UNUSED_RESUME_STATUSES])))
    .orderBy(desc(resumeRequests.updatedAt))
    .limit(1);
  if (!row) return null;
  const parsed = resumeDetailsSchema.safeParse(row.details);
  if (!parsed.success) return null;
  try {
    return await renderResumePdf(redactResumeDetails(parsed.data), { photoJpeg: null });
  } catch (error) {
    logger.warn("Shortlist pack: resume could not be rendered", { error });
    return null;
  }
}

/** Certificates and licences, in the CV pack's order. */
async function certificateFiles(item: ShortlistViewItem): Promise<FileRow[]> {
  if (item.subject.type === "cv_submission") {
    const rows = await db
      .select({ kind: cvSubmissionDocuments.kind, file: files })
      .from(cvSubmissionDocuments)
      .innerJoin(files, and(eq(files.id, cvSubmissionDocuments.fileId), usable))
      .where(and(eq(cvSubmissionDocuments.submissionId, item.subject.id), inArray(cvSubmissionDocuments.kind, ["certificate", "licence"])))
      .orderBy(sql`case when ${cvSubmissionDocuments.kind} = 'certificate' then 0 else 1 end`, asc(cvSubmissionDocuments.sortOrder), asc(cvSubmissionDocuments.createdAt));
    return rows.map((r) => r.file);
  }
  const [credentials, documents] = await Promise.all([
    db
      .select({ type: candidateCredentials.credentialType, file: files })
      .from(candidateCredentials)
      .innerJoin(files, and(eq(files.id, candidateCredentials.fileId), usable))
      .where(and(eq(candidateCredentials.candidateId, item.subject.id), isNull(candidateCredentials.deletedAt), inArray(candidateCredentials.credentialType, [...CERTIFICATE_CREDENTIALS, "licence"])))
      .orderBy(asc(candidateCredentials.issuedAt), asc(candidateCredentials.createdAt)),
    db
      .select({ file: files })
      .from(candidateDocuments)
      .innerJoin(files, and(eq(files.id, candidateDocuments.fileId), usable))
      .where(and(eq(candidateDocuments.candidateId, item.subject.id), isNull(candidateDocuments.deletedAt), eq(candidateDocuments.documentType, "education_certificate")))
      .orderBy(asc(candidateDocuments.createdAt)),
  ]);
  return [...credentials.filter((c) => c.type !== "licence").map((c) => c.file), ...documents.map((d) => d.file), ...credentials.filter((c) => c.type === "licence").map((c) => c.file)];
}

export async function buildShortlistPack(input: { view: ShortlistView; item: ShortlistViewItem; level: EmployerShortlistDetailLevel; now?: Date }): Promise<ShortlistPack> {
  const { view, item, level } = input;
  const now = input.now ?? new Date();
  const sheet: ProfileSheet = {
    title: item.title,
    trade: item.trade,
    experienceSummary: item.experienceSummary,
    assessmentNote: item.assessmentNote,
    videoTitles: item.videos.map((v) => v.title),
    shortlistTitle: view.shortlist.title,
    shortlistCode: view.shortlist.code,
    requirementCode: view.requirement.code,
    requirementTitle: view.requirement.title,
    level,
  };
  const parts: PdfPart[] = [];
  const fileIds: string[] = [];
  if (level === "full") {
    const copy = await mergeFiles([await cvCopyFile(item.cvCopyFileId)].filter((f): f is FileRow => f !== null));
    const resume = copy ? null : item.subject.type === "cv_submission" ? await redactedResume(item.subject.id) : null;
    if (copy) {
      parts.push({ kind: "pdf", bytes: copy.bytes });
      fileIds.push(...copy.fileIds);
    } else if (resume) parts.push({ kind: "pdf", bytes: resume });
    else parts.push({ kind: "note", title: "Curriculum vitae", body: "The full CV of this candidate is available on request. Message Venkat Sai Global and quote the shortlist reference on this page." });
    if (item.includeDocuments) {
      const documents = await mergeFiles(await certificateFiles(item));
      if (documents) {
        parts.push({ kind: "pdf", bytes: documents.bytes });
        fileIds.push(...documents.fileIds);
      }
    }
  }
  const date = formatDate(now, { timeZone: env().DEFAULT_TIMEZONE });
  const { bytes, pageCount } = await finishShortlistPdf({ sheet, parts, stamp: { employerName: view.requirement.employerName, requirementCode: view.requirement.code, shortlistCode: view.shortlist.code, date }, letterhead: await loadLetterhead("packs") });
  return { bytes, filename: packFilename(view.shortlist.code, item.number, level), fileIds, pageCount };
}
