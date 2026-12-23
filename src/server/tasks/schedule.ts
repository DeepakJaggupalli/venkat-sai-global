import type { RecurringTask } from "./types";

/**
 * Recurring tasks. The scheduler enqueues each type once per interval (dedupe key =
 * `${type}:${bucket}`), then the processor runs them via the handler registry.
 * The owning module implements the handler in its tasks.ts under exactly this type name.
 * `feature`: the switch (Settings, Modules) that owns the task; the scheduler skips it while the switch is off. Core work
 * and tasks that also delete old data (DPDP data minimisation) have no task-level switch: their handlers skip only the
 * reminders and messages while the feature is off, and the deletion always runs.
 */
export const RECURRING_TASKS: RecurringTask[] = [
  { type: "identity.cleanup", everyMinutes: 60, description: "Delete expired sessions and verification tokens" },
  { type: "system.cleanup", everyMinutes: 1440, description: "Purge expired rate-limit buckets, old dev outbox and finished tasks" },
  { type: "content.publish_scheduled", everyMinutes: 5, description: "Publish/expire scheduled CMS entries and announcements" },
  { type: "jobs.close_expired", everyMinutes: 60, description: "Close job postings past their deadline" },
  { type: "jobs.alerts_digest", everyMinutes: 1440, description: "Send job-alert digests to candidates", feature: "talent.job_alerts" },
  { type: "recruitment.interview_reminders", everyMinutes: 15, description: "Send interview reminders", feature: "notifications.interview_reminders" },
  { type: "recruitment.expire_offers", everyMinutes: 60, description: "Expire offers past their response deadline" },
  { type: "recruitment.expire_attributions", everyMinutes: 1440, description: "Expire partner candidate attributions past their window" },
  { type: "recruitment.expire_unlocks", everyMinutes: 60, description: "Withdraw employer file access when a profile unlock lapses" },
  { type: "operations.reminders", everyMinutes: 30, description: "Remind staff of due tasks and lead follow-ups", feature: "ops.staff_reminders" },
  { type: "staff_tasks.morning_summary", everyMinutes: 60, description: "Morning summary for each staff member of tasks due today and overdue (at the hour set in Settings, in their own time zone)", feature: "ops.staff_tasks_summary" },
  { type: "staff_tasks.cleanup", everyMinutes: 1440, description: "Delete finished and cancelled staff tasks after the keep period set in Settings" },
  { type: "commercial.renewals", everyMinutes: 1440, description: "Renewal reminders, expire lapsed subscriptions, expire credits" },
  { type: "analytics.aggregate", everyMinutes: 60, description: "Roll up analytics events into daily metrics", feature: "analytics.first_party" },
  { type: "analytics.retention", everyMinutes: 1440, description: "Delete analytics data past its retention period" },
  { type: "privacy.sla_watch", everyMinutes: 1440, description: "Alert on data-subject requests approaching their deadline" },
  { type: "support.sla_watch", everyMinutes: 60, description: "Flag tickets breaching SLA and escalate grievances" },
  { type: "staff_check.purge_reports", everyMinutes: 1440, description: "Clear the reporter's contact details and screenshots from closed fake job reports past the keep period" },
  { type: "offer_check.purge", everyMinutes: 1440, description: "Clear the contact details and the worker's text from closed offer letter checks past the keep period" },
  { type: "whatsapp_batches.daily", everyMinutes: 1440, description: "Close WhatsApp batches left open for 14 days and delete old batches with their contact history" },
  { type: "organizations.verification_expiry", everyMinutes: 1440, description: "Expire lapsed verifications/licences and warn before expiry" },
  { type: "documents.expiry_alerts", everyMinutes: 1440, description: "Daily digest of passports and documents expiring soon; remind the candidates", feature: "ops.document_expiry_alerts" },
  { type: "document_requests.daily", everyMinutes: 1440, description: "Expire document request links, remind people with an account about documents still missing, and delete old closed requests" },
  { type: "backup.daily_email", everyMinutes: 1440, description: "Email the daily Excel backup of the business data (to the business inbox unless another address is set)" },
  { type: "owner_report.weekly_email", everyMinutes: 1440, description: "On Mondays (India time), email last week's owner report to the staff chosen on the report's email page (off by default)", feature: "reports.owner_weekly" },
  { type: "exports.weekly", everyMinutes: 60, description: "Send the weekly export links on the day and hour each schedule sets (India time)", feature: "exports.schedules" },
  { type: "training.batch_reminders", everyMinutes: 1440, description: "Remind enrolled candidates about upcoming batches and assessments (reminders follow their switch; starting batches and expiring certificates always run)" },
  { type: "documents.auto_create", everyMinutes: 1440, description: "Create missing certificates and letters for finished courses and interns (they wait for approval)", feature: "documents.auto_create" },
  { type: "checkins.create", everyMinutes: 1440, description: "Make the safety check-ins for workers who travelled (the classic two on the days in Settings, or with care after flying on, the arrival, month 1, month 3 and month 6 check-ins) and tell the worker's own account", feature: "ops.worker_checkins" },
  { type: "family_contacts.sync", everyMinutes: 15, description: "Message families when a worker abroad checks in safely (SMS when switched on, otherwise a WhatsApp message for staff)", feature: "ops.family_contacts" },
  { type: "family_contacts.cleanup", everyMinutes: 1440, description: "Delete family contacts after the retention period or when the worker did not travel" },
  { type: "employer_feedback.create", everyMinutes: 1440, description: "Ask employers for feedback on placed workers (90 days after travel by default)", feature: "ops.employer_feedback" },
  { type: "employer_papers.expiry_alerts", everyMinutes: 1440, description: "Tell staff about employer papers (demand letters, powers of attorney, contracts) that expire soon or have just expired", feature: "ops.employer_papers" },
  { type: "returning_workers.daily", everyMinutes: 1440, description: "Remind workers abroad before their contract ends to tell us about their next job, and close or delete old returning-worker records" },
  { type: "worker_welfare.daily", everyMinutes: 60, description: "Once a day, tell staff about worker insurance policies ending soon; every hour, remind staff about emergency cases with no recent update (each part has its own switch)" },
  { type: "worker_stories.daily", everyMinutes: 1440, description: "Close wording changes workers did not answer, delete old rejected and withdrawn worker stories and unused story photos" },
  { type: "callbacks.daily", everyMinutes: 1440, description: "Delete closed call-back requests after the days set in Settings and close requests left open for more than 30 days" },
  { type: "live_chat.purge", everyMinutes: 1440, description: "Close website chats with no message for a day and delete closed chats after the days set in Settings" },
  { type: "salary_checks.daily", everyMinutes: 1440, description: "Ask workers abroad about last month’s salary on the day set in Settings, close unanswered months and delete old salary checks" },
  { type: "walkin_queue.daily", everyMinutes: 1440, description: "Close token queues left open after their day and clear first names and phone numbers on old tokens" },
  { type: "interview_scores.daily", everyMinutes: 1440, description: "Delete interview scores, notes and interviewer names older than the months set in Settings (applied results stay on the booking)" },
  { type: "online_interviews.reminders", everyMinutes: 15, description: "Before an online interview day starts: remind staff in the Command Centre and email the employer the link and the times in their time zone (each once, at the times set in Settings)", feature: "ops.online_interview_reminders" },
  { type: "seo.indexnow", everyMinutes: 1440, description: "Tell search engines (IndexNow) about new requirements, jobs and the landing pages that list them", feature: "seo.indexnow" },
  { type: "social.send_queued", everyMinutes: 5, description: "Send waiting posts to Facebook, Instagram, Telegram and Google within each account's 24-hour limit, and try failed posts again", feature: "social.posting" },
  { type: "social.cleanup", everyMinutes: 1440, description: "Delete rows of the Posted to log older than the days set in Social accounts, with their prepared pictures" },
  { type: "background_tasks.cleanup", everyMinutes: 1440, description: "Delete the run history of scheduled tasks older than the days set on Scheduled tasks" },
  { type: "worker_questions.purge", everyMinutes: 1440, description: "Clear the worker's own words from unpublished worker questions after the days set in Settings, decline questions left waiting that long, and delete the empty ones 30 days later" },
  { type: "campus_drives.purge", everyMinutes: 1440, description: "Remove students' link sign-ups of campus drives that ended more than the days set in Settings" },
  { type: "duplicates.finalise", everyMinutes: 1440, description: "Close the undo window of CV merges older than the days set in Settings", feature: "ops.duplicate_merge" },
  { type: "compliance.daily", everyMinutes: 1440, description: "Remind staff of company compliance dates coming up or overdue, and of eMigrate permissions whose validity ends soon (each part has its own switch)", feature: "ops.compliance" },
  { type: "telegram_alerts.cleanup", everyMinutes: 1440, description: "Delete Telegram job alert records older than 90 days and workers who stopped the bot more than 30 days ago" },
];
