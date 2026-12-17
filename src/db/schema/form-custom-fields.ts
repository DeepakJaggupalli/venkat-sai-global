/**
 * Custom fields for public forms (forms.custom_fields and one switch per form). Layer 53 — references users (core)
 * only; imports nothing from a later layer.
 *
 * Staff with settings.manage add extra questions to the "Send your CV" form (cv), the public "Request workers" form
 * (requirement) and the "Request a call back" form (callback): text, number, choice, date or yes/no, required or
 * optional, with Hindi and Telugu wording typed by staff (worker forms; never machine-translated). The answers are
 * stored on the submission itself (cv_submissions / requirement_requests / callback_requests `customAnswers`, keyed by
 * the field `key`), so they are deleted with the submission (DPDP). A field is never deleted while answers may use it:
 * it is archived (`active` false) and its key never changes. Never seeded.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { emptyJsonArray, pk, timestamps } from "./_shared";
import { users } from "./core";

export const CUSTOM_FIELD_FORMS = ["cv", "requirement", "callback"] as const;
export type CustomFieldForm = (typeof CUSTOM_FIELD_FORMS)[number];

export const CUSTOM_FIELD_KINDS = ["text", "number", "choice", "date", "yes_no"] as const;
export type CustomFieldKind = (typeof CUSTOM_FIELD_KINDS)[number];

/** Field keys: lower-case, start with a letter, at most 40 characters; never changed once answers exist. */
export const CUSTOM_FIELD_KEY_RE = /^[a-z][a-z0-9_]{1,39}$/;

/** One option of a choice field (value stored in the answers; labels shown on the form). */
export type CustomFieldOption = { value: string; label: string; labelHi?: string; labelTe?: string };

/** Answers on a submission, by field key: text and choice values and dates (YYYY-MM-DD) as strings, numbers, yes/no as booleans. */
export type CustomFieldAnswers = Record<string, string | number | boolean>;

export const formCustomFields = pgTable(
  "form_custom_fields",
  {
    id: pk(),
    form: text({ enum: CUSTOM_FIELD_FORMS }).notNull(),
    key: text().notNull(),
    kind: text({ enum: CUSTOM_FIELD_KINDS }).notNull(),
    label: text().notNull(),
    labelHi: text(),
    labelTe: text(),
    help: text(),
    helpHi: text(),
    helpTe: text(),
    /** Choice fields only: 1 to 20 options. */
    options: jsonb().$type<CustomFieldOption[]>().notNull().default(emptyJsonArray),
    required: boolean().notNull().default(false),
    /** false = archived: not on the form any more; earlier answers still show to staff. */
    active: boolean().notNull().default(true),
    /** Include the answers in Excel downloads. */
    showInExport: boolean().notNull().default(true),
    sortOrder: integer().notNull().default(0),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("form_custom_fields_form_key_uq").on(t.form, t.key),
    index("form_custom_fields_form_order_idx").on(t.form, t.active, t.sortOrder),
    index("form_custom_fields_created_by_idx").on(t.createdByUserId),
    index("form_custom_fields_updated_by_idx").on(t.updatedByUserId),
    check("form_custom_fields_key_chk", sql`${t.key} ~ '^[a-z][a-z0-9_]{1,39}$'`),
    check("form_custom_fields_label_chk", sql`char_length(${t.label}) between 1 and 120`),
    check("form_custom_fields_options_chk", sql`jsonb_typeof(${t.options}) = 'array' and (${t.kind} <> 'choice' or jsonb_array_length(${t.options}) between 1 and 20)`),
  ],
);

export type FormCustomFieldRow = typeof formCustomFields.$inferSelect;
