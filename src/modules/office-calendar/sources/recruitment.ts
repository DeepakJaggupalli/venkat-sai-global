import "server-only";

import { and, asc, eq, gte, inArray, isNull, lte, max, ne, or } from "drizzle-orm";

import { db } from "@/db";
import {
  applications,
  assessmentCentres,
  bookingSlots,
  candidateProfiles,
  countries,
  cvSubmissions,
  cvSubmissionStageEvents,
  interviews,
  jobs,
  mobilisationRecords,
  placements,
  skillAssessments,
  users,
} from "@/db/schema";
import type { InterviewStatus } from "@/db/schema/recruitment";
import type { SkillAssessmentStatus } from "@/db/schema/training";
import { addDays } from "@/modules/analytics/range";
import { VENUE_TIME_ZONE, venueDateTimeToUtc } from "@/modules/bookings/rules";
import { BOOKING_KIND_LABELS } from "@/modules/bookings/schemas";
import { INTERVIEW_MODE_LABELS } from "@/modules/recruitment/constants";
import { MOBILISATION_STATUS_LABELS } from "@/modules/recruitment/mobilisation-rules";

import { BOOKING_KIND_TYPE, bookingKindsFor, itemHref } from "../rules";
import type { CalendarItem, ItemTone, SourceQuery, SourceResult } from "../types";
import { asDate, capped, dayOf, fromRangeStart, insideRange, withinDays } from "./shared";

/**
 * Read-only loaders for interviews, test and training days and travel (local queries, CONVENTIONS section 2: the
 * owning modules' labels are imported, their files are not changed). Each selects only the columns it prints: never
 * meeting links, notes, flight details, visa or accommodation data.
 */

const EMPTY: SourceResult = { items: [], truncated: false };

const INTERVIEW_STATUS: Partial<Record<InterviewStatus, { label: string; tone: ItemTone }>> = {
  rescheduled: { label: "Rescheduled", tone: "info" },
  completed: { label: "Completed", tone: "success" },
  no_show: { label: "No-show", tone: "warning" },
};

const ASSESSMENT_STATUS: Partial<Record<SkillAssessmentStatus, { label: string; tone: ItemTone }>> = {
  completed: { label: "Completed", tone: "success" },
  no_show: { label: "No-show", tone: "warning" },
};

