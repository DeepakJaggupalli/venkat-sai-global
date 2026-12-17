"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import type { NotificationEvent } from "./events";
import { eventRuleFormSchema, eventRuleResetSchema, resetEventRule, saveEventRule } from "./rules-service";

/** Notification rules (/admin/notifications/rules): notifications.templates, switch notifications.event_rules. */

const RULES_PATH = "/admin/notifications/rules";

export const saveEventRuleAction = createFormAction(eventRuleFormSchema, async (input) => {
  const ctx = await requireStaff("notifications.templates");
  await assertFeature("notifications.event_rules");
  const result = await saveEventRule(ctx, input);
  revalidatePath(RULES_PATH);
  return ok(undefined, result === "reset" ? "Rule saved: this message uses the standard settings" : "Rule saved");
});

export const resetEventRuleAction = createAction(eventRuleResetSchema, async ({ eventKey }) => {
  const ctx = await requireStaff("notifications.templates");
  await assertFeature("notifications.event_rules");
  const removed = await resetEventRule(ctx, eventKey as NotificationEvent);
  revalidatePath(RULES_PATH);
  return ok(undefined, removed ? "Back to the standard settings" : "This message already uses the standard settings");
});
