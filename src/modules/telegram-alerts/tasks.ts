import "server-only";

import { and, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { TELEGRAM_ALERT_SOURCES, telegramAlertSends, telegramSubscribers } from "@/db/schema/telegram-alerts";
import type { TaskHandlers } from "@/server/tasks/types";

import { TELEGRAM_ALERT_TASK } from "./queue";
import { sendTelegramAlert } from "./send";

export const TELEGRAM_CLEANUP_TASK = "telegram_alerts.cleanup";

/** Alert records are kept 90 days; workers who stopped or blocked the bot are deleted 30 days later. */
const SENDS_KEEP_DAYS = 90;
const STOPPED_KEEP_DAYS = 30;

const sendPayloadSchema = z.object({ type: z.enum(TELEGRAM_ALERT_SOURCES), id: z.uuid() });

export const tasks: TaskHandlers = {
  /** telegram_alerts.send { type, id }: queued by queueTelegramAlert. Re-checks every switch and the item. */
  [TELEGRAM_ALERT_TASK]: async (payload, ctx) => {
    const parsed = sendPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.log("Telegram job alert payload rejected", { issues: parsed.error.issues.length });
      return;
    }
    const counts = await sendTelegramAlert(parsed.data.type, parsed.data.id);
    if (!counts) {
      ctx.log("Telegram job alert skipped: a switch is off, no bot is connected or the item is no longer public", { type: parsed.data.type });
      return;
    }
    ctx.log("Telegram job alert sent", { type: parsed.data.type, ...counts });
  },
  /** telegram_alerts.cleanup (daily, always runs: data minimisation). */
  [TELEGRAM_CLEANUP_TASK]: async (_payload, ctx) => {
    const sends = await db
      .delete(telegramAlertSends)
      .where(lt(telegramAlertSends.createdAt, sql`now() - make_interval(days => ${SENDS_KEEP_DAYS})`))
      .returning({ id: telegramAlertSends.id });
    const subscribers = await db
      .delete(telegramSubscribers)
      .where(and(inArray(telegramSubscribers.status, ["stopped", "blocked"]), lt(telegramSubscribers.stoppedAt, sql`now() - make_interval(days => ${STOPPED_KEEP_DAYS})`)))
      .returning({ id: telegramSubscribers.id });
    ctx.log("Telegram job alert records cleaned up", { sends: sends.length, subscribers: subscribers.length });
  },
};
