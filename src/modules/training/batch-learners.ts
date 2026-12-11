import "server-only";

import { and, asc, desc, eq, gte, ilike, isNotNull, isNull, lte, ne, or } from "drizzle-orm";

import { db } from "@/db";
import { bookingSlots, candidateProfiles, cvSubmissions, enrolments, slotBookings, users } from "@/db/schema";
import type { EnrolmentStatus } from "@/db/schema/training";
import { ActionError } from "@/lib/actions";
import { packSource } from "@/modules/bookings/pack";
import { listBookingPackLinks } from "@/modules/bookings/queries";
import { sameName } from "@/modules/bookings/rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import { assertStaffPermission, loadBatchForActor } from "./access";
import { traineeNameSql } from "./batch-days";
import { candidateIdentities } from "./candidate";
import { enrolCandidateByStaff } from "./enrolments";
import { addDays, todayInZone } from "./rules";

/**
 * Add learners to a Venkat Sai batch (training.manage): suggestions from the training-slot bookings of the batch's
 * course and from a name / CV reference search, then enrolment through enrolCandidateByStaff (capacity, duplicates
 * and closed batches are enforced there; each trainee is notified). Only People Portal profiles can be enrolled:
 * staff never create accounts for people (their consent stays with them), so a person without one is linked to their
 * booking or CV page instead. Rows carry names and references only, never phone numbers or emails.
 */

const MANAGE_RULE = { member: "institution.students.manage", staff: "training.manage" } as const;
/** Booking dates the bookings section looks at, around the batch dates. */
const BOOKING_LOOKBACK_DAYS = 60;
const MAX_SLOTS = 20;
const SEARCH_LIMIT = 20;

export type EnrolSuggestion = {
  key: string;
  source: "booking" | "cv" | "profile";
  /** Booking or CV reference; null for a profile. */
  reference: string | null;
  name: string;
  /** Booking date for a booking row. */
  date: string | null;
  candidateId: string | null;
  /** The person's enrolment in this batch, if any. */
  enrolmentStatus: EnrolmentStatus | null;
  /** Booking or CV page for someone without a People Portal profile. */
  href: string | null;
};

export type EnrolSuggestions = {
  /** False when the viewer cannot read bookings (recruitment.assessments + candidates.view). */
  bookingsAvailable: boolean;
  bookings: EnrolSuggestion[];
  /** False when the viewer cannot search people (candidates.view). */
  searchAvailable: boolean;
  results: EnrolSuggestion[];
};

function like(q: string): string {
  return `%${q.trim().replace(/[%_\\]/g, "")}%`;
}

