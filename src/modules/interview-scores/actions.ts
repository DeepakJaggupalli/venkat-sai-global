"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { BOOKING_OUTCOME_LABELS } from "@/modules/bookings/schemas";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { SCORES_FEATURES, SCORES_PERMISSION, scoresAdminPath } from "./constants";
import { candidateLabel, scoreSaveResult } from "./rules";
import { applyDecisionSchema, criteriaFormSchema, sheetIdSchema, slotIdSchema, staffScoreFormSchema, type ScoreSaveResult } from "./schemas";
import { applyDecision, currentLink, saveCriteria, saveStaffScore, shareSheet, stopSheet } from "./service";

/** Staff actions: recruitment.assessments and both switches, checked here and again in the service. */
async function staff() {
  const ctx = await requireStaff(SCORES_PERMISSION);
  await assertFeature(...SCORES_FEATURES);
  return ctx;
}

/** The day page (its card), the score sheets page and the requirement pages (their card). Ids come from the service. */
function revalidate(slotId: string): void {
  revalidatePath(`/admin/bookings/${slotId}`);
  revalidatePath(scoresAdminPath(slotId));
  revalidatePath("/admin/requirements/[id]", "page");
}

export const saveCriteriaAction = createFormAction(criteriaFormSchema, async (input) => {
  const { created } = await saveCriteria(await staff(), input);
  revalidate(input.slotId);
  return ok(undefined, created ? "Score sheet set up. Share the link with the employer when you are ready." : "Criteria saved.");
});

export const shareSheetAction = createAction(slotIdSchema, async ({ slotId }) => {
  const { again, url, expiresAt } = await shareSheet(await staff(), slotId);
  revalidate(slotId);
  return ok({ url, expiresAt }, again ? "New link ready. The old link no longer works." : "Link ready. Copy it and send it to the interviewer.");
});

/** For CopyLinkButton: the same link every time while it works. */
export const sheetLinkAction = createAction(sheetIdSchema, async ({ sheetId }) => ok(await currentLink(await staff(), sheetId)));

export const stopSheetAction = createAction(sheetIdSchema, async ({ sheetId }) => {
  const { slotId } = await stopSheet(await staff(), sheetId);
  revalidate(slotId);
  return ok(undefined, "Link stopped. Every copy of it no longer works.");
});

/** Staff typing in a paper sheet. */
export const saveStaffScoreAction = createFormAction(staffScoreFormSchema, async (input) => {
  const saved = await saveStaffScore(await staff(), input);
  revalidate(saved.slotId);
  return ok<ScoreSaveResult>(scoreSaveResult(saved, false), `${candidateLabel(saved.number)} saved.`);
});

export const applyDecisionAction = createAction(applyDecisionSchema, async (input) => {
  const { slotId, decision, cv } = await applyDecision(await staff(), input);
  revalidate(slotId);
  const cvText = cv ? (cv.moved ? ` CV ${cv.code} moved to Selected.` : ` CV ${cv.code} was not moved: ${cv.reason}`) : "";
  return ok(undefined, `Booking result set to ${BOOKING_OUTCOME_LABELS[decision]}.${cvText}`);
});
