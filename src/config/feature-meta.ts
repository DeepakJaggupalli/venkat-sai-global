/**
 * Plain-English metadata for every feature switch (client-safe), shown on Settings, Modules:
 * the area it belongs to, a short description, parent switches it needs, and a link to its settings.
 *
 * `parents`: the switch counts as off while any parent is off (`isFeatureEnabled` applies it everywhere).
 * `controls`: only what cannot be derived from code (homepage blocks, buttons). Pages, menu links, background
 * tasks, notifications and guide sections are derived on the Modules page from their registries.
 *
 * Typed over every key: a switch added to `FEATURES` without an entry here fails the type check.
 */
import { FEATURES, type FeatureKey } from "./features";

export const FEATURE_AREA_IDS = [
  "website",
  "talent",
  "private_links",
  "employer",
  "partner",
  "institution",
  "command_centre",
  "recruitment",
  "training",
  "commercial",
  "social",
  "notifications",
  "analytics",
  "sign_in",
  "portals",
] as const;

export type FeatureAreaId = (typeof FEATURE_AREA_IDS)[number];

export const FEATURE_AREAS: Record<FeatureAreaId, { label: string; description: string }> = {
  website: { label: "Public website", description: "Pages, forms, homepage sections and free tools on the public website." },
  talent: { label: "People Portal", description: "What workers see after they sign in to the People Portal." },
  private_links: {
    label: "Private links for workers and employers",
    description: "Pages opened from a private link without an account: check-ins, document requests, shortlists and score sheets.",
  },
  employer: { label: "Employer Portal", description: "Pages for companies and travel agencies in the Employer Portal." },
  partner: { label: "Partner Portal", description: "Pages for recruitment partners in the Partner Portal." },
  institution: { label: "Institution Portal", description: "Pages for training institutions in the Institution Portal." },
  command_centre: { label: "Command Centre", description: "Staff home page blocks, reports, the office calendar and staff tasks." },
  recruitment: { label: "Recruitment operations", description: "Staff tools for requirements, interview and test days, CVs and workers abroad." },
  training: { label: "Training and certificates", description: "Certificates, letters, training batches and online tests." },
  commercial: { label: "Commercial and payments", description: "Plans, payments and costs. Candidates never pay placement fees." },
  social: { label: "Post everywhere", description: "Posting to Facebook, Instagram, Telegram and Google, the Posted to log and the share kit for job sites." },
  notifications: { label: "Notifications and background work", description: "Email, SMS, WhatsApp and push messages, reminders and daily alerts." },
  analytics: { label: "Analytics and search engines", description: "Consent-based visitor analytics and search engine updates." },
  sign_in: { label: "Sign-in", description: "Ways people can sign in. Email and password sign-in always stays on." },
  portals: {
    label: "Portals",
    description: "Whole portals and Messages. While a portal is off, every switch inside it counts as off too.",
  },
};

export type FeatureMeta = {
  area: FeatureAreaId;
  /** One or two plain sentences: what people see, and what happens when it is off. */
  description: string;
  parents?: readonly FeatureKey[];
  /** Where the feature's numbers, limits and texts are edited. */
  settingsHref?: string;
  /** Only what cannot be derived (homepage blocks, buttons). */
  controls?: readonly string[];
};

const SET = {
  recruitment: "/admin/settings#group-recruitment",
  website: "/admin/settings#group-website",
  referrals: "/admin/settings#group-referrals",
  stories: "/admin/settings#group-worker-stories",
  careers: "/admin/settings#group-careers",
  training: "/admin/settings#group-training",
  support: "/admin/settings#group-support",
  analytics: "/admin/settings#group-analytics",
  commercial: "/admin/settings#group-commercial",
  commandCentre: "/admin/settings#group-command-centre",
  integrations: "/admin/settings/integrations",
} as const;

/** Post everywhere settings pages (src/app/admin/social). */
const SOCIAL = {
  accounts: "/admin/social/accounts",
  defaults: "/admin/social/defaults",
  shareKit: "/admin/social/share-kit",
} as const;
const SOCIAL_PARENT = ["social.posting"] as const;

/** Wave B (admin power tools) pages where these switches' texts, numbers and choices are edited. */
const WAVE_B = {
  text: "/admin/content/text",
  look: "/admin/content/look",
  forms: "/admin/settings/forms",
  tasks: "/admin/system/schedule",
  rules: "/admin/notifications/rules",
} as const;

/** Wave 9 (worker guides and branding) pages where these switches' texts, numbers and dates are edited. */
const WAVE_9 = {
  officeHours: "/admin/settings/office-hours",
  branding: "/admin/settings/branding",
  timeConverter: "/admin/settings#group-time-converter",
  workEnglish: "/admin/settings#group-english-for-work",
} as const;

/** Wave 10 (notices, pipeline board, expense book, worker tools, how it works) pages where these switches' numbers are edited. */
const WAVE_10 = {
  notices: "/admin/settings#group-notice-board",
  pipeline: "/admin/settings#group-requirement-pipeline",
  expenses: "/admin/commercial/expenses",
  photoChecker: "/admin/settings#group-photo-checker",
  rates: "/admin/offer-check",
} as const;

/** Wave 11 (compare offers, worker questions, job cards, accessibility bar, tables) pages where these switches' numbers and texts are edited. */
const WAVE_11 = {
  rates: "/admin/offer-check",
  questions: "/admin/settings#group-worker-questions",
  jobCards: "/admin/settings#group-job-cards",
  a11y: "/admin/settings#group-accessibility-bar",
  tables: "/admin/settings#group-command-centre-tables",
} as const;

/** Wave 12 (QR campaigns, install as app, print centre, campus drives, Partner Portal) pages where these switches' numbers and texts are edited. */
const WAVE_12 = {
  campaigns: "/admin/settings#group-qr-campaigns",
  app: "/admin/settings#group-install-as-app",
  print: "/admin/settings#group-print-centre",
  drives: "/admin/settings#group-campus-drives",
  partner: "/admin/settings#group-partner-portal",
} as const;

const WAVE_13 = {
  search: "/admin/settings#group-staff-search",
  duplicates: "/admin/settings#group-duplicate-cvs",
  exports: "/admin/settings#group-export-centre",
  chat: "/admin/settings#group-website-chat",
  branches: "/admin/settings#group-branches",
} as const;

const WAVE_14 = {
  quotes: "/admin/settings#group-quotes",
  compliance: "/admin/settings#group-compliance",
  welfare: "/admin/settings#group-worker-welfare",
  online: "/admin/settings#group-online-interviews",
  accounts: "/admin/settings#group-accounts-export",
} as const;

const WAVE_15 = {
  cvMaker: "/admin/settings#group-cv-maker",
  testRecords: "/admin/settings#group-trade-test-records",
  attendance: "/admin/settings#group-staff-attendance-and-leave",
  imports: "/admin/settings#group-import-centre",
} as const;

const WAVE_16 = {
  jobFeed: "/admin/settings#group-job-feed",
  telegram: "/admin/settings#group-telegram-job-alerts",
  care: "/admin/settings#group-care-after-flying",
  scanner: "/admin/settings#group-document-scanner",
  health: "/admin/settings#group-site-health",
} as const;

const TALENT = ["portal.talent"] as const;
const EMPLOYER = ["portal.employer"] as const;
const PARTNER = ["portal.recruiter"] as const;
const INSTITUTION = ["portal.institution"] as const;
const DOCUMENTS = ["documents.enabled"] as const;
const CHECKINS = ["ops.worker_checkins"] as const;

