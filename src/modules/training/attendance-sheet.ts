import "server-only";

import { asc, eq } from "drizzle-orm";

import { db } from "@/db";
import { batchInstructors } from "@/db/schema";
import type { AttendanceStatus } from "@/db/schema/training";
import { audit } from "@/modules/audit";
import { loadLetterhead } from "@/modules/branding/letterhead";
import type { StaffContext } from "@/modules/identity/authz";

import { loadBatchForActor, type BatchRow } from "./access";
import { listRegisterLearners, loadBatchRegister } from "./batch-days";
import type { AttendanceSheetQuery } from "./batch-days-schemas";
import { attendanceSheetModel, renderAttendanceSheetPdf } from "./attendance-sheet-pdf";
import { addDays, todayInZone } from "./rules";
import { classDaysOf, classTimeText, daysBetween, MAX_TIMETABLE_DAYS, plannedClassDates } from "./timetable";

/**
 * Attendance sheet PDF for any batch staff can read (training.view or training.manage): the planned class days in the
 * range plus any day attendance was saved on, at most 62 days. Without a range it covers the batch from its start (or
 * its first saved day) for up to 62 days; the attendance page offers one sheet per period of a longer batch
 * (timetable.sheetPeriods). The sheet's header and file name always say which dates it covers. Audited with counts
 * only, never names.
 */

const READ_RULE = { member: "institution.students.manage", staff: ["training.view", "training.manage"] } as const;

/** The range a sheet covers when the query gives none (whole batch), capped at 62 days from its start. */
export function sheetRange(batch: Pick<BatchRow, "startsOn" | "endsOn">, query: Pick<AttendanceSheetQuery, "from" | "to">, firstSessionDate: string | null, today: string): { from: string; to: string } {
  const from = query.from ?? batch.startsOn ?? firstSessionDate ?? today;
  const defaultTo = batch.endsOn ?? (today > from ? today : from);
  let to = query.to ?? defaultTo;
  if (to < from) to = from;
  if (daysBetween(from, to) >= MAX_TIMETABLE_DAYS) to = addDays(from, MAX_TIMETABLE_DAYS - 1);
  return { from, to };
}

export async function buildAttendanceSheet(staff: StaffContext, batchId: string, query: AttendanceSheetQuery, now: Date = new Date()): Promise<{ bytes: Uint8Array; filename: string }> {
  const { batch, course } = await loadBatchForActor(staff, batchId, READ_RULE);
  const [learners, register, trainers] = await Promise.all([
    listRegisterLearners(batch.id),
    loadBatchRegister(batch.id),
    db.select({ name: batchInstructors.name }).from(batchInstructors).where(eq(batchInstructors.batchId, batch.id)).orderBy(asc(batchInstructors.sortOrder), asc(batchInstructors.createdAt)),
  ]);
  const today = todayInZone(batch.timezone, now);
  const range = sheetRange(batch, query, register.sessions[0]?.sessionDate ?? null, today);
  const taken = register.sessions.map((s) => s.sessionDate).filter((d) => d >= range.from && d <= range.to);
  const planned = classDaysOf(batch).length ? plannedClassDates(batch, range) : [];
  const dates = [...new Set([...planned, ...taken])].sort().slice(0, MAX_TIMETABLE_DAYS);

  const sessionDate = new Map(register.sessions.map((s) => [s.id, s.sessionDate]));
  const marks = new Map<string, Map<string, AttendanceStatus>>();
  for (const r of register.records) {
    const date = sessionDate.get(r.sessionId);
    if (!date) continue;
    const day = marks.get(date) ?? new Map<string, AttendanceStatus>();
    // Several sessions on one day (institution batches): the first saved mark is printed.
    if (!day.has(r.enrolmentId)) day.set(r.enrolmentId, r.status);
    marks.set(date, day);
  }

  const model = attendanceSheetModel({
    batch,
    courseTitle: course.title,
    trainers: trainers.map((t) => t.name),
    classTime: classTimeText(batch.classStartTime, batch.classEndTime) || batch.schedule,
    dates,
    learners,
    marks,
    printedOn: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${today}T00:00:00Z`)),
    range,
    blank: query.blank,
  });
  const bytes = await renderAttendanceSheetPdf(model, await loadLetterhead("reports"));
  await audit({
    action: "training.attendance_sheet_printed",
    entityType: "batch",
    entityId: batch.id,
    organizationId: batch.organizationId,
    actorUserId: staff.user.id,
    actorType: "staff",
    metadata: { from: range.from, to: range.to, dates: dates.length, trainees: learners.length, blank: query.blank },
  });
  return { bytes, filename: `${batch.code}-attendance${query.blank ? "-blank" : ""}-${range.from}-to-${range.to}.pdf` };
}
