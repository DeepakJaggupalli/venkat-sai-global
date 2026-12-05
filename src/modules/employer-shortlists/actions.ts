"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { MANAGE_PERMISSIONS, SHORTLIST_FEATURE } from "./constants";
import {
  addPeopleSchema,
  consentSchema,
  createShortlistSchema,
  cvCopySchema,
  extendSchema,
  itemIdSchema,
  itemUpdateSchema,
  shareSchema,
  shortlistIdSchema,
  shortlistUpdateSchema,
} from "./schemas";
import {
  addPeople,
  clearCvCopy,
  confirmConsent,
  createShortlist,
  currentLink,
  deleteDraftShortlist,
  emailShortlistLink,
  extendShortlist,
  removeItem,
  setCvCopy,
  shareShortlist,
  stopShortlist,
  updateItem,
  updateShortlist,
} from "./service";

/** Staff actions: requirements.view + recruitment.manage and the switch, checked here and again in the service. */
async function staff() {
  const ctx = await requireStaff([...MANAGE_PERMISSIONS]);
  await assertFeature(SHORTLIST_FEATURE);
  return ctx;
}

/** The requirement page (its Shortlists card) and the builder page. Ids come from the service, never the form. */
function revalidate(requirementId: string, shortlistId?: string): void {
  revalidatePath(`/admin/requirements/${requirementId}`);
  if (shortlistId) revalidatePath(`/admin/requirements/${requirementId}/shortlists/${shortlistId}`);
}

export const createShortlistAction = createFormAction(createShortlistSchema, async (input) => {
  const { id, requirementId } = await createShortlist(await staff(), input);
  revalidate(requirementId);
  return ok({ id }, "Shortlist created. Add people next.");
});

export const updateShortlistFormAction = createFormAction(shortlistUpdateSchema, async (input) => {
  const { requirementId } = await updateShortlist(await staff(), input);
  revalidate(requirementId, input.id);
  return ok(undefined, "Shortlist saved.");
});

export const addShortlistPeopleFormAction = createFormAction(addPeopleSchema, async (input) => {
  const { requirementId, added, skipped } = await addPeople(await staff(), input);
  revalidate(requirementId, input.shortlistId);
  return ok(undefined, `${added} ${added === 1 ? "person" : "people"} added.${skipped ? ` ${skipped} already on the shortlist.` : ""} Confirm that each one agreed before you share.`);
});

export const updateShortlistItemFormAction = createFormAction(itemUpdateSchema, async (input) => {
  const { requirementId, shortlistId } = await updateItem(await staff(), input);
  revalidate(requirementId, shortlistId);
  return ok(undefined, "Card saved.");
});

export const confirmShortlistConsentFormAction = createFormAction(consentSchema, async (input) => {
  const { requirementId, shortlistId } = await confirmConsent(await staff(), input);
  revalidate(requirementId, shortlistId);
  return ok(undefined, "Agreement recorded.");
});

export const setShortlistCvCopyFormAction = createFormAction(cvCopySchema, async (input) => {
  const { requirementId, shortlistId } = await setCvCopy(await staff(), input);
  revalidate(requirementId, shortlistId);
  return ok(undefined, "CV copy saved. Download the PDF to check what the employer gets.");
});

export const clearShortlistCvCopyAction = createAction(itemIdSchema, async ({ id }) => {
  const { requirementId, shortlistId } = await clearCvCopy(await staff(), id);
  revalidate(requirementId, shortlistId);
  return ok(undefined, "CV copy removed.");
});

export const removeShortlistItemAction = createAction(itemIdSchema, async ({ id }) => {
  const { requirementId, shortlistId } = await removeItem(await staff(), id);
  revalidate(requirementId, shortlistId);
  return ok(undefined, "Person removed from the shortlist.");
});

export const shareShortlistFormAction = createFormAction(shareSchema, async (input) => {
  const { requirementId, again, url, expiresAt } = await shareShortlist(await staff(), input);
  revalidate(requirementId, input.id);
  return ok({ url, expiresAt }, again ? "New link ready. The old link no longer works." : "Link ready. Copy it below and send it to the employer.");
});

export const extendShortlistFormAction = createFormAction(extendSchema, async (input) => {
  const { requirementId, capped } = await extendShortlist(await staff(), input);
  revalidate(requirementId, input.id);
  return ok(undefined, capped ? "Link extended up to its 90-day limit." : "Link extended. The link itself has not changed.");
});

/** For CopyLinkButton: the same link every time. */
export const shortlistLinkAction = createAction(shortlistIdSchema, async ({ id }) => ok(await currentLink(await staff(), id)));

export const emailShortlistLinkAction = createAction(shortlistIdSchema, async ({ id }) => {
  const { requirementId, email } = await emailShortlistLink(await staff(), id);
  revalidate(requirementId, id);
  return ok(undefined, `Link emailed to ${email}.`);
});

export const stopShortlistAction = createAction(shortlistIdSchema, async ({ id }) => {
  const { requirementId } = await stopShortlist(await staff(), id);
  revalidate(requirementId, id);
  return ok(undefined, "Link stopped. Every copy of it no longer works.");
});

export const deleteShortlistAction = createAction(shortlistIdSchema, async ({ id }) => {
  const { requirementId } = await deleteDraftShortlist(await staff(), id);
  revalidate(requirementId);
  redirect(`/admin/requirements/${requirementId}`);
});
