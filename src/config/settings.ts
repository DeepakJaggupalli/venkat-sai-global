/**
 * Platform settings catalogue (client-safe). Values are stored in `platform_settings`
 * (edited at /admin/settings); these defaults apply when no row exists.
 * Add new keys here first — `getSetting()` is typed from this object.
 */
const isProd = process.env.NODE_ENV === "production";

/** Seller (supplier) details printed on invoices. Only legalName/address are required; finance fills the rest. */
export type SellerDetailsSetting = {
  legalName: string;
  address: string;
  /** GSTIN. Blank = unregistered supplier: no GST is charged and documents say "Invoice", not "Tax invoice". */
  taxId: string;
  /** GST state code of the place of business (37 = Andhra Pradesh). */
  stateCode: string;
  countryCode?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  postalCode?: string;
  stateRegion?: string;
  email?: string;
  phone?: string;
  taxIdType?: string;
  /** Bank account / UPI details shown on unpaid invoices. Never invented — finance enters them. */
  paymentInstructions?: string;
};

/** Price of the "Prepare my resume" service. amountMinor 0 = price on request (staff quote it on WhatsApp). */
export type ResumeServicePriceSetting = { amountMinor: number; currency: string };
/**
 * Offer checker (/check-my-offer): rupees for one unit of a Gulf currency, typed by the owner on /admin/offer-check
 * (never fetched or seeded). rateE4 = rupees x 10,000 (22.7512 -> 227512); setAt = ISO time the server saw it change.
 * A missing currency is not offered by the converter.
 */
export type OfferCheckRatesSetting = Partial<Record<"AED" | "SAR" | "QAR" | "OMR" | "KWD" | "BHD", { rateE4: number; setAt: string }>>;
/** Who signs generated certificates and letters (edited on /admin/documents). Blank name = only the title is printed. */
export type DocumentSignatorySetting = { name: string; title: string; place: string };
/** Wording per certificate or letter kind (edited on /admin/documents/wording). A missing kind uses the standard wording. */
export type DocumentTemplatesSetting = Record<string, { title?: string; body?: string }>;
/**
 * Post everywhere (src/modules/social): last connection check per account, written by Test connection and by the
 * posting task. state: not_connected | connected | error. name = Page, account or channel name shown to staff.
 * Keys: every account of SOCIAL_ACCOUNTS in src/modules/social/rules.ts (kept in step by hand: this file is client-safe).
 */
export type SocialAccountStatusSetting = Partial<
  Record<
    "facebook" | "instagram" | "telegram" | "google" | "google_business" | "linkedin",
    { state: "not_connected" | "connected" | "error"; name?: string; checkedAt?: string; error?: string }
  >
>;
/** Caption template per content type (requirement_post, news, ...); a missing type uses the built-in template. Placeholders in {braces}. */
export type SocialCaptionTemplatesSetting = Partial<Record<string, string>>;
/** "Also post to" defaults per content type: the channels ticked when staff open a publishing screen (and used when nobody chose). */
export type SocialDefaultChannelsSetting = Partial<Record<string, ("facebook" | "instagram" | "telegram" | "google")[]>>;
/** Share kit sites: overrides of the built-in sites and custom sites, by site key (^[a-z0-9_]{2,32}$). */
export type ShareKitSitesSetting = Record<string, { name?: string; postUrl?: string; text?: string; image?: "square" | "story" | "landscape"; enabled?: boolean; order?: number }>;
/**
 * Homepage section order and visibility (site.home_layout; edited on /admin/content/look). `order`: homepage block keys
 * in the order staff chose (unknown keys are ignored, blocks not listed follow in the standard order); `hidden`: block
 * keys not shown. Empty = the standard homepage.
 */
export type HomeLayoutSetting = { order: string[]; hidden: string[] };
/**
 * Paused scheduled tasks (system.task_panel; edited on /admin/system/schedule), by task type. `until`: ISO time the
 * pause ends by itself (always set for tasks that delete old personal data), null = until resumed.
 */
export type BackgroundTaskPausesSetting = Record<string, { until: string | null; byUserId: string; at: string }>;
/**
 * Weekly office hours (site.office_hours; edited on /admin/settings/office-hours), by weekday. `open`/`close` are
 * "HH:MM" office time (open earlier than close). null = closed that day. No day with hours ({} by default) = not set
 * yet: the contact page shows no Open now badge and no hours card, never invented hours.
 */
export type OfficeWeeklyHoursSetting = Partial<Record<"mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun", { open: string; close: string } | null>>;

