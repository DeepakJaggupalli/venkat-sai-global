"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { emailSettingsSchema, OWNER_REPORT_EMAIL_PATH, OWNER_REPORT_PERMISSION, OWNER_REPORT_SETTINGS_PERMISSION } from "./schemas";
import { saveEmailSettings, sendTestCopy } from "./service";

/** Monday email on / off and who gets it (settings.manage + dashboard.view). Audited by the service. */
export const saveEmailSettingsAction = createFormAction(emailSettingsSchema, async (input) => {
  const ctx = await requireStaff([OWNER_REPORT_SETTINGS_PERMISSION, OWNER_REPORT_PERMISSION]);
  await assertFeature("reports.owner_weekly");
  const { changed } = await saveEmailSettings(ctx, input);
  revalidatePath(OWNER_REPORT_EMAIL_PATH);
  return ok(undefined, changed ? "Saved" : "No changes to save");
});

/** Last week's email to the signed-in staff member only. Rate limited by the service. */
export const sendTestCopyAction = createAction(z.object({}), async () => {
  const ctx = await requireStaff(OWNER_REPORT_PERMISSION);
  const { period } = await sendTestCopy(ctx);
  return ok(undefined, `Test copy for ${period} sent to you. It arrives in a minute or two.`);
});
