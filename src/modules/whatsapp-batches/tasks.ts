import type { TaskHandlers } from "@/server/tasks/types";

/**
 * whatsapp_batches.daily: closes batches left open for 14 days and deletes batches (with their recipients, the
 * WhatsApp contact history) older than whatsapp_batches.keep_days. Runs while the switch is off too: retention must
 * not stop. Opt-outs are kept.
 */
export const tasks: TaskHandlers = {
  "whatsapp_batches.daily": async (_payload, ctx) => {
    const { runWhatsappBatchesDaily } = await import("./service");
    const summary = await runWhatsappBatchesDaily();
    ctx.log("whatsapp_batches.daily finished", summary);
  },
};
