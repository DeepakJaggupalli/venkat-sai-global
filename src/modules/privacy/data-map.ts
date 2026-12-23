import "server-only";

import type { FeatureKey } from "@/config/features";
import { SETTINGS, type SettingKey } from "@/config/settings";
import { FILE_PURGE_GRACE_DAYS } from "@/modules/files/service";
import { TOKEN_RETENTION_DAYS } from "@/modules/identity/maintenance";
import { CLOSED_KEEP_DAYS } from "@/modules/returning-workers/rules";
import { KEEP_MONTHS as SALARY_CHECK_KEEP_MONTHS } from "@/modules/salary-checks/rules";
import { getSettings } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { RECURRING_TASKS } from "@/server/tasks/schedule";

import { EXPORT_LINK_DAYS, RETENTION_EXCEPTIONS } from "./constants";

/**
 * Privacy data map (privacy.data_map, /admin/privacy/data-map): one explicit list of what each feature keeps and for
 * how long, built from the code. A period is either a setting (its current value is read live), a constant in the
 * code (named in `source`), or a rule: kept while the account is open, kept by law (RETENTION_EXCEPTIONS, kept through
 * an erasure request) or kept until staff delete it (no automatic delete exists: said plainly, never a made-up period).
 * `cleanupTask` is the scheduled task (src/server/tasks/schedule.ts) or queued task that enforces it. Table names and
 * periods only: no personal data. Adding a feature that keeps personal data: add its row here.
 */

export type DataMapRule = "until deleted by staff" | "while the account is open" | "legal retention";

export type DataMapKeep =
  | { setting: SettingKey }
  /** A constant in the code: `source` = "<file> <CONSTANT>"; `from` = when the count starts. */
  | { fixed: number; unit: "days" | "months"; source: string; from: string }
  | { rule: DataMapRule; note?: string };

export type DataMapEntry = {
  area: string;
  /** Plain words, no personal data. */
  what: string;
  /** Table names. */
  where: readonly string[];
  keep: DataMapKeep;
  /** The switch of the feature that collects it (the data stays when it is off; only collection stops). */
  feature?: FeatureKey;
  cleanupTask?: string;
};

const LEGAL = (key: string): DataMapKeep => ({ rule: "legal retention", note: RETENTION_EXCEPTIONS.find((e) => e.key === key)?.reason });

