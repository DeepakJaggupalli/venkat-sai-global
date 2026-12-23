import { SETTINGS, type SellerDetailsSetting, type SettingKey } from "@/config/settings";

/**
 * Typed editing model for the platform settings catalogue (pure, client-safe).
 * `SETTINGS` (src/config/settings.ts) is the source of truth for keys, labels, groups and defaults;
 * this file adds input kinds and validation bounds so the Command Centre can render and check them.
 */

export type SettingInputKind = "boolean" | "number" | "text" | "currency" | "country" | "seller";

export type SettingMeta = {
  key: SettingKey;
  label: string;
  group: string;
  kind: SettingInputKind;
  min?: number;
  max?: number;
  maxLength?: number;
  hint?: string;
};

/** Groups edited on their own pages (not on the settings home). */
export const DEDICATED_GROUPS: Record<string, { href: string; label: string }> = {
  Security: { href: "/admin/settings/security", label: "Security" },
  "Resume service": { href: "/admin/resume-requests", label: "Resume service" },
  Backup: { href: "/admin/system/backup", label: "Backup" },
  "Certificates and letters": { href: "/admin/documents", label: "Certificates and letters" },
  Payments: { href: "/admin/payments", label: "UPI payments" },
  "Search engines": { href: "/admin/seo", label: "Search engines" },
  "Google reviews": { href: "/admin/reviews/google", label: "Google reviews" },
  "Offer checker": { href: "/admin/offer-check", label: "Offer checker" },
  "Owner report": { href: "/admin/reports/weekly/email", label: "Weekly report email" },
  Modules: { href: "/admin/settings/modules", label: "Modules and feature flags" },
  // Post everywhere (src/app/admin/social).
  "Social accounts": { href: "/admin/social/accounts", label: "Social accounts" },
  "Social account secrets": { href: "/admin/social/accounts", label: "Social accounts" },
  "Social captions": { href: "/admin/social/captions", label: "Social captions" },
  "Social caption templates": { href: "/admin/social/captions", label: "Social captions" },
  "Post everywhere defaults": { href: "/admin/social/defaults", label: "Post everywhere defaults" },
  "Share kit": { href: "/admin/social/share-kit", label: "Share kit sites" },
  "Share kit sites": { href: "/admin/social/share-kit", label: "Share kit sites" },
  // Wave B: admin power tools.
  "Website text": { href: "/admin/content/text", label: "Website text" },
  "Website look": { href: "/admin/content/look", label: "Website look" },
  "Homepage layout": { href: "/admin/content/look", label: "Website look" },
  "Form fields": { href: "/admin/settings/forms", label: "Form fields" },
  "Background tasks": { href: "/admin/system/schedule", label: "Scheduled tasks" },
  "Background task pauses": { href: "/admin/system/schedule", label: "Scheduled tasks" },
  "Quiet hours": { href: "/admin/notifications/rules", label: "Notification rules" },
  "Phone alerts": { href: "/admin/notifications/rules", label: "Notification rules" },
  // Wave 9: worker guides and branding.
  "Office weekly hours": { href: "/admin/settings/office-hours", label: "Office hours" },
  "Office hours": { href: "/admin/settings/office-hours", label: "Office hours" },
  Letterhead: { href: "/admin/settings/branding", label: "Letterhead and emails" },
  "Email look": { href: "/admin/settings/branding", label: "Letterhead and emails" },
  // Wave 10: the office expense book page (owner only) edits its own number.
  "Office expenses": { href: "/admin/commercial/expenses", label: "Office expenses" },
  // Wave 16: the Telegram job alerts bot token is written only by its own page.
  "Telegram alerts secrets": { href: "/admin/telegram-alerts", label: "Telegram job alerts" },
};

/** Groups holding encrypted secrets: written only by their own page's service (never by the settings group form, never audited with values). */
export const SECRET_GROUPS: ReadonlySet<string> = new Set(["Social account secrets", "Telegram alerts secrets"]);

