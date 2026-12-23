import "server-only";

import { and, asc, count, desc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { batches, courses, enrolments } from "@/db/schema";
import { formatExportDate, formatExportDateTime, type XlsxColumn } from "@/lib/xlsx-export";
import type { StaffContext } from "@/modules/identity/authz";
import { BATCH_STATUS_LABELS, ENROLMENT_STATUS_LABELS, ENROLMENT_STATUSES } from "@/modules/training/constants";

import { EXPORT_FETCH_LIMIT, type ExportSheet } from "../http";
import { candidatePeople, EMPTY_PERSON, type PersonColumns } from "../people";

import { filterLabels } from "./filters";
import { TRAINING_BATCH_EXPORT_HEADERS } from "./headers";

/**
 * Training batch enrolments as an export centre list (exports.list_training_batches under admin.training;
 * training.view or training.manage, as the batch's own download). Every batch (Venkat Sai's and institutions'),
 * newest batch first, or one batch / one course. Person columns follow the other candidate lists: phone and passport
 * masked without candidates.view_contact / candidates.view_documents.
 */

export const trainingBatchExportFiltersSchema = z.object({
  batch: z.uuid().optional(),
  course: z.uuid().optional(),
  status: z.enum(ENROLMENT_STATUSES).optional(),
});
export type TrainingBatchExportFilters = z.output<typeof trainingBatchExportFiltersSchema>;

type Row = {
  candidateId: string;
  status: (typeof ENROLMENT_STATUSES)[number];
  appliedAt: Date;
  batchCode: string;
  batchTitle: string;
  batchStatus: keyof typeof BATCH_STATUS_LABELS;
  startsOn: string | null;
  endsOn: string | null;
  courseCode: string;
  courseTitle: string;
  person: PersonColumns;
};

export async function trainingBatchExportSheet(ctx: StaffContext, filters: TrainingBatchExportFilters): Promise<ExportSheet<Row>> {
  const where: SQL[] = [];
  if (filters.batch) where.push(eq(enrolments.batchId, filters.batch));
  if (filters.course) where.push(eq(batches.courseId, filters.course));
  if (filters.status) where.push(eq(enrolments.status, filters.status));
  const condition = where.length ? and(...where) : undefined;
  const [found, [total]] = await Promise.all([
    db
      .select({
        candidateId: enrolments.candidateId,
        status: enrolments.status,
        appliedAt: enrolments.appliedAt,
        batchCode: batches.code,
        batchTitle: batches.title,
        batchStatus: batches.status,
        startsOn: batches.startsOn,
        endsOn: batches.endsOn,
        courseCode: courses.code,
        courseTitle: courses.title,
      })
      .from(enrolments)
      .innerJoin(batches, eq(batches.id, enrolments.batchId))
      .innerJoin(courses, eq(courses.id, batches.courseId))
      .where(condition)
      .orderBy(sql`${batches.startsOn} desc nulls last`, desc(batches.createdAt), asc(enrolments.appliedAt))
      .limit(EXPORT_FETCH_LIMIT),
    db.select({ n: count() }).from(enrolments).innerJoin(batches, eq(batches.id, enrolments.batchId)).where(condition),
  ]);
  const people = await candidatePeople(ctx, found.map((r) => r.candidateId));
  const rows: Row[] = found.map((r) => ({ ...r, person: people.get(r.candidateId) ?? EMPTY_PERSON }));
  const byHeader: Record<(typeof TRAINING_BATCH_EXPORT_HEADERS)[number], XlsxColumn<Row>["value"]> = {
    Name: (r) => r.person.name,
    Trade: (r) => r.person.trade,
    "Passport No": (r) => r.person.passport,
    "Phone number(s)": (r) => r.person.phone,
    "Candidate notes": (r) => r.person.candidateNotes,
    "Staff remarks": (r) => r.person.staffRemarks,
    Course: (r) => `${r.courseTitle} (${r.courseCode})`,
    Batch: (r) => `${r.batchTitle} (${r.batchCode})`,
    "Batch status": (r) => BATCH_STATUS_LABELS[r.batchStatus],
    Starts: (r) => (r.startsOn ? formatExportDate(r.startsOn) : ""),
    Ends: (r) => (r.endsOn ? formatExportDate(r.endsOn) : ""),
    Status: (r) => ENROLMENT_STATUS_LABELS[r.status],
    Applied: (r) => formatExportDateTime(r.appliedAt),
  };
  const first = rows[0];
  return {
    title: "Training batch enrolments",
    filters: filterLabels([
      filters.batch && `Batch: ${first ? `${first.batchTitle} (${first.batchCode})` : "one batch"}`,
      filters.course && !filters.batch && `Course: ${first ? `${first.courseTitle} (${first.courseCode})` : "one course"}`,
      filters.status && `Status: ${ENROLMENT_STATUS_LABELS[filters.status]}`,
    ]),
    filterValues: filters,
    rows,
    total: total?.n ?? 0,
    columns: TRAINING_BATCH_EXPORT_HEADERS.map((header) => ({ header, value: byHeader[header] })),
  };
}
