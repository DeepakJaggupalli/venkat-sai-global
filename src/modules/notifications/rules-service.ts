import "server-only";

import { and, asc, eq, ne } from "drizzle-orm";
import { z } from "zod";

import { SUPER_ADMIN_ROLE_KEY } from "@/config/permissions";
import { db } from "@/db";
import { notificationEventRules, roles, users } from "@/db/schema";
import { STAFF_PUSH_EVENTS } from "@/db/schema/notification-rules";
import { ActionError } from "@/lib/actions";
import { f } from "@/lib/validation";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import { getEventMeta, isNotificationEvent, listEventMeta } from "./channels";
import type { NotificationCategory, NotificationChannel, NotificationEvent } from "./events";
import { isStaffRoleEvent } from "./rules";

/**
 * Notification rules admin (/admin/notifications/rules, notifications.templates): the office's rule per event. No row =
 * the code defaults; saving only defaults removes the row. Mandatory events never store "off" for a channel.
 */

export const RULE_CHANNELS = ["in_app", "email", "sms", "whatsapp", "push"] as const;
export type RuleChannel = (typeof RULE_CHANNELS)[number];
export type RuleChoice = "default" | "on" | "off";

const STAFF_PUSH_SET: ReadonlySet<string> = new Set(STAFF_PUSH_EVENTS);
const choice = z.enum(["default", "on", "off"]).default("default");

export const eventRuleFormSchema = z.object({
  eventKey: z.string().trim().min(3).max(100).refine(isNotificationEvent, "Unknown event"),
  channel_in_app: choice,
  channel_email: choice,
  channel_sms: choice,
  channel_whatsapp: choice,
  channel_push: choice,
  staffRoleKeys: f.stringArray().pipe(z.array(z.string().min(1).max(60)).max(30)),
  respectQuietHours: f.bool(),
});
export type EventRuleFormInput = z.output<typeof eventRuleFormSchema>;

export const eventRuleResetSchema = z.object({ eventKey: z.string().trim().min(3).max(100).refine(isNotificationEvent, "Unknown event") });

export type EventRuleView = {
  eventKey: NotificationEvent;
  label: string;
  category: NotificationCategory;
  mandatory: boolean;
  defaultChannels: readonly NotificationChannel[];
  staffEvent: boolean;
  pushEvent: boolean;
  choices: Record<RuleChannel, RuleChoice>;
  staffRoleKeys: string[];
  respectQuietHours: boolean;
  saved: boolean;
  updatedAt: Date | null;
  updatedBy: string | null;
};

function assertTemplates(ctx: StaffContext): void {
  if (!staffCan(ctx, "notifications.templates")) throw new ActionError("You do not have permission to change notification rules.");
}

const toChoice = (value: boolean | null | undefined): RuleChoice => (value === true ? "on" : value === false ? "off" : "default");
const fromChoice = (value: RuleChoice): boolean | null => (value === "on" ? true : value === "off" ? false : null);

/** Every event with its rule (or the defaults), in catalogue order. */
export async function listEventRules(ctx: StaffContext): Promise<EventRuleView[]> {
  assertTemplates(ctx);
  const rows = await db
    .select({ rule: notificationEventRules, updatedBy: users.displayName })
    .from(notificationEventRules)
    .leftJoin(users, eq(users.id, notificationEventRules.updatedByUserId));
  const byKey = new Map(rows.map((r) => [r.rule.eventKey, r]));
  return listEventMeta().map((meta) => {
    const saved = byKey.get(meta.key);
    const row = saved?.rule;
    return {
      eventKey: meta.key,
      label: meta.label,
      category: meta.category,
      mandatory: meta.mandatory,
      defaultChannels: meta.defaultChannels,
      staffEvent: isStaffRoleEvent(meta.key),
      pushEvent: STAFF_PUSH_SET.has(meta.key),
      choices: {
        in_app: toChoice(row?.inApp),
        email: toChoice(row?.email),
        sms: toChoice(row?.sms),
        whatsapp: toChoice(row?.whatsapp),
        push: toChoice(row?.push),
      },
      staffRoleKeys: row?.staffRoleKeys ?? [],
      respectQuietHours: row?.respectQuietHours ?? true,
      saved: Boolean(row),
      updatedAt: row?.updatedAt ?? null,
      updatedBy: saved?.updatedBy ?? null,
    };
  });
}