export const DATA_MAP: readonly DataMapEntry[] = [
  // Accounts and privacy
  { area: "Accounts and privacy", what: "Sign-in accounts and People Portal profiles", where: ["users", "candidate_profiles"], keep: { rule: "while the account is open", note: "A deletion request anonymises them (privacy.erase)." } },
  {
    area: "Accounts and privacy",
    what: "Sign-in sessions, one-time codes and verification links",
    where: ["sessions", "verification_tokens"],
    keep: { fixed: TOKEN_RETENTION_DAYS, unit: "days", source: "src/modules/identity/maintenance.ts TOKEN_RETENTION_DAYS", from: "after they expire or are used" },
    cleanupTask: "identity.cleanup",
  },
  {
    area: "Accounts and privacy",
    what: "Data request download files made by staff",
    where: ["files"],
    keep: { fixed: EXPORT_LINK_DAYS, unit: "days", source: "src/modules/privacy/constants.ts EXPORT_LINK_DAYS", from: "after the file is made" },
    cleanupTask: "privacy.sla_watch",
  },
  {
    area: "Accounts and privacy",
    what: "Contents of deleted files",
    where: ["files"],
    keep: { fixed: FILE_PURGE_GRACE_DAYS, unit: "days", source: "src/modules/files/service.ts FILE_PURGE_GRACE_DAYS", from: "after the file is deleted" },
    cleanupTask: "files.purge",
  },
  { area: "Accounts and privacy", what: "Private calendar links of staff", where: ["staff_calendar_feeds"], keep: { rule: "while the account is open" }, feature: "ops.office_calendar_feed" },
  { area: "Accounts and privacy", what: "Consent records", where: ["consent_records"], keep: LEGAL("consents") },
  { area: "Accounts and privacy", what: "Audit, security and data access logs", where: ["audit_logs", "security_events", "data_access_logs"], keep: LEGAL("security") },
  { area: "Accounts and privacy", what: "Grievance register entries", where: ["support_tickets"], keep: LEGAL("grievances") },
  // Money and records the law asks us to keep
  { area: "Money and legal records", what: "Invoices, credit notes and payments", where: ["invoices", "invoice_lines", "payments", "upi_payments"], keep: LEGAL("invoices") },
  { area: "Money and legal records", what: "Placement, mobilisation and emigration records", where: ["placements", "mobilisation_records"], keep: LEGAL("placements") },
  { area: "Money and legal records", what: "Issued certificates and assessment results", where: ["certificates", "issued_documents"], keep: LEGAL("certificates") },
  // Website analytics
  {
    area: "Website analytics",
    what: "Page events and scroll depth",
    where: ["analytics_events", "analytics_scroll_depth"],
    keep: { setting: "analytics.retention_days_events" },
    feature: "analytics.first_party",
    cleanupTask: "analytics.retention",
  },
  { area: "Website analytics", what: "Heatmap points", where: ["analytics_heatmap_points"], keep: { setting: "analytics.retention_days_heatmaps" }, feature: "analytics.heatmaps", cleanupTask: "analytics.retention" },
  { area: "Website analytics", what: "Visit sessions", where: ["analytics_sessions"], keep: { setting: "analytics.retention_days_sessions" }, feature: "analytics.first_party", cleanupTask: "analytics.retention" },
  // Website forms and contact
  {
    area: "Website forms",
    what: "Fake job reports: the reporter's contact details and screenshots",
    where: ["support_tickets", "files"],
    keep: { setting: "staff_check.report_keep_days" },
    feature: "site.staff_check",
    cleanupTask: "staff_check.purge_reports",
  },
  { area: "Website forms", what: "Offer letter checks: contact details and the worker's text", where: ["support_tickets"], keep: { setting: "offer_check.keep_days" }, feature: "site.offer_check", cleanupTask: "offer_check.purge" },
  { area: "Website forms", what: "Closed call-back requests", where: ["callback_requests"], keep: { setting: "callbacks.keep_days" }, feature: "site.callbacks", cleanupTask: "callbacks.daily" },
  { area: "Website forms", what: "Closed website chats and their messages", where: ["live_chats", "live_chat_messages"], keep: { setting: "live_chat.keep_days" }, feature: "site.live_chat", cleanupTask: "live_chat.purge" },
  {
    area: "Website forms",
    what: "Worker questions: the worker's own words on unpublished questions",
    where: ["worker_questions"],
    keep: { setting: "worker_questions.keep_days" },
    feature: "ops.worker_questions",
    cleanupTask: "worker_questions.purge",
  },
  { area: "Website forms", what: "Rejected and withdrawn worker stories", where: ["worker_stories"], keep: { setting: "stories.closed_keep_days" }, feature: "site.worker_stories", cleanupTask: "worker_stories.daily" },
  {
    area: "Website forms",
    what: "Students' campus drive link sign-ups",
    where: ["campus_drive_signups"],
    keep: { setting: "campus_drives.keep_days" },
    feature: "ops.campus_drives",
    cleanupTask: "campus_drives.purge",
  },
  {
    area: "Website forms",
    what: "Telegram job alert records",
    where: ["telegram_alert_sends"],
    keep: { fixed: 90, unit: "days", source: "src/modules/telegram-alerts/tasks.ts SENDS_KEEP_DAYS", from: "after the alert was sent" },
    feature: "telegram_alerts.bot",
    cleanupTask: "telegram_alerts.cleanup",
  },
  {
    area: "Website forms",
    what: "Workers who stopped the Telegram bot",
    where: ["telegram_subscribers"],
    keep: { fixed: 30, unit: "days", source: "src/modules/telegram-alerts/tasks.ts STOPPED_KEEP_DAYS", from: "after they stopped or blocked the bot" },
    feature: "telegram_alerts.bot",
    cleanupTask: "telegram_alerts.cleanup",
  },
  { area: "Website forms", what: "Website CVs", where: ["cv_submissions", "cv_submission_documents"], keep: { rule: "until deleted by staff" } },
  { area: "Website forms", what: "Test, training and interview day bookings", where: ["slot_bookings"], keep: { rule: "until deleted by staff" } },
  // Recruitment office
  {
    area: "Recruitment office",
    what: "Closed document requests and their items",
    where: ["document_requests", "document_request_items"],
    keep: { setting: "document_requests.keep_days" },
    feature: "ops.document_requests",
    cleanupTask: "document_requests.daily",
  },
  { area: "Recruitment office", what: "Interview scores, notes and interviewer names", where: ["interview_scores"], keep: { setting: "interview_scores.keep_months" }, feature: "ops.interview_scores", cleanupTask: "interview_scores.daily" },
  { area: "Recruitment office", what: "Walk-in tokens: first names and phone numbers", where: ["walkin_queue_tokens"], keep: { setting: "walkin_queue.keep_days" }, feature: "ops.walkin_queue", cleanupTask: "walkin_queue.daily" },
  {
    area: "Recruitment office",
    what: "WhatsApp batches and their contact history",
    where: ["whatsapp_batches", "whatsapp_batch_recipients"],
    keep: { setting: "whatsapp_batches.keep_days" },
    feature: "ops.whatsapp_batches",
    cleanupTask: "whatsapp_batches.daily",
  },
  {
    area: "Recruitment office",
    what: "Family contacts of workers abroad and the messages to them",
    where: ["worker_family_contacts", "worker_family_messages"],
    keep: { setting: "family_contacts.keep_days" },
    feature: "ops.family_contacts",
    cleanupTask: "family_contacts.cleanup",
  },
  {
    area: "Recruitment office",
    what: "Monthly salary checks of workers abroad",
    where: ["worker_salary_checks"],
    keep: { fixed: SALARY_CHECK_KEEP_MONTHS, unit: "months", source: "src/modules/salary-checks/rules.ts KEEP_MONTHS", from: "after the salary month (open problems stay until resolved)" },
    feature: "ops.salary_checks",
    cleanupTask: "salary_checks.daily",
  },
  {
    area: "Recruitment office",
    what: "Closed returning-worker records",
    where: ["worker_returns"],
    keep: { fixed: CLOSED_KEEP_DAYS, unit: "days", source: "src/modules/returning-workers/rules.ts CLOSED_KEEP_DAYS", from: "after they were closed" },
    feature: "ops.returning_workers",
    cleanupTask: "returning_workers.daily",
  },
  { area: "Recruitment office", what: "Medical and visa tracker steps", where: ["cv_travel_steps"], keep: { rule: "until deleted by staff", note: "Deleted with the CV." }, feature: "ops.medical_visa_tracker" },
  { area: "Recruitment office", what: "Urgent help requests", where: ["help_requests", "help_request_events"], keep: { rule: "until deleted by staff" }, feature: "ops.help_requests" },
  { area: "Recruitment office", what: "Contract problem reports", where: ["worker_contract_checks"], keep: { rule: "until deleted by staff" }, feature: "ops.contract_checks" },
  // Office systems
  { area: "Office systems", what: "Finished and cancelled staff tasks", where: ["tasks"], keep: { setting: "staff_tasks.keep_done_days" }, feature: "ops.staff_tasks", cleanupTask: "staff_tasks.cleanup" },
  { area: "Office systems", what: "Posted to log of social posts and their prepared pictures", where: ["social_posts", "files"], keep: { setting: "social.keep_days" }, feature: "social.posting", cleanupTask: "social.cleanup" },
  { area: "Office systems", what: "Run history of scheduled tasks", where: ["task_runs"], keep: { setting: "background_tasks.history_days" }, feature: "system.task_history", cleanupTask: "background_tasks.cleanup" },
];

