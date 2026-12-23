/**
 * Import centre (/admin/imports): the kinds of file, their columns and the shapes shared by the page, its route
 * handlers and the service (client-safe: no server imports). The CV import keeps its own page and module
 * (src/modules/operations/cv-import*.ts).
 */
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import type { DataImportKind } from "@/db/schema/data-imports";

export type { DataImportKind };

export const IMPORT_CENTRE_PATH = "/admin/imports";
export const IMPORT_TEMPLATE_PATH = "/admin/imports/template";
export const IMPORT_CHECK_PATH = "/admin/imports/check";
export const IMPORT_RUN_PATH = "/admin/imports/run";
export const IMPORT_ERRORS_PATH = "/admin/imports/errors";
export const importBatchHref = (id: string): string => `${IMPORT_CENTRE_PATH}/${id}`;
export const importTemplateHref = (kind: DataImportKind): string => `${IMPORT_TEMPLATE_PATH}?kind=${kind}`;

/** Same limit as the CV import: keeps the request under the 4.5 MB body limit. */
export const IMPORT_MAX_BYTES = 4 * 1024 * 1024;
export const IMPORT_ACCEPT = ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** Rows listed per group on the preview (counts are always complete). */
export const IMPORT_PREVIEW_LIMIT = 200;
/** The template's example row carries this text in its last column; such rows are never imported. */
export const IMPORT_EXAMPLE_MARK = "Example, delete this row";

export const IMPORT_KIND_LABELS: Record<DataImportKind, string> = {
  leads: "Employers and contacts",
  requirements: "Requirements",
};

/** Where each kind of row goes, in one line for the page. */
export const IMPORT_KIND_HINTS: Record<DataImportKind, string> = {
  leads: "Each row becomes a lead in Leads and enquiries (source Import). Companies are not made into employer accounts.",
  requirements: "Each row becomes a requirement with one role (source Import, status Submitted) for staff to review. Nothing is approved or published.",
};

/** Switch and permission per kind (both needed, plus admin.import_centre). */
export const IMPORT_KIND_FEATURE: Record<DataImportKind, FeatureKey> = {
  leads: "imports.leads",
  requirements: "imports.requirements",
};
export const IMPORT_KIND_PERMISSION: Record<DataImportKind, PlatformPermission> = {
  leads: "leads.manage",
  requirements: "requirements.manage",
};

/** Lead types an import may set (candidates are never imported here: the CV import is for workers). Blank = employer. */
export const LEAD_IMPORT_TYPES = ["employer", "partner", "institution", "other"] as const;
export type LeadImportType = (typeof LEAD_IMPORT_TYPES)[number];

/** Requirements that count as "already there": not cancelled or closed, created within this many days. */
export const REQUIREMENT_DUPLICATE_DAYS = 365;

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

export type LeadImportField = "type" | "company" | "name" | "designation" | "phone" | "email" | "country" | "city" | "interest" | "notes";
export type RequirementImportField =
  | "company"
  | "contactName"
  | "designation"
  | "phone"
  | "email"
  | "title"
  | "kind"
  | "trade"
  | "role"
  | "positions"
  | "country"
  | "location"
  | "salaryMin"
  | "salaryMax"
  | "currency"
  | "period"
  | "experienceMin"
  | "experienceMax"
  | "joiningBy"
  | "notes";
export type ImportField = LeadImportField | RequirementImportField;

export type ImportColumn<F extends ImportField = ImportField> = {
  field: F;
  /** Header in our template ("*" marks a needed column). */
  header: string;
  label: string;
  required: boolean;
  /** Header names accepted from other sheets, compared after lower-casing and removing punctuation, "*" and brackets. */
  aliases: readonly string[];
  width: number;
  /** Excel keeps the column as text (phones, dates typed day first). */
  text?: boolean;
};

