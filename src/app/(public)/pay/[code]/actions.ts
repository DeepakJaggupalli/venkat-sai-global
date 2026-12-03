"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { submitUtr } from "@/modules/upi/service";
import { assertFeature } from "@/modules/settings/feature-gate";

/** The payer types the UPI transaction ID (UTR) after paying. */
export const submitUtrAction = createFormAction(z.object({ code: z.string().regex(/^[0-9A-Z]{12}$/), utr: z.string().trim().min(1, "Type the transaction ID").max(40) }), async ({ code, utr }) => {
  await assertFeature("payments.upi");
  const meta = await getRequestMeta();
  await submitUtr(code, utr, { ipHash: meta.ipHash });
  revalidatePath(`/pay/${code}`);
  return ok(undefined, "Thank you. We will confirm your payment soon.");
});