export type DataMapRow = DataMapEntry & {
  /** "180 days", "24 months", or the rule in words. */
  period: string;
  /** Where the period comes from: the setting's label, the code constant, or the rule's note. */
  basis: string | null;
  /** The settings group holding the period (link target for settings.view holders). */
  settingGroup: string | null;
  /** On / off of the collecting feature; null = no switch (always collected). */
  featureOn: boolean | null;
  /** "Runs every day" for a scheduled task, or "Queued for each item" for a one-off task. */
  cleanupEvery: string | null;
};

const RULE_WORDS: Record<DataMapRule, string> = {
  "until deleted by staff": "Kept until staff delete it",
  "while the account is open": "While the account is open",
  "legal retention": "Kept by law (also after a deletion request)",
};

function plural(n: number, unit: "days" | "months"): string {
  return `${n} ${n === 1 ? unit.slice(0, -1) : unit}`;
}

function every(minutes: number): string {
  if (minutes === 1440) return "Runs every day";
  if (minutes === 60) return "Runs every hour";
  return minutes % 60 === 0 ? `Runs every ${minutes / 60} hours` : `Runs every ${minutes} minutes`;
}

function cleanupEvery(task: string | undefined): string | null {
  if (!task) return null;
  const recurring = RECURRING_TASKS.find((t) => t.type === task);
  return recurring ? every(recurring.everyMinutes) : "Queued for each item";
}

/** The map with today's setting values and switch states. Read-only; the page authorises (privacy.requests). */
export async function loadDataMap(): Promise<DataMapRow[]> {
  const settingKeys = [...new Set(DATA_MAP.flatMap((r) => ("setting" in r.keep ? [r.keep.setting] : [])))];
  const [values, on] = await Promise.all([getSettings(settingKeys), enabledFeatures()]);
  return DATA_MAP.map((entry) => {
    const keep = entry.keep;
    const base = { ...entry, featureOn: entry.feature ? on.has(entry.feature) : null, cleanupEvery: cleanupEvery(entry.cleanupTask) };
    if ("setting" in keep) {
      const def = SETTINGS[keep.setting];
      const value = Number(values[keep.setting]);
      return { ...base, period: plural(value, keep.setting.endsWith("_months") ? "months" : "days"), basis: `Setting: ${def.label}`, settingGroup: def.group };
    }
    if ("fixed" in keep) return { ...base, period: `${plural(keep.fixed, keep.unit)} ${keep.from}`, basis: `Fixed in the code: ${keep.source}`, settingGroup: null };
    return { ...base, period: RULE_WORDS[keep.rule], basis: keep.note ?? null, settingGroup: null };
  });
}
