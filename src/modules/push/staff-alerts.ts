import "server-only";

import { and, arrayContains, asc, desc, eq, inArray, sql } from "drizzle-orm";

import { SUPER_ADMIN_ROLE_KEY, type PlatformPermission } from "@/config/permissions";
import { db, type DbOrTx } from "@/db";
import { notificationEventRules, pushSubscriptions, roles, staffPushChoices, userRoles, users } from "@/db/schema";
import { STAFF_PUSH_EVENTS, type StaffPushEvent } from "@/db/schema/notification-rules";
import { ActionError } from "@/lib/actions";
import { integrations } from "@/lib/env";
import { logger } from "@/lib/logger";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureForEvent } from "@/modules/notifications/event-features";
import { getSetting, isFeatureEnabled } from "@/modules/settings";

import type { PushMessage } from "./alerts";
import type { StaffPushSubscribeInput } from "./schemas";
import { sendOne, type SendOutcome } from "./service";

/**
 * Staff phone alerts (notifications.staff_push): each staff member turns on Web Push on their own phones
 * (push_subscriptions rows with topic "staff_alerts" and their user id) and picks events (staff_push_choices). Alerts
 * go out after the event's notification is dispatched (notifications/rules.ts → queue.ts → task push.staff_alert).
 * Lock screens show alerts, so the text is the event and a reference code only: never a name, phone number or message.
 * Who may get an event is checked when the person picks it AND when the alert is sent (their permission then).
 */

const STAFF_TOPIC = "staff_alerts";
const SEND_CONCURRENCY = 10;
const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9/_-]{0,39}$/;

/** The permission each event's own staff notification needs (as its notifyStaff call). */
export const STAFF_PUSH_PERMISSIONS: Record<StaffPushEvent, PlatformPermission> = {
  "cv.received": "candidates.manage",
  "callback.requested": "candidates.manage",
  "help.requested": "candidates.manage",
  "requirement.received": "requirements.view",
  "document_request.uploaded": "candidates.manage",
};

export const STAFF_PUSH_LABELS: Record<StaffPushEvent, { title: string; description: string }> = {
  "cv.received": { title: "New CV from the website", description: "Someone sent their CV through the Send your CV form." },
  "callback.requested": { title: "Call-back requested", description: "Someone asked us to phone them back." },
  "help.requested": { title: "Urgent help request", description: "A worker abroad or their family pressed I need help. Always sent at once, even in quiet hours." },
  "requirement.received": { title: "New requirement from the website", description: "An employer sent a workforce requirement through the public form." },
  "document_request.uploaded": { title: "Document uploaded", description: "A person sent a document we asked for." },
};

export function isStaffPushEvent(value: string): value is StaffPushEvent {
  return (STAFF_PUSH_EVENTS as readonly string[]).includes(value);
}

/** Events this staff member may pick (their permissions now). */
export function staffPushEventsFor(ctx: StaffContext): StaffPushEvent[] {
  return STAFF_PUSH_EVENTS.filter((event) => staffCan(ctx, STAFF_PUSH_PERMISSIONS[event]));
}

/** Lock-screen safe message: event title + reference code only. */
export function staffAlertMessage(event: StaffPushEvent, code: string | null, link: string | null): PushMessage {
  const safeCode = code && CODE_RE.test(code) ? code : null;
  const url = link && link.startsWith("/admin") && !link.startsWith("//") ? link : "/admin";
  return {
    title: STAFF_PUSH_LABELS[event].title,
    body: safeCode ? `Reference ${safeCode}. Open to see the details.` : "Open to see the details.",
    url,
    tag: `staff-${event}${safeCode ? `-${safeCode}` : ""}`.slice(0, 64),
  };
}

function serviceName(endpoint: string): string {
  let host = "";
  try {
    host = new URL(endpoint).hostname.toLowerCase();
  } catch {
    return "Browser";
  }
  if (host.endsWith("push.apple.com")) return "Safari or iPhone";
  if (host.endsWith("push.services.mozilla.com")) return "Firefox";
  if (host.endsWith("notify.windows.com")) return "Microsoft Edge";
  return "Chrome or Android";
}

// ---------------------------------------------------------------------------
// The signed-in staff member's own phones and choices
// ---------------------------------------------------------------------------

export type PhoneAlertDevice = { id: string; service: string; addedAt: Date; lastSuccessAt: Date | null; failureCount: number };

export type PhoneAlertsState = { events: StaffPushEvent[]; devices: PhoneAlertDevice[]; maxDevices: number };