export const SETTINGS = {
  // Security
  "security.require_staff_2fa": { default: isProd, label: "Require two-factor authentication for staff", group: "Security" },
  "security.password_min_length": { default: 10, label: "Minimum password length", group: "Security" },
  "security.max_failed_logins": { default: 8, label: "Failed sign-ins before temporary lock", group: "Security" },
  "security.lockout_minutes": { default: 15, label: "Temporary lock duration (minutes)", group: "Security" },

  // Privacy & grievance (DPDP Act 2023 / IT Rules 2021)
  "privacy.data_request_sla_days": { default: 30, label: "Data request response time (days)", group: "Privacy" },
  "privacy.grievance_ack_hours": { default: 24, label: "Grievance acknowledgement time (hours)", group: "Privacy" },
  // IT (Intermediary Guidelines) Rules 2021 as amended in 2026: 7-day resolution limit (verify with counsel).
  "privacy.grievance_resolution_days": { default: 7, label: "Grievance resolution time (days, IT Rules limit)", group: "Privacy" },
  "privacy.policy_version": { default: "2026-11-01", label: "Current privacy notice version", group: "Privacy" },
  "privacy.terms_version": { default: "2026-11-01", label: "Current terms of service version", group: "Privacy" },

  // Analytics retention
  "analytics.retention_days_events": { default: 395, label: "Keep raw analytics events (days)", group: "Analytics" },
  "analytics.retention_days_heatmaps": { default: 90, label: "Keep heatmap points (days)", group: "Analytics" },
  "analytics.retention_days_sessions": { default: 395, label: "Keep session records (days)", group: "Analytics" },
  "analytics.clarity_project_id": { default: "", label: "Microsoft Clarity project ID (optional)", group: "Analytics" },
  "analytics.ga4_measurement_id": { default: "", label: "Google Analytics 4 measurement ID (optional)", group: "Analytics" },
  /** Bump to re-ask every visitor for cookie consent (combined with the privacy notice version). */
  "analytics.consent_version": { default: "1", label: "Cookie consent version (change to re-ask everyone)", group: "Analytics" },

  // Commercial
  "commercial.default_currency": { default: "INR", label: "Default billing currency", group: "Commercial" },
  "commercial.enforce_limits": { default: false, label: "Enforce plan limits and credits", group: "Commercial" },
  "commercial.invoice_prefix_note": { default: "", label: "Invoice footer note", group: "Commercial" },
  "commercial.seller_details": {
    default: {
      legalName: "Venkat Sai Welding Works and Testing Center",
      address: "Auto Nagar, Visakhapatnam, Andhra Pradesh, India",
      taxId: "",
      stateCode: "37",
    } as SellerDetailsSetting,
    label: "Seller details printed on invoices",
    group: "Commercial",
  },
  "commercial.grace_period_days": { default: 7, label: "Days a past-due subscription stays live", group: "Commercial" },
  "commercial.invoice_due_days": { default: 15, label: "Days from invoice issue until due", group: "Commercial" },
  "commercial.export_zero_rated": { default: true, label: "Zero-rate export of services (LUT filed)", group: "Commercial" },
  "commercial.default_tax_code": { default: "9985", label: "Default SAC / HSN code on invoice lines", group: "Commercial" },

  // Organisations
  "orgs.invitation_ttl_days": { default: 7, label: "Team invitation validity (days)", group: "Organisations" },

  // Recruitment
  "recruitment.application_edit_window_hours": { default: 0, label: "Hours a candidate may edit an application after submitting", group: "Recruitment" },
  "recruitment.job_default_duration_days": { default: 30, label: "Default job listing duration (days)", group: "Recruitment" },
  "recruitment.partner_attribution_days": { default: 90, label: "Partner candidate attribution window (days)", group: "Recruitment" },
  "recruitment.profile_unlock_days": { default: 90, label: "How long an employer contact unlock lasts (days)", group: "Recruitment" },
  /** Employer papers on requirements: "Expires in N days" badges and the daily staff alert use this window. */
  "employer_papers.expiry_warning_days": { default: 30, label: "Warn about employer papers expiring within (days)", group: "Recruitment" },

  // Referrals ("Refer a friend", /refer and /admin/referrals)
  /** Reward wording shown on /refer, written by the business (e.g. amount and currency). Blank = no amount is shown. */
  "referrals.reward_text": { default: "", label: "Referral reward shown on the Refer a friend page (blank = no amount shown)", group: "Referrals" },
  /** Friends counted per referral link per calendar month (office time); CVs over it are received but not counted. */
  "referrals.monthly_limit": { default: 10, label: "Friends counted per referral link each month", group: "Referrals" },

  // Platform
  /** ISO country code of Venkat Sai's home market; jobs outside it are flagged as overseas. */
  "platform.home_country": { default: "IN", label: "Home country (jobs elsewhere are overseas)", group: "Platform" },

  // Careers (/careers)
  /** Venkat Sai's own employer organisation: its published jobs are the openings on /careers (set by npm run db:seed:careers). */
  "careers.organization_id": { default: "", label: "Organisation ID whose published jobs are listed on /careers (Venkat Sai's own)", group: "Careers" },

  // Notifications
  /** Business inbox that receives a copy of every new CV, contact enquiry and workforce requirement (blank = off). */
  "notifications.business_inbox_email": { default: "vsweld@gmail.com", label: "Business inbox for new CVs, enquiries and requirements (blank = none)", group: "Notifications" },

  // Backup (edited on /admin/system/backup by the Super Admin; the "backup.daily_email" task reads them)
  /** Email the Excel backup of the business data every day (passport numbers cut to the last 4 digits). */
  "backup.daily_email_enabled": { default: true, label: "Email a backup of the business data every day", group: "Backup" },
  /** Address for the daily backup. Blank = the business inbox above. */
  "backup.daily_email_to": { default: "", label: "Send the daily backup to (blank = the business inbox)", group: "Backup" },

  // Weekly owner report (reports.owner_weekly; edited on /admin/reports/weekly/email; the owner_report.weekly_email task reads them). Off by default.
  "owner_report.email_enabled": { default: false, label: "Email the weekly report every Monday", group: "Owner report" },
  /** Staff user ids (at most 20); people who later lose dashboard.view are skipped at send time. */
  "owner_report.email_user_ids": { default: [] as string[], label: "Staff who get the weekly report by email", group: "Owner report" },

  // Resume service ("Prepare my resume", edited on /admin/resume-requests)
  /** Price of the paid resume-writing service: amount in minor units + ISO currency. 0 = "Price on request". */
  "resume_service.price": { default: { amountMinor: 0, currency: "" } as ResumeServicePriceSetting, label: "Resume service price", group: "Resume service" },

  // UPI payments (edited on /admin/payments)
  /** The business UPI ID (VPA), e.g. name@okaxis. Blank = UPI payment pages show "contact us" instead of a QR. */
  "payments.upi_id": { default: "", label: "UPI ID that receives payments", group: "Payments" },
  "payments.upi_payee_name": { default: "Venkat Sai Welding Works and Testing Center", label: "Name shown in the UPI app", group: "Payments" },

  // Certificates and letters for trainees and interns (edited on /admin/documents)
  "documents.signatory": { default: { name: "", title: "Authorised Signatory", place: "Visakhapatnam" } as DocumentSignatorySetting, label: "Signatory printed on certificates and letters", group: "Certificates and letters" },
  /** Private file (PNG or JPG) with the signature printed above the signatory line. Blank = no image (sign by hand). */
  "documents.templates": { default: {} as DocumentTemplatesSetting, label: "Wording of certificates and letters", group: "Certificates and letters" },
  "documents.signature_file_id": { default: "", label: "Signature image on certificates and letters (file ID)", group: "Certificates and letters" },

  // Training batches (training.batch_attendance). Its own group so the settings page edits it (Certificates and letters is edited on /admin/documents).
  /** The office's own rule, never a legal threshold: the certificate of attendance always prints the real attendance. */
  "training.attendance_certificate_min_percent": { default: 0, label: "Certificates of attendance: lowest attendance (%) to offer one (0 = no minimum; the certificate always prints the real attendance)", group: "Training" },

  // Support
  "support.sla_hours_urgent": { default: 4, label: "Urgent ticket first-response SLA (hours)", group: "Support" },
  "support.sla_hours_high": { default: 8, label: "High priority SLA (hours)", group: "Support" },
  "support.sla_hours_normal": { default: 24, label: "Normal priority SLA (hours)", group: "Support" },
  "support.sla_hours_low": { default: 72, label: "Low priority SLA (hours)", group: "Support" },
  // Fake job reports (support desk category fraud_report, from /verify-staff): contact details and screenshots of closed reports are cleared after this many days.
  "staff_check.report_keep_days": { default: 365, label: "Delete contact details and screenshots of closed fake job reports after (days)", group: "Support" },
  // Offer letter checker (/check-my-offer; edited on /admin/offer-check): exchange rates typed by the owner, and when the contact details and text of closed offer checks (support desk category offer_check) are cleared.
  "offer_check.exchange_rates": { default: {} as OfferCheckRatesSetting, label: "Exchange rates for the take-home converter (rupees for one unit)", group: "Offer checker" },
  "offer_check.keep_days": { default: 180, label: "Delete contact details of closed offer checks after (days)", group: "Offer checker" },
  // Worker safety check-ins after travel (CV status Departed).
  "checkins.first_day": { default: 7, label: "First safety check-in (days after travel)", group: "Recruitment" },
  "employer_feedback.after_days": { default: 90, label: "Ask the employer for feedback (days after travel)", group: "Recruitment" },
  "checkins.second_day": { default: 30, label: "Second safety check-in (days after travel, 0 = none)", group: "Recruitment" },
  // Urgent help requests from workers abroad (/admin/help-requests): one reminder when nobody takes a request in time.
  "help_requests.remind_after_minutes": { default: 30, label: "Remind the team when nobody takes an urgent help request (minutes)", group: "Recruitment" },
  // Family contacts of workers abroad: deleted this many days after departure (and the TTL of each family link).
  "family_contacts.keep_days": { default: 730, label: "Keep family contacts after travel (days)", group: "Recruitment" },
  // Shortlist links for employers (/shortlist/<token>): the default lifetime of a new link (each link is capped at 90 days).
  "employer_shortlists.link_days": { default: 14, label: "Shortlist links for employers work for (days, 1 to 90)", group: "Recruitment" },
  // Returning workers: remind the worker (People Portal) and the team this many days before a recorded contract end (0 = off).
  "returning_workers.remind_days_before": { default: 45, label: "Remind workers before their contract ends (days, 0 = off)", group: "Recruitment" },
  // WhatsApp send to many (/admin/whatsapp): batch size, chats opened per staff member per office day, repeat gap, and how long batches (the contact history) are kept.
  "whatsapp_batches.max_recipients": { default: 100, label: "People in one WhatsApp batch (at most 200)", group: "Recruitment" },
  "whatsapp_batches.daily_opens_per_staff": { default: 150, label: "WhatsApp chats one staff member can open per day", group: "Recruitment" },
  "whatsapp_batches.repeat_gap_days": { default: 3, label: "Do not send the same WhatsApp template to a number again within (days, 0 = no check)", group: "Recruitment" },
  "whatsapp_batches.keep_days": { default: 365, label: "Keep WhatsApp batches and their contact history for (days)", group: "Recruitment" },
  // Monthly salary check for workers abroad (src/modules/salary-checks): the day the question about last month goes out, and when it stops.
  "salary_checks.day_of_month": { default: 15, label: "Ask workers abroad about last month’s salary on this day of the month", group: "Recruitment" },
  "salary_checks.max_months": { default: 24, label: "Stop monthly salary checks after (months)", group: "Recruitment" },
  // Employer scorecards (/admin/employer-scorecard): the limits of the Good, Watch or Concern signal (printed on every scorecard).
  "employer_scorecard.lookback_months": { default: 24, label: "Employer scorecards: count problems and late payments from the last (months)", group: "Recruitment" },
  "employer_scorecard.concern_workers": { default: 3, label: "Employer scorecards: workers with a problem that make an employer a Concern", group: "Recruitment" },
  "employer_scorecard.overdue_watch_days": { default: 30, label: "Employer scorecards: days an invoice is unpaid past its due date for Watch", group: "Recruitment" },
  "employer_scorecard.overdue_concern_days": { default: 90, label: "Employer scorecards: days an invoice is unpaid past its due date for Concern", group: "Recruitment" },
  // Token queue (src/modules/walkin-queue): first names and phone numbers on tokens are cleared after this many days (counts are kept).
  "walkin_queue.keep_days": { default: 30, label: "Token queue: keep first names and phone numbers on tokens for (days)", group: "Recruitment" },
  // Document request links (src/modules/document-requests): link lifetime, reminders to people with an account, and how long closed requests are kept.
  "document_requests.link_days": { default: 14, label: "Document requests: the link works for (days)", group: "Recruitment" },
  "document_requests.reminder_days": { default: 3, label: "Document requests: remind after (days without an upload)", group: "Recruitment" },
  "document_requests.max_reminders": { default: 2, label: "Document requests: reminders per request (0 = none)", group: "Recruitment" },
  "document_requests.keep_days": { default: 180, label: "Document requests: keep closed requests for (days)", group: "Recruitment" },
  // Employer interviewer score sheets (src/modules/interview-scores): link lifetime after the interview date, and how long scores and notes are kept.
  "interview_scores.link_days_after": { default: 3, label: "Interview score sheet links work for (days after the interview date)", group: "Recruitment" },
  "interview_scores.keep_months": { default: 24, label: "Interview score sheets: keep scores and notes for (months after the interview date)", group: "Recruitment" },
  // Staff tasks and follow-ups (/admin/tasks): morning summary hour (each person's time zone), reminder lead time, and how long finished tasks are kept.
  "staff_tasks.summary_hour": { default: 9, label: "Morning task summary: send at this hour (24-hour clock, each person's own time zone)", group: "Recruitment" },
  "staff_tasks.remind_minutes_before": { default: 60, label: "Remind the assignee this many minutes before a task is due", group: "Recruitment" },
  "staff_tasks.keep_done_days": { default: 365, label: "Keep finished and cancelled tasks for (days)", group: "Recruitment" },
  // Call-back requests (src/modules/callbacks): how long closed requests (name and number) are kept.
  "callbacks.keep_days": { default: 90, label: "Call-back requests: keep closed requests for (days)", group: "Recruitment" },
  // Medical and visa tracker (src/modules/travel-steps): warn staff when a CV's current step has not moved for this many days.
  "medical_visa.stuck_days": { default: 10, label: "Medical and visa tracker: warn when a step has not moved for (days)", group: "Recruitment" },
  // Worker stories (src/modules/worker-stories): time a worker has to answer a suggested wording change, and when closed stories are deleted.
  "stories.confirm_days": { default: 21, label: "Days a worker has to agree to a suggested wording change", group: "Worker stories" },
  "stories.closed_keep_days": { default: 90, label: "Delete rejected and withdrawn stories after (days)", group: "Worker stories" },
  // Google review link from the Google Business Profile (edited on /admin/reviews/google).
  "reviews.google_review_url": { default: "", label: "Google review link", group: "Google reviews" },
  // Search engines (edited on /admin/seo): ownership codes from Google Search Console and Bing Webmaster Tools.
  "seo.google_verification": { default: "", label: "Google Search Console code", group: "Search engines" },
  "seo.bing_verification": { default: "", label: "Bing Webmaster Tools code", group: "Search engines" },
  // Wave A (admin control audit). Modules (edited on /admin/settings/modules): the message a form shows while its switch is off.
  "features.off_message": { default: "This service is switched off at the moment. Please contact us on WhatsApp.", label: "Message shown when someone uses a switched-off service", group: "Modules" },
  // Public website homepage (src/app/(public)/page.tsx): how many requirement posters and worker reviews it shows.
  "site.home_requirements_count": { default: 6, label: "Homepage: requirement posters to show", group: "Website" },
  "site.home_reviews_count": { default: 6, label: "Homepage: worker reviews to show", group: "Website" },
  // Command Centre Today board (src/modules/today-board): items per block before "See all".
  "today_board.item_limit": { default: 5, label: "Today board: items per block before See all", group: "Command Centre" },
  // Post everywhere (src/modules/social). Social accounts (x1; edited on /admin/social/accounts only): each *_credentials
  // value is encryptField(JSON) or "" (not connected); never shown, logged or sent to the browser.
  "social.facebook_credentials": { default: "", label: "Facebook Page connection (encrypted)", group: "Social account secrets" },
  "social.instagram_credentials": { default: "", label: "Instagram account connection (encrypted)", group: "Social account secrets" },
  "social.telegram_credentials": { default: "", label: "Telegram channel connection (encrypted)", group: "Social account secrets" },
  "social.google_credentials": { default: "", label: "Google Indexing API service account (encrypted)", group: "Social account secrets" },
  "social.account_status": { default: {} as SocialAccountStatusSetting, label: "Social accounts: last check per account", group: "Social account secrets" },
  "social.facebook_daily_limit": { default: 25, label: "Facebook: posts per rolling 24 hours", group: "Social accounts" },
  "social.instagram_daily_limit": { default: 50, label: "Instagram: posts per rolling 24 hours (feed and stories)", group: "Social accounts" },
  "social.telegram_daily_limit": { default: 50, label: "Telegram: posts per rolling 24 hours", group: "Social accounts" },
  "social.google_daily_limit": { default: 200, label: "Google: job page notices per rolling 24 hours", group: "Social accounts" },
  "social.max_attempts": { default: 3, label: "Tries per post before it is marked failed", group: "Social accounts" },
  "social.retry_minutes": { default: 30, label: "Wait before trying a failed post again (minutes)", group: "Social accounts" },
  "social.keep_days": { default: 365, label: "Keep the Posted to log for (days)", group: "Social accounts" },
  // Captions and pictures (x2; edited on /admin/social/captions).
  "social.caption_templates": { default: {} as SocialCaptionTemplatesSetting, label: "Caption template per content type", group: "Social caption templates" },
  "social.registration_line": { default: "", label: "Our registration line in every post", group: "Social captions" },
  "social.no_fee_line": { default: "We never charge candidates any placement fee.", label: "No placement fee line in every post", group: "Social captions" },
  "social.hashtags": { default: "", label: "Hashtags at the end of posts", group: "Social captions" },
  "social.extra_line": { default: "", label: "Extra line in Telugu or Hindi", group: "Social captions" },
  "social.image_background": { default: "#ffffff", label: "Background colour around the poster in feed and story pictures", group: "Social captions" },
  // "Also post to" defaults (x4; edited on /admin/social/defaults).
  "social.default_channels": {
    default: {
      requirement_post: ["facebook", "instagram", "telegram", "google"],
      news: ["facebook", "telegram"],
      blog_post: ["facebook", "telegram"],
      event: ["facebook", "instagram", "telegram"],
      notice: ["facebook", "telegram"],
      worker_story: [],
      training_batch: ["facebook", "telegram"],
    } as SocialDefaultChannelsSetting,
    label: "Also post to: channels ticked by default per content type",
    group: "Post everywhere defaults",
  },
  // Share kit (x5; edited on /admin/social/share-kit).
  "share_kit.sites": { default: {} as ShareKitSitesSetting, label: "Share kit sites and texts", group: "Share kit sites" },
  "share_kit.link_days": { default: 7, label: "Count a CV for a site when sent within this many days of opening its link", group: "Share kit" },
  // Wave B: admin power tools.
  // Website text (p1; edited on /admin/content/text): how long a staff preview of text drafts lasts.
  "public_text.preview_minutes": { default: 60, label: "Website text: a preview of drafts lasts (minutes)", group: "Website text" },
  // Website look (p2; edited on /admin/content/look). Preset keys are defined in src/modules/site-look (checked colour sets only).
  "site.theme_preset": { default: "standard", label: "Public website colour preset", group: "Website look" },
  "site.logo_media_id": { default: "", label: "Uploaded logo (media library item ID; blank = the standard logo)", group: "Website look" },
  "site.logo_alt": { default: "", label: "Text alternative of the uploaded logo (blank = the business name)", group: "Website look" },
  "site.home_layout": { default: { order: [], hidden: [] } as HomeLayoutSetting, label: "Homepage section order and visibility", group: "Homepage layout" },
  // Form fields (p3; edited on /admin/settings/forms).
  "custom_fields.max_per_form": { default: 10, label: "Extra questions per form (at most)", group: "Form fields" },
  // Scheduled tasks (p4; edited on /admin/system/schedule).
  "background_tasks.paused": { default: {} as BackgroundTaskPausesSetting, label: "Paused scheduled tasks", group: "Background task pauses" },
  "background_tasks.history_days": { default: 90, label: "Keep the run history of scheduled tasks for (days)", group: "Background tasks" },
  "background_tasks.max_pause_days": { default: 7, label: "Tasks that delete old personal data resume by themselves after (days)", group: "Background tasks" },
  // Notification controls (p5; edited on /admin/notifications/rules). Office time zone hours, 0 to 23; the same hour twice = no quiet hours.
  "notifications.quiet_hours_start": { default: 21, label: "Quiet hours start (hour, 24-hour clock, office time)", group: "Quiet hours" },
  "notifications.quiet_hours_end": { default: 8, label: "Quiet hours end (hour, 24-hour clock, office time)", group: "Quiet hours" },
  "staff_push.max_devices": { default: 5, label: "Phones per staff member for phone alerts", group: "Phone alerts" },
  // Wave 9: worker guides and branding.
  // English for work (m1; settings home).
  "work_english.flashcards_per_round": { default: 10, label: "English for work: flashcards in one practice round", group: "English for work" },
  // Time converter (m3; settings home). India time hours, 0 to 23.
  "time_tool.call_from_hour": { default: 7, label: "Time converter: family usually awake from (hour, India time)", group: "Time converter" },
  "time_tool.call_until_hour": { default: 22, label: "Time converter: family usually awake until (hour, India time)", group: "Time converter" },
  // Office hours and holidays (m3; edited on /admin/settings/office-hours).
  "office.weekly_hours": { default: {} as OfficeWeeklyHoursSetting, label: "Weekly office hours", group: "Office weekly hours" },
  "office.closing_soon_minutes": { default: 30, label: "Show Closes soon this many minutes before closing", group: "Office hours" },
  "office.holidays_ahead_days": { default: 30, label: "Show closed days and special hours this many days ahead on the contact page", group: "Office hours" },
  // Letterhead and email look (m5; edited on /admin/settings/branding).
  "letterhead.tagline": { default: "", label: "Letterhead: line under the name", group: "Letterhead" },
  "letterhead.registration_line": { default: "", label: "Letterhead: our registration line", group: "Letterhead" },
  "letterhead.footer_line": { default: "", label: "Letterhead: footer line", group: "Letterhead" },
  "letterhead.show_contact": { default: true, label: "Letterhead: show the office phone, email and website", group: "Letterhead" },
  "email_look.footer_line": { default: "", label: "Emails: extra footer line", group: "Email look" },
  "email_look.show_contact": { default: true, label: "Emails: show the office phone and WhatsApp in the footer", group: "Email look" },
  // Wave 10: notices, pipeline board, expense book, worker tools.
  // Notice board (n1; settings home): notices listed on the People Portal and Partner Portal homes.
  "notices.portal_max": { default: 3, label: "Notice board: notices shown on a portal home page (at most)", group: "Notice board" },
  // Requirement pipeline board (n2; settings home).
  "requirement_pipeline.max_cards": { default: 300, label: "Requirement pipeline board: people shown on one board (at most)", group: "Requirement pipeline" },
  // Office expense book (n3; edited on /admin/commercial/expenses, owner only).
  "office_expenses.months_shown": { default: 12, label: "Office expenses: months in the monthly totals table", group: "Office expenses" },
  // Photo checker (n4; settings home). The office's own guidance for photos and scans sent to us, never an official rule.
  "photo_check.photo_min_px": { default: 600, label: "Photo checker: passport photo, smallest width and height (pixels)", group: "Photo checker" },
  "photo_check.photo_max_kb": { default: 1024, label: "Photo checker: passport photo, largest file size (KB)", group: "Photo checker" },
  "photo_check.scan_min_px": { default: 1000, label: "Photo checker: document scan, smallest short side (pixels)", group: "Photo checker" },
  "photo_check.scan_max_kb": { default: 2048, label: "Photo checker: document scan, largest file size (KB)", group: "Photo checker" },
  // Wave 11: worker questions, job cards, accessibility bar, Command Centre tables (settings home). o1 uses the offer checker rates.
  // Worker questions (o2).
  "worker_questions.max_open": { default: 3, label: "Worker questions: questions one worker may have waiting at a time", group: "Worker questions" },
  "worker_questions.keep_days": { default: 365, label: "Worker questions: clear the worker's own words this many days after an unpublished question is answered or declined", group: "Worker questions" },
  // Job cards (o3). The no-fee line comes from Post everywhere defaults (social.no_fee_line).
  "job_cards.max_trades": { default: 6, label: "Job cards: trades listed on one card (at most)", group: "Job cards" },
  "job_cards.footer_line": { default: "", label: "Job cards: line at the foot of the card (blank = our website address)", group: "Job cards" },
  // Accessibility bar (o4).
  "a11y.largest_text_percent": { default: 125, label: "Accessibility bar: largest text size (percent of the standard size)", group: "Accessibility bar" },
  "a11y.remember_days": { default: 365, label: "Accessibility bar: remember a visitor's choice on their device for (days)", group: "Accessibility bar" },
  // Command Centre tables (o5).
  "table_tools.saved_filters_max": { default: 10, label: "Command Centre tables: saved filters per staff member per list (at most)", group: "Command Centre tables" },
  "table_tools.compact_default": { default: false, label: "Command Centre tables: compact rows unless a staff member chooses otherwise", group: "Command Centre tables" },
  // Wave 12: QR campaigns, install as app, print centre, campus drives, Partner Portal (settings home).
  // QR campaigns (q1).
  "qr_campaigns.cookie_days": { default: 30, label: "QR campaigns: count a CV, booking or call-back for the campaign this many days after the link was opened", group: "QR campaigns" },
  "qr_campaigns.poster_line": { default: "", label: "QR campaigns: line under the QR code on printed posters (blank = Scan to see jobs abroad)", group: "QR campaigns" },
  // Install as app and offline tools (q2).
  "offline_tools.refresh_days": { default: 7, label: "Offline worker tools: refresh saved copies when online after this many days", group: "Install as app" },
  "pwa.short_name": { default: "", label: "Installed app: short name under the icon (blank = our short name)", group: "Install as app" },
  // Print centre (q3).
  "print_centre.days_back": { default: 7, label: "Print centre: show test, interview and training days from this many days ago", group: "Print centre" },
  "print_centre.days_ahead": { default: 14, label: "Print centre: show test, interview and training days up to this many days ahead", group: "Print centre" },
  // Campus drives (q4).
  "campus_drives.keep_days": { default: 365, label: "Campus drives: remove students' link sign-ups this many days after the drive", group: "Campus drives" },
  "campus_drives.request_lead_days": { default: 7, label: "Campus drives: earliest date an institution may ask for (days from today)", group: "Campus drives" },
  // Partner Portal (q5).
  "partner_portal.conduct_reminder_days": { default: 180, label: "Partner Portal: remind partner members to read the code of conduct again after this many days", group: "Partner Portal" },
  "partner_portal.tracker_months": { default: 12, label: "Partner Portal: submissions shown on the tracker from the last this many months", group: "Partner Portal" },
  // Wave 13: staff search, duplicate CVs, export centre, website chat, branches (settings home).
  // Staff search (r1).
  "global_search.per_group": { default: 5, label: "Staff search: results shown for each kind of record (CVs, employers, tasks...)", group: "Staff search" },
  "global_search.min_chars": { default: 2, label: "Staff search: letters or digits to type before searching", group: "Staff search" },
  // Duplicate CVs (r2).
  "duplicates.undo_days": { default: 7, label: "Duplicate CVs: a merge can be undone for this many days", group: "Duplicate CVs" },
  // Export centre (r3).
  "exports.max_schedules": { default: 20, label: "Export centre: weekly exports in total (at most)", group: "Export centre" },
  "exports.max_recipients": { default: 10, label: "Export centre: staff who get one weekly export (at most)", group: "Export centre" },
  // Website chat (r4).
  "live_chat.greeting": { default: "", label: "Website chat: first line in the chat window (blank = the standard greeting in the visitor's language)", group: "Website chat" },
  "live_chat.presence_minutes": { default: 5, label: "Website chat: a staff member counts as available for this many minutes after the inbox was last open", group: "Website chat" },
  "live_chat.poll_seconds": { default: 10, label: "Website chat: check for new messages every this many seconds", group: "Website chat" },
  "live_chat.keep_days": { default: 90, label: "Website chat: delete closed chats this many days after they were closed", group: "Website chat" },
  // Branches (r5).
  "branches.contact_heading": { default: "", label: "Branches: heading of the branch list on the contact page (blank = Our branches)", group: "Branches" },
  "branches.summary_days": { default: 30, label: "Branches: days shown on the branch summary unless a period is chosen", group: "Branches" },
  // Wave 14: quotes, compliance, worker welfare, online interviews, accounts export (settings home).
  // Quotes (s1).
  "quotes.valid_days": { default: 30, label: "Quotes: a new quote is valid for this many days (each quote's date can be changed)", group: "Quotes" },
  "quotes.link_days": { default: 90, label: "Quotes: a shared quote link works for this many days", group: "Quotes" },
  "quotes.code_minutes": { default: 15, label: "Quotes: an email confirmation code works for this many minutes", group: "Quotes" },
  "quotes.code_tries": { default: 5, label: "Quotes: wrong codes allowed before a new code must be sent", group: "Quotes" },
  "quotes.standard_terms": { default: "", label: "Quotes: standard terms put on each new quote (blank = none; staff can change them per quote)", group: "Quotes" },
  // Compliance (s2).
  "compliance.remind_days": { default: 30, label: "Compliance calendar: start reminding this many days before a date (unless the item sets its own)", group: "Compliance" },
  "emigrate.warning_days": { default: 30, label: "eMigrate permissions: remind this many days before a permission's validity ends", group: "Compliance" },
  // Worker welfare (s3).
  "welfare.insurance_warning_days": { default: 30, label: "Worker insurance: remind this many days before a policy ends", group: "Worker welfare" },
  "emergencies.stale_hours": { default: 24, label: "Emergency cases: remind staff when an open case has no update for this many hours", group: "Worker welfare" },
  // Online interviews (s4).
  "online_interviews.default_minutes": { default: 15, label: "Online interviews: minutes per person used to suggest times", group: "Online interviews" },
  "online_interviews.staff_remind_minutes": { default: 60, label: "Online interviews: remind staff this many minutes before the day starts", group: "Online interviews" },
  "online_interviews.employer_remind_hours": { default: 24, label: "Online interviews: email the employer this many hours before the day starts", group: "Online interviews" },
  // Accounts export (s5).
  "accounts.sales_ledger": { default: "", label: "Accounts export: Tally ledger name for invoices (blank = left blank in the file)", group: "Accounts export" },
  "accounts.receipt_ledger": { default: "", label: "Accounts export: Tally ledger name for money received (blank = left blank in the file)", group: "Accounts export" },
  "accounts.expense_ledger": { default: "", label: "Accounts export: Tally ledger name for expenses (blank = left blank in the file)", group: "Accounts export" },
  "accounts.max_rows": { default: 5000, label: "Accounts export: rows per sheet (at most)", group: "Accounts export" },
  // Wave 15: CV maker, trade test records, staff attendance and leave, import centre (settings home).
  // CV maker (t1).
  "cv_maker.pdf_per_hour": { default: 20, label: "CV maker: PDFs one network may make in an hour", group: "CV maker" },
  "cv_maker.footer_text": { default: "", label: "CV maker: small line printed at the foot of each CV (blank = none)", group: "CV maker" },
  // Trade test records (t2).
  "test_records.max_photos": { default: 6, label: "Trade test records: photos per test record (at most)", group: "Trade test records" },
  "test_records.page_title": { default: "Test record", label: "Trade test records: heading of the test record page printed with the certificate", group: "Trade test records" },
  // Staff attendance and leave (t4).
  "attendance.late_minutes": { default: 15, label: "Staff attendance: mark a check in as late this many minutes after the office opens (office hours; 0 = never mark late)", group: "Staff attendance and leave" },
  "leave.max_days": { default: 30, label: "Staff leave: longest leave one request may ask for (working days)", group: "Staff attendance and leave" },
  "leave.notice_days": { default: 0, label: "Staff leave: ask at least this many days before the leave starts (0 = any time; sick leave is never held to it)", group: "Staff attendance and leave" },
  "leave.year_allowance": { default: 0, label: "Staff leave: leave days each person has in a calendar year, shown next to the days taken (0 = do not show)", group: "Staff attendance and leave" },
  // Import centre (t5).
  "imports.max_rows": { default: 2000, label: "Import centre: rows one Excel file may hold", group: "Import centre" },
  "imports.undo_hours": { default: 24, label: "Import centre: an import can be undone for this many hours", group: "Import centre" },
  // Wave 16: job feed, Google Business Profile and LinkedIn posting, Telegram job alerts, care after flying, document scanner, site health.
  // Job feed (u1).
  "job_feed.cache_minutes": { default: 30, label: "Job feed: keep the built feed for this many minutes before building it again", group: "Job feed" },
  "job_feed.max_items": { default: 500, label: "Job feed: most jobs in the feed (newest first)", group: "Job feed" },
  // Google Business Profile and LinkedIn Page (u2; secrets written only by Social accounts).
  "social.google_business_credentials": { default: "", label: "Google Business Profile connection (encrypted)", group: "Social account secrets" },
  "social.linkedin_credentials": { default: "", label: "LinkedIn Page connection (encrypted)", group: "Social account secrets" },
  "social.google_business_daily_limit": { default: 10, label: "Google Business Profile: posts per rolling 24 hours", group: "Social accounts" },
  "social.linkedin_daily_limit": { default: 20, label: "LinkedIn Page: posts per rolling 24 hours", group: "Social accounts" },
  // Telegram job alerts (u3; the bot token is written only by the Telegram job alerts page).
  "telegram_alerts.bot_credentials": { default: "", label: "Telegram job alerts bot: token and webhook secret (encrypted)", group: "Telegram alerts secrets" },
  "telegram_alerts.daily_cap": { default: 5, label: "Telegram job alerts: most alerts one worker gets in a day", group: "Telegram job alerts" },
  "telegram_alerts.trades": { default: "", label: "Telegram job alerts: trades offered in the bot, separated by commas (blank = the trades on open requirement posters)", group: "Telegram job alerts" },
  // Care after flying (u4).
  "care.arrival_day": { default: 3, label: "Care after flying: arrival check-in (days after travel)", group: "Care after flying" },
  "care.month1_day": { default: 30, label: "Care after flying: month 1 check-in (days after travel)", group: "Care after flying" },
  "care.month3_day": { default: 90, label: "Care after flying: month 3 check-in (days after travel)", group: "Care after flying" },
  "care.month6_day": { default: 180, label: "Care after flying: month 6 check-in (days after travel)", group: "Care after flying" },
  "care.extra_contacts": { default: "", label: "Care after flying: our own help contact shown under the official ones (blank = none)", group: "Care after flying" },
  // Document scanner (u5).
  "scanner.max_pages": { default: 10, label: "Document scanner: most pages in one PDF", group: "Document scanner" },
  "scanner.page_long_side": { default: 1600, label: "Document scanner: longest side of each page in pixels before the PDF is made", group: "Document scanner" },
  // Site health watch (u6).
  "site_health.repo_url": { default: "", label: "Site health watch: GitHub repository address for the run history link (blank = no link)", group: "Site health" },
} as const;

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = (typeof SETTINGS)[K]["default"] extends boolean
  ? boolean
  : (typeof SETTINGS)[K]["default"] extends number
    ? number
    : (typeof SETTINGS)[K]["default"] extends string
      ? string
      : (typeof SETTINGS)[K]["default"];
