"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { connectBotSchema } from "./schemas";
import { connectBot, disconnectBot } from "./service";

/**
 * Telegram job alerts actions (settings.manage; the switch telegram_alerts.bot must be on). Pausing and resuming all
 * sending reuses setFlagEnabledAction (settings.flags). Results never contain the token or the secret.
 */

const PAGE = "/admin/telegram-alerts";

export const connectTelegramBotAction = createFormAction(connectBotSchema, async ({ botToken }) => {
  await assertFeature("telegram_alerts.bot");
  const ctx = await requireStaff("settings.manage");
  const { botUsername } = await connectBot(ctx, botToken);
  revalidatePath(PAGE);
  return ok(undefined, `Bot connected as @${botUsername}`);
});

export const disconnectTelegramBotAction = createAction(z.object({}), async () => {
  await assertFeature("telegram_alerts.bot");
  const ctx = await requireStaff("settings.manage");
  await disconnectBot(ctx);
  revalidatePath(PAGE);
  return ok(undefined, "Bot disconnected. No alerts are sent until it is connected again.");
});