export async function loadPhoneAlerts(ctx: StaffContext): Promise<PhoneAlertsState> {
  const [choice, rows, maxDevices] = await Promise.all([
    db.select({ events: staffPushChoices.events }).from(staffPushChoices).where(eq(staffPushChoices.userId, ctx.user.id)).limit(1),
    db
      .select({
        id: pushSubscriptions.id,
        endpoint: pushSubscriptions.endpoint,
        createdAt: pushSubscriptions.createdAt,
        lastSuccessAt: pushSubscriptions.lastSuccessAt,
        failureCount: pushSubscriptions.failureCount,
      })
      .from(pushSubscriptions)
      .where(and(eq(pushSubscriptions.userId, ctx.user.id), sql`${STAFF_TOPIC} = any(${pushSubscriptions.topics})`))
      .orderBy(desc(pushSubscriptions.updatedAt)),
    getSetting("staff_push.max_devices"),
  ]);
  const allowed = new Set<string>(staffPushEventsFor(ctx));
  return {
    events: (choice[0]?.events ?? []).filter((e): e is StaffPushEvent => allowed.has(e)),
    devices: rows.map((r) => ({ id: r.id, service: serviceName(r.endpoint), addedAt: r.createdAt, lastSuccessAt: r.lastSuccessAt, failureCount: r.failureCount })),
    maxDevices,
  };
}

/** Whether this browser (endpoint) gets this staff member's alerts; its device id when it does. */
export async function phoneAlertDeviceId(ctx: StaffContext, endpoint: string): Promise<string | null> {
  const [row] = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, ctx.user.id), sql`${STAFF_TOPIC} = any(${pushSubscriptions.topics})`))
    .limit(1);
  return row?.id ?? null;
}

/**
 * Turn on alerts on this browser: add "staff_alerts" to the endpoint's topics (public job alerts on the same phone
 * stay) and link it to the staff member. Over `staff_push.max_devices`, the phone turned on longest ago is dropped.
 */
export async function saveStaffPushSubscription(ctx: StaffContext, input: StaffPushSubscribeInput): Promise<{ dropped: number }> {
  if (!integrations.webPush()) throw new ActionError("Phone alerts are not set up on this website yet.");
  const max = Math.max(1, await getSetting("staff_push.max_devices"));
  const now = new Date();
  return db.transaction(async (tx) => {
    await tx
      .insert(pushSubscriptions)
      .values({
        endpoint: input.subscription.endpoint,
        p256dh: input.subscription.keys.p256dh,
        auth: input.subscription.keys.auth,
        userId: ctx.user.id,
        topics: [STAFF_TOPIC],
        locale: "en",
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          p256dh: input.subscription.keys.p256dh,
          auth: input.subscription.keys.auth,
          userId: ctx.user.id,
          topics: sql`array(select distinct t from unnest(${pushSubscriptions.topics} || array[${STAFF_TOPIC}]::text[]) as t)`,
          failureCount: 0,
          updatedAt: now,
        },
      });
    const mine = await tx
      .select({ id: pushSubscriptions.id, topics: pushSubscriptions.topics })
      .from(pushSubscriptions)
      .where(and(eq(pushSubscriptions.userId, ctx.user.id), sql`${STAFF_TOPIC} = any(${pushSubscriptions.topics})`))
      .orderBy(desc(pushSubscriptions.updatedAt), desc(pushSubscriptions.createdAt));
    const extra = mine.slice(max);
    for (const row of extra) await dropStaffTopic(tx, row);
    return { dropped: extra.length };
  });
}

/** Stop staff alerts on one subscription: the row stays when it also gets public job alerts. */
async function dropStaffTopic(executor: DbOrTx, row: { id: string; topics: string[] }): Promise<void> {
  if (row.topics.some((t) => t !== STAFF_TOPIC)) {
    await executor
      .update(pushSubscriptions)
      .set({ topics: sql`array_remove(${pushSubscriptions.topics}, ${STAFF_TOPIC})`, updatedAt: new Date() })
      .where(eq(pushSubscriptions.id, row.id));
  } else {
    await executor.delete(pushSubscriptions).where(eq(pushSubscriptions.id, row.id));
  }
}

/** Turn off alerts on one of the staff member's own phones (by this browser's endpoint or a device id). */
export async function removeStaffPushSubscription(ctx: StaffContext, by: { endpoint: string } | { id: string }): Promise<boolean> {
  const match = "endpoint" in by ? eq(pushSubscriptions.endpoint, by.endpoint) : eq(pushSubscriptions.id, by.id);
  const [row] = await db
    .select({ id: pushSubscriptions.id, topics: pushSubscriptions.topics })
    .from(pushSubscriptions)
    .where(and(match, eq(pushSubscriptions.userId, ctx.user.id), sql`${STAFF_TOPIC} = any(${pushSubscriptions.topics})`))
    .limit(1);
  if (!row) return false;
  await dropStaffTopic(db, row);
  return true;
}

