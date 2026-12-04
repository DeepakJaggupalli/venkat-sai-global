import "server-only";

import { eq } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { employerPapers, requirementRequests } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { requireUploadedFile, softDeleteFile } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { conflictError, notFoundError, validationError, withConstraintMessages } from "@/modules/organizations/errors";

import type { EmployerPaperCreateInput, EmployerPaperUpdateInput } from "./schemas";

/**
 * Employer papers on a workforce requirement: add, edit (with an optional replacement file) and delete. Every function
 * re-checks requirements.manage, loads the requirement and the paper by id (never trusting ids from the form) and runs
 * in one transaction. Replaced and deleted files are soft-deleted (they stop opening at once and are purged later);
 * the audit trail keeps the kind, dates, attestation and file ids, never the notes.
 */

const fileInUse = (): ActionError => conflictError("This file is already used for another paper. Upload it again.", { fileId: ["Upload the file again"] });

/** Friendly errors for the CHECK and unique constraints (the zod schemas catch these first; this is the safety net). */
const constraintErrors = (): Record<string, ActionError> => ({
  employer_papers_file_uq: fileInUse(),
  employer_papers_title_chk: validationError("Check the name of the paper.", { title: ["Use up to 120 characters"] }),
  employer_papers_other_title_chk: validationError("Write a name for this paper.", { title: ["Write a name for this paper"] }),
  employer_papers_reference_chk: validationError("Check the reference number.", { referenceNumber: ["Use up to 80 characters"] }),
  employer_papers_notes_chk: validationError("The notes are too long.", { notes: ["Use up to 1000 characters"] }),
  employer_papers_dates_chk: validationError("The expiry date cannot be before the issue date.", { expiresOn: ["The expiry date cannot be before the issue date"] }),
  employer_papers_attested_chk: validationError("Check the attestation date.", { attestedOn: ["Choose Attested, or use a date on or after the issue date"] }),
});

function manageOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, "requirements.manage")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

type PaperFieldsInput = Omit<EmployerPaperCreateInput, "requirementId" | "fileId">;

/** The stored columns from the form (an empty field clears the column). */
function paperValues(input: PaperFieldsInput) {
  return {
    kind: input.kind,
    title: input.title || null,
    referenceNumber: input.referenceNumber || null,
    issuedOn: input.issuedOn ?? null,
    expiresOn: input.expiresOn ?? null,
    attestationStatus: input.attestationStatus,
    attestedOn: input.attestedOn ?? null,
    notes: input.notes || null,
  };
}

async function loadRequirement(tx: DbOrTx, id: string): Promise<{ id: string; organizationId: string | null }> {
  const [row] = await tx.select({ id: requirementRequests.id, organizationId: requirementRequests.organizationId }).from(requirementRequests).where(eq(requirementRequests.id, id)).limit(1);
  if (!row) throw notFoundError("This requirement could not be found.");
  return row;
}

/** A scan the caller uploaded for this purpose, not infected and not already linked to another paper. */
async function claimFile(tx: DbOrTx, ctx: StaffContext, fileId: string): Promise<string> {
  const file = await requireUploadedFile(fileId, { purposes: ["employer_paper"], ownerUserId: ctx.user.id }, tx);
  const [used] = await tx.select({ id: employerPapers.id }).from(employerPapers).where(eq(employerPapers.fileId, file.id)).limit(1);
  if (used) throw fileInUse();
  return file.id;
}

export async function addEmployerPaper(ctx: StaffContext, input: EmployerPaperCreateInput): Promise<{ id: string; requirementId: string }> {
  manageOnly(ctx);
  return withConstraintMessages(
    () =>
      db.transaction(async (tx) => {
        const requirement = await loadRequirement(tx, input.requirementId);
        const fileId = await claimFile(tx, ctx, input.fileId);
        const values = paperValues(input);
        const [row] = await tx
          .insert(employerPapers)
          .values({ ...values, requirementId: requirement.id, fileId, uploadedByUserId: ctx.user.id })
          .returning({ id: employerPapers.id });
        await audit({
          action: "employer_paper.added",
          entityType: "employer_paper",
          entityId: row!.id,
          organizationId: requirement.organizationId,
          actorUserId: ctx.user.id,
          metadata: { requirementId: requirement.id, kind: values.kind, issuedOn: values.issuedOn, expiresOn: values.expiresOn, attestationStatus: values.attestationStatus, fileId },
          tx,
        });
        return { id: row!.id, requirementId: requirement.id };
      }),
    constraintErrors(),
  );
}

const TRACKED = ["kind", "title", "referenceNumber", "issuedOn", "expiresOn", "attestationStatus", "attestedOn", "notes"] as const;

export async function updateEmployerPaper(ctx: StaffContext, input: EmployerPaperUpdateInput): Promise<{ requirementId: string }> {
  manageOnly(ctx);
  return withConstraintMessages(
    () =>
      db.transaction(async (tx) => {
        const [paper] = await tx.select().from(employerPapers).where(eq(employerPapers.id, input.id)).for("update").limit(1);
        if (!paper) throw notFoundError("This paper could not be found. It may have been deleted.");
        const requirement = await loadRequirement(tx, paper.requirementId);
        const replaced = input.fileId && input.fileId !== paper.fileId ? await claimFile(tx, ctx, input.fileId) : null;
        const values = paperValues(input);
        const changed: string[] = TRACKED.filter((k) => values[k] !== paper[k]);
        if (replaced) changed.push("file");
        await tx
          .update(employerPapers)
          .set({ ...values, ...(replaced ? { fileId: replaced, uploadedByUserId: ctx.user.id } : {}) })
          .where(eq(employerPapers.id, paper.id));
        if (replaced) await softDeleteFile(paper.fileId, { actorUserId: ctx.user.id, reason: "Employer paper replaced", tx });
        await audit({
          action: "employer_paper.updated",
          entityType: "employer_paper",
          entityId: paper.id,
          organizationId: requirement.organizationId,
          actorUserId: ctx.user.id,
          metadata: {
            requirementId: requirement.id,
            kind: values.kind,
            issuedOn: values.issuedOn,
            expiresOn: values.expiresOn,
            attestationStatus: values.attestationStatus,
            changed,
            fileId: replaced ?? paper.fileId,
            ...(replaced ? { previousFileId: paper.fileId } : {}),
          },
          tx,
        });
        return { requirementId: requirement.id };
      }),
    constraintErrors(),
  );
}

export async function deleteEmployerPaper(ctx: StaffContext, id: string): Promise<{ requirementId: string }> {
  manageOnly(ctx);
  return db.transaction(async (tx) => {
    const [paper] = await tx.select().from(employerPapers).where(eq(employerPapers.id, id)).for("update").limit(1);
    if (!paper) throw notFoundError("This paper could not be found. It may have been deleted already.");
    const requirement = await loadRequirement(tx, paper.requirementId);
    await tx.delete(employerPapers).where(eq(employerPapers.id, paper.id));
    await softDeleteFile(paper.fileId, { actorUserId: ctx.user.id, reason: "Employer paper deleted", tx });
    await audit({
      action: "employer_paper.deleted",
      entityType: "employer_paper",
      entityId: paper.id,
      organizationId: requirement.organizationId,
      actorUserId: ctx.user.id,
      metadata: { requirementId: requirement.id, kind: paper.kind, issuedOn: paper.issuedOn, expiresOn: paper.expiresOn, attestationStatus: paper.attestationStatus, fileId: paper.fileId },
      tx,
    });
    return { requirementId: requirement.id };
  });
}
