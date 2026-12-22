"use server";

import { ActionError, createAction, ok } from "@/lib/actions";
import { rateLimit } from "@/lib/rate-limit";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { loadSearchLimits, searchStaff } from "./queries";
import { staffSearchSchema } from "./schemas";
import type { StaffSearchGroup } from "./sources";

/**
 * Ctrl+K palette search. Any staff member; every source re-checks its own switch and permission in searchStaff.
 * The search text is never logged or stored.
 */
export const searchStaffAction = createAction(staffSearchSchema, async ({ q, sources }) => {
  const ctx = await requireStaff();
  await assertFeature("admin.global_search");
  const limited = await rateLimit(`staff-search:${ctx.user.id}`, 60, 60);
  if (!limited.allowed) throw new ActionError("Too many searches in a minute. Wait a moment and try again.", { code: "rate_limited" });
  const { perGroup, minChars } = await loadSearchLimits();
  if (q.length < minChars) return ok<StaffSearchGroup[]>([]);
  return ok(await searchStaff(ctx, q, { perGroup, sources }));
});
