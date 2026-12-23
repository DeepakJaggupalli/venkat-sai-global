/**
 * Notification event catalogue (client-safe).
 *
 * Every `notify({ event })` call must use a key from this list. The notifications module
 * provides a default template per event and channel (editable at /admin/notifications/templates).
 * `mandatory` events (security, legal, transactional receipts) ignore user opt-outs for email/in-app.
 */
export type NotificationChannel = "in_app" | "email" | "sms" | "whatsapp";

export type NotificationCategory =
  | "account"
  | "applications"
  | "interviews"
  | "job_alerts"
  | "recruitment"
  | "organization"
  | "billing"
  | "support"
  | "training"
  | "announcements"
  | "approvals"
  | "messages";

type EventDef = {
  label: string;
  category: NotificationCategory;
  defaultChannels: NotificationChannel[];
  mandatory?: boolean;
};

const e = (label: string, category: NotificationCategory, defaultChannels: NotificationChannel[], mandatory = false): EventDef => ({
  label,
  category,
  defaultChannels,
  mandatory,
});

export const NOTIFICATION_EVENTS = {
  // Account & security
  "account.welcome": e("Welcome to Venkat Sai Global", "account", ["in_app", "email"]),
  "account.password_changed": e("Password changed", "account", ["email", "in_app"], true),
  "account.security_alert": e("Security alert (new sign-in, 2FA change)", "account", ["email", "in_app"], true),
  "account.closed": e("Account closed", "account", ["email"], true),

  // Organisations
  "org.invitation": e("Invitation to join an organisation", "organization", ["email"], true),
  "org.verification_submitted": e("Verification submitted", "organization", ["in_app", "email"]),
  "org.verification_approved": e("Organisation verified", "organization", ["in_app", "email"], true),
  "org.verification_rejected": e("Verification not approved", "organization", ["in_app", "email"], true),
  "org.verification_changes_requested": e("Verification needs changes", "organization", ["in_app", "email"], true),
  "org.verification_expiring": e("Verification or licence expiring", "organization", ["in_app", "email"], true),
  "org.member_added": e("New team member", "organization", ["in_app"]),
  "org.status_changed": e("Organisation suspended or reactivated", "organization", ["in_app", "email"], true),
  // To the member who becomes owner when the previous sole owner's account is erased.
  "org.ownership_transferred": e("You are now the owner of an organisation", "organization", ["in_app", "email"], true),
  // To staff (orgs.manage): the only owner erased their account and nobody else could take over.
  "org.orphaned": e("Organisation left without an owner", "organization", ["in_app", "email"], true),
  "partner.licence_reviewed": e("Licence verification decision", "organization", ["in_app", "email"], true),
  "partner.agreement_issued": e("Partner agreement ready to review and accept", "organization", ["in_app", "email"], true),

  // Jobs
  "job.submitted": e("Job submitted for review", "recruitment", ["in_app"]),
  "job.approved": e("Job approved and published", "recruitment", ["in_app", "email"]),
  "job.rejected": e("Job not approved", "recruitment", ["in_app", "email"]),
  "job.changes_requested": e("Job needs changes", "recruitment", ["in_app", "email"]),
  "job.closing_soon": e("Job closing soon", "recruitment", ["in_app"]),
  // To the organisation (or the posting staff member) when a listing closes at its deadline / expiry date.
  "job.expired": e("Job listing closed after its deadline", "recruitment", ["in_app", "email"]),
  "job.alert_digest": e("New jobs matching your alerts", "job_alerts", ["email", "in_app"]),

  // Candidate profile (People Portal)
  // Staff decided on a document, credential, education or work-history entry the candidate's profile holds.
  "candidate.verification_updated": e("Profile verification update", "account", ["in_app", "email"]),

  // Applications (candidate-facing)
  "application.submitted": e("Application submitted", "applications", ["in_app", "email"], true),
  "application.status_changed": e("Application status updated", "applications", ["in_app", "email"]),
  "application.withdrawn": e("Application withdrawn", "applications", ["in_app"]),
  // Applications (employer/partner/staff-facing)
  "application.received": e("New application received", "recruitment", ["in_app", "email"]),

  // Interviews & assessments
  "interview.scheduled": e("Interview scheduled", "interviews", ["in_app", "email", "sms"]),
  "interview.rescheduled": e("Interview rescheduled", "interviews", ["in_app", "email", "sms"]),
  "interview.cancelled": e("Interview cancelled", "interviews", ["in_app", "email", "sms"]),
  "interview.reminder": e("Interview reminder", "interviews", ["in_app", "email", "sms"]),
  // To the organiser / panel when the candidate confirms, declines or asks to reschedule.
  "interview.response_received": e("Candidate responded to an interview invitation", "interviews", ["in_app", "email"]),
  "assessment.scheduled": e("Assessment scheduled", "interviews", ["in_app", "email", "sms"]),
  "assessment.result": e("Assessment result available", "interviews", ["in_app", "email"]),
  "assessment.cancelled": e("Assessment cancelled", "interviews", ["in_app", "email", "sms"]),
  "assessment.reminder": e("Assessment reminder", "interviews", ["in_app", "email", "sms"]),

  // Offers & placement
  "offer.issued": e("Offer issued", "applications", ["in_app", "email"], true),
  "offer.responded": e("Offer accepted / declined", "recruitment", ["in_app", "email"]),
  "placement.mobilisation_update": e("Mobilisation update", "applications", ["in_app", "email"]),
  "placement.joined": e("Joining confirmed", "recruitment", ["in_app"]),
  "mobilisation.document_submitted": e("Worker or partner sent a travel document to check (staff)", "recruitment", ["in_app"]),
  // Document request links (src/modules/document-requests): codes and counts only, never names, numbers, file names or links to files.
  "document_request.created": e("Our team asked you for documents", "applications", ["in_app", "email"]),
  "document_request.uploaded": e("A person sent a document you asked for (staff)", "recruitment", ["in_app"]),
  "document_request.ask_again": e("Please send a document again", "applications", ["in_app", "email"]),
  "document_request.reminder": e("Reminder: documents we asked for", "applications", ["in_app", "email"]),

  // Requirements (employer-facing + staff)
  "requirement.received": e("Workforce requirement received", "recruitment", ["in_app", "email"]),
  // Staff only (recruitment.manage): an employer marked Do not send on the internal watch list, or that flag cleared.
  "employer_watch.changed": e("Employer marked Do not send, or that flag cleared (staff)", "recruitment", ["in_app", "email"]),
  // Staff only (partners.manage): a public fake job report is linked to a sourcing partner (ops.partner_trust); never sent to the partner.
  "partner_trust.money_reported": e("A candidate reported that a sourcing partner asked for money (staff)", "recruitment", ["in_app", "email"]),
  "requirement.status_changed": e("Requirement status updated", "recruitment", ["in_app", "email"]),
  // Daily staff digest (requirements.manage, in-app) + business inbox copy: employer papers that expire soon or have just expired.
  "employer_papers.expiry_digest": e("Employer papers expiring soon (staff digest)", "recruitment", ["in_app", "email"]),
  // Staff (requirement owner, shortlist creator and sharer): the employer sent answers on a shortlist link (counts only, never names or notes).
  "employer_shortlist.answered": e("Employer answered a shortlist (staff)", "recruitment", ["in_app", "email"]),
  // The requirement's contact email, only when staff press "Email the link": the private shortlist page for the employer.
  "employer_shortlist.shared": e("Shortlist link sent to the employer contact (email)", "recruitment", ["email"]),
  // Staff (requirement owner, interview day creator and sharer): the employer saved interview scores (src/modules/interview-scores; counts only, never names, scores or notes).
  "interview_scores.submitted": e("Employer saved interview scores (staff)", "recruitment", ["in_app", "email"]),

  // Enquiries from the public contact forms (staff alert; the sender's acknowledgement passes `forStaff: false`)
  "enquiry.received": e("Enquiry received", "support", ["in_app", "email"]),
  // A CV sent through the public "Send your CV" form (staff alert + business inbox copy)
  "cv.received": e("CV received from the website", "recruitment", ["in_app", "email"]),
  "resume.requested": e("Resume service request received", "recruitment", ["in_app", "email"]),
  // A trade test or training seat booked on the public /book page (staff alert + business inbox copy)
  "booking.received": e("Trade test or training seat booked", "recruitment", ["in_app", "email"]),
  // A worker abroad answered "no" or "not sure" to "Is your job and pay the same as your contract?" (staff + business
  // inbox copy; never the worker's comment or phone number).
  "checkin.contract_problem": e("Worker says the job or pay is not as in the contract (staff)", "recruitment", ["in_app", "email"]),
  // Daily digest of passports (6/3/1 months) and documents (30 days) reaching an expiry reminder (staff + business inbox).
  "documents.expiry_digest": e("Passports and documents expiring soon (staff digest)", "recruitment", ["in_app", "email"]),
  // The candidate's own passport, document or credential expires soon (6, 3 or 1 month before).
  "documents.expiring": e("Your passport or document expires soon", "account", ["in_app", "email"]),
  // A worker abroad (or their family) pressed "I need help": every candidates.manage holder + business inbox copy (urgent queue).
  // SMS and WhatsApp are added per call (help-requests/alerts.ts) so the "recruitment" preference defaults stay unchanged.
  "help.requested": e("Urgent help request from a worker abroad (staff)", "recruitment", ["in_app", "email"], true),
  // Returning workers (src/modules/returning-workers). Staff (candidates.manage, in-app) + business inbox copy when a
  // worker we placed says in the People Portal they are back; never the phone or the worker's note.
  "returning.worker_back": e("A worker we placed is back and wants a new job (staff)", "recruitment", ["in_app", "email"]),
  // To the worker's own account before a contract end they or staff recorded. Category "account" on purpose: it adds
  // no channel to the recruitment preference defaults.
  "returning.contract_ending": e("Your contract ends soon: tell us about your next job", "account", ["in_app", "email"]),
  // Daily staff digest (in-app) when contract-end reminders went out.
  "returning.contracts_ending": e("Worker contracts ending soon (staff digest)", "recruitment", ["in_app"]),
  // Monthly salary check (src/modules/salary-checks). A worker abroad answered late, not paid or paid less: staff
  // (candidates.manage, in-app) + business inbox copy, once per month asked; never the worker's note or phone number.
  "salary.problem": e("Worker says their salary was late, not paid or paid less (staff)", "recruitment", ["in_app", "email"]),
  // To the worker's own account when the month's question is made. Category "account" on purpose (as
  // returning.contract_ending): it adds no channel to the recruitment preference defaults.
  "salary.check_due": e("Tell us about your salary for last month", "account", ["in_app", "email"]),
  // Monthly staff digest (in-app) when the month's salary checks are ready to send on WhatsApp.
  "salary.checks_ready": e("Monthly salary checks ready to send (staff digest)", "recruitment", ["in_app"]),
  // Weekly owner report (src/modules/owner-report): Monday copy to the staff chosen on /admin/reports/weekly/email; counts only, no money amounts, no names.
  "owner_report.weekly": e("Weekly owner report (staff chosen in the report settings)", "recruitment", ["email", "in_app"]),
  // Refer a friend for workers (src/modules/referrals): to the account whose verified phone is the referrer's, when a counted friend applies; no friend name or number.
  "referral.friend_applied": e("A friend applied through your referral link", "account", ["in_app"]),
  // Worker stories with consent (src/modules/worker-stories). Staff (candidates.manage, in-app): a story arrived, or a
  // story that had been on the website was removed by its worker; never the text or the name.
  "story.received": e("A worker shared their story (staff)", "recruitment", ["in_app"]),
  "story.withdrawn": e("A worker removed their story from the website (staff)", "recruitment", ["in_app"]),
  // To the worker's own account. Category "account" on purpose (as referral.friend_applied).
  "story.confirm_wording": e("Please check a small change to your story", "account", ["in_app", "email"]),
  "story.published": e("Your story is on our website", "account", ["in_app"]),
  // Request a call back (src/modules/callbacks). Staff (candidates.manage, in-app): someone asked us to phone them;
  // reference, topic, time window and language only, never the name or the number.
  "callback.requested": e("Someone asked for a call back (staff)", "recruitment", ["in_app"]),
  // Post everywhere (src/modules/social). Staff (content.publish, in-app): a post failed after every try; title, channel
  // and reason only, never a token.
  "social.post_failed": e("A post to Facebook, Instagram, Telegram or Google failed (staff)", "approvals", ["in_app"]),
  // Worker questions (src/modules/worker-questions). Staff (support.view, in-app): a worker asked a question; topic only,
  // never the question or the name. To the worker's own account (category "account", as story.published): the answer is ready.
  "question.received": e("A worker asked a question (staff)", "support", ["in_app"]),
  "question.answered": e("Our office answered your question", "account", ["in_app"]),

  // Recruitment partners
  "partner.assignment_created": e("New requirement assigned", "recruitment", ["in_app", "email"]),
  "partner.assignment_updated": e("Assignment paused, resumed, completed or revoked", "recruitment", ["in_app", "email"]),
  "partner.submission_status_changed": e("Submission status updated", "recruitment", ["in_app", "email"]),
  // Staff review queue: a partner submitted a candidate.
  "partner.submission_received": e("New partner submission to review", "recruitment", ["in_app"]),
  // Privacy notice to a person whose details a partner submitted (how to review / claim the profile or object).
  "candidate.partner_submission_notice": e("A recruitment partner shared your profile", "account", ["email", "sms", "in_app"], true),
  "partner.document_requested": e("Document requested", "recruitment", ["in_app", "email"]),

  // Training
  "training.enrolment_confirmed": e("Enrolment confirmed", "training", ["in_app", "email"]),
  "training.batch_starting": e("Batch starting soon", "training", ["in_app", "email", "sms"]),
  "training.certificate_issued": e("Certificate issued", "training", ["in_app", "email"]),
  "training.certificate_revoked": e("Certificate revoked", "training", ["in_app", "email"], true),
  "training.enrolment_received": e("New enrolment request", "training", ["in_app"]),
  "training.enrolment_updated": e("Enrolment waitlisted, declined or cancelled", "training", ["in_app", "email"]),
  // Daily digest (training.batch_reminders): Venkat Sai batches with a class day and no attendance saved (batch codes only).
  "training.attendance_missing": e("Attendance not taken on a class day (staff)", "training", ["in_app"]),
  // Campus drive manager (src/modules/campus-drives). Staff (training.manage, in-app): an institution asked for a drive;
  // institution name, trades and student count only. Institution members (institution.placements.manage): the office
  // scheduled or declined their request, or shared a drive's results (counts only in the message, never student names).
  "campus_drive.requested": e("An institution asked for a campus drive (staff)", "training", ["in_app"]),
  "campus_drive.request_decided": e("Your campus drive request was scheduled or declined", "training", ["in_app", "email"]),
  "campus_drive.results_shared": e("Campus drive results are ready", "training", ["in_app", "email"]),
  // Live chat with the office (src/modules/live-chat). Staff (support.view, in-app): a website visitor started a chat;
  // the chat reference and the page only, never the message text, name or phone.
  "live_chat.started": e("Someone started a chat on the website (staff)", "support", ["in_app"]),
  // Export centre weekly exports (src/modules/exports). The staff chosen on a schedule: a link to download the list;
  // the list name and the schedule name only, never rows.
  "export.schedule_ready": e("Your weekly export is ready to download (staff chosen on the schedule)", "recruitment", ["email", "in_app"]),
  // Wave 14. Quotes (src/modules/quotes). Staff (commercial.view): an employer accepted or declined a quote; quote code,
  // requirement code, organisation name and the answer only.
  "quote.responded": e("An employer accepted or declined a quote (staff)", "billing", ["in_app", "email"]),
  // Compliance tracker (src/modules/compliance). Daily digests: company compliance dates coming up or overdue (staff with
  // settings.view and the person in charge; titles and dates only), and eMigrate permissions ending soon
  // (requirements.view; requirement codes and dates only).
  "compliance.due_digest": e("Company compliance dates coming up or overdue (staff digest)", "organization", ["in_app", "email"]),
  "emigrate_permissions.expiry_digest": e("eMigrate permissions ending soon (staff digest)", "recruitment", ["in_app", "email"]),
  // Worker insurance and emergencies (src/modules/worker-welfare). Staff only. Insurance digest (recruitment.mobilisation):
  // counts and CV / mobilisation codes, never policy numbers. Emergency case opened or without an update (candidates.manage):
  // case code and kind only, never health, legal or death details.
  "welfare.insurance_digest": e("Worker insurance policies ending soon (staff digest)", "recruitment", ["in_app", "email"]),
  "emergency.case_alert": e("An emergency case was opened or has had no update (staff)", "recruitment", ["in_app", "email"]),
  // Online interviews (src/modules/online-interviews). Staff (recruitment.assessments, in-app): an online interview day
  // starts soon; slot code, title and time only.
  "online_interview.starting": e("An online interview day starts soon (staff)", "interviews", ["in_app"]),
  // Wave 15. Staff leave (src/modules/staff-attendance). Managers (tasks.team): a staff member asked for leave; their name,
  // the dates and the number of days only, never the kind or the reason. The staff member: their request was approved or
  // declined, with the manager's note.
  "leave.requested": e("A staff member asked for leave (managers)", "organization", ["in_app", "email"]),
  "leave.decided": e("Your leave request was approved or declined (staff)", "organization", ["in_app", "email"]),
  // Wave 16. Care after flying (src/modules/care): to the worker's own account (linked by verified phone) when a care
  // check-in is due; the kind and the private link only. Category "account" on purpose (as salary.check_due): it adds no
  // channel to the recruitment preference defaults.
  "care.checkin_due": e("Tell us how you are doing abroad (care check-in)", "account", ["in_app", "email"]),

  // Billing
  "billing.invoice_issued": e("Invoice issued", "billing", ["in_app", "email"], true),
  "billing.payment_received": e("Payment received", "billing", ["in_app", "email"], true),
  "billing.payment_failed": e("Payment failed", "billing", ["in_app", "email"], true),
  "billing.renewal_due": e("Subscription renewal due", "billing", ["in_app", "email"]),
  "billing.subscription_expired": e("Subscription expired", "billing", ["in_app", "email"], true),
  "billing.credits_low": e("Credits running low", "billing", ["in_app", "email"]),
  "billing.refund_processed": e("Refund processed", "billing", ["in_app", "email"], true),
  // Subscription started (incl. trial), activated after payment, plan changed, cancellation scheduled or cancelled.
  // data: planName, change (started|trial_started|activated|cancel_scheduled|cancelled), status, periodEnd (YYYY-MM-DD).
  "billing.subscription_changed": e("Subscription started, changed or cancelled", "billing", ["in_app", "email"], true),
  // Billing dispute opened (staff alert, data.forStaff = true) or its status changed (organisation).
  // data: status, resolution, reason (staff only), forStaff.
  "billing.dispute_updated": e("Billing dispute opened or updated", "billing", ["in_app", "email"]),
  // Recruitment-partner settlement approved, paid, cancelled or dispute resolved (partner members with
  // partner.settlements.view); partner disputes alert staff (data.forStaff = true).
  // data: code, change, status, amount (formatted net payable), periodStart, periodEnd, paymentReference, note, reason.
  "partner.settlement_updated": e("Partner settlement approved, paid or disputed", "billing", ["in_app", "email"], true),

  // Support, privacy
  "support.ticket_created": e("Support request received", "support", ["in_app", "email"], true),
  "support.ticket_reply": e("New reply on your support request", "support", ["in_app", "email"]),
  "support.ticket_resolved": e("Support request resolved", "support", ["in_app", "email"]),
  "support.sla_breached": e("Support deadline missed or close (staff)", "support", ["in_app", "email"]),
  "privacy.request_received": e("Data request received", "account", ["email", "in_app"], true),
  "privacy.request_completed": e("Data request completed", "account", ["email", "in_app"], true),

  // Approvals (staff + submitters)
  "approval.submitted": e("New item awaiting approval", "approvals", ["in_app"]),
  "approval.assigned": e("Approval assigned to you", "approvals", ["in_app", "email"]),
  "approval.decided": e("Your submission was reviewed", "approvals", ["in_app", "email"]),

  // Internal work (staff): leads, enquiries, requirements, tickets and tasks assigned / due
  "work.assigned": e("Work assigned to you", "approvals", ["in_app", "email"]),
  "work.reminder": e("Task or follow-up due", "approvals", ["in_app", "email"]),
  // Staff tasks morning summary (src/modules/operations/task-summary.ts): counts only, never task titles or records.
  "work.daily_summary": e("Morning summary of your tasks", "approvals", ["in_app", "email"]),

  // Messages & announcements
  "message.received": e("New message", "messages", ["in_app", "email"]),
  "announcement.published": e("Announcement", "announcements", ["in_app"]),

  // Family contacts of workers abroad (src/modules/family-contacts). The two family messages go only to raw phone
  // numbers by SMS (when SMS is on and configured). They sit in "account" on purpose: that category already has SMS on
  // by default (candidate.partner_submission_notice), so adding them changes no user's preference defaults
  // (categoryChannelDefault); "recruitment" would switch SMS on for every user of that category.
  "family.contact_added": e("Family contact added: welcome message to the family (SMS)", "account", ["sms"]),
  "family.checkin_safe": e("Worker checked in safely: message to the family (SMS)", "account", ["sms"]),
  // Staff (candidates.manage): a family pressed "We cannot reach them". Mandatory: nobody can opt out of a safety alert.
  "family.cannot_reach": e("A family cannot reach a worker abroad (staff)", "recruitment", ["in_app", "email"], true),
} as const satisfies Record<string, EventDef>;

export type NotificationEvent = keyof typeof NOTIFICATION_EVENTS;
