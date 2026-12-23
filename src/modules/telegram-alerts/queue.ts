import "server-only";

import { after } from "next/server";

import type { DbOrTx } from "@/db";
import type { TelegramAlertSource } from "@/db/schema/telegram-alerts";
import { logger } from "@/lib/logger";
import { getSetting, isFeatureEnabled } from "@/modules/settings";
import { processDueTasks } from "@/server/tasks/processor";
import { enqueueTask } from "@/server/tasks/queue";

/**
 * Called inside the publication transaction of a requirement poster (first publication) or a job (going live). Imports
 * nothing from the jobs or content modules (they call it). Returns at once unless the bot, sending and the source's
 * switch are on and a bot is connected. The task is queued in a savepoint, so a failure here can never block or roll
 * back the publication. Inside a request the Telegram queue runs right after the response (after()); elsewhere the
 * task queue runs it.
 */

export const TELEGRAM_ALERT_TASK = "telegram_alerts.send";
export const TELEGRAM_QUEUE = "telegram";

const SOURCE_SWITCH = { requirement_post: "telegram_alerts.requirements", job: "telegram_alerts.jobs" } as const;

export async function queueTelegramAlert(source: { type: TelegramAlertSource; id: string }, tx: DbOrTx): Promise<void> {
  try {
    const [on, credentials] = await Promise.all([isFeatureEnabled(SOURCE_SWITCH[source.type]), getSetting("telegram_alerts.bot_credentials")]);
    // The source switch's parents are sending and bot. An empty setting = no bot connected.
    if (!on || !credentials) return;
    await tx.transaction(async (sp) => {
      await enqueueTask(TELEGRAM_ALERT_TASK, { type: source.type, id: source.id }, { tx: sp, queue: TELEGRAM_QUEUE, dedupeKey: `telegram.alert:${source.type}:${source.id}`, maxAttempts: 3 });
    });
  } catch (error) {
    logger.warn("Could not queue the Telegram job alert", { type: source.type, id: source.id, error });
    return;
  }
  try {
    after(async () => {
      try {
        const { tasks } = await import("./tasks");
        await processDueTasks({ queue: TELEGRAM_QUEUE, concurrency: 1, handlers: tasks, timeoutMs: 55_000 });
      } catch (error) {
        logger.warn("Immediate Telegram alert run failed; the task queue will retry", { type: source.type, error });
      }
    });
  } catch {
    // Not in a request scope: the worker / cron tick processes the queued task.
  }
}
