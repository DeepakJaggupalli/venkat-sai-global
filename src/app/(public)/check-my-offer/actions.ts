"use server";

import { createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { getCurrentUser } from "@/modules/identity/session";
import { sendOfferCheckSchema } from "@/modules/offer-check/schemas";
import { sendOfferCheckToOffice } from "@/modules/offer-check/service";
import type { SendOfferCheckResult } from "@/modules/offer-check/types";
import { assertFeature } from "@/modules/settings/feature-gate";

/** "Send to our office" from /check-my-offer: consent, honeypot and rate limits; the answers are assessed again on the server. */
export const sendOfferCheckAction = createFormAction<typeof sendOfferCheckSchema, SendOfferCheckResult>(sendOfferCheckSchema, async (input) => {
  await assertFeature("site.offer_check");
  const [meta, user] = await Promise.all([getRequestMeta(), getCurrentUser()]);
  return ok(await sendOfferCheckToOffice(input, { ipHash: meta.ipHash, user }));
});