export const FEATURE_META: Record<FeatureKey, FeatureMeta> = {
  // Portals
  "portal.talent": { area: "portals", description: "The People Portal where workers sign in, apply and follow their journey. Off: the portal is closed for workers; their data is kept." },
  "portal.employer": { area: "portals", description: "The Employer Portal for companies and travel agencies. Off: the portal is closed for employers; their data is kept." },
  "portal.recruiter": { area: "portals", description: "The Partner Portal for recruitment partners. Off: the portal is closed for partners; their data is kept." },
  "portal.institution": { area: "portals", description: "The Institution Portal for training institutions. Off: the portal is closed for institutions; their data is kept." },
  "messages.portal": { area: "portals", description: "Messages between our staff and workers, employers, partners and institutions. Off: the Messages pages and links are hidden; earlier messages are kept." },
  "portals.how_to_use": {
    area: "portals",
    description: "Step-by-step How to use guides for workers, employers, partners and institutions. Off: the guide pages, their menu links, the ? button and the How to use cards on the portal homes are hidden; the Command Centre guide stays.",
    controls: ["? button in the portal top bar", "How to use card on each portal home"],
  },

  // Sign-in
  "auth.google": { area: "sign_in", description: "Sign in with a Google account. Works only once the Google credentials are set.", settingsHref: SET.integrations },
  "auth.phone_otp": { area: "sign_in", description: "Sign in with a one-time code sent to a phone number. Off: the phone code option is hidden.", settingsHref: SET.integrations },
  "auth.email_otp": { area: "sign_in", description: "Sign in with a one-time code sent by email. Off: the email code option is hidden.", settingsHref: SET.integrations },

  // People Portal
  "talent.internships": { area: "talent", description: "Internships for workers and students in the People Portal. Off: internship pages and links are hidden." },
  "talent.freelance": { area: "talent", description: "Freelance, gig and project work in the People Portal. Off: those pages and links are hidden." },
  "talent.training": { area: "talent", description: "Training courses workers can find and enrol in, on the website and in the People Portal. Off: the training pages and links are hidden." },
  "talent.career_services": { area: "talent", description: "Career services such as resume help, counselling and interview preparation. Off: those pages and links are hidden." },
  "talent.overseas": { area: "talent", description: "Overseas job opportunities in the People Portal. Off: the overseas pages and links are hidden." },
  "talent.refer_friend": {
    area: "talent",
    description: "Workers get a personal link to refer friends and see which friends applied. No rewards are shown. Needs Refer a friend and the People Portal.",
    parents: ["site.referrals", "portal.talent"],
    settingsHref: SET.referrals,
  },
  "privacy.self_service": {
    area: "talent",
    description: "Extra privacy tools: a readable summary of what we hold, a fuller download, correction requests and the grievance officer contact. Off: the legal privacy requests still work.",
  },
  "talent.home_next_step": {
    area: "talent",
    description: "New look for the People Portal home: one next step card, the journey timeline and bookings with Add to calendar. Off: the previous home layout.",
    parents: TALENT,
    controls: ["People Portal home layout"],
  },
  "talent.job_alerts": { area: "talent", description: "Workers choose job alerts and get a daily email with new matching jobs. Off: the page and the daily email stop.", parents: TALENT },
  "talent.saved_jobs": { area: "talent", description: "Workers save jobs to look at later. Off: the Saved jobs page and the save buttons are hidden.", parents: TALENT, controls: ["Save buttons on jobs"] },
  "talent.interviews": { area: "talent", description: "Workers see their own interview dates and places. Off: the Interviews page is hidden.", parents: TALENT },
  "talent.assessments": { area: "talent", description: "Workers see their own trade test bookings and results. Off: the Assessments page is hidden.", parents: TALENT },
  "talent.certificates": { area: "talent", description: "Workers see and download their own certificates and letters. Needs Certificates and letters.", parents: ["portal.talent", "documents.enabled"] },
  "talent.home_quick_actions": { area: "talent", description: "Quick actions card on the People Portal home. Off: the card is hidden.", parents: TALENT, controls: ["People Portal home: quick actions card"] },
  "talent.home_checklist": { area: "talent", description: "Profile checklist card on the People Portal home. Off: the card is hidden.", parents: TALENT, controls: ["People Portal home: profile checklist card"] },
  "talent.home_chart": { area: "talent", description: "Applications chart on the People Portal home. Off: the chart is hidden.", parents: TALENT, controls: ["People Portal home: applications chart"] },
  "talent.home_jobs": { area: "talent", description: "Jobs for you list on the People Portal home. Off: the list is hidden.", parents: TALENT, controls: ["People Portal home: jobs for you list"] },
  "talent.home_requirements": {
    area: "talent",
    description: "Requirement posters for the worker's trade on the People Portal home. Needs Requirement posters.",
    parents: ["portal.talent", "site.requirements"],
    controls: ["People Portal home: requirement posters"],
  },
  "talent.home_tools": { area: "talent", description: "Free worker tools card on the People Portal home. Each tool still follows its own switch.", parents: TALENT, controls: ["People Portal home: free tools card"] },

  // Public website
  "services.resume_writing": { area: "website", description: "The paid Prepare my resume service for workers who ask for it. It is never needed to apply for a job.", settingsHref: "/admin/resume-requests" },
  "site.requirements": { area: "website", description: "Requirement posters on the homepage band and the requirements pages. Off: the posters and pages are hidden.", settingsHref: SET.website, controls: ["Homepage requirement posters band"] },
  "site.hero_slideshow": { area: "website", description: "Homepage hero slideshow of the latest requirement posters. Needs Requirement posters.", parents: ["site.requirements"], controls: ["Homepage hero slideshow"] },
  "site.quick_apply": { area: "website", description: "Quick apply and the Send your CV form. Off: the form and its buttons are hidden." },
  "site.cv_status": { area: "website", description: "Workers check the status of a CV they sent. Off: the status page is hidden." },
  "site.bookings": { area: "website", description: "Booking a trade test or a training seat online. Off: the booking pages are hidden." },
  "site.referrals": { area: "website", description: "Refer a friend page and referral links. Off: the page and links are hidden.", settingsHref: SET.referrals },
  "site.worker_reviews": { area: "website", description: "Worker reviews on the homepage and review links for workers. Off: the section and links are hidden.", settingsHref: SET.website, controls: ["Homepage worker reviews section"] },
  "site.worker_stories": { area: "website", description: "Placed workers share their own story; staff approve it before it shows on the website. Off: the story pages and prompts are hidden.", settingsHref: SET.stories },
  "site.internships": { area: "website", description: "Public internships page and online applications. Off: the page is hidden." },
  "site.careers": { area: "website", description: "Careers page for jobs at Venkat Sai. Off: the page is hidden.", settingsHref: SET.careers },
  "site.landing_pages": { area: "website", description: "Jobs abroad, trade and Visakhapatnam landing pages. Off: these pages are hidden." },
  "site.before_you_fly": { area: "website", description: "Before you fly checklist for workers. Off: the page is hidden." },
  "site.arabic_phrasebook": { area: "website", description: "Arabic phrasebook for workers. Off: the page is hidden." },
  "site.practice_tests": { area: "website", description: "Free practice tests for trades. Off: the practice test pages are hidden." },
  "site.practice_tests_languages": { area: "website", description: "Practice tests in Hindi and Telugu (checked translations only). Off: English only.", parents: ["site.practice_tests"] },
  "site.prep_guide": { area: "website", description: "Interview and trade test guide for workers. Off: the guide is hidden." },
  "site.prep_guide_languages": { area: "website", description: "The interview and trade test guide in Hindi and Telugu (checked translations only). Off: English only.", parents: ["site.prep_guide"] },
  "site.job_widget": { area: "website", description: "Job openings widget that partner websites can embed. Off: the widget page is hidden." },
  "site.certificate_check": { area: "website", description: "Anyone can check that a certificate or letter is genuine. Off: the check page is hidden." },
  "site.staff_check": { area: "website", description: "Verify our staff and report a fake job or agent. Off: the page is hidden.", settingsHref: SET.support },
  "site.offer_check": { area: "website", description: "Workers check an offer letter and see the take-home pay in rupees. Off: the checker is hidden.", settingsHref: "/admin/offer-check" },
  "site.callbacks": { area: "website", description: "Request a call back form and the staff call-backs queue. Off: the form, its links and the queue are hidden.", settingsHref: SET.recruitment },
  "site.worker_tools": { area: "website", description: "The worker tools page with every free tool on one page. Each tool card follows its own switch." },
  "site.ecr_checker": { area: "website", description: "Checker for whether a worker needs emigration clearance, from official sources only. Nothing is stored." },
  "site.currency_converter": { area: "website", description: "Gulf currency to rupees converter using the offer checker exchange rates. Hidden while no rates are set.", settingsHref: "/admin/offer-check" },
  "site.booking_calendar": {
    area: "website",
    description: "Add to calendar files for bookings in English, Hindi and Telugu. Off: an English file on the confirmation only.",
    parents: ["site.bookings"],
    controls: ["Add to calendar buttons on bookings"],
  },
  "site.new_look": { area: "website", description: "New look for the public website. Off: the previous look.", controls: ["Public website look"] },
  "site.whatsapp_button": { area: "website", description: "Floating WhatsApp button on public pages. Off: the button is hidden.", controls: ["Floating WhatsApp button"] },
  "site.install_app": { area: "website", description: "Button that lets visitors install the website as an app. Off: the button is hidden.", controls: ["Install the app button"] },
  "site.google_review_prompts": { area: "website", description: "Asks for a Google review after a worker review and on the certificates page. Needs the review link.", settingsHref: "/admin/reviews/google", controls: ["Google review prompts"] },
  "site.job_board": { area: "website", description: "Public job listings and each job page. Off: the header link and homepage jobs are hidden; applying in the People Portal stays." },
  "site.employer_request": { area: "website", description: "Request workers form for employers and its buttons. Off: the form and buttons are hidden." },
  "site.employers_page": { area: "website", description: "For employers pages and each employer service page. Off: these pages are hidden." },
  "site.candidates_page": { area: "website", description: "For candidates page. Off: the page is hidden." },
  "site.partners_page": { area: "website", description: "For recruitment partners page. Off: the page is hidden." },
  "site.agencies_page": { area: "website", description: "For travel agencies page. Off: the page is hidden." },
  "site.institutions_page": { area: "website", description: "For institutions page. Off: the page is hidden." },
  "site.contact_form": { area: "website", description: "Enquiry form on the contact page. Off: the form is hidden; the address, phone numbers and map always stay.", controls: ["Contact page enquiry form"] },
  "site.support_form": { area: "website", description: "Public help and support form. Off: the form is hidden; grievances still work." },
  "site.search": { area: "website", description: "Website search. Off: the search page and its links are hidden." },
  "site.share_target": { area: "website", description: "Send a CV or a job requirement to us from a phone's share menu. Off: the share page is hidden." },
  "site.public_metrics": { area: "website", description: "Credibility figures on the homepage, from approved public statistics only. Off: the figures are hidden.", settingsHref: "/admin/public-metrics", controls: ["Homepage figures"] },
  "site.announcements": { area: "website", description: "Announcement bar at the top of every page and homepage banners. Off: both are hidden.", controls: ["Announcement bar", "Homepage banners"] },
  "site.home_path_finder": { area: "website", description: "Who are you? section on the homepage. Off: the section is hidden.", controls: ["Homepage: Who are you? section"] },
  "site.home_manpower": { area: "website", description: "Manpower supply section on the homepage. Off: the section is hidden.", controls: ["Homepage: manpower supply section"] },
  "site.home_training": { area: "website", description: "Training and trade test section on the homepage. Off: the section is hidden.", controls: ["Homepage: training and trade test section"] },
  "site.home_destinations": { area: "website", description: "Destination country rails on the homepage. Off: the rails are hidden.", controls: ["Homepage: destination country rails"] },
  "content.blog": { area: "website", description: "Blog and industry insights. Off: the blog pages and links are hidden." },
  "content.events": { area: "website", description: "Events, hiring drives and job fairs. Off: the event pages and links are hidden." },
  "content.gallery": { area: "website", description: "Gallery and videos. Off: the gallery and video pages are hidden." },
  "content.services": { area: "website", description: "Services pages and the homepage services section. Off: both are hidden.", controls: ["Homepage services section"] },
  "content.industries": { area: "website", description: "Industries pages and the homepage industries section. Off: both are hidden.", controls: ["Homepage industries section"] },
  "content.destinations": { area: "website", description: "Global reach pages and the homepage global reach section. Off: both are hidden.", controls: ["Homepage global reach section"] },
  "content.news": { area: "website", description: "News pages and the homepage latest news section. Off: both are hidden.", controls: ["Homepage latest news section"] },
  "content.success_stories": { area: "website", description: "Success stories pages and the homepage success stories section. Off: both are hidden.", controls: ["Homepage success stories section"] },
  "content.faqs": { area: "website", description: "Questions and answers pages and the homepage questions section. Off: both are hidden.", controls: ["Homepage questions section"] },

  // Employer Portal
  "employer.self_serve_jobs": { area: "employer", description: "Employers post jobs themselves. Off: employers cannot post jobs themselves." },
  "employer.candidate_search": { area: "employer", description: "Employers search the candidate database within the privacy rules. Off: search is hidden." },
  "employer.bulk_requirements": { area: "employer", description: "Bulk manpower requirements from employers, in the portal and on the website form. Off: bulk requirements are hidden." },
  "employer.guided_requirement": { area: "employer", description: "The Post a requirement form in steps with save as draft. Off: the one-page form.", parents: EMPLOYER },
  "employer.new_look": { area: "employer", description: "New look for the Employer Portal with figure strips and spec sheets. Off: the previous cards and tiles.", parents: EMPLOYER, controls: ["Employer Portal look"] },
  "employer.talent_lists": { area: "employer", description: "Talent lists employers keep of candidates they like. Off: the page and links are hidden.", parents: EMPLOYER },
  "employer.pipeline": { area: "employer", description: "Candidate pipeline for employers and agencies. Off: the page and links are hidden.", parents: EMPLOYER },
  "employer.interviews": { area: "employer", description: "Interviews for employers and agencies. Off: the page and links are hidden.", parents: EMPLOYER },
  "employer.offers": { area: "employer", description: "Offers, placements and deployment for employers and agencies. Off: the pages and links are hidden.", parents: EMPLOYER },
  "employer.reports": { area: "employer", description: "Reports for employers. Off: the page and links are hidden.", parents: EMPLOYER },
  "employer.announcements": { area: "employer", description: "Company announcements in the Employer Portal. Off: the page and links are hidden.", parents: EMPLOYER },

  // Partner Portal
  "partner.interviews": { area: "partner", description: "Interviews for recruitment partners. Off: the page and links are hidden.", parents: PARTNER },
  "partner.documents": { area: "partner", description: "Documents for recruitment partners. Off: the page and links are hidden.", parents: PARTNER },
  "partner.performance": { area: "partner", description: "Performance page for recruitment partners. Off: the page and links are hidden.", parents: PARTNER },
  "partner.settlements": { area: "partner", description: "Settlements for recruitment partners. Off: the page and links are hidden.", parents: PARTNER },
  "partner.announcements": { area: "partner", description: "Agency announcements in the Partner Portal. Off: the page and links are hidden.", parents: PARTNER },

  // Institution Portal
  "institution.assessments": { area: "institution", description: "Assessments for institutions. Off: the page and links are hidden.", parents: INSTITUTION },
  "institution.certificates": { area: "institution", description: "Certificates for institutions. Off: the page and links are hidden.", parents: INSTITUTION },
  "institution.placements": { area: "institution", description: "Placements for institutions. Off: the page and links are hidden.", parents: INSTITUTION },
  "institution.reports": { area: "institution", description: "Reports for institutions. Off: the page and links are hidden.", parents: INSTITUTION },
  "institution.announcements": { area: "institution", description: "Institution announcements in the Institution Portal. Off: the page and links are hidden.", parents: INSTITUTION },

  // Commercial and payments
  "services.resume_online_payments": {
    area: "commercial",
    description: "Online payment for the resume service. Needs the resume service, online payments and the payment gateway keys.",
    parents: ["services.resume_writing", "commercial.online_payments"],
  },
  "commercial.subscriptions": { area: "commercial", description: "Plans and subscriptions. Off: plan pages and links are hidden.", settingsHref: SET.commercial },
  "commercial.online_payments": { area: "commercial", description: "Online card and UPI payments through the payment gateway. Works only once the gateway keys are set.", settingsHref: SET.integrations },
  "commercial.requirement_costs": { area: "commercial", description: "Costs on requirement pages and the profit report for staff. Off: both are hidden." },
  "payments.upi": { area: "commercial", description: "UPI QR payments. Needs your UPI ID on the UPI payments page.", settingsHref: "/admin/payments" },

  // Notifications and background work
  "notifications.email": { area: "notifications", description: "Email notifications. Off: no notification emails are sent; in-app notifications stay.", settingsHref: SET.integrations },
  "notifications.sms": { area: "notifications", description: "SMS notifications. Works only once an SMS provider is set.", settingsHref: SET.integrations },
  "notifications.whatsapp": { area: "notifications", description: "WhatsApp notifications. Works only once the provider and the message templates are approved.", settingsHref: SET.integrations },
  "notifications.interview_reminders": { area: "notifications", description: "Reminders to candidates before their interview. Off: no reminders are sent." },
  "site.push_alerts": { area: "notifications", description: "Browser push alerts to visitors who asked for new requirements. Off: no alerts are sent." },
  "ops.staff_reminders": { area: "notifications", description: "Reminders to staff about due tasks and lead follow-ups. Off: no reminders are sent." },
  "ops.document_expiry_alerts": { area: "notifications", description: "Daily staff digest of passports and documents expiring soon, and reminders to the workers. Off: nothing is sent." },
  "training.batch_reminders": { area: "notifications", description: "Reminders to enrolled people about upcoming training batches and assessments. Off: nothing is sent." },

  // Analytics and search engines
  "analytics.first_party": { area: "analytics", description: "Our own visitor analytics, only with the visitor's consent. Off: no visits are recorded.", settingsHref: SET.analytics },
  "analytics.heatmaps": { area: "analytics", description: "Click and scroll heatmaps, only with consent. Needs first-party analytics.", parents: ["analytics.first_party"], settingsHref: SET.analytics },
  "analytics.clarity": { area: "analytics", description: "Microsoft Clarity session insights, only with explicit consent. Needs the Clarity project ID.", settingsHref: SET.analytics },
  "analytics.ga4": { area: "analytics", description: "Google Analytics 4 in consent mode. Needs the measurement ID.", settingsHref: SET.analytics },
  "seo.indexnow": { area: "analytics", description: "Tells Bing and other search engines about new pages at once. Off: they find pages on their own schedule.", settingsHref: "/admin/seo" },

  // Post everywhere (src/modules/social)
  "social.posting": { area: "social", description: "Social accounts, the posting queue and the Posted to log. Off: nothing is posted, the queue waits and the pages are hidden.", settingsHref: SOCIAL.accounts },
  "social.facebook": { area: "social", description: "Photo posts with the apply link on our Facebook Page. Off or not connected: nothing goes to Facebook.", parents: SOCIAL_PARENT, settingsHref: SOCIAL.accounts },
  "social.instagram": { area: "social", description: "Feed posts on our Instagram professional account, at most the daily limit set in admin (Instagram allows 50 in 24 hours). Off or not connected: nothing goes to Instagram.", parents: SOCIAL_PARENT, settingsHref: SOCIAL.accounts },
  "social.instagram_story": { area: "social", description: "A story with each Instagram feed post. Off: feed posts only.", parents: ["social.instagram"], settingsHref: SOCIAL.accounts },
  "social.telegram": { area: "social", description: "Posts with the apply link in our Telegram channel. Off or not connected: nothing goes to Telegram.", parents: SOCIAL_PARENT, settingsHref: SOCIAL.accounts },
  "social.google_indexing": { area: "social", description: "Tells Google when a job page is published or removed (Indexing API, job pages only). Off or not connected: Google finds the pages on its own schedule.", parents: SOCIAL_PARENT, settingsHref: SOCIAL.accounts },
  "social.failure_alerts": { area: "social", description: "An in-app message to staff when a post still fails after every retry. Off: failures show only in the Posted to log.", parents: SOCIAL_PARENT },
  "social.publish_ticks": { area: "social", description: "Also post to ticks on publishing screens and the Posted to card on each item's page. Off: items post to the default channels of their type.", parents: SOCIAL_PARENT, settingsHref: SOCIAL.defaults, controls: ["Also post to ticks", "Posted to card"] },
  "social.post_requirements": { area: "social", description: "New requirement posters are posted, also from Share from phone and after approval. Off: posters are not posted.", parents: [...SOCIAL_PARENT, "site.requirements"], settingsHref: SOCIAL.defaults },
  "social.post_news": { area: "social", description: "New news and blog posts are posted. Off: they are not posted.", parents: SOCIAL_PARENT, settingsHref: SOCIAL.defaults },
  "social.post_events": { area: "social", description: "New events, hiring drives and job fairs are posted. Off: they are not posted.", parents: [...SOCIAL_PARENT, "content.events"], settingsHref: SOCIAL.defaults },
  "social.post_notices": { area: "social", description: "New public notices are posted (never partner requests or portal-only notices). Off: they are not posted.", parents: SOCIAL_PARENT, settingsHref: SOCIAL.defaults },
  "social.post_stories": { area: "social", description: "Approved worker stories are posted with the trade, country and link only, never the name, words or photo. Off: they are not posted.", parents: [...SOCIAL_PARENT, "site.worker_stories"], settingsHref: SOCIAL.defaults },
  "social.post_training": { area: "social", description: "Training batches are posted when enrolment opens. Off: they are not posted.", parents: [...SOCIAL_PARENT, "talent.training"], settingsHref: SOCIAL.defaults },
  "social.post_jobs": { area: "social", description: "Google is told when a job on /jobs is published or closed. Off: Google finds job pages on its own schedule.", parents: ["social.google_indexing", "site.job_board"] },
  "social.share_kit": { area: "social", description: "Share kit on each published requirement poster: poster sizes to download and ready text for job sites without an API. Off: the share kit is hidden.", parents: ["site.requirements"], settingsHref: SOCIAL.shareKit, controls: ["Share kit button on requirement posters"] },
  "social.share_kit_links": { area: "social", description: "Tracking links (/go/) in the share kit count visits and CVs per site, as numbers only. Off: the share kit uses plain links and nothing is counted.", parents: ["social.share_kit"], settingsHref: SOCIAL.shareKit },

  // Recruitment operations
  "ops.interview_days": { area: "recruitment", description: "Employer interview days with booking, results and selection letters. Off: the pages and links are hidden." },
  "ops.interview_packs": { area: "recruitment", description: "One PDF with every booked candidate for an interview or test day. Off: the download is hidden.", controls: ["Candidate pack download"] },
  "ops.qr_checkin": { area: "recruitment", description: "Entry passes with a QR code and QR check-in at trade tests, training seats and interview days. Off: no QR codes and no QR check-in." },
  "ops.day_badges": { area: "recruitment", description: "Printable day badges for trade tests, training seats and interview days. Printing is logged. Off: the badge buttons are hidden.", controls: ["Print badges buttons"] },
  "ops.today_board": { area: "command_centre", description: "Today board on the Command Centre home with today's work in one place. Off: the previous home layout.", settingsHref: SET.commandCentre, controls: ["Command Centre home: Today board"] },
  "ops.walkin_queue": { area: "recruitment", description: "Token queue for interview and trade test days with a waiting-room display showing numbers only. Off: the queue pages are hidden.", settingsHref: SET.recruitment },
  "ops.walkin_queue_self_service": { area: "private_links", description: "People take a token by scanning a QR code at the door, on a phone page in English, Hindi and Telugu. Needs the token queue.", parents: ["ops.walkin_queue"] },
  "ops.skill_videos": { area: "private_links", description: "Skill videos from workers and staff, shared with employers by a private link after review. Off: the pages and links are hidden." },
  "ops.employer_feedback": { area: "private_links", description: "Employers give feedback on placed workers by a private link. Off: no feedback requests; the pages are hidden.", settingsHref: SET.recruitment },
  "ops.employer_shortlists": { area: "private_links", description: "Private shortlist pages for employers with candidates, CV packs and their answers. Off: the links stop working.", settingsHref: SET.recruitment },
  "ops.employer_watch": { area: "recruitment", description: "Internal warnings and do-not-send blocks for employers. Off: the list and warnings are hidden." },
  "ops.employer_scorecard": { area: "recruitment", description: "One internal page per employer from our own records with a Good, Watch or Concern signal. Off: the pages are hidden.", settingsHref: SET.recruitment },
  "ops.partner_trust": { area: "recruitment", description: "Sourcing partner checks, reports of partners asking for money and the partner code of conduct. Off: these are hidden." },
  "ops.worker_checkins": { area: "private_links", description: "Safety check-ins by private link after a worker travels. Off: no check-ins are made and the links stop working.", settingsHref: SET.recruitment },
  "ops.help_requests": { area: "private_links", description: "Urgent help button for workers abroad on check-in links and in the People Portal. Off: the button is hidden.", settingsHref: SET.recruitment, controls: ["Urgent help button"] },
  "ops.family_contacts": { area: "private_links", description: "Safe check-in messages for a worker's family and the private family page. Needs safety check-ins.", parents: CHECKINS, settingsHref: SET.recruitment },
  "ops.contract_checks": { area: "private_links", description: "Check-ins ask if the job and pay match the contract. Needs safety check-ins.", parents: CHECKINS },
  "ops.returning_workers": { area: "recruitment", description: "Workers back from abroad ask for a new job; staff see them with their history. Off: the list and the ask are hidden.", settingsHref: SET.recruitment },
  "ops.salary_checks": { area: "private_links", description: "Each month, workers abroad say whether last month's salary came in full and on time. Needs safety check-ins.", parents: CHECKINS, settingsHref: SET.recruitment },
  "ops.medical_visa_tracker": { area: "recruitment", description: "Medical, visa, stamping, emigration clearance and ticket steps per selected worker, with stuck-step warnings. Off: the tracker is hidden.", settingsHref: SET.recruitment },
  "ops.travel_documents": { area: "recruitment", description: "Travel documents checklist for selected workers in the People Portal and on CV pages. Off: the checklist is hidden." },
  "ops.document_requests": { area: "private_links", description: "Ask a worker for specific documents with one private link; they upload on a phone without an account. Off: the links stop working.", settingsHref: SET.recruitment },
  "ops.whatsapp_batches": { area: "recruitment", description: "WhatsApp templates and a queue of prefilled chats for staff. Nothing is sent automatically. Off: the pages are hidden.", settingsHref: SET.recruitment },
  "ops.office_calendar": { area: "command_centre", description: "Office calendar for staff with interviews, test days, travel and follow-ups in one place. Off: the calendar is hidden." },
  "ops.office_calendar_feed": { area: "command_centre", description: "Private calendar links so staff can add the office calendar to their phone. Codes only, never names. Needs the office calendar.", parents: ["ops.office_calendar"] },
  "ops.staff_tasks": { area: "command_centre", description: "Staff tasks and follow-ups with snooze and repeating tasks. Off: task cards and pages are hidden.", settingsHref: SET.recruitment },
  "ops.staff_tasks_summary": { area: "command_centre", description: "One morning message a day with the number of tasks due and overdue, never task titles. Needs staff tasks.", parents: ["ops.staff_tasks"], settingsHref: SET.recruitment },
  "ops.interview_scores": { area: "private_links", description: "Employer interviewers score candidates on a private link or in the Employer Portal; staff apply the results. Needs interview days.", parents: ["ops.interview_days"], settingsHref: SET.recruitment },
  "ops.cv_matching": { area: "recruitment", description: "Suggests matching CVs for a requirement. Off: the matching lists are hidden." },
  "ops.employer_papers": { area: "recruitment", description: "Demand letters, powers of attorney and contracts on requirements, with expiry alerts. Off: the papers section is hidden.", settingsHref: SET.recruitment },
  "ops.cv_import": { area: "recruitment", description: "Import CVs from an Excel file. Off: the import page is hidden." },
  "ops.worker_invoices": { area: "recruitment", description: "Invoices to employers per placed worker. Off: the invoice pages are hidden." },

  // Command Centre
  "admin.owner_overview": { area: "command_centre", description: "Owner overview page for the business. Off: the page and link are hidden." },
  "admin.home_setup_checklist": { area: "command_centre", description: "Set up your Command Centre checklist on the home page. Off: the checklist is hidden.", controls: ["Command Centre home: setup checklist"] },
  "admin.home_attention": { area: "command_centre", description: "Needs your attention figures on the home page. Each figure also follows its own feature's switch.", controls: ["Command Centre home: Needs your attention"] },
  "admin.home_glance": { area: "command_centre", description: "Business at a glance figures on the home page. Off: the figures are hidden.", controls: ["Command Centre home: Business at a glance"] },
  "admin.home_charts": { area: "command_centre", description: "Charts of new CVs per day and CVs by trade on the home page. Off: the charts are hidden.", controls: ["Command Centre home: charts"] },
  "admin.home_lists": { area: "command_centre", description: "Live requirement posters, next test and training dates and latest activity on the home page. Off: the lists are hidden.", controls: ["Command Centre home: lists"] },
  "admin.home_shortcuts": { area: "command_centre", description: "Quick actions and All shortcuts buttons on the home page. Off: the buttons are hidden.", controls: ["Command Centre home: shortcuts"] },
  "reports.owner_weekly": { area: "command_centre", description: "Weekly owner report from our own records, with print, PDF and an optional Monday email. Off: the report and email stop.", settingsHref: "/admin/reports/weekly/email" },
  "reports.staff_performance": { area: "command_centre", description: "Per-person counts for a week or month from our own records, for managers with the team view. Off: the report is hidden." },

  // Training and certificates
  "documents.enabled": { area: "training", description: "Certificates and letters, the whole module. Off: every certificate and letter switch counts as off.", settingsHref: "/admin/documents" },
  "documents.auto_create": { area: "training", description: "Makes certificates and letters automatically for finished courses and interns. They still wait for approval.", parents: DOCUMENTS },
  "documents.candidate_requests": { area: "training", description: "People ask for a certificate or letter from their account. Off: the request button is hidden.", parents: DOCUMENTS },
  "documents.experience_certificates": { area: "training", description: "Workshop workers and experience certificates. Off: these pages are hidden.", parents: DOCUMENTS },
  "documents.selection_letters": { area: "training", description: "Selection letters for people selected at interview days. Off: no selection letters.", parents: DOCUMENTS },
  "documents.bulk_print": { area: "training", description: "Approved certificates in one PDF and ID cards 10 per A4. Off: bulk printing is hidden.", parents: DOCUMENTS },
  "documents.trade_test_certificates": { area: "training", description: "Trade test certificates and wallet ID cards, labelled as a Venkat Sai assessment. Off: none are made.", parents: DOCUMENTS },
  "training.intern_tasks": { area: "private_links", description: "Weekly tasks for interns on private task pages. Off: the task pages are hidden." },
  "training.online_tests": { area: "training", description: "Online multiple-choice tests for courses. Off: the tests are hidden." },
  "training.batch_attendance": { area: "training", description: "Training batches with timetable, daily attendance, final trade test and certificates of attendance. Off: these are hidden. Needs the Command Centre Training area.", parents: ["admin.training"], settingsHref: SET.training },

  // Wave B: admin power tools.
  "site.text_overrides": { area: "website", description: "Staff replace the headings, intros and buttons of public pages in English, Hindi and Telugu, with revert and history. Off: every page shows the original text and the Website text page is hidden.", settingsHref: WAVE_B.text },
  "site.text_overrides_heroes": { area: "website", description: "The heading and intro at the top of each public page can be edited. Off: the original headings show.", parents: ["site.text_overrides"], settingsHref: WAVE_B.text },
  "site.text_preview": { area: "website", description: "Staff see their saved drafts on the real pages before publishing. Off: only published text shows, also to staff.", parents: ["site.text_overrides"], settingsHref: WAVE_B.text },
  "site.look_controls": { area: "website", description: "The Website look page for the colour preset, the uploaded logo and the homepage order. Off: the standard look and the page is hidden.", settingsHref: WAVE_B.look },
  "site.theme_presets": { area: "website", description: "One of the checked, accessible colour sets for the public website. Off: the standard colours.", parents: ["site.look_controls"], settingsHref: WAVE_B.look, controls: ["Public website colours"] },
  "site.custom_logo": { area: "website", description: "The logo uploaded on the Website look page in the header and footer. Off: the standard logo.", parents: ["site.look_controls"], settingsHref: WAVE_B.look, controls: ["Website header and footer logo"] },
  "site.home_layout": { area: "website", description: "The order of every homepage section and which ones show. Off: the standard homepage order.", parents: ["site.look_controls"], settingsHref: WAVE_B.look, controls: ["Homepage section order"] },
  "forms.custom_fields": { area: "website", description: "Staff add extra questions to the CV, requirement and call-back forms. Off: the standard forms; earlier answers stay with each submission.", settingsHref: WAVE_B.forms },
  "forms.custom_fields_cv": { area: "website", description: "Extra questions on the Send your CV form. Off: the form shows the standard questions only.", parents: ["forms.custom_fields", "site.quick_apply"], settingsHref: WAVE_B.forms },
  "forms.custom_fields_requirement": { area: "website", description: "Extra questions on the public Request workers form. Off: the form shows the standard questions only.", parents: ["forms.custom_fields", "site.employer_request"], settingsHref: WAVE_B.forms },
  "forms.custom_fields_callback": { area: "website", description: "Extra questions on the Request a call back form. Off: the form shows the standard questions only.", parents: ["forms.custom_fields", "site.callbacks"], settingsHref: WAVE_B.forms },
  "forms.custom_fields_export": { area: "website", description: "Answers to extra questions as columns in Excel downloads. Off: downloads have the standard columns only.", parents: ["forms.custom_fields"], settingsHref: WAVE_B.forms },
  "system.task_panel": { area: "notifications", description: "The Scheduled tasks page: every background task with its last and next run, pause and resume, and Run now. Off: the page is hidden and paused tasks run again.", settingsHref: WAVE_B.tasks },
  "system.task_history": { area: "notifications", description: "Each run of a scheduled task is recorded with its time, length and result. Off: nothing new is recorded.", parents: ["system.task_panel"], settingsHref: WAVE_B.tasks },
  "notifications.event_rules": { area: "notifications", description: "The office's own rule per message: each channel on or off and which staff roles get staff alerts. Off: the standard channels and recipients.", settingsHref: WAVE_B.rules },
  "notifications.quiet_hours": { area: "notifications", description: "SMS, WhatsApp and phone push of non-urgent messages wait until quiet hours end. Off: they are sent at any time.", settingsHref: WAVE_B.rules },
  "notifications.staff_push": { area: "notifications", description: "Staff turn on push alerts on their own phones and pick the events they want. Off: no staff phone alerts and the page is hidden.", settingsHref: WAVE_B.rules },
  "site.share_documents_staff": { area: "website", description: "Staff who may post requirement posters and share a PDF or Word file land on Post requirement with the file kept for staff. Off: documents go to the visitor choice page.", parents: ["site.share_target", "site.requirements"] },
  // Wave 9: worker guides and branding.
  "site.work_english": { area: "website", description: "Trade English words and phrases with Hindi and Telugu meanings for workers, printable, on the worker tools page. Off: the page and its card are hidden.", settingsHref: WAVE_9.workEnglish },
  "site.work_english_flashcards": { area: "website", description: "Flashcard practice of the English for work words in the browser. Nothing is stored. Off: the word lists and print only.", parents: ["site.work_english"], settingsHref: WAVE_9.workEnglish, controls: ["Flashcards on English for work"] },
  "site.country_guides": { area: "website", description: "A practical guide on each Gulf country page: weekend days, currency, heat safety, the Indian embassy and consulate, MADAD and eMigrate, with official sources. Off: the section is hidden.", parents: ["site.landing_pages"], controls: ["Practical guide on Gulf country pages"] },
  "site.country_guides_languages": { area: "website", description: "The practical country guide in Hindi and Telugu. Off: English only, with no language switch.", parents: ["site.country_guides"] },
  "site.time_converter": { area: "website", description: "The time in India and each Gulf country, and good times to call family. Nothing is stored. Off: the page and its card are hidden.", settingsHref: WAVE_9.timeConverter },
  "site.office_hours": { area: "website", description: "Weekly office hours, closed days and special hours set by the owner, shown on the contact page. Off: the contact page shows the business hours text from Content as before and the page is hidden.", settingsHref: WAVE_9.officeHours, controls: ["Office hours card on the contact page"] },
  "site.open_now": { area: "website", description: "Open now or Closed now on the contact page, worked out from the office hours and holidays in office time. Off: no badge.", parents: ["site.office_hours"], settingsHref: WAVE_9.officeHours, controls: ["Open now badge on the contact page"] },
  "site.trade_icons": { area: "website", description: "Our own drawn icon for each trade on the /trade-jobs cards and the trade and country-trade pages. Off: the previous general icons.", parents: ["site.landing_pages"], controls: ["Trade icons on trade pages"] },
  "site.trade_icons_home": { area: "website", description: "The trade icons in the homepage trade rows. Off: the hard hat icon on every trade.", parents: ["site.trade_icons", "site.home_destinations"], controls: ["Trade icons in the homepage trade rows"] },
  "brand.look": { area: "command_centre", description: "The Letterhead and email look page and the shared letterhead and email template. Off: every PDF and email looks as before and the page is hidden.", settingsHref: WAVE_9.branding },
  "brand.letterhead_documents": { area: "training", description: "Certificates and letters use the one office letterhead. Off: their previous header.", parents: ["brand.look", "documents.enabled"], settingsHref: WAVE_9.branding },
  "brand.letterhead_packs": { area: "recruitment", description: "Test and training day packs and employer shortlist PDFs use the one office letterhead. Off: their previous header.", parents: ["brand.look"], settingsHref: WAVE_9.branding },
  "brand.letterhead_reports": { area: "command_centre", description: "The weekly owner report PDF and training attendance sheets use the one office letterhead. Off: their previous header.", parents: ["brand.look"], settingsHref: WAVE_9.branding },
  "brand.email_refresh": { area: "notifications", description: "Notification emails use the refreshed template with the logo, the office contact line and the footer line. Off: the previous email layout.", parents: ["brand.look"], settingsHref: WAVE_9.branding },
  // Wave 10: notices, pipeline board, expense book, worker money and photo tools, how it works.
  "notices.board": { area: "website", description: "Announcements get a notice type (office closed, new drive, deadline, general) and optional Hindi and Telugu wording typed by staff. Off: announcements work as before, English only; the saved types and wording are kept.", settingsHref: WAVE_10.notices, controls: ["Notice type and Hindi and Telugu wording on the announcement form"] },
  "site.notice_languages": { area: "website", description: "The announcement bar and homepage banners show the Hindi or Telugu wording to visitors reading in that language. Off: English for everyone.", parents: ["site.announcements", "notices.board"], controls: ["Announcement bar and homepage banners in Hindi and Telugu"] },
  "talent.notices": { area: "talent", description: "Current notices for the People Portal on the worker's home page, in the worker's language. Off: the card is hidden.", parents: [...TALENT, "notices.board"], settingsHref: WAVE_10.notices, controls: ["People Portal home: notices card"] },
  "partner.notices": { area: "partner", description: "Current notices for recruitment partners on the Partner Portal home. Off: the card is hidden.", parents: [...PARTNER, "notices.board"], settingsHref: WAVE_10.notices, controls: ["Partner Portal home: notices card"] },
  "ops.requirement_pipeline": { area: "recruitment", description: "One board per requirement with the people on it by stage: shortlisted, interviewed, selected, medical, visa, travelled. Off: the board and its links are hidden.", settingsHref: WAVE_10.pipeline },
  "ops.requirement_pipeline_moves": { area: "recruitment", description: "Move buttons on the requirement pipeline board, using the existing CV status, interview result and application stage actions. Off: the board is view only.", parents: ["ops.requirement_pipeline"], controls: ["Move buttons on the requirement pipeline board"] },
  "commercial.office_expenses": { area: "commercial", description: "The owner's book of office running costs and petty cash, with monthly totals per currency. Money spent for one requirement stays in Costs and profit. Off: the page and its link are hidden; entries are kept.", settingsHref: WAVE_10.expenses },
  "commercial.office_expenses_receipts": { area: "commercial", description: "A photo or PDF of the bill on each office expense. Off: no new uploads; earlier receipts stay with their entries.", parents: ["commercial.office_expenses"], controls: ["Receipt upload in the office expense book"] },
  "commercial.office_expenses_export": { area: "commercial", description: "Download the office expense book as an Excel file. Off: the button is hidden.", parents: ["commercial.office_expenses"], controls: ["Excel download of office expenses"] },
  "site.savings_planner": { area: "website", description: "Workers plan their savings from a Gulf salary: monthly costs, money sent home and a goal. Rupee figures use the exchange rates the office typed. Nothing is stored. Off: the page and its card are hidden.", settingsHref: WAVE_10.rates },
  "site.photo_checker": { area: "website", description: "Workers check a passport photo's size, dimensions and file size in the browser before they send it. Nothing is uploaded or stored. Off: the page and its card are hidden.", settingsHref: WAVE_10.photoChecker },
  "site.photo_checker_scans": { area: "website", description: "The photo checker also checks document scans (passport pages, certificates). Off: passport photo only.", parents: ["site.photo_checker"], settingsHref: WAVE_10.photoChecker, controls: ["Document scan check on the photo checker"] },
  "site.how_it_works": { area: "website", description: "A page with the seven steps from applying to support abroad. Off: the page and its links are hidden." },
  "site.how_it_works_home": { area: "website", description: "The workers section of the homepage shows the seven-step journey timeline. Off: the previous five-step section.", controls: ["Homepage: journey timeline in the workers section"] },
  "talent.how_it_works": { area: "talent", description: "Workers who have not sent a CV or applied yet see the seven-step journey on their People Portal home. Off: the card is hidden.", parents: TALENT, controls: ["People Portal home: how it works card"] },
  // Wave 11
  "site.compare_offers": { area: "website", description: "Workers put two job offers side by side: pay, allowances, own costs, hours, contract and benefits, each in its own currency. Worked out in the browser; nothing is stored. Off: the page and its card are hidden.", settingsHref: WAVE_11.rates },
  "site.compare_offers_rupees": { area: "website", description: "An approximate rupee figure for each offer at the exchange rates the office typed, with their date. Off: each offer shows its own currency only.", parents: ["site.compare_offers"], settingsHref: WAVE_11.rates, controls: ["Rupee estimate on Compare two job offers"] },
  "talent.compare_saved_jobs": { area: "talent", description: "Workers choose two saved jobs and see them side by side. Off: the compare form and page are hidden; saved jobs work as before.", parents: [...TALENT, "talent.saved_jobs"], controls: ["Compare form on Saved jobs"] },
  "ops.worker_questions": { area: "recruitment", description: "Workers ask general questions; staff answer them privately and may publish a rewritten copy. Off: asking, the staff queue and the public page are hidden; saved questions are kept.", settingsHref: WAVE_11.questions },
  "talent.worker_questions": { area: "talent", description: "An Ask a question page in the People Portal where workers ask and read the office's answers. Off: the page and its menu link are hidden.", parents: [...TALENT, "ops.worker_questions"], settingsHref: WAVE_11.questions },
  "site.worker_questions": { area: "website", description: "Answers staff approved, shown by topic in English, Hindi and Telugu on /faqs/workers, with a link on the questions page. Off: the page and the link are hidden.", parents: ["content.faqs", "ops.worker_questions"], controls: ["Questions from workers link on /faqs"] },
  "ops.worker_questions_alerts": { area: "notifications", description: "Staff get an in-app alert when a worker asks a question (topic only). Off: no alert; the queue still fills.", parents: ["ops.worker_questions"] },
  "social.job_cards": { area: "social", description: "A designed picture of each published requirement poster (title, country, trades and pay as written, the no-fee line) to download or share. Off: the page and its links are hidden.", parents: ["site.requirements"], settingsHref: WAVE_11.jobCards, controls: ["Job cards button on Requirement posters and the share kit"] },
  "social.job_cards_story": { area: "social", description: "Job cards also in story size (1080 x 1920). Off: square only.", parents: ["social.job_cards"], controls: ["Story size job card"] },
  "social.job_cards_qr": { area: "social", description: "A QR code on job cards that opens the requirement page (or a share kit link). Off: the web address only.", parents: ["social.job_cards"], controls: ["QR code on job cards"] },
  "a11y.bar": { area: "website", description: "A small bar where visitors choose larger text, high contrast or simple reading; the choice is remembered on their device. Off: no bar anywhere and the standard look.", settingsHref: WAVE_11.a11y },
  "site.a11y_bar": { area: "website", description: "The accessibility bar at the top of every public page. Off: hidden on the website.", parents: ["a11y.bar"], controls: ["Accessibility bar on the website"] },
  "talent.a11y_bar": { area: "talent", description: "The accessibility bar at the top of People Portal pages. Off: hidden in the People Portal.", parents: [...TALENT, "a11y.bar"], controls: ["Accessibility bar in the People Portal"] },
  "a11y.text_size": { area: "website", description: "Larger text choice on the accessibility bar. Off: the choice is hidden and text is the standard size.", parents: ["a11y.bar"], settingsHref: WAVE_11.a11y, controls: ["Text size on the accessibility bar"] },
  "a11y.high_contrast": { area: "website", description: "High contrast choice on the accessibility bar. Off: the choice is hidden and colours are standard.", parents: ["a11y.bar"], controls: ["High contrast on the accessibility bar"] },
  "a11y.simple_reading": { area: "website", description: "Simple reading choice on the accessibility bar: no moving or decorative parts, wider line spacing, underlined links. Off: the choice is hidden.", parents: ["a11y.bar"], controls: ["Simple reading on the accessibility bar"] },
  "admin.table_tools": { area: "command_centre", description: "Table tools on the main Command Centre lists (CV submissions, candidates, requirements, jobs, leads). Off: the tables look and work exactly as before; saved choices are kept.", settingsHref: WAVE_11.tables },
  "admin.table_sticky_headers": { area: "command_centre", description: "Column headings stay in view while scrolling a long list. Off: they scroll away as before.", parents: ["admin.table_tools"], controls: ["Sticky column headings"] },
  "admin.table_columns": { area: "command_centre", description: "Each staff member chooses which columns a list shows. Off: every column shows.", parents: ["admin.table_tools"], controls: ["Columns menu on the main lists"] },
  "admin.table_density": { area: "command_centre", description: "Comfortable or compact rows per staff member. Off: the standard row height.", parents: ["admin.table_tools"], settingsHref: WAVE_11.tables, controls: ["Row density menu on the main lists"] },
  "admin.table_saved_filters": { area: "command_centre", description: "Staff name and reuse a set of filters on a list (their own, not shared). Off: the saved filters menu is hidden; saved filters are kept.", parents: ["admin.table_tools"], settingsHref: WAVE_11.tables, controls: ["Saved filters menu on the main lists"] },
  // Wave 12
  "ops.qr_campaigns": { area: "recruitment", description: "Campaigns for each place we advertise offline (village posters, newspaper ads, ITI visits...), each with a QR code and a short link, and the visits, CVs, bookings and call-backs that came from it. Off: the page and its link are hidden; campaigns and counts are kept.", settingsHref: WAVE_12.campaigns },
  "ops.qr_campaigns_links": { area: "recruitment", description: "The short link /q/<code> of each campaign: adds one to the day's visit count (a number only) and opens the campaign's page. Off: the links show page not found.", parents: ["ops.qr_campaigns"] },
  "ops.qr_campaigns_results": { area: "recruitment", description: "Remembers the campaign code in a cookie for the set days so a CV, booking or call-back sent afterwards counts for the campaign. Off: no cookie and nothing counted; earlier counts are kept.", parents: ["ops.qr_campaigns"], settingsHref: WAVE_12.campaigns },
  "ops.qr_campaigns_poster": { area: "recruitment", description: "A printable A4 poster and sticker sheet with the campaign's QR code, short link and the no-fee line. Off: the print button is hidden.", parents: ["ops.qr_campaigns"], settingsHref: WAVE_12.campaigns, controls: ["Print QR poster on a campaign"] },
  "site.offline_tools": { area: "website", description: "Workers save free tools on their phone and open them without internet (public pages only, never a signed-in page). Off: nothing is saved and copies already saved are removed on the next visit.", settingsHref: WAVE_12.app, controls: ["Save for offline card on Worker tools"] },
  "site.offline_practice_tests": { area: "website", description: "Practice tests in the offline copies. Off: they are not saved.", parents: ["site.offline_tools", "site.practice_tests"] },
  "site.offline_prep_guide": { area: "website", description: "The interview and trade test guide in the offline copies. Off: it is not saved.", parents: ["site.offline_tools", "site.prep_guide"] },
  "site.offline_phrasebooks": { area: "website", description: "The Arabic phrasebook and English for work in the offline copies (each also follows its own switch). Off: they are not saved.", parents: ["site.offline_tools"] },
  "site.app_page": { area: "website", description: "A page that shows workers how to put the website on their phone's home screen (Android and iPhone) and what works without internet. Off: the page and its links are hidden." },
  "site.app_shortcuts": { area: "website", description: "The installed app gets shortcuts (Jobs, Send CV, Worker tools), an icon that fits every phone and the short name from settings. Off: the previous app manifest.", settingsHref: WAVE_12.app, controls: ["App shortcuts and icon"] },
  "talent.install_app": { area: "talent", description: "An Install app button in the People Portal. Off: the button is hidden.", parents: [...TALENT, "site.install_app"], controls: ["Install app button in the People Portal"] },
  "admin.print_centre": { area: "command_centre", description: "One page to find and print badges, packs, score sheets, attendance sheets, certificates, posters and reports, with filters. Each paper still follows its own switch and permission. Off: the page and its link are hidden.", settingsHref: WAVE_12.print },
  "print.day_papers": { area: "command_centre", description: "Interview and trade test day papers in the print centre (booking lists, day badges, candidate packs, score sheets). Off: the section is hidden.", parents: ["admin.print_centre"], controls: ["Day papers in the print centre"] },
  "print.training_papers": { area: "command_centre", description: "Attendance sheets and certificates of attendance per training batch in the print centre. Off: the section is hidden.", parents: ["admin.print_centre"], controls: ["Training papers in the print centre"] },
  "print.posters": { area: "command_centre", description: "Requirement posters, the token queue poster, the Google review poster and QR campaign posters in the print centre. Off: the section is hidden.", parents: ["admin.print_centre"], controls: ["Posters in the print centre"] },
  "print.letters": { area: "command_centre", description: "Bulk print of issued certificates and letters in the print centre. Off: the section is hidden.", parents: ["admin.print_centre"], controls: ["Certificates and letters in the print centre"] },
  "print.reports": { area: "command_centre", description: "The weekly owner report PDF in the print centre. Off: the section is hidden.", parents: ["admin.print_centre"], controls: ["Reports in the print centre"] },
  "ops.campus_drive_results": { area: "training", description: "Staff share a drive's results with the institution: the students who agreed, with attended, selected or not selected. Off: the institution sees the sign-up count only; results are kept.", parents: ["ops.campus_drives"] },
  "ops.campus_drives": { area: "training", description: "Institutions request campus drives; staff schedule them, share a sign-up link with students and share the results with the institution. Off: the page, the requests and the sign-up links are hidden; drives and sign-ups are kept.", settingsHref: WAVE_12.drives },
  "institution.drive_requests": { area: "institution", description: "Institutions ask the office for a campus drive and follow the answer. Off: the page and its menu link are hidden.", parents: [...INSTITUTION, "institution.placements", "ops.campus_drives"], settingsHref: WAVE_12.drives },
  "site.campus_drive_signup": { area: "private_links", description: "Students sign up for a campus drive from a link without an account (18 or older only). Off: the links show page not found.", parents: ["ops.campus_drives"] },
  "ops.campus_drive_alerts": { area: "notifications", description: "Staff get an in-app alert when an institution requests a campus drive. Off: no alert; requests still arrive.", parents: ["ops.campus_drives"] },
  "partner.new_look": { area: "partner", description: "Cleaner Partner Portal home, requirement and submission pages with a stage strip for each candidate. Off: the previous pages.", parents: PARTNER, controls: ["Partner Portal look"] },
  "partner.submission_tracker": { area: "partner", description: "A tracker with each submitted candidate's stage, from submitted to departed. Off: the page and its menu link are hidden.", parents: PARTNER, settingsHref: WAVE_12.partner },
  "partner.conduct_reminders": { area: "partner", description: "The key rules of the code of conduct on the Partner Portal home and submit pages, and a reminder to read the code again after the set days. Off: the reminders are hidden; the code itself still applies.", parents: [...PARTNER, "ops.partner_trust"], settingsHref: WAVE_12.partner, controls: ["Code of conduct reminders"] },

  // Wave 13
  "admin.global_search": { area: "command_centre", description: "One search box for CVs, candidates, employers, requirements, test dates, tasks and Command Centre pages. Each result shows only to staff who may open it. Off: the search page, its menu link and the top bar search are hidden.", settingsHref: WAVE_13.search },
  "admin.command_palette": { area: "command_centre", description: "Ctrl+K (or the search button in the top bar) opens the search from any Command Centre page, with keyboard-only use. Off: the button and the shortcut are gone; the search page still works.", parents: ["admin.global_search"], settingsHref: WAVE_13.search, controls: ["Search button and Ctrl+K in the Command Centre top bar"] },
  "search.cvs": { area: "command_centre", description: "Search finds Applicants and CVs by name, reference or phone digits (merged duplicates are left out). Off: CVs are not searched.", parents: ["admin.global_search"], settingsHref: WAVE_13.search },
  "search.candidates": { area: "command_centre", description: "Search finds People Portal candidates by name or email. Off: candidates are not searched.", parents: ["admin.global_search"], settingsHref: WAVE_13.search },
  "search.employers": { area: "command_centre", description: "Search finds employers, recruitment partners and institutions by name. Off: organisations are not searched.", parents: ["admin.global_search"], settingsHref: WAVE_13.search },
  "search.requirements": { area: "command_centre", description: "Search finds workforce requirements by reference or title. Off: requirements are not searched.", parents: ["admin.global_search"], settingsHref: WAVE_13.search },
  "search.bookings": { area: "command_centre", description: "Search finds test, training and interview dates and the bookings on them by reference, title or name. Off: bookings are not searched.", parents: ["admin.global_search"], settingsHref: WAVE_13.search },
  "search.tasks": { area: "command_centre", description: "Search finds the staff tasks the staff member can see, by title. Off: tasks are not searched.", parents: ["admin.global_search", "ops.staff_tasks"], settingsHref: WAVE_13.search },
  "search.pages": { area: "command_centre", description: "Search finds Command Centre pages from the menu the staff member can open. Off: pages are not searched.", parents: ["admin.global_search"], settingsHref: WAVE_13.search },
  "ops.duplicate_finder": { area: "recruitment", description: "Lists CVs that share a phone number, an email or a passport, to compare side by side and keep apart or merge. Off: the page and its menu link are hidden; merges already made stay.", settingsHref: WAVE_13.duplicates },
  "ops.duplicate_merge": { area: "recruitment", description: "Merge two CVs of the same person: records linked to one move to the other, the other is hidden from the lists, and the merge can be undone for the days set in Settings. Off: compare and keep apart only; merges already made stay.", parents: ["ops.duplicate_finder"], settingsHref: WAVE_13.duplicates, controls: ["Merge and Undo buttons"] },
  "ops.duplicate_cv_card": { area: "recruitment", description: "A card on each CV's page with other CVs that share its phone, email or passport, and a note when the CV was merged. Off: the card is hidden.", parents: ["ops.duplicate_finder"], controls: ["Possible duplicates card on a CV's page"] },
  "ops.duplicate_profiles": { area: "recruitment", description: "Compare the two People Portal profiles of a duplicate flag side by side before deciding. Off: the compare link is hidden; flags are still resolved on the candidate's page.", parents: ["ops.duplicate_finder"], controls: ["Compare link on duplicate flags"] },
  "admin.export_centre": { area: "command_centre", description: "One page to download the main lists as Excel or CSV with the columns you choose, and to set weekly exports. Each list keeps its own permission and masking, and every download is logged. Off: the page and its menu link are hidden; the Excel buttons on the lists work as before.", settingsHref: WAVE_13.exports },
  "exports.columns": { area: "command_centre", description: "Choose which columns a download holds. Off: every column, as before.", parents: ["admin.export_centre"], settingsHref: WAVE_13.exports, controls: ["Column choice in the export centre"] },
  "exports.csv": { area: "command_centre", description: "Download a list as a CSV file as well as Excel. Off: Excel only.", parents: ["admin.export_centre"], controls: ["CSV format in the export centre"] },
  "exports.schedules": { area: "command_centre", description: "Weekly exports: chosen staff get an email and an in-app notice with a download link on the day and hour set. The file is made when they open the link, with their own permissions. Off: no notices go out; schedules are kept.", parents: ["admin.export_centre"], settingsHref: WAVE_13.exports },
  "exports.list_cv_submissions": { area: "command_centre", description: "Applicants and CVs in the export centre. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre"] },
  "exports.list_candidates": { area: "command_centre", description: "People Portal candidates in the export centre. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre"] },
  "exports.list_applications": { area: "command_centre", description: "Pipeline applications in the export centre. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre"] },
  "exports.list_partner_submissions": { area: "command_centre", description: "Partner submissions in the export centre. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre"] },
  "exports.list_referrals": { area: "command_centre", description: "Referrals in the export centre. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre", "site.referrals"] },
  "exports.list_resume_requests": { area: "command_centre", description: "Resume requests in the export centre. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre", "services.resume_writing"] },
  "exports.list_call_backs": { area: "command_centre", description: "Call-back requests in the export centre. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre", "site.callbacks"] },
  "exports.list_requirements": { area: "command_centre", description: "Workforce requirements in the export centre. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre"] },
  "site.live_chat": { area: "website", description: "A chat button on the website: visitors write to the office in English, Hindi or Telugu and staff answer from the Website chat inbox. People only, no automatic replies. Off: no button and the inbox is hidden; earlier chats are kept until the purge.", settingsHref: WAVE_13.chat, controls: ["Chat button on the website"] },
  "site.live_chat_offline_help": { area: "website", description: "When no staff member is available, the chat offers WhatsApp and a call back. Off: the visitor can only leave a message for later.", parents: ["site.live_chat"], settingsHref: WAVE_13.chat },
  "site.live_chat_hours": { area: "website", description: "The chat takes messages only during the office hours set on Office hours; outside them it offers WhatsApp and a call back. Off: the chat follows staff availability only.", parents: ["site.live_chat", "site.office_hours"], settingsHref: WAVE_13.chat },
  "ops.live_chat_alerts": { area: "notifications", description: "Staff get an in-app alert when someone starts a chat on the website. Off: no alert; chats still arrive in the inbox.", parents: ["site.live_chat"] },
  "ops.branches": { area: "command_centre", description: "Our office locations, and the branch each staff member works at. Off: the page and its menu link are hidden, and every branch card, filter and contact page list with it; branches are kept.", settingsHref: WAVE_13.branches },
  "ops.branch_records": { area: "command_centre", description: "A branch on test and training dates, token queues and CVs, chosen on each page; a new date or queue gets the branch of the staff member who opens it. Off: the branch cards are hidden; saved branches are kept.", parents: ["ops.branches"], controls: ["Branch card on dates, token queues and CVs"] },
  "ops.branch_filters": { area: "command_centre", description: "Filter the bookings, token queue and Applicants and CVs lists by branch. Off: the filters are hidden and the lists show every branch.", parents: ["ops.branches"], controls: ["Branch filter on lists"] },
  "site.branch_contact": { area: "website", description: "The contact page lists our active branches marked for it, with address, phone, WhatsApp and map link. Off: the contact page is as before.", parents: ["ops.branches"], settingsHref: WAVE_13.branches, controls: ["Branches on the contact page"] },
  "reports.branch_summary": { area: "command_centre", description: "Counts per branch for a period: dates held, seats booked and attended, tokens served and CVs. Counts only, never names. Off: the page and its link are hidden.", parents: ["ops.branches"], settingsHref: WAVE_13.branches },
  // Wave 14
  "commercial.quotes": { area: "commercial", description: "Staff write quotes for a requirement: a fee per worker for each trade (or a fixed amount) in one currency, validity, payment terms, advance, replacement period and terms. Workers are never charged. Off: the Quotes page, the requirement card and the links are hidden; quotes are kept.", settingsHref: WAVE_14.quotes },
  "commercial.quote_links": { area: "private_links", description: "The employer opens the quote on a private link and accepts it with their name and email, confirmed by a code sent to that email, or declines it with a reason. Off: the links show page not found; staff can still record an answer.", parents: ["commercial.quotes"], settingsHref: WAVE_14.quotes },
  "commercial.quote_agreements": { area: "commercial", description: "From an accepted quote, staff make the service agreement: an employer contract with the quote's fees, payment terms, replacement period and the name of the person who accepted. Off: the button is hidden; contracts are made by hand as before.", parents: ["commercial.quotes"], controls: ["Make service agreement button on accepted quotes"] },
  "commercial.quote_invoices": { area: "commercial", description: "From an accepted quote with an advance, staff make the advance invoice as a draft in the invoice editor; it is issued as before. Off: the button is hidden.", parents: ["commercial.quotes"], controls: ["Make advance invoice button on accepted quotes"] },
  "commercial.quote_alerts": { area: "notifications", description: "Staff with commercial access get an in-app and email alert when an employer accepts or declines a quote. Off: no alert; the answer still shows on the quote.", parents: ["commercial.quotes"] },
  "employer.quotes": { area: "employer", description: "Employer and agency members with billing access read the office's quotes and accept or decline them while signed in. Off: the page and its menu link are hidden; the private links follow their own switch.", parents: [...EMPLOYER, "commercial.quotes"] },
  "ops.compliance": { area: "command_centre", description: "The company's own compliance dates (registration renewal, GST, trade licence, insurance, bank guarantee and others) with the date, reference, official link and person in charge the owner sets. The system never states a legal due date itself. Off: the page and its menu link are hidden; dates are kept.", settingsHref: WAVE_14.compliance },
  "ops.compliance_reminders": { area: "notifications", description: "A daily digest of compliance dates coming up within their reminder days, and of overdue ones, to the person in charge and settings staff. Off: no reminders; the dates stay on the page.", parents: ["ops.compliance"], settingsHref: WAVE_14.compliance },
  "ops.compliance_calendar_dates": { area: "command_centre", description: "Compliance dates show on the office calendar for staff who may open the compliance page. Off: they are left out of the calendar.", parents: ["ops.compliance", "ops.office_calendar"] },
  "ops.emigrate_permissions": { area: "recruitment", description: "For each requirement, the eMigrate demand and permission as recorded: reference, permission number, validity, approved workers and the workers cleared so far. Off: the requirement card, the list and its menu link are hidden; records are kept.", settingsHref: WAVE_14.compliance },
  "ops.emigrate_reminders": { area: "notifications", description: "A daily digest of eMigrate permissions whose validity ends within the days set in Settings. Off: no digest.", parents: ["ops.emigrate_permissions"], settingsHref: WAVE_14.compliance },
  "ops.worker_welfare": { area: "recruitment", description: "The insurance policy of each worker going abroad (PBBY for ECR passport holders, or another policy) as written on the policy, and PDOT attendance for website CVs, on the CV and mobilisation pages and one list. Off: the cards and the list are hidden; records are kept.", settingsHref: WAVE_14.welfare, controls: ["Insurance and PDOT card on CV and mobilisation pages"] },
  "ops.welfare_reminders": { area: "notifications", description: "A daily digest of worker insurance policies that end within the days set in Settings. Off: no digest.", parents: ["ops.worker_welfare"], settingsHref: WAVE_14.welfare },
  "talent.welfare_card": { area: "talent", description: "Workers see their own insurer, helpline and policy dates, their PDOT date and the official help links on their travel page. Off: the card is hidden.", parents: [...TALENT, "ops.worker_welfare"], controls: ["People Portal travel page: insurance and PDOT card"] },
  "ops.emergencies": { area: "recruitment", description: "Case files for workers abroad in hospital, in a legal problem, missing, or who died, with a checklist per kind, the official contacts (Indian embassy, MADAD, the insurer's helpline) and a timeline. Staff with candidates access only; reads are logged. Off: the page and its menu link are hidden; cases are kept.", settingsHref: WAVE_14.welfare },
  "ops.emergency_from_help": { area: "recruitment", description: "A button on a help request opens an emergency case with the worker's details. Off: the button is hidden.", parents: ["ops.emergencies", "ops.help_requests"], controls: ["Open emergency case button on help requests"] },
  "ops.emergency_alerts": { area: "notifications", description: "Staff with candidates access get an in-app and email alert when an emergency case is opened, and a reminder when a case has no update for the hours set in Settings. Off: no alerts.", parents: ["ops.emergencies"], settingsHref: WAVE_14.welfare },
  "ops.online_interviews": { area: "recruitment", description: "An interview day can be online: staff paste the employer's video link, set the employer's time zone and give each person a time, shown in both time zones; attendance and scores stay where they are. Off: the card and the list are hidden; saved details are kept.", settingsHref: WAVE_14.online, controls: ["Online interview card on interview days"] },
  "ops.online_interview_reminders": { area: "notifications", description: "Staff get an in-app reminder before an online interview day starts, and the employer gets one email with the link and the times in their time zone. Off: no reminders.", parents: ["ops.online_interviews"], settingsHref: WAVE_14.online },
  "ops.online_interview_whatsapp": { area: "recruitment", description: "A WhatsApp reminder button for each person with their time in India and, when they join on their own phone, the link (in English, Hindi or Telugu). Off: the buttons are hidden.", parents: ["ops.online_interviews"], controls: ["WhatsApp reminder buttons on online interviews"] },
  "site.online_interview_pass": { area: "private_links", description: "The worker's entry pass for an online interview day shows their time and, when they join on their own phone, the link. Off: the pass is as before.", parents: ["site.bookings", "ops.online_interviews"], controls: ["Online interview details on the entry pass"] },
  "ops.online_interview_sheet": { area: "private_links", description: "The employer's score sheet link shows the video link and each person's time in the employer's time zone. Off: the score sheet is as before.", parents: ["ops.online_interviews", "ops.interview_scores"], controls: ["Video link and times on the score sheet"] },
  "commercial.accounts_export": { area: "commercial", description: "One month of invoices, payments and expenses for the accountant as an Excel file, with totals per currency (never added across currencies) and tax exactly as recorded. Off: the page and its menu link are hidden.", settingsHref: WAVE_14.accounts },
  "accounts.invoices": { area: "commercial", description: "Invoices and credit notes issued in the month, with buyer, tax treatment and the tax amounts recorded on each. Off: left out of the file.", parents: ["commercial.accounts_export"] },
  "accounts.payments": { area: "commercial", description: "Payments received in the month: invoice payments and confirmed UPI payments. Off: left out of the file.", parents: ["commercial.accounts_export"] },
  "accounts.expenses": { area: "commercial", description: "Expenses paid in the month: the office expense book and the costs recorded on requirements, each only while its own switch is on. Off: left out of the file.", parents: ["commercial.accounts_export"] },
  "accounts.tally_csv": { area: "commercial", description: "A CSV with one voucher row per entry (date, voucher type, number, party, ledger, amount, currency, narration) using the ledger names set in Settings, for import into Tally. Off: Excel only.", parents: ["commercial.accounts_export"], settingsHref: WAVE_14.accounts },
  // Wave 15
  "site.cv_maker": { area: "website", description: "Workers fill a short form (post applied for, personal details, experience abroad and in India) in English, Hindi or Telugu and download a printable PDF CV in the office layout. Free; nothing is stored unless they send it. The paid resume service stays as it is. Off: the page, its tools card and its sitemap entry are hidden.", settingsHref: WAVE_15.cvMaker, controls: ["CV maker card on Worker tools"] },
  "site.cv_maker_send": { area: "website", description: "After making the CV the worker can tick consent and send it to the office: it arrives in Applicants and CVs with the PDF attached, like the Send your CV form. Off: download only.", parents: ["site.cv_maker", "site.quick_apply"], controls: ["Send to the office button on the CV maker"] },
  "talent.cv_maker": { area: "talent", description: "In the People Portal the CV maker starts filled in from the worker's profile; they can change anything before downloading. Off: the page and its menu link are hidden.", parents: TALENT, settingsHref: WAVE_15.cvMaker },
  "talent.cv_maker_profile_save": { area: "talent", description: "The worker can make the new PDF their profile CV, replacing the uploaded one after they confirm (employers' access to the old file ends). Off: download only.", parents: ["talent.cv_maker"], controls: ["Use as my profile CV button"] },
  "cv_maker.photo": { area: "website", description: "An optional passport-size photo on the CV, used only to make the PDF (kept only when the CV is sent or saved to the profile). Off: no photo box and no photo on the CV.", controls: ["Photo box on the CV maker"] },
  "assessments.test_records": { area: "training", description: "On each assessment staff record the test piece: coupon number, base material, thickness, pipe diameter, filler, inspector and date, each check (visual, bend, radiography and others) with its result and report number, and photos. Staff only. Off: the card is hidden; records are kept.", settingsHref: WAVE_15.testRecords, controls: ["Test record card on assessment pages"] },
  "assessments.test_record_print": { area: "training", description: "The trade test certificate gets a second page with the test record, saying it is a Venkat Sai test result and not an outside certification. Off: the certificate is printed as before.", parents: ["assessments.test_records", "documents.trade_test_certificates"], settingsHref: WAVE_15.testRecords },
  "assessments.test_record_photo_print": { area: "training", description: "The one coupon photo staff chose is printed on the test record page. Off: no photo is printed.", parents: ["assessments.test_record_print"] },
  "site.test_record_check": { area: "website", description: "The public certificate check shows the test details of a trade test certificate: process, position, material, coupon number and the result of each check. Never photos, notes or scores. Off: the check page is as before.", parents: ["assessments.test_records", "site.certificate_check"] },
  "hr.attendance": { area: "command_centre", description: "Every staff member checks in and out once a day with one button (no location or photo is taken) and sees their own days; managers with the team view see who is in today and correct a day with a reason. Off: the page, its menu link and the home card are hidden; days are kept.", settingsHref: WAVE_15.attendance },
  "hr.attendance_home_card": { area: "command_centre", description: "A Check in / Check out card at the top of the Command Centre home. Off: staff use the attendance page.", parents: ["hr.attendance"], controls: ["Check in card on the Command Centre home"] },
  "hr.attendance_sheet": { area: "command_centre", description: "Managers download one month of attendance and leave for every staff member as Excel. Off: no download.", parents: ["hr.attendance"] },
  "hr.leave": { area: "command_centre", description: "Staff ask for leave (a day, half a day or a date range, with a kind and reason); managers with the team view approve or decline with a note; each person sees their totals for the year. Off: the leave tab is hidden; requests are kept.", settingsHref: WAVE_15.attendance },
  "hr.leave_calendar": { area: "command_centre", description: "Approved leave shows on the office calendar as On leave with the person's name, never the kind or reason (calendar links say Staff leave only). Off: left out of the calendar.", parents: ["hr.leave", "ops.office_calendar"] },
  "hr.leave_alerts": { area: "notifications", description: "Managers with the team view get an in-app and email notice of a new leave request; the staff member gets the decision. Off: no notices; requests still show on the page.", parents: ["hr.leave"] },
  "admin.import_centre": { area: "command_centre", description: "Import Excel files of employers and contacts, or requirements: download the template, check a preview with every problem listed by row and possible duplicates marked, then import the rows you keep. The CV import stays on Applicants and CVs. Off: the page and its menu link are hidden; imported records stay.", settingsHref: WAVE_15.imports },
  "imports.leads": { area: "command_centre", description: "Each row (company, contact person, phone, email, country) becomes a lead in Leads and enquiries with source Import, checked against existing leads and employers by phone, email and company name. Off: this kind of import is hidden.", parents: ["admin.import_centre"] },
  "imports.requirements": { area: "command_centre", description: "Each row becomes a requirement with source Import and status Submitted for staff to review, checked against open requirements of the same company and title. Off: this kind of import is hidden.", parents: ["admin.import_centre"] },
  "imports.undo": { area: "command_centre", description: "An import can be undone within the hours set in Settings; records changed since the import are kept. Off: no Undo button.", parents: ["admin.import_centre"], settingsHref: WAVE_15.imports, controls: ["Undo button on import history"] },
  // Final admin control sweep of the Command Centre.
  "admin.home_how_to_use": { area: "command_centre", description: "The How to use card on the Command Centre home with a few quick steps for the viewer's role. Off: the card is hidden; the full guide stays under How to use.", controls: ["Command Centre home: How to use card"] },
  "ops.today_board_schedule": { area: "command_centre", description: "Today's interviews, trade tests and training with their times on the Today board (from the office calendar, or today's booking dates while the calendar is off). Off: the block is hidden.", parents: ["ops.today_board"], controls: ["Today board: today's interviews, tests and training"] },
  "ops.today_board_documents": { area: "command_centre", description: "Document request uploads and candidate documents waiting for approval on the Today board. Off: the block is hidden; the lists stay on their own pages.", parents: ["ops.today_board"], controls: ["Today board: documents to review"] },
  "ops.document_packs": { area: "recruitment", description: "Download a person's CV pack or visa pack as one PDF from Applicants and CVs and from Candidates. Off: the download buttons are hidden and the downloads answer page not found.", controls: ["Download CV pack and Download visa pack buttons"] },
  // Final admin control sweep of the public website.
  "site.language_picker": { area: "website", description: "The globe button in the website header that opens the Language and region choice. Off: the button is hidden; a language already chosen stays.", controls: ["Website header: Language and region button"] },
  "site.language_first_visit": { area: "website", description: "On a visitor's first public page the Language and region choice opens once by itself (never for search engines). Off: it opens only from the globe button.", parents: ["site.language_picker"], controls: ["Language and region choice on the first visit"] },
  // Wave 16: job feed, Google Business Profile and LinkedIn posting, Telegram job alerts, care after flying, document scanner, site health.
  "site.job_feed": { area: "website", description: "One XML feed of the open published requirement posters and jobs (title, trade, country, city, description with our registration line, apply link, posted and closing dates) that free job sites such as Jooble, Careerjet, Talent.com and Adzuna can read. Expired, private and draft items are never in it. Off: the feed answers page not found.", settingsHref: WAVE_16.jobFeed },
  "job_feed.list_page": { area: "website", description: "A plain list page of the same open jobs with their links. Off: the page is hidden.", parents: ["site.job_feed"] },
  "job_feed.salary": { area: "website", description: "Salaries go into the feed only when they are published on the poster or job, always with their currency. Off: no salaries in the feed.", parents: ["site.job_feed"] },
  "job_feed.jooble": { area: "website", description: "A copy of the feed for Jooble with apply links tagged for Jooble. Off: that copy answers page not found. Jooble decides whether to accept the feed.", parents: ["site.job_feed"], controls: ["Jooble row on the Job feed page"] },
  "job_feed.careerjet": { area: "website", description: "A copy of the feed for Careerjet with apply links tagged for Careerjet. Off: that copy answers page not found. Careerjet decides whether to accept the feed.", parents: ["site.job_feed"], controls: ["Careerjet row on the Job feed page"] },
  "job_feed.talent": { area: "website", description: "A copy of the feed for Talent.com with apply links tagged for Talent.com. Off: that copy answers page not found. Talent.com decides whether to accept the feed.", parents: ["site.job_feed"], controls: ["Talent.com row on the Job feed page"] },
  "job_feed.adzuna": { area: "website", description: "A copy of the feed for Adzuna with apply links tagged for Adzuna. Off: that copy answers page not found. Adzuna decides whether to accept the feed.", parents: ["site.job_feed"], controls: ["Adzuna row on the Job feed page"] },
  "social.google_business": { area: "social", description: "Posts go to our Google Business Profile as updates with the link, through the same queue, ticks, log and retries. Needs Google's one-time API approval and the owner's login on Social accounts; until then nothing is posted. Off: the channel is not offered.", parents: SOCIAL_PARENT, settingsHref: SOCIAL.accounts },
  "social.linkedin": { area: "social", description: "Posts go to our LinkedIn Page through the same queue, ticks, log and retries. Needs LinkedIn's one-time approval of the app and the owner's login on Social accounts; until then nothing is posted. Off: the channel is not offered.", parents: SOCIAL_PARENT, settingsHref: SOCIAL.accounts },
  "telegram_alerts.bot": { area: "notifications", description: "Workers open our Telegram bot, press Start, pick trades, countries and a language and get each new matching job with its link; typing stop ends it. Nobody who has not pressed Start is ever messaged. Stays off until the bot token is set on its page. Off: the bot does not answer.", settingsHref: WAVE_16.telegram },
  "telegram_alerts.sending": { area: "notifications", description: "Sends the alerts, at most the number per worker per day set in Settings. Off: all sending is paused; the bot still answers.", parents: ["telegram_alerts.bot"], settingsHref: WAVE_16.telegram, controls: ["Pause all sending button on the Telegram job alerts page"] },
  "telegram_alerts.requirements": { area: "notifications", description: "New requirement posters are sent to matching workers. Off: posters are not sent.", parents: ["telegram_alerts.sending"] },
  "telegram_alerts.jobs": { area: "notifications", description: "New jobs on /jobs are sent to matching workers. Off: jobs are not sent.", parents: ["telegram_alerts.sending"] },
  "telegram_alerts.links": { area: "website", description: "A Get job alerts on Telegram link on the requirements page and the People Portal job alerts page, shown only while the bot is connected. Off: no links.", parents: ["telegram_alerts.bot"], controls: ["Get job alerts on Telegram link"] },
  "care.after_flying": { area: "recruitment", description: "Workers who travelled get check-ins after arrival and at month 1, 3 and 6 (reached safely, accommodation OK, salary paid on time) instead of the two classic check-ins, on the same private link with the I need help button and the official help contacts. Answers are never shown to employers. Off: the classic check-ins on the days in Settings, Recruitment.", parents: CHECKINS, settingsHref: WAVE_16.care },
  "care.arrival": { area: "recruitment", description: "The arrival check-in on the day set in Settings. Off: not made.", parents: ["care.after_flying"], settingsHref: WAVE_16.care },
  "care.month_1": { area: "recruitment", description: "The month 1 check-in on the day set in Settings. Off: not made.", parents: ["care.after_flying"], settingsHref: WAVE_16.care },
  "care.month_3": { area: "recruitment", description: "The month 3 check-in on the day set in Settings. Off: not made.", parents: ["care.after_flying"], settingsHref: WAVE_16.care },
  "care.month_6": { area: "recruitment", description: "The month 6 check-in on the day set in Settings. Off: not made.", parents: ["care.after_flying"], settingsHref: WAVE_16.care },
  "care.accommodation_question": { area: "recruitment", description: "Care check-ins also ask whether the accommodation is OK; a no shows as needs help. Off: the question is not asked.", parents: ["care.after_flying"] },
  "care.notify": { area: "notifications", description: "When a care check-in is due, the worker's own People Portal account (linked by verified phone) gets an in-app and email notice and a phone push when they allowed it. Off: staff send the link on WhatsApp as before.", parents: ["care.after_flying"] },
  "care.portal_card": { area: "talent", description: "The due care check-in shows as a card on the People Portal home, answered there. Off: no card; the private link still works.", parents: ["care.after_flying", "portal.talent"], controls: ["People Portal home: care check-in card"] },
  "care.help_task": { area: "recruitment", description: "I need help from a care check-in also makes an urgent staff task linked to the help request. Off: only the help request and its alerts.", parents: ["care.after_flying", "ops.help_requests"] },
  "files.doc_scanner": { area: "website", description: "Workers use the phone camera or a photo to crop, straighten (by moving the corners) and brighten pages and make one PDF under the upload limit, fully in the browser with no outside service and no AI. Off: no Scan button anywhere.", settingsHref: WAVE_16.scanner },
  "talent.doc_scanner": { area: "talent", description: "The Scan button next to document uploads in the People Portal (travel documents and profile papers). Off: no Scan button there.", parents: ["files.doc_scanner", "portal.talent"], controls: ["Scan pages button on People Portal document uploads"] },
  "site.doc_scanner": { area: "private_links", description: "The Scan button on the private document upload links and the Send your CV documents page. Off: no Scan button there.", parents: ["files.doc_scanner"], controls: ["Scan pages button on private upload links"] },
  "system.health_route": { area: "command_centre", description: "The public health check /api/v1/health (status, version and whether the database answers; no secrets) used by the GitHub site health watch and uptime monitors. Off: it answers page not found, so switch the watch off too.", settingsHref: WAVE_16.health },
  "system.health_card": { area: "command_centre", description: "A card on System that explains the free GitHub check every 15 minutes (home page, a jobs page and the health check; GitHub emails the repository owner when a run fails) and links to its run history. Off: the card is hidden.", settingsHref: WAVE_16.health, controls: ["System: Site health watch card"] },
  // Wave 17: the rest of the public text, trade icons everywhere, export centre for every list, the last switches, privacy and office tidy.
  "site.text_overrides_landing": { area: "website", description: "Staff edit the body of the For employers, For partners, For agencies and For institutions pages (section headings, cards, steps, who can join, buttons) in English, Hindi and Telugu, with drafts, preview, revert and history. Off: those pages show the original text.", parents: ["site.text_overrides"], settingsHref: WAVE_B.text },
  "site.text_overrides_help_pages": { area: "website", description: "Staff edit the headings and intros on the Contact and FAQs pages in English, Hindi and Telugu. The questions and answers stay in Content. Off: the original headings show.", parents: ["site.text_overrides"], settingsHref: WAVE_B.text },
  "site.trade_icons_cards": { area: "website", description: "Our own trade icon next to the trades on requirement poster cards and on job cards (public website and People Portal). Off: the previous cards.", parents: ["site.trade_icons"], controls: ["Trade icons on poster and job cards"] },
  "site.trade_icons_english": { area: "website", description: "The trade icon beside each trade word group on English for work. Off: no icons, as before.", parents: ["site.trade_icons", "site.work_english"], controls: ["Trade icons on English for work"] },
  "site.tool_icons": { area: "website", description: "Our own drawn tool icons, matching the trade icons, on the worker tools page cards. Off: the previous general icons.", parents: ["site.worker_tools"], controls: ["Tool icons on the worker tools page"] },
  "partner.trade_icons": { area: "partner", description: "The trade icon on each requirement card in the Partner Portal new look. Off: the previous cards.", parents: ["site.trade_icons", "partner.new_look"], controls: ["Partner Portal: trade icons on requirement cards"] },
  "exports.list_bookings": { area: "command_centre", description: "Test and training bookings in the export centre (seat, date, status, attendance; phone numbers masked without contact permission). Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre"] },
  "exports.list_pipeline": { area: "command_centre", description: "Requirement pipeline boards in the export centre (each person on a requirement's board and their column). Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre", "ops.requirement_pipeline"] },
  "exports.list_training_batches": { area: "command_centre", description: "Training batch enrolments in the export centre. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre", "admin.training"] },
  "exports.list_audit_log": { area: "command_centre", description: "The audit trail, security events and data-access log in the export centre, with the log page's filters. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre"] },
  "exports.list_office_expenses": { area: "command_centre", description: "The office expense book in the export centre, for the owner only (as the book itself); each amount with its currency. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre", "commercial.office_expenses", "commercial.office_expenses_export"] },
  "exports.list_form_entries": { area: "command_centre", description: "Answers to extra questions on the public forms in the export centre (each form keeps its own permission). Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre", "forms.custom_fields", "forms.custom_fields_export"] },
  "exports.list_taxonomies": { area: "command_centre", description: "The reference lists in Settings (countries, trades, skills, languages and the rest) in the export centre. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre"] },
  "exports.list_analytics": { area: "command_centre", description: "Website analytics (events, daily figures and sessions, pseudonymous) in the export centre. Off: the list is not offered there and its weekly exports pause.", parents: ["admin.export_centre", "analytics.first_party"] },
  "admin.training": { area: "command_centre", description: "The Training area of the Command Centre: courses, batches, attendance, tests, institutions and certificates. Off: its menu items are hidden, its pages say the area is switched off and changes are refused; nothing is deleted.", controls: ["Command Centre: Training area"] },
  "admin.assessments": { area: "command_centre", description: "The Assessment centre of the Command Centre. Off: its menu item is hidden, its pages say the area is switched off and changes are refused; nothing is deleted.", controls: ["Command Centre: Assessment centre"] },
  "admin.interviews": { area: "command_centre", description: "The Interviews area of the Command Centre. Off: its menu item is hidden, its pages say the area is switched off and changes there are refused; nothing is deleted.", controls: ["Command Centre: Interviews"] },
  "admin.mobilisation": { area: "command_centre", description: "The Mobilisation area of the Command Centre. Off: its menu item is hidden, its pages say the area is switched off and changes are refused; nothing is deleted.", controls: ["Command Centre: Mobilisation"] },
  "admin.partners": { area: "command_centre", description: "Partner assignments in the Command Centre (assignments, submissions, agreements, performance and trust). Off: its menu item is hidden, its pages say the area is switched off and changes are refused; nothing is deleted.", controls: ["Command Centre: Partner assignments"] },
  "admin.help": { area: "command_centre", description: "The How to use guide of the Command Centre. Off: its menu item is hidden and the page says it is switched off.", controls: ["Command Centre: How to use guide"] },
  "admin.google_reviews": { area: "command_centre", description: "The Google reviews page (review link, WhatsApp message and printable QR poster). Off: its button is hidden, the page says it is switched off and the link cannot be changed; the saved link is kept.", controls: ["Worker reviews: Google reviews button"] },
  "talent.find_jobs": { area: "talent", description: "Find jobs in the People Portal and its job pages. Off: the menu item is hidden and the pages say it is switched off; saved jobs and applications are kept.", parents: TALENT },
  "talent.apply": { area: "talent", description: "Applying for jobs from the People Portal. Off: no Apply buttons, the apply page says it is switched off and new applications are refused; applications already sent are kept.", parents: TALENT, controls: ["Apply buttons on job pages"] },
  "employer.billing": { area: "employer", description: "Billing for companies and travel agencies. Off: the page and links are hidden and the page says it is switched off; invoices are kept.", parents: EMPLOYER },
  "partner.billing": { area: "partner", description: "Billing for recruitment partners. Off: the page and links are hidden and the page says it is switched off; invoices are kept.", parents: PARTNER },
  "institution.billing": { area: "institution", description: "Billing for institutions. Off: the page and links are hidden and the page says it is switched off; invoices are kept.", parents: INSTITUTION },
  "privacy.download_more": { area: "talent", description: "The worker's own data download also holds their document requests, interview scores, call-back requests and travel steps. The staff download for a data request always holds them (a legal duty). Off: the self-service download as before.", parents: ["privacy.self_service"] },
  "ops.calendar_holidays": { area: "command_centre", description: "Office closed days and special hours set in Office hours show on the office calendar for every staff member. Off: left out of the calendar.", parents: ["ops.office_calendar", "site.office_hours"] },
  "privacy.data_map": { area: "command_centre", description: "A page under Privacy requests that lists what each feature keeps and for how long, read from the retention settings in the code and Settings. Off: the page and its menu link are hidden.", controls: ["Privacy requests: Data map link"] },
};

