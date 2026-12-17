import "server-only";

import { and, asc, eq, gte, lte, ne, notInArray, or } from "drizzle-orm";

import { db } from "@/db";
import { cvSubmissions, cvTravelSteps } from "@/db/schema";
import { TRAVEL_MEDICAL_LABELS, TRAVEL_TICKET_LABELS } from "@/modules/travel-steps/rules";

import { itemHref } from "../rules";
import type { CalendarItem, SourceQuery, SourceResult } from "../types";
import { capped } from "./shared";

/**
 * Medical and visa tracker dates (ops.medical_visa_tracker): medical appointments and planned travel dates of website
 * CVs, linked to the CV page. A CV that already departed is left to `cv_departure` when that source runs. Feed titles
 * carry the CV code only, never a name or the medical centre.
 */
export async function loadTravelSteps(q: SourceQuery): Promise<SourceResult> {
  const inRange = (column: typeof cvTravelSteps.medicalAppointmentOn | typeof cvTravelSteps.travelOn) => and(gte(column, q.from), lte(column, q.to));
  const skipStatuses = q.sources.has("cv_departure") ? (["not_suitable", "departed"] as const) : (["not_suitable"] as const);
  const found = await db
    .select({
      id: cvTravelSteps.id,
      cvId: cvSubmissions.id,
      code: cvSubmissions.code,
      name: cvSubmissions.name,
      trade: cvSubmissions.tradeLabel,
      cvStatus: cvSubmissions.status,
      medicalStatus: cvTravelSteps.medicalStatus,
      medicalAppointmentOn: cvTravelSteps.medicalAppointmentOn,
      ticketStatus: cvTravelSteps.ticketStatus,
      travelOn: cvTravelSteps.travelOn,
    })
    .from(cvTravelSteps)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, cvTravelSteps.cvSubmissionId))
    .where(
      and(
        notInArray(cvSubmissions.status, [...skipStatuses]),
        or(and(ne(cvTravelSteps.medicalStatus, "not_required"), inRange(cvTravelSteps.medicalAppointmentOn)), inRange(cvTravelSteps.travelOn)),
      ),
    )
    .orderBy(asc(cvTravelSteps.medicalAppointmentOn), asc(cvTravelSteps.travelOn), asc(cvTravelSteps.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  const items: CalendarItem[] = [];
  for (const r of rows) {
    const base = { source: "cv_travel_step" as const, type: "travel" as const, href: itemHref("cv_travel_step", { id: r.cvId }), location: null, allDay: true, start: null, end: null, ownTimeZone: null, status: null };
    if (r.medicalAppointmentOn && r.medicalStatus !== "not_required" && r.medicalAppointmentOn >= q.from && r.medicalAppointmentOn <= q.to) {
      items.push({
        ...base,
        key: `cv_travel_step:${r.id}.medical`,
        id: `${r.id}.medical`,
        title: `${r.name} (${r.code}): medical appointment`,
        feedTitle: `Medical: CV ${r.code}`,
        detail: `${r.trade} · ${TRAVEL_MEDICAL_LABELS[r.medicalStatus]}`,
        date: r.medicalAppointmentOn,
      });
    }
    if (r.travelOn && r.travelOn >= q.from && r.travelOn <= q.to) {
      items.push({
        ...base,
        key: `cv_travel_step:${r.id}.travel`,
        id: `${r.id}.travel`,
        title: `${r.name} (${r.code}) travels`,
        feedTitle: `Travel: CV ${r.code}`,
        detail: `${r.trade} · Ticket ${TRAVEL_TICKET_LABELS[r.ticketStatus].toLowerCase()}`,
        date: r.travelOn,
      });
    }
  }
  return { truncated, items };
}
