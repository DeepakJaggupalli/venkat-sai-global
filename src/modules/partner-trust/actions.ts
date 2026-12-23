"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { safeReturnTo } from "@/lib/http";
import { getRequestMeta } from "@/lib/request";
import { requireOrgMember, requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { partnerTrustHref, RECRUITER_CONDUCT_PATH } from "./links";
import { acceptConductSchema, partnerCheckEntryFormSchema, partnerEntryIdSchema, setPartnerListedSchema } from "./schemas";
import { acceptPartnerConduct, removePartnerCheckEntry, savePartnerCheckEntry, setPartnerCheckListed } from "./service";

/** Server Actions of "Sourcing partner trust": thin wrappers (authorise, check the switch, call the service, refresh). */

function refreshPartner(organizationId: string): void {
  revalidatePath(partnerTrustHref());
  revalidatePath(partnerTrustHref(organizationId));
  revalidatePath(`/admin/organizations/${organizationId}`);
}

export const savePartnerCheckEntryAction = createFormAction(partnerCheckEntryFormSchema, async (input) => {
  const ctx = await requireStaff("partners.manage");
  await assertFeature("admin.partners", "ops.partner_trust");
  const { organizationId } = await savePartnerCheckEntry(ctx, input);
  refreshPartner(organizationId);
  // `id` is the organisation: the form opens the partner's trust page after adding.
  return ok({ id: organizationId }, input.id ? "Saved." : "Added. The public check now confirms these contacts while the partner is verified.");
});

export const setPartnerCheckListedAction = createAction(setPartnerListedSchema, async ({ id, listed }) => {
  const ctx = await requireStaff("partners.manage");
  await assertFeature("admin.partners", "ops.partner_trust");
  const { organizationId } = await setPartnerCheckListed(ctx, id, listed);
  refreshPartner(organizationId);
  return ok(undefined, listed ? "Shown on the public check." : "Hidden from the public check.");
});

export const removePartnerCheckEntryAction = createAction(partnerEntryIdSchema, async ({ id }) => {
  const ctx = await requireStaff("partners.manage");
  await assertFeature("admin.partners", "ops.partner_trust");
  const { organizationId } = await removePartnerCheckEntry(ctx, id);
  refreshPartner(organizationId);
  return ok(undefined, "Removed from the public check.");
});

/** A partner member accepts the code of conduct for themselves; `next` (a Partner Portal path) is where they were going. */
export const acceptPartnerConductAction = createFormAction(acceptConductSchema, async (input) => {
  const ctx = await requireOrgMember("recruitment_partner", "partner.candidates.submit");
  await assertFeature("ops.partner_trust");
  const meta = await getRequestMeta();
  await acceptPartnerConduct(ctx, input, { ipHash: meta.ipHash, userAgent: meta.userAgent });
  revalidatePath(RECRUITER_CONDUCT_PATH);
  revalidatePath("/recruiter/requirements", "layout");
  const next = safeReturnTo(input.next, "");
  if (next.startsWith("/recruiter/")) redirect(next);
  return ok(undefined, "Thank you. You accepted the code of conduct.");
});
