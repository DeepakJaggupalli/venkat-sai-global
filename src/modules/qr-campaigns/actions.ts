"use server";

import { revalidatePath } from "next/cache";

import type { QrCampaignStatus } from "@/db/schema/qr-campaigns";
import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { campaignAdminPath, QR_CAMPAIGNS_EDIT, QR_CAMPAIGNS_FEATURE, QR_CAMPAIGNS_PATH } from "./labels";
import { campaignFormSchema, campaignStatusSchema } from "./schemas";
import { createCampaign, setCampaignStatus, updateCampaign } from "./service";

/** Server Actions of the QR campaign tracker: switch → content.edit → service (which checks again) → refresh. */

const STATUS_MESSAGES: Record<QrCampaignStatus, string> = {
  active: "Campaign is active. The link counts again.",
  paused: "Campaign paused. The link still opens the page but counts nothing.",
  ended: "Campaign ended. The link still opens the page but counts nothing.",
};

async function authorize() {
  await assertFeature(QR_CAMPAIGNS_FEATURE);
  return requireStaff(QR_CAMPAIGNS_EDIT);
}

/** New campaign, or an edit when `id` is sent. Returns `id` so the new-campaign form opens the campaign. */
export const saveCampaignAction = createFormAction(campaignFormSchema, async (input) => {
  const ctx = await authorize();
  if (input.id) {
    const saved = await updateCampaign(ctx, { ...input, id: input.id });
    revalidatePath(QR_CAMPAIGNS_PATH);
    revalidatePath(campaignAdminPath(saved.id));
    return ok(saved, "Campaign saved.");
  }
  const created = await createCampaign(ctx, input);
  revalidatePath(QR_CAMPAIGNS_PATH);
  return ok(created, `Campaign created. Its short link is /q/${created.code}.`);
});

export const setCampaignStatusAction = createAction(campaignStatusSchema, async (input) => {
  const ctx = await authorize();
  const saved = await setCampaignStatus(ctx, input);
  revalidatePath(QR_CAMPAIGNS_PATH);
  revalidatePath(campaignAdminPath(saved.id));
  return ok(saved, STATUS_MESSAGES[saved.status]);
});
