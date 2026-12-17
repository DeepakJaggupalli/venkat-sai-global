"use server";

import { createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { callbackRequestSchema } from "@/modules/callbacks/schemas";
import { submitCallbackRequest } from "@/modules/callbacks/service";
import type { CallbackSubmitResult } from "@/modules/callbacks/types";
import { assertFeature } from "@/modules/settings/feature-gate";

/** "Request a call back" (/call-back): no account; consent, honeypot and rate limits are checked by the service. */
export const requestCallbackAction = createFormAction<typeof callbackRequestSchema, CallbackSubmitResult>(callbackRequestSchema, async (input) => {
  await assertFeature("site.callbacks");
  const meta = await getRequestMeta();
  return ok(await submitCallbackRequest(input, { ipHash: meta.ipHash }));
});
