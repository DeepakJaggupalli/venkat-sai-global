import "server-only";

import { createHash } from "node:crypto";

import { and, arrayContains, asc, between, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";

import { SUPER_ADMIN_ROLE_KEY } from "@/config/permissions";
import { db } from "@/db";
import { complianceItems, emigratePermissions, requirementRequests, roles, userRoles, users } from "@/db/schema";
import { PAPER_ALERT_STATUSES } from "@/modules/employer-papers/constants";
import { notify, notifyStaff } from "@/modules/notifications";
import { isFeatureEnabled } from "@/modules/settings";

import { ALERT_BATCH, COMPLIANCE_PATH, COMPLIANCE_REMINDERS_FEATURE, COMPLIANCE_VIEW, DIGEST_MAX_LINES, EMIGRATE_PERMISSIONS_PATH, EMIGRATE_REMINDERS_FEATURE, EMIGRATE_VIEW, REQUIREMENTS_PATH } from "./labels";
import { businessToday, complianceRemindDays, emigrateWarningDays } from "./queries";
import { complianceAlertLine, daysBetween, permissionAlertLine, shiftDays } from "./rules";

/**
 * The two parts of the daily task compliance.daily. Each claims its rows first (alertedFor / overdueAlertedFor /
 * expiryAlertedFor = the date alerted for, so a changed date is watched again) and sends in the same transaction, so a
 * failure rolls the claims back and the task retries. Digests carry kinds, titles, references, requirement codes and
 * dates only: never notes, amounts, files or worker details. Reminders are notices; nothing changes state.
 */

export type DigestSummary = { skipped: boolean; found: number; sent: number };

function digestLines(lines: string[]): string {
  const shown = lines.slice(0, DIGEST_MAX_LINES);
  if (lines.length > DIGEST_MAX_LINES) shown.push(`… and ${lines.length - DIGEST_MAX_LINES} more`);
  return shown.join("\n");
}

function fingerprint(parts: string[]): string {
  return createHash("sha256").update(parts.sort().join(",")).digest("hex").slice(0, 16);
}

/** Active staff whose roles grant the permission (super admins included). */
async function staffHolding(permission: typeof COMPLIANCE_VIEW, userIds: readonly string[]): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const rows = await db
    .selectDistinct({ id: users.id })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .innerJoin(roles, and(eq(roles.id, userRoles.roleId), eq(roles.scope, "platform")))
    .where(and(inArray(users.id, [...userIds]), eq(users.isStaff, true), eq(users.status, "active"), or(eq(roles.key, SUPER_ADMIN_ROLE_KEY), arrayContains(roles.permissions, [permission]))));
  return new Set(rows.map((r) => r.id));
}

/** Of these users, the ones still active staff (a person in charge who has left never gets company dates). */
async function activeStaff(userIds: readonly string[]): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, [...userIds]), eq(users.isStaff, true), eq(users.status, "active")));
  return new Set(rows.map((r) => r.id));
}

/**
 * Open company dates that entered their reminder window (the item's own days or compliance.remind_days) or are
 * overdue: one digest to staff with settings.view, plus one to each person in charge who no longer holds it.
 */
