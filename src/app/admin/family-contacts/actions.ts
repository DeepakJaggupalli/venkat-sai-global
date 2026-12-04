"use server";

import { revalidatePath } from "next/cache";

import { ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { familyAction, familyFormAction } from "@/modules/family-contacts/form-action";
import { FAMILY_QUEUE_PATH } from "@/modules/family-contacts/rules";
import { familyMessageIdSchema, removeFamilyContactSchema, staffFamilyFormSchema } from "@/modules/family-contacts/schemas";
import { addFamilyContact, markFamilyMessageDone, removeFamilyContact } from "@/modules/family-contacts/service";

/** Staff (candidates.manage) add or remove family contacts on the CV page and clear the send queue (staff English). */

function refresh(cvSubmissionId?: string): void {
  if (cvSubmissionId) revalidatePath(`/admin/cv-submissions/${cvSubmissionId}`);
  revalidatePath(FAMILY_QUEUE_PATH);
  revalidatePath("/admin");
}

export const addFamilyContactForCvAction = familyFormAction(
  staffFamilyFormSchema,
  async ({ cvSubmissionId, ...input }) => {
    const ctx = await requireStaff("candidates.manage");
    const added = await addFamilyContact(input, { source: "staff", ctx, cvSubmissionId });
    refresh(cvSubmissionId);
    return ok(undefined, added.route === "sms_auto" ? "Family contact added. The welcome message went out by SMS." : "Family contact added. Send the welcome message on WhatsApp from this card.");
  },
  "staff",
);

export const removeFamilyContactAction = familyAction(
  removeFamilyContactSchema,
  async ({ id }) => {
    const ctx = await requireStaff("candidates.manage");
    const { cvSubmissionId } = await removeFamilyContact(id, { source: "staff", ctx });
    refresh(cvSubmissionId);
    return ok(undefined, "Family contact removed. Their private link no longer works.");
  },
  "staff",
);

export const markFamilyMessageDoneAction = familyAction(
  familyMessageIdSchema,
  async ({ id }) => {
    const ctx = await requireStaff("candidates.manage");
    await markFamilyMessageDone(ctx, id);
    refresh();
    return ok(undefined, "Moved to Sent.");
  },
  "staff",
);
