import "server-only";

import { createHash } from "node:crypto";

import { and, asc, between, eq, inArray, isNotNull, ne, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { cvSubmissions, emergencyCases, mobilisationRecords, workerWelfare } from "@/db/schema";
import { env } from "@/lib/env";
import { rateLimit, resetRateLimit } from "@/lib/rate-limit";
import { notifyStaff } from "@/modules/notifications";
import { isFeatureEnabled } from "@/modules/settings";

import { businessToday, emergencyStaleHours, welfareWarningDays } from "./queries";
import { addDaysIso, daysBetween, DIGEST_MAX_LINES, EMERGENCIES_FEATURE, EMERGENCY_ALERTS_FEATURE, EMERGENCY_PERMISSION, staleReminderDue, WELFARE_FEATURE, WELFARE_PATH, WELFARE_PERMISSION, WELFARE_REMINDERS_FEATURE } from "./rules";
import { emergencyCasePath, staleAlertData } from "./service";

/**
 * worker_welfare.daily (every 60 minutes, src/server/tasks/schedule.ts; two switches checked here):
 *  - the insurance digest (ops.welfare_reminders): once a day from 08:00 business time, one staff digest
 *    (recruitment.mobilisation, in-app and email) of policies that entered the warning window (Settings, Worker
 *    welfare). Each policy alerts once per end date: insurance_expiry_alerted_for holds the date the digest was sent
 *    for, so a renewed policy is watched again. Codes and dates only, never names or policy numbers.
 *  - stale case reminders (ops.emergency_alerts): every run, open cases with no update for emergencies.stale_hours
 *    get one reminder per stale period (candidates.manage), with the code and kind label only.
 */

const BATCH = 500;
const DIGEST_FROM_HOUR = 8;

export type WelfareRunSummary = { digest: number; stale: number };

/** The hour (0 to 23) in the business time zone. */
function businessHour(now: Date): number {
  const h = new Intl.DateTimeFormat("en-GB", { timeZone: env().DEFAULT_TIMEZONE || "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(now);
  return Number(h) || 0;
}

export async function runInsuranceDigest(now: Date = new Date()): Promise<number> {
  if (!(await isFeatureEnabled(WELFARE_FEATURE)) || !(await isFeatureEnabled(WELFARE_REMINDERS_FEATURE))) return 0;
  if (businessHour(now) < DIGEST_FROM_HOUR) return 0;
  const warningDays = await welfareWarningDays();
  const today = businessToday(now);
  const w = workerWelfare;
  const window = and(isNotNull(w.policyEndsOn), between(w.policyEndsOn, today, addDaysIso(today, warningDays)), sql`${w.insuranceExpiryAlertedFor} is distinct from ${w.policyEndsOn}`);
  const rows = await db
    .select({ id: w.id, policyEndsOn: w.policyEndsOn, cvCode: cvSubmissions.code, mobilisationCode: mobilisationRecords.code })
    .from(w)
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, w.cvSubmissionId))
    .leftJoin(mobilisationRecords, eq(mobilisationRecords.id, w.mobilisationId))
    .where(window)
    .orderBy(asc(w.policyEndsOn), asc(w.id))
    .limit(BATCH);
  if (!rows.length) return 0;
  // Once a day: a later run the same day leaves new policies for tomorrow's digest.
  const dayKey = `worker_welfare.digest:${today}`;
  if (!(await rateLimit(dayKey, 1, 86_400)).allowed) return 0;

  // A failed send gives the day back, so the retry of this run (or the next hourly run) still sends today's digest.
  return db.transaction(async (tx) => {
    // Claim first (system marker: updatedAt is kept), so a concurrent run never announces a policy twice.
    const claimed = await tx
      .update(w)
      .set({ insuranceExpiryAlertedFor: sql`${w.policyEndsOn}`, updatedAt: sql`${w.updatedAt}` })
      .where(and(inArray(w.id, rows.map((r) => r.id)), window))
      .returning({ id: w.id });
    const ids = new Set(claimed.map((c) => c.id));
    const alerts = rows.filter((r) => ids.has(r.id) && r.policyEndsOn);
    if (!alerts.length) return 0;
    const lines = alerts.slice(0, DIGEST_MAX_LINES).map((a) => {
      const left = daysBetween(today, a.policyEndsOn!);
      return `${a.cvCode ?? a.mobilisationCode ?? "Record"}: ends ${a.policyEndsOn} (${left === 0 ? "today" : `in ${left} ${left === 1 ? "day" : "days"}`})`;
    });
    if (alerts.length > DIGEST_MAX_LINES) lines.push(`… and ${alerts.length - DIGEST_MAX_LINES} more`);
    const fingerprint = createHash("sha256")
      .update(alerts.map((a) => `${a.id}:${a.policyEndsOn}`).sort().join(","))
      .digest("hex")
      .slice(0, 16);
    await notifyStaff(
      { event: "welfare.insurance_digest", permission: WELFARE_PERMISSION, data: { forStaff: true, count: alerts.length, days: warningDays, items: lines.join("\n") }, link: `${WELFARE_PATH}?view=ending`, dedupeKey: `welfare.insurance_digest:${today}:${fingerprint}` },
      { tx },
    );
    return alerts.length;
  }).catch(async (error: unknown) => {
    await resetRateLimit(dayKey).catch(() => undefined);
    throw error;
  });
}

export async function runStaleCaseReminders(now: Date = new Date()): Promise<number> {
  if (!(await isFeatureEnabled(EMERGENCIES_FEATURE)) || !(await isFeatureEnabled(EMERGENCY_ALERTS_FEATURE))) return 0;
  const hours = await emergencyStaleHours();
  const c = emergencyCases;
  const cutoff = new Date(now.getTime() - hours * 3_600_000);
  const rows = await db
    .select({ id: c.id, code: c.code, kind: c.kind, status: c.status, lastUpdateAt: c.lastUpdateAt, staleAlertedAt: c.staleAlertedAt })
    .from(c)
    .where(and(ne(c.status, "closed"), sql`${c.lastUpdateAt} < ${cutoff}`, or(sql`${c.staleAlertedAt} is null`, sql`${c.staleAlertedAt} < ${c.lastUpdateAt}`, sql`${c.staleAlertedAt} < ${cutoff}`)))
    .orderBy(asc(c.lastUpdateAt))
    .limit(BATCH);
  let sent = 0;
  for (const row of rows) {
    if (!staleReminderDue(row, now, hours)) continue;
    await db.transaction(async (tx) => {
      // Claim with the same conditions (another run may have just reminded); updatedAt is kept.
      const [claimed] = await tx
        .update(c)
        .set({ staleAlertedAt: now, updatedAt: sql`${c.updatedAt}` })
        .where(and(eq(c.id, row.id), ne(c.status, "closed"), sql`${c.lastUpdateAt} < ${cutoff}`, or(sql`${c.staleAlertedAt} is null`, sql`${c.staleAlertedAt} < ${c.lastUpdateAt}`, sql`${c.staleAlertedAt} < ${cutoff}`)))
        .returning({ id: c.id });
      if (!claimed) return;
      await notifyStaff({ event: "emergency.case_alert", permission: EMERGENCY_PERMISSION, data: staleAlertData(row, hours), link: emergencyCasePath(row.id), dedupeKey: `emergency-stale:${row.id}:${now.toISOString().slice(0, 13)}` }, { tx });
      sent += 1;
    });
  }
  return sent;
}
