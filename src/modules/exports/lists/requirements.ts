import "server-only";

import { z } from "zod";

import { formatExportDate, formatExportDateTime, type XlsxColumn } from "@/lib/xlsx-export";
import type { StaffContext } from "@/modules/identity/authz";
import { REQUIREMENT_KIND_LABELS, REQUIREMENT_SOURCE_LABELS, REQUIREMENT_STATUS_LABELS, REQUIREMENT_URGENCY_LABELS } from "@/modules/operations/constants";
import { listRequirements, type RequirementListItem } from "@/modules/operations/queries";
import { countryOptions } from "@/modules/taxonomy/queries";

import { EXPORT_FETCH_LIMIT, type ExportSheet } from "../http";

import { REQUIREMENT_EXPORT_HEADERS } from "./headers";

/**
 * Workforce requirements as an export centre list (exports.list_requirements; requirements.view, the list page's
 * permission). Same filters as /admin/requirements (no status = all open, as on the page; status=all = every
 * requirement). Internal notes, contact details and the IP hash are never included.
 */

const STATUS_KEYS = Object.keys(REQUIREMENT_STATUS_LABELS) as [keyof typeof REQUIREMENT_STATUS_LABELS, ...(keyof typeof REQUIREMENT_STATUS_LABELS)[]];

const filtersSchema = z.object({
  status: z.enum([...STATUS_KEYS, "open", "all"]).catch("open").default("open"),
  urgency: z.enum(Object.keys(REQUIREMENT_URGENCY_LABELS) as [keyof typeof REQUIREMENT_URGENCY_LABELS]).optional().catch(undefined),
  source: z.enum(Object.keys(REQUIREMENT_SOURCE_LABELS) as [keyof typeof REQUIREMENT_SOURCE_LABELS]).optional().catch(undefined),
  assignee: z.string().max(40).optional().catch(undefined),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional()
    .catch(undefined),
  q: z.string().trim().max(100).optional().catch(undefined),
});
export type RequirementExportFilters = z.output<typeof filtersSchema>;

export function parseRequirementExportFilters(params: URLSearchParams): RequirementExportFilters {
  const get = (key: string) => params.get(key) || undefined;
  return filtersSchema.parse({ status: get("status"), urgency: get("urgency"), source: get("source"), assignee: get("assignee"), country: get("country"), q: get("q") });
}

export async function requirementExportSheet(ctx: StaffContext, filters: RequirementExportFilters): Promise<ExportSheet<RequirementListItem>> {
  const assignedTo =
    filters.assignee === "me" ? ctx.user.id : filters.assignee === "unassigned" ? "unassigned" : filters.assignee && z.uuid().safeParse(filters.assignee).success ? filters.assignee : undefined;
  const [result, countries] = await Promise.all([
    listRequirements(
      ctx,
      { status: filters.status === "all" ? undefined : filters.status, urgency: filters.urgency, source: filters.source, assignedTo, countryCode: filters.country, q: filters.q },
      { page: 1, pageSize: EXPORT_FETCH_LIMIT, offset: 0 },
    ),
    countryOptions(),
  ]);
  const country = (code: string | null) => (code ? (countries.find((c) => c.value === code)?.label ?? code) : "");
  const byHeader: Record<(typeof REQUIREMENT_EXPORT_HEADERS)[number], XlsxColumn<RequirementListItem>["value"]> = {
    Reference: (r) => r.code,
    Organisation: (r) => r.organizationName ?? "",
    Title: (r) => r.title,
    Kind: (r) => REQUIREMENT_KIND_LABELS[r.kind] ?? r.kind,
    Country: (r) => country(r.countryCode),
    Positions: (r) => r.totalPositions,
    Status: (r) => REQUIREMENT_STATUS_LABELS[r.status] ?? r.status,
    Urgency: (r) => REQUIREMENT_URGENCY_LABELS[r.urgency] ?? r.urgency,
    Source: (r) => REQUIREMENT_SOURCE_LABELS[r.source] ?? r.source,
    Owner: (r) => r.assigneeName ?? "",
    "Joining by": (r) => (r.joiningBy ? formatExportDate(r.joiningBy) : ""),
    Submitted: (r) => (r.submittedAt ? formatExportDateTime(r.submittedAt) : ""),
    Created: (r) => formatExportDateTime(r.createdAt),
  };
  const labels = [
    filters.status === "all" ? "Every status" : filters.status === "open" ? "Status: all open" : `Status: ${REQUIREMENT_STATUS_LABELS[filters.status]}`,
    filters.urgency ? `Urgency: ${REQUIREMENT_URGENCY_LABELS[filters.urgency]}` : null,
    filters.source ? `Source: ${REQUIREMENT_SOURCE_LABELS[filters.source]}` : null,
    filters.assignee === "me" ? "Owner: me" : filters.assignee === "unassigned" ? "No owner" : assignedTo ? "Owner: selected staff member" : null,
    filters.country ? `Country: ${country(filters.country)}` : null,
    filters.q ? `Search: "${filters.q}"` : null,
  ].filter((v): v is string => Boolean(v));
  return {
    title: "Workforce requirements",
    filters: labels,
    filterValues: filters,
    rows: result.items,
    total: result.total,
    columns: REQUIREMENT_EXPORT_HEADERS.map((header) => ({ header, value: byHeader[header] })),
  };
}
