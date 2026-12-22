import "server-only";

import type { ExportListKey } from "./centre";
import { CV_SUBMISSION_EXPORT_HEADERS } from "./cv-submissions";
import { CALL_BACK_EXPORT_HEADERS, REQUIREMENT_EXPORT_HEADERS } from "./lists/headers";

/**
 * Column choice of a download (exports.columns). A column id is the slug of its header ("Passport No" ->
 * "passport-no"); S.No is always kept (buildXlsx adds it). Unknown ids are ignored; when none is known, every column
 * stays. The header lists below mirror the routes' own column lists: keep them in step when a route gains a column.
 * Columns a route adds at run time (answers to extra questions) are kept only when no column is chosen.
 */

export const EXPORT_COLUMNS_PARAM = "cols";
export const EXPORT_FORMAT_PARAM = "format";
/** Most column ids read from one link. */
const MAX_COLUMN_IDS = 60;

export function columnId(header: string): string {
  return header
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const PERSON_HEADERS = ["Name", "Trade", "Passport No", "Phone number(s)", "Candidate notes", "Staff remarks"] as const;

const EXPORT_LIST_HEADERS: Record<ExportListKey, readonly string[]> = {
  cv_submissions: CV_SUBMISSION_EXPORT_HEADERS,
  candidates: [...PERSON_HEADERS, "Lives in", "Experience", "Availability", "Passport status", "Open to overseas", "Verification", "Last active"],
  applications: [...PERSON_HEADERS, "Job / requirement", "Employer", "Stage", "Status", "Source", "Partner", "Owner", "Application", "Applied"],
  partner_submissions: [...PERSON_HEADERS, "Partner", "Job / requirement", "Status", "Application", "Submission", "Submitted"],
  referrals: [
    "Referred person",
    "Trade",
    "CV reference",
    "CV status",
    "Reward",
    "Referred by",
    "Referrer mobile",
    "Referrer code",
    "Amount paid",
    "Currency",
    "Paid on",
    "Paid by",
    "Payment note",
    "Same number as referrer",
    "CV received",
  ],
  resume_requests: [...PERSON_HEADERS, "Price", "Payment reference", "Status", "Reference", "Received"],
  call_backs: CALL_BACK_EXPORT_HEADERS,
  requirements: REQUIREMENT_EXPORT_HEADERS,
};

export type ExportColumnOption = { id: string; label: string };

/** The columns of a list as checkbox options, in file order. */
export function exportColumnOptions(key: ExportListKey): ExportColumnOption[] {
  return EXPORT_LIST_HEADERS[key].map((label) => ({ id: columnId(label), label }));
}

/** Known column ids of the list, each once, in file order (for saving a schedule). Empty = every column. */
export function cleanColumnIds(key: ExportListKey, ids: readonly string[]): string[] {
  const wanted = new Set(ids);
  const known = exportColumnOptions(key).filter((c) => wanted.has(c.id));
  return known.length === EXPORT_LIST_HEADERS[key].length ? [] : known.map((c) => c.id);
}

/** Column ids from a link: `cols=a,b` (or repeated `cols`), lower case, at most MAX_COLUMN_IDS. Null = not given. */
export function parseColumnParam(url: URL): string[] | null {
  const raw = url.searchParams.getAll(EXPORT_COLUMNS_PARAM);
  if (!raw.length) return null;
  const ids = raw
    .flatMap((v) => v.split(","))
    .map((v) => v.trim().toLowerCase())
    .filter((v) => /^[a-z0-9-]{1,60}$/.test(v));
  return ids.length ? [...new Set(ids)].slice(0, MAX_COLUMN_IDS) : null;
}

/** Keeps the chosen columns in their own order; when no id matches, every column stays. */
export function pickColumns<C extends { header: string }>(columns: readonly C[], ids: readonly string[] | null): { columns: C[]; chosen: string[] | null } {
  if (!ids?.length) return { columns: [...columns], chosen: null };
  const wanted = new Set(ids);
  const kept = columns.filter((c) => wanted.has(columnId(c.header)));
  if (!kept.length) return { columns: [...columns], chosen: null };
  return { columns: kept, chosen: kept.map((c) => columnId(c.header)) };
}
