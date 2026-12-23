/**
 * Portal navigation (client-safe) — also the ROUTE CONTRACT for each portal:
 * every href listed here must exist. Items are filtered by permission in the portal shell.
 * Every portal keeps a "How to use" item (no permission) pointing at its guide, PORTAL_HELP_HREF in
 * src/components/layout/portal-help.ts (portal-guides.test.ts checks it).
 */
import {
  Activity,
  Ambulance,
  Award,
  BadgeCheck,
  BarChart3,
  Bell,
  Bookmark,
  BookOpen,
  Briefcase,
  Building2,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  ClipboardCheck,
  CircleHelp,
  Clapperboard,
  ClipboardList,
  CodeXml,
  Combine,
  Coins,
  CreditCard,
  DatabaseBackup,
  FileBarChart,
  FileCheck2,
  FileDown,
  FilePen,
  FileSpreadsheet,
  FileText,
  FileUp,
  FileUser,
  FolderKanban,
  Gauge,
  Gift,
  GraduationCap,
  Handshake,
  HardHat,
  HeartHandshake,
  HeartPulse,
  Headset,
  Image as ImageIcon,
  Inbox,
  KanbanSquare,
  Landmark,
  Languages,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  ListOrdered,
  ListTodo,
  Mail,
  MapPinned,
  Megaphone,
  MessageCircle,
  MessageCircleQuestionMark,
  MessageSquare,
  MessageSquareQuote,
  MessagesSquare,
  MousePointerClick,
  Newspaper,
  PhoneCall,
  Plane,
  PlaneLanding,
  Printer,
  QrCode,
  Receipt,
  Rss,
  School,
  ScrollText,
  Search,
  Send,
  Settings,
  Share2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Sparkles,
  Stamp,
  Star,
  Stethoscope,
  Target,
  UserCircle,
  UserCheck,
  UserCog,
  Users,
  Video,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { FeatureKey } from "./features";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  /** Permission required to see the item (platform or organisation permission key). */
  permission?: string;
  /** Feature switch (Settings, Modules): the item is hidden from portal menus while it is off. */
  feature?: FeatureKey;
  /** i18n key (People Portal only), namespace "common". */
  i18nKey?: string;
  /** Match nested routes as active (default true). */
  matchNested?: boolean;
};

export type NavSection = { title?: string; items: NavItem[] };

/**
 * "employer" is the Company Portal (direct companies / HR); "agency" is the Travel Agency Portal. Both are the
 * employer workspace (same services and employer.* permissions); /agency is served by the /employer routes.
 */
export type PortalKey = "talent" | "employer" | "agency" | "recruiter" | "institution" | "admin";

export const PORTAL_LABEL: Record<PortalKey, string> = {
  talent: "People Portal",
  employer: "Company Portal",
  agency: "Travel Agency Portal",
  recruiter: "Partner Portal",
  institution: "Institution Portal",
  admin: "Command Centre",
};

export const PORTAL_HOME: Record<PortalKey, string> = {
  talent: "/talent",
  employer: "/employer",
  agency: "/agency",
  recruiter: "/recruiter",
  institution: "/institution",
  admin: "/admin",
};