/** Save the events the staff member wants on their phones (only events their permissions allow). */
export async function saveStaffPushChoices(ctx: StaffContext, events: readonly string[]): Promise<StaffPushEvent[]> {
  const allowed = new Set<string>(staffPushEventsFor(ctx));
  const picked = STAFF_PUSH_EVENTS.filter((e) => events.includes(e) && allowed.has(e));
  await db
    .insert(staffPushChoices)
    .values({ userId: ctx.user.id, events: picked })
    .onConflictDoUpdate({ target: staffPushChoices.userId, set: { events: picked, updatedAt: new Date() } });
  return picked;
}

/** A test alert to this browser only (it must be one of the staff member's alert phones). */
export async function sendStaffTestAlert(ctx: StaffContext, endpoint: string): Promise<SendOutcome | "not_found"> {
  if (!integrations.webPush()) throw new ActionError("Phone alerts are not set up on this website yet.");
  const [row] = await db
    .select()
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, ctx.user.id), sql`${STAFF_TOPIC} = any(${pushSubscriptions.topics})`))
    .limit(1);
  if (!row) return "not_found";
  return sendOne(row, { title: "Test alert", body: "Phone alerts work on this phone.", url: "/admin/phone-alerts", tag: "staff-test" });
}

// ---------------------------------------------------------------------------
// Sending (task push.staff_alert)
// ---------------------------------------------------------------------------

/** Active staff among `userIds` who picked the event. */
export async function pickedStaff(userIds: readonly string[], event: StaffPushEvent): Promise<string[]> {
  if (!userIds.length) return [];
  const rows = await db
    .select({ id: users.id })
    .from(staffPushChoices)
    .innerJoin(users, eq(users.id, staffPushChoices.userId))
    .where(and(inArray(staffPushChoices.userId, [...userIds]), arrayContains(staffPushChoices.events, [event]), eq(users.isStaff, true), eq(users.status, "active")));
  return rows.map((r) => r.id);
}

/** Of `userIds`, those whose platform roles grant `permission` now (super admins always). */
async function permittedStaff(userIds: readonly string[], permission: PlatformPermission): Promise<string[]> {
  if (!userIds.length) return [];
  const rows = await db
    .select({ userId: userRoles.userId, key: roles.key, permissions: roles.permissions })
    .from(userRoles)
    .innerJoin(roles, and(eq(roles.id, userRoles.roleId), eq(roles.scope, "platform")))
    .where(inArray(userRoles.userId, [...userIds]));
  const ok = new Set(rows.filter((r) => r.key === SUPER_ADMIN_ROLE_KEY || r.permissions.includes(permission)).map((r) => r.userId));
  return userIds.filter((id) => ok.has(id));
}

async function rulePushOff(event: StaffPushEvent): Promise<boolean> {
  if (!(await isFeatureEnabled("notifications.event_rules"))) return false;
  const [row] = await db.select({ push: notificationEventRules.push }).from(notificationEventRules).where(eq(notificationEventRules.eventKey, event)).limit(1);
  return row?.push === false;
}

/**
 * Send one event's alert to the phones of the given staff who picked it, still hold its permission and are active.
 * Skipped entirely while push keys are missing, notifications.staff_push or the event's own switch is off, or the
 * office's rule turns phone push off for the event.
 */
export async function sendStaffAlert(userIds: readonly string[], event: StaffPushEvent, opts: { code: string | null; link: string | null }): Promise<Record<SendOutcome, number>> {
  const counts: Record<SendOutcome, number> = { sent: 0, gone: 0, failed: 0 };
  if (!integrations.webPush() || !isStaffPushEvent(event)) return counts;
  if (!(await isFeatureEnabled("notifications.staff_push"))) return counts;
  const feature = featureForEvent(event);
  if (feature && !(await isFeatureEnabled(feature))) return counts;
  if (await rulePushOff(event)) return counts;

  const targets = await permittedStaff(await pickedStaff(userIds, event), STAFF_PUSH_PERMISSIONS[event]);
  if (!targets.length) return counts;
  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(and(inArray(pushSubscriptions.userId, targets), sql`${STAFF_TOPIC} = any(${pushSubscriptions.topics})`))
    .orderBy(asc(pushSubscriptions.id));
  const message = staffAlertMessage(event, opts.code, opts.link);
  for (let i = 0; i < subs.length; i += SEND_CONCURRENCY) {
    const outcomes = await Promise.all(subs.slice(i, i + SEND_CONCURRENCY).map((s) => sendOne(s, message)));
    for (const o of outcomes) counts[o] += 1;
  }
  if (counts.failed) logger.warn("Some staff phone alerts failed", { event, ...counts });
  return counts;
}
