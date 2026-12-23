/**
 * "How to use" guides for every portal (client-safe data). The dashboard <HowToUse> card shows `quickSteps`;
 * the portal help pages (/admin/help, /talent/help, /employer/help, /agency/help, /recruiter/help,
 * /institution/help) show `sections` and `faqs`. Plain, short English: the owner and staff read this on a phone.
 *
 * Rules:
 * - Every href must be a real route (portal-guides.test.ts checks them against src/app). /agency/… is served by
 *   the /employer routes through the proxy rewrite.
 * - `permission` (one key, or several meaning "any of") hides a step or section from viewers whose role cannot
 *   use it, the same way the sidebar hides menu items. Items without one show to everyone in the portal.
 * - Never put numbers, fees or promises here that the product does not enforce.
 */
import {
  Award,
  HeartHandshake,
  BadgeCheck,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Coins,
  Compass,
  CreditCard,
  FileCheck2,
  FileText,
  FileUser,
  Gauge,
  Gift,
  GraduationCap,
  HardHat,
  Headset,
  Inbox,
  KanbanSquare,
  Languages,
  ListChecks,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Newspaper,
  Plane,
  PlaneLanding,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Sparkles,
  Target,
  UserCircle,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { PORTAL_HELP_HREF } from "@/components/layout/portal-help";
import type { FeatureKey } from "@/config/features";
import type { PortalKey } from "@/config/navigation";

export type GuidePortalKey = PortalKey;

export type GuidePermission = string | readonly string[];

/**
 * A link under a section. `permission` (same rule as sections) hides the link when the section is shown for another
 * permission than the one its page needs (e.g. "Post a job" in a section shown to everyone with requirements.view).
 */
export type GuideLink = { label: string; href: string; permission?: GuidePermission };

export type GuideQuickStep = {
  title: string;
  /** One short line. */
  description: string;
  href: string;
  icon: LucideIcon;
  permission?: GuidePermission;
};

export type GuideFaq = { question: string; answer: string };

export type GuideSection = {
  /** Anchor id on the help page (lowercase, dashes). */
  id: string;
  topic: string;
  /** One sentence: what this area is for. */
  summary: string;
  icon: LucideIcon;
  /** Plain-English steps, in order. */
  steps: readonly string[];
  links: readonly GuideLink[];
  faqs?: readonly GuideFaq[];
  permission?: GuidePermission;
  /** The switch whose pages this section links to (they show "page not found" while it is off): the section hides then. */
  feature?: FeatureKey;
};

export type PortalGuide = {
  portal: GuidePortalKey;
  /** Help page heading. */
  title: string;
  /** One or two sentences under the heading. */
  intro: string;
  /** Example word for the help page search box ("invoice"). */
  searchExample: string;
  quickSteps: readonly GuideQuickStep[];
  sections: readonly GuideSection[];
  faqs: readonly GuideFaq[];
};

export { PORTAL_HELP_HREF };

// ---------------------------------------------------------------------------
// Command Centre (owner and staff)
// ---------------------------------------------------------------------------

const ADMIN: PortalGuide = {
  portal: "admin",
  title: "How to use the Command Centre",
  intro:
    "Everything the office does, in one place: requirements, applicants, approvals, companies, training and money. You only see the areas your role allows.",
  searchExample: "invoice",
  quickSteps: [
    {
      title: "Post a requirement from your phone",
      description: "Choose the poster photo, pick the country and trades, then publish.",
      href: "/admin/requirements/posters/new",
      icon: Megaphone,
      // The page needs content.edit and media.manage (content.view alone opens only the posters list).
      permission: "content.edit",
    },
    {
      title: "Call back new applicants",
      description: "Open Applicants and CVs, call or WhatsApp, then set the status.",
      href: "/admin/cv-submissions",
      icon: FileUser,
      permission: "candidates.view",
    },
    {
      title: "Clear the approval centre",
      description: "Verifications, jobs and requirements wait here for a decision.",
      href: "/admin/approvals",
      icon: ListChecks,
      permission: "approvals.view",
    },
    {
      title: "Move candidates forward",
      description: "The pipeline shows every application by stage.",
      href: "/admin/pipeline",
      icon: KanbanSquare,
      permission: "recruitment.view",
    },
    { title: "Check your tasks", description: "Your work items and reminders for today.", href: "/admin/tasks", icon: ClipboardCheck },
    {
      title: "Answer support requests",
      description: "Reply to people who asked for help, before the deadline.",
      href: "/admin/support",
      icon: Headset,
      permission: "support.view",
    },
  ],
  sections: [
    {
      id: "getting-around",
      topic: "Find your way around",
      summary: "The menu, the dashboard, notifications and your own account.",
      icon: Compass,
      steps: [
        "On a phone, tap the menu button (three lines) at the top left to open the menu. On a computer the menu is on the left.",
        "The dashboard shows today's real numbers. Tap a number to open the list behind it.",
        "The bell shows new notifications. Tap one to open it.",
        "Tap the ? button at the top any time to come back to this guide.",
        "Install the website as an app on Android: open it in Chrome, tap ⋮, then Install app.",
      ],
      links: [
        { label: "Dashboard", href: "/admin" },
        { label: "My tasks", href: "/admin/tasks" },
        { label: "Notifications", href: "/account/notifications" },
        { label: "Account security", href: "/account/security" },
      ],
    },
    {
      id: "posters",
      topic: "Requirement posters",
      summary: "Put a job requirement on the website straight from a phone.",
      icon: Megaphone,
      permission: "content.view",
      feature: "site.requirements",
      steps: [
        "Open Post requirement, or share a poster photo from Gallery or WhatsApp to the installed app.",
        "Pick the country and type the trades, one per line, with the salary after a dash (for example: Mechanical helper - 900 AED).",
        "Tap Publish now. Without publish rights the poster goes to the approval centre first.",
        "Each poster has an Applicants button: see everyone who applied, call or WhatsApp them, and download Excel.",
        "Archive a poster when the requirement is closed. It leaves the website but stays in your records.",
      ],
      links: [
        { label: "Post a requirement", href: "/admin/requirements/posters/new", permission: "content.edit" },
        { label: "All posters", href: "/admin/requirements/posters" },
      ],
      faqs: [
        {
          question: "A poster shows people's faces. Can I post it?",
          answer: "Only through the media library, where their consent is recorded. Do not use the quick poster page for it.",
        },
      ],
    },
    {
      id: "applicants",
      topic: "Applicants and CVs",
      summary: "Every CV sent from the website, a poster or a phone share lands here.",
      icon: FileUser,
      permission: "candidates.view",
      steps: [
        "Open Applicants and CVs. Newest come first; filter by status, trade, country or requirement.",
        "Tap Call or WhatsApp to reach the person. These buttons are logged.",
        "Set the status: New, Contacted, Shortlisted or Not suitable.",
        "Open a person to add staff remarks, add documents, or send them an upload link for their documents.",
        "Download the CV pack or visa pack as one PDF, or the list as Excel.",
        "Already keep CVs in Excel? Use Import from Excel to add them.",
      ],
      links: [
        { label: "Applicants and CVs", href: "/admin/cv-submissions" },
        { label: "Import CVs from Excel", href: "/admin/cv-submissions/import", permission: "candidates.manage" },
      ],
      faqs: [
        {
          question: "Why is the passport number hidden?",
          answer: "Only the last four digits show. Staff with document access can tap Show full number; who looked, and when, is recorded.",
        },
        {
          question: "A person says the form did not send twice in a row.",
          answer: "The form blocks repeated sends for a short while to stop spam. Ask them to wait and try again, or take the CV on WhatsApp.",
        },
      ],
    },
    {
      id: "requirements",
      topic: "Requirements and jobs",
      summary: "Manpower requests from companies and agencies, and the jobs that fill them.",
      icon: HardHat,
      permission: ["requirements.view", "jobs.view"],
      steps: [
        "Open Requirements to see requests from the Company and Travel Agency portals and the public form.",
        "Open one to assign an owner, add a quotation, edit the trades and counts, and write internal notes.",
        "Approve it in the approval centre, then link each trade to a job and record how many are filled.",
        "Open Jobs to review job posts from companies or publish roles that Venkat Sai manages.",
      ],
      links: [
        { label: "Requirements", href: "/admin/requirements", permission: "requirements.view" },
        { label: "Jobs", href: "/admin/jobs", permission: "jobs.view" },
        { label: "Post a job", href: "/admin/jobs/new", permission: "jobs.manage" },
      ],
    },
    {
      id: "employer-shortlists",
      topic: "Shortlist links for employers",
      summary: "Send an employer a private link with the people you chose, and see their answers.",
      icon: ListChecks,
      permission: ["requirements.view", "recruitment.manage"],
      feature: "ops.employer_shortlists",
      steps: [
        "Open a requirement and tap New shortlist in the Shortlists card.",
        "Add people from the CV matches or the CV search, and check each card the employer will read.",
        "Confirm that each person agreed to be shown to this employer. The link cannot be shared before that.",
        "Tap Share link, then Copy link or Send on WhatsApp. The employer answers Interview, Maybe or Not suitable for each person.",
        "Their answers show on the shortlist and you get an alert. Stop the link at any time; Share again makes a new one.",
      ],
      links: [{ label: "Requirements", href: "/admin/requirements", permission: "requirements.view" }],
      faqs: [
        {
          question: "When does the employer see full names and the CV pack?",
          answer: "Only when the employer's organisation is verified, or the requirement has a current demand letter or power of attorney under Employer papers. Otherwise they see initials and a profile sheet.",
        },
      ],
    },
    {
      id: "interview-scores",
      topic: "Employer interview score sheets",
      summary: "Let the employer's interviewer score each person on an interview day, then apply their decisions to the results.",
      icon: ClipboardCheck,
      permission: "recruitment.assessments",
      feature: "ops.interview_scores",
      steps: [
        "Open the interview day in Bookings and tap Set up score sheet.",
        "Pick what the employer scores from the list, add up to three of your own, and save.",
        "Tap Share link, then Copy link and send it to the interviewer on WhatsApp. Employer Portal members of the requirement's company who manage requirements can also score from their requirement page.",
        "If the panel prefers paper, print blank sheets and type them in later with Type in scores.",
        "Open the score sheets and tap Apply next to each decision you agree with. Nothing changes a result until you do.",
      ],
      links: [{ label: "Bookings", href: "/admin/bookings" }],
      faqs: [
        {
          question: "Who is on the employer's score sheet?",
          answer: "Everyone booked on their own for the day. Group bookings and people under 18 are never shown to the employer. Add each worker of a group as an individual booking at the desk.",
        },
      ],
    },
    {
      id: "pipeline",
      topic: "Candidates, pipeline and interviews",
      summary: "Follow every application from new to selected.",
      icon: KanbanSquare,
      permission: ["candidates.view", "recruitment.view"],
      steps: [
        "Candidates: search every profile. Contact details stay masked until you reveal them with a reason.",
        "Pipeline: move applications stage by stage, one at a time or several together.",
        "Share Venkat Sai managed applications with the employer from the pipeline.",
        "Interviews: schedule one for a company or for us. Reminders go out by themselves.",
      ],
      links: [
        { label: "Candidates", href: "/admin/candidates", permission: "candidates.view" },
        { label: "Pipeline", href: "/admin/pipeline", permission: ["recruitment.view", "recruitment.manage"] },
        { label: "Interviews", href: "/admin/interviews", permission: ["recruitment.view", "recruitment.manage"] },
        { label: "Schedule an interview", href: "/admin/interviews/new", permission: "recruitment.manage" },
      ],
    },
    {
      id: "tests-training-bookings",
      topic: "Trade tests, bookings and the assessment centre",
      summary: "Open test or training dates with seats, take bookings and record results.",
      icon: CalendarCheck2,
      permission: "recruitment.assessments",
      steps: [
        "Open Test & training bookings and tap New date. Add the title, trade, date, time and seats.",
        "Share the booking link on WhatsApp. People book a seat on the website without an account.",
        "Someone phoned or walked in? Open the date and tap Add a booking.",
        "On the day, print the attendance sheet and mark each person Came or Did not come.",
        "Record trade, practical and theory results in the assessment centre.",
      ],
      links: [
        { label: "Test & training bookings", href: "/admin/bookings" },
        { label: "New date", href: "/admin/bookings/new" },
        { label: "Assessment centre", href: "/admin/assessments" },
      ],
      faqs: [
        {
          question: "Can we charge for a trade test?",
          answer: "Never for a test that is part of a job application. Fees are only for training or tests people book for themselves, written with the currency.",
        },
      ],
    },
    {
      id: "day-badges",
      topic: "Day badges for interview and test days",
      summary: "Print a badge for each person booked on a date: name, photo or initials, trade, booking code, date, place and a check-in QR code.",
      icon: CalendarCheck2,
      permission: "recruitment.assessments",
      feature: "ops.day_badges",
      steps: [
        "Open the booking date and tap Print day badges (PDF): an A4 sheet with 8 badges, one for everyone still booked. Cut along the marks.",
        "Need one badge only (a late booking or a lost badge)? Tap Badge under the person's booking code.",
        "Photos appear only from the person's own People Portal profile under the booked name, and only for staff who may view candidates. Otherwise the badge shows initials.",
        "A name in Telugu or Hindi letters gets a blank line: write it by hand.",
        "At the desk, scan the QR code with the phone camera: it opens the person's check-in page. The QR holds no name or phone number and stops working two days after the date.",
        "Every print is recorded in the data access log.",
      ],
      links: [{ label: "Test & training bookings", href: "/admin/bookings" }],
    },
    {
      id: "token-queue",
      topic: "Token queue on interview and test days",
      summary: "Give each person a token number, call them to a counter or room and show the numbers on the waiting-room screen.",
      icon: CalendarCheck2,
      permission: "recruitment.assessments",
      feature: "ops.walkin_queue",
      steps: [
        "On the day, open Token queue and tap Start a queue (or Start token queue on the booking date's page). Type the counters and rooms, one per line.",
        "Give a token from a booking (the booking is marked Attended) or type a walk-in: a booking is made for them too. Scanning someone's entry pass also offers Give a token.",
        "Open the screen link on the TV and press Start display. It shows numbers and counters only, never names. New link stops an old copy at once.",
        "Want people to take a token themselves? Turn the door QR on and print the poster. Door walk-ins appear with a Make booking button.",
        "Each counter presses Call next, then Served, Did not come or Skip. Back to waiting puts the person at the end of the queue.",
        "When the last person is done, press Close the day. People still waiting are counted as not seen. First names and numbers on tokens are cleared after the days set in Settings, Recruitment.",
      ],
      links: [
        { label: "Token queue", href: "/admin/queue" },
        { label: "Start a queue", href: "/admin/queue/new" },
      ],
    },
    {
      id: "mobilisation",
      topic: "Mobilisation",
      summary: "After selection: documents, visa, medical, emigration clearance, travel and arrival.",
      icon: Plane,
      permission: "recruitment.mobilisation",
      feature: "admin.mobilisation",
      steps: [
        "Open Mobilisation and choose the selected candidate.",
        "Tick off the checklist as each document and step is done.",
        "Add visa, medical, emigration and travel details, and the coordinator's notes.",
      ],
      links: [{ label: "Mobilisation", href: "/admin/mobilisation" }],
    },
    {
      id: "medical-visa",
      topic: "Medical and visa tracker",
      summary: "For each selected worker: medical, visa, stamping, emigration clearance (eMigrate) and ticket, with warnings for steps that are stuck.",
      icon: Plane,
      permission: "recruitment.mobilisation",
      feature: "ops.medical_visa_tracker",
      steps: [
        "Open the CV of a selected worker and press Start tracking in the Medical and visa card.",
        "Save each step as it happens: medical appointment and result (fit, unfit or repeat), visa applied and approved, stamping, eMigrate clearance and the ticket. Write the medical result only, never a diagnosis.",
        "The current step is worked out for you. Unfit or a rejected visa shows as Blocked; the CV stage never changes by itself, so use the Move CV button or change the stage after talking to the employer.",
        "Open Medical and visa to see everyone between selection and travel, filtered by employer, requirement, step or stuck only. Placements are listed too and edited on their mobilisation record.",
        "The worker sees the current step and its dates in the People Portal, never your notes, the visa number, the eMigrate reference or flight details.",
      ],
      links: [
        { label: "Medical and visa", href: "/admin/medical-visa" },
        { label: "Mobilisation", href: "/admin/mobilisation" },
      ],
    },
    {
      id: "approvals",
      topic: "Approval centre",
      summary: "One inbox for everything that needs a second person to check.",
      icon: ListChecks,
      permission: "approvals.view",
      steps: [
        "Open the approval centre. Each item shows exactly what was submitted.",
        "Read it fully, then choose Approve, Request changes (with a note) or Reject (with a reason).",
        "The person who sent it is told about your decision.",
      ],
      links: [{ label: "Approval centre", href: "/admin/approvals" }],
    },
    {
      id: "organisations",
      topic: "Companies, agencies, partners and institutions",
      summary: "Every organisation on the platform, its members and its verification.",
      icon: Building2,
      permission: ["orgs.view", "partners.view"],
      steps: [
        "Open Employers, Recruitment partners or Institutions from the menu.",
        "Open an organisation to see its profile, members, documents and history.",
        "Before approving a verification, check each document. For partners, check the recruitment licence and its expiry.",
        "Assign an account manager, or suspend an organisation that breaks the rules.",
        "Partner assignments: choose which partners work on which requirement, and see their submissions.",
      ],
      links: [
        { label: "Employers", href: "/admin/organizations?type=employer", permission: "orgs.view" },
        { label: "Recruitment partners", href: "/admin/organizations?type=recruitment_partner", permission: "orgs.view" },
        { label: "Institutions", href: "/admin/organizations?type=institution", permission: "orgs.view" },
        { label: "Partner assignments", href: "/admin/partners", permission: ["partners.view", "partners.assign"] },
      ],
    },
    {
      id: "partner-trust",
      topic: "Sourcing partner trust",
      summary: "Let candidates check a partner, follow money reports and see each partner's outcomes.",
      icon: ShieldCheck,
      permission: ["partners.view", "partners.manage"],
      feature: "ops.partner_trust",
      steps: [
        "Open Partners, then Trust. Each verified partner shows its public check, code of conduct acceptances, referrals and reports.",
        "Add a partner to the public check with the phone numbers, emails and partner IDs it really uses. Only add contacts the partner agreed to publish.",
        "A candidate who says a partner asked for money creates a high-priority fraud report (urgent if money was already paid). It is linked to the partner when the candidate picks it or the number, email or ID they give is on the partner's check list; otherwise find it on the support desk. Call the candidate back on an office number before you contact the partner, and never say who reported.",
        "Hide a partner from the public check while you look into a report. Candidates then see “not found” for its contacts.",
      ],
      links: [{ label: "Partner trust", href: "/admin/partners/trust" }],
    },
    {
      id: "training",
      topic: "Training",
      summary: "Courses, batches and certificates across all institutions and our own centre.",
      icon: GraduationCap,
      permission: "training.view",
      feature: "admin.training",
      steps: [
        "Open Training to see every course, batch, enrolment and certificate.",
        "Each batch has an Excel download of its learners.",
        "Revoking a certificate marks it as revoked on the public check page and tells the holder.",
      ],
      links: [
        { label: "Training", href: "/admin/training" },
        { label: "Courses", href: "/admin/training/courses" },
        { label: "Batches", href: "/admin/training/batches" },
        { label: "Certificates", href: "/admin/training/certificates" },
      ],
    },
    {
      id: "batch-attendance",
      topic: "Training batches and attendance",
      summary: "Class days, the daily register, the final trade test for the whole batch, attendance sheets and certificates of attendance.",
      icon: ClipboardCheck,
      permission: "training.view",
      feature: "training.batch_attendance",
      steps: [
        "Open a Venkat Sai batch and fill in Trade and timetable: the trade, the class days and the class time.",
        "Each class day, open the batch's Attendance tab (or Today's attendance), mark Present, Late, Absent or On leave, and save. You can correct an earlier day by choosing its date.",
        "Add learners from the training bookings of the course or by searching names. People need their own People Portal account first.",
        "On the Trade test tab, schedule the final trade test for every trainee at once and record the results in one grid. It is a Venkat Sai assessment, not an accredited certification. Trainees never pay for a trade test linked to a job.",
        "Print the attendance sheet for a week, the whole batch or blank for marking by hand. When the batch ends, make certificates of attendance; they say they record attendance only.",
      ],
      links: [
        { label: "Today's attendance", href: "/admin/training/attendance" },
        { label: "Batches", href: "/admin/training/batches" },
      ],
    },
    {
      id: "certificates-letters",
      topic: "Certificates and letters for interns and trainees",
      summary: "Offer letters, internship certificates, LORs and course certificates, made automatically and approved by you.",
      icon: Award,
      permission: "training.certificates",
      feature: "documents.enabled",
      steps: [
        "Open Interns, create a programme (for example an online internship batch) and add the interns, one by one or by pasting many lines.",
        "Each intern gets an offer letter. When you tick interns and press Mark finished, their internship certificate and LOR are made too.",
        "Everything waits in Certificates and letters. Open one to read and edit every line, or tick many and press Approve selected.",
        "After approval, send it on WhatsApp or email from the document page, or download the PDF. People with an account also see it under Certificates.",
        "Set who signs (name, title and a signature image) once at the bottom of the Certificates and letters page.",
      ],
      links: [
        { label: "Certificates and letters", href: "/admin/documents" },
        { label: "Interns", href: "/admin/documents/internships" },
      ],
    },
    {
      id: "workers-trade-tests",
      topic: "Experience certificates and trade test cards",
      summary: "Experience certificates for workshop workers; a certificate and a wallet card for every passed trade test.",
      icon: Award,
      permission: "training.certificates",
      feature: "documents.enabled",
      steps: [
        "Open Workshop workers and add your workers (one by one, or paste many lines: name, designation, joining date, leaving date).",
        "When someone leaves, tick them and press Mark left: their experience certificate is made. Make certificate now works for people still working with you.",
        "When a trade test result is published as a pass, a trade test certificate is made automatically. After you approve it, the Wallet ID card button gives a card-size PDF with a QR code.",
      ],
      links: [
        { label: "Workshop workers", href: "/admin/documents/workers" },
        { label: "Certificates and letters", href: "/admin/documents" },
      ],
    },
    {
      id: "intern-tasks-tests",
      topic: "Weekly intern tasks and online course tests",
      summary: "Online interns send work on their own task page; learners take multiple-choice tests that complete the course.",
      icon: ListChecks,
      permission: "training.certificates",
      feature: "documents.enabled",
      steps: [
        "Open an internship programme, add a task, and send each intern the link from Copy task page link (WhatsApp button next to it).",
        "Interns send their answer or a link. Open the task to Accept or Ask to redo. When all tasks are accepted, the intern is finished and the certificate and LOR are made.",
        "For courses: Training, Online tests. Create a test, paste the questions (put * after the right option) and Publish. A pass completes the course and makes the certificate for approval.",
      ],
      links: [
        { label: "Interns", href: "/admin/documents/internships" },
        { label: "Online tests", href: "/admin/training/tests" },
      ],
    },
    {
      id: "upi-payments",
      topic: "UPI payments",
      summary: "Training fees, trade test fees and the resume service paid by UPI QR, with receipts.",
      icon: Wallet,
      permission: "commercial.payments",
      feature: "payments.upi",
      steps: [
        "Add your business UPI ID once at the bottom of UPI payments.",
        "Create a payment link and send it on WhatsApp. Learners can also press Pay by UPI on their training fee, and resume requests have a Copy UPI payment link button.",
        "When the payer types their transaction ID, it shows under Paid, waiting for you to confirm. Check your bank app, then press Confirm payment: the receipt is made and the fee or resume request is marked paid.",
      ],
      links: [{ label: "UPI payments", href: "/admin/payments" }],
    },
    {
      id: "worker-checkins",
      topic: "Safety check-ins after travel",
      summary: "A 3-question check after a worker travels (7 and 30 days by default); anyone who needs help is flagged.",
      icon: HeartHandshake,
      permission: "candidates.manage",
      feature: "ops.worker_checkins",
      steps: [
        "Set a CV to Departed when the worker flies. On the days set in Settings, Recruitment (7 and 30 by default), a check-in appears under To send.",
        "Press Send on WhatsApp: WhatsApp opens with the message and the private link.",
        "If the worker says no or writes a message, it shows under Needs help and on your home screen. Contact them, then press Mark handled with a note.",
        "If a worker says the job or pay is not as in the contract (or is not sure), it shows under Contract problems and on your home screen. Talk to the worker first, then the employer or agency, and record what you found.",
      ],
      links: [
        { label: "Worker check-ins", href: "/admin/checkins" },
        { label: "Contract problems", href: "/admin/checkins/contracts" },
      ],
    },
    {
      id: "salary-checks",
      topic: "Monthly salary checks",
      summary: "Each month, workers abroad tell us whether last month’s salary came in full and on time.",
      icon: HeartHandshake,
      permission: "candidates.manage",
      feature: "ops.salary_checks",
      steps: [
        "On the day set in Settings, Recruitment (the 15th by default), each worker abroad with a check-in link gets one question about last month’s salary. It stops when they come back, the contract ends or after the most months set there.",
        "Under To send, press Send on WhatsApp: WhatsApp opens with the question and the private link. Workers with a verified People Portal account also see the question on their home page.",
        "Late, not paid or paid less shows under Problems and on your home screen. Talk to the worker first, then the employer or agency, and record the outcome, or that the worker asked us not to act.",
        "By employer shows each employer’s answers for the last 12 months. If an employer keeps paying late or short, add them to the watch list from there.",
      ],
      links: [{ label: "Salary checks", href: "/admin/checkins/salary" }],
    },
    {
      id: "help-requests",
      topic: "Urgent help requests",
      summary: "Workers abroad press I need help on their check-in link or in the People Portal; families can report they cannot reach them.",
      icon: Siren,
      permission: "candidates.manage",
      feature: "ops.help_requests",
      steps: [
        "Everyone with this permission is alerted at once (in the app and by email; SMS and WhatsApp only when set up). The business inbox gets a copy with the phone numbers, and a banner shows on your home screen.",
        "Open the request and press Take it, then call or WhatsApp the worker with the buttons on the page.",
        "Add notes as you go. When it is done, choose what happened, write what you did and press Resolve.",
        "If nobody takes a request in time (Settings, Recruitment), everyone is reminded once.",
      ],
      links: [{ label: "Help requests", href: "/admin/help-requests" }],
    },
    {
      id: "referrals-reviews-resumes",
      topic: "Referrals, worker reviews and resume requests",
      summary: "Rewards for referrals, reviews from placed workers, and the paid resume service.",
      icon: Gift,
      permission: "candidates.manage",
      steps: [
        "Referrals: when a referred person departs, the reward becomes due. Mark it paid when you pay it.",
        "Not counted: CVs that came through a link but used the referrer's own number, came from someone who applied before, or went over the monthly limit (Settings, Referrals). Use Add a referral if you decide one counts.",
        "Worker reviews: ask a departed worker on WhatsApp, then approve or reject what they write. Never write or edit a review.",
        "Resume requests: collect the fee, record the payment or waive it, then send the download link on WhatsApp.",
      ],
      links: [
        { label: "Referrals", href: "/admin/referrals" },
        { label: "Worker reviews", href: "/admin/reviews" },
        { label: "Resume requests", href: "/admin/resume-requests" },
      ],
    },
    {
      id: "worker-stories",
      topic: "Worker stories",
      summary: "Stories placed workers write themselves, published only with their consent.",
      icon: MessageSquare,
      permission: "candidates.manage",
      feature: "site.worker_stories",
      steps: [
        "Ask a departed worker from their CV page: the WhatsApp button sends a link to their check-in story page.",
        "Approve or reject each story under Worker stories. Choose where an approved story shows: the stories page, its trade page or its country page.",
        "You may fix spelling and spacing only. Any other change is sent to the worker, and the story waits until they agree.",
        "A worker can withdraw a story at any time. It comes off the website at once and the words are deleted.",
      ],
      links: [{ label: "Worker stories", href: "/admin/reviews/stories" }],
    },
    {
      id: "family-contacts",
      topic: "Family contacts of workers abroad",
      summary: "Tell up to two family members when a worker checks in safely; families can tell you if they cannot reach the worker.",
      icon: Users,
      permission: "candidates.manage",
      feature: "ops.family_contacts",
      steps: [
        "From the Visa stage, add family members under Family contacts on the CV page. Read the consent wording to the worker and tick the box only if they agree.",
        "Workers can also add or remove family contacts on their check-in page and in the People Portal.",
        "Messages to send on WhatsApp wait under To send. Press Send on WhatsApp: WhatsApp opens with the message in the family's language and their private link.",
        "When a family says they cannot reach the worker, it shows under Help requests. Take it, try to reach the worker, then call the family back and resolve it.",
      ],
      links: [{ label: "Family contacts", href: "/admin/family-contacts" }],
    },
    {
      id: "returning-workers",
      topic: "Returning workers",
      summary: "Workers we placed who are back, or whose contract ends soon, and want a new job.",
      icon: PlaneLanding,
      permission: "candidates.manage",
      feature: "ops.returning_workers",
      steps: [
        "Workers tell us in the People Portal (Your next job) when they are back or when their contract ends. You can also record it under Returning worker on a Departed CV page.",
        "Available shows who can start now or soon. Coming back lists workers still abroad with a recorded contract end, soonest first. Closed keeps the outcome for a year.",
        "Each row shows the work history from our own records: placements, employer feedback, safety check-ins and Venkat Sai assessments. Press WhatsApp to send the welcome-back message (the number is shown only through this logged button).",
        "Close the record with the outcome. When the worker sends a new CV, choose Redeployed and link the new CV. Requirement matches show returning workers with a badge.",
      ],
      links: [{ label: "Returning workers", href: "/admin/returning-workers" }],
    },
    {
      id: "whatsapp-messages",
      topic: "WhatsApp messages to many people",
      summary: "Send the same message to a group from your own WhatsApp, one chat at a time, and keep track of who got it.",
      icon: MessageCircle,
      permission: "candidates.manage",
      feature: "ops.whatsapp_batches",
      steps: [
        "Start a batch from a requirement's or poster's matches (WhatsApp many), a shortlist (WhatsApp these people), a booking slot (WhatsApp everyone booked), Returning workers (WhatsApp available workers), a filtered Applicants list (WhatsApp these) or a CV page (Message with a template), or with New batch under WhatsApp messages.",
        "Tick the people, choose a template and its language (English, Hindi or Telugu) and fill in the values it asks for. People who opted out, have no usable number, got the same template recently or are under 18 (job alerts) are left out.",
        "Open each chat: WhatsApp opens with the message typed in. Send it yourself, then mark the person Sent, or Skip them with a reason. Every opened chat is logged.",
        "When someone replies STOP, skip them as Replied STOP so the number goes on the opt-out list. Templates and the opt-out list are under WhatsApp messages.",
      ],
      links: [{ label: "WhatsApp messages", href: "/admin/whatsapp" }],
    },
    {
      id: "call-backs",
      topic: "Call-back requests",
      summary: "People who asked us to phone them from the website, at the time and in the language they chose.",
      icon: Headset,
      permission: "candidates.manage",
      feature: "site.callbacks",
      steps: [
        "Anyone can press Request a call back on the website (footer, contact, job and requirement pages) and leave a name, a mobile number, a time window (India time, Monday to Saturday), a language and a topic. You get an alert for each new request.",
        "Due now shows who to call in their window; Overdue shows windows that ended without a call. Press Assign to me so nobody calls twice.",
        "Open the request to see the number (the view is logged), call, then log what happened. No answer moves it to the next window and closes it after three calls; Follow-up asks for the day and time of the next call.",
        "With one click make a task for yourself, or, when the person agreed on the call, make a CV (or link the CV that already has this number). Employer enquiries also appear under Leads. Closed requests are deleted after the days set in Settings, Recruitment.",
      ],
      links: [{ label: "Call-backs", href: "/admin/call-backs" }],
    },
    {
      id: "leads-support",
      topic: "Leads, support and privacy requests",
      summary: "Enquiries from the website, help requests and data requests.",
      icon: Headset,
      permission: ["leads.view", "support.view", "privacy.requests"],
      steps: [
        "Leads & enquiries: call back companies and people who filled a form on the website.",
        "Support desk: reply to the person, or add an internal note they never see. Resolve with a short summary.",
        "Record a phone call or walk-in as a new support request.",
        "Privacy requests: export or delete a person's data within the deadline shown on each request.",
      ],
      links: [
        { label: "Leads & enquiries", href: "/admin/leads", permission: "leads.view" },
        { label: "Support desk", href: "/admin/support", permission: "support.view" },
        { label: "Record a call or walk-in", href: "/admin/support/new", permission: "support.manage" },
        { label: "Privacy requests", href: "/admin/privacy", permission: "privacy.requests" },
      ],
    },
    {
      id: "staff-check",
      topic: "Verify our staff and fake job reports",
      summary: "Workers check on the website whether a phone number, email or staff ID card that contacted them is really ours, and report fake jobs or agents.",
      icon: BadgeCheck,
      permission: "users.view",
      feature: "site.staff_check",
      steps: [
        "Add the team members who call or message workers, with their agreement: their public name, role, official phone numbers, emails and staff ID card numbers.",
        "The public check confirms only an exact match, and only while the person is shown and their staff account is active. Hide a person who is away; remove them when they leave.",
        "The office numbers and emails from the site contact settings are confirmed for everyone. Do not add them to one person.",
        "Fake job reports arrive on the support desk with the category Fake job or agent report. Reports where the worker already paid money are urgent. A staff-only note says when the reported number belongs to a listed team member.",
      ],
      links: [
        { label: "Verify our staff", href: "/admin/staff-check" },
        { label: "Fake job reports", href: "/admin/support?category=fraud_report", permission: "support.view" },
      ],
    },
    {
      id: "offer-check",
      topic: "Offer letter checker",
      summary: "Workers check a job offer before signing; you set the exchange rates and answer the checks they send.",
      icon: Coins,
      permission: "settings.view",
      feature: "site.offer_check",
      steps: [
        "Type the exchange rates (rupees for one AED, SAR, QAR, OMR, KWD or BHD) from a source you trust. The take-home calculator shows each rate with the date you set it, and only currencies with a rate. Leave a box empty to stop offering that currency.",
        "A rate more than 30 days old gets an Old badge here and a note on the public page. Update it, or empty it.",
        "Checks that workers send arrive on the support desk with the category Offer letter check. Call or WhatsApp the worker; their answers, any take-home amount and note are in the first message.",
        "Checks with a serious red flag (money asked, costs on the worker, passport kept, visit visa) come in as high priority.",
        "After the keep period, closed checks lose the worker's name, phone, email and their own text every day. Staff replies and notes stay.",
      ],
      links: [
        { label: "Offer checker", href: "/admin/offer-check" },
        { label: "Offer letter checks", href: "/admin/support?category=offer_check", permission: "support.view" },
      ],
    },
    {
      id: "document-requests",
      topic: "Document requests",
      summary: "Ask a worker for specific documents with one private link they can open on a phone, in English, Hindi or Telugu.",
      icon: FileCheck2,
      permission: "candidates.manage",
      feature: "ops.document_requests",
      steps: [
        "On a CV or candidate page, press Ask for documents, tick what you need (a passport copy is the first and last page), choose the language and add a short note if needed. A person has one open request; asking again adds to it.",
        "Press Send on WhatsApp: the number is revealed and logged, and the message has the private link. Numbers that opted out of WhatsApp are refused; call them instead. People with an account also see the request in the People Portal.",
        "Uploads wait under To review. Open the file, then Accept (it is added to the CV or profile documents), Ask again with a reason the person sees, or Not needed.",
        "Reminder due lists requests with nothing uploaded for a few days. People with an account get in-app and email reminders automatically.",
        "From a requirement, Ask shortlisted people for documents makes one request per person; the To send tab for that requirement is your WhatsApp queue. Stop link or New link at any time; old links stop working at once.",
      ],
      links: [{ label: "Document requests", href: "/admin/document-requests" }],
    },
    {
      id: "employer-watch-list",
      topic: "Employer watch list",
      summary: "Employers that workers or staff reported problems with. Internal only: never tell the employer, partners or workers.",
      icon: ShieldAlert,
      permission: ["orgs.view", "candidates.manage"],
      feature: "ops.employer_watch",
      steps: [
        "Add an employer from its page (Watch list card) or from a worker's help request or contract check. Choose Watch or Do not send, pick the reason and write only the facts.",
        "Watch shows a warning on the employer's requirements, applications and CVs. Do not send blocks moving workers forward to that employer.",
        "If one case is safe to go ahead, someone who can manage employers presses Allow on that page and writes why. Allowing a requirement also lets your team add workers to its jobs; each worker is then allowed on their application.",
        "When the problem is fixed, open the employer's page and press Clear with a reason. Do not send can be kept on Watch.",
      ],
      links: [{ label: "Employer watch list", href: "/admin/employer-watch" }],
    },
    {
      id: "employer-scorecards",
      topic: "Employer scorecards",
      summary: "Everything our own records say about one employer, with a Good, Watch or Concern signal. Internal only.",
      icon: Gauge,
      permission: ["orgs.view", "candidates.manage"],
      feature: "ops.employer_scorecard",
      steps: [
        "Open Employer scorecards, or Scorecard on an employer's page or the watch list. Sort by signal to see Concern first.",
        "Read the reasons under the signal: each one names the record and the numbers behind it. How the signal is worked out shows the full rule.",
        "The signal never blocks anything. If an employer needs a warning or a block, add it to the watch list from the scorecard.",
        "The limits (months counted, workers, invoice days) are in Settings, Recruitment.",
      ],
      links: [{ label: "Employer scorecards", href: "/admin/employer-scorecard" }],
    },
    {
      id: "website",
      topic: "Website content",
      summary: "Pages, news, media, announcements and public statistics.",
      icon: Newspaper,
      permission: ["content.view", "media.manage", "announcements.manage", "metrics.public_manage", "analytics.view"],
      steps: [
        "Content: edit website pages and entries. Save a draft, then publish or send for approval.",
        "Media library: upload photos. Record consent for any photo that shows a person.",
        "Announcements: show a short message at the top of the website.",
        "Public statistics: only approved, real numbers. Never type a number that is not true.",
        "Analytics: see visits and what people do on the website.",
      ],
      links: [
        { label: "Content", href: "/admin/content", permission: "content.view" },
        { label: "Media library", href: "/admin/media", permission: "media.manage" },
        { label: "Announcements", href: "/admin/announcements", permission: "announcements.manage" },
        { label: "Public statistics", href: "/admin/public-metrics", permission: "metrics.public_manage" },
        { label: "Analytics", href: "/admin/analytics", permission: "analytics.view" },
      ],
    },
    {
      id: "practice-test-translations",
      topic: "Practice tests in Hindi and Telugu",
      summary: "The free practice tests in Hindi and Telugu. A translation goes on the website only after a native speaker who knows the trade has checked it.",
      icon: Languages,
      permission: "content.view",
      feature: "site.practice_tests",
      steps: [
        "Open Practice test translations to see which tests are live in Hindi and Telugu, not checked yet, or changed since their check.",
        "Print the review sheet of a test and language. A native speaker who knows the trade checks every question, its options, the marked right answer and the explanation against the English.",
        "When the corrections are made, the reviewer signs the final sheet with its review code. Send the code, the date and the reviewer's role (never a name) to the developer, and keep the signed sheet in the office file.",
        "Check the page text sheet the same way. Until a test is checked, visitors see it in English with a short note.",
      ],
      links: [{ label: "Practice test translations", href: "/admin/content/practice-tests" }],
    },
    {
      id: "prep-guide-translations",
      topic: "Interview and trade test guide in Hindi and Telugu",
      summary: "The free guide at /prepare in Hindi and Telugu. A translation goes on the website only after a native speaker has checked it.",
      icon: Languages,
      permission: "content.view",
      feature: "site.prep_guide",
      steps: [
        "Open Interview guide translations to see whether the guide is live in Hindi and Telugu, not checked yet, or changed since its check.",
        "Print the review sheet for a language. A native speaker checks every line against the English, starting with what workers never pay for and the safety basics.",
        "When the corrections are made, the reviewer signs the final sheet with its review code. Send the code, the date and the reviewer's role (never a name) to the developer, and keep the signed sheet in the office file. Until then visitors see the guide in English.",
      ],
      links: [{ label: "Interview guide translations", href: "/admin/content/prep-guide" }],
    },
    {
      id: "money",
      topic: "Revenue, invoices and billing",
      summary: "Invoices, payments, worker invoices, refunds and partner settlements.",
      icon: Coins,
      permission: "commercial.view",
      steps: [
        "Revenue & billing shows money per currency. It never mixes currencies.",
        "Invoices: create one, issue it, and record payments against it. An issued invoice is never edited: void it and issue a new one.",
        "Worker invoices: for a selected worker, created from their CV page or here.",
        "Refunds and partner settlements go through the approval centre.",
      ],
      links: [
        { label: "Revenue & billing", href: "/admin/commercial" },
        { label: "Invoices", href: "/admin/commercial/invoices" },
        { label: "Worker invoices", href: "/admin/commercial/worker-invoices" },
        { label: "Payments", href: "/admin/commercial/payments" },
      ],
      faqs: [
        {
          question: "Can a candidate be charged a placement fee?",
          answer: "No. Candidates never pay for a job, an application, a placement or an interview. The only paid candidate service is resume preparation, and it is never a condition.",
        },
      ],
    },
    {
      id: "privacy-requests",
      topic: "Privacy requests (copy, correction, deletion)",
      summary: "Answer people who ask for a copy of their data, a correction or deletion, before the due date.",
      icon: ShieldCheck,
      permission: "privacy.requests",
      steps: [
        "Privacy requests: open the oldest or overdue request first. The due date comes from the privacy request deadline setting (30 days unless changed).",
        "Confirm who the person is, then press Start processing.",
        "Correction: the request shows which details the person picked. Fix the record, then complete the request with what changed.",
        "Deletion: check “What we must keep” (active placement, invoices, certificates, emigration records, open problems). The records-kept text is filled in from it; edit it if needed, then type ERASE to close and anonymise the account.",
        "Everything you do is saved in the request history.",
      ],
      links: [{ label: "Privacy requests", href: "/admin/privacy" }],
    },
    {
      id: "people-settings",
      topic: "Users, roles, settings and security",
      summary: "Staff accounts, what each role can do, and the audit trail.",
      icon: Settings,
      permission: ["users.view", "settings.view", "audit.view", "system.jobs", "settings.security"],
      steps: [
        "Users: find any account. Use Add staff member to give a new colleague access.",
        "Settings → Roles: decide what each staff role can see and do.",
        "Audit logs: see who did what, including every reveal of contact details and every export.",
        "Backup (owner only): download a full Excel backup and keep it safe on the office computer.",
      ],
      links: [
        { label: "Users", href: "/admin/users", permission: "users.view" },
        { label: "Settings", href: "/admin/settings", permission: "settings.view" },
        { label: "Roles", href: "/admin/settings/roles", permission: "settings.view" },
        { label: "Audit logs", href: "/admin/audit", permission: "audit.view" },
        { label: "Backup", href: "/admin/system/backup", permission: "settings.security" },
      ],
    },
    {
      id: "staff-performance",
      topic: "Staff performance",
      summary: "For managers: what each staff member did in a week or a month, from our own records, next to the period before.",
      icon: Gauge,
      feature: "reports.staff_performance",
      permission: "tasks.team",
      steps: [
        "Open Staff performance in the menu. Choose Week or Month, and use Previous and Next to move. The current period shows so far and is compared with the same days before.",
        "Each cell shows this period, the period before in brackets, and the change. Press a column heading to sort, or a number to open the list it comes from.",
        "The numbers show activity, not the quality of anyone's work. Work our records do not give to a person is listed under Not counted.",
        "Print prints only the report, on A4 landscape.",
      ],
      links: [{ label: "Staff performance", href: "/admin/reports/staff" }],
    },
    {
      id: "office-calendar",
      topic: "Office calendar",
      summary: "Every date you can open in one calendar: interviews, test and training days, travel, requirement dates, contract ends, passport expiries, help requests, follow-ups and events.",
      icon: CalendarDays,
      feature: "ops.office_calendar",
      steps: [
        "Open Office calendar in the menu. Choose Month, Week or Agenda, and use Previous, Today and Next to move.",
        "Use the buttons above the calendar to show or hide kinds of dates. You only see dates from lists your role can open.",
        "Press an item to open its page and do the work there. Times are in your time zone from Account security, or India time.",
        "Calendar link (button at the top): add the calendar to Google Calendar, Outlook or your iPhone. It shows reference codes, never names or phone numbers. Press New link if someone else may have it, or Stop link when you no longer need it.",
      ],
      links: [{ label: "Office calendar", href: "/admin/calendar" }],
    },
    {
      id: "tasks-follow-ups",
      topic: "Tasks and follow-ups",
      summary: "Remind yourself or a colleague to follow up on a CV, employer, requirement, test or training day, or help request.",
      icon: ListChecks,
      feature: "ops.staff_tasks",
      steps: [
        "On a CV, employer, requirement, booking or help request page, find Tasks and follow-ups. Press Tomorrow, In 3 days or Next week to remind yourself at the morning hour, or More options to set the time, the person and a repeat.",
        "Write the CV or requirement code in the task. Do not write phone numbers, passport numbers or health details.",
        "Snooze moves the due time (in 1 hour, tomorrow morning, next Monday or a time you pick). The team sees how often a task was snoozed.",
        "Repeating tasks (every day, Monday to Saturday, every week or every month): the next one is made when you mark one done. Set Repeat to Does not repeat to stop.",
        "Each morning you get one message with the number of your tasks overdue and due today, and of your lead follow-ups due today or overdue (numbers only, no titles).",
        "The morning message is part of Approvals and assigned work in Account, Notifications, Preferences. There is no separate switch for it: turning that off also stops the messages about work assigned to you, tasks that are due and approvals.",
        "Team leads (permission to see everyone's tasks) have a Team view with each person's open and overdue tasks, and can reassign them.",
      ],
      links: [
        { label: "My tasks", href: "/admin/tasks" },
        { label: "Overdue", href: "/admin/tasks?view=overdue" },
        { label: "Notification preferences", href: "/account/notifications/preferences" },
      ],
    },
    {
      id: "worker-questions",
      topic: "Worker questions",
      summary: "Answer the general questions workers ask in the People Portal, and publish useful ones on the website.",
      icon: MessageCircle,
      permission: "support.view",
      feature: "ops.worker_questions",
      steps: [
        "Open Worker questions in the menu. The list shows the topic only; opening a question is logged.",
        "Answer it in plain words (the worker gets a notification), or Decline it when it is a personal problem: the worker is asked to use Support.",
        "To publish, write a new question and answer with no names, numbers or personal details, add Hindi and Telugu if you can, and tick that you removed personal details. Take down hides it again.",
        "Workers can remove their questions. Their own words are cleared after the days set in Settings, group Worker questions.",
      ],
      links: [{ label: "Worker questions", href: "/admin/questions" }],
    },
    {
      id: "qr-campaigns",
      topic: "QR campaigns",
      summary: "See how many visits, CVs, bookings and call-backs each poster, ad or visit brought.",
      icon: Megaphone,
      permission: "content.view",
      feature: "ops.qr_campaigns",
      steps: [
        "Open QR campaigns in the menu and press New campaign: a name, the kind (village poster, newspaper ad, ITI visit...), the place and the page the link opens.",
        "Download the QR code or print the poster and stickers, and use the short link in ads and messages.",
        "The campaign page shows visits per day and the CVs, bookings and call-backs that came after the link. Pause or end a campaign when it is over; its code is never reused.",
      ],
      links: [{ label: "QR campaigns", href: "/admin/campaigns" }],
    },
    {
      id: "print-centre",
      topic: "Print centre",
      summary: "Find every paper for a day or a week on one page: badges, packs, score sheets, attendance sheets, posters and reports.",
      icon: FileText,
      feature: "admin.print_centre",
      steps: [
        "Open Print centre in the menu. It shows the last few days and the coming days; change the dates or search to find other days.",
        "Press the paper you need. Each paper opens its own page, with the same permission it always needs.",
      ],
      links: [{ label: "Print centre", href: "/admin/print" }],
    },
    {
      id: "campus-drives",
      topic: "Campus drives",
      summary: "Answer drive requests from ITIs and colleges, collect student sign-ups and share results with the institution.",
      icon: GraduationCap,
      permission: "training.view",
      feature: "ops.campus_drives",
      steps: [
        "Open Campus drives in the menu. Schedule a request from an institution, or decline it with a reason the institution will see.",
        "On the drive, make the sign-up link and send it or its QR code to the institution. Students sign up without an account, only if they are 18 or older.",
        "Print the sign-in sheet for the day, then record each student's result.",
        "Share results: the institution sees the students who agreed, never phone numbers. Sign-ups are removed automatically the days set in Settings after the drive.",
      ],
      links: [{ label: "Campus drives", href: "/admin/campus-drives" }],
    },
    {
      id: "job-cards",
      topic: "Job cards for social media",
      summary: "Make a clear square or story picture of a published requirement poster, with a QR code.",
      icon: Megaphone,
      permission: "content.view",
      feature: "social.job_cards",
      steps: [
        "Open Requirement posters and press Job cards on a published poster (also on its share kit page).",
        "Choose where the QR code opens, then Download or Share the square or story picture.",
        "Pay is shown exactly as written on the poster and the no placement fee line is always on the card. Check the poster first if something looks wrong.",
      ],
      links: [{ label: "Requirement posters", href: "/admin/requirements/posters" }],
    },
    {
      id: "table-tools",
      topic: "Table tools on the main lists",
      summary: "Choose columns and row size, and save the filters you use often, on Applicants, Candidates, Requirements, Jobs and Leads.",
      icon: ClipboardList,
      feature: "admin.table_tools",
      steps: [
        "On one of these lists, press View next to the filters to show or hide columns and pick comfortable or compact rows.",
        "Set the filters you want, then Saved filters, Save current filters, and give them a name. Rename or Delete them from the same menu.",
        "Your choices are your own and keep only the filter settings, never the records.",
      ],
      links: [
        { label: "Applicants and CVs", href: "/admin/cv-submissions", permission: "candidates.view" },
        { label: "Leads", href: "/admin/leads", permission: "leads.view" },
      ],
    },
    {
      id: "messages",
      topic: "Messages and tasks",
      summary: "Talk to companies, partners and institutions, and keep track of your own work.",
      icon: MessageSquare,
      steps: [
        "Messages: open a conversation, or start a new one with an organisation.",
        "My tasks: Today, Overdue, Upcoming, Done and Created by me. Create a task for yourself or a colleague, set a due time, and mark it done. Reminders come before the due time.",
      ],
      links: [
        { label: "Messages", href: "/admin/messages" },
        { label: "New message", href: "/admin/messages/new", permission: ["orgs.view", "candidates.view"] },
        { label: "My tasks", href: "/admin/tasks" },
      ],
    },
  ],
  faqs: [
    {
      question: "I cannot see a menu item or a button that a colleague has.",
      answer: "Your role does not include it. Ask the owner to change your role in Settings → Roles.",
    },
    {
      question: "Why does a phone number show as XXXX1234?",
      answer: "Contact details are masked until someone with permission reveals them. Every reveal is logged with the reason.",
    },
    {
      question: "Can I forward exported Excel files on WhatsApp?",
      answer: "No. Keep exports on the office computer and delete them when you are done. Send documents to employers through the pipeline share or the packs.",
    },
    {
      question: "Something went wrong on a page.",
      answer: "Tap Try again. If it keeps happening, tell the owner the reference code shown on the page.",
    },
  ],
};

// ---------------------------------------------------------------------------
// People Portal (job seekers)
// ---------------------------------------------------------------------------

const TALENT: PortalGuide = {
  portal: "talent",
  title: "How to use your People Portal",
  intro: "Find jobs abroad and in India, apply in a few taps, track every application and grow your skills. Applying is always free.",
  searchExample: "apply",
  quickSteps: [
    { title: "Complete your profile", description: "Trade, experience and documents help employers pick you.", href: "/talent/profile", icon: UserCircle },
    { title: "Find jobs", description: "Search by trade and country, then apply in a few taps.", href: "/talent/jobs", icon: Search },
    { title: "Track your applications", description: "See where each application is and what happens next.", href: "/talent/applications", icon: ClipboardList },
    { title: "Turn on job alerts", description: "Get told when a matching job is posted.", href: "/talent/alerts", icon: Bell },
    { title: "Train and get certified", description: "Courses, tests and certificates in one place.", href: "/talent/training", icon: GraduationCap },
  ],
  sections: [
    {
      id: "profile",
      topic: "Your profile",
      summary: "What employers see when you apply.",
      icon: UserCircle,
      steps: [
        "Open My profile and fill in your trade, experience, skills and languages.",
        "Add your passport details and documents. Only Venkat Sai staff can see your full passport number.",
        "Use Preview to see your profile the way an employer sees it.",
        "Choose if employers may find you in search. You can change this any time.",
      ],
      links: [
        { label: "My profile", href: "/talent/profile" },
        { label: "Preview my profile", href: "/talent/profile/preview" },
      ],
    },
    {
      id: "jobs",
      topic: "Finding and applying for jobs",
      summary: "Search jobs, save the ones you like and apply.",
      icon: Search,
      feature: "talent.find_jobs",
      steps: [
        "Open Find jobs. Search by trade, country or salary.",
        "Tap a job to read the details. Tap Save to keep it for later.",
        "Tap Apply. Answer any questions and send. Applying is always free.",
        "Never pay anyone who asks for money for a job. Report it to us on WhatsApp.",
      ],
      links: [
        { label: "Find jobs", href: "/talent/jobs" },
        { label: "Saved jobs", href: "/talent/saved" },
      ],
    },
    {
      id: "compare-saved-jobs",
      topic: "Compare two saved jobs",
      summary: "See two of your saved jobs side by side before you apply.",
      icon: Briefcase,
      feature: "talent.compare_saved_jobs",
      steps: [
        "Save at least two jobs that are still open. Open Saved jobs.",
        "Under Compare two saved jobs, choose the first and second job and tap Compare.",
        "Salaries are shown in each job's own currency and are never added together. Ask us if something is not written.",
      ],
      links: [{ label: "Saved jobs", href: "/talent/saved" }],
    },
    {
      id: "ask-question",
      topic: "Ask a question",
      summary: "Ask our office a general question about working abroad.",
      icon: MessageCircle,
      feature: "talent.worker_questions",
      steps: [
        "Open Ask a question. Choose a topic and write your question. Do not write phone numbers, passport numbers or health details.",
        "Our office answers here and you get a notification. Only you and our staff see your question.",
        "We may put a rewritten copy on our website, without your name or any personal details, to help other workers.",
        "Remove a question any time. For a personal problem, use Urgent help or Support instead.",
      ],
      links: [{ label: "Ask a question", href: "/talent/questions" }],
    },
    {
      id: "applications",
      topic: "Applications and interviews",
      summary: "Follow each application from sent to selected.",
      icon: ClipboardList,
      steps: [
        "Open Applications to see the status of each one.",
        "Open an application to see its history and any message from the employer.",
        "Interviews lists your interview dates and trade tests with the time and place.",
        "You can withdraw an application if you change your mind.",
      ],
      links: [
        { label: "Applications", href: "/talent/applications" },
        { label: "Interviews", href: "/talent/interviews" },
      ],
    },
    {
      id: "alerts",
      topic: "Job alerts",
      summary: "Get a notification when a job that matches you is posted.",
      icon: Bell,
      feature: "talent.job_alerts",
      steps: ["Open Job alerts.", "Type the job you want (for example: welder) and choose the country.", "Turn an alert off any time."],
      links: [{ label: "Job alerts", href: "/talent/alerts" }],
    },
    {
      id: "training",
      topic: "Training, assessments and certificates",
      summary: "Learn new skills and prove them.",
      icon: GraduationCap,
      feature: "talent.training",
      steps: [
        "Open Training to browse courses and apply for a batch.",
        "Assessments shows your test results.",
        "Certificates keeps every certificate you earned, plus internship letters and letters of recommendation once we approve them. Download them there; employers can check them online.",
      ],
      links: [
        { label: "Training", href: "/talent/training" },
        { label: "Courses", href: "/talent/training/courses" },
        { label: "Assessments", href: "/talent/assessments" },
        { label: "Certificates", href: "/talent/certificates" },
      ],
    },
    {
      id: "my-story",
      topic: "My story",
      summary: "Share how your work abroad is going, in your own words, if you want to.",
      icon: MessageSquare,
      feature: "site.worker_stories",
      steps: [
        "Open My story once you have travelled for work. Writing a story is always optional.",
        "Write in English, Hindi or Telugu and choose how your name shows: your first name or only your initials.",
        "We read every story before it goes on the website. If we want to change your words, we ask you first.",
        "Withdraw your story any time. It comes off the website and your words are deleted.",
      ],
      links: [{ label: "My story", href: "/talent/story" }],
    },
    {
      id: "career",
      topic: "Career services",
      summary: "Build a clear resume to send with your applications.",
      icon: Sparkles,
      feature: "talent.career_services",
      steps: ["Open Career services to build your resume from your profile.", "Download it and keep it ready to share."],
      links: [
        { label: "Career services", href: "/talent/career" },
        { label: "My resume", href: "/talent/career/resume" },
      ],
    },
    {
      id: "messages-support",
      topic: "Messages, notifications and help",
      summary: "Talk to the Venkat Sai team and get help.",
      icon: MessageSquare,
      steps: [
        "Notifications shows every update about your applications.",
        "Messages holds your conversations with the Venkat Sai team.",
        "Need help? Open Support and send a request, or WhatsApp the office.",
      ],
      links: [
        { label: "Notifications", href: "/talent/notifications" },
        { label: "Messages", href: "/talent/messages" },
        { label: "Support", href: "/talent/support" },
        { label: "New support request", href: "/talent/support/new" },
      ],
    },
    {
      id: "privacy",
      topic: "Privacy and your account",
      summary: "Control your data, password and sign-in.",
      icon: ShieldCheck,
      steps: [
        "Privacy & data: download your data or ask us to delete it.",
        "Privacy & data: see what we hold about you, and ask us to correct details you cannot change yourself, such as your date of birth.",
        "Account security: change your password and sign-in settings.",
        "Change the language with the language button at the top.",
      ],
      links: [
        { label: "Privacy & data", href: "/talent/privacy" },
        { label: "Account security", href: "/account/security" },
      ],
    },
  ],
  faqs: [
    { question: "Do I have to pay to apply or to get a job?", answer: "No. Applying, interviews and placement are free for you. Never pay anyone who asks for a job fee." },
    { question: "Who can see my phone number and passport?", answer: "Your contact details are shared with an employer only when you apply to their job. Your full passport number is visible only to Venkat Sai staff." },
    { question: "I forgot my password.", answer: "On the sign-in page tap Forgot password and follow the steps. You can also WhatsApp the office." },
    { question: "I do not have a CV.", answer: "You can still apply. Fill in your profile, or use Career services to build a resume from it." },
  ],
};

// ---------------------------------------------------------------------------
// Company Portal (direct companies and HR teams)
// ---------------------------------------------------------------------------

const EMPLOYER: PortalGuide = {
  portal: "employer",
  title: "How to use the Company Portal",
  intro: "Tell us who you need, post jobs, review candidates and follow every hire. Venkat Sai sources, screens and tests candidates for you.",
  searchExample: "interview",
  quickSteps: [
    {
      title: "Complete your company profile",
      description: "Verified companies can publish jobs and build trust.",
      href: "/employer/company",
      icon: Building2,
      permission: "employer.company.manage",
    },
    {
      title: "Send a workforce requirement",
      description: "List the trades, how many people and by when.",
      href: "/employer/requirements/new",
      icon: HardHat,
      permission: "employer.requirements.manage",
    },
    { title: "Post a job", description: "Save a draft; we review it before it goes live.", href: "/employer/jobs/new", icon: Briefcase, permission: "employer.jobs.view" },
    {
      title: "Review candidates",
      description: "Move people through the stages in the pipeline.",
      href: "/employer/pipeline",
      icon: KanbanSquare,
      permission: "employer.pipeline.view",
    },
    { title: "Invite your team", description: "Give colleagues the right role.", href: "/employer/team", icon: Users, permission: "employer.team.manage" },
  ],
  sections: [
    {
      id: "company",
      topic: "Company profile and verification",
      summary: "Your company details and the check Venkat Sai does before your jobs go live.",
      icon: Building2,
      permission: "employer.company.manage",
      steps: [
        "Open Company profile and fill in your details, branches and logo.",
        "Open Verification, upload your registration documents and submit.",
        "Venkat Sai checks them. Verified companies get a verified badge and can publish jobs.",
      ],
      links: [
        { label: "Company profile", href: "/employer/company" },
        { label: "Verification", href: "/employer/company/verification" },
      ],
    },
    {
      id: "requirements",
      topic: "Workforce requirements",
      summary: "Tell us how many people you need, for which trades and by when.",
      icon: HardHat,
      permission: "employer.requirements.manage",
      steps: [
        "Open Workforce requirements and tap New requirement.",
        "Add every trade with the number of people, salary and dates. Save a draft any time.",
        "The guided form takes you step by step: job and trade, workers, place, salary and benefits, living conditions, contract, interview and documents. Check everything on the review step before you submit; Save draft works on every step.",
        "Submit it. Venkat Sai reviews it and gets back to you. After submitting, ask your Venkat Sai contact for changes.",
        "Once approved, the requirement becomes jobs and candidates in your pipeline.",
      ],
      links: [
        { label: "Workforce requirements", href: "/employer/requirements" },
        { label: "New requirement", href: "/employer/requirements/new" },
      ],
    },
    {
      id: "interview-scores",
      topic: "Interview score sheets",
      summary: "Score the people on an interview day Venkat Sai arranged for your requirement.",
      icon: ClipboardCheck,
      permission: "employer.interviews.manage",
      feature: "ops.interview_scores",
      steps: [
        "For each interview day, Venkat Sai can send your company a private score sheet link. Anyone with it can score without signing in, so share it only with your interviewers.",
        "If you manage requirements, you can also score here: open the requirement under Workforce requirements and use its Interview score sheets card.",
        "Open each person, score them from 1 (poor) to 5 (excellent) and choose Selected, Hold or Not selected.",
        "Your scores go only to Venkat Sai Global staff, never to the workers. Venkat Sai confirms the results with you.",
      ],
      links: [{ label: "Workforce requirements", href: "/employer/requirements", permission: "employer.requirements.manage" }],
    },
    {
      id: "jobs",
      topic: "Jobs",
      summary: "Create, submit and track your job posts.",
      icon: Briefcase,
      permission: "employer.jobs.view",
      steps: [
        "Open Jobs and tap Post a job. Describe the role and the salary honestly.",
        "Submit it. Venkat Sai checks every job before it is published.",
        "Pause, close or extend a job from its page. Applications stay in your pipeline.",
      ],
      links: [
        { label: "Jobs", href: "/employer/jobs" },
        { label: "Post a job", href: "/employer/jobs/new" },
      ],
    },
    {
      id: "candidates",
      topic: "Candidates, lists and pipeline",
      summary: "Find people, shortlist them and move them through the stages.",
      icon: Search,
      permission: ["employer.candidates.search", "employer.candidates.lists", "employer.pipeline.view"],
      steps: [
        "Find candidates: search people who chose to be found. Profiles stay masked until they apply or you unlock contact details.",
        "Talent lists: save people into shortlists. Notes stay inside your company.",
        "Pipeline: each job's candidates by stage. Move a candidate forward or reject with a reason.",
        "Compare candidates side by side before you decide.",
      ],
      links: [
        { label: "Find candidates", href: "/employer/candidates" },
        { label: "Talent lists", href: "/employer/lists" },
        { label: "Pipeline", href: "/employer/pipeline" },
      ],
    },
    {
      id: "interviews-offers",
      topic: "Interviews, offers and placements",
      summary: "Schedule interviews, make offers and follow joining.",
      icon: CalendarClock,
      permission: ["employer.interviews.manage", "employer.offers.manage"],
      steps: [
        "Schedule an interview from a candidate's application in the pipeline. Everyone is told automatically.",
        "Make an offer from the application. Drafts stay private until you issue them.",
        "Offers & placements shows accepted offers and joining progress. Candidates are never charged for an offer, visa or joining.",
      ],
      links: [
        { label: "Interviews", href: "/employer/interviews" },
        { label: "Offers & placements", href: "/employer/offers" },
      ],
    },
    {
      id: "reports",
      topic: "Reports",
      summary: "Live figures from your own jobs and applications.",
      icon: Gauge,
      permission: "employer.reports.view",
      feature: "employer.reports",
      steps: ["Open Reports and choose a date range.", "See applications, interviews and placements over time."],
      links: [{ label: "Reports", href: "/employer/reports" }],
    },
    {
      id: "team",
      topic: "Team and announcements",
      summary: "Invite colleagues and ask us to share your news.",
      icon: Users,
      permission: ["employer.team.manage", "employer.company.manage"],
      steps: [
        "Team: invite a colleague by email and choose their role. They only see what the role allows.",
        "Announcements: ask Venkat Sai to share a walk-in interview or hiring drive. Each one is reviewed first.",
      ],
      links: [
        { label: "Team", href: "/employer/team" },
        { label: "Announcements", href: "/employer/announcements" },
      ],
    },
    {
      id: "billing",
      topic: "Billing",
      summary: "Invoices, payments and billing details.",
      icon: CreditCard,
      permission: "employer.billing.view",
      feature: "employer.billing",
      steps: ["Open Billing to see your plan, invoices and payments.", "Keep your billing details (address, tax number) up to date."],
      links: [
        { label: "Billing", href: "/employer/billing" },
        { label: "Invoices", href: "/employer/billing/invoices" },
        { label: "Billing details", href: "/employer/billing/details" },
      ],
    },
    {
      id: "messages-support",
      topic: "Messages and support",
      summary: "Talk to the Venkat Sai team.",
      icon: MessageSquare,
      steps: [
        "Messages: quick questions to the Venkat Sai team.",
        "Support: raise a request for a problem that needs tracking. You can follow its progress.",
      ],
      links: [
        { label: "Messages", href: "/employer/messages" },
        { label: "New message", href: "/employer/messages/new" },
        { label: "Support", href: "/employer/support" },
        { label: "New support request", href: "/employer/support/new" },
      ],
    },
  ],
  faqs: [
    { question: "Why is my job not live yet?", answer: "Venkat Sai reviews every job before it is published, and your company must be verified. You are notified of the decision." },
    { question: "Why can't I see a candidate's phone number?", answer: "Profiles stay masked until the candidate applies to your job or you unlock their contact details." },
    { question: "A menu item is missing.", answer: "Your role does not include it. Ask your workspace owner to change your role in Team." },
    { question: "Do candidates pay anything?", answer: "No. Candidates are never charged for applying, an offer, visa processing or joining." },
  ],
};

// ---------------------------------------------------------------------------
// Travel Agency Portal (the employer workspace for travel agencies, served at /agency)
// ---------------------------------------------------------------------------

const AGENCY: PortalGuide = {
  portal: "agency",
  title: "How to use the Travel Agency Portal",
  intro: "Send us manpower requirements from your clients abroad, follow the candidates we put forward, and track deployment.",
  searchExample: "visa",
  quickSteps: [
    {
      title: "Complete your agency profile",
      description: "Verification unlocks every feature for your agency.",
      href: "/agency/company",
      icon: Building2,
      permission: "employer.company.manage",
    },
    {
      title: "Send a manpower requirement",
      description: "Trades, number of people, salary and the demand letter.",
      href: "/agency/requirements/new",
      icon: HardHat,
      permission: "employer.requirements.manage",
    },
    {
      title: "Review candidates",
      description: "See who we put forward and move them through the stages.",
      href: "/agency/pipeline",
      icon: KanbanSquare,
      permission: "employer.pipeline.view",
    },
    {
      title: "Track deployment",
      description: "Selected workers on their way to the job site.",
      href: "/agency/offers",
      icon: Plane,
      permission: "employer.offers.manage",
    },
    { title: "Message the Venkat Sai team", description: "Quick questions about any requirement.", href: "/agency/messages", icon: MessageSquare },
  ],
  sections: [
    {
      id: "agency-profile",
      topic: "Agency profile and verification",
      summary: "Your agency details and the check Venkat Sai does.",
      icon: Building2,
      permission: "employer.company.manage",
      steps: [
        "Open Agency profile & verification and fill in your details.",
        "Upload your registration documents and submit them for verification.",
        "Venkat Sai checks them and tells you the result.",
      ],
      links: [
        { label: "Agency profile", href: "/agency/company" },
        { label: "Verification", href: "/agency/company/verification" },
      ],
    },
    {
      id: "requirements",
      topic: "Manpower requirements",
      summary: "Requirements from your clients abroad, with the demand letter.",
      icon: HardHat,
      permission: "employer.requirements.manage",
      steps: [
        "Open Manpower requirements and tap New requirement.",
        "Add each trade with the number of people, salary, country and dates. Attach the demand letter.",
        "Save a draft any time, then submit. Venkat Sai reviews it and gets back to you.",
        "We source, screen and trade-test candidates and put them forward in your pipeline.",
      ],
      links: [
        { label: "Manpower requirements", href: "/agency/requirements" },
        { label: "New requirement", href: "/agency/requirements/new" },
      ],
    },
    {
      id: "candidates",
      topic: "Candidates and pipeline",
      summary: "The people we put forward, stage by stage.",
      icon: KanbanSquare,
      permission: "employer.pipeline.view",
      feature: "employer.pipeline",
      steps: [
        "Open Candidates & pipeline and choose a requirement or job.",
        "Open a candidate to see their profile, documents shared with you and trade test results.",
        "Move them forward, or reject with a reason so we can send better matches.",
      ],
      links: [{ label: "Candidates & pipeline", href: "/agency/pipeline" }],
    },
    {
      id: "interviews",
      topic: "Interviews",
      summary: "Client interviews and trade tests.",
      icon: CalendarClock,
      permission: "employer.interviews.manage",
      feature: "employer.interviews",
      steps: ["Schedule an interview from a candidate's application.", "Candidates and panel members are told automatically."],
      links: [{ label: "Interviews", href: "/agency/interviews" }],
    },
    {
      id: "deployment",
      topic: "Deployment and mobilisation",
      summary: "Offers, visa and travel for selected workers.",
      icon: Plane,
      permission: "employer.offers.manage",
      feature: "employer.offers",
      steps: [
        "Make an offer from the candidate's application.",
        "Deployment & mobilisation shows each selected worker's joining progress.",
        "Workers are never charged for an offer, visa processing or joining.",
      ],
      links: [{ label: "Deployment & mobilisation", href: "/agency/offers" }],
    },
    {
      id: "team-billing",
      topic: "Team and billing",
      summary: "Your colleagues and your invoices.",
      icon: Users,
      permission: ["employer.team.manage", "employer.billing.view"],
      steps: ["Team: invite colleagues by email and give each the right role.", "Billing: see invoices and payments, and keep billing details current."],
      links: [
        { label: "Team", href: "/agency/team" },
        { label: "Billing", href: "/agency/billing" },
      ],
    },
    {
      id: "messages-support",
      topic: "Messages and support",
      summary: "Talk to the Venkat Sai team.",
      icon: MessageSquare,
      steps: ["Messages: quick questions about a requirement.", "Support: raise a request for anything that needs tracking."],
      links: [
        { label: "Messages", href: "/agency/messages" },
        { label: "Support", href: "/agency/support" },
        { label: "New support request", href: "/agency/support/new" },
      ],
    },
  ],
  faqs: [
    { question: "How soon do we get candidates?", answer: "After Venkat Sai approves your requirement. Your Venkat Sai contact keeps you updated in Messages." },
    { question: "Can I change a requirement after submitting it?", answer: "Ask your Venkat Sai contact in Messages. Submitted requirements are locked so everyone works from the same version." },
    { question: "A menu item is missing.", answer: "Your role does not include it. Ask your workspace owner to change your role in Team." },
    { question: "Do workers pay anything?", answer: "No. Workers are never charged for selection, an offer, visa processing or joining." },
  ],
};

// ---------------------------------------------------------------------------
// Partner Portal (recruitment partners)
// ---------------------------------------------------------------------------

const RECRUITER: PortalGuide = {
  portal: "recruiter",
  title: "How to use the Partner Portal",
  intro: "Work on requirements Venkat Sai assigns to your agency, submit consenting candidates and follow them to placement.",
  searchExample: "submit",
  quickSteps: [
    {
      title: "Get your agency verified",
      description: "Add your recruitment licence so we can assign requirements.",
      href: "/recruiter/profile/verification",
      icon: BadgeCheck,
      permission: "partner.profile.manage",
    },
    {
      title: "Open an assigned requirement",
      description: "Read the target, limits and your commission terms.",
      href: "/recruiter/requirements",
      icon: ClipboardList,
      permission: "partner.requirements.view",
    },
    {
      title: "Submit a candidate",
      description: "From the requirement page, with the candidate's consent.",
      href: "/recruiter/requirements",
      icon: Inbox,
      permission: "partner.candidates.submit",
    },
    {
      title: "Follow your submissions",
      description: "Our review, feedback and hiring progress.",
      href: "/recruiter/submissions",
      icon: Target,
      permission: "partner.submissions.view",
    },
    {
      title: "Check settlements",
      description: "Commission owed for your placements.",
      href: "/recruiter/settlements",
      icon: Wallet,
      permission: "partner.settlements.view",
    },
  ],
  sections: [
    {
      id: "verification",
      topic: "Agency profile and verification",
      summary: "Your registered details and recruitment licences.",
      icon: BadgeCheck,
      permission: "partner.profile.manage",
      steps: [
        "Open Agency profile and fill in your registered details, services and territories.",
        "Add your Recruiting Agent registration or the licence from your country, with a scan.",
        "Submit for verification. You receive requirements once Venkat Sai has checked it.",
      ],
      links: [
        { label: "Agency profile", href: "/recruiter/profile" },
        { label: "Verification", href: "/recruiter/profile/verification" },
      ],
    },
    {
      id: "requirements",
      topic: "Assigned requirements",
      summary: "Only the requirements Venkat Sai assigns to you.",
      icon: ClipboardList,
      permission: "partner.requirements.view",
      steps: [
        "Open Assigned requirements to see targets, submission limits and your commission terms.",
        "Open one to read the instructions and the target job.",
        "Tap Submit a candidate to send a consenting candidate.",
      ],
      links: [{ label: "Assigned requirements", href: "/recruiter/requirements" }],
    },
    {
      id: "submissions",
      topic: "Submissions and your candidate pool",
      summary: "Everyone you submitted, with our feedback.",
      icon: Inbox,
      permission: ["partner.submissions.view", "partner.candidates.submit"],
      steps: [
        "Submissions shows Venkat Sai's review, feedback and hiring progress for each candidate.",
        "My candidates is your pool. Submit someone again to another requirement while their consent is in place.",
        "Interviews lists interview and trade-test dates. Help your candidates prepare and attend.",
      ],
      links: [
        { label: "Submissions", href: "/recruiter/submissions" },
        { label: "My candidates", href: "/recruiter/candidates" },
        { label: "Interviews", href: "/recruiter/interviews" },
      ],
      faqs: [
        { question: "Can I ask a candidate for a fee?", answer: "Never. Your commission is paid by Venkat Sai after the conditions are met. Candidates are never charged." },
      ],
    },
    {
      id: "code-of-conduct",
      topic: "Code of conduct",
      summary: "The rules every sourcing partner member accepts before submitting candidates.",
      icon: ShieldCheck,
      permission: "partner.candidates.submit",
      feature: "ops.partner_trust",
      steps: [
        "Open Code of conduct and read every point.",
        "Type your full name, tick the box and accept. Each member of your agency accepts for themselves.",
        "When Venkat Sai publishes a new version, you accept it again before your next submission.",
      ],
      links: [{ label: "Code of conduct", href: "/recruiter/conduct" }],
    },
    {
      id: "submission-tracker",
      topic: "Submission tracker",
      summary: "Where each candidate you submitted is now, from submitted to departed.",
      icon: ListChecks,
      permission: "partner.submissions.view",
      feature: "partner.submission_tracker",
      steps: [
        "Open Submission tracker in the menu. Each row shows the candidate, the requirement and the stage.",
        "Filter by stage or requirement. Venkat Sai's feedback to you shows with the row.",
      ],
      links: [{ label: "Submission tracker", href: "/recruiter/tracker" }],
    },
    {
      id: "documents",
      topic: "Documents for mobilisation",
      summary: "Papers needed when a candidate you placed is getting ready to travel.",
      icon: FileText,
      permission: "partner.documents.manage",
      feature: "partner.documents",
      steps: ["When a placed candidate starts mobilisation, the needed documents are listed here.", "Upload each one from the candidate's page."],
      links: [{ label: "Documents", href: "/recruiter/documents" }],
    },
    {
      id: "money",
      topic: "Performance, settlements and billing",
      summary: "Your results and the commission Venkat Sai owes you.",
      icon: Wallet,
      permission: ["partner.performance.view", "partner.settlements.view", "partner.billing.manage"],
      steps: [
        "Performance: live figures from your submissions. Choose a period to compare.",
        "Settlements: commission grouped by period and currency. Raise a query if something looks wrong.",
        "Billing: invoices, payments and billing details.",
      ],
      links: [
        { label: "Performance", href: "/recruiter/performance" },
        { label: "Settlements", href: "/recruiter/settlements" },
        { label: "Billing", href: "/recruiter/billing" },
      ],
    },
    {
      id: "team",
      topic: "Team and announcements",
      summary: "Your colleagues, and news you want candidates to see.",
      icon: Users,
      permission: ["partner.team.manage", "partner.profile.manage"],
      steps: [
        "Team: invite colleagues and give each the right role.",
        "Announcements: ask Venkat Sai to share a registration drive or trade-test day. Each one is reviewed. Never ask candidates to pay.",
      ],
      links: [
        { label: "Team", href: "/recruiter/team" },
        { label: "Announcements", href: "/recruiter/announcements" },
      ],
    },
    {
      id: "messages-support",
      topic: "Messages and support",
      summary: "Talk to the Venkat Sai team.",
      icon: MessageSquare,
      steps: ["Messages: quick questions about an assignment.", "Support: raise a request for anything that needs tracking."],
      links: [
        { label: "Messages", href: "/recruiter/messages" },
        { label: "Support", href: "/recruiter/support" },
        { label: "New support request", href: "/recruiter/support/new" },
      ],
    },
  ],
  faqs: [
    { question: "Why do I see no requirements?", answer: "Your agency must be verified, and Venkat Sai must assign a requirement to you. You only see what is assigned to you." },
    { question: "Will the employer know which agency sent a candidate?", answer: "No. Venkat Sai presents candidates to employers; your agency's name and terms stay private." },
    { question: "A menu item is missing.", answer: "Your role does not include it. Ask your workspace owner to change your role in Team." },
  ],
};

// ---------------------------------------------------------------------------
// Institution Portal (training institutions)
// ---------------------------------------------------------------------------

const INSTITUTION: PortalGuide = {
  portal: "institution",
  title: "How to use the Institution Portal",
  intro: "Publish courses, run batches, record attendance and results, issue certificates and help your learners get placed.",
  searchExample: "attendance",
  quickSteps: [
    {
      title: "Complete your profile",
      description: "Verified institutions build trust with learners and employers.",
      href: "/institution/profile",
      icon: Building2,
      permission: "institution.profile.manage",
    },
    { title: "Add a course", description: "Syllabus, fees, eligibility and what learners earn.", href: "/institution/courses/new", icon: BookOpen, permission: "institution.courses.manage" },
    {
      title: "Schedule a batch",
      description: "Dates, seats and venue; open it for enrolment.",
      href: "/institution/batches/new",
      icon: CalendarClock,
      permission: "institution.batches.manage",
    },
    { title: "Manage students", description: "Confirm applicants and take attendance.", href: "/institution/students", icon: Users, permission: "institution.students.manage" },
    { title: "Issue certificates", description: "For learners who completed a course.", href: "/institution/certificates", icon: Award, permission: "institution.certificates.issue" },
  ],
  sections: [
    {
      id: "profile",
      topic: "Profile and verification",
      summary: "Your details, documents and verification.",
      icon: Building2,
      permission: "institution.profile.manage",
      steps: [
        "Open Profile and fill in your details, logo and cover image.",
        "Upload your documents and submit them for verification.",
        "Venkat Sai checks them and tells you the result.",
      ],
      links: [{ label: "Profile", href: "/institution/profile" }],
    },
    {
      id: "courses",
      topic: "Courses",
      summary: "Your course catalogue.",
      icon: BookOpen,
      permission: "institution.courses.manage",
      steps: [
        "Open Courses and tap New course. Describe the duration, eligibility, fees and exactly what learners earn.",
        "Add at least one module to the syllabus.",
        "Submit it. Courses are published after Venkat Sai reviews them.",
      ],
      links: [
        { label: "Courses", href: "/institution/courses" },
        { label: "New course", href: "/institution/courses/new" },
      ],
    },
    {
      id: "batches-students",
      topic: "Batches, students and attendance",
      summary: "Run each batch from enrolment to completion.",
      icon: CalendarClock,
      permission: ["institution.batches.manage", "institution.students.manage"],
      steps: [
        "Open Batches and tap Schedule a batch. Set the dates, seats and venue.",
        "Open the batch for enrolment once the course is published. Learners apply from your course page.",
        "Students: confirm learners while seats are free, or put them on the waitlist.",
        "Take attendance on your phone in class from the batch page.",
      ],
      links: [
        { label: "Batches", href: "/institution/batches" },
        { label: "Schedule a batch", href: "/institution/batches/new" },
        { label: "Students", href: "/institution/students" },
      ],
    },
    {
      id: "assessments-certificates",
      topic: "Assessments and certificates",
      summary: "Tests, scores and certificates.",
      icon: ClipboardCheck,
      permission: ["institution.assessments.manage", "institution.certificates.issue"],
      steps: [
        "Add theory tests, practicals, vivas or projects to a batch, then enter each learner's score.",
        "Calculate results on the batch's assessments tab.",
        "Issue a certificate to each learner who completed. Anyone can check it on the public verification page.",
        "Revoke a certificate only if it was issued in error. The learner is told why.",
      ],
      links: [
        { label: "Assessments", href: "/institution/assessments" },
        { label: "Certificates", href: "/institution/certificates" },
      ],
    },
    {
      id: "placements",
      topic: "Placements",
      summary: "Campus drives, internships and where your learners were placed.",
      icon: Target,
      permission: "institution.placements.manage",
      feature: "institution.placements",
      steps: [
        "Create a drive or programme with a host employer, dates and stipend, then open it for applications.",
        "Record each placement with the offer or appointment letter. Venkat Sai verifies outcomes before they count publicly.",
        "Learners are never charged to register or be placed.",
      ],
      links: [{ label: "Placements", href: "/institution/placements" }],
    },
    {
      id: "drive-requests",
      topic: "Ask for a campus drive",
      summary: "Ask Venkat Sai to hold a campus drive for your students and follow the answer.",
      icon: CalendarDays,
      permission: "institution.placements.manage",
      feature: "institution.drive_requests",
      steps: [
        "Open Drive requests and fill in Request a drive: the trades or courses, how many students and the dates that suit you.",
        "When Venkat Sai schedules it, the drive appears in Placements and you get a message. If it is declined, the reason is shown.",
        "Venkat Sai may share the results of the students who agreed to share them. Students never pay anything.",
      ],
      links: [{ label: "Drive requests", href: "/institution/drive-requests" }],
    },
    {
      id: "reports",
      topic: "Reports",
      summary: "Completion, pass and placement rates from your live records.",
      icon: Gauge,
      permission: "institution.reports.view",
      feature: "institution.reports",
      steps: ["Open Reports to see completion, pass and placement rates.", "Learners whose outcome is not decided yet are left out of the rates."],
      links: [{ label: "Reports", href: "/institution/reports" }],
    },
    {
      id: "team-billing",
      topic: "Team, announcements and billing",
      summary: "Coordinators, instructors, news and invoices.",
      icon: Users,
      permission: ["institution.team.manage", "institution.profile.manage", "institution.billing.manage"],
      steps: [
        "Team: invite coordinators, instructors and placement officers with the right role.",
        "Announcements: ask Venkat Sai to share admissions, new batches or open days. Each one is reviewed.",
        "Billing: invoices, payments and billing details.",
      ],
      links: [
        { label: "Team", href: "/institution/team" },
        { label: "Announcements", href: "/institution/announcements" },
        { label: "Billing", href: "/institution/billing" },
      ],
    },
    {
      id: "messages-support",
      topic: "Messages and support",
      summary: "Talk to the Venkat Sai team.",
      icon: MessageSquare,
      steps: ["Messages: quick questions to the Venkat Sai team.", "Support: raise a request for anything that needs tracking."],
      links: [
        { label: "Messages", href: "/institution/messages" },
        { label: "Support", href: "/institution/support" },
        { label: "New support request", href: "/institution/support/new" },
      ],
    },
  ],
  faqs: [
    { question: "Why is my course not in the catalogue?", answer: "Courses are published after Venkat Sai reviews them. Add at least one module and submit it." },
    { question: "An instructor cannot take attendance.", answer: "Add them to the batch's team, or give them a role that includes batches." },
    { question: "A menu item is missing.", answer: "Your role does not include it. Ask your workspace owner to change your role in Team." },
  ],
};

export const PORTAL_GUIDES: Record<GuidePortalKey, PortalGuide> = {
  admin: ADMIN,
  talent: TALENT,
  employer: EMPLOYER,
  agency: AGENCY,
  recruiter: RECRUITER,
  institution: INSTITUTION,
};

/**
 * Whether a viewer holding `permissions` may see an item. `null` means "do not filter" (the People Portal has
 * no role permissions). Items without a permission always show.
 */
export function canSeeGuideItem(permission: GuidePermission | undefined, permissions: readonly string[] | ReadonlySet<string> | null): boolean {
  if (!permission || permissions === null) return true;
  const has = (key: string) => (permissions instanceof Set ? permissions.has(key) : (permissions as readonly string[]).includes(key));
  return typeof permission === "string" ? has(permission) : permission.some(has);
}

/**
 * The guide of `portal` with steps, sections and section links the viewer cannot use left out. `features` (the switches
 * that are on) also leaves out sections whose `feature` is off; null keeps every section.
 */
export function guideFor(
  portal: GuidePortalKey,
  permissions: readonly string[] | ReadonlySet<string> | null = null,
  features: ReadonlySet<FeatureKey> | null = null,
): PortalGuide {
  const guide = PORTAL_GUIDES[portal];
  return {
    ...guide,
    quickSteps: guide.quickSteps.filter((step) => canSeeGuideItem(step.permission, permissions)),
    sections: guide.sections
      .filter((section) => canSeeGuideItem(section.permission, permissions) && (!section.feature || features === null || features.has(section.feature)))
      .map((section) => ({ ...section, links: section.links.filter((link) => canSeeGuideItem(link.permission, permissions)) })),
  };
}

/** Every href in every guide (tests check them against the app's routes). */
export function allGuideHrefs(): { portal: GuidePortalKey; href: string }[] {
  return (Object.keys(PORTAL_GUIDES) as GuidePortalKey[]).flatMap((portal) => {
    const guide = PORTAL_GUIDES[portal];
    return [
      ...guide.quickSteps.map((s) => ({ portal, href: s.href })),
      ...guide.sections.flatMap((s) => s.links.map((l) => ({ portal, href: l.href }))),
      { portal, href: PORTAL_HELP_HREF[portal] },
    ];
  });
}

