"use server";

import { createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { callbackRequestSchema } from "@/modules/callbacks/schemas";
import { submitCallbackRequest } from "@/modules/callbacks/service";
import type { CallbackSubmitResult } from "@/modules/callbacks/types";
import { assertFeature } from "@/modules/settings/feature-gate";
import { readCustomAnswers } from "@/modules/form-fields/read";
import { recordCampaignResultFromCookies } from "@/modules/qr-campaigns/service";

/** "Request a call back" (/call-back): no account; consent, honeypot and rate limits are checked by the service. */
export const requestCallbackAction = createFormAction<typeof callbackRequestSchema, CallbackSubmitResult>(callbackRequestSchema, async (input, formData) => {
  await assertFeature("site.callbacks");
  const meta = await getRequestMeta();
  const result = await submitCallbackRequest(input, { ipHash: meta.ipHash, customAnswers: (await readCustomAnswers("callback", formData, input.locale))?.answers ?? null });
  await recordCampaignResultFromCookies("call_back", result.code);
  return ok(result);
});
