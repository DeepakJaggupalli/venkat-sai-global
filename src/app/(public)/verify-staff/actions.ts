"use server";

import { createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { staffCheckQuerySchema } from "@/modules/staff-check/schemas";
import { checkStaffIdentifier } from "@/modules/staff-check/service";
import type { StaffCheckResult } from "@/modules/staff-check/types";
import { assertFeature } from "@/modules/settings/feature-gate";

/** Public "Is this person really from us?" check: exact match, rate limited per network, never stored. */
export const checkStaffAction = createFormAction<typeof staffCheckQuerySchema, StaffCheckResult>(staffCheckQuerySchema, async (input) => {
  await assertFeature("site.staff_check");
  const meta = await getRequestMeta();
  return ok(await checkStaffIdentifier(input.query, { ipHash: meta.ipHash }));
});