const PHONE_ALIASES = ["phone", "mobile", "phone number", "mobile number", "phone no", "mobile no", "contact number", "contact no", "whatsapp", "whatsapp number", "tel", "telephone", "cell"];
const EMAIL_ALIASES = ["email", "e mail", "email id", "email address", "mail", "mail id"];
const COMPANY_ALIASES = ["company", "company name", "organisation", "organization", "organisation name", "organization name", "employer", "employer name", "client", "client name", "firm", "business", "business name"];

export const LEAD_IMPORT_COLUMNS: readonly ImportColumn<LeadImportField>[] = [
  { field: "type", header: "Type", label: "Type", required: false, aliases: ["type", "lead type", "kind", "category"], width: 16 },
  { field: "company", header: "Company", label: "Company", required: false, aliases: [...COMPANY_ALIASES, "institution", "institute", "college", "agency", "partner"], width: 30 },
  { field: "name", header: "Contact name", label: "Contact name", required: false, aliases: ["contact name", "contact person", "name", "person", "full name", "contact"], width: 26 },
  { field: "designation", header: "Designation", label: "Designation", required: false, aliases: ["designation", "position", "job title", "title", "role"], width: 20 },
  { field: "phone", header: "Phone", label: "Phone", required: false, aliases: PHONE_ALIASES, width: 18, text: true },
  { field: "email", header: "Email", label: "Email", required: false, aliases: EMAIL_ALIASES, width: 28 },
  { field: "country", header: "Country", label: "Country", required: false, aliases: ["country", "country code"], width: 18 },
  { field: "city", header: "City", label: "City", required: false, aliases: ["city", "town", "location", "place"], width: 18 },
  { field: "interest", header: "Interested in", label: "Interested in", required: false, aliases: ["interested in", "interest", "looking for", "services", "requirement"], width: 30 },
  { field: "notes", header: "Notes", label: "Notes", required: false, aliases: ["notes", "note", "remarks", "remark", "comments", "comment"], width: 36 },
];


export const REQUIREMENT_IMPORT_COLUMNS: readonly ImportColumn<RequirementImportField>[] = [
  { field: "company", header: "Company*", label: "Company", required: true, aliases: COMPANY_ALIASES, width: 30 },
  { field: "contactName", header: "Contact name*", label: "Contact name", required: true, aliases: ["contact name", "contact person", "contact", "name"], width: 24 },
  { field: "designation", header: "Contact designation", label: "Contact designation", required: false, aliases: ["contact designation", "designation"], width: 20 },
  { field: "phone", header: "Phone", label: "Phone", required: false, aliases: PHONE_ALIASES, width: 18, text: true },
  { field: "email", header: "Email", label: "Email", required: false, aliases: EMAIL_ALIASES, width: 26 },
  { field: "title", header: "Requirement title", label: "Requirement title", required: false, aliases: ["requirement title", "title", "requirement", "project", "project name"], width: 28 },
  { field: "kind", header: "Kind", label: "Kind", required: false, aliases: ["kind", "type", "requirement type", "hiring type"], width: 14 },
  { field: "trade", header: "Trade", label: "Trade", required: false, aliases: ["trade", "trade category", "category"], width: 24 },
  { field: "role", header: "Role title", label: "Role title", required: false, aliases: ["role title", "role", "position", "job title", "post"], width: 26 },
  { field: "positions", header: "Positions*", label: "Positions", required: true, aliases: ["positions", "number of positions", "no of positions", "quantity", "qty", "vacancies", "openings", "headcount", "manpower", "nos"], width: 11 },
  { field: "country", header: "Country", label: "Country", required: false, aliases: ["country", "work country", "country of work", "destination", "country code"], width: 18 },
  { field: "location", header: "Work location", label: "Work location", required: false, aliases: ["work location", "location", "locations", "site", "work site", "city"], width: 20 },
  { field: "salaryMin", header: "Salary from", label: "Salary from", required: false, aliases: ["salary from", "salary min", "min salary", "minimum salary", "salary", "basic salary"], width: 12 },
  { field: "salaryMax", header: "Salary to", label: "Salary to", required: false, aliases: ["salary to", "salary max", "max salary", "maximum salary"], width: 12 },
  { field: "currency", header: "Currency", label: "Currency", required: false, aliases: ["currency", "salary currency"], width: 11 },
  { field: "period", header: "Salary period", label: "Salary period", required: false, aliases: ["salary period", "period", "pay period", "per"], width: 13 },
  { field: "experienceMin", header: "Experience from (yrs)", label: "Experience from", required: false, aliases: ["experience from", "experience min", "min experience", "minimum experience", "experience", "exp", "experience years", "years of experience"], width: 13 },
  { field: "experienceMax", header: "Experience to (yrs)", label: "Experience to", required: false, aliases: ["experience to", "experience max", "max experience", "maximum experience"], width: 13 },
  { field: "joiningBy", header: "Joining by (DD-MM-YYYY)", label: "Joining by", required: false, aliases: ["joining by", "joining date", "mobilisation date", "mobilization date", "start date", "required by"], width: 16, text: true },
  { field: "notes", header: "Notes", label: "Notes", required: false, aliases: ["notes", "note", "remarks", "remark", "description", "details", "comments"], width: 36 },
];

