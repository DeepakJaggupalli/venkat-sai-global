import "server-only";

import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { assessmentCentres, attendanceRecords, attendanceSessions, batches, batchInstructors, candidateProfiles, courses, enrolments, issuedDocuments, skillAssessments, users } from "@/db/schema";
import type { AttendanceStatus, EnrolmentResultStatus, EnrolmentStatus, SkillAssessmentResult, SkillAssessmentStatus } from "@/db/schema/training";
import { audit } from "@/modules/audit";
import { documentVerifyPath } from "@/modules/documents/service";
import type { StaffContext } from "@/modules/identity/authz";
import { forbiddenError, invalidStateError, validationError, withConstraintMessages } from "@/modules/organizations/errors";
import { tradeBySlug } from "@/modules/seo-landing/registry";

import { assertStaffPermission, loadBatchForActor, type BatchRow, type CourseRow } from "./access";
import { recordAttendanceInTx, type AttendanceSessionRow } from "./attendance";
import { attendanceSummary, dayRegisterMarks, dayRegisterProblem, joinedBy, REGISTER_STATUSES, type AttendanceSummary } from "./batch-days-rules";
import type { BatchTimetableInput, DayAttendanceInput } from "./batch-days-schemas";
import { addDays, todayInZone } from "./rules";
import { classDaysOf, isClassDay } from "./timetable";

/**
 * Training batches and attendance for Venkat Sai batches (switch training.batch_attendance): the trade and timetable,
 * the one-screen day register (one attendance session per day, found or created under the batch row lock), today's
 * attendance across running batches, the trainee's own view in the People Portal, and the attendance gaps for the
 * daily digest. Institution batches keep the Institution Portal's session-based register; staff may still read them.
 * Names only: no phone numbers, emails or documents leave these functions.
 */

const VIEW = ["training.view", "training.manage"] as const;
const READ_RULE = { member: "institution.students.manage", staff: VIEW } as const;
const MANAGE_RULE = { member: "institution.students.manage", staff: "training.manage" } as const;

/** Printed and listed name: the legal name when the person gave one, else the account name. */
export const traineeNameSql = sql<string>`coalesce(nullif(trim(${candidateProfiles.legalName}), ''), ${users.displayName})`;

export type RegisterLearner = {
  enrolmentId: string;
  candidateId: string;
  name: string;
  status: EnrolmentStatus;
  resultStatus: EnrolmentResultStatus;
  attendancePercent: number | null;
  /** When the place was confirmed: the trainee is on the register from that day (null = from the start). */
  confirmedAt: Date | null;
};

function assertVenkatSaiBatch(batch: BatchRow, message = "Institution batches take attendance in the Institution Portal."): void {
  if (batch.organizationId !== null) throw forbiddenError(message);
}

