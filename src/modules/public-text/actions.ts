"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { endPreview, startPreview } from "./preview";
import { saveTextSchema, scopeOnlySchema, textRefSchema } from "./schemas";
import { PUBLIC_TEXT_ADMIN_PATH } from "./scopes";
import { discardDraft, publishScopeDrafts, publishText, revertText, saveDraft, type TextWrite } from "./service";

/** Website text actions (/admin/content/text): authorise → validate → service → revalidate. */

function refresh(write: TextWrite): void {
  for (const path of write.paths) revalidatePath(path);
  revalidatePath(PUBLIC_TEXT_ADMIN_PATH, "layout");
}

export const saveTextAction = createFormAction(saveTextSchema, async ({ intent, value, ...ref }) => {
  const ctx = await requireStaff(intent === "publish" ? "content.publish" : "content.edit");
  await assertFeature("site.text_overrides");
  if (intent === "publish") {
    refresh(await publishText(ctx, ref, value));
    return ok(undefined, "Published. The page shows the new text now.");
  }
  refresh(await saveDraft(ctx, ref, value));
  return ok(undefined, "Draft saved. Only staff see it, in Preview drafts.");
});

export const publishDraftAction = createAction(textRefSchema, async (ref) => {
  const ctx = await requireStaff("content.publish");
  await assertFeature("site.text_overrides");
  refresh(await publishText(ctx, ref));
  return ok(undefined, "Draft published.");
});

export const publishScopeAction = createAction(scopeOnlySchema, async ({ scope }) => {
  const ctx = await requireStaff("content.publish");
  await assertFeature("site.text_overrides");
  const result = await publishScopeDrafts(ctx, scope);
  refresh(result);
  return ok(undefined, result.count === 1 ? "1 draft published." : `${result.count} drafts published.`);
});

export const revertTextAction = createAction(textRefSchema, async (ref) => {
  const ctx = await requireStaff("content.publish");
  await assertFeature("site.text_overrides");
  refresh(await revertText(ctx, ref));
  return ok(undefined, "Back to the original text.");
});

export const discardDraftAction = createAction(textRefSchema, async (ref) => {
  const ctx = await requireStaff("content.publish");
  await assertFeature("site.text_overrides");
  refresh(await discardDraft(ctx, ref));
  return ok(undefined, "Draft discarded.");
});

export const startPreviewAction = createAction(z.object({}), async () => {
  const ctx = await requireStaff("content.view");
  await assertFeature("site.text_overrides", "site.text_preview");
  const until = await startPreview(ctx);
  revalidatePath(PUBLIC_TEXT_ADMIN_PATH, "layout");
  return ok(undefined, `Preview is on until ${formatDateTime(until, { timeZone: ctx.user.timezone ?? env().DEFAULT_TIMEZONE })}. Open the page to see your drafts.`);
});

export const endPreviewAction = createAction(z.object({}), async () => {
  await requireStaff("content.view");
  await endPreview();
  revalidatePath(PUBLIC_TEXT_ADMIN_PATH, "layout");
  return ok(undefined, "Preview ended. You see the published text again.");
});
