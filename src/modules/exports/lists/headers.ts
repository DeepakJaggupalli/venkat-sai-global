/** Column headers of the export centre's own lists (client-safe; the sheets in this folder build them in this order). */

export const CALL_BACK_EXPORT_HEADERS = [
  "Reference",
  "Name",
  "Phone",
  "Topic",
  "Language",
  "Preferred time",
  "Trade",
  "Status",
  "Last outcome",
  "Calls made",
  "Owner",
  "Requested",
  "Call by",
  "Closed",
] as const;

export const REQUIREMENT_EXPORT_HEADERS = [
  "Reference",
  "Organisation",
  "Title",
  "Kind",
  "Country",
  "Positions",
  "Status",
  "Urgency",
  "Source",
  "Owner",
  "Joining by",
  "Submitted",
  "Created",
] as const;

export const BOOKING_EXPORT_HEADERS = [
  "Booking code",
  "Name",
  "Phone number",
  "Email",
  "Trade",
  "Company / agency",
  "Seats",
  "Status",
  "Interview result",
  "Day",
  "Kind",
  "Date",
  "Time",
  "Venue",
  "Booked by",
  "Booked",
] as const;

export const PIPELINE_EXPORT_HEADERS = [
  "Requirement",
  "Requirement title",
  "Organisation",
  "Column",
  "Name",
  "Reference",
  "Trade",
  "Came from",
  "In column since",
  "On shortlist",
  "Interview day",
  "Medical and visa step",
  "Stuck",
  "Not going ahead",
] as const;

export const TRAINING_BATCH_EXPORT_HEADERS = [
  "Name",
  "Trade",
  "Passport No",
  "Phone number(s)",
  "Candidate notes",
  "Staff remarks",
  "Course",
  "Batch",
  "Batch status",
  "Starts",
  "Ends",
  "Status",
  "Applied",
] as const;

/** One header list per log of the audit area (the log page's own CSV columns; times in India time). */
export const AUDIT_LOG_EXPORT_HEADERS = {
  audit: ["Occurred at", "Action", "Record type", "Record ID", "Actor type", "Actor ID", "Actor name", "Organisation ID", "Organisation", "Request ID", "Details"],
  security: ["Occurred at", "Event", "Severity", "Account ID", "Account name", "Browser", "Details"],
  "data-access": ["Occurred at", "Access", "Data category", "Accessed by (ID)", "Accessed by", "Organisation", "Subject type", "Subject ID", "Subject account ID", "Subject name", "Reason", "Details"],
} as const;

export const OFFICE_EXPENSE_EXPORT_HEADERS = ["Date", "Type", "What for", "Paid to", "How paid", "Amount", "Currency", "Note", "Receipt attached", "Added by", "Added on"] as const;

/** Fixed columns of the answers download; one column per question marked for downloads follows at run time. */
export const FORM_ENTRY_EXPORT_HEADERS = ["Reference", "Received on"] as const;

/** One header list per dataset (the analytics module's own CSV columns; pseudonymous ids only). */
export const ANALYTICS_EXPORT_HEADERS = {
  daily_metrics: ["date", "metric", "dimension", "dimension_value", "value", "computed_at"],
  events: ["occurred_at", "event", "source", "path", "props", "session_id"],
  sessions: [
    "session_id",
    "started_at",
    "last_seen_at",
    "landing_path",
    "exit_path",
    "referrer_domain",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "device_type",
    "browser",
    "os",
    "country",
    "locale",
    "new_visitor",
    "page_views",
    "events",
    "bounce",
    "duration_seconds",
    "consent_level",
  ],
} as const;
