"use server";

import { z } from "zod";

import { createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { answerCheckin } from "@/modules/checkins/service";
import { assertFeature } from "@/modules/settings/feature-gate";

const yesNo = z.enum(["yes", "no"], { error: "Choose yes or no" });

export const answerCheckinAction = createFormAction(z.object({ code: z.string().regex(/^[0-9A-Z]{12}$/), reachedSafely: yesNo, paidOnTime: yesNo, treatedWell: yesNo, message: z.string().trim().max(2000).optional() }), async (input) => {
  await assertFeature("ops.worker_checkins");
  const meta = await getRequestMeta();
  return ok(await answerCheckin(input.code, { reachedSafely: input.reachedSafely === "yes", paidOnTime: input.paidOnTime === "yes", treatedWell: input.treatedWell === "yes", message: input.message }, { ipHash: meta.ipHash }));
});
