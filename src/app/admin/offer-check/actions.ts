"use server";

import { revalidatePath } from "next/cache";

import { createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { OFFER_CHECK_ADMIN_PATH, OFFER_CHECK_PATH } from "@/modules/offer-check/rules";
import { keepDaysSchema, offerRatesFormSchema } from "@/modules/offer-check/schemas";
import { saveOfferCheckKeepDays, saveOfferCheckRates } from "@/modules/offer-check/service";
import { assertFeature } from "@/modules/settings/feature-gate";

function refresh(): void {
  revalidatePath(OFFER_CHECK_ADMIN_PATH);
  revalidatePath(OFFER_CHECK_PATH);
}

/** Exchange rates of the take-home converter (settings.manage). Blank removes a currency. */
export const saveOfferCheckRatesAction = createFormAction(offerRatesFormSchema, async (input) => {
  const ctx = await requireStaff("settings.manage");
  await assertFeature("site.offer_check");
  const { changed } = await saveOfferCheckRates(ctx, input);
  refresh();
  return ok(undefined, changed.length ? `Rates saved (${changed.join(", ")}).` : "Nothing changed.");
});

/** How long closed offer checks keep the worker's contact details (settings.manage). */
export const saveOfferCheckKeepDaysAction = createFormAction(keepDaysSchema, async (input) => {
  const ctx = await requireStaff("settings.manage");
  await assertFeature("site.offer_check");
  await saveOfferCheckKeepDays(ctx, input.keepDays);
  refresh();
  return ok(undefined, "Keep period saved.");
});
