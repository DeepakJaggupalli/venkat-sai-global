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