/** Validation bounds and hints. Anything not listed gets the defaults derived from its type. */
const OVERRIDES: Partial<Record<SettingKey, Partial<SettingMeta>>> = {
  "security.password_min_length": { min: 8, max: 128, hint: "Applies to new and changed passwords. 10 or more is recommended." },
  "security.max_failed_logins": { min: 3, max: 50 },
  "checkins.first_day": { min: 1, max: 60, hint: "A short WhatsApp check-in for the worker (reached safely, paid on time, treated well)." },
  "checkins.second_day": { min: 0, max: 180, hint: "Must be later than the first. 0 = only one check-in." },
  "help_requests.remind_after_minutes": { min: 5, max: 720, hint: "Help requests alert the team at once. If nobody presses Take it within this time, everyone is reminded once." },
  "family_contacts.keep_days": {
    min: 90,
    max: 1095,
    hint: "Family contacts and their private page are deleted this many days after the worker travels. Workers who do not travel lose them 30 days after leaving the Visa, Ticket or Departed stage.",
  },
  "employer_feedback.after_days": { min: 30, max: 365, hint: "A private link for the employer to rate the worker's work and conduct (Employer feedback page)." },
  "employer_shortlists.link_days": { min: 1, max: 90, hint: "The default when staff share a shortlist link. Each link can be extended later without changing it, up to 90 days." },
  "returning_workers.remind_days_before": {
    min: 0,
    max: 120,
    hint: "Workers with a People Portal account, and the team, are reminded this many days before a contract end date that the worker or staff recorded. 0 = no reminders.",
  },
  "whatsapp_batches.max_recipients": { min: 1, max: 200, hint: "Bigger batches take longer and look like bulk messaging to WhatsApp. Requirement matches list at most 200 people." },
  "whatsapp_batches.daily_opens_per_staff": { min: 10, max: 500, hint: "WhatsApp may restrict a business number that messages many people who have not saved it. Keep this modest." },
  "whatsapp_batches.repeat_gap_days": { min: 0, max: 30, hint: "People who got the same template within this many days are left out of a new batch." },
  "whatsapp_batches.keep_days": { min: 90, max: 730, hint: "Older batches, with who was messaged and when, are deleted every day. Opt-outs are kept." },
  "salary_checks.day_of_month": {
    min: 1,
    max: 28,
    hint: "The question is about the month before. Pick a day after workers are usually paid. Up to 28, so every month has the day.",
  },
  "salary_checks.max_months": {
    min: 1,
    max: 60,
    hint: "Counted from the first full month after travel. Checks also stop when the worker tells us they are back or their recorded contract has ended.",
  },
  "employer_scorecard.lookback_months": { min: 3, max: 120, hint: "Older problems and late payments still show on the scorecard but no longer change the signal." },
  "employer_scorecard.concern_workers": { min: 2, max: 50, hint: "One worker with a problem makes the signal Watch. This many different workers in the counted months make it Concern." },
  "employer_scorecard.overdue_watch_days": {
    min: 1,
    max: 365,
    hint: "An unpaid invoice this many days past its due date, or invoices paid this many days late on average, make the signal Watch.",
  },
  "employer_scorecard.overdue_concern_days": {
    min: 2,
    max: 730,
    hint: "An unpaid invoice this many days past its due date makes the signal Concern. Keep it above the Watch days (the scorecard uses Watch days + 1 if it is not).",
  },
  "walkin_queue.keep_days": { min: 1, max: 365, hint: "After this, tokens keep only their number, status and times, for the day counts. Bookings are not changed." },
  "document_requests.link_days": { min: 1, max: 60, hint: "Counted from when the request is made; adding items or making a new link starts it again." },
  "document_requests.reminder_days": { min: 1, max: 14, hint: "People with an account get an in-app and email reminder; others show under Reminder due for a WhatsApp reminder." },
  "document_requests.max_reminders": { min: 0, max: 5 },
  "document_requests.keep_days": { min: 30, max: 730, hint: "Accepted documents stay with the CV or profile. Uploads that were never accepted are deleted with the request." },
  "interview_scores.link_days_after": { min: 0, max: 14, hint: "0 = the link stops at the end of the interview day. The link never works more than 30 days after it was shared." },
  "interview_scores.keep_months": { min: 3, max: 120, hint: "After this, the scores, notes and interviewer names are deleted. The result you applied stays on the booking." },
  "staff_tasks.summary_hour": {
    min: 5,
    max: 12,
    hint: "Sent once a day to staff who have tasks due today or overdue. It is also the time used for Tomorrow and Next week follow-ups and snoozes.",
  },
  "staff_tasks.remind_minutes_before": { min: 0, max: 1440, hint: "Reminders are checked every 30 minutes, so they can arrive up to 30 minutes early. 0 = at the due time." },
  "staff_tasks.keep_done_days": { min: 30, max: 1825, hint: "Older finished tasks and their notes are deleted every day. Open tasks are never deleted." },
  "callbacks.keep_days": { min: 30, max: 730, hint: "Counted from when the request was closed. Open requests are never deleted. A CV or task made from a request stays." },
  "medical_visa.stuck_days": { min: 2, max: 60, hint: "The tracker board and the CV card show a warning when the current step (medical, visa, stamping, emigration clearance or ticket) has not changed for this many days." },
  "stories.confirm_days": { min: 7, max: 60, hint: "After this, the suggestion closes and the story goes back to To approve with the worker's own words." },
  "stories.closed_keep_days": { min: 30, max: 730, hint: "Rejected stories (text and photo) and withdrawn stories are deleted after this many days." },
  "security.lockout_minutes": { min: 1, max: 1440 },
  "privacy.data_request_sla_days": { min: 1, max: 90, hint: "The DPDP Rules set the outer limit; keep this at or below it." },
  "privacy.grievance_ack_hours": { min: 1, max: 168, hint: "Shown on the grievance page and used for acknowledgement alerts." },
  "privacy.grievance_resolution_days": { min: 1, max: 30, hint: "Shown on the grievance page. Confirm the legal limit with counsel before changing it." },
  "privacy.policy_version": { maxLength: 40, hint: "Changing this asks signed-in people to review the updated notice." },
  "privacy.terms_version": { maxLength: 40 },
  "analytics.retention_days_events": { min: 1, max: 3650 },
  "analytics.retention_days_heatmaps": { min: 1, max: 3650 },
  "analytics.retention_days_sessions": { min: 1, max: 3650 },
  "analytics.clarity_project_id": { maxLength: 40, hint: "Only used when Clarity is switched on in Modules and the visitor consents." },
  "analytics.ga4_measurement_id": { maxLength: 40, hint: "Format G-XXXXXXX. Only used with consent." },
  "analytics.consent_version": { maxLength: 20 },
  "commercial.default_currency": { kind: "currency", hint: "Used only when a record has no currency of its own." },
  "commercial.invoice_prefix_note": { maxLength: 500 },
  "commercial.grace_period_days": { min: 0, max: 90 },
  "commercial.invoice_due_days": { min: 0, max: 120 },
  "commercial.default_tax_code": { maxLength: 10 },
  "orgs.invitation_ttl_days": { min: 1, max: 60 },
  "recruitment.application_edit_window_hours": { min: 0, max: 720, hint: "0 means applications cannot be edited after submission." },
  "recruitment.job_default_duration_days": { min: 1, max: 365 },
  "recruitment.partner_attribution_days": { min: 1, max: 730 },
  "recruitment.profile_unlock_days": { min: 1, max: 730 },
  "employer_papers.expiry_warning_days": { min: 1, max: 180, hint: "Papers that expire within this many days show “Expiring” on requirements and go into the daily staff alert." },
  "referrals.reward_text": {
    maxLength: 200,
    hint: "Shown on /refer exactly as written. Include the currency, and say when it is paid. Leave blank and the page shows no amount.",
  },
  "referrals.monthly_limit": { min: 1, max: 100, hint: "Counted per calendar month. CVs over the limit are still received and listed under Referrals, Not counted; you can link them by hand." },
  "training.attendance_certificate_min_percent": {
    min: 0,
    max: 100,
    hint: "The batch page offers a certificate of attendance only to trainees at or above this attendance. 0 = everyone. The certificate always prints the real figure.",
  },
  "platform.home_country": { kind: "country" },
  "backup.daily_email_to": { maxLength: 254, hint: "Leave blank to send it to the business inbox." },
  "support.sla_hours_urgent": { min: 1, max: 720 },
  "support.sla_hours_high": { min: 1, max: 720 },
  "support.sla_hours_normal": { min: 1, max: 720 },
  "support.sla_hours_low": { min: 1, max: 720 },
  "staff_check.report_keep_days": {
    min: 90,
    max: 1095,
    hint: "Counted from when a fake job report is resolved or closed. Keep a report open or on hold if the police or a court still need the screenshot.",
  },
  "offer_check.keep_days": {
    min: 30,
    max: 730,
    hint: "Counted from when an offer check is resolved or closed. Then the worker's name, phone, email and their own text are cleared every day.",
  },
  "features.off_message": { maxLength: 200, hint: "Shown when someone sends a form for a service that is switched off in Modules. Pages of a switched-off service show Page not found." },
  "site.home_requirements_count": { min: 3, max: 12, hint: "The newest published requirement posters on the homepage. All of them stay on /requirements." },
  "site.home_reviews_count": { min: 3, max: 12, hint: "Approved worker reviews on the homepage. Nothing shows until a review is approved." },
  "today_board.item_limit": { min: 3, max: 20, hint: "Each Today board block lists this many items, then a See all link to the full list." },
  // Post everywhere (x1 social accounts, x2 captions, x5 share kit).
  "social.facebook_daily_limit": { min: 1, max: 100, hint: "Posts to the Facebook Page in any 24 hours. More wait in the queue for the next free slot." },
  "social.instagram_daily_limit": { min: 1, max: 50, hint: "Instagram allows 50 posts made through its API in a rolling 24 hours. Stories count too. More wait in the queue." },
  "social.telegram_daily_limit": { min: 1, max: 500, hint: "Posts to the Telegram channel in any 24 hours. More wait in the queue." },
  "social.google_daily_limit": { min: 1, max: 200, hint: "Google's standard Indexing API quota is 200 notices a day. More wait in the queue." },
  "social.max_attempts": { min: 1, max: 10, hint: "A post that still fails is marked Failed in the Posted to log, with the reason and a Retry button." },
  "social.retry_minutes": { min: 5, max: 1440, hint: "Waiting helps with short outages and channel limits." },
  "social.keep_days": { min: 30, max: 1095, hint: "Older rows of the Posted to log and their prepared pictures are deleted every day. The posts on Facebook, Instagram and Telegram stay." },
  "social.registration_line": {
    maxLength: 200,
    hint: "For example our recruiting agent registration as shown on eMigrate. Only a registration we hold and have checked. Blank = no line.",
  },
  "social.no_fee_line": { maxLength: 200, hint: "Always added to every post. Keep it clear: candidates never pay a placement fee." },
  "social.hashtags": { maxLength: 300, hint: "Separated by spaces, for example #GulfJobs. Blank = none." },
  "social.extra_line": { maxLength: 300, hint: "Optional line in Telugu or Hindi added after the English text. Blank = none." },
  "social.image_background": { maxLength: 7, hint: "A colour like #ffffff. Fills the space around the poster so it fits the 4:5 feed and 9:16 story sizes." },
  "share_kit.link_days": { min: 1, max: 30, hint: "A CV sent from the same phone within this many days of opening a site's link counts for that site." },
  // Wave B: admin power tools.
  "public_text.preview_minutes": { min: 5, max: 480, hint: "After Preview drafts, the staff member sees their unpublished text on the real pages for this long. Visitors never see drafts." },
  "site.theme_preset": { maxLength: 40, hint: "Only the checked colour sets on the Website look page; every one keeps text readable (WCAG AA)." },
  "site.logo_media_id": { maxLength: 36, hint: "Chosen on the Website look page from an image in the media library." },
  "site.logo_alt": { maxLength: 120, hint: "Read out by screen readers. Usually the business name." },
  "custom_fields.max_per_form": { min: 1, max: 30, hint: "Active extra questions on one form. Archived questions do not count." },
  "background_tasks.history_days": { min: 7, max: 730, hint: "Older run records are deleted every day. The tasks themselves are not affected." },
  "background_tasks.max_pause_days": { min: 1, max: 30, hint: "Tasks that delete old personal data (privacy rules) cannot stay paused longer than this." },
  "notifications.quiet_hours_start": { min: 0, max: 23, hint: "From this hour SMS, WhatsApp and phone push of non-urgent messages wait. In-app messages and emails are not held back." },
  "notifications.quiet_hours_end": { min: 0, max: 23, hint: "Held messages go out from this hour. Set the same hour as the start for no quiet hours." },
  "staff_push.max_devices": { min: 1, max: 10, hint: "The oldest phone stops getting alerts when a staff member turns them on on one more phone." },
  // Wave 9: worker guides and branding.
  "work_english.flashcards_per_round": { min: 5, max: 50, hint: "Cards shown in one practice round on English for work. Nothing a worker answers is stored." },
  "time_tool.call_from_hour": { min: 0, max: 23, hint: "Used by the time converter to suggest good times to call family in India." },
  "time_tool.call_until_hour": { min: 0, max: 23, hint: "Later than the start hour. Calls are suggested only between these hours, India time." },
  "office.closing_soon_minutes": { min: 0, max: 180, hint: "The contact page says Closes soon this long before closing time. 0 = never." },
  "office.holidays_ahead_days": { min: 0, max: 120, hint: "Closed days and special hours within this many days are listed on the contact page. 0 = none listed." },
  "letterhead.tagline": { maxLength: 120, hint: "For example what the office does. Blank = no line. No claims we cannot prove." },
  "letterhead.registration_line": {
    maxLength: 200,
    hint: "For example our recruiting agent registration as shown on eMigrate. Only a registration we hold and have checked. Blank = no line.",
  },
  "letterhead.footer_line": { maxLength: 200, hint: "Printed at the foot of every page with the letterhead. Blank = the office address only." },
  "email_look.footer_line": { maxLength: 200, hint: "Added to the footer of every notification email. Blank = none." },
  // Wave 10: notices, pipeline board, expense book, worker tools.
  "notices.portal_max": { min: 1, max: 10, hint: "Current notices for that portal, most important first. The website bar and homepage banners are not affected." },
  "requirement_pipeline.max_cards": { min: 50, max: 1000, hint: "A larger requirement shows the newest people first and asks you to filter." },
  "office_expenses.months_shown": { min: 1, max: 36, hint: "Totals are per currency per month; different currencies are never added." },
  "photo_check.photo_min_px": { min: 100, max: 4000, hint: "The office's own guidance for photos sent to us. Official portals state their own sizes; the page tells workers to follow them." },
  "photo_check.photo_max_kb": { min: 20, max: 10240, hint: "Photos larger than this are flagged as too big to send. Nothing is uploaded: the check runs on the worker's phone." },
  "photo_check.scan_min_px": { min: 300, max: 6000, hint: "Scans with a shorter side below this are flagged as hard to read." },
  "photo_check.scan_max_kb": { min: 50, max: 20480, hint: "Scans larger than this are flagged as too big to send." },
  // Wave 11: worker questions, job cards, accessibility bar, Command Centre tables.
  "worker_questions.max_open": { min: 1, max: 10, hint: "A worker can ask again once staff answer. Personal problems go to Urgent help or Support, not here." },
  "worker_questions.keep_days": { min: 30, max: 1095, hint: "The worker's own words are cleared by a daily task; published public copies are written by staff and stay." },
  "job_cards.max_trades": { min: 1, max: 12, hint: "Trades and pay are shown exactly as written on the poster. More trades than this show as \"and more on the website\"." },
  "job_cards.footer_line": { maxLength: 120, hint: "For example our phone number or office address. No claims we cannot prove. The no-fee line is always on the card." },
  "a11y.largest_text_percent": { min: 110, max: 150, hint: "The Larger text choice uses this size; Large is half way between. Pages are built to work up to 150%." },
  "a11y.remember_days": { min: 30, max: 730, hint: "Kept in a preference cookie on the visitor's device only. Nothing is stored on our side." },
  "table_tools.saved_filters_max": { min: 1, max: 30, hint: "Each staff member's own saved filters on one list. They hold filter choices only, never records." },
  "table_tools.compact_default": { hint: "Each staff member can still choose comfortable or compact rows on each list." },
  // Wave 12: QR campaigns, install as app, print centre, campus drives, Partner Portal.
  "qr_campaigns.cookie_days": { min: 1, max: 90, hint: "The cookie holds the campaign code only, never who the visitor is. Visits are counted as numbers per day." },
  "qr_campaigns.poster_line": { maxLength: 80, hint: "Printed under the QR code. Plain words, no promises of jobs or salaries. The no-fee line is always printed." },
  "offline_tools.refresh_days": { min: 1, max: 30, hint: "Saved copies are public pages only. They show the date they were saved, so workers know how old they are." },
  "pwa.short_name": { maxLength: 12, hint: "Shown under the icon on the phone's home screen. Used only while Installed app extras is on." },
  "print_centre.days_back": { min: 0, max: 60, hint: "Older days are found with the date filter on the print centre." },
  "print_centre.days_ahead": { min: 1, max: 90, hint: "Days further ahead are found with the date filter on the print centre." },
  "campus_drives.keep_days": { min: 90, max: 1095, hint: "A daily task removes the names and phone numbers of students who signed up by link. Applicants made from a sign-up stay with Applicants and CVs." },
  "campus_drives.request_lead_days": { min: 0, max: 60, hint: "Gives the office time to plan. Staff can still schedule a drive sooner." },
  "partner_portal.conduct_reminder_days": { min: 30, max: 730, hint: "A reminder only. A new version of the code still has to be accepted before the next submission." },
  "partner_portal.tracker_months": { min: 1, max: 36, hint: "Older submissions stay on the Submissions page." },
  // Wave 13: staff search, duplicate CVs, export centre, website chat, branches.
  "global_search.per_group": { min: 1, max: 20, hint: "The search page has a link to the full list of each kind for more results." },
  "global_search.min_chars": { min: 2, max: 4, hint: "Phone numbers are searched by their last digits only after this many digits." },
  "duplicates.undo_days": { min: 1, max: 30, hint: "After this, the merge is final. Merged CVs stay hidden and are never deleted by a merge." },
  "exports.max_schedules": { min: 1, max: 50 },
  "exports.max_recipients": { min: 1, max: 20, hint: "Only staff who may open the list can be chosen. Each person's file follows their own permissions." },
  "live_chat.greeting": { maxLength: 200, hint: "Plain words, in English. Never promise a job, a visa or a reply time. The standard greeting is translated into Hindi and Telugu." },
  "live_chat.presence_minutes": { min: 1, max: 30, hint: "Staff must also switch on Available for chat in the inbox." },
  "live_chat.poll_seconds": { min: 5, max: 60, hint: "Shorter is quicker to see replies but uses more data on visitors' phones." },
  "live_chat.keep_days": { min: 7, max: 365, hint: "A daily task deletes closed chats with their messages, names and phone numbers after this many days." },
  "branches.contact_heading": { maxLength: 60 },
  "branches.summary_days": { min: 7, max: 365 },
  // Wave 14: quotes, compliance, worker welfare, online interviews, accounts export.
  "quotes.valid_days": { min: 1, max: 180 },
  "quotes.link_days": { min: 7, max: 365, hint: "Share again gives a new link and stops the old one." },
  "quotes.code_minutes": { min: 5, max: 60 },
  "quotes.code_tries": { min: 3, max: 10 },
  "quotes.standard_terms": { maxLength: 2000, hint: "Plain words. Never promise a visa, a job or a result, and never state a tax rate here: invoices use the tax rates set in the database." },
  "compliance.remind_days": { min: 1, max: 180 },
  "emigrate.warning_days": { min: 1, max: 120 },
  "welfare.insurance_warning_days": { min: 1, max: 120 },
  "emergencies.stale_hours": { min: 2, max: 168 },
  "online_interviews.default_minutes": { min: 5, max: 120 },
  "online_interviews.staff_remind_minutes": { min: 10, max: 1440 },
  "online_interviews.employer_remind_hours": { min: 1, max: 72, hint: "Sent once, only when the employer's email is filled in." },
  "accounts.sales_ledger": { maxLength: 60, hint: "Exactly as the ledger is named in your Tally company." },
  "accounts.receipt_ledger": { maxLength: 60 },
  "accounts.expense_ledger": { maxLength: 60 },
  "accounts.max_rows": { min: 100, max: 20000 },
  // Wave 15: CV maker, trade test records, staff attendance and leave, import centre.
  "cv_maker.pdf_per_hour": { min: 5, max: 200, hint: "Stops automated misuse. Workers making one or two CVs never reach it." },
  "cv_maker.footer_text": { maxLength: 120, hint: "Plain words, for example the office name and phone. Never a promise of a job or a visa." },
  "test_records.max_photos": { min: 1, max: 20 },
  "test_records.page_title": { maxLength: 60, hint: "The page always says it is a Venkat Sai test result and not an outside certification." },
  "attendance.late_minutes": { min: 0, max: 240, hint: "Uses the opening time of that day on Office hours. With no office hours set, no check in is marked late." },
  "leave.max_days": { min: 1, max: 90 },
  "leave.notice_days": { min: 0, max: 30 },
  "leave.year_allowance": { min: 0, max: 60, hint: "Only a number to compare with. Your own leave rules decide; the system never refuses leave because of it." },
  "imports.max_rows": { min: 50, max: 10000 },
  "imports.undo_hours": { min: 1, max: 168 },
  // Wave 16: job feed, Google Business Profile and LinkedIn posting, Telegram job alerts, care after flying, document scanner, site health.
  "job_feed.cache_minutes": { min: 5, max: 1440, hint: "Job sites read the feed a few times a day. A longer time keeps the website light; new jobs appear after this wait." },
  "job_feed.max_items": { min: 50, max: 2000 },
  "social.google_business_daily_limit": { min: 1, max: 50, hint: "Updates to the Google Business Profile in any 24 hours. More wait in the queue." },
  "social.linkedin_daily_limit": { min: 1, max: 100, hint: "Posts to the LinkedIn Page in any 24 hours. More wait in the queue." },
  "telegram_alerts.daily_cap": { min: 1, max: 30, hint: "Alerts over this number in a day are not sent to that worker (they can still see every job on the website)." },
  "telegram_alerts.trades": { maxLength: 1000, hint: "For example: Welder, Fitter, Electrician, Plumber. At most 30 are offered; workers can pick up to 10." },
  "care.arrival_day": { min: 1, max: 30, hint: "Each check-in must come after the one before it; a day that does not is skipped." },
  "care.month1_day": { min: 20, max: 45 },
  "care.month3_day": { min: 75, max: 105 },
  "care.month6_day": { min: 160, max: 200 },
  "care.extra_contacts": { maxLength: 300, hint: "Shown with the I need help button under the official embassy, MADAD and government help lines. Only a number or address you have checked." },
  "scanner.max_pages": { min: 1, max: 20 },
  "scanner.page_long_side": { min: 1000, max: 2400, hint: "Bigger pages are sharper but make bigger files. The PDF is always kept under the upload size limit." },
  "site_health.repo_url": { maxLength: 200, hint: "For example https://github.com/owner/repository. Used only for the run history link on System." },
};

