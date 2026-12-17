"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createFormAction, ok } from "@/lib/actions";
import { f } from "@/lib/validation";
import { handleCheckin } from "@/modules/checkins/service";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

export const handleCheckinAction = createFormAction(z.object({ id: f.uuid(), note: f.text({ max: 1000, label: "What you did" }) }), async ({ id, note }) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("ops.worker_checkins");
  await handleCheckin(ctx, id, note);
  revalidatePath("/admin/checkins");
  revalidatePath("/admin");
  return ok(undefined, "Marked as handled.");
});
