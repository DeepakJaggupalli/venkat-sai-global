"use server";

import { revalidatePath } from "next/cache";

import { getLocale } from "@/i18n/server";
import { createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { helpRequestFormSchema } from "@/modules/help-requests/schemas";
import { raiseFromPortal, type RaiseResult } from "@/modules/help-requests/service";
import { careHelpTask } from "@/modules/checkins/care";
import { assertFeature } from "@/modules/settings/feature-gate";

import { requireConsentedCandidate } from "../_lib/guard";

/** "I need help" from the People Portal (age gate and guardian consent as for every action that shares data). */
export const sendHelpFromPortalAction = createFormAction(helpRequestFormSchema, async (input) => {
  await assertFeature("ops.help_requests");
  const { user } = await requireConsentedCandidate();
  const meta = await getRequestMeta();
  const result: RaiseResult = await raiseFromPortal(user, input, { ipHash: meta.ipHash, locale: await getLocale() });
  await careHelpTask(result.code);
  revalidatePath("/talent/need-help");
  revalidatePath("/talent");
  revalidatePath("/admin/help-requests");
  return ok(result, result.merged ? "Added to your request." : "Sent to our team.");
});
