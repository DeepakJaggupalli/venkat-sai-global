import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import type { StaffTableKey } from "@/db/schema/staff-table-views";
import { CV_SUBMISSION_FILTER_KEYS } from "@/modules/operations/cv-submission-schemas";
import { TABLE_TOOLS } from "@/modules/table-views/registry";

/**
 * Export centre registry (client-safe): every list that can be downloaded from /admin/exports. Each entry copies the
 * permission and switches of its own download route (the route checks them again), names its own switch
 * (exports.list_*: offered in the centre and its weekly exports send) and whitelists the filter parameters its route
 * reads. Lists with saved filters (table tools) name their table key so a staff member's own saved filters can be
 * offered. Column headers live in columns.ts (server-only, next to the routes' column lists).
 */

export const EXPORT_LIST_KEYS = ["cv_submissions", "candidates", "applications", "partner_submissions", "referrals", "resume_requests", "call_backs", "requirements"] as const;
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
};

const withoutSort = (key: StaffTableKey) => TABLE_TOOLS[key].params.map((p) => p.param).filter((p) => p !== "sort" && p !== "dir");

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

export function exportScheduleDownloadPath(id: string): string {
  return `${EXPORT_SCHEDULES_PATH}/${id}/download`;
}
