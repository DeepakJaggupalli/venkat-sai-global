import "server-only";

import { and, desc, eq, notInArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { organizations, requirementRequests } from "@/db/schema";
import type { EmployerPaperAttestationStatus, EmployerPaperKind } from "@/db/schema/employer-papers";
import type { SelectOption } from "@/components/shared/types";
import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { EMPLOYER_PAPER_KIND_LABELS } from "@/modules/employer-papers/constants";
import { addEmployerPaper } from "@/modules/employer-papers/service";
import { fileUrl, FileValidationError, getFilePolicy, softDeleteFile } from "@/modules/files";
import { MIME_LABELS, isAllowedMimeType } from "@/modules/files/policies";
import { claimSharedUpload, getSharedUpload, SHARED_UPLOAD_MAX_BYTES, storeSharedUpload, verifySharedUploadToken } from "@/modules/files/shared-uploads";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

import { POSTER_PERMISSIONS } from "./service";
import { POSTER_NEW_PAGE } from "./share-target";

/**
 * Staff side of the Web Share Target for DOCUMENTS (switch site.share_documents_staff): a staff member who may post
 * requirement posters and shares a PDF or Word file (usually a demand letter from WhatsApp) continues on "Post
 * requirement" instead of the visitor choice page. The file is held with the shared-upload store (purpose
 * `shared_upload`, private, owner = the staff member, 4 MB, deleted after 2 hours unless kept), and the shared
 * message prefills the poster form. The document is never posted, never public and never shown to candidates:
 * the poster still needs an image. "Keep with a requirement" re-links it as an employer paper (requirements.manage,
 * ops.employer_papers), through the employer papers service and its audit trail.
 */

export type StaffSharedDocument = {
  token: string;
  name: string;
  mimeType: string;
  mimeLabel: string;
  size: number;
  /** Access-checked URL (/api/v1/files/<id>): only the owner (this staff member) may open a shared upload. */
  viewUrl: string;
  sharedTitle: string | null;
  sharedText: string | null;
  expiresAt: Date;
  /** Employer papers accept PDF or photo scans only (a Word file has to be saved as PDF first). */
  keepable: boolean;
};

export type KeepSharedDocumentInput = {
  token: string;
  requirementId: string;
  kind: EmployerPaperKind;
  title?: string;
  attestationStatus: EmployerPaperAttestationStatus;
};

/** Whether the switch sends staff documents to "Post requirement" (parents site.share_target and site.requirements). */
export function staffDocumentShareOn(): Promise<boolean> {
  return featureOn("site.share_documents_staff");
}

function mimeLabelOf(mimeType: string): string {
  return isAllowedMimeType(mimeType) ? MIME_LABELS[mimeType] : "File";
}

function canKeepAsPaper(mimeType: string): boolean {
  return (getFilePolicy("employer_paper").allowedMimeTypes as readonly string[]).includes(mimeType);
}

/**
 * Hold a shared document for the staff poster flow; returns the page to continue on. No per-IP limit: the caller is
 * signed-in poster staff (same as the image flow) and the office shares one IP address with its visitors.
 */
export async function shareDocumentForStaff(ctx: StaffContext, file: File, shared: { title?: string; text?: string }): Promise<string> {
  if (!staffCan(ctx, [...POSTER_PERMISSIONS])) return POSTER_NEW_PAGE;
  if (file.size > SHARED_UPLOAD_MAX_BYTES) return `${POSTER_NEW_PAGE}?share_error=doc_size`;
  try {
    const stored = await storeSharedUpload(
      { data: new Uint8Array(await file.arrayBuffer()), name: file.name, type: file.type || null },
      { ownerUserId: ctx.user.id, ipHash: null, shared },
    );
    return `${POSTER_NEW_PAGE}?doc=${encodeURIComponent(stored.token)}`;
  } catch (error) {
    if (error instanceof FileValidationError) return `${POSTER_NEW_PAGE}?share_error=${error.code === "too_large" ? "doc_size" : "doc_type"}`;
    logger.error("Shared document could not be stored", { error });
    return `${POSTER_NEW_PAGE}?share_error=doc_store`;
  }
}

/** The unused shared document behind `token` when it belongs to this staff member, else null (expired, used, someone else's). */
export async function getStaffSharedDocument(ctx: StaffContext, token: string | null | undefined): Promise<StaffSharedDocument | null> {
  if (!token || !staffCan(ctx, [...POSTER_PERMISSIONS])) return null;
  const verified = verifySharedUploadToken(token);
  const upload = verified ? await getSharedUpload(token) : null;
  if (!verified || !upload || upload.file.ownerUserId !== ctx.user.id) return null;
  const { file } = upload;
  const { expiresAt } = verified;
  return {
    token,
    name: file.originalName,
    mimeType: file.mimeType,
    mimeLabel: mimeLabelOf(file.mimeType),
    size: file.sizeBytes,
    viewUrl: fileUrl(file),
    sharedTitle: upload.sharedTitle,
    sharedText: upload.sharedText,
    expiresAt,
    keepable: canKeepAsPaper(file.mimeType),
  };
}

/** The "Post requirement" page: the shared document of `?doc=` while the switch is on, else null. */
export async function sharedDocumentForPage(ctx: StaffContext, token: string | null | undefined): Promise<StaffSharedDocument | null> {
  if (!token || !(await staffDocumentShareOn())) return null;
  return getStaffSharedDocument(ctx, token);
}

/** Text for `?share_error=` codes of the document flow (null for the image codes, which the page words itself). */
export function sharedDocumentErrorText(code: string | null | undefined): string | null {
  if (code === "doc_size") return `The shared file is larger than ${SHARED_UPLOAD_MAX_BYTES / (1024 * 1024)} MB, so it was not kept. Choose the poster below, and add the document on the requirement page.`;
  if (code === "doc_type") return "Only PDF and Word files can be shared here. Choose the poster below instead.";
  if (code === "doc_store") return "The shared document could not be kept just now. Share it again, or choose the poster below and add the document on the requirement page.";
  return null;
}

/** Requirements a shared document can be kept with (not drafts, cancelled or closed), newest first. */
export async function listKeepRequirementOptions(ctx: StaffContext): Promise<SelectOption[]> {
  if (!staffCan(ctx, "requirements.manage")) return [];
  const rows = await db
    .select({
      id: requirementRequests.id,
      code: requirementRequests.code,
      title: requirementRequests.title,
      employer: sql<string | null>`coalesce(${organizations.name}, ${requirementRequests.organizationName})`,
    })
    .from(requirementRequests)
    .leftJoin(organizations, eq(organizations.id, requirementRequests.organizationId))
    .where(notInArray(requirementRequests.status, ["draft", "cancelled", "closed"]))
    .orderBy(desc(requirementRequests.createdAt), desc(requirementRequests.id))
    .limit(300);
  return rows.map((r) => ({ value: r.id, label: [r.code, r.title, r.employer].filter(Boolean).join(" · "), keywords: [r.code] }));
}

const expiredError = (): ActionError =>
  new ActionError("The shared file has expired or was already kept. Share it again from WhatsApp or Files.", { code: "shared_file_expired" });

/**
 * Keep the shared document as an employer paper of a requirement: the held file is re-linked in place (no copy) to
 * purpose `employer_paper`, then added through the employer papers service (its checks and audit). Everything the
 * paper service can refuse is checked first; if it still fails, the re-linked file is deleted so no unlinked copy stays.
 */
export async function keepSharedDocument(ctx: StaffContext, input: KeepSharedDocumentInput): Promise<{ requirementId: string; code: string; kindLabel: string }> {
  if (!staffCan(ctx, [...POSTER_PERMISSIONS]) || !staffCan(ctx, "requirements.manage")) {
    throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  }
  const upload = await getSharedUpload(input.token);
  if (!upload || upload.file.ownerUserId !== ctx.user.id) throw expiredError();
  if (!canKeepAsPaper(upload.file.mimeType)) {
    throw new ActionError("Employer papers must be a PDF or a photo. Save the Word file as PDF, then add it on the requirement page.", { code: "type_not_allowed" });
  }
  const [requirement] = await db
    .select({ id: requirementRequests.id, code: requirementRequests.code })
    .from(requirementRequests)
    .where(and(eq(requirementRequests.id, input.requirementId), notInArray(requirementRequests.status, ["draft", "cancelled", "closed"])))
    .limit(1);
  if (!requirement) throw new ActionError("This requirement could not be found. Choose another one.", { fieldErrors: { requirementId: ["Choose a requirement"] } });

  let fileId: string;
  try {
    const claimed = await db.transaction((tx) => claimSharedUpload(input.token, { purpose: "employer_paper", ownerUserId: ctx.user.id, metadata: { source: "share" } }, tx));
    fileId = claimed.id;
  } catch (error) {
    if (error instanceof FileValidationError) throw new ActionError(error.message, { code: error.code });
    throw error;
  }
  try {
    await addEmployerPaper(ctx, {
      requirementId: requirement.id,
      fileId,
      kind: input.kind,
      title: input.title,
      attestationStatus: input.attestationStatus,
    });
  } catch (error) {
    await softDeleteFile(fileId, { actorUserId: ctx.user.id, reason: "Shared document could not be kept as an employer paper" });
    throw error;
  }
  return { requirementId: requirement.id, code: requirement.code, kindLabel: EMPLOYER_PAPER_KIND_LABELS[input.kind] };
}
