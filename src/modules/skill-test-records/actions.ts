"use server";

import { revalidatePath } from "next/cache";

import { createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { TEST_RECORD_FEATURE, TEST_RECORD_PERMISSION } from "./labels";
import { testRecordFormSchema } from "./schemas";
import { saveTestRecord } from "./service";

/** Save the test record of an assessment (recruitment.assessments, assessments.test_records; re-checked in the service). */
export const saveTestRecordAction = createFormAction(testRecordFormSchema, async (input) => {
  const staff = await requireStaff(TEST_RECORD_PERMISSION);
  // Used only from /admin/assessments/[id]: also refused while the Assessment centre is off.
  await assertFeature("admin.assessments", TEST_RECORD_FEATURE);
  const { created } = await saveTestRecord(staff, input);
  revalidatePath(`/admin/assessments/${input.assessmentId}`);
  return ok(undefined, created ? "Test record saved." : "Test record updated.");
});
