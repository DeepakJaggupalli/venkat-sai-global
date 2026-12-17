import "server-only";

import { z } from "zod";

import { ActionError } from "@/lib/actions";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import { loadLetterhead } from "@/modules/branding/letterhead";
import { venueNow } from "@/modules/bookings/rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { notify } from "@/modules/notifications";
import { loadStaffContextForUser } from "@/modules/privacy/staff-context";
import { getSettings, setSetting } from "@/modules/settings";
import { assertFeature, featureOff } from "@/modules/settings/feature-gate";

import { emailData } from "./email";
import { isIndiaMonday, lastCompletedWeek, longDay, nextIndiaMonday, reportHref, reportRange, type ReportParams } from "./periods";
import { buildOwnerReportPdfModel, renderOwnerReportPdf } from "./pdf";
import { getOwnerReport, listRecipientOptions, staffNames, type RecipientOption } from "./queries";
import {
  MAX_EMAIL_RECIPIENTS,
  OWNER_REPORT_AUDIT,
  OWNER_REPORT_PATH,
  OWNER_REPORT_PERMISSION,
  OWNER_REPORT_SETTINGS_PERMISSION,
  type EmailSettingsInput,
} from "./schemas";
import type { OwnerReport } from "./types";

/**
 * Owner weekly report writes: the email settings (two platform settings, audited without addresses), the test copy,
 * the Monday email task and the audited PDF. The email goes through notify() once per recipient, with the figures that
 * recipient may see at send time (their own permissions, loaded fresh), counts only.
 */

const forbidden = () => new ActionError("You do not have permission to do this.", { code: "forbidden" });

/** The saved recipient ids, cleaned (valid ids only, each once, at most 20), whatever the stored JSON holds. */
function cleanIds(value: unknown): string[] {
  const ids = Array.isArray(value) ? value.filter((v): v is string => z.uuid().safeParse(v).success) : [];
  return [...new Set(ids)].slice(0, MAX_EMAIL_RECIPIENTS);
}

export async function getEmailSettings(): Promise<{ enabled: boolean; userIds: string[] }> {
  const s = await getSettings(["owner_report.email_enabled", "owner_report.email_user_ids"]);
  return { enabled: s["owner_report.email_enabled"] === true, userIds: cleanIds(s["owner_report.email_user_ids"]) };
}

export type EmailOverview = {
  enabled: boolean;
  /** Chosen people, with whether they can still see the report (those who cannot are skipped on Mondays). */
  recipients: { id: string; name: string; hasAccess: boolean }[];
  /** People who can be chosen (only for staff who may change the settings). */
  options: RecipientOption[] | null;
  /** YYYY-MM-DD, India time. */
  nextMonday: string;
};

/** The email page: current state for anyone who can see the report; the choice of people only with settings.manage. */
export async function getEmailOverview(ctx: StaffContext, now: Date = new Date()): Promise<EmailOverview> {
  if (!staffCan(ctx, OWNER_REPORT_PERMISSION)) throw forbidden();
  const [settings, eligible] = await Promise.all([getEmailSettings(), listRecipientOptions()]);
  const eligibleIds = new Map(eligible.map((o) => [o.id, o.name]));
  const others = await staffNames(settings.userIds.filter((id) => !eligibleIds.has(id)));
  return {
    enabled: settings.enabled,
    recipients: settings.userIds.map((id) => ({ id, name: eligibleIds.get(id) ?? others.get(id) ?? "A removed account", hasAccess: eligibleIds.has(id) })),
    options: staffCan(ctx, OWNER_REPORT_SETTINGS_PERMISSION) ? eligible : null,
    nextMonday: nextIndiaMonday(now),
  };
}

/**
 * Saves the switch and the people. Every person must be an active staff member who can see the report; audited with
 * the switch and the number of people only (no names or addresses).
 */
