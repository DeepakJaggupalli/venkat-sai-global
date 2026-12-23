"use server";

import { revalidatePath } from "next/cache";

import { getLocale } from "@/i18n/server";
import { createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { assertFeature } from "@/modules/settings/feature-gate";

import { checkinHelpSchema } from "./schemas";
import { raiseFromCheckinLink, type RaiseResult } from "./service";
import { careHelpTask } from "@/modules/checkins/care";

/** "I need help" on the worker's private check-in link (public: the check-in code is the credential). */
export const sendHelpFromCheckinAction = createFormAction(checkinHelpSchema, async ({ code, locale, ...input }) => {
  await assertFeature("ops.worker_checkins", "ops.help_requests");
  const meta = await getRequestMeta();
  const result: RaiseResult = await raiseFromCheckinLink(code, input, { ipHash: meta.ipHash, locale: locale ?? (await getLocale()) });
  await careHelpTask(result.code);
  revalidatePath(`/checkin/${code}`);
  revalidatePath("/admin/help-requests");
  return ok(result, result.merged ? "Added to your request." : "Sent to our team.");
});