function baseKind(value: unknown): SettingInputKind {
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return "number";
  if (typeof value === "string") return "text";
  return "seller";
}

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

export function settingMeta(key: SettingKey): SettingMeta {
  const def = SETTINGS[key];
  const kind = OVERRIDES[key]?.kind ?? baseKind(def.default);
  return {
    key,
    label: def.label,
    group: def.group,
    kind,
    min: kind === "number" ? 0 : undefined,
    max: kind === "number" ? 100_000 : undefined,
    maxLength: kind === "text" ? 200 : undefined,
    ...OVERRIDES[key],
  };
}

/** Groups in catalogue order with their keys. */
export function settingGroups(): { group: string; keys: SettingKey[] }[] {
  const out: { group: string; keys: SettingKey[] }[] = [];
  for (const key of SETTING_KEYS) {
    const group = SETTINGS[key].group;
    let entry = out.find((g) => g.group === group);
    if (!entry) {
      entry = { group, keys: [] };
      out.push(entry);
    }
    entry.keys.push(key);
  }
  return out;
}

export const SELLER_FIELDS: { name: keyof SellerDetailsSetting; label: string; required?: boolean; maxLength: number; textarea?: boolean; hint?: string }[] = [
  { name: "legalName", label: "Legal name", required: true, maxLength: 200 },
  { name: "address", label: "Address (as printed)", required: true, maxLength: 500, textarea: true },
  { name: "taxId", label: "GSTIN", maxLength: 15, hint: "Leave blank while unregistered: no GST is charged and documents say “Invoice”." },
  { name: "stateCode", label: "GST state code", required: true, maxLength: 2, hint: "Two digits, e.g. 37 for Andhra Pradesh." },
  { name: "countryCode", label: "Country code", maxLength: 2 },
  { name: "city", label: "City", maxLength: 100 },
  { name: "postalCode", label: "Postal code", maxLength: 12 },
  { name: "stateRegion", label: "State / region", maxLength: 100 },
  { name: "email", label: "Billing e-mail", maxLength: 200 },
  { name: "phone", label: "Billing phone", maxLength: 30 },
  { name: "paymentInstructions", label: "Payment instructions on unpaid invoices", maxLength: 1000, textarea: true, hint: "Bank account or UPI details entered by finance." },
];

