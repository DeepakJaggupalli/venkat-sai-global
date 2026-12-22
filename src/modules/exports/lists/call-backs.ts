import "server-only";

import { and, count, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";

import { db } from "@/db";
import { callbackRequests, cvSubmissions, users } from "@/db/schema";
import { CALLBACK_LANGUAGES, CALLBACK_STATUSES, CALLBACK_TOPICS } from "@/db/schema/callback-requests";
import { formatExportDateTime, type XlsxColumn } from "@/lib/xlsx-export";
import { CALLBACK_LANGUAGE_LABELS, CALLBACK_OUTCOME_LABELS, CALLBACK_STATUS_LABELS, CALLBACK_TOPIC_LABELS, CALLBACK_WINDOW_LABELS } from "@/modules/callbacks/rules";
import type { StaffContext } from "@/modules/identity/authz";

import { EXPORT_FETCH_LIMIT, type ExportSheet } from "../http";
import { exportVisibility, formatPhone } from "../people";

import { CALL_BACK_EXPORT_HEADERS } from "./headers";

/**
 * Call-back requests as an export centre list (exports.list_call_backs; candidates.manage, the queue's permission).
 * The mobile number is full only with candidates.view_contact (else masked); the staff note of a call is never
 * included. Trade comes from the CV made from the request, when one was made.
 */

const filtersSchema = z.object({
  status: z.enum(CALLBACK_STATUSES).optional().catch(undefined),
  topic: z.enum(CALLBACK_TOPICS).optional().catch(undefined),
  language: z.enum(CALLBACK_LANGUAGES).optional().catch(undefined),
  q: z.string().trim().max(60).optional().catch(undefined),
});
export type CallBackExportFilters = z.output<typeof filtersSchema>;

export function parseCallBackExportFilters(params: URLSearchParams): CallBackExportFilters {
  const get = (key: string) => params.get(key) || undefined;
  return filtersSchema.parse({ status: get("status"), topic: get("topic"), language: get("language"), q: get("q") });
}

const owner = alias(users, "export_callback_owner");

type Row = {
  code: string;
  name: string;
  phone: string;
  topic: keyof typeof CALLBACK_TOPIC_LABELS;
  language: keyof typeof CALLBACK_LANGUAGE_LABELS;
  timeWindow: keyof typeof CALLBACK_WINDOW_LABELS;
  trade: string | null;
  status: keyof typeof CALLBACK_STATUS_LABELS;
  lastOutcome: keyof typeof CALLBACK_OUTCOME_LABELS | null;
  attempts: number;
  ownerName: string | null;
  createdAt: Date;
  dueBy: Date;
  closedAt: Date | null;
};

export async function callBackExportSheet(ctx: StaffContext, filters: CallBackExportFilters): Promise<ExportSheet<Row>> {
  const where: SQL[] = [];
  if (filters.status) where.push(eq(callbackRequests.status, filters.status));
  if (filters.topic) where.push(eq(callbackRequests.topic, filters.topic));
  if (filters.language) where.push(eq(callbackRequests.language, filters.language));
  if (filters.q) {
    const like = `%${filters.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push(or(ilike(callbackRequests.code, like), ilike(callbackRequests.name, like))!);
  }
  const condition = where.length ? and(...where) : undefined;
  const [rows, [total]] = await Promise.all([
    db
      .select({
        code: callbackRequests.code,
        name: callbackRequests.name,
        phone: callbackRequests.phone,
        topic: callbackRequests.topic,
        language: callbackRequests.language,
        timeWindow: callbackRequests.timeWindow,
        trade: cvSubmissions.tradeLabel,
        status: callbackRequests.status,
        lastOutcome: callbackRequests.lastOutcome,
        attempts: callbackRequests.attempts,
        ownerName: owner.displayName,
        createdAt: callbackRequests.createdAt,
        dueBy: callbackRequests.dueBy,
        closedAt: callbackRequests.closedAt,
      })
      .from(callbackRequests)
      .leftJoin(owner, eq(owner.id, callbackRequests.assignedToUserId))
      .leftJoin(cvSubmissions, eq(cvSubmissions.id, callbackRequests.cvSubmissionId))
      .where(condition)
      .orderBy(desc(callbackRequests.createdAt))
      .limit(EXPORT_FETCH_LIMIT),
    db.select({ n: count() }).from(callbackRequests).where(condition),
  ]);
  const visibility = exportVisibility(ctx);
  const byHeader: Record<(typeof CALL_BACK_EXPORT_HEADERS)[number], XlsxColumn<Row>["value"]> = {
    Reference: (r) => r.code,
    Name: (r) => r.name,
    Phone: (r) => formatPhone(visibility, r.phone),
    Topic: (r) => CALLBACK_TOPIC_LABELS[r.topic],
    Language: (r) => CALLBACK_LANGUAGE_LABELS[r.language],
    "Preferred time": (r) => CALLBACK_WINDOW_LABELS[r.timeWindow],
    Trade: (r) => r.trade ?? "",
    Status: (r) => CALLBACK_STATUS_LABELS[r.status],
    "Last outcome": (r) => (r.lastOutcome ? CALLBACK_OUTCOME_LABELS[r.lastOutcome] : "Not called yet"),
    "Calls made": (r) => r.attempts,
    Owner: (r) => r.ownerName ?? "",
    Requested: (r) => formatExportDateTime(r.createdAt),
    "Call by": (r) => (r.status === "open" ? formatExportDateTime(r.dueBy) : ""),
    Closed: (r) => (r.closedAt ? formatExportDateTime(r.closedAt) : ""),
  };
  const labels = [
    filters.status ? `Status: ${CALLBACK_STATUS_LABELS[filters.status]}` : null,
    filters.topic ? `Topic: ${CALLBACK_TOPIC_LABELS[filters.topic]}` : null,
    filters.language ? `Language: ${CALLBACK_LANGUAGE_LABELS[filters.language]}` : null,
    filters.q ? `Search: "${filters.q}"` : null,
  ].filter((v): v is string => Boolean(v));
  return {
    title: "Call-back requests",
    filters: labels,
    filterValues: filters,
    rows,
    total: total?.n ?? 0,
    columns: CALL_BACK_EXPORT_HEADERS.map((header) => ({ header, value: byHeader[header] })),
  };
}