export async function runComplianceDigest(now: Date = new Date()): Promise<DigestSummary> {
  if (!(await isFeatureEnabled(COMPLIANCE_REMINDERS_FEATURE))) return { skipped: true, found: 0, sent: 0 };
  const [remindDays, today] = [await complianceRemindDays(), businessToday(now)];
  const c = complianceItems;
  const live = and(isNull(c.deletedAt), eq(c.status, "open"));
  const coming = and(
    sql`${c.dueOn} >= ${today}::date`,
    sql`${c.dueOn} <= ${today}::date + coalesce(${c.remindDaysBefore}::int, ${remindDays}::int)`,
    sql`${c.alertedFor} is distinct from ${c.dueOn}`,
  );
  const overdue = and(lt(c.dueOn, today), sql`${c.overdueAlertedFor} is distinct from ${c.dueOn}`);

  const rows = await db
    .select({ id: c.id, kind: c.kind, title: c.title, reference: c.reference, ownerUserId: c.ownerUserId })
    .from(c)
    .where(and(live, or(coming, overdue)))
    .orderBy(asc(c.dueOn), asc(c.id))
    .limit(ALERT_BATCH);
  if (!rows.length) return { skipped: false, found: 0, sent: 0 };
  const ids = rows.map((r) => r.id);
  const info = new Map(rows.map((r) => [r.id, r]));
  const owners = [...new Set(rows.map((r) => r.ownerUserId).filter((id): id is string => Boolean(id)))];
  const [holders, staff] = await Promise.all([staffHolding(COMPLIANCE_VIEW, owners), activeStaff(owners)]);

  let sent = 0;
  await db.transaction(async (tx) => {
    // updatedAt is kept: this is a system marker, not an edit.
    const claimed = { id: c.id, dueOn: c.dueOn };
    const soon = await tx
      .update(c)
      .set({ alertedFor: sql`${c.dueOn}`, updatedAt: sql`${c.updatedAt}` })
      .where(and(inArray(c.id, ids), live, coming))
      .returning(claimed);
    const late = await tx
      .update(c)
      .set({ alertedFor: sql`${c.dueOn}`, overdueAlertedFor: sql`${c.dueOn}`, updatedAt: sql`${c.updatedAt}` })
      .where(and(inArray(c.id, ids), live, overdue))
      .returning(claimed);
    const alerts = [...soon, ...late]
      .flatMap((a) => {
        const row = info.get(a.id);
        return row ? [{ ...row, dueOn: a.dueOn, daysLeft: daysBetween(today, a.dueOn) }] : [];
      })
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.id.localeCompare(b.id));
    if (!alerts.length) return;
    sent = alerts.length;
    const line = (a: (typeof alerts)[number]) => complianceAlertLine(a);
    const key = fingerprint(alerts.map((a) => `${a.id}:${a.dueOn}:${a.daysLeft < 0 ? "late" : "soon"}`));

    await notifyStaff(
      { event: "compliance.due_digest", permission: COMPLIANCE_VIEW, data: { count: alerts.length, items: digestLines(alerts.map(line)) }, link: COMPLIANCE_PATH, dedupeKey: `compliance.due_digest:${today}:${key}` },
      { tx },
    );
    // The person in charge gets their own dates even after losing settings.view (holders already have the digest),
    // while they are still active staff.
    for (const ownerId of owners.filter((id) => staff.has(id) && !holders.has(id))) {
      const own = alerts.filter((a) => a.ownerUserId === ownerId);
      if (!own.length) continue;
      await notify(
        { event: "compliance.due_digest", recipients: [{ userId: ownerId }], data: { count: own.length, items: digestLines(own.map(line)) }, link: COMPLIANCE_PATH, dedupeKey: `compliance.due_digest:${today}:${key}:${ownerId}` },
        { tx },
      );
    }
  });
  return { skipped: false, found: rows.length, sent };
}

/** Approved permissions of open requirements whose validity ends within emigrate.warning_days (today included). */
export async function runEmigrateExpiryDigest(now: Date = new Date()): Promise<DigestSummary> {
  if (!(await isFeatureEnabled(EMIGRATE_REMINDERS_FEATURE))) return { skipped: true, found: 0, sent: 0 };
  const [warningDays, today] = [await emigrateWarningDays(), businessToday(now)];
  const p = emigratePermissions;
  const window = and(isNull(p.deletedAt), eq(p.status, "approved"), between(p.validUntil, today, shiftDays(today, warningDays)), sql`${p.expiryAlertedFor} is distinct from ${p.validUntil}`);

  const rows = await db
    .select({ id: p.id, requirementId: p.requirementId, demandReference: p.demandReference, permissionNumber: p.permissionNumber, requirementCode: requirementRequests.code })
    .from(p)
    .innerJoin(requirementRequests, and(eq(requirementRequests.id, p.requirementId), inArray(requirementRequests.status, [...PAPER_ALERT_STATUSES])))
    .where(window)
    .orderBy(asc(p.validUntil), asc(p.id))
    .limit(ALERT_BATCH);
  if (!rows.length) return { skipped: false, found: 0, sent: 0 };
  const info = new Map(rows.map((r) => [r.id, r]));

  let sent = 0;
  await db.transaction(async (tx) => {
    const claimed = await tx
      .update(p)
      .set({ expiryAlertedFor: sql`${p.validUntil}`, updatedAt: sql`${p.updatedAt}` })
      .where(and(inArray(p.id, [...info.keys()]), window))
      .returning({ id: p.id, validUntil: p.validUntil });
    const alerts = claimed
      .flatMap((a) => {
        const row = info.get(a.id);
        return row && a.validUntil ? [{ ...row, validUntil: a.validUntil, daysLeft: daysBetween(today, a.validUntil) }] : [];
      })
      .sort((a, b) => a.validUntil.localeCompare(b.validUntil) || a.id.localeCompare(b.id));
    if (!alerts.length) return;
    sent = alerts.length;
    const requirementIds = new Set(alerts.map((a) => a.requirementId));
    const link = requirementIds.size === 1 ? `${REQUIREMENTS_PATH}/${alerts[0]!.requirementId}` : EMIGRATE_PERMISSIONS_PATH;
    await notifyStaff(
      {
        event: "emigrate_permissions.expiry_digest",
        permission: EMIGRATE_VIEW,
        data: { count: alerts.length, days: warningDays, items: digestLines(alerts.map(permissionAlertLine)) },
        link,
        dedupeKey: `emigrate_permissions.expiry_digest:${today}:${fingerprint(alerts.map((a) => `${a.id}:${a.validUntil}`))}`,
      },
      { tx },
    );
  });
  return { skipped: false, found: rows.length, sent };
}