/**
 * The seller details are also edited on /admin/commercial/seller, which stores fields this form does not show
 * (addressLine1, addressLine2, taxIdType). Saving the Commercial settings group must not drop them, or invoices print
 * the one-line address next to the city line (city and postcode twice) and lose the tax-number type.
 *  - Fields this form does not manage are kept from the stored value.
 *  - When the one-line address is changed here, the stored address lines are dropped so the new address is printed.
 *  - When the tax number is changed here, its stored type is dropped (it is worked out again from the country).
 */
export function mergeSellerDetails(before: unknown, next: Record<string, string>): Record<string, string> {
  const stored = before && typeof before === "object" && !Array.isArray(before) ? (before as Record<string, unknown>) : {};
  const managed = new Set<string>(SELLER_FIELDS.map((f) => f.name));
  const kept: Record<string, string> = {};
  for (const [name, value] of Object.entries(stored)) {
    if (managed.has(name) || typeof value !== "string" || value === "") continue;
    if ((name === "addressLine1" || name === "addressLine2") && (next.address ?? "") !== (stored.address ?? "")) continue;
    if (name === "taxIdType" && (next.taxId ?? "") !== (stored.taxId ?? "")) continue;
    kept[name] = value;
  }
  return { ...kept, ...next };
}

export const fieldName = (key: SettingKey, sub?: string) => (sub ? `${key}.${sub}` : key);

