"use server";

import { requireOnboardedCandidate } from "@/app/talent/_lib/guard";
import { getLocale } from "@/i18n/server";
import { ActionError, createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { linkSalaryAnswerSchema, portalSalaryAnswerSchema, resolveSalaryCheckSchema, staffSalaryAnswerSchema } from "./schemas";
import { answerSalaryCheckAsWorker, answerSalaryCheckByLink, recordSalaryAnswer, resolveSalaryCheck } from "./service";

/*
 * No revalidatePath here (same reason as the contract-check actions). The worker forms swap to their thank-you state,
 * and a revalidating action would send the re-rendered page, which drops that state before the worker sees it. The
 * staff forms disappear once they succeed (a resolved item leaves the Problems list; the CV card swaps the form for
 * the result), so ActionForm shows its toast and then refreshes the page. Every page that shows salary checks is
 * dynamic and loads fresh when opened.
 */

/** The worker's private salary page (no sign-in: the check-in code is the credential). */
export const answerSalaryByLinkAction = createFormAction(linkSalaryAnswerSchema, async (input) => {
  await assertFeature("ops.worker_checkins", "ops.salary_checks");
  const meta = await getRequestMeta();
  return ok(await answerSalaryCheckByLink(input.code, { month: input.month, answer: input.salaryAnswer, comment: input.salaryComment, lang: input.lang ?? null }, { ipHash: meta.ipHash }));
});

/** People Portal home card: the CV must carry the account's verified phone (checked in the service). */
export const answerMySalaryCheckAction = createFormAction(portalSalaryAnswerSchema, async (input) => {
  await assertFeature("ops.worker_checkins", "ops.salary_checks");
  const { user, gate } = await requireOnboardedCandidate();
  // Children are never placed abroad, so they are never asked (the home page hides the card too).
  if (gate.minor) throw new ActionError("This is not available for your account.", { code: "forbidden" });
  const result = await answerSalaryCheckAsWorker(user, { cvSubmissionId: input.cvSubmissionId, month: input.month, answer: input.salaryAnswer, comment: input.salaryComment }, await getLocale());
  return ok(result);
});

export const recordSalaryAnswerAction = createFormAction(staffSalaryAnswerSchema, async (input) => {
  await assertFeature("ops.worker_checkins", "ops.salary_checks");
  const ctx = await requireStaff("candidates.manage");
  await recordSalaryAnswer(ctx, input);
  return ok(undefined, "Answer recorded.");
});

/** No switch check: items still open when the checks are switched off can be closed. */
export const resolveSalaryCheckAction = createFormAction(resolveSalaryCheckSchema, async (input) => {
  const ctx = await requireStaff("candidates.manage");
  await resolveSalaryCheck(ctx, input);
  return ok(undefined, "Marked as resolved.");
});