/** Pages that never sit behind a switch (core, legal and identity). */
export const ALWAYS_ON: readonly { label: string; href: string }[] = [
  { label: "Home page", href: "/" },
  { label: "About", href: "/about" },
  { label: "Contact details", href: "/contact" },
  { label: "We never charge candidates", href: "/safe-recruitment" },
  { label: "Privacy policy", href: "/legal/privacy-policy" },
  { label: "Terms", href: "/legal/terms" },
  { label: "Cookie policy", href: "/legal/cookie-policy" },
  { label: "Data rights", href: "/legal/data-rights" },
  { label: "Cookie preferences", href: "/cookie-preferences" },
  { label: "Grievances", href: "/grievance" },
  { label: "Sign in, sign up and password reset", href: "/sign-in" },
  { label: "Account security and privacy requests", href: "/account/privacy" },
];

/** Name without the bracketed detail, for short references ("Needs People Portal"). */
export function featureShortName(key: FeatureKey): string {
  const name: string = FEATURES[key].name;
  const cut = name.indexOf(" (");
  return cut > 0 ? name.slice(0, cut) : name;
}

export function featureParents(key: FeatureKey): readonly FeatureKey[] {
  return FEATURE_META[key].parents ?? [];
}

let childIndex: Map<FeatureKey, FeatureKey[]> | null = null;

/** Switches that list `key` as a direct parent. */
export function featureChildren(key: FeatureKey): FeatureKey[] {
  if (!childIndex) {
    const index = new Map<FeatureKey, FeatureKey[]>();
    for (const child of Object.keys(FEATURE_META) as FeatureKey[]) {
      for (const parent of featureParents(child)) index.set(parent, [...(index.get(parent) ?? []), child]);
    }
    childIndex = index;
  }
  return childIndex.get(key) ?? [];
}

/** Every switch that stops working while `key` is off (children, their children, ...). */
export function featureDescendants(key: FeatureKey): FeatureKey[] {
  const out = new Set<FeatureKey>();
  const stack = [...featureChildren(key)];
  while (stack.length) {
    const next = stack.pop()!;
    if (next === key || out.has(next)) continue;
    out.add(next);
    stack.push(...featureChildren(next));
  }
  return [...out];
}

export function featuresInArea(area: FeatureAreaId): FeatureKey[] {
  return (Object.keys(FEATURE_META) as FeatureKey[]).filter((k) => FEATURE_META[k].area === area);
}
