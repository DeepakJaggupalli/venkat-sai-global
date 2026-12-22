import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import type { StaffTableKey } from "@/db/schema/staff-table-views";

/**
 * The Command Centre lists with table tools (client-safe). Each entry mirrors its page: the path, the permission its
 * page asks for, the search parameters its FilterBar controls (plus sort and dir, never page) and the columns a staff
 * member may hide. Keep it in step when a page gains a filter or a column.
 */

export type TableToolColumn = {
  id: string;
  label: string;
  /** Always shown (the column that names the row). */
  required?: boolean;
  /** The page shows this column only while this switch is on. */
  feature?: FeatureKey;
};

export type TableToolParam = { param: string; label: string };

export type TableToolDef = {
  key: StaffTableKey;
  path: string;
  label: string;
  permission: PlatformPermission;
  params: readonly TableToolParam[];
  columns: readonly TableToolColumn[];
};

const SORT_PARAMS: readonly TableToolParam[] = [
  { param: "sort", label: "Sort" },
  { param: "dir", label: "Order" },
];

export const TABLE_TOOLS: Record<StaffTableKey, TableToolDef> = {
  cv_submissions: {
    key: "cv_submissions",
    path: "/admin/cv-submissions",
    label: "Applicants and CVs",
    permission: "candidates.view",
    params: [
      { param: "q", label: "Search" },
      { param: "status", label: "Status" },
      { param: "trade", label: "Trade" },
      { param: "country", label: "Country" },
      { param: "expiring", label: "Expiring soon" },
      { param: "requirement", label: "Applied for" },
      { param: "source", label: "Source" },
      { param: "cv", label: "CV" },
      { param: "branch", label: "Branch" },
      ...SORT_PARAMS,
    ],
    columns: [
      { id: "sno", label: "S.No" },
      { id: "name", label: "Name", required: true },
      { id: "trade", label: "Trade" },
      { id: "passport", label: "Passport No" },
      { id: "abroad", label: "Exp abroad" },
      { id: "india", label: "Exp India" },
      { id: "email", label: "Email" },
      { id: "phone", label: "Phone" },
      { id: "requirement", label: "Applied for" },
      { id: "date", label: "Applied on" },
      { id: "status", label: "Status" },
      { id: "actions", label: "CV and status" },
    ],
  },
  candidates: {
    key: "candidates",
    path: "/admin/candidates",
    label: "Candidates",
    permission: "candidates.view",
    params: [
      { param: "q", label: "Search" },
      { param: "skillIds", label: "Skill" },
      { param: "industryIds", label: "Industry" },
      { param: "countryCode", label: "Lives in" },
      { param: "preferredCountryCode", label: "Wants to work in" },
      { param: "availability", label: "Availability" },
      { param: "experienceMinYears", label: "Experience" },
      { param: "languageCodes", label: "Language" },
      { param: "minVerificationLevel", label: "Verification" },
      { param: "openToOverseas", label: "Open to overseas" },
      { param: "passportValid", label: "Valid passport" },
      { param: "expiringSoon", label: "Expiring soon" },
      { param: "verifiedSkillsOnly", label: "Verified skills only" },
      { param: "verifiedCredentialsOnly", label: "Verified credentials only" },
      { param: "assessedOnly", label: "Assessed" },
      { param: "activeWithinDays", label: "Active" },
      { param: "includeHidden", label: "Include hidden profiles" },
      ...SORT_PARAMS,
    ],
    columns: [
      { id: "name", label: "Candidate", required: true },
      { id: "location", label: "Location" },
      { id: "experience", label: "Experience" },
      { id: "skills", label: "Skills" },
      { id: "verification", label: "Verification" },
      { id: "availability", label: "Availability" },
      { id: "active", label: "Last active" },
    ],
  },
  requirements: {
    key: "requirements",
    path: "/admin/requirements",
    label: "Workforce requirements",
    permission: "requirements.view",
    params: [
      { param: "q", label: "Search" },
      { param: "status", label: "Status" },
      { param: "urgency", label: "Urgency" },
      { param: "source", label: "Source" },
      { param: "assignee", label: "Owner" },
      { param: "country", label: "Country" },
      ...SORT_PARAMS,
    ],
    columns: [
      { id: "title", label: "Requirement", required: true },
      { id: "positions", label: "Positions" },
      { id: "status", label: "Status" },
      { id: "urgency", label: "Urgency" },
      { id: "papers", label: "Papers", feature: "ops.employer_papers" },
      { id: "owner", label: "Owner" },
      { id: "joining", label: "Joining by" },
      { id: "submitted", label: "Submitted" },
    ],
  },
  jobs: {
    key: "jobs",
    path: "/admin/jobs",
    label: "Jobs",
    permission: "jobs.view",
    params: [
      { param: "q", label: "Search" },
      { param: "statuses", label: "Status" },
      { param: "organizationId", label: "Employer" },
      { param: "countryCodes", label: "Country" },
      { param: "categoryIds", label: "Category" },
      { param: "overseas", label: "Overseas" },
      { param: "featuredOnly", label: "Featured" },
      { param: "managedOnly", label: "Venkat Sai-managed" },
      { param: "infoSource", label: "Information" },
      ...SORT_PARAMS,
    ],
    columns: [
      { id: "title", label: "Job", required: true },
      { id: "status", label: "Status" },
      { id: "apps", label: "Applications" },
      { id: "closes", label: "Closes" },
    ],
  },
  leads: {
    key: "leads",
    path: "/admin/leads",
    label: "Leads",
    permission: "leads.view",
    params: [
      { param: "q", label: "Search" },
      { param: "status", label: "Status" },
      { param: "type", label: "Type" },
      { param: "source", label: "Source" },
      { param: "assignee", label: "Owner" },
      { param: "due", label: "Follow-up" },
      ...SORT_PARAMS,
    ],
    columns: [
      { id: "name", label: "Lead", required: true },
      { id: "status", label: "Status" },
      { id: "source", label: "Source" },
      { id: "owner", label: "Owner" },
      { id: "followUp", label: "Next follow-up" },
      { id: "created", label: "Created" },
    ],
  },
};

export function tableTool(key: StaffTableKey): TableToolDef {
  return TABLE_TOOLS[key];
}