/** Staff roles a rule can name (super admins always receive staff alerts, so they are not offered). */
export async function listStaffRoleOptions(): Promise<{ value: string; label: string }[]> {
  const rows = await db
    .select({ key: roles.key, name: roles.name })
    .from(roles)
    .where(and(eq(roles.scope, "platform"), ne(roles.key, SUPER_ADMIN_ROLE_KEY)))
    .orderBy(asc(roles.name));
  return rows.map((r) => ({ value: r.key, label: r.name }));
}

/** Save one event's rule. Returns "saved" or "reset" (only defaults left, the row is removed). */
export async function saveEventRule(ctx: StaffContext, input: EventRuleFormInput): Promise<"saved" | "reset"> {
  assertTemplates(ctx);
  const event = getEventMeta(input.eventKey as NotificationEvent);
  const locked = (value: RuleChoice) => (event.mandatory && value === "off" ? null : fromChoice(value));
  const values = {
    inApp: locked(input.channel_in_app),
    email: locked(input.channel_email),
    sms: locked(input.channel_sms),
    whatsapp: locked(input.channel_whatsapp),
    push: STAFF_PUSH_SET.has(event.key) ? locked(input.channel_push) : null,
    staffRoleKeys: [] as string[],
    respectQuietHours: event.mandatory ? true : input.respectQuietHours,
  };
  if (isStaffRoleEvent(event.key) && input.staffRoleKeys.length) {
    const known = new Set((await listStaffRoleOptions()).map((r) => r.value));
    const unknown = input.staffRoleKeys.filter((k) => !known.has(k));
    if (unknown.length) throw new ActionError("Choose roles from the list.", { fieldErrors: { staffRoleKeys: ["Choose roles from the list"] } });
    values.staffRoleKeys = [...new Set(input.staffRoleKeys)].sort();
  }
  const allDefault =
    values.inApp === null && values.email === null && values.sms === null && values.whatsapp === null && values.push === null && !values.staffRoleKeys.length && values.respectQuietHours;

  return db.transaction(async (tx) => {
    if (allDefault) {
      await tx.delete(notificationEventRules).where(eq(notificationEventRules.eventKey, event.key));
    } else {
      await tx
        .insert(notificationEventRules)
        .values({ eventKey: event.key, ...values, updatedByUserId: ctx.user.id })
        .onConflictDoUpdate({ target: notificationEventRules.eventKey, set: { ...values, updatedByUserId: ctx.user.id, updatedAt: new Date() } });
    }
    await audit({
      action: "notification_rule.saved",
      entityType: "notification_event_rule",
      entityId: event.key,
      metadata: { eventKey: event.key, ...values, reset: allDefault },
      actorUserId: ctx.user.id,
      actorType: "staff",
      tx,
    });
    return allDefault ? "reset" : "saved";
  });
}

/** Back to the code defaults for one event (the row is removed). */
export async function resetEventRule(ctx: StaffContext, eventKey: NotificationEvent): Promise<boolean> {
  assertTemplates(ctx);
  return db.transaction(async (tx) => {
    const removed = await tx.delete(notificationEventRules).where(eq(notificationEventRules.eventKey, eventKey)).returning({ key: notificationEventRules.eventKey });
    if (!removed.length) return false;
    await audit({
      action: "notification_rule.saved",
      entityType: "notification_event_rule",
      entityId: eventKey,
      metadata: { eventKey, reset: true },
      actorUserId: ctx.user.id,
      actorType: "staff",
      tx,
    });
    return true;
  });
}
