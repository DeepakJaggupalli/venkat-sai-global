"use server";

import { revalidatePath } from "next/cache";

import { createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { saveSocialChoiceAsStaff, saveSocialDefaults, SOCIAL_CONTENT_TYPE_PERMISSION, socialChoiceSchema, socialDefaultsSchema, SOCIAL_TICK_CHANNEL_LABELS } from "./choices";
import { socialItemAdminPath } from "./item-status";

/**
 * "Also post to" actions (x4). The Posted to card's tick form needs the item's own permission (content.edit for CMS
 * items, announcements.manage, candidates.manage, training.manage); the defaults page needs settings.manage. The
 * services check both again and re-read the item from the database.
 */

export const saveSocialChoiceAction = createFormAction(socialChoiceSchema, async (input) => {
  await assertFeature("social.posting", "social.publish_ticks");
  const ctx = await requireStaff(SOCIAL_CONTENT_TYPE_PERMISSION[input.sourceType]);
  const saved = await saveSocialChoiceAsStaff(ctx, input);
  revalidatePath(socialItemAdminPath({ type: input.sourceType, id: input.sourceId }));
  return ok(undefined, saved.length ? `It will also be posted to ${saved.map((c) => SOCIAL_TICK_CHANNEL_LABELS[c]).join(", ")}.` : "It will not be posted anywhere else.");
});

export const saveSocialDefaultsAction = createFormAction(socialDefaultsSchema, async (input) => {
  await assertFeature("social.posting");
  const ctx = await requireStaff("settings.manage");
  await saveSocialDefaults(ctx, input);
  revalidatePath("/admin/social/defaults");
  return ok(undefined, "Default channels saved.");
});
