"use server";

import { revalidatePath } from "next/cache";

import { createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { captionTemplatesSchema } from "./caption-templates";
import { saveCaptionTemplates } from "./captions";

/** Saves the caption template of every content type (blank or unchanged built-in text = use the built-in one). */
export const saveCaptionTemplatesAction = createFormAction(captionTemplatesSchema, async (input) => {
  const ctx = await requireStaff("settings.manage");
  await assertFeature("social.posting");
  const { changed } = await saveCaptionTemplates(ctx, input);
  revalidatePath("/admin/social/captions");
  return ok(undefined, changed.length ? `Caption templates saved (${changed.length} changed)` : "No changes to save");
});
