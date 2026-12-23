import "server-only";

import type { FeatureKey } from "@/config/features";
import { ActionError, fail, type ActionResult } from "@/lib/actions";
import { assertFeature } from "@/modules/settings/feature-gate";

/**
 * For plain Server Actions that return an ActionResult themselves (no createAction wrapper): the same refusal as
 * assertFeature (the "switched off" text from Settings, Modules) as a result while a switch is off, otherwise null.
 *   const off = await switchedOffResult("admin.interviews");
 *   if (off) return off;
 */
export async function switchedOffResult(...keys: FeatureKey[]): Promise<ActionResult<never> | null> {
  try {
    await assertFeature(...keys);
    return null;
  } catch (error) {
    if (error instanceof ActionError) return fail(error.message, undefined, error.code);
    throw error;
  }
}