export type ParsedSettings = { values: Partial<Record<SettingKey, unknown>>; fieldErrors: Record<string, string[]> };

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/**
 * Parse submitted form values for a set of keys. Inputs come from `formDataToObject` (blank → undefined,
 * unchecked checkbox → absent). Returns typed values and field errors keyed by input name.
 */
export function parseSettingValues(keys: readonly SettingKey[], input: Record<string, unknown>, known: { currencies?: readonly string[]; countries?: readonly string[] } = {}): ParsedSettings {
  const values: Partial<Record<SettingKey, unknown>> = {};
  const fieldErrors: Record<string, string[]> = {};
  const err = (name: string, message: string) => (fieldErrors[name] ??= []).push(message);
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : v === undefined || v === null ? "" : String(v).trim());

  for (const key of keys) {
    const meta = settingMeta(key);
    const raw = input[key];
    switch (meta.kind) {
      case "boolean":
        values[key] = raw === true || raw === "true" || raw === "on" || raw === "1";
        break;
      case "number": {
        const s = str(raw);
        if (s === "") {
          err(key, `${meta.label} is required`);
          break;
        }
        const n = Number(s);
        if (!Number.isInteger(n)) err(key, "Enter a whole number");
        else if (meta.min !== undefined && n < meta.min) err(key, `Must be at least ${meta.min}`);
        else if (meta.max !== undefined && n > meta.max) err(key, `Must be at most ${meta.max}`);
        else values[key] = n;
        break;
      }
      case "text": {
        const s = str(raw);
        if (meta.maxLength && s.length > meta.maxLength) err(key, `Use at most ${meta.maxLength} characters`);
        else values[key] = s;
        break;
      }
      case "currency": {
        const s = str(raw).toUpperCase();
        if (!/^[A-Z]{3}$/.test(s)) err(key, "Choose a currency");
        else if (known.currencies && !known.currencies.includes(s)) err(key, "Choose an active currency");
        else values[key] = s;
        break;
      }
      case "country": {
        const s = str(raw).toUpperCase();
        if (!/^[A-Z]{2}$/.test(s)) err(key, "Choose a country");
        else if (known.countries && !known.countries.includes(s)) err(key, "Choose an active country");
        else values[key] = s;
        break;
      }
      case "seller": {
        const out: Record<string, string> = {};
        for (const field of SELLER_FIELDS) {
          const name = fieldName(key, field.name);
          let s = str(input[name]);
          if (field.name === "taxId" || field.name === "countryCode") s = s.toUpperCase();
          if (field.required && !s) err(name, `${field.label} is required`);
          else if (s.length > field.maxLength) err(name, `Use at most ${field.maxLength} characters`);
          else if (field.name === "taxId" && s && !GSTIN.test(s)) err(name, "Enter a valid 15-character GSTIN");
          else if (field.name === "stateCode" && s && !/^\d{2}$/.test(s)) err(name, "Enter the two-digit state code");
          else if (field.name === "countryCode" && s && !/^[A-Z]{2}$/.test(s)) err(name, "Use a two-letter country code");
          if (s) out[field.name] = s;
        }
        if (out.taxId && out.stateCode && out.taxId.slice(0, 2) !== out.stateCode) {
          err(fieldName(key, "taxId"), "The first two digits of the GSTIN must match the state code");
        }
        values[key] = out;
        break;
      }
    }
  }
  return { values, fieldErrors };
}

/** Stable comparison used to audit only real changes. */
export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(normalise(a)) === JSON.stringify(normalise(b));
}

function normalise(v: unknown): unknown {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([, x]) => x !== undefined && x !== "")
        .sort(([a], [b]) => a.localeCompare(b)),
    );
  }
  return v;
}

/** Human display of a value (audit metadata and "default" hints). */
export function displayValue(v: unknown): string {
  if (typeof v === "boolean") return v ? "On" : "Off";
  if (v === "" || v === null || v === undefined) return "blank";
  if (typeof v === "object") return "details";
  return String(v);
}