export const NAVIGATION: Record<PortalKey, NavSection[]> = {
  talent: [
    {
      items: [
        { title: "Dashboard", href: "/talent", icon: LayoutDashboard, i18nKey: "nav.dashboard", matchNested: false },
        { title: "My profile", href: "/talent/profile", icon: UserCircle, i18nKey: "nav.profile" },
      ],
    },
    {
      title: "Jobs",
      items: [
        { title: "Find jobs", href: "/talent/jobs", icon: Search, i18nKey: "nav.jobs", feature: "talent.find_jobs" },
        { title: "Saved jobs", href: "/talent/saved", icon: Bookmark, i18nKey: "nav.saved", feature: "talent.saved_jobs" },
        { title: "Job alerts", href: "/talent/alerts", icon: Bell, i18nKey: "nav.alerts", feature: "talent.job_alerts" },
        { title: "Applications", href: "/talent/applications", icon: ClipboardList, i18nKey: "nav.applications" },
        { title: "Interviews", href: "/talent/interviews", icon: CalendarClock, i18nKey: "nav.interviews", feature: "talent.interviews" },
        { title: "Refer a friend", href: "/talent/refer", icon: Gift, i18nKey: "nav.referFriend", feature: "talent.refer_friend" },
        { title: "My story", href: "/talent/story", icon: MessageSquareQuote, i18nKey: "nav.myStory", feature: "site.worker_stories" },
      ],
    },
    {
      title: "Skills & growth",
      items: [
        { title: "Training", href: "/talent/training", icon: GraduationCap, i18nKey: "nav.training", feature: "talent.training" },
        { title: "Assessments", href: "/talent/assessments", icon: ClipboardCheck, i18nKey: "nav.assessments", feature: "talent.assessments" },
        { title: "Certificates", href: "/talent/certificates", icon: Award, i18nKey: "nav.certificates", feature: "talent.certificates" },
        { title: "Skill videos", href: "/talent/skill-videos", icon: Clapperboard, i18nKey: "nav.skillVideos", feature: "ops.skill_videos" },
        { title: "Career services", href: "/talent/career", icon: Sparkles, i18nKey: "nav.career", feature: "talent.career_services" },
        { title: "CV maker", href: "/talent/cv-maker", icon: FileText, i18nKey: "nav.cvMaker", feature: "talent.cv_maker" },
      ],
    },
    {
      title: "Account",
      items: [
        { title: "Notifications", href: "/talent/notifications", icon: Bell, i18nKey: "nav.notifications" },
        { title: "Messages", href: "/talent/messages", icon: MessageSquare, i18nKey: "nav.messages", feature: "messages.portal" },
        { title: "How to use", href: "/talent/help", icon: CircleHelp, i18nKey: "nav.help", feature: "portals.how_to_use" },
        { title: "Urgent help", href: "/talent/need-help", icon: Siren, i18nKey: "nav.urgentHelp", feature: "ops.help_requests" },
        { title: "Ask a question", href: "/talent/questions", icon: MessageCircleQuestionMark, i18nKey: "nav.askQuestion", feature: "talent.worker_questions" },
        { title: "Support", href: "/talent/support", icon: LifeBuoy, i18nKey: "nav.support" },
        { title: "Privacy & data", href: "/talent/privacy", icon: ShieldCheck, i18nKey: "nav.privacy" },
      ],
    },
  ],

  employer: [
    {
      items: [
        { title: "Dashboard", href: "/employer", icon: LayoutDashboard, permission: "employer.dashboard", matchNested: false },
        { title: "Jobs", href: "/employer/jobs", icon: Briefcase, permission: "employer.jobs.view" },
        { title: "Workforce requirements", href: "/employer/requirements", icon: HardHat, permission: "employer.requirements.manage" },
      ],
    },
    {
      title: "Talent",
      items: [
        { title: "Find candidates", href: "/employer/candidates", icon: Search, permission: "employer.candidates.search", feature: "employer.candidate_search" },
        { title: "Talent lists", href: "/employer/lists", icon: FolderKanban, permission: "employer.candidates.lists", feature: "employer.talent_lists" },
        { title: "Pipeline", href: "/employer/pipeline", icon: KanbanSquare, permission: "employer.pipeline.view", feature: "employer.pipeline" },
        { title: "Interviews", href: "/employer/interviews", icon: CalendarClock, permission: "employer.interviews.manage", feature: "employer.interviews" },
        { title: "Offers & placements", href: "/employer/offers", icon: BadgeCheck, permission: "employer.offers.manage", feature: "employer.offers" },
        { title: "Reports", href: "/employer/reports", icon: BarChart3, permission: "employer.reports.view", feature: "employer.reports" },
      ],
    },
    {
      title: "Company",
      items: [
        { title: "Company profile", href: "/employer/company", icon: Building2, permission: "employer.company.manage" },
        { title: "Team", href: "/employer/team", icon: Users, permission: "employer.team.manage" },
        { title: "Announcements", href: "/employer/announcements", icon: Megaphone, permission: "employer.company.manage", feature: "employer.announcements" },
        { title: "Billing", href: "/employer/billing", icon: CreditCard, permission: "employer.billing.view", feature: "employer.billing" },
        { title: "Quotes", href: "/employer/quotes", icon: FilePen, permission: "employer.billing.view", feature: "employer.quotes" },
        { title: "Messages", href: "/employer/messages", icon: MessageSquare, feature: "messages.portal" },
        { title: "How to use", href: "/employer/help", icon: CircleHelp, feature: "portals.how_to_use" },
        { title: "Support", href: "/employer/support", icon: LifeBuoy },
      ],
    },
  ],

  // Travel Agency Portal: the employer workspace pages under /agency, focused on requirements from abroad.
  agency: [
    {
      items: [
        { title: "Dashboard", href: "/agency", icon: LayoutDashboard, permission: "employer.dashboard", matchNested: false },
        { title: "Manpower requirements", href: "/agency/requirements", icon: HardHat, permission: "employer.requirements.manage" },
      ],
    },
    {
      title: "Candidates",
      items: [
        { title: "Candidates & pipeline", href: "/agency/pipeline", icon: KanbanSquare, permission: "employer.pipeline.view", feature: "employer.pipeline" },
        { title: "Interviews", href: "/agency/interviews", icon: CalendarClock, permission: "employer.interviews.manage", feature: "employer.interviews" },
        { title: "Deployment & mobilisation", href: "/agency/offers", icon: Plane, permission: "employer.offers.manage", feature: "employer.offers" },
      ],
    },
    {
      title: "Agency",
      items: [
        { title: "Messages", href: "/agency/messages", icon: MessageSquare, feature: "messages.portal" },
        { title: "Billing", href: "/agency/billing", icon: CreditCard, permission: "employer.billing.view", feature: "employer.billing" },
        { title: "Quotes", href: "/agency/quotes", icon: FilePen, permission: "employer.billing.view", feature: "employer.quotes" },
        { title: "Team", href: "/agency/team", icon: Users, permission: "employer.team.manage" },
        { title: "Agency profile & verification", href: "/agency/company", icon: Building2, permission: "employer.company.manage" },
        { title: "How to use", href: "/agency/help", icon: CircleHelp, feature: "portals.how_to_use" },
        { title: "Support", href: "/agency/support", icon: LifeBuoy },
      ],
    },
  ],

  recruiter: [
    {
      items: [
        { title: "Dashboard", href: "/recruiter", icon: LayoutDashboard, permission: "partner.dashboard", matchNested: false },
        { title: "Assigned requirements", href: "/recruiter/requirements", icon: ClipboardList, permission: "partner.requirements.view" },
        { title: "Submissions", href: "/recruiter/submissions", icon: Inbox, permission: "partner.submissions.view" },
        { title: "Submission tracker", href: "/recruiter/tracker", icon: ListTodo, permission: "partner.submissions.view", feature: "partner.submission_tracker" },
        { title: "My candidates", href: "/recruiter/candidates", icon: Users, permission: "partner.candidates.submit" },
        { title: "Interviews", href: "/recruiter/interviews", icon: CalendarClock, permission: "partner.submissions.view", feature: "partner.interviews" },
        { title: "Documents", href: "/recruiter/documents", icon: FileText, permission: "partner.documents.manage", feature: "partner.documents" },
        { title: "Messages", href: "/recruiter/messages", icon: MessageSquare, permission: "partner.messages", feature: "messages.portal" },
      ],
    },
    {
      title: "Agency",
      items: [
        { title: "Performance", href: "/recruiter/performance", icon: Gauge, permission: "partner.performance.view", feature: "partner.performance" },
        { title: "Settlements", href: "/recruiter/settlements", icon: Wallet, permission: "partner.settlements.view", feature: "partner.settlements" },
        { title: "Billing", href: "/recruiter/billing", icon: CreditCard, permission: "partner.billing.manage", feature: "partner.billing" },
        { title: "Agency profile", href: "/recruiter/profile", icon: Building2, permission: "partner.profile.manage" },
        { title: "Code of conduct", href: "/recruiter/conduct", icon: ShieldCheck, permission: "partner.candidates.submit", feature: "ops.partner_trust" },
        { title: "Announcements", href: "/recruiter/announcements", icon: Megaphone, permission: "partner.profile.manage", feature: "partner.announcements" },
        { title: "Team", href: "/recruiter/team", icon: Users, permission: "partner.team.manage" },
        { title: "How to use", href: "/recruiter/help", icon: CircleHelp, feature: "portals.how_to_use" },
        { title: "Support", href: "/recruiter/support", icon: LifeBuoy },
      ],
    },
  ],

  institution: [
    {
      items: [
        { title: "Dashboard", href: "/institution", icon: LayoutDashboard, permission: "institution.dashboard", matchNested: false },
        { title: "Courses", href: "/institution/courses", icon: BookOpen, permission: "institution.courses.manage" },
        { title: "Batches", href: "/institution/batches", icon: CalendarClock, permission: "institution.batches.manage" },
        { title: "Students", href: "/institution/students", icon: Users, permission: "institution.students.manage" },
        { title: "Assessments", href: "/institution/assessments", icon: ClipboardCheck, permission: "institution.assessments.manage", feature: "institution.assessments" },
        { title: "Certificates", href: "/institution/certificates", icon: Award, permission: "institution.certificates.issue", feature: "institution.certificates" },
        { title: "Placements", href: "/institution/placements", icon: Target, permission: "institution.placements.manage", feature: "institution.placements" },
        { title: "Drive requests", href: "/institution/drive-requests", icon: CalendarPlus, permission: "institution.placements.manage", feature: "institution.drive_requests" },
        { title: "Reports", href: "/institution/reports", icon: BarChart3, permission: "institution.reports.view", feature: "institution.reports" },
      ],
    },
    {
      title: "Institution",
      items: [
        { title: "Profile", href: "/institution/profile", icon: Building2, permission: "institution.profile.manage" },
        { title: "Team", href: "/institution/team", icon: Users, permission: "institution.team.manage" },
        { title: "Announcements", href: "/institution/announcements", icon: Megaphone, permission: "institution.profile.manage", feature: "institution.announcements" },
        { title: "Billing", href: "/institution/billing", icon: CreditCard, permission: "institution.billing.manage", feature: "institution.billing" },
        { title: "Messages", href: "/institution/messages", icon: MessageSquare, feature: "messages.portal" },
        { title: "How to use", href: "/institution/help", icon: CircleHelp, feature: "portals.how_to_use" },
        { title: "Support", href: "/institution/support", icon: LifeBuoy },
      ],
    },
  ],

  admin: [
    {
      items: [
        { title: "Owner overview", href: "/admin/overview", icon: BarChart3, permission: "dashboard.view", feature: "admin.owner_overview" },
        { title: "Weekly report", href: "/admin/reports/weekly", icon: FileBarChart, permission: "dashboard.view", feature: "reports.owner_weekly" },
        { title: "Staff performance", href: "/admin/reports/staff", icon: Gauge, permission: "tasks.team", feature: "reports.staff_performance" },
        { title: "Executive dashboard", href: "/admin", icon: LayoutDashboard, permission: "dashboard.view", matchNested: false },
        { title: "Approval centre", href: "/admin/approvals", icon: ListChecks, permission: "approvals.view" },
        { title: "My tasks", href: "/admin/tasks", icon: ClipboardCheck, feature: "ops.staff_tasks" },
        { title: "Phone alerts", href: "/admin/phone-alerts", icon: Bell, feature: "notifications.staff_push" },
        { title: "Office calendar", href: "/admin/calendar", icon: CalendarDays, feature: "ops.office_calendar" },
        { title: "Attendance", href: "/admin/attendance", icon: UserCheck, feature: "hr.attendance" },
        { title: "Leave", href: "/admin/leave", icon: CalendarOff, feature: "hr.leave" },
        { title: "Print centre", href: "/admin/print", icon: Printer, feature: "admin.print_centre" },
        { title: "Export centre", href: "/admin/exports", icon: FileDown, feature: "admin.export_centre" },
        { title: "Import centre", href: "/admin/imports", icon: FileUp, permission: "leads.manage", feature: "admin.import_centre" },
        { title: "Search", href: "/admin/search", icon: Search, feature: "admin.global_search" },
        { title: "Messages", href: "/admin/messages", icon: MessageSquare, feature: "messages.portal" },
        { title: "How to use", href: "/admin/help", icon: CircleHelp, feature: "admin.help" },
      ],
    },
    {
      title: "Recruitment",
      items: [
        { title: "Requirements", href: "/admin/requirements", icon: HardHat, permission: "requirements.view" },
        { title: "eMigrate permissions", href: "/admin/emigrate-permissions", icon: Stamp, permission: "requirements.view", feature: "ops.emigrate_permissions" },
        { title: "Applicants and CVs", href: "/admin/cv-submissions", icon: FileUser, permission: "candidates.view" },
        { title: "Duplicate CVs", href: "/admin/duplicates", icon: Combine, permission: "candidates.manage", feature: "ops.duplicate_finder" },
        { title: "Document requests", href: "/admin/document-requests", icon: FileCheck2, permission: "candidates.manage", feature: "ops.document_requests" },
        { title: "Referrals", href: "/admin/referrals", icon: Gift, permission: "candidates.manage", feature: "site.referrals" },
        { title: "Resume requests", href: "/admin/resume-requests", icon: FileText, permission: "candidates.manage", feature: "services.resume_writing" },
        { title: "UPI payments", href: "/admin/payments", icon: Wallet, permission: "commercial.payments", feature: "payments.upi" },
        { title: "Worker check-ins", href: "/admin/checkins", icon: HeartHandshake, permission: "candidates.manage", feature: "ops.worker_checkins" },
        { title: "Help requests", href: "/admin/help-requests", icon: Siren, permission: "candidates.manage", feature: "ops.help_requests" },
        { title: "Emergency cases", href: "/admin/emergencies", icon: Ambulance, permission: "candidates.manage", feature: "ops.emergencies" },
        { title: "Family contacts", href: "/admin/family-contacts", icon: Users, permission: "candidates.manage", feature: "ops.family_contacts" },
        { title: "Employer feedback", href: "/admin/employer-feedback", icon: Star, permission: "candidates.manage", feature: "ops.employer_feedback" },
        { title: "Employer watch list", href: "/admin/employer-watch", icon: ShieldAlert, permission: "candidates.manage", feature: "ops.employer_watch" },
        { title: "Employer scorecards", href: "/admin/employer-scorecard", icon: Gauge, permission: "candidates.manage", feature: "ops.employer_scorecard" },
        { title: "Returning workers", href: "/admin/returning-workers", icon: PlaneLanding, permission: "candidates.manage", feature: "ops.returning_workers" },
        { title: "WhatsApp messages", href: "/admin/whatsapp", icon: MessageCircle, permission: "candidates.manage", feature: "ops.whatsapp_batches" },
        { title: "Skill videos", href: "/admin/skill-videos", icon: Clapperboard, permission: "candidates.manage", feature: "ops.skill_videos" },
        { title: "Jobs", href: "/admin/jobs", icon: Briefcase, permission: "jobs.view" },
        { title: "Candidates", href: "/admin/candidates", icon: Users, permission: "candidates.view" },
        { title: "Pipeline", href: "/admin/pipeline", icon: KanbanSquare, permission: "recruitment.view" },
        { title: "Interviews", href: "/admin/interviews", icon: CalendarClock, permission: "recruitment.view", feature: "admin.interviews" },
        { title: "Assessment centre", href: "/admin/assessments", icon: ClipboardCheck, permission: "recruitment.assessments", feature: "admin.assessments" },
        { title: "Test & training bookings", href: "/admin/bookings", icon: CalendarCheck2, permission: "recruitment.assessments" },
        { title: "Online interviews", href: "/admin/online-interviews", icon: Video, permission: "recruitment.assessments", feature: "ops.online_interviews" },
        { title: "Token queue", href: "/admin/queue", icon: ListOrdered, permission: "recruitment.assessments", feature: "ops.walkin_queue" },
        { title: "Mobilisation", href: "/admin/mobilisation", icon: Plane, permission: "recruitment.mobilisation", feature: "admin.mobilisation" },
        { title: "Medical and visa", href: "/admin/medical-visa", icon: Stethoscope, permission: "recruitment.mobilisation", feature: "ops.medical_visa_tracker" },
        { title: "Insurance and PDOT", href: "/admin/welfare", icon: HeartPulse, permission: "recruitment.mobilisation", feature: "ops.worker_welfare" },
        { title: "Worker reviews", href: "/admin/reviews", icon: Star, permission: "candidates.manage", feature: "site.worker_reviews" },
      ],
    },
    {
      title: "Network",
      items: [
        { title: "Employers", href: "/admin/organizations?type=employer", icon: Building2, permission: "orgs.view", matchNested: false },
        { title: "Recruitment partners", href: "/admin/organizations?type=recruitment_partner", icon: Handshake, permission: "orgs.view", matchNested: false },
        { title: "Institutions", href: "/admin/organizations?type=institution", icon: GraduationCap, permission: "orgs.view", matchNested: false },
        { title: "Partner assignments", href: "/admin/partners", icon: Target, permission: "partners.view", feature: "admin.partners" },
        { title: "Training", href: "/admin/training", icon: BookOpen, permission: "training.view", feature: "admin.training" },
        { title: "Campus drives", href: "/admin/campus-drives", icon: School, permission: "training.view", feature: "ops.campus_drives" },
        { title: "Today's attendance", href: "/admin/training/attendance", icon: ClipboardCheck, permission: "training.view", feature: "training.batch_attendance" },
        { title: "Certificates & letters", href: "/admin/documents", icon: Award, permission: "training.certificates", feature: "documents.enabled" },
        { title: "Workshop workers", href: "/admin/documents/workers", icon: HardHat, permission: "training.certificates", feature: "documents.experience_certificates" },
        { title: "Users", href: "/admin/users", icon: UserCog, permission: "users.view" },
      ],
    },
    {
      title: "Engagement",
      items: [
        { title: "Leads & enquiries", href: "/admin/leads", icon: Mail, permission: "leads.view" },
        { title: "Call-backs", href: "/admin/call-backs", icon: PhoneCall, permission: "candidates.manage", feature: "site.callbacks" },
        { title: "Website chat", href: "/admin/chat", icon: MessagesSquare, permission: "support.view", feature: "site.live_chat" },
        { title: "Support desk", href: "/admin/support", icon: Headset, permission: "support.view" },
        { title: "Verify our staff", href: "/admin/staff-check", icon: BadgeCheck, permission: "users.view", feature: "site.staff_check" },
        { title: "Privacy requests", href: "/admin/privacy", icon: Shield, permission: "privacy.requests" },
        { title: "Data map", href: "/admin/privacy/data-map", icon: ScrollText, permission: "privacy.requests", feature: "privacy.data_map" },
      ],
    },
    {
      title: "Website",
      items: [
        { title: "Content", href: "/admin/content", icon: Newspaper, permission: "content.view" },
        { title: "Website text", href: "/admin/content/text", icon: Languages, permission: "content.view", feature: "site.text_overrides" },
        { title: "Website look", href: "/admin/content/look", icon: Sparkles, permission: "content.view", feature: "site.look_controls" },
        { title: "Requirement posters", href: "/admin/requirements/posters", icon: Megaphone, permission: "content.view", feature: "site.requirements" },
        { title: "Post everywhere", href: "/admin/social", icon: Share2, permission: "content.view", feature: "social.posting" },
        { title: "Job widget", href: "/admin/content/job-widget", icon: CodeXml, permission: "content.view", feature: "site.job_widget" },
        { title: "Job feed", href: "/admin/job-feed", icon: Rss, permission: "content.view", feature: "site.job_feed" },
        { title: "Telegram job alerts", href: "/admin/telegram-alerts", icon: Send, permission: "content.view", feature: "telegram_alerts.bot" },
        { title: "Practice test translations", href: "/admin/content/practice-tests", icon: Languages, permission: "content.view", feature: "site.practice_tests" },
        { title: "Interview guide translations", href: "/admin/content/prep-guide", icon: Languages, permission: "content.view", feature: "site.prep_guide" },
        { title: "Offer checker", href: "/admin/offer-check", icon: Coins, permission: "settings.view", feature: "site.offer_check" },
        { title: "Worker questions", href: "/admin/questions", icon: MessageCircleQuestionMark, permission: "support.view", feature: "ops.worker_questions" },
        { title: "QR campaigns", href: "/admin/campaigns", icon: QrCode, permission: "content.view", feature: "ops.qr_campaigns" },
        { title: "Media library", href: "/admin/media", icon: ImageIcon, permission: "media.manage" },
        { title: "Announcements", href: "/admin/announcements", icon: Megaphone, permission: "announcements.manage" },
        { title: "Public statistics", href: "/admin/public-metrics", icon: Activity, permission: "metrics.public_manage", feature: "site.public_metrics" },
        { title: "Analytics", href: "/admin/analytics", icon: MousePointerClick, permission: "analytics.view", feature: "analytics.first_party" },
      ],
    },
    {
      title: "Business",
      items: [
        { title: "Revenue & billing", href: "/admin/commercial", icon: Coins, permission: "commercial.view" },
        { title: "Invoices", href: "/admin/commercial/invoices", icon: Receipt, permission: "commercial.view" },
        { title: "Quotes", href: "/admin/commercial/quotes", icon: FilePen, permission: "commercial.view", feature: "commercial.quotes" },
        { title: "Worker invoices", href: "/admin/commercial/worker-invoices", icon: FileText, permission: "commercial.view", feature: "ops.worker_invoices" },
        { title: "Costs and profit", href: "/admin/commercial/profit", icon: BarChart3, permission: "commercial.view", feature: "commercial.requirement_costs" },
        { title: "Office expenses", href: "/admin/commercial/expenses", icon: Wallet, permission: "commercial.office_expenses", feature: "commercial.office_expenses" },
        { title: "Accounts export", href: "/admin/commercial/accounts-export", icon: FileSpreadsheet, permission: "commercial.reports", feature: "commercial.accounts_export" },
        { title: "Notifications", href: "/admin/notifications", icon: Bell, permission: "notifications.templates" },
      ],
    },
    {
      title: "Administration",
      items: [
        { title: "Settings", href: "/admin/settings", icon: Settings, permission: "settings.view" },
        { title: "Form fields", href: "/admin/settings/forms", icon: ClipboardList, permission: "settings.view", feature: "forms.custom_fields" },
        { title: "Office hours", href: "/admin/settings/office-hours", icon: CalendarClock, permission: "settings.view", feature: "site.office_hours" },
        { title: "Branches", href: "/admin/branches", icon: MapPinned, permission: "settings.view", feature: "ops.branches" },
        { title: "Compliance calendar", href: "/admin/compliance", icon: Landmark, permission: "settings.view", feature: "ops.compliance" },
        { title: "Letterhead and emails", href: "/admin/settings/branding", icon: FileText, permission: "settings.view", feature: "brand.look" },
        { title: "Search engines", href: "/admin/seo", icon: Search, permission: "settings.view" },
        { title: "Audit logs", href: "/admin/audit", icon: ScrollText, permission: "audit.view" },
        { title: "System", href: "/admin/system", icon: Gauge, permission: "system.jobs" },
        { title: "Scheduled tasks", href: "/admin/system/schedule", icon: CalendarClock, permission: "system.jobs", feature: "system.task_panel" },
        { title: "Backup", href: "/admin/system/backup", icon: DatabaseBackup, permission: "settings.security" },
      ],
    },
  ],
};

/** Public website header navigation (flat, seven items); labels/links can be overridden from the CMS. */
export const PUBLIC_NAV = [
  { title: "Home", href: "/" },
  { title: "Jobs", href: "/jobs" },
  { title: "Training", href: "/training" },
  { title: "Services", href: "/services" },
  { title: "Requirements", href: "/requirements" },
  { title: "About", href: "/about" },
  { title: "Contact", href: "/contact" },
] as const;
