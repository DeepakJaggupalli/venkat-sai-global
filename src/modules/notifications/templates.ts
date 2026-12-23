/**
 * Code default templates — one per event in events.ts (client-safe data; TypeScript enforces completeness).
 * Admins override them per channel and language at /admin/notifications/templates (notification_templates);
 * an active override for (event, channel, locale) wins, then the English override, then these defaults.
 *
 * Syntax: see render.ts — {{key}}, {{#key}}…{{/key}} (only when present), {{^key}}…{{/key}} (only when absent),
 * Markdown-lite bodies. Values the dispatcher always provides:
 *   recipientName  display name of the recipient (empty for unnamed email / phone recipients)
 *   appName        "Venkat Sai Global"
 *   link           absolute URL of the notification link (when one was given)
 *   <key>Label     humanised copy of every snake_case string value (status "under_review" → statusLabel "Under review")
 * `forStaff: true` in `data` switches audience-aware templates (requirement.received, enquiry.received,
 * support.ticket_created, support.ticket_reply) to the staff wording.
 *
 * Copy rules: plain English, sentence case, no hype, no exclamation marks, no promises of jobs, visas or
 * outcomes, never ask candidates to pay.
 */
import { NOTIFICATION_EVENTS, type NotificationEvent } from "./events";

export type DefaultTemplate = {
  /** Email subject and in-app title. */
  subject: string;
  /** Markdown-lite body (email + in-app; SMS falls back to the subject when `sms` is absent). */
  body: string;
  /** Email button label (shown only when the notification has a link). */
  cta?: string;
  /** Short plain-text SMS version. */
  sms?: string;
  /** Example values for the admin preview — obviously sample data, never real people or companies. */
  sample: Record<string, string | number | boolean>;
};

const HELLO = "Hello{{#recipientName}} {{recipientName}}{{/recipientName}},";
const NO_FEES = "Venkat Sai Global never charges candidates to apply for a job, and no payment can guarantee a job, visa or placement.";

const S = {
  recipientName: "Recipient name",
  organizationName: "Sample organisation",
  jobTitle: "Sample job title",
  code: "VSG-XXX-000123",
  title: "Sample title",
  reason: "Sample reason entered by the reviewer.",
  time: "2026-11-07T10:30:00.000Z",
} as const;

/**
 * Typed as a partial map on purpose: other modules add event keys to events.ts independently, and a missing
 * template must never break the build. `templates.test.ts` fails when an event has no default template, and
 * `getDefaultTemplate()` falls back to a generic template built from the event label.
 */
