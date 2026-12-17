import "server-only";

import { and, asc, count, desc, eq, inArray, isNotNull } from "drizzle-orm";

import { db } from "@/db";
import { callbackRequests, cvSubmissions, formCustomFields, requirementRequests } from "@/db/schema";
import type { CustomFieldAnswers, CustomFieldForm, FormCustomFieldRow } from "@/db/schema/form-custom-fields";
import type { XlsxColumn } from "@/lib/xlsx-export";
import { featureOn } from "@/modules/settings/feature-gate";

import { answerText } from "./labels";

/** Questions on the form now, in their order. */
export async function activeFields(form: CustomFieldForm): Promise<FormCustomFieldRow[]> {
  return db
    .select()
    .from(formCustomFields)
    .where(and(eq(formCustomFields.form, form), eq(formCustomFields.active, true)))
    .orderBy(asc(formCustomFields.sortOrder), asc(formCustomFields.createdAt));
}

/** Every question of the form: the active ones in their order, then the archived ones. */
export async function allFields(form: CustomFieldForm): Promise<FormCustomFieldRow[]> {
  return db
    .select()
    .from(formCustomFields)
    .where(eq(formCustomFields.form, form))
    .orderBy(desc(formCustomFields.active), asc(formCustomFields.sortOrder), asc(formCustomFields.createdAt));
}

export async function getField(id: string): Promise<FormCustomFieldRow | null> {
  const [row] = await db.select().from(formCustomFields).where(eq(formCustomFields.id, id)).limit(1);
  return row ?? null;
}

export async function countActiveFields(form: CustomFieldForm): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(formCustomFields)
    .where(and(eq(formCustomFields.form, form), eq(formCustomFields.active, true)));
  return row?.value ?? 0;
}

/** The submission table of each form (answers live on the record and are deleted with it). */
function answerSource(form: CustomFieldForm) {
  switch (form) {
    case "cv":
      return { table: cvSubmissions, id: cvSubmissions.id, code: cvSubmissions.code, answers: cvSubmissions.customAnswers, createdAt: cvSubmissions.createdAt };
    case "requirement":
      return { table: requirementRequests, id: requirementRequests.id, code: requirementRequests.code, answers: requirementRequests.customAnswers, createdAt: requirementRequests.createdAt };
    case "callback":
      return { table: callbackRequests, id: callbackRequests.id, code: callbackRequests.code, answers: callbackRequests.customAnswers, createdAt: callbackRequests.createdAt };
  }
}

/**
 * Answers of the given records by id (or by reference code), only records that have answers. The caller has already
 * checked the records' own permission (candidates.view, requirements.view, candidates.manage).
 */
export async function customAnswersFor(form: CustomFieldForm, refs: readonly string[], by: "id" | "code" = "id"): Promise<Map<string, CustomFieldAnswers>> {
  const unique = [...new Set(refs)];
  if (!unique.length) return new Map();
  const source = answerSource(form);
  const refColumn = by === "id" ? source.id : source.code;
  const rows = await db
    .select({ ref: refColumn, answers: source.answers })
    .from(source.table)
    .where(and(inArray(refColumn, unique), isNotNull(source.answers)));
  return new Map(rows.flatMap((r) => (r.answers ? [[r.ref, r.answers] as const] : [])));
}

export type AnsweredRecord = { id: string; code: string; createdAt: Date; answers: CustomFieldAnswers };

/** Records of a form with answers to extra questions, newest first (for the answers download). */
export async function answeredRecords(form: CustomFieldForm, limit: number): Promise<{ rows: AnsweredRecord[]; total: number }> {
  const source = answerSource(form);
  const where = isNotNull(source.answers);
  const [rows, [totalRow]] = await Promise.all([
    db
      .select({ id: source.id, code: source.code, createdAt: source.createdAt, answers: source.answers })
      .from(source.table)
      .where(where)
      .orderBy(desc(source.createdAt))
      .limit(limit),
    db.select({ value: count() }).from(source.table).where(where),
  ]);
  return { rows: rows.map((r) => ({ ...r, answers: r.answers ?? {} })), total: totalRow?.value ?? 0 };
}

/**
 * Excel columns for the answers (forms.custom_fields_export; none when off): one per question with "Include in
 * downloads", headed by its English wording. Archived questions only when one of the rows answered them.
 */
export async function customAnswerColumns<T>(form: CustomFieldForm, rows: readonly T[], answersOf: (row: T) => CustomFieldAnswers | null | undefined): Promise<XlsxColumn<T>[]> {
  if (!(await featureOn("forms.custom_fields_export"))) return [];
  const fields = (await allFields(form)).filter((field) => field.showInExport && (field.active || rows.some((row) => answersOf(row)?.[field.key] !== undefined)));
  return fields.map((field) => ({
    header: field.active ? field.label : `${field.label} (no longer asked)`,
    value: (row: T) => {
      const value = answersOf(row)?.[field.key];
      return field.kind === "number" && typeof value === "number" ? value : answerText(field, value);
    },
    wrap: field.kind === "text",
  }));
}

/** customAnswerColumns for rows that carry the record's reference code (the CV download). */
export async function answerColumnsByCode<T>(form: CustomFieldForm, rows: readonly T[], codeOf: (row: T) => string): Promise<XlsxColumn<T>[]> {
  if (!(await featureOn("forms.custom_fields_export"))) return [];
  const answers = await customAnswersFor(form, rows.map(codeOf), "code");
  return customAnswerColumns(form, rows, (row) => answers.get(codeOf(row)));
}
