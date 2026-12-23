/**
 * Notification events that belong to a switchable feature (client-safe). While the feature is switched off
 * (Settings, Modules) `notify()` sends nothing for the event on any channel (in-app, email, SMS, WhatsApp).
 * Events left out belong to the core (account, security, legal, billing) and are always sent.
 * The Modules page lists each switch's events from this map.
 */
import type { FeatureKey } from "@/config/features";

import type { NotificationEvent } from "./events";

export const EVENT_FEATURES: Partial<Record<NotificationEvent, FeatureKey>> = {
  // Background reminders and digests (each also skipped by its scheduled task while off)
  "job.alert_digest": "talent.job_alerts",
  "interview.reminder": "notifications.interview_reminders",
  "training.batch_starting": "training.batch_reminders",
  "assessment.reminder": "training.batch_reminders",
  "training.attendance_missing": "training.batch_attendance",
  "documents.expiry_digest": "ops.document_expiry_alerts",
  "documents.expiring": "ops.document_expiry_alerts",
  "work.daily_summary": "ops.staff_tasks_summary",
  "owner_report.weekly": "reports.owner_weekly",
  "employer_papers.expiry_digest": "ops.employer_papers",

  // Messages between staff and the portals
  "message.received": "messages.portal",

  // Workers abroad and their families
  "help.requested": "ops.help_requests",
  "family.contact_added": "ops.family_contacts",
  "family.checkin_safe": "ops.family_contacts",
  "family.cannot_reach": "ops.family_contacts",
  "checkin.contract_problem": "ops.contract_checks",
  "salary.problem": "ops.salary_checks",
  "salary.check_due": "ops.salary_checks",
  "salary.checks_ready": "ops.salary_checks",
  "returning.worker_back": "ops.returning_workers",
  "returning.contract_ending": "ops.returning_workers",
  "returning.contracts_ending": "ops.returning_workers",
  "story.received": "site.worker_stories",
  "story.withdrawn": "site.worker_stories",
  "story.confirm_wording": "site.worker_stories",
  "story.published": "site.worker_stories",
  "referral.friend_applied": "talent.refer_friend",

  // Office tools
  "document_request.created": "ops.document_requests",
  "document_request.uploaded": "ops.document_requests",
  "document_request.ask_again": "ops.document_requests",
  "document_request.reminder": "ops.document_requests",
  "employer_shortlist.answered": "ops.employer_shortlists",
  "employer_shortlist.shared": "ops.employer_shortlists",
  "employer_watch.changed": "ops.employer_watch",
  "partner_trust.money_reported": "ops.partner_trust",
  "interview_scores.submitted": "ops.interview_scores",
  "callback.requested": "site.callbacks",
  "social.post_failed": "social.failure_alerts",
  "question.received": "ops.worker_questions_alerts",
  "question.answered": "talent.worker_questions",
  "campus_drive.requested": "ops.campus_drive_alerts",
  "campus_drive.request_decided": "institution.drive_requests",
  "campus_drive.results_shared": "ops.campus_drive_results",
  "live_chat.started": "ops.live_chat_alerts",
  "export.schedule_ready": "exports.schedules",
  "quote.responded": "commercial.quote_alerts",
  "compliance.due_digest": "ops.compliance_reminders",
  "emigrate_permissions.expiry_digest": "ops.emigrate_reminders",
  "welfare.insurance_digest": "ops.welfare_reminders",
  "emergency.case_alert": "ops.emergency_alerts",
  "online_interview.starting": "ops.online_interview_reminders",
  "leave.requested": "hr.leave_alerts",
  "leave.decided": "hr.leave_alerts",
  "care.checkin_due": "care.notify",
  "booking.received": "site.bookings",
  "resume.requested": "services.resume_writing",
};

/** The feature an event depends on, or null (always sent). */
export function featureForEvent(event: NotificationEvent): FeatureKey | null {
  return EVENT_FEATURES[event] ?? null;
}