/** Test, training and interview days at the office (venue clock times, Asia/Kolkata). */
export async function loadBookingSlots(q: SourceQuery): Promise<SourceResult> {
  const kinds = bookingKindsFor(q.selected);
  if (!kinds.length) return EMPTY;
  // Slot dates are venue dates: read a day wider and keep the items whose start falls inside the viewer's days.
  const found = await db
    .select({
      id: bookingSlots.id,
      kind: bookingSlots.kind,
      title: bookingSlots.title,
      date: bookingSlots.date,
      startTime: bookingSlots.startTime,
      endTime: bookingSlots.endTime,
      venue: bookingSlots.venue,
      capacity: bookingSlots.capacity,
      bookedSeats: bookingSlots.bookedSeats,
      status: bookingSlots.status,
      employerName: bookingSlots.employerName,
    })
    .from(bookingSlots)
    .where(and(gte(bookingSlots.date, addDays(q.from, -1)), lte(bookingSlots.date, addDays(q.to, 1)), ne(bookingSlots.status, "cancelled"), inArray(bookingSlots.kind, kinds)))
    .orderBy(asc(bookingSlots.date), asc(bookingSlots.startTime), asc(bookingSlots.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  const items = rows.map((r): CalendarItem => {
    const start = venueDateTimeToUtc(r.date, r.startTime);
    const heading = `${BOOKING_KIND_LABELS[r.kind]}: ${r.title}`;
    return {
      key: `booking_slot:${r.id}`,
      source: "booking_slot",
      type: BOOKING_KIND_TYPE[r.kind],
      id: r.id,
      href: itemHref("booking_slot", { id: r.id }),
      title: heading,
      // Slot titles are already public on /book. The employer of an interview day is staff-only: web only.
      feedTitle: heading,
      detail: `${r.bookedSeats} of ${r.capacity} seats booked${r.kind === "interview" && r.employerName ? ` · ${r.employerName}` : ""}`,
      location: r.venue,
      allDay: false,
      date: dayOf(start, q.zone),
      start,
      end: r.endTime ? venueDateTimeToUtc(r.date, r.endTime) : null,
      ownTimeZone: VENUE_TIME_ZONE,
      status: r.status === "closed" ? { label: "Closed for booking", tone: "neutral" } : null,
    };
  });
  return { items: insideRange(items, q), truncated };
}

/** Interview rounds. A round linked to a trade test shows once, as the trade test, while trade tests are shown. */
export async function loadInterviews(q: SourceQuery): Promise<SourceResult> {
  const skipLinked = q.sources.has("skill_assessment") && q.selected.includes("trade_test");
  const found = await db
    .select({
      id: interviews.id,
      code: interviews.code,
      roundName: interviews.roundName,
      mode: interviews.mode,
      start: interviews.scheduledStart,
      end: interviews.scheduledEnd,
      timezone: interviews.timezone,
      status: interviews.status,
      jobTitle: jobs.title,
      name: users.displayName,
    })
    .from(interviews)
    .innerJoin(applications, eq(applications.id, interviews.applicationId))
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .innerJoin(candidateProfiles, eq(candidateProfiles.id, applications.candidateId))
    .innerJoin(users, eq(users.id, candidateProfiles.userId))
    .where(and(withinDays(interviews.scheduledStart, q), ne(interviews.status, "cancelled"), skipLinked ? isNull(interviews.skillAssessmentId) : undefined))
    .orderBy(asc(interviews.scheduledStart), asc(interviews.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  return {
    truncated,
    items: rows.map((r) => ({
      key: `interview:${r.id}`,
      source: "interview",
      type: "interview",
      id: r.id,
      href: itemHref("interview", { id: r.id }),
      title: `${r.name}: ${r.roundName}`,
      feedTitle: `Interview ${r.code}: ${r.roundName}`,
      detail: `${r.jobTitle} · ${INTERVIEW_MODE_LABELS[r.mode]}`,
      // Never the place: it may be a meeting link.
      location: null,
      allDay: false,
      date: dayOf(r.start, q.zone),
      start: r.start,
      end: r.end,
      ownTimeZone: r.timezone,
      status: INTERVIEW_STATUS[r.status] ?? null,
    })),
  };
}

/** Candidate trade tests (skill assessments). */
export async function loadSkillAssessments(q: SourceQuery): Promise<SourceResult> {
  const found = await db
    .select({
      id: skillAssessments.id,
      code: skillAssessments.code,
      trade: skillAssessments.trade,
      position: skillAssessments.position,
      location: skillAssessments.location,
      start: skillAssessments.scheduledAt,
      status: skillAssessments.status,
      name: users.displayName,
      centreName: assessmentCentres.name,
    })
    .from(skillAssessments)
    .innerJoin(candidateProfiles, eq(candidateProfiles.id, skillAssessments.candidateId))
    .innerJoin(users, eq(users.id, candidateProfiles.userId))
    .leftJoin(assessmentCentres, eq(assessmentCentres.id, skillAssessments.assessmentCentreId))
    .where(and(withinDays(skillAssessments.scheduledAt, q), ne(skillAssessments.status, "cancelled")))
    .orderBy(asc(skillAssessments.scheduledAt), asc(skillAssessments.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  return {
    truncated,
    items: rows.map((r) => ({
      key: `skill_assessment:${r.id}`,
      source: "skill_assessment",
      type: "trade_test",
      id: r.id,
      href: itemHref("skill_assessment", { id: r.id }),
      title: `${r.name}: ${r.trade} test${r.position ? ` ${r.position}` : ""}`,
      feedTitle: `Trade test ${r.code}: ${r.trade}`,
      detail: r.centreName ?? r.location ?? null,
      location: r.centreName,
      allDay: false,
      date: dayOf(r.start, q.zone),
      start: r.start,
      end: null,
      ownTimeZone: null,
      status: ASSESSMENT_STATUS[r.status] ?? null,
    })),
  };
}

/** Mobilisation: the departure day once departed, else the planned travel date (one item per record). */
export async function loadMobilisations(q: SourceQuery): Promise<SourceResult> {
  const found = await db
    .select({
      id: mobilisationRecords.id,
      code: mobilisationRecords.code,
      status: mobilisationRecords.status,
      travelDate: mobilisationRecords.travelDate,
      departedAt: mobilisationRecords.departedAt,
      countryCode: mobilisationRecords.destinationCountryCode,
      country: countries.name,
      name: users.displayName,
    })
    .from(mobilisationRecords)
    .innerJoin(placements, eq(placements.id, mobilisationRecords.placementId))
    .innerJoin(candidateProfiles, eq(candidateProfiles.id, placements.candidateId))
    .innerJoin(users, eq(users.id, candidateProfiles.userId))
    .leftJoin(countries, eq(countries.code, mobilisationRecords.destinationCountryCode))
    .where(
      and(
        ne(mobilisationRecords.status, "cancelled"),
        or(and(isNull(mobilisationRecords.departedAt), gte(mobilisationRecords.travelDate, q.from), lte(mobilisationRecords.travelDate, q.to)), withinDays(mobilisationRecords.departedAt, q)),
      ),
    )
    .orderBy(asc(mobilisationRecords.travelDate), asc(mobilisationRecords.departedAt), asc(mobilisationRecords.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  return {
    truncated,
    items: rows.map((r) => {
      const country = r.country ?? r.countryCode;
      const departed = r.departedAt !== null;
      return {
        key: `mobilisation:${r.id}`,
        source: "mobilisation",
        type: "travel",
        id: r.id,
        href: itemHref("mobilisation", { id: r.id }),
        title: `${r.name}: ${departed ? "departed" : "travels"} to ${country}`,
        feedTitle: `${departed ? "Departed" : "Travel"} ${r.code} to ${country}`,
        detail: MOBILISATION_STATUS_LABELS[r.status],
        location: null,
        allDay: true,
        // travelDate is set whenever departedAt is null (the where clause).
        date: r.departedAt ? dayOf(r.departedAt, q.zone) : r.travelDate!,
        start: null,
        end: null,
        ownTimeZone: null,
        status: null,
      };
    }),
  };
}

/**
 * CVs whose latest move to Departed falls in the range (the CV track has no travel-date column), on that day. The
 * latest move is taken over every move from the range start on, not only those inside the range, so a move that a
 * later one replaced is not shown as well. A CV moved back out of Departed is left out.
 */
export async function loadCvDepartures(q: SourceQuery): Promise<SourceResult> {
  const latestAt = max(cvSubmissionStageEvents.createdAt);
  const latest = db
    .select({ submissionId: cvSubmissionStageEvents.submissionId, at: latestAt.as("departed_at") })
    .from(cvSubmissionStageEvents)
    .where(and(eq(cvSubmissionStageEvents.toStatus, "departed"), fromRangeStart(cvSubmissionStageEvents.createdAt, q)))
    .groupBy(cvSubmissionStageEvents.submissionId)
    .having(withinDays(latestAt, q))
    .as("latest_departures");
  const found = await db
    .select({ id: cvSubmissions.id, code: cvSubmissions.code, name: cvSubmissions.name, trade: cvSubmissions.tradeLabel, at: latest.at })
    .from(latest)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, latest.submissionId))
    .where(eq(cvSubmissions.status, "departed"))
    .orderBy(asc(latest.at), asc(cvSubmissions.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  return {
    truncated,
    items: rows.map((r) => ({
      key: `cv_departure:${r.id}`,
      source: "cv_departure",
      type: "travel",
      id: r.id,
      href: itemHref("cv_departure", { id: r.id }),
      title: `${r.name} (${r.code}) departed`,
      feedTitle: `Departed: CV ${r.code}`,
      detail: r.trade,
      location: null,
      allDay: true,
      date: dayOf(asDate(r.at!), q.zone),
      start: null,
      end: null,
      ownTimeZone: null,
      status: null,
    })),
  };
}