/** Trainees a register lists (confirmed, in progress, completed), sorted by name. */
export async function listRegisterLearners(batchId: string, tx: DbOrTx = db): Promise<RegisterLearner[]> {
  const rows = await tx
    .select({ enrolmentId: enrolments.id, candidateId: enrolments.candidateId, name: traineeNameSql, status: enrolments.status, resultStatus: enrolments.resultStatus, attendancePercent: enrolments.attendancePercent, confirmedAt: enrolments.confirmedAt })
    .from(enrolments)
    .innerJoin(candidateProfiles, eq(candidateProfiles.id, enrolments.candidateId))
    .innerJoin(users, eq(users.id, candidateProfiles.userId))
    .where(and(eq(enrolments.batchId, batchId), inArray(enrolments.status, [...REGISTER_STATUSES])));
  return rows.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/** Every session of a batch with its records (status only; remarks stay out). */
export async function loadBatchRegister(batchId: string): Promise<{ sessions: AttendanceSessionRow[]; records: { sessionId: string; enrolmentId: string; status: AttendanceStatus }[] }> {
  const sessions = await db.select().from(attendanceSessions).where(eq(attendanceSessions.batchId, batchId)).orderBy(asc(attendanceSessions.sessionDate), asc(attendanceSessions.createdAt));
  const records = sessions.length
    ? await db
        .select({ sessionId: attendanceRecords.sessionId, enrolmentId: attendanceRecords.enrolmentId, status: attendanceRecords.status })
        .from(attendanceRecords)
        .where(inArray(attendanceRecords.sessionId, sessions.map((s) => s.id)))
    : [];
  return { sessions, records };
}

/** enrolmentId → statuses over all sessions (for summaries and certificates). */
export function statusesByEnrolment(records: readonly { enrolmentId: string; status: AttendanceStatus }[]): Map<string, AttendanceStatus[]> {
  const out = new Map<string, AttendanceStatus[]>();
  for (const r of records) out.set(r.enrolmentId, [...(out.get(r.enrolmentId) ?? []), r.status]);
  return out;
}

// ---------------------------------------------------------------------------
// Trade and timetable
// ---------------------------------------------------------------------------

/** Save the trade and timetable of a Venkat Sai batch (training.manage). */
export async function saveBatchTimetable(staff: StaffContext, input: BatchTimetableInput): Promise<BatchRow> {
  assertStaffPermission(staff, "training.manage");
  if (input.tradeSlug && !tradeBySlug(input.tradeSlug)) throw validationError("Choose a trade from the list.", { tradeSlug: ["Choose a trade from the list"] });
  return withConstraintMessages(
    () =>
      db.transaction(async (tx) => {
        const { batch } = await loadBatchForActor(staff, input.batchId, MANAGE_RULE, { tx, lock: true });
        assertVenkatSaiBatch(batch, "Institution batches keep their timetable in the Institution Portal.");
        if (batch.status === "cancelled") throw invalidStateError("This batch was cancelled.");
        const [updated] = await tx
          .update(batches)
          .set({ trade: input.trade, tradeSlug: input.tradeSlug, classDays: input.classDays, classStartTime: input.classStartTime, classEndTime: input.classEndTime })
          .where(eq(batches.id, batch.id))
          .returning();
        await audit({
          action: "batch.timetable_saved",
          entityType: "batch",
          entityId: batch.id,
          actorUserId: staff.user.id,
          actorType: "staff",
          metadata: { trade: input.trade, tradeSlug: input.tradeSlug, classDays: input.classDays, classStartTime: input.classStartTime, classEndTime: input.classEndTime },
          tx,
        });
        return updated!;
      }),
    {
      batches_trade_chk: validationError("Enter the trade in at most 80 characters.", { trade: ["At most 80 characters"] }),
      batches_class_end_time_chk: validationError("The class must end after it starts.", { classEndTime: ["The class must end after it starts"] }),
      batches_class_days_chk: validationError("Choose the class days again.", { classDays: ["Choose the class days again"] }),
    },
  );
}

// ---------------------------------------------------------------------------
// Day register
// ---------------------------------------------------------------------------

export type DayRegister = {
  batch: BatchRow;
  course: CourseRow;
  /** The register's date and today, both in the batch's time zone. */
  date: string;
  today: string;
  isClassDay: boolean;
  /** The batch has a fixed timetable (class days chosen). */
  hasTimetable: boolean;
  session: { id: string; topic: string | null } | null;
  /** Trainees who had joined the batch by this date. */
  learners: RegisterLearner[];
  marks: Record<string, AttendanceStatus>;
  /** Venkat Sai batch, not cancelled or planned, and the date is within the batch: staff with training.manage can save. */
  writable: boolean;
  /** Why the register cannot be saved for this date (shown above it), or null. */
  closedReason: string | null;
};

/** Why attendance cannot be saved for this date, or null. */
export function registerClosedReason(batch: BatchRow, date: string, today: string): string | null {
  if (batch.organizationId !== null) return "This is an institution batch: the institution takes attendance in its own portal.";
  if (batch.status === "cancelled") return "This batch was cancelled.";
  if (batch.status === "planned") return "Attendance is taken once the batch is open or running.";
  if (date > today) return "Attendance is taken on the day of the class or later, never for a future date.";
  if (batch.startsOn && date < batch.startsOn) return "This date is before the batch starts.";
  if (batch.endsOn && date > batch.endsOn) return "This date is after the batch ends.";
  return null;
}

/**
 * One day's register (training.view or training.manage); `date` defaults to today in the batch's time zone. It lists
 * the trainees who had joined by that date, so a late joiner is never marked for a class before they joined.
 */
export async function getDayRegister(staff: StaffContext, batchId: string, date?: string, now: Date = new Date()): Promise<DayRegister> {
  const { batch, course } = await loadBatchForActor(staff, batchId, READ_RULE);
  const today = todayInZone(batch.timezone, now);
  const day = date ?? today;
  const [learners, [session]] = await Promise.all([
    listRegisterLearners(batch.id),
    db
      .select({ id: attendanceSessions.id, topic: attendanceSessions.topic })
      .from(attendanceSessions)
      .where(and(eq(attendanceSessions.batchId, batch.id), eq(attendanceSessions.sessionDate, day)))
      .orderBy(asc(attendanceSessions.createdAt))
      .limit(1),
  ]);
  const records = session
    ? await db.select({ enrolmentId: attendanceRecords.enrolmentId, status: attendanceRecords.status }).from(attendanceRecords).where(eq(attendanceRecords.sessionId, session.id))
    : [];
  const closedReason = registerClosedReason(batch, day, today);
  return {
    batch,
    course,
    date: day,
    today,
    isClassDay: isClassDay(batch, day),
    hasTimetable: classDaysOf(batch).length > 0,
    session: session ?? null,
    learners: learners.filter((l) => joinedBy(l.confirmedAt, day, batch.timezone)),
    marks: dayRegisterMarks(records),
    writable: closedReason === null,
    closedReason,
  };
}

/**
 * Save one day's register of a Venkat Sai batch (training.manage). Under the batch row lock it finds that date's
 * earliest attendance session or creates one, then records every mark through recordAttendanceInTx (same checks:
 * each trainee once, members of this batch only, attendance percentages refreshed). Stored remarks are kept. The
 * register must be complete: everyone who had joined by that date is marked, and nobody who joined later.
 */
export async function recordDayAttendance(staff: StaffContext, input: DayAttendanceInput, now: Date = new Date()): Promise<{ saved: number; sessionId: string; created: boolean }> {
  assertStaffPermission(staff, "training.manage");
  return withConstraintMessages(
    () =>
      db.transaction(async (tx) => {
        // The lock serialises saves of the same batch, so two people saving the same day share one session.
        const { batch } = await loadBatchForActor(staff, input.batchId, MANAGE_RULE, { tx, lock: true });
        const reason = registerClosedReason(batch, input.sessionDate, todayInZone(batch.timezone, now));
        if (reason) throw validationError(reason, { sessionDate: [reason] });
        const problem = dayRegisterProblem({ learners: await listRegisterLearners(batch.id, tx), marked: input.records.map((r) => r.enrolmentId), date: input.sessionDate, timeZone: batch.timezone });
        if (problem) throw validationError(problem, { records: [problem] });
        const [existing] = await tx
          .select()
          .from(attendanceSessions)
          .where(and(eq(attendanceSessions.batchId, batch.id), eq(attendanceSessions.sessionDate, input.sessionDate)))
          .orderBy(asc(attendanceSessions.createdAt))
          .limit(1);
        let session = existing;
        if (!session) {
          [session] = await tx.insert(attendanceSessions).values({ batchId: batch.id, sessionDate: input.sessionDate, topic: input.topic ?? null, recordedByUserId: staff.user.id }).returning();
        } else if (input.topic && input.topic !== session.topic) {
          [session] = await tx.update(attendanceSessions).set({ topic: input.topic }).where(eq(attendanceSessions.id, session.id)).returning();
        }
        const { saved } = await recordAttendanceInTx(tx, { session: session!, batch, userId: staff.user.id }, input.records, { keepRemarks: true });
        await audit({
          action: "attendance.day_recorded",
          entityType: "batch",
          entityId: batch.id,
          actorUserId: staff.user.id,
          actorType: "staff",
          metadata: { sessionId: session!.id, sessionDate: input.sessionDate, count: saved, created: !existing },
          tx,
        });
        return { saved, sessionId: session!.id, created: !existing };
      }),
    {},
  );
}

export type RegisterSummaryRow = RegisterLearner & { summary: AttendanceSummary };

/** Each trainee's attendance over every saved day, the number of saved days and the first one (training.view or training.manage). */
export async function getRegisterSummary(staff: StaffContext, batchId: string): Promise<{ rows: RegisterSummaryRow[]; days: number; firstDate: string | null }> {
  const { batch } = await loadBatchForActor(staff, batchId, READ_RULE);
  const [learners, register] = await Promise.all([listRegisterLearners(batch.id), loadBatchRegister(batch.id)]);
  const byEnrolment = statusesByEnrolment(register.records);
  return { rows: learners.map((l) => ({ ...l, summary: attendanceSummary(byEnrolment.get(l.enrolmentId) ?? []) })), days: new Set(register.sessions.map((s) => s.sessionDate)).size, firstDate: register.sessions[0]?.sessionDate ?? null };
}

// ---------------------------------------------------------------------------
// Today's attendance
// ---------------------------------------------------------------------------

export type TodayAttendanceItem = {
  batch: Pick<BatchRow, "id" | "code" | "title" | "trade" | "classDays" | "classStartTime" | "classEndTime" | "timezone">;
  courseTitle: string;
  today: string;
  isClassDay: boolean;
  hasTimetable: boolean;
  trainees: number;
  marked: number;
};

/** Running Venkat Sai batches with today's register state, each in its own time zone (training.view or training.manage). */
export async function listTodayAttendance(staff: StaffContext, now: Date = new Date()): Promise<TodayAttendanceItem[]> {
  assertStaffPermission(staff, [...VIEW], "any");
  const running = await db
    .select({ batch: batches, courseTitle: courses.title })
    .from(batches)
    .innerJoin(courses, eq(courses.id, batches.courseId))
    .where(and(isNull(batches.organizationId), eq(batches.status, "in_progress")))
    .orderBy(asc(batches.startsOn), asc(batches.code))
    .limit(200);
  if (!running.length) return [];
  const ids = running.map((r) => r.batch.id);
  const [trainees, sessions] = await Promise.all([
    db
      .select({ batchId: enrolments.batchId, value: sql<number>`count(*)::int` })
      .from(enrolments)
      .where(and(inArray(enrolments.batchId, ids), inArray(enrolments.status, [...REGISTER_STATUSES])))
      .groupBy(enrolments.batchId),
    db
      .select({ batchId: attendanceSessions.batchId, sessionDate: attendanceSessions.sessionDate, marked: sql<number>`count(distinct ${attendanceRecords.enrolmentId})::int` })
      .from(attendanceSessions)
      .leftJoin(attendanceRecords, eq(attendanceRecords.sessionId, attendanceSessions.id))
      // Sessions of the last two days cover every time zone's "today" without reading the whole register.
      .where(and(inArray(attendanceSessions.batchId, ids), inArray(attendanceSessions.sessionDate, [addDays(todayInZone("UTC", now), -1), todayInZone("UTC", now), addDays(todayInZone("UTC", now), 1)])))
      .groupBy(attendanceSessions.batchId, attendanceSessions.sessionDate),
  ]);
  const traineeCount = new Map(trainees.map((t) => [t.batchId, t.value]));
  return running.map(({ batch, courseTitle }) => {
    const today = todayInZone(batch.timezone, now);
    const marked = sessions.filter((s) => s.batchId === batch.id && s.sessionDate === today).reduce((sum, s) => Math.max(sum, s.marked), 0);
    return {
      batch: { id: batch.id, code: batch.code, title: batch.title, trade: batch.trade, classDays: batch.classDays, classStartTime: batch.classStartTime, classEndTime: batch.classEndTime, timezone: batch.timezone },
      courseTitle,
      today,
      isClassDay: isClassDay(batch, today),
      hasTimetable: classDaysOf(batch).length > 0,
      trainees: traineeCount.get(batch.id) ?? 0,
      marked,
    };
  });
}

// ---------------------------------------------------------------------------
// Attendance gaps (daily digest)
// ---------------------------------------------------------------------------

export type AttendanceGap = { batchId: string; code: string; title: string; date: string };

/**
 * Venkat Sai batches in progress whose fixed class day yesterday (in each batch's time zone) has no attendance
 * saved, and that have trainees. Batches without a fixed timetable are left out (no day is known to be a class day).
 */
export async function listAttendanceGaps(now: Date = new Date()): Promise<AttendanceGap[]> {
  const running = await db
    .select({ id: batches.id, code: batches.code, title: batches.title, timezone: batches.timezone, startsOn: batches.startsOn, endsOn: batches.endsOn, classDays: batches.classDays })
    .from(batches)
    .where(and(isNull(batches.organizationId), eq(batches.status, "in_progress")))
    .limit(500);
  const due = running
    .map((b) => ({ ...b, date: addDays(todayInZone(b.timezone, now), -1) }))
    .filter((b) => classDaysOf(b).length > 0 && isClassDay(b, b.date));
  if (!due.length) return [];
  const ids = due.map((b) => b.id);
  const [withTrainees, sessions] = await Promise.all([
    db
      .selectDistinct({ batchId: enrolments.batchId })
      .from(enrolments)
      .where(and(inArray(enrolments.batchId, ids), inArray(enrolments.status, [...REGISTER_STATUSES]))),
    db
      .select({ batchId: attendanceSessions.batchId, sessionDate: attendanceSessions.sessionDate })
      .from(attendanceSessions)
      .where(and(inArray(attendanceSessions.batchId, ids), inArray(attendanceSessions.sessionDate, [...new Set(due.map((b) => b.date))]))),
  ]);
  const active = new Set(withTrainees.map((r) => r.batchId));
  const taken = new Set(sessions.map((s) => `${s.batchId}:${s.sessionDate}`));
  return due.filter((b) => active.has(b.id) && !taken.has(`${b.id}:${b.date}`)).map((b) => ({ batchId: b.id, code: b.code, title: b.title, date: b.date }));
}

// ---------------------------------------------------------------------------
// Trainee view (People Portal)
// ---------------------------------------------------------------------------

export type TraineeDay = { date: string; status: AttendanceStatus | null };

export type TraineeBatchView = {
  batch: Pick<BatchRow, "id" | "trade" | "tradeSlug" | "classDays" | "classStartTime" | "classEndTime" | "timezone" | "venue" | "city" | "mode">;
  trainers: string[];
  days: TraineeDay[];
  summary: AttendanceSummary;
  tradeTest: {
    status: SkillAssessmentStatus;
    scheduledAt: Date;
    place: string | null;
    timezone: string | null;
    /** Only once the result is published. */
    result: Exclude<SkillAssessmentResult, "pending"> | null;
  } | null;
  /** The certificate of attendance: waiting for approval, or approved with its public check page. */
  certificate: { status: "pending" } | { status: "approved"; verifyPath: string } | null;
};

/**
 * The trainee's timetable, days and final trade test for one of their own enrolments in a Venkat Sai batch. Scoped by
 * candidate and enrolment together (null otherwise). Attendance remarks, internal notes, evidence and unpublished
 * results are never read.
 */
export async function getTraineeBatchView(candidateId: string, enrolmentId: string): Promise<TraineeBatchView | null> {
  const [row] = await db
    .select({ enrolment: enrolments, batch: batches })
    .from(enrolments)
    .innerJoin(batches, eq(batches.id, enrolments.batchId))
    .where(and(eq(enrolments.id, enrolmentId), eq(enrolments.candidateId, candidateId)))
    .limit(1);
  if (!row || row.batch.organizationId !== null) return null;
  const { enrolment, batch } = row;
  const [trainers, sessions, test, certificate] = await Promise.all([
    db.select({ name: batchInstructors.name }).from(batchInstructors).where(eq(batchInstructors.batchId, batch.id)).orderBy(asc(batchInstructors.sortOrder), asc(batchInstructors.createdAt)),
    db
      .select({ date: attendanceSessions.sessionDate, status: attendanceRecords.status })
      .from(attendanceSessions)
      .leftJoin(attendanceRecords, and(eq(attendanceRecords.sessionId, attendanceSessions.id), eq(attendanceRecords.enrolmentId, enrolment.id)))
      .where(eq(attendanceSessions.batchId, batch.id))
      .orderBy(asc(attendanceSessions.sessionDate), asc(attendanceSessions.createdAt)),
    db
      .select({ a: { status: skillAssessments.status, scheduledAt: skillAssessments.scheduledAt, location: skillAssessments.location, result: skillAssessments.result, resultPublishedAt: skillAssessments.resultPublishedAt }, centreName: assessmentCentres.name, centreCity: assessmentCentres.city, centreZone: assessmentCentres.timezone })
      .from(skillAssessments)
      .leftJoin(assessmentCentres, eq(assessmentCentres.id, skillAssessments.assessmentCentreId))
      .where(and(eq(skillAssessments.enrolmentId, enrolment.id), eq(skillAssessments.candidateId, candidateId), eq(skillAssessments.assessmentType, "trade_test"), ne(skillAssessments.status, "cancelled")))
      .orderBy(desc(skillAssessments.attemptNumber), desc(skillAssessments.scheduledAt))
      .limit(1),
    db
      .select({ status: issuedDocuments.status, verificationCode: issuedDocuments.verificationCode })
      .from(issuedDocuments)
      .where(and(eq(issuedDocuments.enrolmentId, enrolment.id), eq(issuedDocuments.kind, "attendance_certificate"), inArray(issuedDocuments.status, ["pending", "approved"])))
      .orderBy(desc(issuedDocuments.createdAt))
      .limit(1),
  ]);
  // Days from the trainee's start: earlier sessions were before they joined. Several sessions on one date show once.
  const byDate = new Map<string, AttendanceStatus | null>();
  for (const s of sessions) {
    if (s.status === null && !joinedBy(enrolment.confirmedAt, s.date, batch.timezone)) continue;
    if (!byDate.has(s.date) || (byDate.get(s.date) === null && s.status !== null)) byDate.set(s.date, s.status);
  }
  const days = [...byDate.entries()].map(([date, status]) => ({ date, status }));
  const t = test[0];
  const doc = certificate[0];
  return {
    batch: { id: batch.id, trade: batch.trade, tradeSlug: batch.tradeSlug, classDays: batch.classDays, classStartTime: batch.classStartTime, classEndTime: batch.classEndTime, timezone: batch.timezone, venue: batch.venue, city: batch.city, mode: batch.mode },
    trainers: trainers.map((x) => x.name),
    days,
    summary: attendanceSummary(days.flatMap((d) => (d.status ? [d.status] : []))),
    tradeTest: t
      ? {
          status: t.a.status,
          scheduledAt: t.a.scheduledAt,
          place: [t.centreName, t.centreCity].filter(Boolean).join(", ") || t.a.location,
          timezone: t.centreZone ?? batch.timezone,
          result: t.a.resultPublishedAt && t.a.result !== "pending" ? t.a.result : null,
        }
      : null,
    certificate: doc ? (doc.status === "approved" ? { status: "approved", verifyPath: documentVerifyPath(doc.verificationCode) } : { status: "pending" }) : null,
  };
}
