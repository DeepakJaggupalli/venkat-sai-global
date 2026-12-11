"use server";

import { redirect } from "next/navigation";

import { isLocale } from "@/i18n/config";
import { createFormAction } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { assertFeature } from "@/modules/settings/feature-gate";
import { doorTokenSchema } from "@/modules/walkin-queue/schemas";
import { issueDoorToken } from "@/modules/walkin-queue/service";
import { ticketPath } from "@/modules/walkin-queue/tokens";

/**
 * The door QR form: both queue switches, then the service (signed door link, door open, today, rate limits, cap). On
 * success the person goes to their own ticket page, in the language they used.
 */
export const takeDoorTokenAction = createFormAction(doorTokenSchema, async (input) => {
  await assertFeature("ops.walkin_queue", "ops.walkin_queue_self_service");
  const meta = await getRequestMeta();
  const { ticketToken } = await issueDoorToken(input, { ipHash: meta.ipHash });
  redirect(`${ticketPath(ticketToken)}${isLocale(input.lang) ? `?lang=${input.lang}` : ""}`);
});