/**
 * Columns of which at least one must be in the file (and filled in on each row): a lead needs a company or a contact
 * name; a requirement role needs a role title or a trade (the trade name is then the role title).
 */
export const IMPORT_NEEDS_ONE_OF: Record<DataImportKind, readonly ImportField[]> = {
  leads: ["company", "name"],
  requirements: ["role", "trade"],
};

export function importColumns(kind: "leads"): readonly ImportColumn<LeadImportField>[];
export function importColumns(kind: "requirements"): readonly ImportColumn<RequirementImportField>[];
export function importColumns(kind: DataImportKind): readonly ImportColumn[];
export function importColumns(kind: DataImportKind): readonly ImportColumn[] {
  return kind === "leads" ? LEAD_IMPORT_COLUMNS : REQUIREMENT_IMPORT_COLUMNS;
}

/** Header text → comparable key ("Contact Name *" → "contact name", "Positions (nos)" → "positions"). */
export function headerKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/e-mail/g, "email")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------
// Preview and result
// ---------------------------------------------------------------------------

/** ready = will be added; duplicate = possibly already there (added only when ticked); problem = fix the file first. */
export type ImportRowStatus = "ready" | "duplicate" | "problem";

export const IMPORT_STATUS_LABELS: Record<ImportRowStatus, string> = {
  ready: "Ready",
  duplicate: "Possible duplicate",
  problem: "Needs fixing",
};

/** One row as the preview shows it (only what the file holds, plus what it matched). */
export type ImportRowView = {
  /** Row number in Excel. */
  row: number;
  /** Company (both kinds). */
  title: string;
  /** Contact name (leads) or role and positions (requirements). */
  subtitle: string;
  /** Short facts: phone, email, country, salary with its currency... */
  details: string[];
  status: ImportRowStatus;
  /** Problems (problem) or why it may be a duplicate (duplicate). */
  reasons: string[];
  /** The row is imported, but something should be known ("Matches employer X", "Joining date has passed"). */
  notes: string[];
};

export type ImportCounts = Record<ImportRowStatus, number>;

export type ImportPreview = {
  kind: DataImportKind;
  fileName: string;
  /** SHA-256 of the checked file: the import refuses a different file. */
  fileHash: string;
  sheetName: string;
  headerRow: number;
  columnsUsed: string[];
  columnsNotUsed: string[];
  /** Rows found (blank rows and the template's example row are not counted). */
  totalRows: number;
  counts: ImportCounts;
  rows: Record<ImportRowStatus, ImportRowView[]>;
  previewLimit: number;
};

export type ImportResult = {
  batchId: string;
  kind: DataImportKind;
  fileName: string;
  totalRows: number;
  created: number;
  skipped: number;
  /** Possible duplicates that were ticked and added. */
  keptDuplicates: number;
  counts: ImportCounts;
};
