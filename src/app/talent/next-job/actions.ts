"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { translateWorkerResult } from "@/components/returning-workers/labels";
import { getT } from "@/i18n/server";
import { ActionError, createAction, createFormAction, ok, type ActionResult, type ActionState } from "@/lib/actions";
import { requireCandidate } from "@/modules/candidates/guard";
import { NEXT_JOB_PATH } from "@/modules/returning-workers/rules";
import { workerReturnSchema } from "@/modules/returning-workers/schemas";
import { reportReturnAsWorker, withdrawReturnAsWorker, type WorkerReportResult } from "@/modules/returning-workers/service";
import { assertFeature } from "@/modules/settings/feature-gate";

import { requireOnboardedCandidate } from "../_lib/guard";

/**
 * The worker's own return in the People Portal. Adults only; the placement is found by the account's VERIFIED phone
 * number in the service, never taken from the form. Results come back in the worker's language.
 */

function revalidate(): void {
  revalidatePath(NEXT_JOB_PATH);
  revalidatePath("/talent");
  revalidatePath("/admin/returning-workers");
}

const report = createFormAction(workerReturnSchema, async (input) => {
  await assertFeature("ops.returning_workers");
  const { user, gate } = await requireOnboardedCandidate();
  if (gate.minor) throw new ActionError("errors.minor", { code: "minor" });
  const result = await reportReturnAsWorker(user, input);
  // No revalidatePath here: any revalidation re-renders the page inside this response, which swaps the form for the
  // status card before the form can toast. The form refreshes the page itself after the toast (NextJobForm onSuccess);
  // the pages involved are all dynamic, so nothing else is cached.
  const t = await getT("worker-return");
  return ok(result, t(result.status === "available" ? "toast.saved" : "toast.savedAbroad"));
});

export async function reportMyReturnAction(prev: ActionState<WorkerReportResult>, formData: FormData): Promise<ActionResult<WorkerReportResult>> {
  return translateWorkerResult(await report(prev, formData), await getT("worker-return"));
}

/** "I do not need a job now" only reduces processing: no age gate, and it works while the switch is off. */
const withdraw = createAction(z.undefined(), async () => {
  const { user } = await requireCandidate();
  await withdrawReturnAsWorker(user);
  revalidate();
  const t = await getT("worker-return");
  return ok(undefined, t("toast.withdrawn"));
});

export async function withdrawMyReturnAction(): Promise<ActionResult> {
  return translateWorkerResult(await withdraw(undefined), await getT("worker-return"));
}