export const DEFAULT_TEMPLATES: Partial<Record<NotificationEvent, DefaultTemplate>> = {
  // -------------------------------------------------------------------------
  // Account & security
  // -------------------------------------------------------------------------
  "account.welcome": {
    subject: "Welcome to Venkat Sai Global",
    body: `${HELLO}\n\nYour Venkat Sai Global account is ready. You can now complete your profile, discover opportunities, training and services, and manage everything from one place.\n\nIf you did not create this account, please contact our support team.`,
    cta: "Open your account",
    sample: { recipientName: S.recipientName },
  },
  "account.password_changed": {
    subject: "Your password was changed",
    body: `${HELLO}\n\nThe password for your Venkat Sai Global account was changed{{#time}} on {{time}}{{/time}}.\n\nIf you made this change, no action is needed. If you did not, reset your password straight away and contact our support team.`,
    cta: "Review account security",
    sample: { recipientName: S.recipientName, time: S.time },
  },
  "account.security_alert": {
    subject: "Security alert for your account",
    body: `${HELLO}\n\n{{#summary}}{{summary}}{{/summary}}{{^summary}}There was a security-related change on your Venkat Sai Global account.{{/summary}}\n\n{{#time}}- Time: {{time}}\n{{/time}}{{#device}}- Device: {{device}}\n{{/device}}\n\nIf this was you, no action is needed. If not, change your password and review your active sessions.`,
    cta: "Review account security",
    sample: { recipientName: S.recipientName, summary: "A new device signed in to your account.", time: S.time, device: "Chrome on Windows" },
  },
  "account.closed": {
    subject: "Your account has been closed",
    body: `${HELLO}\n\nYour Venkat Sai Global account has been closed{{#reason}}: {{reason}}{{/reason}}.\n\nIf you think this is a mistake, please contact our support team.`,
    sample: { recipientName: S.recipientName },
  },

  // -------------------------------------------------------------------------
  // Organisations
  // -------------------------------------------------------------------------
  "org.invitation": {
    subject: "Invitation to join {{organizationName}} on Venkat Sai Global",
    body: "Hello,\n\n{{#inviterName}}{{inviterName}} has invited you{{/inviterName}}{{^inviterName}}You have been invited{{/inviterName}} to join **{{organizationName}}** on Venkat Sai Global{{#roleName}} as {{roleName}}{{/roleName}}.\n\nUse the button below to accept the invitation{{#expiresAt}} before {{expiresAt}}{{/expiresAt}}. If you were not expecting it, you can ignore this email.",
    cta: "Accept invitation",
    sample: { inviterName: "Inviter name", organizationName: S.organizationName, roleName: "Recruiter", expiresAt: S.time },
  },
  "org.verification_submitted": {
    subject: "Verification submitted for {{organizationName}}",
    body: `${HELLO}\n\nWe have received the verification details for **{{organizationName}}**. Our team will review them and let you know the outcome.`,
    cta: "View verification status",
    sample: { recipientName: S.recipientName, organizationName: S.organizationName },
  },
  "org.verification_approved": {
    subject: "{{organizationName}} is now verified",
    body: `${HELLO}\n\n**{{organizationName}}** has been verified by Venkat Sai Global.`,
    cta: "Open your workspace",
    sample: { recipientName: S.recipientName, organizationName: S.organizationName },
  },
  "org.verification_rejected": {
    subject: "Verification not approved for {{organizationName}}",
    body: `${HELLO}\n\nWe could not verify **{{organizationName}}** with the details provided.{{#reason}}\n\nReason: {{reason}}{{/reason}}\n\nYou can review the details and submit them again.`,
    cta: "Review verification",
    sample: { recipientName: S.recipientName, organizationName: S.organizationName, reason: S.reason },
  },
  "org.verification_changes_requested": {
    subject: "Changes needed to verify {{organizationName}}",
    body: `${HELLO}\n\nOur team needs some changes before **{{organizationName}}** can be verified.{{#reason}}\n\nWhat to change: {{reason}}{{/reason}}`,
    cta: "Update verification details",
    sample: { recipientName: S.recipientName, organizationName: S.organizationName, reason: S.reason },
  },
  "org.verification_expiring": {
    subject: "Verification for {{organizationName}} is expiring",
    body: `${HELLO}\n\n{{#itemName}}{{itemName}}{{/itemName}}{{^itemName}}The verification{{/itemName}} for **{{organizationName}}** expires{{#expiresOn}} on {{expiresOn}}{{/expiresOn}}{{^expiresOn}} soon{{/expiresOn}}. Please provide current documents to keep your verified status.`,
    cta: "Renew verification",
    sample: { recipientName: S.recipientName, organizationName: S.organizationName, itemName: "Trade licence", expiresOn: "2026-12-31" },
  },
  "org.member_added": {
    subject: "{{#memberName}}{{memberName}}{{/memberName}}{{^memberName}}A new member{{/memberName}} joined {{organizationName}}",
    body: "{{#memberName}}{{memberName}}{{/memberName}}{{^memberName}}A new team member{{/memberName}} has joined **{{organizationName}}**{{#roleName}} as {{roleName}}{{/roleName}}.",
    cta: "View team",
    sample: { memberName: "Member name", organizationName: S.organizationName, roleName: "Recruiter" },
  },

  // -------------------------------------------------------------------------
  // Jobs
  // -------------------------------------------------------------------------
  "job.submitted": {
    subject: "Job submitted for review: {{jobTitle}}",
    body: "**{{jobTitle}}**{{#code}} ({{code}}){{/code}} has been submitted for review. You will be notified when it is approved or if changes are needed.",
    cta: "View job",
    sample: { jobTitle: S.jobTitle, code: "VSG-JOB-000123" },
  },
  "job.approved": {
    subject: "Job published: {{jobTitle}}",
    body: "**{{jobTitle}}**{{#code}} ({{code}}){{/code}} has been approved and is now published.",
    cta: "View job",
    sample: { jobTitle: S.jobTitle, code: "VSG-JOB-000123" },
  },
  "job.rejected": {
    subject: "Job not approved: {{jobTitle}}",
    body: "**{{jobTitle}}**{{#code}} ({{code}}){{/code}} was not approved for publication.{{#reason}}\n\nReason: {{reason}}{{/reason}}",
    cta: "View job",
    sample: { jobTitle: S.jobTitle, code: "VSG-JOB-000123", reason: S.reason },
  },
  "job.changes_requested": {
    subject: "Changes needed: {{jobTitle}}",
    body: "**{{jobTitle}}**{{#code}} ({{code}}){{/code}} needs changes before it can be published.{{#reason}}\n\nWhat to change: {{reason}}{{/reason}}",
    cta: "Edit job",
    sample: { jobTitle: S.jobTitle, code: "VSG-JOB-000123", reason: S.reason },
  },
  "job.closing_soon": {
    subject: "Closing soon: {{jobTitle}}",
    body: "**{{jobTitle}}**{{#code}} ({{code}}){{/code}} closes{{#closesOn}} on {{closesOn}}{{/closesOn}}{{^closesOn}} soon{{/closesOn}}. Extend the deadline if you are still hiring.",
    cta: "View job",
    sample: { jobTitle: S.jobTitle, code: "VSG-JOB-000123", closesOn: "2026-11-30" },
  },
  "job.alert_digest": {
    subject: "New jobs matching {{#alertName}}{{alertName}}{{/alertName}}{{^alertName}}your job alert{{/alertName}}",
    body: `${HELLO}\n\nThere are new jobs that match your job alert{{#alertName}} "{{alertName}}"{{/alertName}}.{{#count}} New matches: {{count}}.{{/count}}{{#jobList}}\n\n{{jobList}}{{/jobList}}\n\nYou can change or pause this alert at any time.`,
    cta: "View matching jobs",
    sample: { recipientName: S.recipientName, alertName: "Sample alert", count: 3 },
  },

  // -------------------------------------------------------------------------
  // Applications
  // -------------------------------------------------------------------------
  "application.submitted": {
    subject: "Application submitted{{#jobTitle}}: {{jobTitle}}{{/jobTitle}}",
    body: `${HELLO}\n\nYour application{{#jobTitle}} for **{{jobTitle}}**{{/jobTitle}} has been submitted{{#code}} (reference {{code}}){{/code}}. You can follow its progress in the People Portal.\n\n${NO_FEES}`,
    cta: "Track your application",
    sample: { recipientName: S.recipientName, jobTitle: S.jobTitle, code: "VSG-APP-000123" },
  },
  "application.status_changed": {
    subject: "Update on your application{{#jobTitle}}: {{jobTitle}}{{/jobTitle}}",
    body: `${HELLO}\n\nThere is an update on your application{{#jobTitle}} for **{{jobTitle}}**{{/jobTitle}}{{#code}} ({{code}}){{/code}}.{{#status}}\n\nCurrent status: **{{status}}**{{/status}}{{#note}}\n\n{{note}}{{/note}}`,
    cta: "View application",
    sample: { recipientName: S.recipientName, jobTitle: S.jobTitle, code: "VSG-APP-000123", status: "Shortlisted" },
  },
  "application.withdrawn": {
    subject: "Application withdrawn{{#jobTitle}}: {{jobTitle}}{{/jobTitle}}",
    body: "Your application{{#jobTitle}} for **{{jobTitle}}**{{/jobTitle}}{{#code}} ({{code}}){{/code}} has been withdrawn.",
    cta: "View applications",
    sample: { jobTitle: S.jobTitle, code: "VSG-APP-000123" },
  },
  "application.received": {
    subject: "New application{{#jobTitle}} for {{jobTitle}}{{/jobTitle}}",
    body: "A new application{{#code}} ({{code}}){{/code}} has been received{{#jobTitle}} for **{{jobTitle}}**{{/jobTitle}}{{#candidateName}} from {{candidateName}}{{/candidateName}}.",
    cta: "Review application",
    sample: { jobTitle: S.jobTitle, code: "VSG-APP-000123", candidateName: "Candidate name" },
  },

  // -------------------------------------------------------------------------
  // Interviews & assessments
  // -------------------------------------------------------------------------
  "interview.scheduled": {
    subject: "Interview scheduled{{#jobTitle}}: {{jobTitle}}{{/jobTitle}}",
    body: `${HELLO}\n\nAn interview has been scheduled{{#jobTitle}} for **{{jobTitle}}**{{/jobTitle}}.\n\n{{#roundName}}- Round: {{roundName}}\n{{/roundName}}{{#startsAt}}- When: {{startsAt}}\n{{/startsAt}}{{#modeLabel}}- Format: {{modeLabel}}\n{{/modeLabel}}{{#location}}- Where: {{location}}\n{{/location}}\n\nPlease confirm your attendance in the portal.`,
    cta: "View interview details",
    sms: "Venkat Sai Global: interview scheduled{{#jobTitle}} for {{jobTitle}}{{/jobTitle}}{{#startsAt}} on {{startsAt}}{{/startsAt}}.{{#link}} Details: {{link}}{{/link}}",
    sample: { recipientName: S.recipientName, jobTitle: S.jobTitle, roundName: "Technical round", startsAt: S.time, mode: "video", location: "Online" },
  },
  "interview.rescheduled": {
    subject: "Interview rescheduled{{#jobTitle}}: {{jobTitle}}{{/jobTitle}}",
    body: `${HELLO}\n\nYour interview{{#jobTitle}} for **{{jobTitle}}**{{/jobTitle}} has been moved to a new time.\n\n{{#roundName}}- Round: {{roundName}}\n{{/roundName}}{{#startsAt}}- New time: {{startsAt}}\n{{/startsAt}}{{#modeLabel}}- Format: {{modeLabel}}\n{{/modeLabel}}{{#location}}- Where: {{location}}\n{{/location}}\n\nPlease confirm the new time in the portal.`,
    cta: "View interview details",
    sms: "Venkat Sai Global: interview rescheduled{{#jobTitle}} for {{jobTitle}}{{/jobTitle}}{{#startsAt}} to {{startsAt}}{{/startsAt}}.{{#link}} Details: {{link}}{{/link}}",
    sample: { recipientName: S.recipientName, jobTitle: S.jobTitle, startsAt: S.time, mode: "in_person", location: "Sample venue" },
  },
  "interview.cancelled": {
    subject: "Interview cancelled{{#jobTitle}}: {{jobTitle}}{{/jobTitle}}",
    body: `${HELLO}\n\nYour interview{{#jobTitle}} for **{{jobTitle}}**{{/jobTitle}}{{#startsAt}} on {{startsAt}}{{/startsAt}} has been cancelled.{{#reason}}\n\nReason: {{reason}}{{/reason}}`,
    cta: "View details",
    sms: "Venkat Sai Global: interview cancelled{{#jobTitle}} for {{jobTitle}}{{/jobTitle}}{{#startsAt}} on {{startsAt}}{{/startsAt}}.",
    sample: { recipientName: S.recipientName, jobTitle: S.jobTitle, startsAt: S.time },
  },
  "interview.reminder": {
    subject: "Reminder: interview{{#startsAt}} on {{startsAt}}{{/startsAt}}",
    body: `${HELLO}\n\nThis is a reminder of your interview{{#jobTitle}} for **{{jobTitle}}**{{/jobTitle}}{{#startsAt}} on {{startsAt}}{{/startsAt}}.{{#location}}\n\nWhere: {{location}}{{/location}}`,
    cta: "View interview details",
    sms: "Venkat Sai Global reminder: interview{{#jobTitle}} for {{jobTitle}}{{/jobTitle}}{{#startsAt}} on {{startsAt}}{{/startsAt}}.",
    sample: { recipientName: S.recipientName, jobTitle: S.jobTitle, startsAt: S.time },
  },
  "interview.response_received": {
    subject: "Interview response{{#candidateName}} from {{candidateName}}{{/candidateName}}{{#jobTitle}}: {{jobTitle}}{{/jobTitle}}",
    body: "{{#candidateName}}{{candidateName}}{{/candidateName}}{{^candidateName}}The candidate{{/candidateName}} has responded to the interview invitation{{#jobTitle}} for **{{jobTitle}}**{{/jobTitle}}{{#startsAt}} ({{startsAt}}){{/startsAt}}.{{#response}}\n\nResponse: **{{responseLabel}}**{{/response}}{{#note}}\n\n{{note}}{{/note}}",
    cta: "View interview",
    sample: { candidateName: "Candidate name", jobTitle: S.jobTitle, startsAt: S.time, response: "confirmed" },
  },
  "assessment.scheduled": {
    subject: "Assessment scheduled{{#assessmentName}}: {{assessmentName}}{{/assessmentName}}",
    body: `${HELLO}\n\nAn assessment has been scheduled for you{{#assessmentName}}: **{{assessmentName}}**{{/assessmentName}}.\n\n{{#scheduledAt}}- When: {{scheduledAt}}\n{{/scheduledAt}}{{#centreName}}- Where: {{centreName}}\n{{/centreName}}{{#address}}- Address: {{address}}\n{{/address}}\n\nPlease bring a valid photo ID.`,
    cta: "View assessment details",
    sms: "Venkat Sai Global: assessment scheduled{{#assessmentName}} ({{assessmentName}}){{/assessmentName}}{{#scheduledAt}} on {{scheduledAt}}{{/scheduledAt}}.",
    sample: { recipientName: S.recipientName, assessmentName: "Practical trade test", scheduledAt: S.time, centreName: "Sample assessment centre" },
  },
  "assessment.result": {
    subject: "Your assessment result is available",
    body: `${HELLO}\n\nThe result of your assessment{{#assessmentName}} **{{assessmentName}}**{{/assessmentName}} is now available. Sign in to see it and any next steps.`,
    cta: "View result",
    sample: { recipientName: S.recipientName, assessmentName: "Practical trade test" },
  },

  // -------------------------------------------------------------------------
  // Offers & placement
  // -------------------------------------------------------------------------
  "offer.issued": {
    subject: "Offer received{{#jobTitle}}: {{jobTitle}}{{/jobTitle}}",
    body: `${HELLO}\n\nYou have received an offer{{#jobTitle}} for **{{jobTitle}}**{{/jobTitle}}{{#organizationName}} from {{organizationName}}{{/organizationName}}.{{#expiresAt}} Please respond by {{expiresAt}}.{{/expiresAt}}\n\nReview the offer details carefully before you respond. ${NO_FEES}`,
    cta: "Review offer",
    sample: { recipientName: S.recipientName, jobTitle: S.jobTitle, organizationName: S.organizationName, expiresAt: S.time },
  },
  "offer.responded": {
    subject: "Offer {{#responseLabel}}{{responseLabel}}{{/responseLabel}}{{^responseLabel}}response{{/responseLabel}}{{#jobTitle}}: {{jobTitle}}{{/jobTitle}}",
    body: "{{#candidateName}}{{candidateName}}{{/candidateName}}{{^candidateName}}The candidate{{/candidateName}} has {{#response}}{{response}}{{/response}}{{^response}}responded to{{/response}} the offer{{#jobTitle}} for **{{jobTitle}}**{{/jobTitle}}{{#code}} ({{code}}){{/code}}.",
    cta: "View offer",
    sample: { candidateName: "Candidate name", response: "accepted", jobTitle: S.jobTitle, code: "VSG-OFR-000123" },
  },
  "placement.mobilisation_update": {
    subject: "Update on your joining process",
    body: `${HELLO}\n\nThere is an update on your joining and travel process{{#status}}: **{{status}}**{{/status}}.{{#note}}\n\n{{note}}{{/note}}`,
    cta: "View details",
    sample: { recipientName: S.recipientName, status: "Visa processing" },
  },
  "placement.joined": {
    subject: "Joining confirmed{{#candidateName}}: {{candidateName}}{{/candidateName}}",
    body: "{{#candidateName}}{{candidateName}}{{/candidateName}}{{^candidateName}}The candidate{{/candidateName}} has joined{{#jobTitle}} as {{jobTitle}}{{/jobTitle}}{{#joinedOn}} on {{joinedOn}}{{/joinedOn}}.",
    cta: "View placement",
    sample: { candidateName: "Candidate name", jobTitle: S.jobTitle, joinedOn: "2026-11-01" },
  },
  // Staff only (in-app): no worker name, phone number or file name (src/modules/travel-documents).
  "mobilisation.document_submitted": {
    subject: "Travel document to check{{#item}}: {{item}}{{/item}}{{#mobilisationCode}} ({{mobilisationCode}}){{/mobilisationCode}}",
    body: "The {{by}} sent {{#item}}**{{item}}**{{/item}}{{^item}}a checklist item{{/item}}{{#jobTitle}} for {{jobTitle}}{{/jobTitle}}. Open the mobilisation record, check it, then verify it or return it with a reason the worker will see.",
    cta: "Open the mobilisation record",
    sample: { mobilisationCode: "VSG-MOB-000123", item: "Passport valid for travel", jobTitle: S.jobTitle, by: "worker" },
  },
  // Document request links (src/modules/document-requests): reference codes and counts only. The person's page
  // shows the items and any reason; links to the People Portal need sign-in. No fee wording: candidates never pay.
  "document_request.created": {
    subject: "Documents we need from you ({{code}})",
    body: `${HELLO}\n\nOur recruitment team asked you for **{{itemCount}}** document(s) for reference **{{code}}**. Open the page to see the list and upload one file for each item. Photos from your phone are fine.\n\nWe never charge candidates for a job, a visa or a trade test.`,
    cta: "See the documents",
    sample: { recipientName: S.recipientName, code: "VSG-DRQ-000123", itemCount: 3 },
  },
  "document_request.uploaded": {
    subject: "Document to review ({{code}})",
    body: "A person sent a document for request **{{code}}**. Documents waiting for review on this request: **{{itemsWaiting}}**. Open the request to accept it, ask again with a reason the person will see, or mark it as not needed.",
    cta: "Open the request",
    sample: { code: "VSG-DRQ-000123", itemsWaiting: 2 },
  },
  "document_request.ask_again": {
    subject: "Please send a document again ({{code}})",
    body: `${HELLO}\n\nOur team checked a document you sent for reference **{{code}}** and needs it again. The reason is shown on the page next to the document.\n\nWe never charge candidates for a job, a visa or a trade test.`,
    cta: "See what to send",
    sample: { recipientName: S.recipientName, code: "VSG-DRQ-000123" },
  },
  "document_request.reminder": {
    subject: "Reminder: documents for {{code}}",
    body: `${HELLO}\n\nWe are still waiting for **{{itemsNeeded}}** document(s) for reference **{{code}}**. Open the page to upload them before the link stops working.\n\nWe never charge candidates for a job, a visa or a trade test.`,
    cta: "Send the documents",
    sample: { recipientName: S.recipientName, code: "VSG-DRQ-000123", itemsNeeded: 2 },
  },

  // -------------------------------------------------------------------------
  // Workforce requirements
  // -------------------------------------------------------------------------
  "requirement.received": {
    subject: "{{#forStaff}}New workforce requirement {{code}}{{/forStaff}}{{^forStaff}}We received your workforce requirement {{code}}{{/forStaff}}",
    body: `{{#forStaff}}A workforce requirement has been submitted{{#organizationName}} by **{{organizationName}}**{{/organizationName}}.\n\n- Reference: {{code}}\n- Title: {{title}}{{#totalPositions}}\n- Positions: {{totalPositions}}{{/totalPositions}}{{#countryName}}\n- Country of work: {{countryName}}{{/countryName}}{{#sourceLabel}}\n- Received via: {{sourceLabel}}{{/sourceLabel}}{{/forStaff}}{{^forStaff}}${HELLO}\n\nThank you for your workforce requirement **{{title}}**. Your reference is **{{code}}**. Our team will review it and contact you about the next steps.{{/forStaff}}`,
    cta: "View requirement",
    sample: { forStaff: true, organizationName: S.organizationName, code: "VSG-REQ-000123", title: "Sample requirement", totalPositions: 20, countryName: "Sample country", source: "public_form" },
  },
  // Staff only: no flag details and no worker names (src/modules/employer-watch).
  "employer_watch.changed": {
    subject: "{{#cleared}}Do not send cleared{{/cleared}}{{^cleared}}Do not send{{/cleared}}{{#employerName}}: {{employerName}}{{/employerName}}",
    body: "{{^cleared}}**{{#employerName}}{{employerName}}{{/employerName}}{{^employerName}}An employer{{/employerName}}** is now marked **Do not send** on the employer watch list{{#reason}} ({{reason}}){{/reason}}{{#byName}} by {{byName}}{{/byName}}. Your team cannot move workers forward for this employer until the flag is cleared, unless someone who can manage employers allows a worker or requirement with a reason. Check on any workers already with this employer.{{/cleared}}{{#cleared}}The **Do not send** flag on **{{#employerName}}{{employerName}}{{/employerName}}{{^employerName}}an employer{{/employerName}}**{{#reason}} ({{reason}}){{/reason}} was cleared{{#byName}} by {{byName}}{{/byName}}.{{/cleared}}\n\nInternal: never share the watch list with employers, partners or workers.",
    cta: "Open the watch list",
    sample: { employerName: S.organizationName, cleared: false, reason: "Unpaid wages", byName: "Staff name" },
  },
  // Staff only (partners.manage, src/modules/partner-trust): never the reporter's name, contacts or words, never sent to the partner.
  "partner_trust.money_reported": {
    subject: "Money demand reported{{#partnerName}}: {{partnerName}}{{/partnerName}}",
    body: "A report from the Verify our staff page{{#code}} ({{code}}){{/code}} is linked to the sourcing partner **{{#partnerName}}{{partnerName}}{{/partnerName}}{{^partnerName}}named in the report{{/partnerName}}**: the reporter chose this partner, or the number, email or ID they gave is on its check list.{{#paid}} The reporter says money was already paid, so the report is urgent.{{/paid}}\n\nNever tell the partner who reported. Call the reporter back on an office number first, then decide with the partnerships team what to do with the partner.",
    cta: "Open the report",
    sample: { partnerName: S.organizationName, code: "VSG-TKT-000123", paid: true, linkedBy: "chosen" },
  },
  "requirement.status_changed": {
    subject: "Update on requirement {{code}}",
    body: `{{#forStaff}}Workforce requirement **{{title}}** ({{code}}){{#organizationName}} from {{organizationName}}{{/organizationName}} is now **{{status}}**.{{/forStaff}}{{^forStaff}}${HELLO}\n\nThe status of your workforce requirement **{{title}}** ({{code}}) is now **{{status}}**.{{/forStaff}}{{#reason}}\n\n{{reason}}{{/reason}}`,
    cta: "View requirement",
    sample: { recipientName: S.recipientName, code: "VSG-REQ-000123", title: "Sample requirement", status: "Approved" },
  },
  "employer_papers.expiry_digest": {
    subject: "Employer papers expiring soon or expired: {{count}}",
    body: "Employer papers that expire soon{{#days}} (within {{days}} days){{/days}} or have just expired:\n\n{{items}}\n\nAsk the employer for renewed papers in good time. Open the requirements in the Command Centre (sign-in required).",
    cta: "Open requirements",
    sample: {
      count: 2,
      days: 30,
      items: "Demand letter (ref DL-0001), VSG-REQ-000123, Sample company: expires 2027-01-15 (in 12 days)\nPower of attorney, VSG-REQ-000124, Sample company: expired on 2026-12-01",
    },
  },
  "employer_shortlist.answered": {
    subject: "{{#employerName}}{{employerName}}{{/employerName}}{{^employerName}}The employer{{/employerName}} answered shortlist{{#code}} {{code}}{{/code}}",
    body: "{{#employerName}}{{employerName}}{{/employerName}}{{^employerName}}The employer{{/employerName}} sent answers on the shortlist{{#title}} **{{title}}**{{/title}}{{#code}} ({{code}}){{/code}}{{#requirementCode}} for {{requirementCode}}{{#requirementTitle}}, {{requirementTitle}}{{/requirementTitle}}{{/requirementCode}}.\n\n- Interview: {{interview}}\n- Maybe: {{maybe}}\n- Not suitable: {{notSuitable}}\n- Not answered yet: {{open}}{{#respondentName}}\n\nAnswered by {{respondentName}}{{#respondentRole}}, {{respondentRole}}{{/respondentRole}}.{{/respondentName}}\n\nOpen the shortlist in the Command Centre to read the notes and arrange interviews (sign-in required).",
    cta: "Open the shortlist",
    sample: {
      code: "VSG-SHL-000123",
      title: "TIG welders, first batch",
      requirementCode: "VSG-REQ-000123",
      requirementTitle: "Sample requirement",
      employerName: S.organizationName,
      interview: 2,
      maybe: 1,
      notSuitable: 1,
      open: 0,
      respondentName: "Respondent name",
      respondentRole: "Site manager",
    },
  },
  // Employer interviewer score sheets (src/modules/interview-scores): counts only, never names, scores or notes.
  "interview_scores.submitted": {
    subject: "{{#employerName}}{{employerName}}{{/employerName}}{{^employerName}}The employer{{/employerName}} scored people on {{slotCode}}",
    body: "{{#employerName}}{{employerName}}{{/employerName}}{{^employerName}}The employer{{/employerName}} saved interview scores for **{{slotTitle}}** ({{slotCode}}){{#date}} on {{date}}{{/date}}{{#requirementCode}}, requirement {{requirementCode}}{{/requirementCode}}.\n\n- Scored: {{scored}}\n- Selected: {{selected}}\n- Hold: {{hold}}\n- Not selected: {{notSelected}}\n- Not scored yet: {{notScored}}\n\nOpen the interview day in the Command Centre to apply the results (sign-in required).",
    cta: "Open the score sheets",
    sample: { slotCode: "VSG-SLT-000123", slotTitle: "Sample interview day", date: "Friday, 11 December 2026", employerName: S.organizationName, requirementCode: "VSG-REQ-000123", scored: 4, selected: 2, hold: 1, notSelected: 1, notScored: 2 },
  },
  "employer_shortlist.shared": {
    subject: "Candidates{{#requirementTitle}} for {{requirementTitle}}{{/requirementTitle}} from Venkat Sai Global",
    body: `${HELLO}\n\nWe have shortlisted {{#candidates}}{{candidates}}{{/candidates}}{{^candidates}}candidates{{/candidates}}{{#requirementTitle}} for **{{requirementTitle}}**{{/requirementTitle}}{{#requirementCode}} ({{requirementCode}}){{/requirementCode}}. On the private page you can see each candidate's trade, experience, Venkat Sai assessment notes and skill videos, download a PDF, and mark each one Interview, Maybe or Not suitable.\n\nThe link works{{#expiresOn}} until {{expiresOn}}{{/expiresOn}}{{^expiresOn}} for a limited time{{/expiresOn}}. Please do not forward it. We share contact details when you choose to interview.`,
    cta: "Open the shortlist",
    sample: { recipientName: S.recipientName, requirementCode: "VSG-REQ-000123", requirementTitle: "Sample requirement", candidates: "3 candidates", expiresOn: "31 Dec 2026" },
  },

  // -------------------------------------------------------------------------
  // Enquiries
  // -------------------------------------------------------------------------
  "enquiry.received": {
    subject: "{{#forStaff}}New enquiry {{code}}{{#typeLabel}} ({{typeLabel}}){{/typeLabel}}{{/forStaff}}{{^forStaff}}We received your enquiry {{code}}{{/forStaff}}",
    body: `{{#forStaff}}A new enquiry has been received{{#senderName}} from **{{senderName}}**{{/senderName}}{{#organizationName}} ({{organizationName}}){{/organizationName}}.\n\n- Reference: {{code}}{{#typeLabel}}\n- Type: {{typeLabel}}{{/typeLabel}}{{#subject}}\n- Subject: {{subject}}{{/subject}}{{/forStaff}}{{^forStaff}}${HELLO}\n\nThank you for contacting Venkat Sai Global. We have received your enquiry{{#subject}} "{{subject}}"{{/subject}} and our team will get back to you. Your reference is **{{code}}**.{{/forStaff}}`,
    cta: "Open enquiry",
    sms: "{{#forStaff}}New enquiry {{code}} received.{{/forStaff}}{{^forStaff}}Venkat Sai Global: we received your enquiry. Your reference is {{code}}.{{/forStaff}}",
    sample: { forStaff: true, senderName: "Sender name", organizationName: S.organizationName, code: "VSG-ENQ-000123", type: "employer", subject: "Sample subject" },
  },
  "cv.received": {
    subject: "New {{#cvMissing}}application{{/cvMissing}}{{^cvMissing}}CV{{/cvMissing}} {{code}}: {{trade}}{{#name}} - {{name}}{{/name}}",
    body: "{{#cvMissing}}A job application (without a CV file){{/cvMissing}}{{^cvMissing}}A CV{{/cvMissing}} has been sent through the website{{#name}} by **{{name}}**{{/name}}.\n\n- Reference: {{code}}\n- Trade: {{trade}}{{#phone}}\n- Mobile / WhatsApp: {{phone}}{{/phone}}{{#email}}\n- Email: {{email}}{{/email}}{{#abroad}}\n- Experience abroad: {{abroad}}{{/abroad}}{{#india}}\n- Experience in India: {{india}}{{/india}}{{#experienceYears}}\n- Experience: {{experienceYears}} years{{/experienceYears}}{{#countryName}}\n- Preferred country: {{countryName}}{{/countryName}}{{#passport}}\n- Passport: {{passport}}{{/passport}}{{#requirementTitle}}\n- Applied for: {{requirementTitle}}{{/requirementTitle}}{{#referralCode}}\n- Referred with code: {{referralCode}}{{/referralCode}}{{#cvMissing}}\n\nNo CV file yet: ask the candidate to send it on WhatsApp.{{/cvMissing}}\n\nOpen it in the Command Centre (sign-in required).",
    cta: "Open CV submissions",
    sample: { code: "VSG-CV-000123", name: "Candidate name", trade: "Sample trade", phone: "+91 90000 00000", email: "candidate@example.com", abroad: "5 years", india: "3 years", countryName: "Sample country", passport: "Yes", requirementTitle: "Sample requirement", referralCode: "SAMPLE12", cvMissing: false },
  },
  "booking.received": {
    subject: "New booking{{#code}} {{code}}{{/code}}{{#slotTitle}}: {{slotTitle}}{{/slotTitle}}{{#name}} - {{name}}{{/name}}",
    body: "A seat was booked on the website{{#name}} by **{{name}}**{{/name}}{{#organizationName}} for **{{organizationName}}**{{/organizationName}}.\n\n- Booking: {{code}}\n- For: {{slotTitle}}{{#slotCode}} ({{slotCode}}){{/slotCode}}{{#kind}}\n- Type: {{kind}}{{/kind}}{{#date}}\n- Date: {{date}}{{/date}}{{#time}}\n- Time: {{time}}{{/time}}{{#trade}}\n- Trade: {{trade}}{{/trade}}{{#seats}}\n- Seats: {{seats}}{{/seats}}{{#phone}}\n- Mobile / WhatsApp: {{phone}}{{/phone}}{{#seatsLeft}}\n- Seats still free: {{seatsLeft}}{{/seatsLeft}}\n\nOpen the booking list in the Command Centre (sign-in required).",
    cta: "Open bookings",
    sample: {
      code: "VSG-BKG-000123",
      name: "Candidate name",
      organizationName: S.organizationName,
      slotTitle: "Sample trade test",
      slotCode: "VSG-SLT-000123",
      kind: "Trade test",
      date: "Friday, 5 December 2026",
      time: "9:30 am",
      trade: "Sample trade",
      seats: 2,
      phone: "+91 90000 00000",
      seatsLeft: "8",
    },
  },
  // Staff only: no message text; phone numbers only in the business inbox copy (help-requests/alerts.ts).
  "help.requested": {
    subject: "{{#reminder}}Still waiting: {{/reminder}}Urgent help request{{#code}} {{code}}{{/code}}{{#kindText}}: {{kindText}}{{/kindText}}{{#name}} - {{name}}{{/name}}",
    body: "{{#reminder}}Nobody has taken this request yet. It was sent {{waiting}} ago.\n\n{{/reminder}}{{#update}}The worker pressed I need help again{{#kindChanged}} and changed the problem to {{kindText}}{{/kindChanged}}.\n\n{{/update}}A worker{{#name}}, **{{name}}**,{{/name}} pressed I need help{{#countryName}} in {{countryName}}{{/countryName}}.\n\n- Reference: {{code}}\n- Problem: {{kindText}}{{#trade}}\n- Trade: {{trade}}{{/trade}}{{#employer}}\n- Employer: {{employer}}{{/employer}}{{#via}}\n- Sent from: {{via}}{{/via}}{{#phone}}\n- Call: {{phone}}{{/phone}}{{#whatsapp}}\n- WhatsApp: {{whatsapp}}{{/whatsapp}}\n\nOpen it in the Command Centre (sign-in required), press Take it and contact the worker.",
    cta: "Open help request",
    sms: "Venkat Sai URGENT: {{#name}}{{name}}{{/name}}{{^name}}A worker{{/name}} needs help ({{kindText}}), {{code}}. Open Help requests in the Command Centre.",
    sample: { code: "VSG-HLP-000123", name: "Worker name", kindText: "Salary not paid", countryName: "Sample country", trade: "Sample trade", employer: S.organizationName, via: "Check-in link", phone: "+971 50 000 0000" },
  },
  // Returning workers (src/modules/returning-workers): staff alert and business inbox copy. Never the phone or the
  // worker's own note; contact goes through the logged WhatsApp button in the Command Centre.
  "returning.worker_back": {
    subject: "Worker back and looking for work{{#name}}: {{name}}{{/name}}{{#code}} ({{code}}){{/code}}",
    body: "A worker we placed{{#countryName}} in {{countryName}}{{/countryName}}{{#name}}, **{{name}}**,{{/name}} says in the People Portal that they are back and looking for a new job.\n\n{{#code}}- Reference: {{code}}\n{{/code}}{{#trade}}- Trade: {{trade}}\n{{/trade}}{{#availableFrom}}- Can start from: {{availableFrom}}\n{{/availableFrom}}{{#countries}}- Countries wanted: {{countries}}\n{{/countries}}{{#trades}}- Trades wanted: {{trades}}\n{{/trades}}\nOpen Returning workers in the Command Centre (sign-in required) to see their work history and contact them.",
    cta: "Open returning workers",
    sample: { code: "VSG-CV-000123", name: "Worker name", trade: "Sample trade", countryName: "Sample country", availableFrom: "5 Jan 2027", countries: "Sample country, Other country", trades: "Sample trade" },
  },
  "returning.contract_ending": {
    subject: "Your contract{{#countryName}} in {{countryName}}{{/countryName}} ends{{#endsOn}} on {{endsOn}}{{/endsOn}}{{^endsOn}} soon{{/endsOn}}",
    body: `${HELLO}\n\nYour contract{{#trade}} as {{trade}}{{/trade}}{{#countryName}} in {{countryName}}{{/countryName}} ends{{#endsOn}} on **{{endsOn}}**{{/endsOn}}{{^endsOn}} soon{{/endsOn}}. If you would like another job abroad, tell us when you can start and which countries you would like to work in, and we will look for matching requirements.\n\nIf you have already told us, or you are not looking, you can ignore this message. We never charge workers for a job.`,
    cta: "Tell us about your next job",
    sample: { recipientName: S.recipientName, endsOn: "5 Jan 2027", trade: "Sample trade", countryName: "Sample country" },
  },
  "returning.contracts_ending": {
    subject: "Worker contracts ending soon{{#count}}: {{count}}{{/count}}{{#days}} in the next {{days}} days{{/days}}",
    body: "{{#count}}**{{count}}**{{/count}}{{^count}}Some{{/count}} workers we placed have a contract that ends{{#days}} in the next {{days}} days{{/days}}{{^days}} soon{{/days}}.{{#withAccount}} {{withAccount}} of them have a People Portal account and got a reminder to tell us about their next job.{{/withAccount}}\n\nOpen the Coming back tab in Returning workers (sign-in required) and plan their next job with them.",
    cta: "Open returning workers",
    sample: { count: 3, days: 45, withAccount: 2 },
  },
  "documents.expiry_digest": {
    subject: "{{count}} passports or documents expiring soon",
    body: "These passports and documents reached an expiry reminder today (6, 3 or 1 month before they expire):\n\n{{items}}\n\nContact the candidates so they can renew in time. Open the lists in the Command Centre (sign-in required).",
    cta: "Open expiring passports",
    sample: { count: 2, items: "Passport, CV VSG-CV-000123, Candidate name: expires 2027-03-01 (6 months)\nCertificate, Candidate name: expires 2026-12-20 (1 month)" },
  },
  "documents.expiring": {
    subject: "Your {{document}} expires on {{expiresOn}}",
    body: `${HELLO}\n\nYour **{{document}}** expires on **{{expiresOn}}** (in about {{period}}). Many employers and embassies need a passport that is valid for at least 6 months, so please start the renewal in good time and update your details when you have the new one.\n\nIf you have already renewed it, you can ignore this message.`,
    cta: "Update my details",
    sms: "Venkat Sai Global: your {{document}} expires on {{expiresOn}}. Please renew it in time.",
    sample: { recipientName: S.recipientName, document: "passport", expiresOn: "2027-03-01", period: "6 months" },
  },
  "checkin.contract_problem": {
    subject: "Contract problem{{#name}}: {{name}}{{/name}}{{#code}} ({{code}}){{/code}}",
    body: "{{#name}}**{{name}}**{{/name}}{{^name}}A worker{{/name}}{{#trade}} ({{trade}}{{#employer}}, {{employer}}{{/employer}}{{#countryName}}, {{countryName}}{{/countryName}}){{/trade}} answered **{{answer}}** to \"Is your job and pay the same as your contract?\"{{#via}} ({{via}}){{/via}}.\n\nCall or WhatsApp the worker today, and talk to them before you contact the employer. Anything they wrote is in the Command Centre (sign-in required).",
    cta: "Open contract problems",
    sample: { code: "VSG-CV-000123", name: "Worker name", trade: "Sample trade", employer: S.organizationName, countryName: "Sample country", answer: "No, it is different", via: "Check-in, day 7" },
  },
  // Monthly salary check (src/modules/salary-checks): staff alert and business inbox copy. Never the worker's note or
  // phone; contact goes through the Command Centre.
  "salary.problem": {
    subject: "Salary problem{{#name}}: {{name}}{{/name}}{{#code}} ({{code}}){{/code}}",
    body: "{{#name}}**{{name}}**{{/name}}{{^name}}A worker{{/name}}{{#trade}} ({{trade}}{{#employer}}, {{employer}}{{/employer}}{{#countryName}}, {{countryName}}{{/countryName}}){{/trade}} answered **{{answer}}** to \"Did you receive your full salary{{#month}} for {{month}}{{/month}} on time?\"{{#via}} ({{via}}){{/via}}.{{#streak}} This is {{streak}} months in a row with a salary problem.{{/streak}}\n\nCall or WhatsApp the worker today, and talk to them before you contact the employer. Anything they wrote is in the Command Centre (sign-in required).",
    cta: "Open salary checks",
    sample: { code: "VSG-CV-000123", name: "Worker name", trade: "Sample trade", employer: S.organizationName, countryName: "Sample country", month: "November 2026", answer: "No, not paid yet", via: "Check-in link", streak: 2 },
  },
  "salary.check_due": {
    subject: "Did you receive your salary{{#month}} for {{month}}{{/month}}?",
    body: `${HELLO}\n\nDid you receive your full salary{{#month}} for **{{month}}**{{/month}} on time? Tell us with one tap on your People Portal home. Only the Venkat Sai team sees your answer, and we never ask for amounts.\n\nIf you need help now, press I need help in your account or message us on WhatsApp. We never charge workers for a job.`,
    cta: "Answer now",
    sample: { recipientName: S.recipientName, month: "November 2026" },
  },
  "salary.checks_ready": {
    subject: "Salary checks to send{{#month}} for {{month}}{{/month}}{{#count}}: {{count}}{{/count}}",
    body: "Workers abroad are asked whether they received their salary{{#month}} for {{month}}{{/month}} in full and on time.{{#count}} **{{count}}** questions are ready to send.{{/count}}{{#withAccount}} {{withAccount}} of these workers also see the question in the People Portal.{{/withAccount}}\n\nOpen Salary checks, To send (sign-in required), and press Send on WhatsApp for each worker.",
    cta: "Open salary checks",
    sample: { count: 12, month: "November 2026", withAccount: 3 },
  },
  // Weekly owner report (src/modules/owner-report): counts only, no money amounts, no names.
  "owner_report.weekly": {
    subject: "Weekly report: {{period}}",
    body: "The main numbers for **{{period}}**, each compared with the week before. They come from our own records only.\n\n{{lines}}\n\nOpen the report for every section, the money figures per currency, and the PDF (sign-in required). Sections you cannot open and switched-off features are not included.",
    cta: "Open the weekly report",
    sample: { period: "30 Nov to 6 Dec 2026", count: 3, lines: "New CVs: 14 (week before: 9)\nTrade tests passed: 6 (week before: 4)\nHelp requests opened: 1 (week before: 0)" },
  },
  // Refer a friend for workers (src/modules/referrals): no friend name or number.
  "referral.friend_applied": {
    subject: "A friend applied through your link",
    body: `${HELLO}\n\nA friend sent their CV through your referral link. You can follow their progress under Refer a friend in your account.\n\nWe never charge workers for a job.`,
    cta: "See my referrals",
    sample: { recipientName: S.recipientName },
  },
  // Worker stories with consent (src/modules/worker-stories): never the story text, the worker's name or number.
  "story.received": {
    subject: "A worker shared their story",
    body: "A worker we placed sent their story{{#trade}} ({{trade}}{{#country}}, {{country}}{{/country}}){{/trade}}{{#via}} through their {{via}}{{/via}}.\n\nRead it before it goes on the website: approve it and choose the pages, fix typing mistakes, suggest a change or reject it (sign-in required).",
    cta: "Open worker stories",
    sample: { trade: "Sample trade", country: "Sample country", via: "People Portal account" },
  },
  "story.withdrawn": {
    subject: "A worker removed their story",
    body: "A worker removed their story{{#trade}} ({{trade}}){{/trade}}. It is off the website, and its text and photo are deleted.\n\nIf you used it anywhere else (posters, social media), remove it there too (sign-in required).",
    cta: "Open worker stories",
    sample: { trade: "Sample trade" },
  },
  "story.confirm_wording": {
    subject: "Please check a small change to your story",
    body: `${HELLO}\n\nOur office suggests a small change to the wording of your story. It goes on our website only if you agree. If you do not agree, we keep your own words.\n\nWe never charge workers for a job.`,
    cta: "Check the change",
    sample: { recipientName: S.recipientName },
  },
  "story.published": {
    subject: "Your story is on our website",
    body: `${HELLO}\n\nThank you for sharing your story. It is now on our website with the name and photo you chose. You can change those choices or remove your story at any time in your account.\n\nWe never charge workers for a job.`,
    cta: "See my story",
    sample: { recipientName: S.recipientName },
  },
  "callback.requested": {
    subject: "Call-back request {{code}}: {{topic}}",
    body: "Someone asked us to phone them back from the website.\n\n- Reference: {{code}}\n- Topic: {{topic}}\n- Best time: {{window}}\n- Language: {{language}}\n\nOpen the Call-backs queue in the Command Centre to see the request and log the call (sign-in required).",
    cta: "Open call-backs",
    sample: { code: "VSG-CBK-000123", topic: "Job abroad", window: "Morning (9:00 to 12:00, India time)", language: "Telugu" },
  },
  "social.post_failed": {
    subject: "Post to {{channel}} failed: {{title}}",
    body: "A post could not be sent after every try.\n\n- Item: {{title}}\n- Channel: {{channel}}\n- Reason: {{reason}}\n\nOpen the Posted to log in the Command Centre to try it again or cancel it (sign-in required).",
    cta: "Open Posted to",
    sample: { title: "Requirement poster: Welders for Qatar", channel: "Facebook", reason: "The Page access token has expired" },
  },
  "question.received": {
    subject: "A worker asked a question: {{topic}}",
    body: "A worker asked a general question in the People Portal.\n\n- Topic: {{topic}}\n\nOpen Worker questions in the Command Centre to read it and answer (sign-in required).",
    cta: "Open the question",
    sample: { topic: "Medical and visa" },
  },
  "question.answered": {
    subject: "Our office answered your question",
    body: `${HELLO}\n\nOur office answered your question (topic: {{topic}}). Read the answer in your account under Ask a question.\n\nWe never charge workers for a job.`,
    cta: "Read the answer",
    sample: { recipientName: S.recipientName, topic: "Medical and visa" },
  },
  // Export centre weekly exports (src/modules/exports): the list and schedule names only; never rows or names of people.
  "export.schedule_ready": {
    subject: "Weekly export ready: {{listLabel}}",
    body: `${HELLO}\n\nYour weekly export **{{scheduleName}}** ({{listLabel}}, {{formatLabel}}) is ready. The file is made when you open the link, with what your own permissions allow at that moment (sign-in required).\n\nPlease keep downloaded files safe and delete them when you no longer need them.`,
    cta: "Download the file",
    sample: { recipientName: S.recipientName, scheduleName: "Monday CV list", listLabel: "Applicants and CVs", formatLabel: "Excel" },
  },
  "compliance.due_digest": {
    subject: "Compliance dates coming up or overdue: {{count}}",
    body: "Company compliance dates coming up or overdue, as entered in the compliance calendar:\n\n{{items}}\n\nCheck each date against the official source and mark it done when it is finished. Open the compliance calendar in the Command Centre (sign-in required).",
    cta: "Open the compliance calendar",
    sample: {
      count: 2,
      items: "Trade licence: Trade licence 2027 (ref TL-0001): due on 2027-01-15 (in 12 days)\nGST: Monthly return for November: was due on 2026-12-20 (overdue by 2 days)",
    },
  },
  "emigrate_permissions.expiry_digest": {
    subject: "eMigrate permissions ending soon: {{count}}",
    body: "eMigrate permissions whose validity ends soon{{#days}} (within {{days}} days){{/days}}, as recorded on the requirements:\n\n{{items}}\n\nCheck each one on eMigrate in good time. Open the requirements in the Command Centre (sign-in required).",
    cta: "Open eMigrate permissions",
    sample: { count: 1, days: 30, items: "VSG-REQ-000123 (demand D-0001, permission P-0001): valid until 2027-01-15 (12 days left)" },
  },
  "campus_drive.requested": {
    subject: "Campus drive request from {{institution}}",
    body: "{{institution}} asked for a campus drive.\n\n- Trades or courses: {{trades}}\n- Students expected: {{students}}\n\nOpen Campus drives in the Command Centre to schedule it or decline it with a reason (sign-in required).",
    cta: "Open the request",
    sample: { institution: S.organizationName, trades: "ITI Welder, Fitter", students: 60 },
  },
  // Online interviews (src/modules/online-interviews): staff in-app only; the day, times and counts, never names or links.
  "online_interview.starting": {
    subject: "Online interview starts at {{time}}: {{title}}",
    body: "An online interview day starts soon.\n\n- Day: {{title}} ({{code}})\n- Starts: {{time}}{{#employerTime}} ({{employerTime}} for the employer){{/employerTime}}\n- People booked: {{people}}\n- People with an interview time: {{timed}}{{#joins}}\n- Workers join: {{joins}}{{/joins}}\n\nCheck that the meeting link works and that everyone has been reminded. Open the interview day in the Command Centre (sign-in required).",
    cta: "Open the interview day",
    sample: { title: "Interview day: Welders for a sample company", code: "VSG-SLT-000123", time: "11:00 am India time", employerTime: "9:30 am Dubai time", people: 12, timed: 12, joins: "At our office (staff help them join)" },
  },
  "campus_drive.request_decided": {
    subject: "Your campus drive request was {{decision}}",
    body: `${HELLO}\n\n{{#scheduled}}Venkat Sai scheduled the campus drive you asked for (trades or courses: {{trades}}): **{{driveTitle}}**{{#driveDate}} on {{driveDate}}{{/driveDate}}. Open it in Placements to see the details. Venkat Sai will share the student sign-up link with you.{{/scheduled}}{{#declined}}Venkat Sai cannot hold the campus drive you asked for (trades or courses: {{trades}}).\n\nReason: {{reason}}\n\nYou can send a new request at any time.{{/declined}}\n\nStudents never pay anything to sign up, attend or be selected.`,
    cta: "Open in the Institution Portal",
    sample: { recipientName: S.recipientName, scheduled: true, decision: "scheduled", trades: "ITI Welder, Fitter", driveTitle: "Campus drive at Sample organisation", driveDate: "20 Jan 2027" },
  },
  "campus_drive.results_shared": {
    subject: "Campus drive results: {{driveTitle}}",
    body: `${HELLO}\n\nVenkat Sai shared the results of **{{driveTitle}}**.\n\n- Students who agreed to share their result: {{students}}\n- Attended: {{attended}}\n- Selected: {{selected}}\n\nOpen the drive in Placements to see each result (sign-in required).`,
    cta: "See the results",
    sample: { recipientName: S.recipientName, driveTitle: "Campus drive at Sample organisation", students: 40, attended: 35, selected: 12 },
  },
  // Quotes (src/modules/quotes): staff with commercial.view; quote code, requirement code, organisation, answer and reason.
  "quote.responded": {
    subject: "Quote {{quoteCode}} {{answer}} by {{organisation}}",
    body: "{{#accepted}}{{organisation}} accepted quote **{{quoteCode}}** (requirement {{requirementCode}}).\n\nOpen the quote to make the service agreement and the advance invoice. The requirement's status is not changed: update it as usual.{{/accepted}}{{#declined}}{{organisation}} declined quote **{{quoteCode}}** (requirement {{requirementCode}}).\n\nReason: {{reason}}\n\nOpen the quote to make a revised one if it helps.{{/declined}}\n\nSign-in required.",
    cta: "Open the quote",
    sample: { quoteCode: "VSG-QTE-000123", requirementCode: "VSG-REQ-000045", organisation: S.organizationName, answer: "accepted", accepted: true, declined: false, reason: "" },
  },
  "live_chat.started": {
    subject: "New website chat {{code}}",
    body: "Someone started a chat from the website chat button.\n\n- Chat: {{code}}{{#page}}\n- Started on the page: {{page}}{{/page}}\n\nOpen Website chat in the Command Centre to read it and reply (sign-in required).",
    cta: "Open the chat",
    sample: { code: "VSG-CHT-000123", page: "/jobs" },
  },
  "welfare.insurance_digest": {
    subject: "Worker insurance ending soon: {{count}}",
    body: "Insurance policies of workers abroad that end soon{{#days}} (within {{days}} days){{/days}}:\n\n{{items}}\n\nAsk the worker or the employer about renewal in good time, then save the new dates on the CV or mobilisation page. Open Insurance and PDOT in the Command Centre (sign-in required).",
    cta: "Open Insurance and PDOT",
    sample: { count: 2, days: 30, items: "VSG-CV-000123: ends 2027-01-15 (in 12 days)\nVSG-MOB-000045: ends 2027-01-20 (in 17 days)" },
  },
  "emergency.case_alert": {
    subject: "{{#stale}}No update on emergency case {{code}}{{/stale}}{{^stale}}Emergency case opened: {{code}}{{/stale}}",
    body: "{{#stale}}Emergency case {{code}} ({{kindText}}) has had no update{{#hours}} for more than {{hours}} hours{{/hours}}. Call the family or the employer and add what you learn to the timeline.{{/stale}}{{^stale}}A new emergency case {{code}} ({{kindText}}) was opened. Check that someone owns it and start the checklist.{{/stale}}\n\nDetails are in the Command Centre only (sign-in required).",
    cta: "Open the case",
    sample: { code: "VSG-EMG-000123", kindText: "In hospital", stale: true, hours: 24 },
  },
  "resume.requested": {
    subject: "Resume request {{code}}{{#name}} - {{name}}{{/name}}",
    body: "A candidate asked us to prepare their resume{{#name}}: **{{name}}**{{/name}}.\n\n- Reference: {{code}}{{#post}}\n- Post applied for: {{post}}{{/post}}{{#phone}}\n- Mobile / WhatsApp: {{phone}}{{/phone}}\n- Price: {{price}}\n- Status: {{statusLabel}}\n\nContact the candidate to collect the payment, then mark it paid in the Command Centre (sign-in required).",
    cta: "Open resume requests",
    sample: { code: "VSG-RES-000123", name: "Candidate name", post: "Sample post", phone: "+91 90000 00000", price: "Price on request", statusLabel: "Awaiting payment" },
  },

  // -------------------------------------------------------------------------
  // Recruitment partners
  // -------------------------------------------------------------------------
  "partner.assignment_created": {
    subject: "New requirement assigned{{#title}}: {{title}}{{/title}}",
    body: "Venkat Sai Global has assigned a requirement to your agency{{#title}}: **{{title}}**{{/title}}{{#code}} ({{code}}){{/code}}.{{#positionsTarget}} Target positions: {{positionsTarget}}.{{/positionsTarget}}{{#dueDate}} Due by {{dueDate}}.{{/dueDate}}",
    cta: "View assignment",
    sample: { title: "Sample requirement", code: "VSG-REQ-000123", positionsTarget: 10, dueDate: "2026-12-15" },
  },
  "partner.assignment_updated": {
    subject: "Assignment updated{{#title}}: {{title}}{{/title}}",
    body: "The assignment{{#title}} **{{title}}**{{/title}}{{#code}} ({{code}}){{/code}} has been updated{{#status}}. New status: **{{statusLabel}}**{{/status}}.{{#reason}}\n\n{{reason}}{{/reason}}",
    cta: "View assignment",
    sample: { title: "Sample requirement", code: "VSG-REQ-000123", status: "paused", reason: S.reason },
  },
  "partner.submission_status_changed": {
    subject: "Submission {{code}} updated",
    body: "The status of submission **{{code}}**{{#candidateName}} for {{candidateName}}{{/candidateName}} is now **{{status}}**.{{#feedback}}\n\nFeedback: {{feedback}}{{/feedback}}",
    cta: "View submission",
    sample: { code: "VSG-SUB-000123", candidateName: "Candidate name", status: "Under review" },
  },
  "partner.submission_received": {
    subject: "New partner submission{{#code}} {{code}}{{/code}}",
    body: "{{#partnerName}}{{partnerName}}{{/partnerName}}{{^partnerName}}A recruitment partner{{/partnerName}} submitted a candidate{{#title}} for **{{title}}**{{/title}}{{#code}} (submission {{code}}){{/code}}. It is waiting for review.",
    cta: "Review submission",
    sample: { partnerName: "Partner agency name", title: "Sample requirement", code: "VSG-SUB-000123" },
  },
  "candidate.partner_submission_notice": {
    subject: "A recruitment partner shared your profile with Venkat Sai Global",
    body: `${HELLO}\n\n{{#partnerName}}{{partnerName}}, a recruitment partner,{{/partnerName}}{{^partnerName}}A recruitment partner{{/partnerName}} has shared your details with Venkat Sai Global{{#title}} for **{{title}}**{{/title}}.\n\nYou can review your profile, confirm or withdraw the submission, or object to the use of your details at any time. ${NO_FEES}`,
    cta: "Review your profile",
    sms: "Venkat Sai Global: {{#partnerName}}{{partnerName}}{{/partnerName}}{{^partnerName}}a recruitment partner{{/partnerName}} shared your profile with us.{{#link}} Review or object: {{link}}{{/link}}",
    sample: { recipientName: S.recipientName, partnerName: "Partner agency name", title: S.jobTitle },
  },
  "partner.document_requested": {
    subject: "Document requested{{#candidateName}} for {{candidateName}}{{/candidateName}}",
    body: "Venkat Sai Global has requested {{#documentName}}**{{documentName}}**{{/documentName}}{{^documentName}}a document{{/documentName}}{{#candidateName}} for {{candidateName}}{{/candidateName}}{{#code}} (submission {{code}}){{/code}}.{{#dueDate}} Please upload it by {{dueDate}}.{{/dueDate}}",
    cta: "Upload document",
    sample: { documentName: "Passport copy", candidateName: "Candidate name", code: "VSG-SUB-000123", dueDate: "2026-11-20" },
  },

  // -------------------------------------------------------------------------
  // Training
  // -------------------------------------------------------------------------
  "training.enrolment_confirmed": {
    subject: "Enrolment confirmed{{#courseTitle}}: {{courseTitle}}{{/courseTitle}}",
    body: `${HELLO}\n\nYour enrolment{{#courseTitle}} in **{{courseTitle}}**{{/courseTitle}}{{#batchTitle}} ({{batchTitle}}){{/batchTitle}} is confirmed.{{#startsOn}} The batch starts on {{startsOn}}.{{/startsOn}}{{#venue}} Venue: {{venue}}.{{/venue}}`,
    cta: "View enrolment",
    sample: { recipientName: S.recipientName, courseTitle: "Sample course", batchTitle: "Sample batch", startsOn: "2026-12-01" },
  },
  "training.batch_starting": {
    subject: "Your batch starts soon{{#courseTitle}}: {{courseTitle}}{{/courseTitle}}",
    body: `${HELLO}\n\n{{#courseTitle}}**{{courseTitle}}**{{/courseTitle}}{{^courseTitle}}Your batch{{/courseTitle}}{{#batchTitle}} ({{batchTitle}}){{/batchTitle}} starts{{#startsOn}} on {{startsOn}}{{/startsOn}}{{^startsOn}} soon{{/startsOn}}.{{#venue}} Venue: {{venue}}.{{/venue}}`,
    cta: "View batch details",
    sms: "Venkat Sai Global: your batch{{#courseTitle}} for {{courseTitle}}{{/courseTitle}} starts{{#startsOn}} on {{startsOn}}{{/startsOn}}{{^startsOn}} soon{{/startsOn}}.",
    sample: { recipientName: S.recipientName, courseTitle: "Sample course", startsOn: "2026-12-01", venue: "Sample venue" },
  },
  "training.certificate_issued": {
    subject: "Certificate issued{{#certificateTitle}}: {{certificateTitle}}{{/certificateTitle}}",
    body: `${HELLO}\n\nYour certificate{{#certificateTitle}} **{{certificateTitle}}**{{/certificateTitle}}{{#code}} ({{code}}){{/code}} has been issued{{#issuerName}} by {{issuerName}}{{/issuerName}}.{{#verificationCode}} It can be checked on Venkat Sai Global with the verification code {{verificationCode}}.{{/verificationCode}}`,
    cta: "View certificate",
    sample: { recipientName: S.recipientName, certificateTitle: "Sample certificate", code: "VSG-CRT-000123", verificationCode: "SAMPLE-CODE" },
  },

  // -------------------------------------------------------------------------
  // Billing
  // -------------------------------------------------------------------------
  "billing.invoice_issued": {
    subject: "Invoice {{code}} issued",
    body: "Invoice **{{code}}**{{#amount}} for {{amount}}{{/amount}} has been issued{{#organizationName}} to {{organizationName}}{{/organizationName}}.{{#dueAt}} Payment is due by {{dueAt}}.{{/dueAt}}",
    cta: "View invoice",
    sample: { code: "VSG-INV-2026-000123", amount: "[formatted amount]", organizationName: S.organizationName, dueAt: "2026-11-30" },
  },
  "billing.payment_received": {
    subject: "Payment received{{#code}}: {{code}}{{/code}}",
    body: "We have received your payment{{#amount}} of {{amount}}{{/amount}}{{#invoiceCode}} for invoice {{invoiceCode}}{{/invoiceCode}}. Thank you.",
    cta: "View billing",
    sample: { code: "VSG-PAY-000123", amount: "[formatted amount]", invoiceCode: "VSG-INV-2026-000123" },
  },
  "billing.payment_failed": {
    subject: "Payment failed{{#invoiceCode}} for invoice {{invoiceCode}}{{/invoiceCode}}",
    body: "A payment{{#amount}} of {{amount}}{{/amount}}{{#invoiceCode}} for invoice {{invoiceCode}}{{/invoiceCode}} could not be completed.{{#reason}} Reason: {{reason}}.{{/reason}} Please try again or use another payment method.",
    cta: "View billing",
    sample: { amount: "[formatted amount]", invoiceCode: "VSG-INV-2026-000123", reason: "Declined by the bank" },
  },
  "billing.renewal_due": {
    subject: "Subscription renewal due{{#planName}}: {{planName}}{{/planName}}",
    body: "Your {{#planName}}**{{planName}}** {{/planName}}subscription{{#renewsOn}} renews or ends on {{renewsOn}}{{/renewsOn}}{{^renewsOn}} is due for renewal{{/renewsOn}}. Review your plan and billing details to avoid interruption.",
    cta: "Review subscription",
    sample: { planName: "Sample plan", renewsOn: "2026-12-01" },
  },
  "billing.subscription_expired": {
    subject: "Subscription expired{{#planName}}: {{planName}}{{/planName}}",
    body: "Your {{#planName}}**{{planName}}** {{/planName}}subscription has expired. Features included in the plan are not available until it is renewed.",
    cta: "Renew subscription",
    sample: { planName: "Sample plan" },
  },
  "billing.credits_low": {
    subject: "Credits running low{{#creditName}}: {{creditName}}{{/creditName}}",
    body: "Your organisation has {{#remaining}}{{remaining}} {{/remaining}}{{#creditName}}{{creditName}} {{/creditName}}credits left. Top up or change your plan to keep using this feature.",
    cta: "View credits",
    sample: { remaining: 2, creditName: "candidate unlock" },
  },
  "billing.refund_processed": {
    subject: "Refund processed{{#code}}: {{code}}{{/code}}",
    body: "Your refund{{#amount}} of {{amount}}{{/amount}}{{#code}} ({{code}}){{/code}} has been processed. It may take a few working days to appear, depending on your bank or payment provider.",
    cta: "View billing",
    sample: { code: "VSG-RFD-000123", amount: "[formatted amount]" },
  },
  "billing.subscription_changed": {
    subject: "Your {{#planName}}{{planName}} {{/planName}}plan has changed",
    body: "Your {{#planName}}**{{planName}}** {{/planName}}subscription update: {{changeLabel}}.{{#statusLabel}} Current status: {{statusLabel}}.{{/statusLabel}}{{#periodEnd}} The current period ends on {{periodEnd}}.{{/periodEnd}}",
    cta: "View subscription",
    sample: { planName: "Sample plan", change: "activated", changeLabel: "Activated", status: "active", statusLabel: "Active", periodEnd: "2026-12-01" },
  },
  "billing.dispute_updated": {
    subject: "{{#forStaff}}New billing dispute{{/forStaff}}{{^forStaff}}Billing dispute update: {{statusLabel}}{{/forStaff}}",
    body: `{{#forStaff}}An organisation has raised a billing dispute.{{#reason}} Reason given: {{reason}}{{/reason}} Review it in the Command Centre.{{/forStaff}}{{^forStaff}}${HELLO}

Your billing dispute is now **{{statusLabel}}**.{{#resolution}} Resolution: {{resolution}}{{/resolution}}{{/forStaff}}`,
    cta: "View dispute",
    sample: { status: "under_review", statusLabel: "Under review", resolution: "Sample resolution note.", reason: S.reason },
  },
  "partner.settlement_updated": {
    subject: "Settlement {{code}}: {{changeLabel}}",
    body: "{{#forStaff}}Partner settlement **{{code}}** was {{changeLabel}}.{{#reason}} Reason given: {{reason}}{{/reason}}{{/forStaff}}{{^forStaff}}Settlement **{{code}}** was {{changeLabel}}.{{#amount}} Net payable: {{amount}}.{{/amount}}{{#periodStart}} Period: {{periodStart}} to {{periodEnd}}.{{/periodStart}}{{#paymentReference}} Payment reference: {{paymentReference}}.{{/paymentReference}}{{/forStaff}}",
    cta: "View settlement",
    sample: { code: "VSG-STL-000123", change: "approved", changeLabel: "Approved", amount: "[formatted amount]", periodStart: "2026-10-01", periodEnd: "2026-10-31", paymentReference: "SAMPLE-REF" },
  },

  // -------------------------------------------------------------------------
  // Support & privacy
  // -------------------------------------------------------------------------
  "support.ticket_created": {
    subject: "{{#forStaff}}New support request {{code}}{{#grievanceCode}} (grievance {{grievanceCode}}){{/grievanceCode}}{{/forStaff}}{{^forStaff}}We received your support request {{code}}{{/forStaff}}",
    body: `{{#forStaff}}A new support request has been raised{{#requesterName}} by **{{requesterName}}**{{/requesterName}}.\n\n- Reference: {{code}}\n- Subject: {{subject}}{{#categoryLabel}}\n- Category: {{categoryLabel}}{{/categoryLabel}}{{#priorityLabel}}\n- Priority: {{priorityLabel}}{{/priorityLabel}}{{#firstResponseDue}}\n- First response due: {{firstResponseDue}}{{/firstResponseDue}}{{/forStaff}}{{^forStaff}}${HELLO}\n\nThank you for contacting Venkat Sai Global support. Your request **{{subject}}** has been received. Your reference is **{{code}}**.{{#grievanceCode}}\n\nIt has been registered as grievance **{{grievanceCode}}** and will be handled under our grievance redressal process.{{/grievanceCode}}{{#firstResponseDue}}\n\nWe aim to respond by {{firstResponseDue}}.{{/firstResponseDue}}{{/forStaff}}`,
    cta: "View request",
    sample: { recipientName: S.recipientName, code: "VSG-TKT-000123", subject: "Sample subject", firstResponseDue: S.time },
  },
  "support.ticket_reply": {
    subject: "{{#forStaff}}New reply on support request {{code}}{{/forStaff}}{{^forStaff}}New reply on your support request {{code}}{{/forStaff}}",
    body: `{{#forStaff}}{{#authorName}}{{authorName}}{{/authorName}}{{^authorName}}The requester{{/authorName}} replied to support request **{{code}}**{{#subject}} ({{subject}}){{/subject}}.{{/forStaff}}{{^forStaff}}${HELLO}\n\nThere is a new reply on your support request **{{code}}**{{#subject}} ({{subject}}){{/subject}}.{{/forStaff}}{{#excerpt}}\n\n{{excerpt}}{{/excerpt}}{{#isGuest}}\n\nTo add information, contact us again and quote your reference {{code}}.{{/isGuest}}`,
    cta: "View reply",
    sample: { recipientName: S.recipientName, code: "VSG-TKT-000123", subject: "Sample subject", excerpt: "Sample reply text." },
  },
  "support.ticket_resolved": {
    subject: "Your support request {{code}} has been resolved",
    body: `${HELLO}\n\nYour support request **{{code}}**{{#subject}} ({{subject}}){{/subject}} has been marked as resolved.{{#resolution}}\n\nResolution: {{resolution}}{{/resolution}}\n\n{{#isGuest}}If you still need help, contact us again and quote your reference {{code}}.{{/isGuest}}{{^isGuest}}If you still need help, reply to the request and it will be reopened. You can also rate the support you received.{{/isGuest}}`,
    cta: "View request",
    sample: { recipientName: S.recipientName, code: "VSG-TKT-000123", subject: "Sample subject", resolution: "Sample resolution summary." },
  },
  "support.sla_breached": {
    subject: "{{#breached}}Deadline missed{{/breached}}{{^breached}}Deadline close{{/breached}}: support request {{code}}",
    body: "Support request **{{code}}**{{#subject}} ({{subject}}){{/subject}} {{#breached}}has missed its {{deadlineLabel}} deadline{{/breached}}{{^breached}}is close to its {{deadlineLabel}} deadline{{/breached}}{{#dueAt}} ({{dueAt}}){{/dueAt}}.{{#grievanceCode}}\n\nThis is grievance {{grievanceCode}}: statutory timelines apply.{{/grievanceCode}}{{#escalationLevel}}\n\nEscalation level: {{escalationLevel}}{{/escalationLevel}}{{#assigneeName}}\n\nAssigned to: {{assigneeName}}{{/assigneeName}}",
    cta: "Open request",
    sample: { code: "VSG-TKT-000123", subject: "Sample subject", breached: true, deadlineLabel: "first response", dueAt: S.time, escalationLevel: 1 },
  },
  "privacy.request_received": {
    subject: "We received your data request{{#code}} {{code}}{{/code}}",
    body: `${HELLO}\n\nWe have received your request{{#typeLabel}} ({{typeLabel}}){{/typeLabel}}{{#code}}, reference **{{code}}**{{/code}}.{{#dueAt}} We will respond by {{dueAt}}.{{/dueAt}} We may contact you to verify your identity before acting on it.`,
    cta: "View request",
    sample: { recipientName: S.recipientName, code: "VSG-DSR-000123", type: "export", dueAt: "2026-12-07" },
  },
  "privacy.request_completed": {
    subject: "Your data request{{#code}} {{code}}{{/code}} has been completed",
    body: `${HELLO}\n\nYour request{{#typeLabel}} ({{typeLabel}}){{/typeLabel}}{{#code}} {{code}}{{/code}} has been completed.{{#resolution}}\n\n{{resolution}}{{/resolution}}`,
    cta: "View request",
    sample: { recipientName: S.recipientName, code: "VSG-DSR-000123", type: "export" },
  },

  // -------------------------------------------------------------------------
  // Approvals & internal work
  // -------------------------------------------------------------------------
  "approval.submitted": {
    subject: "Awaiting approval: {{title}}",
    body: "{{#type}}{{type}}{{/type}}{{^type}}An item{{/type}} is waiting for review: **{{title}}**{{#code}} ({{code}}){{/code}}.",
    cta: "Open approval",
    sample: { type: "Workforce requirement", title: S.title, code: "VSG-APR-000123" },
  },
  "approval.assigned": {
    subject: "{{#escalated}}Escalated to you{{/escalated}}{{^escalated}}Assigned to you{{/escalated}}: {{title}}",
    body: "Approval request **{{title}}**{{#code}} ({{code}}){{/code}} has been {{#escalated}}escalated{{/escalated}}{{^escalated}}assigned{{/escalated}} to you for review.",
    cta: "Open approval",
    sample: { title: S.title, code: "VSG-APR-000123" },
  },
  "approval.decided": {
    subject: "Your submission was reviewed: {{title}}",
    body: `${HELLO}\n\nYour submission **{{title}}**{{#code}} ({{code}}){{/code}} has been reviewed.{{#decisionLabel}}\n\nDecision: **{{decisionLabel}}**{{/decisionLabel}}{{#reason}}\n\n{{reason}}{{/reason}}`,
    cta: "View details",
    sample: { recipientName: S.recipientName, title: S.title, code: "VSG-APR-000123", decision: "changes_requested", reason: S.reason },
  },
  "work.assigned": {
    subject: "Assigned to you: {{title}}",
    body: "{{#assignedBy}}{{assignedBy}} has assigned you{{/assignedBy}}{{^assignedBy}}You have been assigned{{/assignedBy}} a {{#kindLabel}}{{kindLabel}}{{/kindLabel}}{{^kindLabel}}work item{{/kindLabel}}: **{{title}}**{{#code}} ({{code}}){{/code}}.{{#dueAt}}\n\nDue: {{dueAt}}{{/dueAt}}{{#priority}}\n\nPriority: {{priorityLabel}}{{/priority}}",
    cta: "Open",
    sample: { assignedBy: "Staff member", kindLabel: "support request", title: S.title, code: "VSG-TKT-000123", priority: "high", dueAt: S.time },
  },
  "work.reminder": {
    subject: "{{#overdue}}Overdue{{/overdue}}{{^overdue}}Due soon{{/overdue}}: {{title}}",
    body: "{{#kindLabel}}This {{kindLabel}}{{/kindLabel}}{{^kindLabel}}This item{{/kindLabel}} {{#overdue}}was due{{/overdue}}{{^overdue}}is due{{/overdue}}{{#dueAt}} on {{dueAt}}{{/dueAt}}: **{{title}}**{{#code}} ({{code}}){{/code}}.",
    cta: "Open",
    sample: { kindLabel: "task", title: S.title, dueAt: S.time, overdue: false },
  },
  // Staff tasks morning summary: counts only (a count of 0 is sent as null, so its line is left out). No titles or records.
  "work.daily_summary": {
    subject: "Your tasks today: {{total}} to look at",
    body: "{{#overdue}}**{{overdue}}** overdue. {{/overdue}}{{#dueToday}}**{{dueToday}}** due today. {{/dueToday}}{{#followUps}}Lead follow-ups due today or overdue: **{{followUps}}** (in Leads & enquiries). {{/followUps}}\n\nOpen My tasks to see them.",
    cta: "Open My tasks",
    sample: { total: 6, dueToday: 3, overdue: 1, followUps: 2 },
  },

  "org.status_changed": {
    subject: "{{organizationName}} has been {{#statusLabel}}{{statusLabel}}{{/statusLabel}}{{^statusLabel}}updated{{/statusLabel}}",
    body: `${HELLO}\n\nThe status of **{{organizationName}}** on Venkat Sai Global is now **{{#statusLabel}}{{statusLabel}}{{/statusLabel}}{{^statusLabel}}updated{{/statusLabel}}**.{{#reason}}\n\nReason: {{reason}}{{/reason}}\n\nIf you have questions, please contact our support team.`,
    cta: "Open your workspace",
    sample: { recipientName: S.recipientName, organizationName: S.organizationName, status: "suspended", reason: S.reason },
  },
  "org.ownership_transferred": {
    subject: "You are now the owner of {{organizationName}}",
    body: `${HELLO}\n\nThe previous owner of **{{organizationName}}** closed their Venkat Sai Global account, so ownership has passed to you as the longest-serving member of the team. You can manage members, billing and settings from the team page.`,
    cta: "Open the team page",
    sample: { recipientName: S.recipientName, organizationName: S.organizationName },
  },
  "org.orphaned": {
    subject: "{{organizationName}} has no owner",
    body: `${HELLO}\n\nThe only owner of **{{organizationName}}** erased their account{{#code}} (data request {{code}}){{/code}} and no other active member could take over, so the organisation has been suspended as orphaned.\n\nPlease contact the company to appoint a new owner, or close the organisation.`,
    cta: "Open the organisation",
    sample: { recipientName: S.recipientName, organizationName: S.organizationName, code: S.code },
  },
  "partner.licence_reviewed": {
    subject: "Licence review{{#licenceName}}: {{licenceName}}{{/licenceName}}",
    body: `${HELLO}\n\nWe have reviewed {{#licenceName}}the licence **{{licenceName}}**{{/licenceName}}{{^licenceName}}a licence{{/licenceName}}{{#organizationName}} for **{{organizationName}}**{{/organizationName}}.{{#decision}}\n\nDecision: **{{decisionLabel}}**{{/decision}}{{#reason}}\n\n{{reason}}{{/reason}}`,
    cta: "View licences",
    sample: { recipientName: S.recipientName, licenceName: "Recruiting agent licence", organizationName: "Sample agency", decision: "verified" },
  },
  "partner.agreement_issued": {
    subject: "Partner agreement ready for review{{#title}}: {{title}}{{/title}}",
    body: `${HELLO}\n\nA partner agreement{{#title}} (**{{title}}**{{#version}}, version {{version}}{{/version}}){{/title}} is ready for **{{organizationName}}** to review and accept. Please read the terms carefully before accepting.`,
    cta: "Review agreement",
    sample: { recipientName: S.recipientName, title: "Recruitment partner agreement", version: "1", organizationName: "Sample agency" },
  },
  "job.expired": {
    subject: "Job closed: {{jobTitle}}",
    body: "**{{jobTitle}}**{{#code}} ({{code}}){{/code}} has closed because it reached its deadline{{#closedOn}} on {{closedOn}}{{/closedOn}}. Applications already received remain available. You can reopen or repost the job if you are still hiring.",
    cta: "View job",
    sample: { jobTitle: S.jobTitle, code: "VSG-JOB-000123", closedOn: "2026-11-30" },
  },
  "candidate.verification_updated": {
    subject: "Update on your profile verification{{#itemName}}: {{itemName}}{{/itemName}}",
    body: `${HELLO}\n\nWe have reviewed {{#itemName}}**{{itemName}}**{{/itemName}}{{^itemName}}an item{{/itemName}} on your profile.{{#status}}\n\nResult: **{{statusLabel}}**{{/status}}{{#reason}}\n\n{{reason}}{{/reason}}`,
    cta: "View your profile",
    sample: { recipientName: S.recipientName, itemName: "Passport copy", status: "verified" },
  },
  "assessment.cancelled": {
    subject: "Assessment cancelled{{#assessmentName}}: {{assessmentName}}{{/assessmentName}}",
    body: `${HELLO}\n\nYour assessment{{#assessmentName}} **{{assessmentName}}**{{/assessmentName}}{{#scheduledAt}} on {{scheduledAt}}{{/scheduledAt}} has been cancelled.{{#reason}}\n\nReason: {{reason}}{{/reason}}\n\nWe will contact you if it is rescheduled.`,
    cta: "View details",
    sms: "Venkat Sai Global: your assessment{{#assessmentName}} ({{assessmentName}}){{/assessmentName}}{{#scheduledAt}} on {{scheduledAt}}{{/scheduledAt}} has been cancelled.",
    sample: { recipientName: S.recipientName, assessmentName: "Practical trade test", scheduledAt: S.time },
  },
  "assessment.reminder": {
    subject: "Reminder: assessment{{#scheduledAt}} on {{scheduledAt}}{{/scheduledAt}}",
    body: `${HELLO}\n\nThis is a reminder of your assessment{{#assessmentName}} **{{assessmentName}}**{{/assessmentName}}{{#scheduledAt}} on {{scheduledAt}}{{/scheduledAt}}.{{#centreName}}\n\nWhere: {{centreName}}{{/centreName}}{{#address}}, {{address}}{{/address}}\n\nPlease bring a valid photo ID.`,
    cta: "View assessment details",
    sms: "Venkat Sai Global reminder: assessment{{#assessmentName}} ({{assessmentName}}){{/assessmentName}}{{#scheduledAt}} on {{scheduledAt}}{{/scheduledAt}}.",
    sample: { recipientName: S.recipientName, assessmentName: "Practical trade test", scheduledAt: S.time, centreName: "Sample assessment centre" },
  },
  "training.certificate_revoked": {
    subject: "Certificate revoked{{#certificateTitle}}: {{certificateTitle}}{{/certificateTitle}}",
    body: `${HELLO}\n\nYour certificate{{#certificateTitle}} **{{certificateTitle}}**{{/certificateTitle}}{{#code}} ({{code}}){{/code}} has been revoked and is no longer valid.{{#reason}}\n\nReason: {{reason}}{{/reason}}\n\nIf you think this is a mistake, please contact our support team.`,
    cta: "View certificates",
    sample: { recipientName: S.recipientName, certificateTitle: "Sample certificate", code: "VSG-CRT-000123", reason: S.reason },
  },
  "training.enrolment_received": {
    subject: "New enrolment request{{#courseTitle}}: {{courseTitle}}{{/courseTitle}}",
    body: "{{#candidateName}}{{candidateName}}{{/candidateName}}{{^candidateName}}A candidate{{/candidateName}} has asked to enrol{{#courseTitle}} in **{{courseTitle}}**{{/courseTitle}}{{#batchTitle}} ({{batchTitle}}){{/batchTitle}}. Review the request to confirm, waitlist or decline it.",
    cta: "Review enrolment",
    sample: { candidateName: "Candidate name", courseTitle: "Sample course", batchTitle: "Sample batch" },
  },
  "training.enrolment_updated": {
    subject: "Update on your enrolment{{#courseTitle}}: {{courseTitle}}{{/courseTitle}}",
    body: `${HELLO}\n\nYour enrolment{{#courseTitle}} in **{{courseTitle}}**{{/courseTitle}}{{#batchTitle}} ({{batchTitle}}){{/batchTitle}} is now **{{#statusLabel}}{{statusLabel}}{{/statusLabel}}{{^statusLabel}}updated{{/statusLabel}}**.{{#reason}}\n\n{{reason}}{{/reason}}`,
    cta: "View enrolment",
    sample: { recipientName: S.recipientName, courseTitle: "Sample course", batchTitle: "Sample batch", status: "waitlisted" },
  },
  "training.attendance_missing": {
    subject: "Attendance not taken on {{date}}{{#count}}: {{count}} batch(es){{/count}}",
    body: "No attendance was saved on {{date}} for these Venkat Sai batches that had class that day:\n\n{{items}}\n\nOpen the batch, choose that date on the Attendance tab and save the register (sign-in required).",
    cta: "Open today's attendance",
    sample: { date: "10 Dec 2026", count: 1, items: "- VSG-BAT-000012 6G pipe welding, December batch" },
  },

  // -------------------------------------------------------------------------
  // Messages & announcements
  // -------------------------------------------------------------------------
  // Staff leave (src/modules/staff-attendance): managers get the name, dates and days only, never the kind or reason.
  "leave.requested": {
    subject: "Leave request from {{name}}: {{dates}}",
    body: "{{name}} asked for leave.\n\n- Dates: {{dates}}\n- Working days: {{days}}\n\nOpen Leave in the Command Centre to approve or decline it (sign-in required).",
    cta: "Open leave requests",
    sample: { name: "Staff member name", dates: "29 to 31 December 2026", days: "3 days" },
  },
  "leave.decided": {
    subject: "Your leave request was {{decision}}: {{dates}}",
    body: `${HELLO}\n\nYour leave request for {{dates}} ({{days}}) was **{{decision}}**.{{#note}}\n\nNote from the manager: {{note}}{{/note}}\n\nOpen Leave in the Command Centre to see your requests (sign-in required).`,
    cta: "Open my leave",
    sample: { recipientName: S.recipientName, decision: "approved", dates: "29 to 31 December 2026", days: "3 days", note: "Sample note entered by the manager." },
  },
  // Care after flying (src/modules/checkins/care.ts): to the worker's own account; the kind and the private link only.
  "care.checkin_due": {
    subject: "How are you doing abroad?",
    body: `${HELLO}\n\n{{#kind}}It is time for your **{{kind}}** check-in. {{/kind}}Please tell us you are safe and well. It takes one minute, and only the Venkat Sai team sees your answers, never your employer.{{#link}}\n\nOpen your check-in: {{link}}{{/link}}\n\nIf you need help now, press I need help on the check-in page or message us on WhatsApp. We never charge workers for a job.`,
    cta: "Answer now",
    sample: { recipientName: S.recipientName, kind: "Month 1", link: "https://example.com/checkin/SAMPLECODE00" },
  },
  "message.received": {
    subject: "New message{{#subject}}: {{subject}}{{/subject}}",
    body: "{{#senderName}}{{senderName}}{{/senderName}}{{^senderName}}Someone{{/senderName}} sent a new message{{#subject}} in \"{{subject}}\"{{/subject}}.{{#excerpt}}\n\n{{excerpt}}{{/excerpt}}",
    cta: "Read message",
    sample: { senderName: "Sender name", subject: "Sample conversation", excerpt: "Sample message text." },
  },
  "announcement.published": {
    subject: "{{#title}}{{title}}{{/title}}{{^title}}Announcement from Venkat Sai Global{{/title}}",
    body: "{{body}}",
    cta: "Read more",
    sample: { title: "Sample announcement", body: "Sample announcement text." },
  },

  // -------------------------------------------------------------------------
  // Family contacts of workers abroad (SMS to the family; alert to staff). The family messages carry only first
  // names, the check-in date and the private link; the staff alert never carries the family's number or message.
  // -------------------------------------------------------------------------
  "family.contact_added": {
    subject: "{{#workerFirstName}}{{workerFirstName}} added you as a family contact{{/workerFirstName}}{{^workerFirstName}}You were added as a family contact{{/workerFirstName}}",
    body: "Hello{{#familyName}} {{familyName}}{{/familyName}},\n\nThis is Venkat Sai Global, Visakhapatnam. {{#workerFirstName}}{{workerFirstName}}{{/workerFirstName}}{{^workerFirstName}}A worker abroad{{/workerFirstName}} added you as a family contact. When they check in safely with us, we will send you a short message.\n\nOn your private page you can also tell us if you cannot reach them, or stop these messages.",
    cta: "Open your private page",
    sms: "Venkat Sai Global: {{#workerFirstName}}{{workerFirstName}}{{/workerFirstName}}{{^workerFirstName}}a worker abroad{{/workerFirstName}} added you as a family contact. We will message you when they check in safely.{{#link}} Private page: {{link}}{{/link}}",
    sample: { familyName: "Family member name", workerFirstName: "Worker name" },
  },
  "family.checkin_safe": {
    subject: "{{#workerFirstName}}{{workerFirstName}}{{/workerFirstName}}{{^workerFirstName}}Your family member{{/workerFirstName}} checked in safely{{#checkinDate}} on {{checkinDate}}{{/checkinDate}}",
    body: "Hello{{#familyName}} {{familyName}}{{/familyName}},\n\nThis is Venkat Sai Global. {{#workerFirstName}}{{workerFirstName}}{{/workerFirstName}}{{^workerFirstName}}Your family member{{/workerFirstName}} checked in with us{{#checkinDate}} on {{checkinDate}}{{/checkinDate}} and said they are safe.",
    cta: "Open your private page",
    sms: "Venkat Sai Global: {{#workerFirstName}}{{workerFirstName}}{{/workerFirstName}}{{^workerFirstName}}your family member{{/workerFirstName}} checked in safely{{#checkinDate}} on {{checkinDate}}{{/checkinDate}}.{{#link}} Private page: {{link}}{{/link}}",
    sample: { familyName: "Family member name", workerFirstName: "Worker name", checkinDate: "2026-12-01" },
  },
  "family.cannot_reach": {
    subject: "Family cannot reach {{#workerName}}{{workerName}}{{/workerName}}{{^workerName}}a worker abroad{{/workerName}}{{#cvCode}} ({{cvCode}}){{/cvCode}}",
    body: "A family member{{#relationLabel}} ({{relationLabel}}){{/relationLabel}} says they cannot reach {{#workerName}}**{{workerName}}**{{/workerName}}{{^workerName}}the worker{{/workerName}}{{#countryName}} in {{countryName}}{{/countryName}}.\n\nOpen the help request in the Command Centre (sign-in required) to read their message and see their number. Try to reach the worker, then call the family back.",
    cta: "Open the help request",
    sample: { workerName: "Worker name", cvCode: "VSG-CV-000123", relation: "mother", relationLabel: "Mother", countryName: "Sample country" },
  },
};

/** Fallback email button label. */
export const DEFAULT_CTA_LABEL = "Open Venkat Sai Global";

/** Generic template for an event without a code default (keeps dispatch working; the test flags it). */
export function fallbackTemplate(event: NotificationEvent): DefaultTemplate {
  const label = NOTIFICATION_EVENTS[event]?.label ?? "Notification";
  return {
    subject: label,
    body: `${HELLO}\n\n${label}.{{#title}}\n\n**{{title}}**{{/title}}{{#code}} ({{code}}){{/code}}`,
    cta: DEFAULT_CTA_LABEL,
    sample: { recipientName: S.recipientName, title: S.title, code: S.code },
  };
}

export function getDefaultTemplate(event: NotificationEvent): DefaultTemplate {
  return DEFAULT_TEMPLATES[event] ?? fallbackTemplate(event);
}

export function hasDefaultTemplate(event: NotificationEvent): boolean {
  return Boolean(DEFAULT_TEMPLATES[event]);
}
