import { FORM_DOWNLOAD_PERMISSION } from "@/app/admin/settings/forms/_components/paths";
import { TAXONOMIES, TAXONOMY_KINDS } from "@/app/admin/settings/taxonomies/_lib/config";
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import type { StaffTableKey } from "@/db/schema/staff-table-views";
import { EXPORT_DATASETS, type ExportDataset } from "@/modules/analytics/schemas";
import { BOOKINGS_ADMIN_PATH, BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";
import { CUSTOM_FIELD_FORM_LABELS } from "@/modules/form-fields/schemas";
import { OFFICE_EXPENSES_PATH, OFFICE_EXPENSES_PERMISSION } from "@/modules/office-expenses/rules";
import { CV_SUBMISSION_FILTER_KEYS } from "@/modules/operations/cv-submission-schemas";
import { PIPELINE_VIEW_PERMISSIONS } from "@/modules/requirement-pipeline/stages";
import { TABLE_TOOLS } from "@/modules/table-views/registry";

/**
 * Export centre registry (client-safe): every list that can be downloaded from /admin/exports. Each entry copies the
 * permission and switches of its own download route (the route checks them again), names its own switch
 * (exports.list_*: offered in the centre and its weekly exports send) and whitelists the filter parameters its route
 * reads. Lists with saved filters (table tools) name their table key so a staff member's own saved filters can be
 * offered. Column headers live in columns.ts (server-only, next to the routes' column lists).
 */

export const EXPORT_LIST_KEYS = [
  "cv_submissions",
  "candidates",
  "applications",
  "partner_submissions",
  "referrals",
  "resume_requests",
  "call_backs",
  "requirements",
  "bookings",
  "pipeline",
  "training_batches",
  "audit_log",
  "office_expenses",
  "form_entries",
  "taxonomies",
  "analytics",
] as const;
export type ExportListKey = (typeof EXPORT_LIST_KEYS)[number];

export type ExportListDef = {
  key: ExportListKey;
  label: string;
  description: string;
  /** The download route (GET; reads the list's filters plus cols and format). */
  href: string;
  /** The list page in the Command Centre. */
  listHref: string;
  permission: PlatformPermission | readonly PlatformPermission[];
  mode: "all" | "any";
  /** The list's own export centre switch (its parents carry the list's own switches, such as site.referrals). */
  feature: FeatureKey;
  /** Filter parameters the route reads; anything else is dropped from a saved query. */
  filterKeys: readonly string[];
  /** The list's saved filters (table tools), when it has them. */
  tableKey?: StaffTableKey;
  /** Query that means "every row" when no filter is chosen (some routes default to a narrower view). */
  allRowsQuery?: string;
  /**
   * Lists that are really several sheets (which log, form, reference list or dataset): the parameter and its values,
   * offered as a plain choice in the centre and in weekly exports. The first value is the default (allRowsQuery). An
   * option may need its own permission or switch (the route checks them again).
   */
  choice?: ExportListChoice;
};

export type ExportChoiceOption = { value: string; label: string; permission?: PlatformPermission; feature?: FeatureKey };
export type ExportListChoice = { param: string; label: string; options: readonly ExportChoiceOption[] };

const withoutSort = (key: StaffTableKey) => TABLE_TOOLS[key].params.map((p) => p.param).filter((p) => p !== "sort" && p !== "dir");

/** The three logs of /admin/audit (values of `log`, as its own CSV download). */
export const AUDIT_LOG_CHOICES = { audit: "Audit trail", security: "Security events", "data-access": "Data-access log" } as const;
export type AuditLogChoice = keyof typeof AUDIT_LOG_CHOICES;
export const AUDIT_LOG_VALUES = Object.keys(AUDIT_LOG_CHOICES) as [AuditLogChoice, ...AuditLogChoice[]];
/** Filter keys of the three log pages (auditFilterSchema, securityFilterSchema, dataAccessFilterSchema; server-only there). */
const AUDIT_FILTER_KEYS = ["log", "actor", "action", "entity", "entityId", "org", "user", "type", "severity", "subject", "category", "accessType", "from", "to"] as const;

/** The forms whose extra answers can be downloaded (CV answers are columns of the CV download). */
export const FORM_ENTRY_FORMS = ["requirement", "callback"] as const satisfies readonly (keyof typeof FORM_DOWNLOAD_PERMISSION)[];
export type FormEntryForm = (typeof FORM_ENTRY_FORMS)[number];
/** Call-back answers are open to staff only while call-back requests are on (as the form's own download). */
export const FORM_ENTRY_FEATURES: Partial<Record<FormEntryForm, FeatureKey>> = { callback: "site.callbacks" };

export const ANALYTICS_DATASET_LABELS = { daily_metrics: "Daily figures", events: "Events", sessions: "Visits (sessions)" } as const satisfies Record<ExportDataset, string>;
/** Daily figures first: the smallest and most used dataset is the default. */
export const ANALYTICS_DATASETS: readonly ExportDataset[] = ["daily_metrics", ...EXPORT_DATASETS.filter((d) => d !== "daily_metrics")];

export const EXPORT_LISTS: Record<ExportListKey, ExportListDef> = {
  cv_submissions: {
    key: "cv_submissions",
    label: "Applicants and CVs",
    description: "CVs sent through the website, posters, partners and the office, with experience, status and staff remarks.",
    href: "/admin/cv-submissions/export",
    listHref: "/admin/cv-submissions",
    permission: "candidates.view",
    mode: "all",
    feature: "exports.list_cv_submissions",
    filterKeys: CV_SUBMISSION_FILTER_KEYS,
    tableKey: "cv_submissions",
  },
  candidates: {
    key: "candidates",
    label: "People Portal candidates",
    description: "Candidate profiles from the People Portal: trade, location, experience, availability and verification.",
    href: "/admin/candidates/export",
    listHref: "/admin/candidates",
    permission: "candidates.view",
    mode: "all",
    feature: "exports.list_candidates",
    filterKeys: withoutSort("candidates"),
    tableKey: "candidates",
  },
  applications: {
    key: "applications",
    label: "Pipeline applications",
    description: "Applications to jobs and requirements with their stage, status, source, partner and owner.",
    href: "/admin/pipeline/export",
    listHref: "/admin/pipeline",
    permission: ["recruitment.view", "recruitment.manage"],
    mode: "any",
    feature: "exports.list_applications",
    filterKeys: ["requirement", "job", "partner", "owner", "stage", "status", "source", "shared", "q"],
  },
  partner_submissions: {
    key: "partner_submissions",
    label: "Partner submissions",
    description: "Candidates sent by recruitment partners, with the review status and the application made from them.",
    href: "/admin/partners/submissions/export",
    listHref: "/admin/partners/submissions",
    permission: ["recruitment.view", "recruitment.manage", "partners.view"],
    mode: "any",
    feature: "exports.list_partner_submissions",
    filterKeys: ["status", "partner", "assignment"],
    allRowsQuery: "status=all",
  },
  referrals: {
    key: "referrals",
    label: "Referred CVs and rewards",
    description: "CVs that came through referral links, the referrer and any reward paid (each amount with its currency).",
    href: "/admin/referrals/export",
    listHref: "/admin/referrals",
    permission: "candidates.manage",
    mode: "all",
    feature: "exports.list_referrals",
    filterKeys: ["reward", "referrer", "q"],
  },
  resume_requests: {
    key: "resume_requests",
    label: "Resume requests",
    description: "Requests for the resume writing service with their status and payment reference.",
    href: "/admin/resume-requests/export",
    listHref: "/admin/resume-requests",
    permission: "candidates.manage",
    mode: "all",
    feature: "exports.list_resume_requests",
    filterKeys: ["status", "q"],
  },
  call_backs: {
    key: "call_backs",
    label: "Call-back requests",
    description: "Requests to be phoned back: topic, language, preferred time, status and the last call outcome.",
    href: "/admin/exports/download/call-backs",
    listHref: "/admin/call-backs",
    permission: "candidates.manage",
    mode: "all",
    feature: "exports.list_call_backs",
    filterKeys: ["status", "topic", "language", "q"],
  },
  requirements: {
    key: "requirements",
    label: "Workforce requirements",
    description: "Employer requirements with organisation, country, positions, status and owner. Internal notes are never included.",
    href: "/admin/exports/download/requirements",
    listHref: "/admin/requirements",
    permission: "requirements.view",
    mode: "all",
    feature: "exports.list_requirements",
    filterKeys: withoutSort("requirements"),
    tableKey: "requirements",
    allRowsQuery: "status=all",
  },
  bookings: {
    key: "bookings",
    label: "Test and training bookings",
    description: "Everyone booked on trade test, training and interview days: date, seats, status and interview result. Phone numbers masked without contact permission; staff notes are never included.",
    href: "/admin/exports/download/bookings",
    listHref: BOOKINGS_ADMIN_PATH,
    permission: BOOKINGS_PERMISSION,
    mode: "all",
    feature: "exports.list_bookings",
    filterKeys: ["slot", "kind", "status", "from", "to", "q"],
  },
  pipeline: {
    key: "pipeline",
    label: "Requirement pipeline boards",
    description: "Each person on the board of every open requirement (or of one requirement) and the column they are in. No contact details.",
    href: "/admin/exports/download/pipeline",
    listHref: "/admin/requirements",
    permission: PIPELINE_VIEW_PERMISSIONS,
    mode: "all",
    feature: "exports.list_pipeline",
    filterKeys: ["requirement", "column", "q"],
  },
  training_batches: {
    key: "training_batches",
    label: "Training batch enrolments",
    description: "People enrolled in training batches with the course, batch, dates and enrolment status.",
    href: "/admin/exports/download/training-batches",
    listHref: "/admin/training/batches",
    permission: ["training.view", "training.manage"],
    mode: "any",
    feature: "exports.list_training_batches",
    filterKeys: ["batch", "course", "status"],
  },
  audit_log: {
    key: "audit_log",
    label: "Audit log",
    description: "The audit trail, security events or data-access log, newest first, with the log page's filters. Details as JSON text.",
    href: "/admin/exports/download/audit-log",
    listHref: "/admin/audit",
    permission: "audit.view",
    mode: "all",
    feature: "exports.list_audit_log",
    filterKeys: AUDIT_FILTER_KEYS,
    allRowsQuery: "log=audit",
    choice: { param: "log", label: "Log", options: AUDIT_LOG_VALUES.map((value) => ({ value, label: AUDIT_LOG_CHOICES[value] })) },
  },
  office_expenses: {
    key: "office_expenses",
    label: "Office expense book",
    description: "Office expenses and cash into petty cash, this month unless a range is given. Each amount next to its currency; amounts in different currencies are never added.",
    href: "/admin/exports/download/office-expenses",
    listHref: OFFICE_EXPENSES_PATH,
    permission: OFFICE_EXPENSES_PERMISSION,
    mode: "all",
    feature: "exports.list_office_expenses",
    filterKeys: ["from", "to"],
  },
  form_entries: {
    key: "form_entries",
    label: "Answers to extra questions",
    description: "Answers to the extra questions on the public forms, one column per question marked for downloads. Each form follows its records' own permission.",
    href: "/admin/exports/download/form-entries",
    listHref: "/admin/settings/forms",
    permission: [...new Set(FORM_ENTRY_FORMS.map((form) => FORM_DOWNLOAD_PERMISSION[form]))],
    mode: "any",
    feature: "exports.list_form_entries",
    filterKeys: ["form"],
    allRowsQuery: `form=${FORM_ENTRY_FORMS[0]}`,
    choice: {
      param: "form",
      label: "Form",
      options: FORM_ENTRY_FORMS.map((value) => ({ value, label: CUSTOM_FIELD_FORM_LABELS[value], permission: FORM_DOWNLOAD_PERMISSION[value], feature: FORM_ENTRY_FEATURES[value] })),
    },
  },
  taxonomies: {
    key: "taxonomies",
    label: "Reference lists",
    description: "One reference list of Settings (countries, languages, currencies, trades, skills and the rest) with the same columns as its import file.",
    href: "/admin/exports/download/taxonomies",
    listHref: "/admin/settings/taxonomies",
    permission: "settings.view",
    mode: "all",
    feature: "exports.list_taxonomies",
    filterKeys: ["kind"],
    allRowsQuery: `kind=${TAXONOMY_KINDS[0]}`,
    choice: { param: "kind", label: "Reference list", options: TAXONOMY_KINDS.map((value) => ({ value, label: TAXONOMIES[value].title })) },
  },
  analytics: {
    key: "analytics",
    label: "Website analytics",
    description: "Daily figures, events or visits of the website, the last 30 days unless a range is given. Pseudonymous: no visitor or account ids, no form contents.",
    href: "/admin/exports/download/analytics",
    listHref: "/admin/analytics/exports",
    permission: "analytics.export",
    mode: "all",
    feature: "exports.list_analytics",
    filterKeys: ["dataset", "range", "from", "to"],
    allRowsQuery: "dataset=daily_metrics",
    choice: { param: "dataset", label: "Data", options: ANALYTICS_DATASETS.map((value) => ({ value, label: ANALYTICS_DATASET_LABELS[value] })) },
  },
};

export function isExportListKey(value: unknown): value is ExportListKey {
  return typeof value === "string" && (EXPORT_LIST_KEYS as readonly string[]).includes(value);
}

export function exportList(key: ExportListKey): ExportListDef {
  return EXPORT_LISTS[key];
}

/** Permission(s) as the mutable array staffCan expects. */
export function listPermission(def: ExportListDef): PlatformPermission | PlatformPermission[] {
  return typeof def.permission === "string" ? def.permission : [...def.permission];
}

/** Longest single filter value kept (as table tools). */
const FILTER_VALUE_MAX = 200;

/** The list's own filters from a query string: whitelisted keys only, in registry order, values trimmed. */
export function cleanListQuery(def: Pick<ExportListDef, "filterKeys">, source: string): string {
  const input = new URLSearchParams(source.replace(/^\?/, ""));
  const out = new URLSearchParams();
  for (const key of def.filterKeys) {
    for (const raw of input.getAll(key)) {
      const value = raw.trim();
      if (value && value.length <= FILTER_VALUE_MAX) out.append(key, value);
    }
  }
  return out.toString();
}

export const EXPORT_FORMAT_LABELS = { xlsx: "Excel", csv: "CSV" } as const;

/**
 * The download link: the list route with its filters (or the "every row" query), the chosen columns (empty = all)
 * and the format. Columns and format are read only while their switches are on.
 */
export function exportDownloadHref(def: ExportListDef, opts: { query?: string; columns?: readonly string[]; format?: "xlsx" | "csv" }): string {
  const params = new URLSearchParams(cleanListQuery(def, opts.query ?? "") || def.allRowsQuery || "");
  if (opts.columns?.length) params.set("cols", opts.columns.join(","));
  if (opts.format === "csv") params.set("format", "csv");
  const qs = params.toString();
  return qs ? `${def.href}?${qs}` : def.href;
}

export const EXPORTS_PATH = "/admin/exports";
export const EXPORT_SCHEDULES_PATH = "/admin/exports/schedules";

export function exportListPath(key: ExportListKey): string {
  return `${EXPORTS_PATH}/${key}`;
}

export function exportSchedulePath(id: string): string {
  return `${EXPORT_SCHEDULES_PATH}/${id}`;
}

/** The value of a list's choice named in a query, when it is one of its values. */
export function exportChoiceValue(def: Pick<ExportListDef, "choice">, query: string): string | null {
  if (!def.choice) return null;
  const value = new URLSearchParams(query.replace(/^\?/, "")).get(def.choice.param);
  return value && def.choice.options.some((o) => o.value === value) ? value : null;
}

/** "Log: Security events" for a saved query (the first option when none is named); null when the list has no choice. */
export function exportChoiceLabel(def: Pick<ExportListDef, "choice">, query: string): string | null {
  const option = exportChoiceOption(def, query);
  return def.choice && option ? `${def.choice.label}: ${option.label}` : null;
}

/** The choice option a saved query opens (the first option when none is named: the "every row" query); null without a choice. */
export function exportChoiceOption(def: Pick<ExportListDef, "choice">, query: string): ExportChoiceOption | null {
  if (!def.choice) return null;
  const value = exportChoiceValue(def, query) ?? def.choice.options[0]?.value;
  return def.choice.options.find((o) => o.value === value) ?? null;
}

export function exportScheduleDownloadPath(id: string): string {
  return `${EXPORT_SCHEDULES_PATH}/${id}/download`;
}