export async function saveEmailSettings(ctx: StaffContext, input: EmailSettingsInput): Promise<{ changed: boolean }> {
  if (!staffCan(ctx, [OWNER_REPORT_SETTINGS_PERMISSION, OWNER_REPORT_PERMISSION])) throw forbidden();
  const eligible = new Set((await listRecipientOptions()).map((o) => o.id));
  const invalid = input.userIds.filter((id) => !eligible.has(id));
  if (invalid.length) {
    const names = await staffNames(invalid);
    const first = names.get(invalid[0]!);
    const message = first ? `${first} can no longer see the report. Untick them and save again.` : "One of the people chosen can no longer see the report. Untick them and save again.";
    throw new ActionError(message, { fieldErrors: { userIds: [message] } });
  }
  const current = await getEmailSettings();
  const sameIds = current.userIds.length === input.userIds.length && input.userIds.every((id) => current.userIds.includes(id));
  if (current.enabled === input.enabled && sameIds) return { changed: false };
  await setSetting("owner_report.email_enabled", input.enabled, ctx.user.id);
  await setSetting("owner_report.email_user_ids", input.userIds, ctx.user.id);
  await audit({
    action: OWNER_REPORT_AUDIT.emailSettingsChanged,
    entityType: "platform_setting",
    entityId: "owner_report.email_enabled",
    actorUserId: ctx.user.id,
    actorType: "staff",
    metadata: { enabled: input.enabled, recipients: input.userIds.length, wasEnabled: current.enabled, previousRecipients: current.userIds.length },
  });
  return { changed: true };
}

function weeklyNotification(report: OwnerReport, userId: string, dedupeKey: string) {
  return notify({
    event: "owner_report.weekly",
    recipients: [{ userId }],
    data: emailData(report),
    link: reportHref(OWNER_REPORT_PATH, "week", report.range.startDay),
    channels: ["email", "in_app"],
    dedupeKey,
  });
}

/** Sends the last full week's email to the signed-in staff member only (to see what it looks like). 5 an hour. */
export async function sendTestCopy(ctx: StaffContext, now: Date = new Date()): Promise<{ period: string }> {
  await assertFeature("reports.owner_weekly");
  if (!staffCan(ctx, OWNER_REPORT_PERMISSION)) throw forbidden();
  if (!(await rateLimit(`admin:owner-report-test:${ctx.user.id}`, 5, 3600)).allowed) throw new ActionError("You have sent several test copies in the last hour. Try again later.");
  const report = await getOwnerReport(ctx, lastCompletedWeek(now), now);
  await weeklyNotification(report, ctx.user.id, `owner-report-test:${report.range.startDay}:${ctx.user.id}:${Math.floor(now.getTime() / 60_000)}`);
  return { period: report.range.label };
}

export type OwnerReportEmailRun = { status: "off" | "not_monday" | "sent"; recipients: number; skipped: number };

/**
 * The daily task: on Mondays (India time) emails last week's report to each chosen person who can still see it, built
 * with that person's own permissions. Off while the switch or the email setting is off or nobody is chosen. The dedupe
 * key makes a repeated run on the same Monday send nothing new; a missed Monday is not caught up.
 */
export async function runOwnerReportEmail(now: Date = new Date()): Promise<OwnerReportEmailRun> {
  if (await featureOff("reports.owner_weekly")) return { status: "off", recipients: 0, skipped: 0 };
  const settings = await getEmailSettings();
  if (!settings.enabled || !settings.userIds.length) return { status: "off", recipients: 0, skipped: 0 };
  if (!isIndiaMonday(now)) return { status: "not_monday", recipients: 0, skipped: 0 };
  const range = lastCompletedWeek(now);
  let recipients = 0;
  let skipped = 0;
  for (const userId of settings.userIds) {
    const ctx = await loadStaffContextForUser(userId);
    if (!ctx || !staffCan(ctx, OWNER_REPORT_PERMISSION)) {
      skipped += 1;
      continue;
    }
    const report = await getOwnerReport(ctx, range, now);
    await weeklyNotification(report, userId, `owner-report:${range.startDay}:${userId}`);
    recipients += 1;
  }
  return { status: "sent", recipients, skipped };
}

/** The report as a PDF file for `ctx` (same figures as the page). Audited with the period and section keys only. */
export async function ownerReportPdf(ctx: StaffContext, params: ReportParams, now: Date = new Date()): Promise<{ bytes: Uint8Array; filename: string }> {
  const report = await getOwnerReport(ctx, reportRange(params.period, params.start, now), now);
  const model = buildOwnerReportPdfModel(report, longDay(venueNow(now).date));
  const bytes = await renderOwnerReportPdf(model, await loadLetterhead("reports"));
  await audit({
    action: OWNER_REPORT_AUDIT.pdfDownloaded,
    entityType: "owner_report",
    entityId: null,
    actorUserId: ctx.user.id,
    actorType: "staff",
    metadata: { kind: report.range.kind, startDay: report.range.startDay, partial: report.range.partial, sections: report.sections.map((s) => s.key) },
  });
  return { bytes, filename: model.filename };
}
