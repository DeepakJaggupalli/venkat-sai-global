"use server";

import { revalidatePath } from "next/cache";

import { getLocale } from "@/i18n/server";
import { ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { familyAction, familyFormAction } from "@/modules/family-contacts/form-action";
import { familyLocale } from "@/modules/family-contacts/i18n";
import { checkinFamilyFormSchema, removeCheckinFamilyContactSchema } from "@/modules/family-contacts/schemas";
import { addFamilyContact, removeFamilyContact } from "@/modules/family-contacts/service";

/** The check-in page's language (sent with the request), else the visitor's saved language. */
async function pageLocale(raw: Record<string, unknown>) {
  return familyLocale(raw.lang, await getLocale());
}

/**
 * "Your family" on the private check-in page: no account, the check-in code is the permission. The service limits
 * every change to the CV of that code (also on remove) and rate-limits by the visitor's IP hash. Answers in the
 * language of the page.
 */
export const addFamilyContactFromCheckinAction = familyFormAction(
  checkinFamilyFormSchema,
  async ({ code, name, relation, phone, channel, language, consent }, t) => {
    const meta = await getRequestMeta();
    await addFamilyContact({ name, relation, phone, channel, language, consent }, { source: "checkin_page", code, ipHash: meta.ipHash });
    revalidatePath("/checkin/[code]", "page");
    return ok(undefined, t("toast.added"));
  },
  pageLocale,
);

/** Withdrawing consent keeps working while the switch is off. */
export const removeFamilyContactFromCheckinAction = familyAction(
  removeCheckinFamilyContactSchema,
  async ({ code, id }, t) => {
    const meta = await getRequestMeta();
    await removeFamilyContact(id, { source: "checkin_page", code, ipHash: meta.ipHash });
    revalidatePath("/checkin/[code]", "page");
    return ok(undefined, t("toast.removed"));
  },
  pageLocale,
);
