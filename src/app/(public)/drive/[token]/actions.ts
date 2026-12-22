"use server";

import { createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { driveSignupSchema } from "@/modules/campus-drives/schemas";
import { submitDriveSignup } from "@/modules/campus-drives/service";
import type { SignupResult } from "@/modules/campus-drives/types";
import { assertFeature } from "@/modules/settings/feature-gate";

/** A student signs up for a campus drive from its link (no account). Age, consent, honeypot and limits: the service. */
export const driveSignupAction = createFormAction<typeof driveSignupSchema, SignupResult>(driveSignupSchema, async (input) => {
  await assertFeature("ops.campus_drives", "site.campus_drive_signup");
  const meta = await getRequestMeta();
  return ok(await submitDriveSignup(input, { ipHash: meta.ipHash }));
});
