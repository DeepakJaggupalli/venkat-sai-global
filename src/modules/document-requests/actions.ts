"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { personHref, requestSubject } from "./queries";
import { adminRequestHref, ADMIN_PATH, PORTAL_PATH } from "./rules";
import { addItemsSchema, bulkFromRequirementSchema, createRequestSchema, requestIdSchema, reviewSchema, type ReviewInput } from "./schemas";
import { addItems, copyLink, createDocumentRequest, createFromRequirement, issueNewLink, reviewItem, stopLink } from "./service";

/**
 * Staff actions for document requests (the CV and profile cards, the request page, the bulk page). Each checks the
 * switch and candidates.manage; the service checks the permissions and the request again.
 */

async function revalidateRequest(id: string): Promise<void> {
  revalidatePath(ADMIN_PATH);
  revalidatePath(adminRequestHref(id));
  revalidatePath(PORTAL_PATH);
  const found = await requestSubject(id);
  if (found) revalidatePath(personHref(found.subject));
  if (found?.requirementId) revalidatePath(`/admin/requirements/${found.requirementId}`);
}

async function staff() {
  await assertFeature("ops.document_requests");
  return requireStaff("candidates.manage");
}

export const createDocumentRequestAction = createFormAction(createRequestSchema, async (input) => {
  const ctx = await staff();
  const result = await createDocumentRequest(ctx, input);
  await revalidateRequest(result.id);
  return ok(
    { id: result.id },
    result.merged ? `Added ${result.added} document${result.added === 1 ? "" : "s"} to the open request ${result.code}.` : `Request ${result.code} made. Send the link on WhatsApp.`,
  );
});

export const createFromRequirementAction = createFormAction(bulkFromRequirementSchema, async (input) => {
  const ctx = await staff();
  const r = await createFromRequirement(ctx, input);
  revalidatePath(ADMIN_PATH);
  revalidatePath(`/admin/requirements/${input.requirementId}`);
  const skipped = [r.skippedMinor ? `${r.skippedMinor} under 18` : null, r.skippedNoPerson ? `${r.skippedNoPerson} not possible (closed profile or too many documents)` : null].filter(Boolean).join(", ");
  return ok({ requirementId: input.requirementId }, `${r.created} new request${r.created === 1 ? "" : "s"}, ${r.merged} added to open ones${skipped ? `; skipped: ${skipped}` : ""}.`);
});

export const addItemsAction = createFormAction(addItemsSchema, async (input) => {
  const ctx = await staff();
  const r = await addItems(ctx, input);
  await revalidateRequest(r.id);
  return ok(undefined, r.added ? `Added ${r.added} document${r.added === 1 ? "" : "s"}. The link time started again.` : "Those documents are already on the request.");
});

async function review(input: ReviewInput) {
  const ctx = await staff();
  const r = await reviewItem(ctx, input);
  await revalidateRequest(r.requestId);
  const done = r.completed ? " Every document is in: the request is complete." : "";
  const said = { accepted: "Accepted and added to the documents.", ask_again: "Returned. The person sees your reason on their page.", not_needed: "Marked as not needed." } as const;
  return ok(undefined, `${said[r.status as keyof typeof said] ?? "Saved."}${done}`);
}

/** Ask again (the form with the reason). */
export const reviewItemAction = createFormAction(reviewSchema, review);

/** Accept and Not needed (one-click buttons). */
export const decideItemAction = createAction(reviewSchema, review);

export const stopLinkAction = createAction(requestIdSchema, async ({ id }) => {
  const ctx = await staff();
  await stopLink(ctx, id);
  await revalidateRequest(id);
  return ok(undefined, "The link is stopped. It does not work any more.");
});

export const newLinkAction = createAction(requestIdSchema, async ({ id }) => {
  const ctx = await staff();
  await issueNewLink(ctx, id);
  await revalidateRequest(id);
  return ok(undefined, "New link made. Earlier links stopped working; send the new one.");
});

export const copyLinkAction = createAction(requestIdSchema, async ({ id }) => {
  const ctx = await staff();
  return ok(await copyLink(ctx, id));
});
