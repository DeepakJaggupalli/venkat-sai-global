import "server-only";

import { z } from "zod";

import { STAFF_PUSH_EVENTS } from "@/db/schema/notification-rules";
import { isFeatureEnabled } from "@/modules/settings";
import type { TaskHandlers } from "@/server/tasks/types";

import { sendRequirementAlert } from "./service";
import { sendStaffAlert } from "./staff-alerts";

export const REQUIREMENT_ALERT_TASK = "push.requirement_published";
/** Staff phone alert for one dispatched event (queued by queueStaffAlert, queue.ts). */
export const STAFF_ALERT_TASK = "push.staff_alert";

const staffAlertPayloadSchema = z.object({
  userIds: z.array(z.uuid()).min(1).max(20_000),
  event: z.enum(STAFF_PUSH_EVENTS),
  code: z.string().max(60).nullish(),
  link: z.string().max(2000).nullish(),
});

/** Own queue, so the request that published a poster can run just this task right after its response. */
export const PUSH_QUEUE = "push";

/**
 * push.requirement_published { entryId } — queued by queueRequirementAlert() when a requirement poster is first
 * published (any path: phone publish, editor, approval, schedule). Sends the alert to matching subscribers; nothing is
 * sent while Browser push alerts (site.push_alerts) is off.
 */
export const tasks: TaskHandlers = {
  [REQUIREMENT_ALERT_TASK]: async (payload, ctx) => {
    const entryId = typeof payload.entryId === "string" ? payload.entryId : null;
    if (!entryId) return;
    if (!(await isFeatureEnabled("site.push_alerts"))) {
      ctx.log("Requirement push alert skipped: Browser push alerts is off", { entryId });
      return;
    }
    const counts = await sendRequirementAlert(entryId);
    ctx.log("Requirement push alert sent", counts);
  },
  /** push.staff_alert { userIds, event, code, link }: the event's staff phone alert (codes only, never names or numbers). */
  [STAFF_ALERT_TASK]: async (payload, ctx) => {
    const parsed = staffAlertPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.log("Staff phone alert payload rejected", { issues: parsed.error.issues.length });
      return;
    }
    const { userIds, event, code, link } = parsed.data;
    const counts = await sendStaffAlert(userIds, event, { code: code ?? null, link: link ?? null });
    ctx.log("Staff phone alert sent", { event, ...counts });
  },
};
