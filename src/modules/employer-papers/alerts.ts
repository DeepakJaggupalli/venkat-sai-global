import "server-only";

import { createHash } from "node:crypto";

import { and, asc, between, eq, gte, inArray, isNotNull, lt, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { employerPapers, organizations, requirementRequests } from "@/db/schema";
import { absoluteUrl } from "@/lib/env";
import { notifyStaff } from "@/modules/notifications";
import { notifyBusinessInbox } from "@/modules/operations/business-inbox";
import { featureOn } from "@/modules/settings/feature-gate";
import { addDays } from "@/modules/training/rules";

import { DIGEST_MAX_LINES, EXPIRED_ALERT_LOOKBACK_DAYS, PAPER_ALERT_STATUSES } from "./constants";
import { businessToday, employerPaperWarningDays } from "./queries";
import { daysBetween, paperAlertLine, type PaperAlertStage } from "./rules";

/**
 * employer_papers.expiry_alerts (daily, src/server/tasks/schedule.ts).
 *
 * One staff digest (requirements.manage, in-app, plus the business inbox email) for papers that entered the warning
 * window (Settings, Recruitment: employer_papers.expiry_warning_days) or expired in the last 30 days. Each paper alerts
 * once per stage and expiry date: expiry_alerted_for / expired_alerted_for hold the date each alert was sent for, so a
 * renewed paper (new date) is watched again. Claims and notifications share one transaction, so a failure rolls the
 * claims back and the task retries. Papers of drafts, cancelled and closed requirements are not watched.
 */

const BATCH = 500;
const REQUIREMENTS_PATH = "/admin/requirements";

export type EmployerPaperAlertSummary = { found: number; expiring: number; expired: number; digest: boolean };

export async function runEmployerPaperExpiryAlerts(now: Date = new Date()): Promise<EmployerPaperAlertSummary> {
  const summary: EmployerPaperAlertSummary = { found: 0, expiring: 0, expired: 0, digest: false };
  if (!(await featureOn("ops.employer_papers"))) return summary;

  const warningDays = await employerPaperWarningDays();
  const today = businessToday(now);
  const horizon = addDays(today, warningDays);
  const lookback = addDays(today, -EXPIRED_ALERT_LOOKBACK_DAYS);
  const p = employerPapers;
  const expiringWindow = and(between(p.expiresOn, today, horizon), sql`${p.expiryAlertedFor} is distinct from ${p.expiresOn}`);
  const expiredWindow = and(gte(p.expiresOn, lookback), lt(p.expiresOn, today), sql`${p.expiredAlertedFor} is distinct from ${p.expiresOn}`);

  const rows = await db
    .select({
      id: p.id,
      requirementId: p.requirementId,
      kind: p.kind,
      title: p.title,
      referenceNumber: p.referenceNumber,
      code: requirementRequests.code,
      company: sql<string | null>`coalesce(${organizations.name}, ${requirementRequests.organizationName})`,
    })
    .from(p)
    .innerJoin(requirementRequests, and(eq(requirementRequests.id, p.requirementId), inArray(requirementRequests.status, [...PAPER_ALERT_STATUSES])))
    .leftJoin(organizations, eq(organizations.id, requirementRequests.organizationId))
    .where(and(isNotNull(p.expiresOn), or(expiringWindow, expiredWindow)))
    .orderBy(asc(p.expiresOn), asc(p.id))
    .limit(BATCH);
  summary.found = rows.length;
  if (!rows.length) return summary;
  const ids = rows.map((r) => r.id);
  const info = new Map(rows.map((r) => [r.id, r]));

  await db.transaction(async (tx) => {
    // Claim first: a paper another run (or a concurrent worker) already announced for this date is skipped. The
    // conditions are checked again here because the row may have changed since the read. updatedAt is kept: this is a
    // system marker, not an edit.
    const claimed = { id: p.id, expiresOn: p.expiresOn };
    const expiring = await tx
      .update(p)
      .set({ expiryAlertedFor: sql`${p.expiresOn}`, updatedAt: sql`${p.updatedAt}` })
      .where(and(inArray(p.id, ids), expiringWindow))
      .returning(claimed);
    const expired = await tx
      .update(p)
      .set({ expiryAlertedFor: sql`${p.expiresOn}`, expiredAlertedFor: sql`${p.expiresOn}`, updatedAt: sql`${p.updatedAt}` })
      .where(and(inArray(p.id, ids), expiredWindow))
      .returning(claimed);
    summary.expiring = expiring.length;
    summary.expired = expired.length;

    const alerts = [...expiring.map((c) => ({ ...c, stage: "expiring" as PaperAlertStage })), ...expired.map((c) => ({ ...c, stage: "expired" as PaperAlertStage }))]
      .flatMap((c) => {
        const row = info.get(c.id);
        return row && c.expiresOn ? [{ ...row, expiresOn: c.expiresOn, stage: c.stage }] : [];
      })
      .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn) || a.id.localeCompare(b.id));
    if (!alerts.length) return;

    const lines = alerts.slice(0, DIGEST_MAX_LINES).map((a) =>
      paperAlertLine({
        kind: a.kind,
        title: a.title,
        referenceNumber: a.referenceNumber,
        requirementCode: a.code,
        company: a.company,
        expiresOn: a.expiresOn,
        daysLeft: daysBetween(today, a.expiresOn),
        stage: a.stage,
        url: absoluteUrl(`${REQUIREMENTS_PATH}/${a.requirementId}`),
      }),
    );
    if (alerts.length > DIGEST_MAX_LINES) lines.push(`… and ${alerts.length - DIGEST_MAX_LINES} more`);
    const requirementIds = new Set(alerts.map((a) => a.requirementId));
    const link = requirementIds.size === 1 ? `${REQUIREMENTS_PATH}/${alerts[0]!.requirementId}` : REQUIREMENTS_PATH;
    const data = { count: alerts.length, days: warningDays, items: lines.join("\n") };
    const fingerprint = createHash("sha256")
      .update(alerts.map((a) => `${a.id}:${a.stage}:${a.expiresOn}`).sort().join(","))
      .digest("hex")
      .slice(0, 16);
    await notifyStaff(
      { event: "employer_papers.expiry_digest", permission: "requirements.manage", channels: ["in_app"], data: { ...data, forStaff: true }, link, dedupeKey: `employer_papers.expiry_digest:${today}:${fingerprint}` },
      { tx },
    );
    await notifyBusinessInbox({ event: "employer_papers.expiry_digest", data, link }, tx);
    summary.digest = true;
  });
  return summary;
}
