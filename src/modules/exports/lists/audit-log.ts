import "server-only";

import { z } from "zod";

import {
  auditFilterSchema,
  dataAccessFilterSchema,
  listAuditLogs,
  listDataAccessLogs,
  listSecurityEvents,
  securityFilterSchema,
  type AuditEntry,
  type AuditFilters,
  type DataAccessEntry,
  type DataAccessFilters,
  type SecurityEntry,
  type SecurityFilters,
} from "@/app/admin/audit/_lib/queries";
import { env } from "@/lib/env";
import { formatExportDateTime, type XlsxColumn } from "@/lib/xlsx-export";
import type { StaffContext } from "@/modules/identity/authz";

import { AUDIT_LOG_CHOICES, AUDIT_LOG_VALUES, type AuditLogChoice } from "../centre";
import { EXPORT_FETCH_LIMIT, type ExportSheet } from "../http";

import { filterLabels, type ParsedExportFilters } from "./filters";
import { AUDIT_LOG_EXPORT_HEADERS } from "./headers";

/**
 * The audit area's three logs as an export centre list (exports.list_audit_log; audit.view, as the log pages and their
 * CSV download). `log` picks the log (audit trail by default; anything else answers 400); the other filters are the
 * log page's own (its schemas drop a bad value, as on the page). Newest first, dates are days in the staff member's
 * time zone. Details (metadata) as JSON text: the logs never hold secrets or passwords.
 */

type AuditLogFilters = { log: "audit"; filters: AuditFilters } | { log: "security"; filters: SecurityFilters } | { log: "data-access"; filters: DataAccessFilters };

const logSchema = z.enum(AUDIT_LOG_VALUES).default("audit");

export function parseAuditLogExportFilters(params: URLSearchParams): ParsedExportFilters<AuditLogFilters> {
  const log = logSchema.safeParse(params.get("log")?.trim() || undefined);
  if (!log.success) return { ok: false, response: new Response("This filter is not valid: log.", { status: 400 }) };
  const input = Object.fromEntries([...params.entries()].map(([k, v]) => [k, v.trim()]));
  const value: AuditLogChoice = log.data;
  if (value === "security") return { ok: true, filters: { log: value, filters: securityFilterSchema.parse(input) } };
  if (value === "data-access") return { ok: true, filters: { log: value, filters: dataAccessFilterSchema.parse(input) } };
  return { ok: true, filters: { log: "audit", filters: auditFilterSchema.parse(input) } };
}

type Row = AuditEntry | SecurityEntry | DataAccessEntry;

const details = (v: Record<string, unknown> | null) => (v && Object.keys(v).length ? JSON.stringify(v) : "");
const when = (r: { occurredAt: Date }) => formatExportDateTime(r.occurredAt);

function columnsFor<T>(headers: readonly string[], byHeader: Record<string, XlsxColumn<T>["value"]>): XlsxColumn<Row>[] {
  return headers.map((header) => ({ header, value: byHeader[header] as XlsxColumn<Row>["value"], wrap: header === "Details" || undefined }));
}

export async function auditLogExportSheet(ctx: StaffContext, parsed: AuditLogFilters): Promise<ExportSheet<Row>> {
  const tz = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const page = { page: 1, pageSize: EXPORT_FETCH_LIMIT, offset: 0 };
  const f = parsed.filters;
  const common = filterLabels([f.from && `From ${f.from}`, f.to && `To ${f.to}`]);
  const title = `Audit log: ${AUDIT_LOG_CHOICES[parsed.log]}`;
  const filterValues = { log: parsed.log, ...f };

  if (parsed.log === "security") {
    const s = parsed.filters;
    const result = await listSecurityEvents(s, page, tz);
    const byHeader: Record<(typeof AUDIT_LOG_EXPORT_HEADERS)["security"][number], XlsxColumn<SecurityEntry>["value"]> = {
      "Occurred at": when,
      Event: (r) => r.type,
      Severity: (r) => r.severity,
      "Account ID": (r) => r.userId ?? "",
      "Account name": (r) => r.userName ?? "",
      Browser: (r) => r.userAgent ?? "",
      Details: (r) => details(r.metadata),
    };
    return {
      title,
      filters: filterLabels([s.user && `Account: ${s.user}`, s.type && `Event: ${s.type}`, s.severity && `Severity: ${s.severity}`, ...common]),
      filterValues,
      rows: result.items,
      total: result.total,
      columns: columnsFor(AUDIT_LOG_EXPORT_HEADERS.security, byHeader),
    };
  }

  if (parsed.log === "data-access") {
    const d = parsed.filters;
    const result = await listDataAccessLogs(d, page, tz);
    const byHeader: Record<(typeof AUDIT_LOG_EXPORT_HEADERS)["data-access"][number], XlsxColumn<DataAccessEntry>["value"]> = {
      "Occurred at": when,
      Access: (r) => r.accessType,
      "Data category": (r) => r.dataCategory,
      "Accessed by (ID)": (r) => r.actorUserId ?? "",
      "Accessed by": (r) => r.actorName ?? "",
      Organisation: (r) => r.actorOrganizationName ?? "",
      "Subject type": (r) => r.subjectType,
      "Subject ID": (r) => r.subjectId,
      "Subject account ID": (r) => r.subjectUserId ?? "",
      "Subject name": (r) => r.subjectName ?? "",
      Reason: (r) => r.reason ?? "",
      Details: (r) => details(r.metadata),
    };
    return {
      title,
      filters: filterLabels([d.actor && `Accessed by: ${d.actor}`, d.subject && `Subject: ${d.subject}`, d.category && `Data category: ${d.category}`, d.accessType && `Access: ${d.accessType}`, ...common]),
      filterValues,
      rows: result.items,
      total: result.total,
      columns: columnsFor(AUDIT_LOG_EXPORT_HEADERS["data-access"], byHeader),
    };
  }

  const a = parsed.filters;
  const result = await listAuditLogs(a, page, tz);
  const byHeader: Record<(typeof AUDIT_LOG_EXPORT_HEADERS)["audit"][number], XlsxColumn<AuditEntry>["value"]> = {
    "Occurred at": when,
    Action: (r) => r.action,
    "Record type": (r) => r.entityType ?? "",
    "Record ID": (r) => r.entityId ?? "",
    "Actor type": (r) => r.actorType,
    "Actor ID": (r) => r.actorUserId ?? "",
    "Actor name": (r) => r.actorName ?? "",
    "Organisation ID": (r) => r.organizationId ?? "",
    Organisation: (r) => r.organizationName ?? "",
    "Request ID": (r) => r.requestId ?? "",
    Details: (r) => details(r.metadata),
  };
  return {
    title,
    filters: filterLabels([a.actor && `Actor: ${a.actor}`, a.action && `Action: ${a.action}`, a.entity && `Record type: ${a.entity}`, a.entityId && `Record ID: ${a.entityId}`, a.org && "One organisation", ...common]),
    filterValues,
    rows: result.items,
    total: result.total,
    columns: columnsFor(AUDIT_LOG_EXPORT_HEADERS.audit, byHeader),
  };
}
