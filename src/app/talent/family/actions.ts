"use server";

import { revalidatePath } from "next/cache";

import { getLocale } from "@/i18n/server";
import { ActionError, ok } from "@/lib/actions";
import { requireCandidate } from "@/modules/candidates/guard";
import { familyAction, familyFormAction } from "@/modules/family-contacts/form-action";
import { familyContactInputSchema, removeFamilyContactSchema } from "@/modules/family-contacts/schemas";
import { addFamilyContact, removeFamilyContact } from "@/modules/family-contacts/service";

import { requireOnboardedCandidate } from "../_lib/guard";

/**
 * The worker's own family contacts in the People Portal. Adults only (an overseas-job feature); the CV is found by
 * the account's VERIFIED phone number in the service, never taken from the form.
 */
export const addMyFamilyContactAction = familyFormAction(
  familyContactInputSchema,
  async (input, t) => {
    const { user, gate } = await requireOnboardedCandidate();
    if (gate.minor) throw new ActionError("page.minor", { code: "forbidden" });
    await addFamilyContact(input, { source: "talent_portal", user });
    revalidatePath("/talent/family");
    revalidatePath("/talent");
    return ok(undefined, t("toast.added"));
  },
  () => getLocale(),
);

/**
 * Removing only reduces processing: no age gate, and it keeps working while the switch is off (withdrawing consent is
 * always possible). Limited to CVs linked by the verified phone.
 */
export const removeMyFamilyContactAction = familyAction(
  removeFamilyContactSchema,
  async ({ id }, t) => {
    const { user } = await requireCandidate();
    await removeFamilyContact(id, { source: "talent_portal", user });
    revalidatePath("/talent/family");
    return ok(undefined, t("toast.removed"));
  },
  () => getLocale(),
);
