"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createFormAction, ok } from "@/lib/actions";
import { f } from "@/lib/validation";
import { ATTESTATION_VALUES, EMPLOYER_PAPER_KIND_VALUES, PAPER_LIMITS } from "@/modules/employer-papers/constants";
import { requireStaff } from "@/modules/identity/authz";
import { keepSharedDocument } from "@/modules/recruitment-posters/share-documents";
import { assertFeature } from "@/modules/settings/feature-gate";

/**
 * "Keep with a requirement" on the shared document card of Post requirement: the held shared upload becomes an
 * employer paper of the chosen requirement. Poster staff with requirements.manage; switches
 * site.share_documents_staff and ops.employer_papers. The service re-checks permissions and the token's owner.
 */

const keepSchema = z
  .object({
    token: z.string().trim().min(1, "Share the file again").max(200, "Share the file again"),
    requirementId: f.uuid(),
    kind: f.enumOf(EMPLOYER_PAPER_KIND_VALUES, "Choose the type of paper"),
    title: z.string().trim().max(PAPER_LIMITS.title, `Use up to ${PAPER_LIMITS.title} characters`).optional(),
    attestationStatus: f.enumOf(ATTESTATION_VALUES, "Choose the attestation"),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "other" && !v.title) ctx.addIssue({ code: "custom", path: ["title"], message: "Write a name for this paper" });
  });

export type KeptDocument = { requirementId: string; code: string };

export const keepSharedDocumentAction = createFormAction(keepSchema, async (input) => {
  const ctx = await requireStaff("requirements.manage");
  await assertFeature("site.share_documents_staff", "ops.employer_papers");
  const kept = await keepSharedDocument(ctx, input);
  revalidatePath(`/admin/requirements/${kept.requirementId}`);
  revalidatePath("/admin/requirements");
  return ok<KeptDocument>({ requirementId: kept.requirementId, code: kept.code }, `Kept with ${kept.code} as ${kept.kindLabel.toLowerCase()}.`);
});