export async function listEnrolSuggestions(staff: StaffContext, batchId: string, q?: string, now: Date = new Date()): Promise<EnrolSuggestions> {
  assertStaffPermission(staff, "training.manage");
  const { batch } = await loadBatchForActor(staff, batchId, MANAGE_RULE);
  if (batch.organizationId !== null) throw new ActionError("Learners join institution batches by applying; the institution confirms them.", { code: "forbidden" });
  const enrolled = new Map(
    (await db.select({ candidateId: enrolments.candidateId, status: enrolments.status }).from(enrolments).where(eq(enrolments.batchId, batch.id))).map((e) => [e.candidateId, e.status]),
  );
  const statusOf = (candidateId: string | null) => (candidateId ? (enrolled.get(candidateId) ?? null) : null);

  const bookingsAvailable = staffCan(staff, ["recruitment.assessments", "candidates.view"]);
  const bookings: EnrolSuggestion[] = [];
  if (bookingsAvailable) {
    const anchor = batch.startsOn ?? todayInZone(batch.timezone, now);
    const slots = await db
      .select({ id: bookingSlots.id, date: bookingSlots.date })
      .from(bookingSlots)
      .where(
        and(
          eq(bookingSlots.kind, "training"),
          eq(bookingSlots.courseId, batch.courseId),
          ne(bookingSlots.status, "cancelled"),
          gte(bookingSlots.date, addDays(anchor, -BOOKING_LOOKBACK_DAYS)),
          lte(bookingSlots.date, batch.endsOn ?? addDays(anchor, BOOKING_LOOKBACK_DAYS)),
        ),
      )
      .orderBy(desc(bookingSlots.date))
      .limit(MAX_SLOTS);
    for (const slot of slots) {
      const [rows, links] = await Promise.all([
        db
          .select({ id: slotBookings.id, code: slotBookings.code, name: slotBookings.name, organizationName: slotBookings.organizationName })
          .from(slotBookings)
          .where(and(eq(slotBookings.slotId, slot.id), ne(slotBookings.status, "cancelled")))
          .orderBy(asc(slotBookings.createdAt)),
        listBookingPackLinks(staff, slot.id),
      ]);
      for (const b of rows) {
        // The same rule as the candidate pack: a profile counts only under the booking's own name.
        const source = packSource(b, links.get(b.id), "training");
        const candidateId = source.kind === "candidate" ? source.candidateId : null;
        bookings.push({
          key: `booking:${b.id}`,
          source: "booking",
          reference: b.code,
          name: b.organizationName ? `${b.name} (${b.organizationName})` : b.name,
          date: slot.date,
          candidateId,
          enrolmentStatus: statusOf(candidateId),
          href: candidateId ? null : source.kind === "cv_submission" ? `/admin/cv-submissions/${source.cvSubmissionId}` : `/admin/bookings/${slot.id}`,
        });
      }
    }
  }

  const searchAvailable = staffCan(staff, "candidates.view");
  const results: EnrolSuggestion[] = [];
  const query = q?.trim() ?? "";
  if (searchAvailable && query.length >= 2) {
    const pattern = like(query);
    const [profiles, cvs] = await Promise.all([
      db
        .select({ candidateId: candidateProfiles.id, name: traineeNameSql })
        .from(candidateProfiles)
        .innerJoin(users, eq(users.id, candidateProfiles.userId))
        .where(and(isNull(candidateProfiles.deletedAt), eq(users.status, "active"), or(ilike(candidateProfiles.legalName, pattern), ilike(users.displayName, pattern))))
        .orderBy(asc(users.displayName))
        .limit(SEARCH_LIMIT),
      db
        .select({
          id: cvSubmissions.id,
          code: cvSubmissions.code,
          name: cvSubmissions.name,
          candidateId: candidateProfiles.id,
          legalName: candidateProfiles.legalName,
          displayName: users.displayName,
        })
        .from(cvSubmissions)
        // The profile whose verified number sent the CV (the number itself is never selected).
        .leftJoin(users, and(eq(users.phone, cvSubmissions.phone), isNotNull(users.phoneVerifiedAt), eq(users.status, "active")))
        .leftJoin(candidateProfiles, and(eq(candidateProfiles.userId, users.id), isNull(candidateProfiles.deletedAt)))
        .where(or(ilike(cvSubmissions.name, pattern), ilike(cvSubmissions.code, pattern)))
        .orderBy(desc(cvSubmissions.createdAt))
        .limit(SEARCH_LIMIT),
    ]);
    const seen = new Set<string>();
    for (const p of profiles) {
      seen.add(p.candidateId);
      results.push({ key: `profile:${p.candidateId}`, source: "profile", reference: null, name: p.name, date: null, candidateId: p.candidateId, enrolmentStatus: statusOf(p.candidateId), href: null });
    }
    for (const c of cvs) {
      const named = c.candidateId && (sameName(c.name, c.displayName ?? "") || sameName(c.name, c.legalName ?? "")) ? c.candidateId : null;
      if (named && seen.has(named)) continue;
      if (named) seen.add(named);
      results.push({ key: `cv:${c.id}`, source: "cv", reference: c.code, name: c.name, date: null, candidateId: named, enrolmentStatus: statusOf(named), href: named ? null : `/admin/cv-submissions/${c.id}` });
    }
  }
  return { bookingsAvailable, bookings, searchAvailable, results };
}

export type EnrolResult = { enrolled: number; failed: { name: string; reason: string }[] };

/** Enrol several People Portal profiles at once; each goes through enrolCandidateByStaff and is reported on its own. */
export async function enrolCandidatesByStaff(staff: StaffContext, batchId: string, candidateIds: readonly string[]): Promise<EnrolResult> {
  assertStaffPermission(staff, "training.manage");
  const ids = [...new Set(candidateIds)];
  const names = await candidateIdentities(ids);
  const result: EnrolResult = { enrolled: 0, failed: [] };
  for (const candidateId of ids) {
    const who = names.get(candidateId);
    const name = who ? who.legalName?.trim() || who.displayName : "Unknown person";
    try {
      await enrolCandidateByStaff(staff, batchId, candidateId);
      result.enrolled += 1;
    } catch (error) {
      if (!(error instanceof ActionError)) throw error;
      result.failed.push({ name, reason: error.message });
    }
  }
  return result;
}

