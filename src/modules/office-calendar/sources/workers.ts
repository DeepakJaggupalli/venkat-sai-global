import "server-only";

import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";

import { db } from "@/db";
import { cvSubmissions, helpRequests, users, workerReturns } from "@/db/schema";
import { HELP_KIND_LABELS, HELP_STATUS_LABELS } from "@/modules/help-requests/labels";
import { CV_SUBMISSION_STATUS_LABELS } from "@/modules/operations/cv-submission-schemas";

import { itemHref, PASSPORT_CV_STATUSES } from "../rules";
import type { SourceQuery, SourceResult } from "../types";
import { capped, dayOf, todayOf, withinDays } from "./shared";

/**
 * Read-only loaders for workers abroad and in process: contract ends, CV passport expiries and urgent help requests.
 * Never selected: worker and staff notes, passport numbers (or their last digits and hash), help messages, phone
 * numbers and the language of a request.
 */

/** Workers abroad with a recorded contract end (the returning workers "Coming back" tab). */
export async function loadContractEnds(q: SourceQuery): Promise<SourceResult> {
  const found = await db
    .select({ id: workerReturns.id, endsOn: workerReturns.contractEndsOn, code: cvSubmissions.code, name: cvSubmissions.name, trade: cvSubmissions.tradeLabel })
    .from(workerReturns)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerReturns.cvSubmissionId))
    .where(and(eq(workerReturns.status, "abroad"), gte(workerReturns.contractEndsOn, q.from), lte(workerReturns.contractEndsOn, q.to)))
    .orderBy(asc(workerReturns.contractEndsOn), asc(workerReturns.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  return {
    truncated,
    items: rows.map((r) => ({
      key: `contract_end:${r.id}`,
      source: "contract_end",
      type: "contract_end",
      id: r.id,
      href: itemHref("contract_end", { query: { tab: "coming", q: r.code } }),
      title: `${r.name} (${r.code}): contract ends`,
      feedTitle: `Contract ends: CV ${r.code}`,
      detail: r.trade,
      location: null,
      allDay: true,
      // The where clause guarantees a date.
      date: r.endsOn!,
      start: null,
      end: null,
      ownTimeZone: null,
      status: null,
    })),
  };
}

/** Passports of CVs in process (Contacted to Ticket) on their expiry day. */
export async function loadPassports(q: SourceQuery): Promise<SourceResult> {
  const found = await db
    .select({ id: cvSubmissions.id, code: cvSubmissions.code, name: cvSubmissions.name, status: cvSubmissions.status, expiresOn: cvSubmissions.passportExpiry })
    .from(cvSubmissions)
    .where(and(inArray(cvSubmissions.status, [...PASSPORT_CV_STATUSES]), gte(cvSubmissions.passportExpiry, q.from), lte(cvSubmissions.passportExpiry, q.to)))
    .orderBy(asc(cvSubmissions.passportExpiry), asc(cvSubmissions.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  const today = todayOf(q);
  return {
    truncated,
    items: rows.map((r) => ({
      key: `cv_passport:${r.id}`,
      source: "cv_passport",
      type: "passport",
      id: r.id,
      href: itemHref("cv_passport", { id: r.id }),
      title: `${r.name} (${r.code}): passport expires`,
      feedTitle: `Passport expires: CV ${r.code}`,
      detail: `Stage: ${CV_SUBMISSION_STATUS_LABELS[r.status]}`,
      location: null,
      allDay: true,
      date: r.expiresOn!,
      start: null,
      end: null,
      ownTimeZone: null,
      status: r.expiresOn! < today ? { label: "Expired", tone: "danger" as const } : null,
    })),
  };
}

/**
 * Open and in-progress urgent help requests, on the day they were opened (the schema has no due date; the "Still open
 * from earlier" line counts the older ones). Never in a calendar link.
 */
export async function loadHelpRequests(q: SourceQuery): Promise<SourceResult> {
  const found = await db
    .select({ id: helpRequests.id, code: helpRequests.code, kind: helpRequests.kind, status: helpRequests.status, openedAt: helpRequests.createdAt, assignee: users.displayName })
    .from(helpRequests)
    .leftJoin(users, eq(users.id, helpRequests.assignedToUserId))
    .where(and(inArray(helpRequests.status, ["open", "in_progress"]), withinDays(helpRequests.createdAt, q)))
    .orderBy(asc(helpRequests.createdAt), asc(helpRequests.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  return {
    truncated,
    items: rows.map((r) => ({
      key: `help_request:${r.id}`,
      source: "help_request",
      type: "help_request",
      id: r.id,
      href: itemHref("help_request", { id: r.id }),
      title: `${r.code}: ${HELP_KIND_LABELS[r.kind]}`,
      feedTitle: `Help request ${r.code}`,
      // The status is the badge, so the detail only says who has it.
      detail: r.assignee ? `Taken by ${r.assignee}` : "Not taken yet",
      location: null,
      allDay: false,
      date: dayOf(r.openedAt, q.zone),
      start: r.openedAt,
      end: null,
      ownTimeZone: null,
      status: { label: HELP_STATUS_LABELS[r.status], tone: r.status === "open" ? ("danger" as const) : ("info" as const) },
    })),
  };
}
